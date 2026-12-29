import { GoogleGenAI } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { maskEmailAddress, redactPii } from '../src/piiRedactor.ts';
import {
  buildFallbackIntelligence,
  evaluateHardBlockerGate,
  verifyEvidenceOffset,
  type DynamicClarificationQuestion,
  type DynamicRequirement,
  type ProjectIntelligenceResult,
} from '../src/projectIntelligence.ts';
import type { EditableBriefFields } from '../src/step3.ts';
import {
  analyzeFollowUpMessage,
  type RiskLevel,
  type TripwireCategory,
  type TripwireMatch,
  type TripwireResult,
} from '../src/tripwire.ts';
import {
  getPiiVaultStatus,
  handleVaultDelete,
  handleVaultRehydrate,
  handleVaultStore,
  noStoreVaultHeaders,
} from './piiVault.ts';
import { getIntegrationsHealthFlags } from './integrations.ts';

export const intelligenceRouter = express.Router();

const DEPRECATED_MODEL_PATTERN = /^gemini-(1\.5|2\.0|2\.5|pro\b)/i;

function resolveSupportedModel(raw: string | undefined, fallback: string): string {
  const candidate = (raw || '').trim();
  if (!candidate || DEPRECATED_MODEL_PATTERN.test(candidate)) {
    return fallback;
  }
  return candidate;
}

const DEFAULT_MODEL = resolveSupportedModel(
  process.env.VERONICA_PRIMARY_MODEL,
  'gemini-3.5-flash-lite'
);
const FALLBACK_MODEL = resolveSupportedModel(
  process.env.GEMINI_MODEL && process.env.GEMINI_MODEL.trim() !== DEFAULT_MODEL
    ? process.env.GEMINI_MODEL
    : undefined,
  DEFAULT_MODEL === 'gemini-3.5-flash-lite' ? 'gemini-helium' : 'gemini-3.5-flash-lite'
);
const MODEL_CANDIDATES = Array.from(new Set([DEFAULT_MODEL, FALLBACK_MODEL]));
const RATE_LIMIT_COOLDOWN_MS = 30 * 60 * 1000;
const TRANSIENT_COOLDOWN_MS = 5 * 60 * 1000;
const PRIMARY_REQUEST_TIMEOUT_MS = 18_000;
const FALLBACK_REQUEST_TIMEOUT_MS = 22_000;
const modelCooldownUntil = new Map<string, number>();

function hasRealGeminiKey(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}

function hasResendKeyConfigured(): boolean {
  const key = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.EMAIL_FROM || '').trim();
  return Boolean(key && from);
}

function hasSmtpConfigured(): boolean {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const from = (process.env.EMAIL_FROM || '').trim();
  return Boolean(host && user && pass && from);
}

function hasFirebaseConfigured(): boolean {
  return Boolean(
    (process.env.FIREBASE_PROJECT_ID || '').trim() ||
      (process.env.FIREBASE_CONFIG || '').trim()
  );
}

// Per-IP sliding-window rate limiter factory (returns HTTP 429 with Retry-After)
export function createSlidingWindowRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  message: string;
}) {
  const buckets = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const windowStart = now - options.windowMs;
    const recent = (buckets.get(ip) || []).filter((ts) => ts > windowStart);

    // Prevent unbounded map growth in long-running containers
    if (buckets.size > 2000) {
      for (const [key, timestamps] of buckets.entries()) {
        if (timestamps.every((ts) => ts <= windowStart)) {
          buckets.delete(key);
        }
      }
    }

    if (recent.length >= options.maxRequests) {
      const oldest = recent[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      buckets.set(ip, recent);
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: options.message });
      return;
    }

    recent.push(now);
    buckets.set(ip, recent);
    next();
  };
}

const apiGeneralLimiter = createSlidingWindowRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  message: 'Too many requests. Please wait a moment and try again.',
});

export const aiRouteLimiter = createSlidingWindowRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  message: 'AI analysis rate limit reached. Please retry in a few seconds.',
});

const vaultRouteLimiter = createSlidingWindowRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  message: 'PII vault rate limit reached. Please retry in a few seconds.',
});

export const helplineRouteLimiter = createSlidingWindowRateLimiter({
  windowMs: 60_000,
  maxRequests: 10,
  message: 'Escalation rate limit reached. Please wait a minute before submitting again.',
});

intelligenceRouter.use(apiGeneralLimiter);

// Optional server-side AES-256-GCM PII Vault routes (never caches, strictly rate-limited)
intelligenceRouter.post('/pii-vault/store', vaultRouteLimiter, noStoreVaultHeaders, handleVaultStore);
intelligenceRouter.post('/pii-vault/rehydrate', vaultRouteLimiter, noStoreVaultHeaders, handleVaultRehydrate);
intelligenceRouter.delete('/pii-vault/:vaultId', vaultRouteLimiter, noStoreVaultHeaders, handleVaultDelete);

function getGenerationConfigForModel(model: string):
  | { thinking_level: 'minimal' | 'low' }
  | undefined {
  if (model === 'gemini-3.5-flash-lite') {
    return undefined;
  }
  if (model === 'gemini-helium') {
    return { thinking_level: 'minimal' };
  }
  return { thinking_level: 'low' };
}

async function runGeminiInteractionWithFailover(params: {
  system_instruction: string;
  input: string;
  schema?: Record<string, unknown>;
}): Promise<{ rawOutput: string; modelUsed: string }> {
  const ai = getAiClient();
  const now = Date.now();
  const activeModels = MODEL_CANDIDATES.filter(
    (model) => (modelCooldownUntil.get(model) ?? 0) <= now
  );
  // If every model is in cooldown, probe the primary high-quota model once so recovery is automatic
  const queue = activeModels.length > 0 ? activeModels : [DEFAULT_MODEL];
  let lastError: unknown = new Error('No AI models available');

  for (let idx = 0; idx < queue.length; idx++) {
    const model = queue[idx];
    const hasNextFallback = idx < queue.length - 1;
    const isPrimary = model === DEFAULT_MODEL;
    const timeoutMs = isPrimary ? PRIMARY_REQUEST_TIMEOUT_MS : FALLBACK_REQUEST_TIMEOUT_MS;
    const generationConfig = getGenerationConfigForModel(model);
    const maxAttempts = isPrimary ? 2 : 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const interaction = await ai.interactions.create(
          {
            model,
            system_instruction: params.system_instruction,
            input: params.input,
            ...(generationConfig ? { generation_config: generationConfig } : {}),
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: params.schema ?? GEMINI_RESPONSE_SCHEMA,
            },
            store: false,
          },
          { maxRetries: 0, timeout: timeoutMs }
        );
        const rawOutput = interaction.output_text?.trim();
        if (!rawOutput) {
          throw new Error(`Empty response from ${model}`);
        }
        modelCooldownUntil.delete(model);
        return { rawOutput, modelUsed: model };
      } catch (err) {
        lastError = err;
        const status = (err as { status?: number })?.status;
        const msg = err instanceof Error ? err.message : String(err);
        const isRateLimit = status === 429 || /rate limit|quota|resource_exhausted/i.test(msg);
        const isTransient5xx =
          (typeof status === 'number' && status >= 500) ||
          /high demand|overloaded|unavailable/i.test(msg);
        const isTimeout = /timeout|timed out|abort/i.test(msg);

        // One fast retry for brief upstream 503/high-demand spikes on the primary model
        if (isPrimary && isTransient5xx && !isTimeout && !isRateLimit && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 450));
          continue;
        }

        const logFailover = hasNextFallback ? console.info : console.warn;
        if (isRateLimit) {
          const cooldownMs = isPrimary ? 60_000 : RATE_LIMIT_COOLDOWN_MS;
          modelCooldownUntil.set(model, Date.now() + cooldownMs);
          logFailover(`[Veronica AI] ${model} rate-limited (429); cooling down and failing over.`);
        } else if (isTransient5xx || isTimeout) {
          if (!isPrimary) {
            modelCooldownUntil.set(model, Date.now() + TRANSIENT_COOLDOWN_MS);
          }
          logFailover(
            `[Veronica AI] ${model} unavailable (${status ?? 'timeout'}); ${
              hasNextFallback ? 'trying backup model.' : 'falling back to rules.'
            }`
          );
        } else {
          logFailover(`[Veronica AI] ${model} failed (${msg}); trying next model.`);
        }
        break;
      }
    }
  }

  throw lastError;
}

function getEmailProviderConfig() {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const emailFrom = (process.env.EMAIL_FROM || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpPort = Number(process.env.SMTP_PORT || '587');
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();

  const resend =
    resendKey && emailFrom
      ? {
          name: 'resend' as const,
          resendKey,
          emailFrom,
        }
      : null;

  const smtp =
    smtpHost && smtpUser && smtpPass && emailFrom
      ? {
          name: 'smtp' as const,
          smtpHost,
          smtpPort: Number.isFinite(smtpPort) ? smtpPort : 587,
          smtpUser,
          smtpPass,
          emailFrom,
        }
      : null;

  if (resend) {
    return {
      configured: true as const,
      name: 'resend' as const,
      resendKey: resend.resendKey,
      emailFrom: resend.emailFrom,
      resend,
      smtp,
    };
  }
  if (smtp) {
    return {
      configured: true as const,
      name: 'smtp' as const,
      smtpHost: smtp.smtpHost,
      smtpPort: smtp.smtpPort,
      smtpUser: smtp.smtpUser,
      smtpPass: smtp.smtpPass,
      emailFrom: smtp.emailFrom,
      resend: null,
      smtp,
    };
  }
  return {
    configured: false as const,
    name: 'none' as const,
    resend: null,
    smtp: null,
  };
}

let resendSandboxCooldownUntil = 0;

async function dispatchServerEmail(params: {
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<
  | { ok: true; provider: 'resend' | 'smtp'; usedFallback: boolean }
  | { ok: false; provider: 'resend' | 'smtp' | 'none'; isResendSandboxBlock: boolean; summary: string }
> {
  const emailCfg = getEmailProviderConfig();
  if (!emailCfg.configured) {
    return {
      ok: false,
      provider: 'none',
      isResendSandboxBlock: false,
      summary: 'No server email provider configured.',
    };
  }

  let resendSandboxBlocked = false;
  let lastProvider: 'resend' | 'smtp' = emailCfg.name;
  let lastSummary = 'Email provider dispatch failed.';
  const skipResendForCooldown =
    Boolean(emailCfg.smtp) && Date.now() < resendSandboxCooldownUntil;

  if (emailCfg.resend && !skipResendForCooldown) {
    lastProvider = 'resend';
    try {
      const resendPayload: Record<string, unknown> = {
        from: emailCfg.resend.emailFrom,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
      };
      if (params.replyTo) {
        resendPayload.reply_to = stripHeaderBreaks(params.replyTo);
      }

      const apiRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${emailCfg.resend.resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(resendPayload),
        signal: AbortSignal.timeout(10_000),
      });

      if (apiRes.ok) {
        resendSandboxCooldownUntil = 0;
        return { ok: true, provider: 'resend', usedFallback: false };
      }

      const rawBody = await apiRes.text().catch(() => '');
      resendSandboxBlocked =
        apiRes.status === 403 && /only send testing emails|verify a domain/i.test(rawBody);
      if (resendSandboxBlocked && emailCfg.smtp) {
        resendSandboxCooldownUntil = Date.now() + 30 * 60 * 1000;
      }
      lastSummary = resendSandboxBlocked
        ? 'Resend HTTP 403 (testing mode: unverified sender domain).'
        : `Resend HTTP ${apiRes.status}.`;
      console.info(
        `[Veronica email] ${lastSummary}${emailCfg.smtp ? ' Switching to SMTP backup.' : ''}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'network error';
      lastSummary = `Resend request failed (${redactPii(msg).redactedText.slice(0, 100)}).`;
      console.info(
        `[Veronica email] ${lastSummary}${emailCfg.smtp ? ' Trying SMTP fallback.' : ''}`
      );
    }
  }

  if (emailCfg.smtp) {
    lastProvider = 'smtp';
    try {
      const transporter = nodemailer.createTransport({
        host: emailCfg.smtp.smtpHost,
        port: emailCfg.smtp.smtpPort,
        secure: emailCfg.smtp.smtpPort === 465,
        connectionTimeout: 8_000,
        greetingTimeout: 8_000,
        socketTimeout: 10_000,
        auth: {
          user: emailCfg.smtp.smtpUser,
          pass: emailCfg.smtp.smtpPass,
        },
      });

      await transporter.sendMail({
        from: emailCfg.smtp.emailFrom,
        to: params.to,
        replyTo: params.replyTo ? stripHeaderBreaks(params.replyTo) : undefined,
        subject: params.subject,
        html: params.html,
        text: params.text,
      });

      return { ok: true, provider: 'smtp', usedFallback: Boolean(emailCfg.resend) };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP error';
      lastSummary = `SMTP dispatch failed (${redactPii(msg).redactedText.slice(0, 100)}).`;
      console.warn(`[Veronica email] ${lastSummary}`);
    }
  }

  return {
    ok: false,
    provider: lastProvider,
    isResendSandboxBlock: resendSandboxBlocked,
    summary: lastSummary,
  };
}

let cachedAiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAiClient;
}

// Strict Zod schemas for request validation and LLM JSON verification
const AnalyzeRequestSchema = z.object({
  text: z.string().min(1).max(20000),
  piiRedactionEnabled: z.boolean().default(true),
  questionLanguage: z.string().max(64).default('Match Input Language'),
});

const DynamicRequirementSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(160),
  description: z.string().min(1).max(600),
  priority: z.enum(['foundational', 'flexible', 'optional']),
  status: z.enum(['confirmed', 'unclear', 'missing']),
  classification_reason: z.string().min(1).max(400),
  evidence_quote: z.string().nullable().optional().transform((v) => v ?? null),
  char_start: z.number().int().nonnegative().nullable().optional().transform((v) => v ?? null),
  char_end: z.number().int().nonnegative().nullable().optional().transform((v) => v ?? null),
  origin: z.enum(['explicit', 'inferred', 'suggested', 'user_added']),
  approval_status: z.enum(['approved', 'pending', 'rejected', 'undecided']),
  is_domain_relevant: z.boolean(),
});

const DynamicQuestionSchema = z.object({
  id: z.string().min(1).max(120),
  related_requirement_id: z.string().min(1).max(120),
  question_text: z.string().min(1).max(400),
  question_language: z.string().min(1).max(80),
  reason: z.string().min(1).max(320),
  priority: z.enum(['critical_blocker', 'addon_enhancement', 'optional']),
  options: z.array(z.string().min(1).max(120)).min(2).max(4),
  answer_status: z.enum(['pending', 'answered', 'skipped', 'undecided']),
  user_answer: z.string().nullable().optional().transform((v) => v ?? null),
});

const ReanalyzeRequestSchema = z.object({
  redactedText: z.string().min(1).max(20000),
  questionLanguage: z.string().max(64).default('Match Input Language'),
  projectType: z.string().max(160),
  projectDomain: z.string().max(160),
  requirements: z.array(DynamicRequirementSchema).max(60),
  questions: z.array(DynamicQuestionSchema).max(60),
});

const LlmOutputSchema = z.object({
  detectedLanguage: z.string().min(1).max(80),
  detectedScript: z.string().min(1).max(80),
  projectType: z.string().min(1).max(160),
  projectDomain: z.string().min(1).max(160),
  isNonSoftwareProject: z.boolean(),
  englishTranslationSummary: z.string().nullable().optional(),
  purposeIsClear: z.boolean(),
  readinessScore: z.number().min(0).max(100),
  readinessReasoning: z.string().min(1).max(400),
  contextualCompletenessHints: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        label: z.string().min(1).max(120),
        adaptedFrom: z.string().min(1).max(80),
        status: z.enum(['present', 'missing', 'not_applicable']),
        reason: z.string().min(1).max(240),
      })
    )
    .max(8),
  requirements: z.array(DynamicRequirementSchema).min(1).max(20),
  questions: z.array(DynamicQuestionSchema).max(12),
});

// JSON schema passed to Gemini Interactions API response_format (lowercase JSON Schema types only)
const GEMINI_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    detectedLanguage: { type: 'string' },
    detectedScript: { type: 'string' },
    projectType: { type: 'string' },
    projectDomain: { type: 'string' },
    isNonSoftwareProject: { type: 'boolean' },
    englishTranslationSummary: { type: 'string', nullable: true },
    purposeIsClear: { type: 'boolean' },
    readinessScore: { type: 'integer' },
    readinessReasoning: { type: 'string' },
    contextualCompletenessHints: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          adaptedFrom: { type: 'string' },
          status: { type: 'string', enum: ['present', 'missing', 'not_applicable'] },
          reason: { type: 'string' },
        },
        required: ['id', 'label', 'adaptedFrom', 'status', 'reason'],
      },
    },
    requirements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          description: { type: 'string' },
          priority: { type: 'string', enum: ['foundational', 'flexible', 'optional'] },
          status: { type: 'string', enum: ['confirmed', 'unclear', 'missing'] },
          classification_reason: { type: 'string' },
          evidence_quote: { type: 'string', nullable: true },
          char_start: { type: 'integer', nullable: true },
          char_end: { type: 'integer', nullable: true },
          origin: { type: 'string', enum: ['explicit', 'inferred', 'suggested', 'user_added'] },
          approval_status: { type: 'string', enum: ['approved', 'pending', 'rejected', 'undecided'] },
          is_domain_relevant: { type: 'boolean' },
        },
        required: [
          'id',
          'name',
          'description',
          'priority',
          'status',
          'classification_reason',
          'evidence_quote',
          'origin',
          'approval_status',
          'is_domain_relevant',
        ],
      },
    },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          related_requirement_id: { type: 'string' },
          question_text: { type: 'string' },
          question_language: { type: 'string' },
          reason: { type: 'string' },
          priority: { type: 'string', enum: ['critical_blocker', 'addon_enhancement', 'optional'] },
          options: { type: 'array', items: { type: 'string' } },
          answer_status: { type: 'string', enum: ['pending', 'answered', 'skipped', 'undecided'] },
          user_answer: { type: 'string', nullable: true },
        },
        required: [
          'id',
          'related_requirement_id',
          'question_text',
          'question_language',
          'reason',
          'priority',
          'options',
          'answer_status',
        ],
      },
    },
  },
  required: [
    'detectedLanguage',
    'detectedScript',
    'projectType',
    'projectDomain',
    'isNonSoftwareProject',
    'purposeIsClear',
    'readinessScore',
    'readinessReasoning',
    'contextualCompletenessHints',
    'requirements',
    'questions',
  ],
};

function sanitizeRequirementsWithOffsets(
  redactedText: string,
  items: z.infer<typeof DynamicRequirementSchema>[]
): DynamicRequirement[] {
  return items.map((req) => {
    const verified = verifyEvidenceOffset(redactedText, req.evidence_quote ?? null);
    if (verified) {
      return {
        ...req,
        evidence_quote: verified.evidence_quote,
        char_start: verified.char_start,
        char_end: verified.char_end,
      };
    }
    // Never allow unverified quotes to keep offsets or fake explicit grounding
    const downgradedOrigin = req.origin === 'explicit' ? 'inferred' : req.origin;
    const downgradedStatus =
      req.origin === 'explicit' && req.status === 'confirmed'
        ? 'unclear'
        : req.status;
    return {
      ...req,
      evidence_quote: null,
      char_start: null,
      char_end: null,
      origin: downgradedOrigin,
      status: downgradedStatus,
    };
  });
}

function buildAnalysisSystemPrompt(questionLanguage: string): string {
  return [
    'You are Veronica, an evidence-locked Project Requirements Analyst supporting ANY project domain (software and non-tech/physical/real-world such as construction, renovation, agriculture, catering, clinics, legal, events, e-commerce, portfolios, safety platforms) in ANY world language and script.',
    'STRICT EVIDENCE RULES:',
    '1. Only quote exact verbatim substrings from the provided redacted input text in evidence_quote. Preserve the exact original language and script (e.g., Devanagari, Arabic, Spanish, Japanese, Hinglish). Never translate evidence_quote.',
    '2. If a requirement is NOT verbatim present in the input, set evidence_quote to null and origin to "suggested" or "inferred". Never invent facts, prices, dates, or quotes.',
    '3. If the input is non-English, provide a concise englishTranslationSummary for builders; otherwise set it to null.',
    '4. If the input is too vague to identify the project purpose, set purposeIsClear to false and generate 1-3 purpose-discovery clarification questions with priority "critical_blocker".',
    '5. Dynamically identify Foundational (must-have blockers for that specific domain), Flexible (adaptable/add-on), and Optional requirements. Explain classification_reason concisely.',
    '6. Adapt contextualCompletenessHints from the 6 baseline checks (Pages/Screens, Budget, Deadline, Content Owner, Target Users, Definition of Done) to match the domain (for physical/non-web work, adapt "Pages/Screens" to "Scope / Deliverables & Dimensions" and mark irrelevant web concepts appropriately).',
    `7. Write every question_text, reason, and 2-4 clickable options in: ${questionLanguage === 'Match Input Language' ? 'the exact same language and script as the user input' : questionLanguage}. Set question_language accordingly. Keep EVERY question_text short and sweet (one simple sentence, ideally 6–14 words, zero fluff) that pulls out concrete missing details (scope, budget, deadline, owner, audience, constraints), and make the clickable options crisp 1–4 word choices so users can answer in one tap.`,
    '8. Keep answer_status as "pending" and user_answer as null on newly generated questions.',
    '9. Never include any competition labels or markdown fences; respond strictly in JSON matching the requested schema.',
  ].join('\n');
}

// Health endpoint (booleans + model + masked default recipient only — zero secrets exposed)
intelligenceRouter.get('/health', (_req: Request, res: Response) => {
  const emailCfg = getEmailProviderConfig();
  const hasGeminiKey = hasRealGeminiKey();
  const hasResendKey = hasResendKeyConfigured();
  const hasSmtp = hasSmtpConfigured();
  const hasFirebaseConfig = hasFirebaseConfigured();
  const vaultStatus = getPiiVaultStatus();
  const rawDefaultBuilder = (process.env.BUILDER_NOTIFY_EMAIL || '').trim();
  const defaultBuilderEmailMasked = rawDefaultBuilder.includes('@')
    ? maskEmailAddress(rawDefaultBuilder)
    : null;

  res.json({
    ok: true,
    model: DEFAULT_MODEL,
    hasGeminiKey,
    hasResendKey,
    hasSmtp,
    hasFirebaseConfig,
    piiVaultPersistent: vaultStatus.piiVaultPersistent,
    vaultMode: vaultStatus.vaultMode,
    ...getIntegrationsHealthFlags(),
    // Compatibility fields used by existing UI state
    aiConfigured: hasGeminiKey,
    emailProviderConfigured: emailCfg.configured,
    emailProviderName: emailCfg.name,
    defaultBuilderEmailMasked,
  });
});

// POST /api/analyze-project
intelligenceRouter.post('/analyze-project', aiRouteLimiter, async (req: Request, res: Response) => {
  const parsed = AnalyzeRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid analysis request payload.' });
    return;
  }

  const { text, piiRedactionEnabled, questionLanguage } = parsed.data;
  const redactedText = piiRedactionEnabled ? redactPii(text).redactedText : text.trim();

  if (!hasRealGeminiKey()) {
    res.json(
      buildFallbackIntelligence(
        redactedText,
        questionLanguage,
        'No server GEMINI_API_KEY configured — using local rule-based analysis.'
      )
    );
    return;
  }

  try {
    const { rawOutput, modelUsed } = await runGeminiInteractionWithFailover({
      system_instruction: buildAnalysisSystemPrompt(questionLanguage),
      input: `Analyze this redacted client project description:\n\n${redactedText}`,
    });

    const rawJson = JSON.parse(rawOutput);
    const validated = LlmOutputSchema.safeParse(rawJson);
    if (!validated.success) {
      throw new Error('Model response failed strict schema validation');
    }

    const data = validated.data;
    const requirements = sanitizeRequirementsWithOffsets(redactedText, data.requirements);
    const numericScore = Math.max(0, Math.min(100, Math.round(data.readinessScore)));
    const gate = evaluateHardBlockerGate(requirements, numericScore);

    const questions: DynamicClarificationQuestion[] = data.questions.map((q) => ({
      ...q,
      user_answer: q.user_answer ?? null,
      answer_status: q.answer_status,
    }));

    const result: ProjectIntelligenceResult = {
      engineMode: 'ai',
      engineNotice:
        modelUsed !== DEFAULT_MODEL
          ? `Served by backup AI model (${modelUsed}) while primary model recovers.`
          : null,
      modelUsed,
      redactedText,
      detectedLanguage: data.detectedLanguage,
      detectedScript: data.detectedScript,
      questionLanguage:
        questionLanguage === 'Match Input Language'
          ? data.detectedLanguage
          : questionLanguage,
      projectType: data.projectType,
      projectDomain: data.projectDomain,
      isNonSoftwareProject: data.isNonSoftwareProject,
      englishTranslationSummary: data.englishTranslationSummary ?? null,
      purposeIsClear: data.purposeIsClear,
      aiRecommendedStatus: gate.zone,
      blockingFoundationalIds: gate.blockingFoundationalIds,
      contextualCompletenessHints: data.contextualCompletenessHints,
      requirements,
      questions,
      readinessScore: numericScore,
      readinessReasoning: data.readinessReasoning,
      analyzedAtIso: new Date().toISOString(),
    };

    res.json(result);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'AI service unavailable';
    console.warn('[Veronica AI fallback]:', errMsg);
    res.json(
      buildFallbackIntelligence(
        redactedText,
        questionLanguage,
        'AI request fell back to rule-based analysis — retry shortly.'
      )
    );
  }
});

// POST /api/reanalyze-answers
intelligenceRouter.post('/reanalyze-answers', aiRouteLimiter, async (req: Request, res: Response) => {
  const parsed = ReanalyzeRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid re-analysis request payload.' });
    return;
  }

  const { redactedText, questionLanguage, projectType, projectDomain, requirements, questions } =
    parsed.data;

  const answeredQuestions = questions.filter((q) => q.answer_status === 'answered' && q.user_answer);
  const skippedOrUndecided = questions.filter(
    (q) => q.answer_status === 'skipped' || q.answer_status === 'undecided'
  );

  if (!hasRealGeminiKey()) {
    const reconciledReqs: DynamicRequirement[] = requirements.map((reqItem) => {
      const answered = answeredQuestions.find((q) => q.related_requirement_id === reqItem.id);
      if (answered && answered.user_answer) {
        return {
          ...reqItem,
          status: 'confirmed',
          approval_status: 'approved',
          description: reqItem.description.includes(answered.user_answer)
            ? reqItem.description
            : `${reqItem.description} (Confirmed: ${answered.user_answer})`.slice(0, 400),
        };
      }
      const undecided = skippedOrUndecided.find(
        (q) => q.related_requirement_id === reqItem.id && q.answer_status === 'undecided'
      );
      if (undecided) {
        return {
          ...reqItem,
          status: reqItem.status === 'confirmed' ? 'unclear' : reqItem.status,
          approval_status: 'undecided',
        };
      }
      return reqItem;
    });

    const base = buildFallbackIntelligence(
      redactedText,
      questionLanguage,
      'Re-evaluated using rule-based fallback.'
    );
    const boosted = Math.min(98, base.readinessScore + answeredQuestions.length * 9);
    const gate = evaluateHardBlockerGate(reconciledReqs, boosted);

    res.json({
      ...base,
      engineNotice: 'Rule-based fallback active. All your saved answers are kept — click Retry when AI is ready.',
      projectType,
      projectDomain,
      requirements: reconciledReqs,
      questions,
      readinessScore: boosted,
      aiRecommendedStatus: gate.zone,
      blockingFoundationalIds: gate.blockingFoundationalIds,
      readinessReasoning:
        gate.blockingFoundationalNames.length > 0
          ? `Blocked from READY by unresolved Foundational item(s): ${gate.blockingFoundationalNames.slice(0, 3).join(', ')}.`
          : 'All active Foundational requirements confirmed.',
    });
    return;
  }

  try {
    const promptPayload = JSON.stringify({
      redactedText,
      projectType,
      projectDomain,
      existingRequirements: requirements,
      answeredQuestions,
      skippedOrUndecidedQuestions: skippedOrUndecided,
    });

    const { rawOutput, modelUsed } = await runGeminiInteractionWithFailover({
      system_instruction: `${buildAnalysisSystemPrompt(questionLanguage)}
RE-ANALYSIS RULES:
- Preserve existing requirement IDs when updating them.
- Mark requirements answered clearly by answeredQuestions as status "confirmed" and approval_status "approved".
- NEVER mark skipped or undecided questions as "confirmed" or "approved"; keep them unresolved ("unclear"/"missing" and "undecided" where marked undecided).
- NEVER re-ask any question already present in answeredQuestions. Remove obsolete questions.
- Only add a new follow-up question if an answer directly reveals a brand-new critical gap.`,
      input: `Re-evaluate the project requirements using these user answers:\n\n${promptPayload}`,
    });

    const validated = LlmOutputSchema.safeParse(JSON.parse(rawOutput));
    if (!validated.success) throw new Error('Invalid model schema during re-analysis');

    const data = validated.data;
    const sanitizedReqs = sanitizeRequirementsWithOffsets(redactedText, data.requirements);
    // Ensure skipped/undecided items stay unconfirmed regardless of model optimism
    const enforcedReqs = sanitizedReqs.map((r) => {
      const hasUndecided = skippedOrUndecided.some(
        (q) => q.related_requirement_id === r.id && q.answer_status === 'undecided'
      );
      if (hasUndecided) {
        return {
          ...r,
          status: r.status === 'confirmed' ? ('unclear' as const) : r.status,
          approval_status: 'undecided' as const,
        };
      }
      return r;
    });

    const numericScore = Math.max(0, Math.min(100, Math.round(data.readinessScore)));
    const gate = evaluateHardBlockerGate(enforcedReqs, numericScore);

    // Prevent re-asking already answered questions by comparing normalized text
    const answeredTexts = new Set(
      answeredQuestions.map((q) => q.question_text.trim().toLowerCase())
    );
    const filteredQuestions = data.questions.filter(
      (q) => !answeredTexts.has(q.question_text.trim().toLowerCase())
    );

    res.json({
      engineMode: 'ai',
      engineNotice:
        modelUsed !== DEFAULT_MODEL
          ? `Served by backup AI model (${modelUsed}) while primary model recovers.`
          : null,
      modelUsed,
      redactedText,
      detectedLanguage: data.detectedLanguage,
      detectedScript: data.detectedScript,
      questionLanguage:
        questionLanguage === 'Match Input Language'
          ? data.detectedLanguage
          : questionLanguage,
      projectType: data.projectType || projectType,
      projectDomain: data.projectDomain || projectDomain,
      isNonSoftwareProject: data.isNonSoftwareProject,
      englishTranslationSummary: data.englishTranslationSummary ?? null,
      purposeIsClear: data.purposeIsClear,
      aiRecommendedStatus: gate.zone,
      blockingFoundationalIds: gate.blockingFoundationalIds,
      contextualCompletenessHints: data.contextualCompletenessHints,
      requirements: enforcedReqs,
      questions: filteredQuestions,
      readinessScore: numericScore,
      readinessReasoning: data.readinessReasoning,
      analyzedAtIso: new Date().toISOString(),
    } satisfies ProjectIntelligenceResult);
  } catch (err) {
    console.warn('[Veronica AI reanalyze fallback]:', err instanceof Error ? err.message : err);
    const reconciledReqs: DynamicRequirement[] = requirements.map((reqItem) => {
      const answered = answeredQuestions.find((q) => q.related_requirement_id === reqItem.id);
      if (answered && answered.user_answer) {
        return {
          ...reqItem,
          status: 'confirmed',
          approval_status: 'approved',
          description: reqItem.description.includes(answered.user_answer)
            ? reqItem.description
            : `${reqItem.description} (Confirmed: ${answered.user_answer})`.slice(0, 400),
        };
      }
      const undecided = skippedOrUndecided.find(
        (q) => q.related_requirement_id === reqItem.id && q.answer_status === 'undecided'
      );
      if (undecided) {
        return {
          ...reqItem,
          status: reqItem.status === 'confirmed' ? 'unclear' : reqItem.status,
          approval_status: 'undecided',
        };
      }
      return reqItem;
    });
    const base = buildFallbackIntelligence(
      redactedText,
      questionLanguage,
      'AI check could not finish right now. All your saved answers were kept — click Retry to try AI again.'
    );
    const boosted = Math.min(98, base.readinessScore + answeredQuestions.length * 9);
    const gate = evaluateHardBlockerGate(reconciledReqs, boosted);
    res.json({
      ...base,
      projectType,
      projectDomain,
      requirements: reconciledReqs,
      questions,
      readinessScore: boosted,
      aiRecommendedStatus: gate.zone,
      blockingFoundationalIds: gate.blockingFoundationalIds,
      readinessReasoning:
        gate.blockingFoundationalNames.length > 0
          ? `Blocked from READY by unresolved Foundational item(s): ${gate.blockingFoundationalNames.slice(0, 3).join(', ')}.`
          : 'All active Foundational requirements confirmed.',
    });
  }
});

// --- Server-Side AI Scope-Creep Tripwire (POST /api/tripwire/analyze & POST /tripwire/analyze) ---

const TripwireRiskEnum = z.enum(['Low', 'Medium', 'High', 'Critical']);
const TripwireCategoryEnum = z.enum(['New Scope', 'Clarification', 'Contradiction']);

const TripwireRequestSchema = z.object({
  followUpText: z.string().min(1).max(12000),
  originalAnalyzedText: z.string().max(20000).default(''),
  detectedLanguage: z.string().max(80).default('English'),
  piiRedactionEnabled: z.boolean().default(true),
  brief: z.object({
    projectTitle: z.string().max(200).default('Project Brief'),
    includedFeatures: z.string().max(4000).default('To be confirmed'),
    technicalConstraints: z.string().max(2000).default('To be confirmed'),
    timelineDeadline: z.string().max(400).default('To be confirmed'),
    budget: z.string().max(400).default('To be confirmed'),
  }),
});

const TripwireLlmSchema = z.object({
  detectedLanguage: z.string().min(1).max(80),
  matches: z
    .array(
      z.object({
        category: TripwireCategoryEnum,
        clause: z.string().min(1).max(300),
        reason: z.string().min(1).max(350),
        impactNote: z.string().min(1).max(300),
        scheduleRisk: TripwireRiskEnum,
        costRisk: TripwireRiskEnum,
        scopeRisk: TripwireRiskEnum,
        suggestedEarsStatement: z.string().nullable().optional().transform((v) => v ?? null),
      })
    )
    .max(15),
  headline: z.string().min(1).max(260),
  emailReply: z.string().min(1).max(3000),
  whatsappReply: z.string().min(1).max(2000),
});

const TRIPWIRE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    detectedLanguage: { type: 'string' },
    matches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['New Scope', 'Clarification', 'Contradiction'] },
          clause: { type: 'string' },
          reason: { type: 'string' },
          impactNote: { type: 'string' },
          scheduleRisk: { type: 'string', enum: ['Low', 'Medium', 'High', 'Critical'] },
          costRisk: { type: 'string', enum: ['Low', 'Medium', 'High', 'Critical'] },
          scopeRisk: { type: 'string', enum: ['Low', 'Medium', 'High', 'Critical'] },
          suggestedEarsStatement: { type: 'string', nullable: true },
        },
        required: [
          'category',
          'clause',
          'reason',
          'impactNote',
          'scheduleRisk',
          'costRisk',
          'scopeRisk',
        ],
      },
    },
    headline: { type: 'string' },
    emailReply: { type: 'string' },
    whatsappReply: { type: 'string' },
  },
  required: ['detectedLanguage', 'matches', 'headline', 'emailReply', 'whatsappReply'],
};

const RISK_RANK: Record<RiskLevel, number> = {
  Low: 0,
  Medium: 1,
  High: 2,
  Critical: 3,
};

function higherRisk(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_RANK[a] >= RISK_RANK[b] ? a : b;
}

function buildFallbackBriefFields(input: z.infer<typeof TripwireRequestSchema>['brief']): EditableBriefFields {
  return {
    projectTitle: input.projectTitle,
    languageDomain: 'Project Scope',
    coreGoal: 'To be confirmed',
    targetUsers: 'To be confirmed',
    includedFeatures: input.includedFeatures,
    outOfScope: 'To be confirmed',
    contentOwner: 'To be confirmed',
    technicalConstraints: input.technicalConstraints,
    timelineDeadline: input.timelineDeadline,
    budget: input.budget,
    definitionOfDone: 'To be confirmed',
  };
}

function formatFallbackTripwireResponse(
  redactedText: string,
  brief: z.infer<typeof TripwireRequestSchema>['brief'],
  originalAnalyzedText: string,
  detectedLanguage: string,
  notice: string
) {
  const local: TripwireResult = analyzeFollowUpMessage(
    redactedText,
    buildFallbackBriefFields(brief),
    originalAnalyzedText
  );
  return {
    ...local,
    engineMode: 'fallback' as const,
    engineNotice: notice,
    modelUsed: null,
    detectedLanguage,
  };
}

export async function handleTripwireAnalyze(req: Request, res: Response): Promise<void> {
  const parsed = TripwireRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid scope-creep check payload.' });
    return;
  }

  const { followUpText, originalAnalyzedText, detectedLanguage, piiRedactionEnabled, brief } =
    parsed.data;
  const redactedText = piiRedactionEnabled
    ? redactPii(followUpText).redactedText
    : followUpText.trim();

  if (!hasRealGeminiKey()) {
    res.json(
      formatFallbackTripwireResponse(
        redactedText,
        brief,
        originalAnalyzedText,
        detectedLanguage,
        'No server GEMINI_API_KEY configured — using local rule-based tripwire.'
      )
    );
    return;
  }

  const systemInstruction = [
    'You are Veronica Scope-Creep Tripwire, an evidence-locked change-control analyst.',
    'Compare the redacted client follow-up message against the active project brief baseline (included features, technical constraints, timeline/deadline, budget).',
    'STRICT RULES:',
    '1. Classify each distinct clause strictly as "New Scope" (unstated addition outside active scope), "Clarification" (detail refining an item in the current brief), or "Contradiction" (conflicts with the current requested timeline, budget, mobile support, or removed/changed feature — always flag phrases like "skip the mobile version").',
    '2. Every "clause" MUST be an exact verbatim substring copied from the provided redacted follow-up message (preserve original language/script). Never invent or paraphrase clauses.',
    '3. Set scheduleRisk, costRisk, and scopeRisk honestly ("Low", "Medium", "High", or "Critical").',
    '4. For "New Scope" clauses, provide a concise EARS statement in suggestedEarsStatement (e.g., "WHEN ..., the system SHALL ..."). Otherwise set suggestedEarsStatement to null.',
    `5. Write emailReply and whatsappReply politely in the client's follow-up message language (defaulting to ${detectedLanguage} if mixed/unclear). Say "current requested scope" / "current brief" (NEVER "agreed scope" unless explicitly signed off). Clearly distinguish included clarifications from add-on quotes or conflicts.`,
    '6. Respond strictly in JSON matching the requested schema.',
  ].join('\n');

  const promptInput = JSON.stringify({
    activeBrief: brief,
    originalAnalyzedText: originalAnalyzedText.slice(0, 4000),
    redactedFollowUpMessage: redactedText,
  });

  try {
    const { rawOutput, modelUsed } = await runGeminiInteractionWithFailover({
      system_instruction: systemInstruction,
      input: `Analyze this client follow-up message for scope creep:\n\n${promptInput}`,
      schema: TRIPWIRE_RESPONSE_SCHEMA,
    });

    const validated = TripwireLlmSchema.safeParse(JSON.parse(rawOutput));
    if (!validated.success) {
      throw new Error('Tripwire model output failed schema validation');
    }

    const data = validated.data;
    const verifiedMatches: TripwireMatch[] = [];
    const usedRanges: Array<{ start: number; end: number }> = [];

    for (let i = 0; i < data.matches.length; i++) {
      const m = data.matches[i];
      const verified = verifyEvidenceOffset(redactedText, m.clause);
      if (!verified) continue; // Zero hallucinated offsets allowed
      const overlaps = usedRanges.some(
        (r) => verified.char_start < r.end && verified.char_end > r.start
      );
      if (overlaps) continue;
      usedRanges.push({ start: verified.char_start, end: verified.char_end });

      verifiedMatches.push({
        id: `tw-ai-${i}-${verified.char_start}`,
        clauseKey: `ai:${m.category.toLowerCase()}:${verified.evidence_quote.toLowerCase()}`,
        category: m.category as TripwireCategory,
        clause: verified.evidence_quote,
        char_start: verified.char_start,
        char_end: verified.char_end,
        reason: m.reason,
        impactNote: m.impactNote,
        scheduleRisk: m.scheduleRisk,
        costRisk: m.costRisk,
        scopeRisk: m.scopeRisk,
        suggestedEarsStatement:
          m.category === 'New Scope' && m.suggestedEarsStatement
            ? m.suggestedEarsStatement
            : undefined,
      });
    }

    // Merge deterministic rule-based matches so explicit changes (e.g. "skip the mobile version")
    // are never missed even if the AI model omits them.
    const deterministic = analyzeFollowUpMessage(
      redactedText,
      buildFallbackBriefFields(brief),
      originalAnalyzedText
    );
    for (const detMatch of deterministic.matches) {
      const overlaps = usedRanges.some(
        (r) => detMatch.char_start < r.end && detMatch.char_end > r.start
      );
      if (overlaps) continue;
      usedRanges.push({ start: detMatch.char_start, end: detMatch.char_end });
      verifiedMatches.push(detMatch);
    }

    verifiedMatches.sort((a, b) => a.char_start - b.char_start);

    const counts = {
      newScope: verifiedMatches.filter((m) => m.category === 'New Scope').length,
      clarification: verifiedMatches.filter((m) => m.category === 'Clarification').length,
      contradiction: verifiedMatches.filter((m) => m.category === 'Contradiction').length,
    };

    let schedule: RiskLevel = 'Low';
    let cost: RiskLevel = 'Low';
    let scope: RiskLevel = 'Low';
    for (const m of verifiedMatches) {
      schedule = higherRisk(schedule, m.scheduleRisk);
      cost = higherRisk(cost, m.costRisk);
      scope = higherRisk(scope, m.scopeRisk);
    }

    res.json({
      engineMode: 'ai' as const,
      engineNotice:
        modelUsed !== DEFAULT_MODEL
          ? `Served by backup AI model (${modelUsed}) while primary model recovers.`
          : null,
      modelUsed,
      detectedLanguage: data.detectedLanguage,
      inputText: redactedText,
      matches: verifiedMatches,
      counts,
      impact: {
        schedule,
        cost,
        scope,
        overall: higherRisk(higherRisk(schedule, cost), scope),
        headline: data.headline,
      },
      emailReply: data.emailReply,
      whatsappReply: data.whatsappReply,
    });
  } catch (err) {
    console.warn('[Veronica AI tripwire fallback]:', err instanceof Error ? err.message : err);
    res.json(
      formatFallbackTripwireResponse(
        redactedText,
        brief,
        originalAnalyzedText,
        detectedLanguage,
        'AI tripwire fell back to rule-based analysis — retry shortly.'
      )
    );
  }
}

intelligenceRouter.post('/tripwire/analyze', aiRouteLimiter, handleTripwireAnalyze);

// Safe HTML escaper for generated email templates
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

// Per-IP cooldown rate limiter for email delivery
const rateLimitMap = new Map<string, number[]>();
const COOLDOWN_MS = 10_000;
const MAX_PER_MINUTE = 5;

function checkEmailRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const history = (rateLimitMap.get(ip) || []).filter((ts) => now - ts < 60_000);
  if (history.length >= MAX_PER_MINUTE) {
    rateLimitMap.set(ip, history);
    return { allowed: false, retryAfterSec: 30 };
  }
  const last = history[history.length - 1];
  if (last && now - last < COOLDOWN_MS) {
    rateLimitMap.set(ip, history);
    return { allowed: false, retryAfterSec: Math.ceil((COOLDOWN_MS - (now - last)) / 1000) };
  }
  history.push(now);
  rateLimitMap.set(ip, history);
  return { allowed: true };
}

const SendEmailSchema = z.object({
  recipientEmail: z.string().max(254).optional(),
  useServerDefaultRecipient: z.boolean().optional(),
  clientName: z.string().max(120).optional(),
  replyToEmail: z.string().email().max(254).optional().or(z.literal('')),
  subject: z.string().min(1).max(200),
  projectTitle: z.string().min(1).max(160),
  projectType: z.string().max(160),
  projectDomain: z.string().max(160),
  detectedLanguage: z.string().max(80),
  readinessScore: z.number().min(0).max(100),
  aiRecommendedStatus: z.enum(['BLOCKED', 'CAUTION', 'READY']),
  includePiiRedactedOnly: z.boolean().default(true),
  includeEnglishTranslation: z.boolean().default(true),
  englishTranslationSummary: z.string().max(1500).nullable().optional(),
  briefText: z.string().max(20000),
  confirmedItems: z.array(
    z.object({
      name: z.string().max(200),
      description: z.string().max(600),
      evidence: z.string().max(400).nullable().optional(),
    })
  ),
  unclearItems: z.array(z.object({ name: z.string().max(200), description: z.string().max(600) })),
  missingItems: z.array(z.object({ name: z.string().max(200), description: z.string().max(600) })),
  blockingItems: z.array(z.string().max(200)),
  openQuestions: z.array(z.object({ question: z.string().max(400), priority: z.string().max(60) })),
  answeredClarifications: z.array(
    z.object({ question: z.string().max(400), answer: z.string().max(500) })
  ),
  deliverables: z.array(
    z.object({
      earsType: z.string().max(20),
      statement: z.string().max(500),
      priority: z.string().max(40),
      status: z.string().max(30),
    })
  ),
  previewOnly: z.boolean().optional(),
  approveAndSendConfirmed: z.boolean().optional(),
});

function buildEmailBodies(data: z.infer<typeof SendEmailSchema>) {
  const safeBrief = data.includePiiRedactedOnly
    ? redactPii(data.briefText).redactedText
    : data.briefText;

  const lines: string[] = [
    `VERONICA — BUILDER HANDOFF BRIEF`,
    `Project: ${data.projectTitle}`,
    `Type / Domain: ${data.projectType} (${data.projectDomain})`,
    `Detected Language: ${data.detectedLanguage}`,
    `Readiness Gate: ${data.readinessScore}/100 — ${data.aiRecommendedStatus}`,
    data.clientName ? `Client: ${data.clientName}` : '',
    data.replyToEmail ? `Reply-To: ${data.replyToEmail}` : '',
    `Privacy Mode: ${data.includePiiRedactedOnly ? 'PII-Redacted Copy' : 'Standard Copy'}`,
    '',
  ].filter(Boolean);

  if (data.includeEnglishTranslation && data.englishTranslationSummary) {
    lines.push('ENGLISH SUMMARY FOR BUILDER:');
    lines.push(data.englishTranslationSummary);
    lines.push('');
  }

  if (data.blockingItems.length > 0) {
    lines.push('OPEN FOUNDATIONAL BLOCKERS:');
    data.blockingItems.forEach((b) => lines.push(`- ${b}`));
    lines.push('');
  }

  lines.push('ORIGINAL BRIEF:');
  lines.push(safeBrief);
  lines.push('');

  lines.push(`CONFIRMED ITEMS (${data.confirmedItems.length}):`);
  if (data.confirmedItems.length === 0) lines.push('- None confirmed yet');
  data.confirmedItems.forEach((i) =>
    lines.push(`- ${i.name}: ${i.description}${i.evidence ? ` [Quote: "${i.evidence}"]` : ''}`)
  );
  lines.push('');

  lines.push(`UNCLEAR ITEMS (${data.unclearItems.length}):`);
  if (data.unclearItems.length === 0) lines.push('- None');
  data.unclearItems.forEach((i) => lines.push(`- ${i.name}: ${i.description}`));
  lines.push('');

  lines.push(`MISSING ITEMS (${data.missingItems.length}):`);
  if (data.missingItems.length === 0) lines.push('- None');
  data.missingItems.forEach((i) => lines.push(`- ${i.name}: ${i.description}`));
  lines.push('');

  if (data.answeredClarifications.length > 0) {
    lines.push('CLIENT-ANSWERED CLARIFICATIONS:');
    data.answeredClarifications.forEach((a) => lines.push(`- Q: ${a.question}\n  A: ${a.answer}`));
    lines.push('');
  }

  if (data.openQuestions.length > 0) {
    lines.push('REMAINING OPEN QUESTIONS:');
    data.openQuestions.forEach((q) => lines.push(`- [${q.priority}] ${q.question}`));
    lines.push('');
  }

  if (data.deliverables.length > 0) {
    lines.push('EARS DELIVERABLES:');
    data.deliverables.forEach((d) =>
      lines.push(`- [${d.earsType} | ${d.priority} | ${d.status}] ${d.statement}`)
    );
    lines.push('');
  }

  lines.push('Generated by Veronica — Evidence-Locked Requirements Verifier | Team Six Spartans');
  const text = lines.join('\n');

  const statusColor =
    data.aiRecommendedStatus === 'READY'
      ? '#10B981'
      : data.aiRecommendedStatus === 'CAUTION'
      ? '#F59E0B'
      : '#F43F5E';

  const listItemsHtml = (
    items: Array<{ title: string; detail?: string }>
  ): string =>
    items.length === 0
      ? '<li style="color:#94A3B8;font-size:13px;">None</li>'
      : items
          .map(
            (item) =>
              `<li style="margin:6px 0;color:#E2E8F0;font-size:13px;"><strong>${escapeHtml(
                item.title
              )}</strong>${
                item.detail ? `: <span style="color:#CBD5E1;">${escapeHtml(item.detail)}</span>` : ''
              }</li>`
          )
          .join('');

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#060D1F;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#F1F5F9;">
  <div style="max-width:680px;margin:0 auto;background:#0F1D3D;border:1px solid #1E3A5F;border-radius:12px;overflow:hidden;">
    <div style="padding:20px 24px;border-bottom:1px solid #1E3A5F;background:#09142B;">
      <div style="font-size:12px;color:#38BDF8;font-weight:700;letter-spacing:0.06em;">VERONICA · BUILDER HANDOFF</div>
      <h1 style="margin:6px 0 4px;font-size:20px;color:#F1F5F9;">${escapeHtml(data.projectTitle)}</h1>
      <div style="font-size:13px;color:#94A3B8;">${escapeHtml(data.projectType)} · ${escapeHtml(data.projectDomain)} · ${escapeHtml(data.detectedLanguage)}</div>
      <div style="margin-top:12px;display:inline-block;padding:6px 12px;border-radius:8px;border:1px solid ${statusColor};color:${statusColor};font-family:monospace;font-size:13px;font-weight:700;">
        Readiness ${escapeHtml(String(data.readinessScore))}/100 · ${escapeHtml(data.aiRecommendedStatus)}
      </div>
    </div>
    <div style="padding:20px 24px;">
      ${
        data.clientName || data.replyToEmail
          ? `<p style="margin:0 0 12px;font-size:13px;color:#CBD5E1;"><strong>Client:</strong> ${escapeHtml(
              data.clientName || 'Not specified'
            )}${data.replyToEmail ? ` (${escapeHtml(data.replyToEmail)})` : ''}</p>`
          : ''
      }
      ${
        data.includeEnglishTranslation && data.englishTranslationSummary
          ? `<div style="margin:0 0 16px;padding:12px;background:#09142B;border-left:3px solid #38BDF8;border-radius:6px;">
              <div style="font-size:11px;font-weight:700;color:#38BDF8;margin-bottom:4px;">ENGLISH TRANSLATION SUMMARY</div>
              <div style="font-size:13px;color:#E2E8F0;line-height:1.5;">${escapeHtml(data.englishTranslationSummary)}</div>
            </div>`
          : ''
      }
      ${
        data.blockingItems.length > 0
          ? `<div style="margin:0 0 16px;padding:12px;background:#2A1220;border:1px solid #F43F5E;border-radius:8px;">
              <div style="font-size:11px;font-weight:700;color:#FDA4AF;margin-bottom:4px;">OPEN FOUNDATIONAL BLOCKERS</div>
              <ul style="margin:0;padding-left:18px;">${listItemsHtml(
                data.blockingItems.map((b) => ({ title: b }))
              )}</ul>
            </div>`
          : ''
      }
      <h2 style="font-size:14px;color:#7DD3FC;margin:16px 0 6px;">Client Brief (${escapeHtml(
        data.includePiiRedactedOnly ? 'PII-Redacted' : 'Standard'
      )})</h2>
      <div style="padding:12px;background:#09142B;border:1px solid #1E3A5F;border-radius:8px;font-size:13px;line-height:1.5;white-space:pre-wrap;color:#E2E8F0;">${escapeHtml(
        safeBrief
      )}</div>
      <h2 style="font-size:14px;color:#34D399;margin:18px 0 6px;">Confirmed Requirements (${data.confirmedItems.length})</h2>
      <ul style="margin:0;padding-left:18px;">${listItemsHtml(
        data.confirmedItems.map((i) => ({ title: i.name, detail: i.description }))
      )}</ul>
      <h2 style="font-size:14px;color:#FCD34D;margin:18px 0 6px;">Unclear Items (${data.unclearItems.length})</h2>
      <ul style="margin:0;padding-left:18px;">${listItemsHtml(
        data.unclearItems.map((i) => ({ title: i.name, detail: i.description }))
      )}</ul>
      <h2 style="font-size:14px;color:#FDA4AF;margin:18px 0 6px;">Missing Items (${data.missingItems.length})</h2>
      <ul style="margin:0;padding-left:18px;">${listItemsHtml(
        data.missingItems.map((i) => ({ title: i.name, detail: i.description }))
      )}</ul>
      ${
        data.answeredClarifications.length > 0
          ? `<h2 style="font-size:14px;color:#34D399;margin:18px 0 6px;">Clarified Answers</h2>
             <ul style="margin:0;padding-left:18px;">${listItemsHtml(
               data.answeredClarifications.map((a) => ({ title: a.question, detail: a.answer }))
             )}</ul>`
          : ''
      }
      ${
        data.openQuestions.length > 0
          ? `<h2 style="font-size:14px;color:#FCD34D;margin:18px 0 6px;">Open Questions</h2>
             <ul style="margin:0;padding-left:18px;">${listItemsHtml(
               data.openQuestions.map((q) => ({ title: q.priority, detail: q.question }))
             )}</ul>`
          : ''
      }
      ${
        data.deliverables.length > 0
          ? `<h2 style="font-size:14px;color:#7DD3FC;margin:18px 0 6px;">EARS Deliverables (${data.deliverables.length})</h2>
             <ul style="margin:0;padding-left:18px;">${listItemsHtml(
               data.deliverables.map((d) => ({
                 title: `${d.earsType} (${d.priority} · ${d.status})`,
                 detail: d.statement,
               }))
             )}</ul>`
          : ''
      }
    </div>
    <div style="padding:14px 24px;border-top:1px solid #1E3A5F;background:#09142B;font-size:11px;color:#94A3B8;text-align:center;">
      Veronica — Evidence-Locked Requirements Verifier | Team Six Spartans | Clarify. Align. Build.
    </div>
  </div>
</body>
</html>`;

  return { html, text };
}

// POST /api/send-to-builder
intelligenceRouter.post('/send-to-builder', async (req: Request, res: Response) => {
  const parsed = SendEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email payload. Check recipient email and fields.' });
    return;
  }

  const data = parsed.data;
  const rawDefault = (process.env.BUILDER_NOTIFY_EMAIL || '').trim();
  const recipient = data.useServerDefaultRecipient && rawDefault
    ? rawDefault
    : (data.recipientEmail || '').trim();

  const emailCheck = z.string().email().safeParse(recipient);
  if (!emailCheck.success && !data.previewOnly) {
    res.status(400).json({ error: 'Enter a valid builder email address.' });
    return;
  }

  const safeSubject = stripHeaderBreaks(data.subject);
  const safeRecipient = emailCheck.success ? stripHeaderBreaks(recipient) : '';
  const maskedRecipient = safeRecipient ? maskEmailAddress(safeRecipient) : 'not-set';
  const { html, text } = buildEmailBodies(data);
  const mailtoRecipient = data.useServerDefaultRecipient ? '' : safeRecipient;
  const mailtoUrl = `mailto:${encodeURIComponent(mailtoRecipient)}?subject=${encodeURIComponent(
    safeSubject
  )}&body=${encodeURIComponent(text.slice(0, 1800))}`;
  const timestampIso = new Date().toISOString();

  // Preview mode always succeeds without consuming rate limit or dispatching email
  if (data.previewOnly) {
    res.json({
      status: 'preview_only',
      provider: getEmailProviderConfig().name,
      maskedRecipient,
      subject: safeSubject,
      html,
      text,
      mailtoUrl,
      message: 'Preview generated locally. Review before sending to the builder.',
      timestampIso,
    });
    return;
  }

  // Enforce explicit user approval for sends
  if (!data.approveAndSendConfirmed) {
    res.status(400).json({ error: 'Explicit user confirmation is required before sending.' });
    return;
  }

  // Rate limit sends per IP
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const rl = checkEmailRateLimit(clientIp);
  if (!rl.allowed) {
    res.status(429).json({
      error: `Please wait ${rl.retryAfterSec ?? 10}s before sending another email.`,
    });
    return;
  }

  const emailCfg = getEmailProviderConfig();
  if (!emailCfg.configured) {
    res.json({
      status: 'preview_only',
      provider: 'none',
      maskedRecipient,
      subject: safeSubject,
      html,
      text,
      mailtoUrl,
      message:
        'No server email provider (RESEND_API_KEY / SMTP) is configured. Use Preview, Open in Email App, or Copy Email Body.',
      timestampIso,
    });
    return;
  }

  const dispatch = await dispatchServerEmail({
    to: safeRecipient,
    replyTo: data.replyToEmail ? stripHeaderBreaks(data.replyToEmail) : undefined,
    subject: safeSubject,
    html,
    text,
  });

  if (dispatch.ok) {
    res.json({
      status: 'sent',
      provider: dispatch.provider,
      maskedRecipient,
      subject: safeSubject,
      html,
      text,
      mailtoUrl,
      message: dispatch.usedFallback
        ? `Delivered via SMTP backup to ${maskedRecipient}.`
        : `Delivered via ${dispatch.provider === 'resend' ? 'Resend' : 'SMTP'} to ${maskedRecipient}.`,
      timestampIso,
    });
    return;
  }

  res.json({
    status: 'failed',
    provider: dispatch.provider,
    maskedRecipient,
    subject: safeSubject,
    html,
    text,
    mailtoUrl,
    message: dispatch.isResendSandboxBlock
      ? 'Resend is in testing mode (unverified sender domain), so it only allows sending to the Resend account owner. Verify a domain in Resend or use Open in Email App / Copy Email Body.'
      : 'Email provider dispatch failed. You can still use Open in Email App or Copy Email Body.',
    timestampIso,
  });
});

// ---------- Guided Helpline Escalation (POST /api/helpline/escalate & /helpline/escalate) ----------
const HelplineEscalateSchema = z.object({
  category: z.enum([
    'Blocked Requirements',
    'Ambiguity / Scope Conflict',
    'Client Sign-Off Issue',
    'Privacy / PII Question',
    'Technical Error',
  ]),
  summary: z.string().min(8).max(1500),
  replyToEmail: z.string().email().max(254).optional().or(z.literal('')),
  currentView: z.string().max(64).optional(),
  briefTitle: z.string().max(160).optional(),
  readinessScore: z.number().min(0).max(100).optional(),
});

function generateTicketId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `HV-${suffix}`;
}

export async function handleHelplineEscalate(req: Request, res: Response): Promise<void> {
  const parsed = HelplineEscalateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please choose a category and describe the blocker (at least 8 characters).' });
    return;
  }

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const rl = checkEmailRateLimit(clientIp);
  if (!rl.allowed) {
    res.status(429).json({
      error: `Please wait ${rl.retryAfterSec ?? 10}s before submitting another escalation.`,
    });
    return;
  }

  const data = parsed.data;
  const ticketId = generateTicketId();
  const timestampIso = new Date().toISOString();
  const redactedSummary = redactPii(data.summary.trim()).redactedText;
  const safeBriefTitle = data.briefTitle
    ? redactPii(stripHeaderBreaks(data.briefTitle.trim())).redactedText.slice(0, 120)
    : 'Untitled Workspace Brief';
  const safeReplyTo = data.replyToEmail ? stripHeaderBreaks(data.replyToEmail.trim()) : '';
  const maskedReplyEmail = safeReplyTo ? maskEmailAddress(safeReplyTo) : null;

  const defaultRecipient = (process.env.BUILDER_NOTIFY_EMAIL || '').trim();
  const emailCheck = z.string().email().safeParse(defaultRecipient);
  const safeRecipient = emailCheck.success ? stripHeaderBreaks(defaultRecipient) : '';
  const maskedRecipient = safeRecipient ? maskEmailAddress(safeRecipient) : 'not-set';

  const subject = stripHeaderBreaks(`[Veronica Helpline ${ticketId}] ${data.category}`);
  const plainText = [
    `Veronica Guided Helpline Escalation`,
    `Ticket ID: ${ticketId}`,
    `Category: ${data.category}`,
    `Brief: ${safeBriefTitle}`,
    typeof data.readinessScore === 'number' ? `Readiness: ${Math.round(data.readinessScore)}/100` : '',
    data.currentView ? `View: ${data.currentView}` : '',
    maskedReplyEmail ? `Reply-To (masked): ${maskedReplyEmail}` : '',
    `Timestamp: ${timestampIso}`,
    '',
    'Summary (PII-Redacted):',
    redactedSummary,
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;background:#060D1F;color:#F1F5F9;padding:24px;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#38BDF8;font-size:18px;">Veronica Helpline Escalation · ${escapeHtml(ticketId)}</h2>
      <p style="margin:0 0 16px;color:#94A3B8;font-size:13px;">Category: <strong style="color:#F1F5F9;">${escapeHtml(data.category)}</strong> · Brief: ${escapeHtml(safeBriefTitle)}</p>
      <div style="background:#0F1D3D;border:1px solid #1E3A5F;border-radius:8px;padding:14px;font-size:13px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(redactedSummary)}</div>
      <p style="margin:14px 0 0;font-size:12px;color:#94A3B8;">Readiness: ${typeof data.readinessScore === 'number' ? `${Math.round(data.readinessScore)}/100` : 'N/A'} · Logged: ${escapeHtml(timestampIso)}</p>
    </div>
  `;

  // Do not expose server default recipient address inside unauthenticated client mailto links
  const mailtoUrl = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plainText)}`;

  const emailCfg = getEmailProviderConfig();
  if (!emailCfg.configured || !safeRecipient) {
    res.json({
      ticketId,
      status: 'preview_only',
      provider: emailCfg.name,
      maskedRecipient,
      mailtoUrl,
      redactedSummary,
      maskedReplyEmail,
      message:
        'Ticket logged locally. Configure RESEND_API_KEY / SMTP and BUILDER_NOTIFY_EMAIL to dispatch emails automatically.',
      timestampIso,
    });
    return;
  }

  const dispatch = await dispatchServerEmail({
    to: safeRecipient,
    replyTo: safeReplyTo || undefined,
    subject,
    html,
    text: plainText,
  });

  if (dispatch.ok) {
    res.json({
      ticketId,
      status: 'sent',
      provider: dispatch.provider,
      maskedRecipient,
      mailtoUrl,
      redactedSummary,
      maskedReplyEmail,
      message: dispatch.usedFallback
        ? `Escalation ${ticketId} dispatched via SMTP backup to ${maskedRecipient}.`
        : `Escalation ${ticketId} dispatched via ${dispatch.provider === 'resend' ? 'Resend' : 'SMTP'} to ${maskedRecipient}.`,
      timestampIso,
    });
    return;
  }

  res.json({
    ticketId,
    status: 'failed',
    provider: dispatch.provider,
    maskedRecipient,
    mailtoUrl,
    redactedSummary,
    maskedReplyEmail,
    message: dispatch.isResendSandboxBlock
      ? 'Resend is in testing mode (unverified sender domain). Ticket is still saved with a mailto fallback.'
      : 'Email dispatch failed — ticket is still saved with a mailto fallback.',
    timestampIso,
  });
}

intelligenceRouter.post('/helpline/escalate', helplineRouteLimiter, handleHelplineEscalate);
