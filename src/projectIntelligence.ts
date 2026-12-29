import type { AnalysisResult, ReadinessResult } from './types.ts';

export type DynamicRequirementPriority = 'foundational' | 'flexible' | 'optional';
export type DynamicRequirementStatus = 'confirmed' | 'unclear' | 'missing';
export type DynamicRequirementOrigin =
  | 'explicit'
  | 'inferred'
  | 'suggested'
  | 'user_added';
export type DynamicApprovalStatus =
  | 'approved'
  | 'pending'
  | 'rejected'
  | 'undecided';

export interface DynamicRequirement {
  id: string;
  name: string;
  description: string;
  priority: DynamicRequirementPriority;
  status: DynamicRequirementStatus;
  classification_reason: string;
  evidence_quote: string | null;
  char_start: number | null;
  char_end: number | null;
  origin: DynamicRequirementOrigin;
  approval_status: DynamicApprovalStatus;
  is_domain_relevant: boolean;
}

export type DynamicQuestionPriority =
  | 'critical_blocker'
  | 'addon_enhancement'
  | 'optional';

export type DynamicAnswerStatus =
  | 'pending'
  | 'answered'
  | 'skipped'
  | 'undecided';

export interface DynamicClarificationQuestion {
  id: string;
  related_requirement_id: string;
  question_text: string;
  question_language: string;
  reason: string;
  priority: DynamicQuestionPriority;
  options: string[];
  answer_status: DynamicAnswerStatus;
  user_answer: string | null;
}

export interface ContextualCompletenessHint {
  id: string;
  label: string;
  adaptedFrom: string;
  status: 'present' | 'missing' | 'not_applicable';
  reason: string;
}

export interface ProjectIntelligenceResult {
  engineMode: 'ai' | 'fallback';
  engineNotice: string | null;
  modelUsed: string | null;
  redactedText: string;
  detectedLanguage: string;
  detectedScript: string;
  questionLanguage: string;
  projectType: string;
  projectDomain: string;
  isNonSoftwareProject: boolean;
  englishTranslationSummary: string | null;
  purposeIsClear: boolean;
  aiRecommendedStatus: 'BLOCKED' | 'CAUTION' | 'READY';
  blockingFoundationalIds: string[];
  contextualCompletenessHints: ContextualCompletenessHint[];
  requirements: DynamicRequirement[];
  questions: DynamicClarificationQuestion[];
  readinessScore: number;
  readinessReasoning: string;
  analyzedAtIso: string;
}

export interface HealthStatus {
  ok?: boolean;
  hasGeminiKey?: boolean;
  hasResendKey?: boolean;
  hasSmtp?: boolean;
  hasFirebaseConfig?: boolean;
  piiVaultPersistent?: boolean;
  vaultMode?: 'persistent' | 'ephemeral';
  hasJiraConfig?: boolean;
  hasTrelloConfig?: boolean;
  hasNotionConfig?: boolean;
  hasWebhookSecret?: boolean;
  hasWhatsAppWebhook?: boolean;
  hasServerPdf?: boolean;
  aiConfigured: boolean;
  emailProviderConfigured: boolean;
  emailProviderName: 'resend' | 'smtp' | 'none';
  defaultBuilderEmailMasked: string | null;
  model: string;
}

export interface TripwireServerResult {
  engineMode: 'ai' | 'fallback';
  engineNotice: string | null;
  modelUsed: string | null;
  detectedLanguage: string;
  inputText: string;
  matches: Array<{
    id: string;
    clauseKey: string;
    category: 'New Scope' | 'Clarification' | 'Contradiction';
    clause: string;
    char_start: number;
    char_end: number;
    reason: string;
    impactNote: string;
    scheduleRisk: 'Low' | 'Medium' | 'High' | 'Critical';
    costRisk: 'Low' | 'Medium' | 'High' | 'Critical';
    scopeRisk: 'Low' | 'Medium' | 'High' | 'Critical';
    suggestedEarsStatement?: string;
  }>;
  counts: {
    newScope: number;
    clarification: number;
    contradiction: number;
  };
  impact: {
    schedule: 'Low' | 'Medium' | 'High' | 'Critical';
    cost: 'Low' | 'Medium' | 'High' | 'Critical';
    scope: 'Low' | 'Medium' | 'High' | 'Critical';
    overall: 'Low' | 'Medium' | 'High' | 'Critical';
    headline: string;
  };
  emailReply: string;
  whatsappReply: string;
}

export interface SendBuilderEmailPayload {
  recipientEmail?: string;
  useServerDefaultRecipient?: boolean;
  clientName?: string;
  replyToEmail?: string;
  subject: string;
  projectTitle: string;
  projectType: string;
  projectDomain: string;
  detectedLanguage: string;
  readinessScore: number;
  aiRecommendedStatus: 'BLOCKED' | 'CAUTION' | 'READY';
  includePiiRedactedOnly: boolean;
  includeEnglishTranslation: boolean;
  englishTranslationSummary: string | null;
  briefText: string;
  confirmedItems: Array<{ name: string; description: string; evidence?: string | null }>;
  unclearItems: Array<{ name: string; description: string }>;
  missingItems: Array<{ name: string; description: string }>;
  blockingItems: string[];
  openQuestions: Array<{ question: string; priority: string }>;
  answeredClarifications: Array<{ question: string; answer: string }>;
  deliverables: Array<{ earsType: string; statement: string; priority: string; status: string }>;
  previewOnly?: boolean;
  approveAndSendConfirmed?: boolean;
}

export interface SendBuilderEmailResponse {
  status: 'sent' | 'preview_only' | 'failed';
  provider: 'resend' | 'smtp' | 'none';
  maskedRecipient: string;
  subject: string;
  html: string;
  text: string;
  mailtoUrl: string;
  message: string;
  timestampIso: string;
}

export interface DeliveryReceiptEntry {
  id: string;
  timestampIso: string;
  maskedRecipient: string;
  channel: string;
  status: 'Sent' | 'Preview Only' | 'Failed';
  note: string;
}

export const QUESTION_LANGUAGE_PRESETS = [
  'Match Input Language',
  'English',
  'Hindi',
  'Marathi',
  'Spanish',
  'French',
  'German',
  'Arabic',
] as const;

/**
 * Deterministic UTF-16 substring offset verifier.
 * Always recomputes exact char_start/char_end indices from the redacted source text.
 */
export function verifyEvidenceOffset(
  sourceText: string,
  candidateQuote: string | null | undefined
): { evidence_quote: string; char_start: number; char_end: number } | null {
  if (!sourceText || !candidateQuote) return null;
  const cleaned = candidateQuote.trim();
  if (cleaned.length < 2) return null;

  let idx = sourceText.indexOf(cleaned);
  if (idx !== -1) {
    return {
      evidence_quote: sourceText.slice(idx, idx + cleaned.length),
      char_start: idx,
      char_end: idx + cleaned.length,
    };
  }

  idx = sourceText.toLowerCase().indexOf(cleaned.toLowerCase());
  if (idx !== -1) {
    return {
      evidence_quote: sourceText.slice(idx, idx + cleaned.length),
      char_start: idx,
      char_end: idx + cleaned.length,
    };
  }

  return null;
}

export interface DetectedLanguageInfo {
  language: string;
  script: string;
  isNonEnglish: boolean;
}

/**
 * Unicode-script language detection used for offline fallback and UI hints.
 */
export function detectLanguageAndScript(text: string): DetectedLanguageInfo {
  const sample = text.trim();
  if (!sample) {
    return { language: 'English', script: 'Latin', isNonEnglish: false };
  }

  if (/[\u0900-\u097F]/.test(sample)) {
    const marathiSignals = /(आहे|आम्हाला|हवे|माझ्या|करायचे|साठी|तयार|लवकर|पाहिजे|आणि|नाही|माझा)/u;
    const isMarathi = marathiSignals.test(sample);
    return {
      language: isMarathi ? 'Marathi' : 'Hindi',
      script: 'Devanagari',
      isNonEnglish: true,
    };
  }
  if (/[\u0600-\u06FF]/.test(sample)) {
    return { language: 'Arabic', script: 'Arabic', isNonEnglish: true };
  }
  if (/[\u0400-\u04FF]/.test(sample)) {
    return { language: 'Russian / Cyrillic', script: 'Cyrillic', isNonEnglish: true };
  }
  if (/[\u3040-\u30FF]/.test(sample)) {
    return { language: 'Japanese', script: 'Japanese (Kana/Kanji)', isNonEnglish: true };
  }
  if (/[\uAC00-\uD7AF]/.test(sample)) {
    return { language: 'Korean', script: 'Hangul', isNonEnglish: true };
  }
  if (/[\u4E00-\u9FFF]/.test(sample)) {
    return { language: 'Chinese', script: 'Han (CJK)', isNonEnglish: true };
  }
  if (/[\u0B80-\u0BFF]/.test(sample)) {
    return { language: 'Tamil', script: 'Tamil', isNonEnglish: true };
  }
  if (/[\u0C00-\u0C7F]/.test(sample)) {
    return { language: 'Telugu', script: 'Telugu', isNonEnglish: true };
  }
  if (/[\u0980-\u09FF]/.test(sample)) {
    return { language: 'Bengali', script: 'Bengali', isNonEnglish: true };
  }

  const lower = sample.toLowerCase();
  if (
    /\b(necesito|quiero|plataforma|para|clases|horarios|recordatorios|página|aplicación|reservas|entrega|con)\b/i.test(
      sample
    )
  ) {
    return { language: 'Spanish', script: 'Latin', isNonEnglish: true };
  }
  if (
    /\b(bonjour|besoin|plateforme|pour|avec|application|livraison|réservation|site web)\b/i.test(
      sample
    )
  ) {
    return { language: 'French', script: 'Latin', isNonEnglish: true };
  }
  if (
    /\b(ich brauche|möchte|für|mit|plattform|buchung|lieferung|anwendung|webseite)\b/i.test(
      sample
    )
  ) {
    return { language: 'German', script: 'Latin', isNonEnglish: true };
  }
  if (
    /\b(preciso|quero|plataforma|para|com|agendamento|entrega|aplicativo|aulas)\b/i.test(
      sample
    )
  ) {
    return { language: 'Portuguese', script: 'Latin', isNonEnglish: true };
  }

  const marathiRomanCues = ['mala', 'pahije', 'aahe', 'havi', 'karaycha', 'majhya', 'sathi', 'shahar'];
  const hinglishCues = ['mujhe', 'chahiye', 'banana', 'hai', 'aur', 'mein', 'jaldi', 'baad', 'dekhenge', 'banao', 'karna'];
  const mHits = marathiRomanCues.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower)).length;
  const hHits = hinglishCues.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower)).length;

  if (mHits >= 2) {
    return {
      language: 'Marathi-English (Code-Mixed)',
      script: 'Latin (Code-Mixed)',
      isNonEnglish: true,
    };
  }
  if (hHits >= 2) {
    return {
      language: 'Hinglish (Code-Mixed)',
      script: 'Latin (Code-Mixed)',
      isNonEnglish: true,
    };
  }

  return { language: 'English', script: 'Latin', isNonEnglish: false };
}

function makeReq(
  sourceText: string,
  spec: {
    id: string;
    name: string;
    description: string;
    priority: DynamicRequirementPriority;
    status: DynamicRequirementStatus;
    classification_reason: string;
    quoteCandidate?: string | null;
    origin: DynamicRequirementOrigin;
    approval_status?: DynamicApprovalStatus;
    is_domain_relevant?: boolean;
  }
): DynamicRequirement {
  const verified = verifyEvidenceOffset(sourceText, spec.quoteCandidate);
  const safeOrigin: DynamicRequirementOrigin =
    spec.origin === 'explicit' && !verified ? 'inferred' : spec.origin;
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    priority: spec.priority,
    status: spec.status,
    classification_reason: spec.classification_reason,
    evidence_quote: verified?.evidence_quote ?? null,
    char_start: verified?.char_start ?? null,
    char_end: verified?.char_end ?? null,
    origin: safeOrigin,
    approval_status: spec.approval_status ?? (spec.status === 'confirmed' && verified ? 'approved' : 'pending'),
    is_domain_relevant: spec.is_domain_relevant ?? true,
  };
}

function firstMatchingPhrase(text: string, patterns: RegExp[]): string | null {
  for (const pat of patterns) {
    const m = text.match(pat);
    if (m && m[0]) return m[0];
  }
  return null;
}

function resolveEffectiveQuestionLanguage(
  requested: string,
  detected: string
): string {
  const trimmed = requested.trim();
  if (!trimmed || trimmed === 'Match Input Language') {
    return detected;
  }
  return trimmed;
}

/**
 * Computes contextual Readiness Gate status applying the Hard Blocker rule:
 * any unresolved mandatory Foundational requirement blocks READY regardless of score.
 */
export function evaluateHardBlockerGate(
  requirements: DynamicRequirement[],
  numericScore: number
): {
  zone: 'BLOCKED' | 'CAUTION' | 'READY';
  gateLabel: string;
  blockingFoundationalIds: string[];
  blockingFoundationalNames: string[];
} {
  const activeFoundational = requirements.filter(
    (r) =>
      r.priority === 'foundational' &&
      r.is_domain_relevant &&
      r.approval_status !== 'rejected'
  );

  const blockers = activeFoundational.filter(
    (r) => r.status !== 'confirmed' || r.approval_status === 'undecided'
  );

  const blockingFoundationalIds = blockers.map((b) => b.id);
  const blockingFoundationalNames = blockers.map((b) => b.name);

  if (numericScore >= 80 && blockers.length === 0) {
    return {
      zone: 'READY',
      gateLabel: 'READY — Builder-Ready Spec Unlocked',
      blockingFoundationalIds,
      blockingFoundationalNames,
    };
  }

  if (blockers.length > 0 && numericScore >= 60) {
    return {
      zone: 'CAUTION',
      gateLabel: `CAUTION — ${blockers.length} Foundational Blocker${blockers.length > 1 ? 's' : ''} Open`,
      blockingFoundationalIds,
      blockingFoundationalNames,
    };
  }

  if (blockers.length > 0 && numericScore < 60) {
    return {
      zone: 'BLOCKED',
      gateLabel: 'BLOCKED — Foundational Requirements Unresolved',
      blockingFoundationalIds,
      blockingFoundationalNames,
    };
  }

  if (numericScore >= 60) {
    return {
      zone: 'CAUTION',
      gateLabel: 'CAUTION — Explicit Assumptions Flagged',
      blockingFoundationalIds,
      blockingFoundationalNames,
    };
  }

  return {
    zone: 'BLOCKED',
    gateLabel: 'BLOCKED — Targeted Clarification Required',
    blockingFoundationalIds,
    blockingFoundationalNames,
  };
}

/**
 * Applies Hard Blocker rule on top of the existing ReadinessResult so the
 * gauge and status banner reflect unresolved Foundational items accurately.
 */
export function applyContextualGateToReadiness(
  baseReadiness: ReadinessResult,
  requirements: DynamicRequirement[]
): ReadinessResult & {
  aiRecommendedStatus: 'BLOCKED' | 'CAUTION' | 'READY';
  blockingFoundationalNames: string[];
} {
  if (requirements.length === 0) {
    return {
      ...baseReadiness,
      aiRecommendedStatus: baseReadiness.zone,
      blockingFoundationalNames: [],
    };
  }
  const gate = evaluateHardBlockerGate(requirements, baseReadiness.total);
  return {
    ...baseReadiness,
    zone: gate.zone,
    gateLabel: gate.gateLabel,
    aiRecommendedStatus: gate.zone,
    blockingFoundationalNames: gate.blockingFoundationalNames,
  };
}

/**
 * Open-ended deterministic rule-based fallback intelligence engine.
 * Works cleanly with zero API keys or network access across software, non-tech,
 * physical, and multilingual briefs.
 */
export function buildFallbackIntelligence(
  redactedText: string,
  requestedQuestionLanguage: string,
  notice: string | null = 'Running local rule-based analysis while AI engine is unavailable.'
): ProjectIntelligenceResult {
  const langInfo = detectLanguageAndScript(redactedText);
  const questionLanguage = resolveEffectiveQuestionLanguage(
    requestedQuestionLanguage,
    langInfo.language
  );
  const lower = redactedText.toLowerCase();

  let projectType = 'Custom Project';
  let projectDomain = 'General';
  let isNonSoftwareProject = false;
  let englishTranslationSummary: string | null = null;
  let purposeIsClear = true;
  const requirements: DynamicRequirement[] = [];
  const questions: DynamicClarificationQuestion[] = [];

  const wordCount = redactedText.trim().split(/\s+/).filter(Boolean).length;
  const isVaguePurpose =
    wordCount < 6 ||
    /^(make|build|create|need)\s+(something|a website|an app|a system|it|this)\b\.?$/i.test(
      redactedText.trim()
    );

  // Domain detection across software and physical/real-world projects
  const isTerraceOrConstruction =
    /(terrace|rooftop|sq\s*ft|square\s*feet|renovat|rainwater|ventilation|covered workspace|construction|interior|plumbing|roof)/i.test(
      redactedText
    );
  const isYogaSpanish =
    /(clases de yoga|reservas de clases|horarios|recordatorios)/i.test(redactedText);
  const isBakeryHindi =
    /(बेकरी|ऑनलाइन ऑर्डर|डिलीवरी)/u.test(redactedText);
  const isDriverSafety =
    /(driver safety|fleet safety|fatigue|dashcam|collision|driver alert|road safety|driving behavior|telematics|sos alert)/i.test(
      redactedText
    );
  const isPhotography =
    /(photography|photographer|portfolio|photo gallery|shoot booking|wedding photos|albums|gallery)/i.test(
      redactedText
    );
  const isEcommerce =
    /(e-?commerce|online store|online shop|cart|checkout|catalog|products?|inventory|payment gateway|shopify)/i.test(
      redactedText
    );

  if (isVaguePurpose && !isTerraceOrConstruction && !isYogaSpanish && !isBakeryHindi) {
    purposeIsClear = false;
    projectType = 'Undefined Initiative';
    projectDomain = 'Discovery Required';

    requirements.push(
      makeReq(redactedText, {
        id: 'req-purpose-core',
        name: 'Primary Project Purpose',
        description: 'Define the core problem this project solves and its primary outcome.',
        priority: 'foundational',
        status: 'missing',
        classification_reason: 'Without a clear goal, scope and effort cannot be estimated accurately.',
        origin: 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-purpose-audience',
        name: 'Primary Users & Beneficiaries',
        description: 'Identify who will use or benefit from the finished work.',
        priority: 'foundational',
        status: 'missing',
        classification_reason: 'Audience requirements determine workflows, language, and accessibility.',
        origin: 'suggested',
      })
    );

    questions.push(
      {
        id: 'dq-purpose-1',
        related_requirement_id: 'req-purpose-core',
        question_text: 'What main problem should this project solve, and what outcome matters most?',
        question_language: questionLanguage,
        reason: 'The current description is too brief to infer concrete deliverables.',
        priority: 'critical_blocker',
        options: [
          'Sell products or take bookings online',
          'Showcase work and capture inquiries',
          'Streamline an internal or field workflow',
          'Deliver a physical space or service project',
        ],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-purpose-2',
        related_requirement_id: 'req-purpose-audience',
        question_text: 'Who are the primary users, customers, or stakeholders for this?',
        question_language: questionLanguage,
        reason: 'Clarifying the target group prevents building irrelevant features.',
        priority: 'critical_blocker',
        options: ['Local consumers', 'Online shoppers', 'Internal staff / team', 'Business clients (B2B)'],
        answer_status: 'pending',
        user_answer: null,
      }
    );
  } else if (isTerraceOrConstruction) {
    isNonSoftwareProject = true;
    projectType = 'Terrace Renovation & Covered Workspace';
    projectDomain = 'Architecture & Construction';

    const areaQuote = firstMatchingPhrase(redactedText, [/\b\d[\d,]*\s*(?:sq\.?\s*ft|square\s*feet|sqft)\b/i]);
    const workspaceQuote = firstMatchingPhrase(redactedText, [/covered\s+workspace/i, /workspace/i]);
    const ventQuote = firstMatchingPhrase(redactedText, [/ventilation/i, /airflow/i]);
    const rainQuote = firstMatchingPhrase(redactedText, [/rainwater\s+harvesting/i, /rainwater/i]);

    requirements.push(
      makeReq(redactedText, {
        id: 'req-terrace-area',
        name: 'Area & Structural Load Capacity',
        description: areaQuote
          ? `Terrace footprint stated as "${areaQuote}". Structural load audit required before framing.`
          : 'Confirm exact terrace dimensions and structural load tolerance.',
        priority: 'foundational',
        status: areaQuote ? 'unclear' : 'missing',
        classification_reason: 'Covered roofing adds wind and dead loads requiring structural engineer sign-off.',
        quoteCandidate: areaQuote,
        origin: areaQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-terrace-enclosure',
        name: 'Covered Workspace Framing & Waterproofing',
        description: 'Define roof material (insulated sheet, polycarbonate, tensile, or RCC), side enclosure, and waterproofing.',
        priority: 'foundational',
        status: workspaceQuote ? 'unclear' : 'missing',
        classification_reason: 'Material grade and weatherproofing drive most of the cost and durability.',
        quoteCandidate: workspaceQuote,
        origin: workspaceQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-terrace-ventilation',
        name: 'Ventilation & Thermal Comfort',
        description: 'Specify cross-ventilation openings, louver vents, exhaust fans, or AC electrical points.',
        priority: 'foundational',
        status: ventQuote ? 'unclear' : 'missing',
        classification_reason: 'Explicitly requested feature needs measurable airflow or cooling criteria.',
        quoteCandidate: ventQuote,
        origin: ventQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-terrace-rainwater',
        name: 'Rainwater Harvesting Capture & Storage',
        description: 'Confirm gutter slope, first-flush filtration, tank capacity (liters), and overflow routing.',
        priority: 'foundational',
        status: rainQuote ? 'unclear' : 'missing',
        classification_reason: 'Harvesting layout impacts roof slope and plumbing before fabrication starts.',
        quoteCandidate: rainQuote,
        origin: rainQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-terrace-permits',
        name: 'Local Permits & Society NOC',
        description: 'Verify municipal setback norms and housing society approvals before work begins.',
        priority: 'foundational',
        status: 'missing',
        classification_reason: 'Rooftop construction frequently requires local clearance to avoid stop-work orders.',
        origin: 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-terrace-interior',
        name: 'Electrical, Lighting & Flooring Finish',
        description: 'Power outlets, task lighting, internet conduits, and anti-skid flooring specification.',
        priority: 'flexible',
        status: 'missing',
        classification_reason: 'Can be staged or adjusted in quality grade to fit the approved budget.',
        origin: 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-terrace-solar',
        name: 'Optional Solar Roof Readiness',
        description: 'Reserve roof mounting brackets or conduit for future solar panels.',
        priority: 'optional',
        status: 'missing',
        classification_reason: 'Low-cost future-proofing option not requested in the base brief.',
        origin: 'suggested',
      })
    );

    questions.push(
      {
        id: 'dq-terrace-1',
        related_requirement_id: 'req-terrace-enclosure',
        question_text: 'Which roofing and waterproofing approach do you prefer for the covered workspace?',
        question_language: questionLanguage,
        reason: 'Determines structural weight, heat insulation, and total budget.',
        priority: 'critical_blocker',
        options: ['Insulated PUF panel roof', 'Steel frame + polycarbonate sheets', 'Partial RCC slab + glass', 'Need engineer recommendation'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-terrace-2',
        related_requirement_id: 'req-terrace-rainwater',
        question_text: 'How should the harvested rainwater be stored or directed?',
        question_language: questionLanguage,
        reason: 'Gutter sizing and filtration depend on tank vs. groundwater recharge.',
        priority: 'critical_blocker',
        options: ['Overhead/surface tank (specify liters)', 'Underground recharge pit', 'Connect to existing building sump', 'Decide after site inspection'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-terrace-3',
        related_requirement_id: 'req-terrace-ventilation',
        question_text: 'What level of ventilation or cooling is needed inside the workspace?',
        question_language: questionLanguage,
        reason: 'Affects window placement, power load, and daily workspace comfort.',
        priority: 'critical_blocker',
        options: ['Natural cross-ventilation + louvers', 'Exhaust/ceiling fans + openable windows', 'Split AC-ready insulated enclosure'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-terrace-4',
        related_requirement_id: 'req-terrace-permits',
        question_text: 'Are municipal permits or society NOC approvals already arranged?',
        question_language: questionLanguage,
        reason: 'Prevents legal or schedule delays once fabrication starts.',
        priority: 'critical_blocker',
        options: ['Approvals already in place', 'Contractor to assist with drawings/NOC', 'Not required for temporary structure'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-terrace-5',
        related_requirement_id: 'req-terrace-interior',
        question_text: 'What interior finishing scope (flooring, lighting, power/Wi-Fi points) should be quoted?',
        question_language: questionLanguage,
        reason: 'Separates structural shell from interior fit-out budget.',
        priority: 'addon_enhancement',
        options: ['Basic shell + lighting only', 'Full office fit-out with desks & LAN', 'Client handles interiors separately'],
        answer_status: 'pending',
        user_answer: null,
      }
    );
  } else if (isYogaSpanish) {
    projectType = 'Class Booking & Scheduling Platform';
    projectDomain = 'Wellness & Fitness Booking';
    englishTranslationSummary =
      'Client needs a platform for booking yoga classes with class schedules and automated reminders.';

    const bookingQuote = firstMatchingPhrase(redactedText, [/reservas de clases de yoga/i, /reservas/i]);
    const scheduleQuote = firstMatchingPhrase(redactedText, [/horarios/i]);
    const reminderQuote = firstMatchingPhrase(redactedText, [/recordatorios/i]);

    const useEs = questionLanguage.toLowerCase().includes('spanish') || questionLanguage === 'Match Input Language';

    requirements.push(
      makeReq(redactedText, {
        id: 'req-yoga-booking',
        name: 'Yoga Class Booking Flow',
        description: 'Allow students to browse and reserve available yoga sessions.',
        priority: 'foundational',
        status: bookingQuote ? 'confirmed' : 'missing',
        classification_reason: 'Core user action explicitly named in the client request.',
        quoteCandidate: bookingQuote,
        origin: bookingQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-yoga-schedule',
        name: 'Schedule & Capacity Management',
        description: 'Display live class timetables, instructor slots, and seat limits.',
        priority: 'foundational',
        status: scheduleQuote ? 'confirmed' : 'missing',
        classification_reason: 'Timetables prevent double-booking and clarify class availability.',
        quoteCandidate: scheduleQuote,
        origin: scheduleQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-yoga-reminders',
        name: 'Automated Class Reminders',
        description: 'Send pre-class alerts via WhatsApp, SMS, or email.',
        priority: 'foundational',
        status: reminderQuote ? 'unclear' : 'missing',
        classification_reason: 'Reminder channel and timing must be defined before integration.',
        quoteCandidate: reminderQuote,
        origin: reminderQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-yoga-payments',
        name: 'Online Payments & Passes',
        description: 'Decide whether classes are paid online, via packs/memberships, or at the studio.',
        priority: 'foundational',
        status: 'missing',
        classification_reason: 'Payment flow affects checkout security and booking confirmation rules.',
        origin: 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-yoga-waitlist',
        name: 'Cancellation & Waitlist Rules',
        description: 'Define cut-off window for cancellations and automatic waitlist promotion.',
        priority: 'flexible',
        status: 'missing',
        classification_reason: 'Improves attendance management without blocking initial bookings.',
        origin: 'suggested',
      })
    );

    questions.push(
      {
        id: 'dq-yoga-1',
        related_requirement_id: 'req-yoga-reminders',
        question_text: useEs
          ? '¿Por qué canal quieres enviar los recordatorios de clase (WhatsApp, email o SMS)?'
          : 'Which channel should send automated class reminders (WhatsApp, email, or SMS)?',
        question_language: questionLanguage,
        reason: useEs
          ? 'Define la integración técnica y los costos por mensaje.'
          : 'Determines messaging integration and ongoing notification cost.',
        priority: 'critical_blocker',
        options: useEs
          ? ['Solo email', 'WhatsApp + email', 'SMS + email', 'Notificación en app']
          : ['Email only', 'WhatsApp + email', 'SMS + email', 'In-app push notification'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-yoga-2',
        related_requirement_id: 'req-yoga-payments',
        question_text: useEs
          ? '¿Las reservas incluirán pago en línea o se cobrará en el estudio?'
          : 'Should bookings require online payment or pay-at-studio?',
        question_language: questionLanguage,
        reason: useEs
          ? 'Afecta la pasarela de pago y la política de confirmación.'
          : 'Determines payment gateway scope and confirmation workflow.',
        priority: 'critical_blocker',
        options: useEs
          ? ['Pago en línea por clase', 'Paquetes / membresía mensual', 'Pago presencial en el estudio']
          : ['Online pay-per-class', 'Monthly membership / credit packs', 'Pay at studio'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-yoga-3',
        related_requirement_id: 'req-yoga-schedule',
        question_text: useEs
          ? '¿Cuántas sedes o instructores gestionarán horarios al lanzamiento?'
          : 'How many studios or instructors will manage schedules at launch?',
        question_language: questionLanguage,
        reason: useEs
          ? 'Define permisos de panel y filtros del calendario.'
          : 'Shapes admin permissions and calendar filtering complexity.',
        priority: 'critical_blocker',
        options: useEs
          ? ['1 sede, 1 instructor', '1 sede, varios instructores', 'Varias sedes']
          : ['1 studio, 1 instructor', '1 studio, multiple instructors', 'Multiple locations'],
        answer_status: 'pending',
        user_answer: null,
      }
    );
  } else if (isBakeryHindi) {
    projectType = 'Bakery Online Ordering & Delivery System';
    projectDomain = 'Food & Local Delivery';
    englishTranslationSummary =
      'Client wants to launch an online ordering and delivery setup for their bakery.';

    const orderQuote = firstMatchingPhrase(redactedText, [/ऑनलाइन ऑर्डर/u]);
    const deliveryQuote = firstMatchingPhrase(redactedText, [/डिलीवरी व्यवस्था/u, /डिलीवरी/u]);
    const bakeryQuote = firstMatchingPhrase(redactedText, [/बेकरी/u]);

    const useMr =
      questionLanguage.toLowerCase().includes('marathi') ||
      (questionLanguage === 'Match Input Language' &&
        /मराठी|हवे|हवी|आहे|असेल|मला|लवकर|तातडीने|आमच्या|तुमचे/u.test(redactedText));
    const useHi =
      !useMr &&
      (questionLanguage.toLowerCase().includes('hindi') ||
        questionLanguage === 'Match Input Language');
    const hasBakeryUrgency =
      /\b(asap|urgent|urgently|quickly|fast|immediately|jaldi|lavkar)\b|लवकर|तातडीने|त्वरित|लगेच|जल्दी|तुरंत|फौरन/iu.test(
        redactedText
      );

    requirements.push(
      makeReq(redactedText, {
        id: 'req-bakery-catalog',
        name: 'Bakery Menu & Custom Cake Catalog',
        description: 'Display bakery products with pricing, flavors, eggless tags, and custom cake options.',
        priority: 'foundational',
        status: bakeryQuote ? 'unclear' : 'missing',
        classification_reason: 'Product catalog structure determines ordering forms and prep lead times.',
        quoteCandidate: bakeryQuote,
        origin: bakeryQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-bakery-order',
        name: 'Online Order Placement',
        description: 'Allow customers to add items, select pickup/delivery slot, and submit orders.',
        priority: 'foundational',
        status: orderQuote ? 'confirmed' : 'missing',
        classification_reason: 'Core feature explicitly stated in Devanagari input.',
        quoteCandidate: orderQuote,
        origin: orderQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-bakery-delivery',
        name: 'Delivery Area & Dispatch Rules',
        description: 'Define delivery radius/pin codes, delivery fee, and whether riders are in-house or third-party.',
        priority: 'foundational',
        status: deliveryQuote ? 'unclear' : 'missing',
        classification_reason: 'Logistics scope strongly impacts checkout address validation and cost.',
        quoteCandidate: deliveryQuote,
        origin: deliveryQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-bakery-payment',
        name: 'Payment Options (UPI / COD)',
        description: 'Clarify UPI/card prepayment versus Cash on Delivery rules.',
        priority: 'foundational',
        status: 'missing',
        classification_reason: 'Bakery perishables often require advance payment to avoid fake orders.',
        origin: 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-bakery-alerts',
        name: 'Order Alerts via WhatsApp / Kitchen Slip',
        description: 'Instant order alert to bakery staff with delivery time slot.',
        priority: 'flexible',
        status: 'missing',
        classification_reason: 'Smooths operations and speeds preparation confirmation.',
        origin: 'suggested',
      })
    );

    questions.push(
      {
        id: 'dq-bakery-1',
        related_requirement_id: 'req-bakery-delivery',
        question_text: useMr
          ? 'डिलिव्हरी कोणत्या भागात (पिनकोड/किमी अंतर) आणि कोणत्या पद्धतीने करायची आहे?'
          : useHi
          ? 'डिलीवरी किस क्षेत्र (पिनकोड/किमी दायरा) में और किन डिलीवरी पार्टनर्स से होगी?'
          : 'What delivery radius/pin codes and fulfillment method will you use?',
        question_language: questionLanguage,
        reason: useMr
          ? 'यावरून डिलिव्हरी शुल्क आणि चेकआउट पत्त्याची पडताळणी ठरते.'
          : useHi
          ? 'इससे डिलीवरी चार्ज और चेकआउट पते की जाँच तय होती है।'
          : 'Determines delivery fee calculation and dispatch integration.',
        priority: 'critical_blocker',
        options: useMr
          ? ['स्वतःचे रायडर (5–10 किमी)', 'थर्ड-पार्टी कुरियर / डिलिव्हरी पार्टनर', 'स्टोअर पिकअप + स्थानिक डिलिव्हरी']
          : useHi
          ? ['खुद के राइडर (5–10 किमी)', 'थर्ड-पार्टी (Dunzo/Porter/आदि)', 'सिर्फ स्टोर पिकअप + लोकल डिलीवरी']
          : ['Own riders (5–10 km)', 'Third-party courier integration', 'Pickup + scheduled local slots'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-bakery-2',
        related_requirement_id: 'req-bakery-payment',
        question_text: useMr
          ? 'ग्राहकांसाठी कोणते पेमेंट पर्याय सुरू करायचे आहेत?'
          : useHi
          ? 'ग्राहकों के लिए कौन-से पेमेंट विकल्प चालू करने हैं?'
          : 'Which payment methods should customers use at checkout?',
        question_language: questionLanguage,
        reason: useMr
          ? 'कस्टम केक व पेरिशेबल ऑर्डरसाठी पेमेंट नियम व गेटवे सेटअप ठरतो.'
          : useHi
          ? 'कस्टम केक और पेरिशेबल ऑर्डर के लिए एडवांस पेमेंट नियम जरूरी हैं।'
          : 'Controls order confirmation rules and gateway setup.',
        priority: 'critical_blocker',
        options: useMr
          ? ['फक्त UPI / ऑनलाइन आगाऊ पेमेंट', 'UPI + कॅश ऑन डिलिव्हरी (COD)', 'कस्टम केकसाठी ५०% आगाऊ रक्कम']
          : useHi
          ? ['UPI / ऑनलाइन पेमेंट अनिवार्य', 'UPI + कैश ऑन डिलीवरी (COD)', '50% एडवांस कस्टम केक पर']
          : ['UPI / Online prepaid only', 'UPI + Cash on Delivery', '50% advance for custom cakes'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-bakery-3',
        related_requirement_id: 'req-bakery-catalog',
        question_text: useMr
          ? 'मेनूमध्ये कस्टम केक (फोटो/संदेश/वजन) ऑर्डर सुद्धा असतील का?'
          : useHi
          ? 'क्या मेन्यू में कस्टम केक (फोटो/संदेश/वजन) के ऑर्डर भी शामिल हैं?'
          : 'Will customers place custom cake orders (weight, message, photo reference)?',
        question_language: questionLanguage,
        reason: useMr
          ? 'कस्टम केकसाठी वेगळा ऑर्डर फॉर्म आणि तयारीचा वेळ आवश्यक असतो.'
          : useHi
          ? 'कस्टम केक के लिए अलग ऑर्डर फ़ॉर्म और प्रिपरेशन समय चाहिए।'
          : 'Custom cakes require extra fields and lead-time validation.',
        priority: 'critical_blocker',
        options: useMr
          ? ['हो — फोटो आणि संदेशासह', 'फक्त ठरलेले मेन्यू आयटम', 'दोन्ही — रेडी + कस्टम ऑर्डर']
          : useHi
          ? ['हाँ — फोटो और संदेश के साथ', 'सिर्फ तय मेन्यू आइटम', 'दोनों — रेडी + कस्टम ऑर्डर']
          : ['Yes — with photo & message input', 'Standard menu items only', 'Both ready & custom orders'],
        answer_status: 'pending',
        user_answer: null,
      }
    );

    if (hasBakeryUrgency) {
      questions.push({
        id: 'dq-bakery-deadline',
        related_requirement_id: 'req-bakery-order',
        question_text: useMr
          ? 'तुम्ही काम लवकर/तातडीने हवे असे म्हटले आहे — नेमकी लॉन्च तारीख किंवा किती आठवड्यांची मुदत आहे?'
          : useHi
          ? 'आपने काम जल्दी/तुरंत होने की बात की है — सटीक लॉन्च तारीख या कितने हफ्ते की डेडलाइन है?'
          : 'You mentioned this is urgent — what concrete target launch date or week count must we hit?',
        question_language: questionLanguage,
        reason: useMr
          ? 'मोजता येणारे वेळापत्रक व कामाची प्राधान्ये ठरवण्यासाठी नेमकी मुदत आवश्यक आहे.'
          : useHi
          ? 'सही समय-सीमा और प्राथमिकताएँ तय करने के लिए पक्की डेडलाइन जरूरी है।'
          : 'Replaces urgent phrasing with a concrete, verifiable launch schedule.',
        priority: 'critical_blocker',
        options: useMr
          ? ['१ आठवडा', '२ आठवडे', '१ महिना']
          : useHi
          ? ['1 हफ्ता', '2 हफ्ते', '1 महीना']
          : ['1 week', '2 weeks', '1 month'],
        answer_status: 'pending',
        user_answer: null,
      });
    }
  } else if (isDriverSafety) {
    projectType = 'Driver Safety Platform';
    projectDomain = 'Mobility, Fleet & Safety Tech';

    const coreQuote = firstMatchingPhrase(redactedText, [/driver safety/i, /fleet safety/i, /road safety/i]);
    const alertQuote = firstMatchingPhrase(redactedText, [/fatigue/i, /sos/i, /alert/i, /incident/i, /dashcam/i, /collision/i]);

    requirements.push(
      makeReq(redactedText, {
        id: 'req-safety-alert',
        name: 'Real-Time Safety Alert & Incident Workflow',
        description: 'Detect, log, and escalate driver risk events with guaranteed delivery acknowledgement.',
        priority: 'foundational',
        status: alertQuote ? 'unclear' : 'missing',
        classification_reason: 'Safety-critical systems must specify trigger conditions and escalation SLAs.',
        quoteCandidate: alertQuote ?? coreQuote,
        origin: alertQuote || coreQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-safety-sensors',
        name: 'Data Sources, Sensors & Device Permissions',
        description: 'Clarify GPS, accelerometer, OBD-II, or camera feed inputs and offline buffering.',
        priority: 'foundational',
        status: 'missing',
        classification_reason: 'Hardware/OS permissions strongly shape reliability and privacy compliance.',
        origin: 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-safety-reliability',
        name: 'Reliability, Latency & Emergency Fallback',
        description: 'Define uptime target, alert latency SLA, and behavior during poor cellular coverage.',
        priority: 'foundational',
        status: 'missing',
        classification_reason: 'Delayed or dropped safety alerts carry real-world operational risk.',
        origin: 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-safety-privacy',
        name: 'Driver Consent & Data Retention Policy',
        description: 'Define who can view video/location telemetry and how long records are stored.',
        priority: 'foundational',
        status: 'missing',
        classification_reason: 'Driver tracking and camera data require clear privacy governance.',
        origin: 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-safety-dashboard',
        name: 'Dispatcher Risk Dashboard & Coaching Reports',
        description: 'Weekly driver scorecards and trend analytics for fleet managers.',
        priority: 'flexible',
        status: 'missing',
        classification_reason: 'Valuable reporting layer after core safety alerts are verified.',
        origin: 'suggested',
      })
    );

    questions.push(
      {
        id: 'dq-safety-1',
        related_requirement_id: 'req-safety-sensors',
        question_text: 'Which inputs will monitor driver safety (mobile GPS, phone sensors, dashcam, or OBD hardware)?',
        question_language: questionLanguage,
        reason: 'Hardware vs. smartphone sensors dramatically change cost and permissions.',
        priority: 'critical_blocker',
        options: ['Smartphone GPS + motion sensors', 'External dashcam / telematics device', 'Manual SOS + trip check-ins', 'Hybrid (phone + hardware)'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-safety-2',
        related_requirement_id: 'req-safety-reliability',
        question_text: 'What must happen when a driver enters a low-network or offline zone?',
        question_language: questionLanguage,
        reason: 'Safety alerts need deterministic offline queueing and SMS fallback.',
        priority: 'critical_blocker',
        options: ['Queue locally + auto-sync when online', 'SMS fallback for critical alerts', 'Dispatcher missed-ping warning'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-safety-3',
        related_requirement_id: 'req-safety-alert',
        question_text: 'Who receives critical incident escalations and within what response target?',
        question_language: questionLanguage,
        reason: 'Defines alert routing, acknowledgement logs, and escalation rules.',
        priority: 'critical_blocker',
        options: ['Fleet dispatcher dashboard + SMS', 'Emergency contact + operations desk', 'Automated 2-step escalation'],
        answer_status: 'pending',
        user_answer: null,
      }
    );
  } else if (isPhotography) {
    projectType = 'Photography Portfolio & Booking Showcase';
    projectDomain = 'Creative Media & Portfolio';

    const photoQuote = firstMatchingPhrase(redactedText, [/photography/i, /photographer/i, /portfolio/i, /gallery/i]);
    const bookingQuote = firstMatchingPhrase(redactedText, [/booking|inquiry|contact/i]);

    requirements.push(
      makeReq(redactedText, {
        id: 'req-photo-gallery',
        name: 'Curated High-Res Gallery & Categories',
        description: 'Responsive gallery optimized for fast image loading without losing visual quality.',
        priority: 'foundational',
        status: photoQuote ? 'confirmed' : 'missing',
        classification_reason: 'Primary showcase experience required for any photography portfolio.',
        quoteCandidate: photoQuote,
        origin: photoQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-photo-inquiry',
        name: 'Shoot Inquiry & Contact Flow',
        description: 'Capture event date, shoot type, location, and contact details without forcing e-commerce checkout.',
        priority: 'foundational',
        status: bookingQuote ? 'confirmed' : 'missing',
        classification_reason: 'Converts portfolio visitors into real booking leads.',
        quoteCandidate: bookingQuote,
        origin: bookingQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-photo-rights',
        name: 'Image Rights, Watermarking & Ownership',
        description: 'Confirm client owns curated photos, credit rules, and whether downloads/right-click protection apply.',
        priority: 'foundational',
        status: 'missing',
        classification_reason: 'Prevents copyright disputes and clarifies client media supply.',
        origin: 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-photo-proof',
        name: 'Private Client Proofing Galleries',
        description: 'Password-protected albums for clients to select favorites.',
        priority: 'optional',
        status: 'missing',
        classification_reason: 'Useful add-on beyond a public portfolio; not required unless requested.',
        origin: 'suggested',
      })
    );

    questions.push(
      {
        id: 'dq-photo-1',
        related_requirement_id: 'req-photo-gallery',
        question_text: 'Which photography categories and roughly how many curated photos will launch first?',
        question_language: questionLanguage,
        reason: 'Drives navigation structure, image optimization, and storage sizing.',
        priority: 'critical_blocker',
        options: ['Weddings & events (30–60 photos)', 'Portraits & commercial shoots', 'Mixed categories (4–5 collections)'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-photo-2',
        related_requirement_id: 'req-photo-inquiry',
        question_text: 'How should prospective clients book or inquire about a shoot?',
        question_language: questionLanguage,
        reason: 'Keeps the site focused instead of adding unnecessary checkout complexity.',
        priority: 'critical_blocker',
        options: ['Inquiry form with date & shoot type', 'WhatsApp direct inquiry button', 'Calendar slot booking + deposit'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-photo-3',
        related_requirement_id: 'req-photo-rights',
        question_text: 'Do you require watermarks or download protection on showcased photos?',
        question_language: questionLanguage,
        reason: 'Protects licensed photography without hurting visual presentation.',
        priority: 'addon_enhancement',
        options: ['Clean unwatermarked web-res images', 'Subtle corner watermark', 'Disable direct download + watermark'],
        answer_status: 'pending',
        user_answer: null,
      }
    );
  } else if (isEcommerce) {
    projectType = 'E-Commerce Storefront';
    projectDomain = 'E-Commerce & Retail';

    const storeQuote = firstMatchingPhrase(redactedText, [/e-?commerce/i, /online store/i, /online shop/i, /products?/i]);
    const cartQuote = firstMatchingPhrase(redactedText, [/cart|checkout/i]);
    const payQuote = firstMatchingPhrase(redactedText, [/payment|razorpay|stripe|upi|cod/i]);

    requirements.push(
      makeReq(redactedText, {
        id: 'req-ecom-catalog',
        name: 'Product Catalog & Variants',
        description: 'Product listing, pricing, categories, variants (size/color), and stock visibility.',
        priority: 'foundational',
        status: storeQuote ? 'unclear' : 'missing',
        classification_reason: 'Catalog size and variants determine database design and search/filter scope.',
        quoteCandidate: storeQuote,
        origin: storeQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-ecom-checkout',
        name: 'Shopping Cart & Checkout Flow',
        description: 'Cart state, shipping address capture, taxes/shipping fee rules, and order confirmation.',
        priority: 'foundational',
        status: cartQuote ? 'confirmed' : 'missing',
        classification_reason: 'Core purchase funnel essential for an e-commerce store.',
        quoteCandidate: cartQuote,
        origin: cartQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-ecom-payment',
        name: 'Payment Gateway & Fulfillment',
        description: 'Confirm payment provider (UPI/Razorpay/Stripe/COD) and shipping/refund workflow.',
        priority: 'foundational',
        status: payQuote ? 'confirmed' : 'missing',
        classification_reason: 'Financial transactions and dispatch rules cannot be assumed.',
        quoteCandidate: payQuote,
        origin: payQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-ecom-admin',
        name: 'Inventory & Order Management Admin',
        description: 'Merchant dashboard to update prices, stock, and fulfillment status.',
        priority: 'flexible',
        status: 'missing',
        classification_reason: 'Can be built custom or handled via managed store backend.',
        origin: 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-ecom-coupons',
        name: 'Promo Codes & Loyalty Discounts',
        description: 'Discount coupons and repeat-buyer rewards.',
        priority: 'optional',
        status: 'missing',
        classification_reason: 'Nice-to-have marketing feature after core checkout is live.',
        origin: 'suggested',
      })
    );

    questions.push(
      {
        id: 'dq-ecom-1',
        related_requirement_id: 'req-ecom-catalog',
        question_text: 'Roughly how many products and variants (size, color, pack) will you launch with?',
        question_language: questionLanguage,
        reason: 'Determines catalog upload effort, filtering UX, and platform choice.',
        priority: 'critical_blocker',
        options: ['Under 25 products', '25–200 products with variants', '200+ SKUs / bulk import'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-ecom-2',
        related_requirement_id: 'req-ecom-payment',
        question_text: 'Which payment methods and shipping partners should be integrated?',
        question_language: questionLanguage,
        reason: 'Directly affects merchant onboarding, checkout fees, and compliance.',
        priority: 'critical_blocker',
        options: ['Razorpay / UPI + Cards', 'Stripe (international cards)', 'Online prepaid + Cash on Delivery'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-ecom-3',
        related_requirement_id: 'req-ecom-admin',
        question_text: 'Do you want a custom admin dashboard or a managed platform (Shopify/WooCommerce)?',
        question_language: questionLanguage,
        reason: 'Shapes build timeline and ongoing maintenance costs.',
        priority: 'addon_enhancement',
        options: ['Custom React/Node store + admin', 'Managed Shopify storefront', 'Headless CMS + custom checkout'],
        answer_status: 'pending',
        user_answer: null,
      }
    );
  } else {
    // Generic open-ended software/service fallback
    const langLower = langInfo.language.toLowerCase();
    const isMr = langLower.includes('marathi') || /आहे|पाहिजे|हवी|हवे|माझ्या|लवकर|वेबसाईट/u.test(redactedText);
    const isHi = !isMr && (langLower.includes('hindi') || langLower.includes('hinglish') || /चाहिए|बनाना|मुझे|मेरा|जल्दी|वेबसाइट/u.test(redactedText));
    const useMr = questionLanguage.toLowerCase().includes('marathi') || (questionLanguage === 'Match Input Language' && isMr);
    const useHi = !useMr && (questionLanguage.toLowerCase().includes('hindi') || (questionLanguage === 'Match Input Language' && isHi));
    const hasUrgency = /(?:^|[^\p{L}\p{N}])(asap|urgent|urgently|quickly|immediately|fast|jaldi|lavkar|लवकर|तातडीने|त्वरित|लगेच|जल्दी|तुरंत|फटाफट)(?=$|[^\p{L}\p{N}])/iu.test(redactedText);

    projectType = 'Web / Software Project';
    projectDomain = /clinic|dental|hospital|patient|क्लिनिक|दवाखाना/iu.test(redactedText)
      ? 'Healthcare & Clinic'
      : /school|education|course|tutor|शाळा|स्कूल|क्लास/iu.test(redactedText)
      ? 'Education'
      : /restaurant|cafe|bakery|food|बेकरी|रेस्टॉरंट|रेस्टोरेंट/iu.test(redactedText)
      ? 'Food & Hospitality'
      : /booking|appointment|बुकिंग|अपॉइंटमेंट/iu.test(redactedText)
      ? 'Booking & Services'
      : 'General Project';

    const coreQuote = firstMatchingPhrase(redactedText, [
      /website|web app|mobile app|platform|system|portal|dashboard|booking|app|वेबसाईट|वेबसाइट|अ‍ॅप|ऐप|बुकिंग|सिस्टम/iu,
    ]);
    const deadlineQuote = firstMatchingPhrase(redactedText, [
      /\b\d+\s*(?:weeks?|days?|months?)\b/i,
      /\d+\s*(?:दिवस|आठवडे|महिने|दिन|हफ्ते|हफ़्ते|महीने)/u,
    ]);
    const budgetQuote = firstMatchingPhrase(redactedText, [
      /(?:₹|rs\.?|inr|\$|€)\s*[\d,]+(?:\s*(?:k|lakh|lakhs|cr|लाख|हजार|हज़ार))?/iu,
    ]);

    requirements.push(
      makeReq(redactedText, {
        id: 'req-gen-scope',
        name: 'Core User Workflow & Deliverable Scope',
        description: coreQuote
          ? `Deliver the primary flow mentioned in "${coreQuote}" with clearly bounded deliverables.`
          : 'Define the primary feature set and exact deliverables.',
        priority: 'foundational',
        status: coreQuote ? 'unclear' : 'missing',
        classification_reason: 'Explicit scope boundaries prevent feature creep and misquoted effort.',
        quoteCandidate: coreQuote,
        origin: coreQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-gen-timeline',
        name: 'Target Delivery Timeline',
        description: deadlineQuote
          ? `Timeline referenced as "${deadlineQuote}".`
          : hasUrgency
          ? 'Client indicated urgency — confirm exact calendar deadline or sprint window.'
          : 'Confirm exact calendar deadline or sprint window.',
        priority: 'foundational',
        status: deadlineQuote ? 'confirmed' : 'missing',
        classification_reason: 'Schedules resources and sets realistic expectations.',
        quoteCandidate: deadlineQuote,
        origin: deadlineQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-gen-budget',
        name: 'Approved Budget Range',
        description: budgetQuote
          ? `Budget stated as "${budgetQuote}".`
          : 'Confirm approved budget ceiling or range.',
        priority: 'foundational',
        status: budgetQuote ? 'confirmed' : 'missing',
        classification_reason: 'Determines architecture, integrations, and build depth.',
        quoteCandidate: budgetQuote,
        origin: budgetQuote ? 'explicit' : 'suggested',
      }),
      makeReq(redactedText, {
        id: 'req-gen-dod',
        name: 'Acceptance Criteria & Sign-off',
        description: 'Define how completion and handover will be verified.',
        priority: 'flexible',
        status: 'missing',
        classification_reason: 'Aligns expectations before final delivery.',
        origin: 'suggested',
      })
    );

    questions.push(
      {
        id: 'dq-gen-1',
        related_requirement_id: 'req-gen-scope',
        question_text: useMr
          ? 'लॉन्चवेळी कोणती ३ मुख्य फीचर्स किंवा कृती अत्यावश्यक आहेत?'
          : useHi
          ? 'लॉन्च के समय कौन-से 3 मुख्य फीचर या यूज़र एक्शन सबसे ज़रूरी हैं?'
          : 'What are the 3 most essential user actions or deliverables required at launch?',
        question_language: questionLanguage,
        reason: useMr
          ? 'स्पष्ट आणि तपासता येणारी कामाची व्याप्ती ठरवते.'
          : useHi
          ? 'इससे साफ़ और जाँचने योग्य कार्य-सीमा तय होती है।'
          : 'Establishes a concrete, testable foundational scope.',
        priority: 'critical_blocker',
        options: useMr
          ? ['माहितीपूर्ण साइट + चौकशी फॉर्म', 'बुकिंग / शेड्युलिंग फ्लो', 'लॉगिन व डॅशबोर्ड']
          : useHi
          ? ['जानकारी वेबसाइट + पूछताछ फ़ॉर्म', 'बुकिंग / शेड्यूलिंग फ्लो', 'लॉगिन और डैशबोर्ड']
          : ['Informational showcase + inquiry form', 'User booking / scheduling workflow', 'Dashboard with accounts & data entry'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-gen-2',
        related_requirement_id: 'req-gen-timeline',
        question_text: useMr
          ? hasUrgency
            ? 'तुम्ही काम लवकर/तातडीने हवे असे म्हटले आहे — नेमकी लॉन्च तारीख किंवा आठवडे कोणते?'
            : 'हा प्रोजेक्ट पूर्ण करण्यासाठी नेमकी तारीख किंवा किती आठवडे उपलब्ध आहेत?'
          : useHi
          ? hasUrgency
            ? 'आपने काम जल्दी/तुरंत होने की बात की है — सटीक लॉन्च तारीख या कितने हफ्ते हैं?'
            : 'इस प्रोजेक्ट की सटीक लॉन्च तारीख या कितने हफ्तों की समय-सीमा है?'
          : hasUrgency
          ? 'You mentioned this is urgent — what concrete target date or week count must launch hit?'
          : 'What concrete target date or week count should this launch hit?',
        question_language: questionLanguage,
        reason: useMr
          ? 'घाइच्या अंदाजाऐवजी मोजता येणारे वेळापत्रक तयार होते.'
          : useHi
          ? 'जल्दबाजी के बजाय सटीक और व्यावहारिक समय-सारणी बनती है।'
          : 'Replaces open-ended urgency with a measurable schedule.',
        priority: 'critical_blocker',
        options: useMr
          ? ['२ आठवडे (MVP)', '४ आठवडे (कस्टम)', '६–८ आठवडे (लवचिक)']
          : useHi
          ? ['2 हफ्ते (MVP)', '4 हफ्ते (कस्टम)', '6–8 हफ्ते (लचीला)']
          : ['2 weeks (focused MVP)', '4 weeks (custom build)', 'Flexible 6–8 weeks'],
        answer_status: 'pending',
        user_answer: null,
      },
      {
        id: 'dq-gen-3',
        related_requirement_id: 'req-gen-budget',
        question_text: useMr
          ? 'या कामासाठी तुमचे मंजूर बजेट किंवा खर्च मर्यादा काय आहे?'
          : useHi
          ? 'इस प्रोजेक्ट के लिए आपका तय बजट या खर्च सीमा क्या है?'
          : 'What budget range has been approved for this scope?',
        question_language: questionLanguage,
        reason: useMr
          ? 'बजेटनुसार योग्य सोल्यूशन आणि फीचर्स ठरवता येतात.'
          : useHi
          ? 'बजट के हिसाब से सही स्कोप और प्रस्ताव तय होता है।'
          : 'Prevents over-engineering or mismatched proposals.',
        priority: 'critical_blocker',
        options: ['₹25,000–₹45,000', '₹45,000–₹90,000', '₹90,000+ / custom quote'],
        answer_status: 'pending',
        user_answer: null,
      }
    );
  }

  // Adaptive contextual completeness hints (never blindly forcing web terms on physical projects)
  const hasBudget = /(?:₹|rs\.?|inr|\$|€|budget\s+\d)\s*[\d,]+/iu.test(redactedText);
  const hasDeadline = /\b\d+\s*(?:days?|weeks?|months?)\b|\d+\s*(?:दिवस|आठवडे|महिने|दिन|हफ्ते|हफ़्ते|महीने)/iu.test(redactedText);
  const hasUsers = /(customers|students|drivers|patients|clients|guests|visitors|employees|team|shoppers|बेकरी|clases|ग्राहक|रुग्ण|मरीज|विद्यार्थी|छात्र)/iu.test(
    redactedText
  );
  const hasOwner = /(supply|provide|owner|architect|contractor|client will)/i.test(redactedText);
  const hasDod = /(acceptance criteria|sign-?off|definition of done|inspection|lighthouse)/i.test(
    redactedText
  );
  const hasScopeCount = /\b\d+\s*(?:pages?|screens?|sq\.?\s*ft|rooms?|modules?|products?)\b|\d+\s*(?:पेज|पेजेस|स्क्रीन|मॉड्यूल)/iu.test(
    redactedText
  );

  const contextualCompletenessHints: ContextualCompletenessHint[] = isNonSoftwareProject
    ? [
        {
          id: 'hint-scope',
          label: 'Scope / Deliverables & Dimensions',
          adaptedFrom: 'Pages/Screens',
          status: hasScopeCount ? 'present' : 'missing',
          reason: 'Adapted from web pages to physical site dimensions and deliverables.',
        },
        {
          id: 'hint-budget',
          label: 'Material & Labor Budget',
          adaptedFrom: 'Budget',
          status: hasBudget ? 'present' : 'missing',
          reason: 'No cost ceiling or material grade budget stated.',
        },
        {
          id: 'hint-deadline',
          label: 'Target Handover Timeline',
          adaptedFrom: 'Deadline',
          status: hasDeadline ? 'present' : 'missing',
          reason: 'No calendar completion date or duration stated.',
        },
        {
          id: 'hint-owner',
          label: 'Site & Material Owner',
          adaptedFrom: 'Content Owner',
          status: hasOwner ? 'present' : 'missing',
          reason: 'Clarifies who purchases materials and approves drawings.',
        },
        {
          id: 'hint-users',
          label: 'Space Occupants & Usage',
          adaptedFrom: 'Target Users',
          status: hasUsers ? 'present' : 'missing',
          reason: 'Capacity and usage hours drive ventilation and power load.',
        },
        {
          id: 'hint-dod',
          label: 'Inspection & Handover Criteria',
          adaptedFrom: 'Definition of Done',
          status: hasDod ? 'present' : 'missing',
          reason: 'Leak test, structural check, and final sign-off criteria.',
        },
      ]
    : isPhotography
    ? [
        {
          id: 'hint-scope',
          label: 'Gallery Sections & Photo Count',
          adaptedFrom: 'Pages/Screens',
          status: hasScopeCount ? 'present' : 'missing',
          reason: 'Adapted for portfolio showcase rather than e-commerce screens.',
        },
        {
          id: 'hint-budget',
          label: 'Budget',
          adaptedFrom: 'Budget',
          status: hasBudget ? 'present' : 'missing',
          reason: 'Determines custom design depth vs. lean portfolio template.',
        },
        {
          id: 'hint-deadline',
          label: 'Launch Deadline',
          adaptedFrom: 'Deadline',
          status: hasDeadline ? 'present' : 'missing',
          reason: 'Sets review milestones for visual curation.',
        },
        {
          id: 'hint-owner',
          label: 'Image Rights & Asset Owner',
          adaptedFrom: 'Content Owner',
          status: hasOwner ? 'present' : 'missing',
          reason: 'Who supplies final high-resolution photos and captions.',
        },
        {
          id: 'hint-users',
          label: 'Target Audience',
          adaptedFrom: 'Target Users',
          status: hasUsers ? 'present' : 'missing',
          reason: 'Shapes editorial mood and inquiry questions.',
        },
        {
          id: 'hint-dod',
          label: 'Definition of Done',
          adaptedFrom: 'Definition of Done',
          status: hasDod ? 'present' : 'missing',
          reason: 'Image load speed, mobile gallery review, and inquiry test.',
        },
      ]
    : [
        {
          id: 'hint-scope',
          label: 'Pages / Screens',
          adaptedFrom: 'Pages/Screens',
          status: hasScopeCount ? 'present' : 'missing',
          reason: 'Exact count of pages, screens, or core modules.',
        },
        {
          id: 'hint-budget',
          label: 'Budget',
          adaptedFrom: 'Budget',
          status: hasBudget ? 'present' : 'missing',
          reason: 'Approved spend ceiling or range.',
        },
        {
          id: 'hint-deadline',
          label: 'Deadline',
          adaptedFrom: 'Deadline',
          status: hasDeadline ? 'present' : 'missing',
          reason: 'Concrete launch window in days or weeks.',
        },
        {
          id: 'hint-owner',
          label: 'Content Owner',
          adaptedFrom: 'Content Owner',
          status: hasOwner ? 'present' : 'missing',
          reason: 'Owner of copy, media, branding, or product data.',
        },
        {
          id: 'hint-users',
          label: 'Target Users',
          adaptedFrom: 'Target Users',
          status: hasUsers ? 'present' : 'missing',
          reason: 'Primary user role or customer segment.',
        },
        {
          id: 'hint-dod',
          label: 'Definition of Done',
          adaptedFrom: 'Definition of Done',
          status: hasDod ? 'present' : 'missing',
          reason: 'Measurable verification and sign-off criteria.',
        },
      ];

  const foundationalTotal = requirements.filter((r) => r.priority === 'foundational').length;
  const foundationalConfirmed = requirements.filter(
    (r) => r.priority === 'foundational' && r.status === 'confirmed'
  ).length;
  const rawScore = Math.max(
    18,
    Math.min(
      95,
      Math.round(
        24 +
          (foundationalTotal > 0 ? (foundationalConfirmed / foundationalTotal) * 42 : 0) +
          (hasBudget ? 10 : 0) +
          (hasDeadline ? 10 : 0) +
          (hasScopeCount ? 6 : 0) +
          (hasDod ? 5 : 0)
      )
    )
  );

  const gate = evaluateHardBlockerGate(requirements, rawScore);

  return {
    engineMode: 'fallback',
    engineNotice: notice,
    modelUsed: null,
    redactedText,
    detectedLanguage: langInfo.language,
    detectedScript: langInfo.script,
    questionLanguage,
    projectType,
    projectDomain,
    isNonSoftwareProject,
    englishTranslationSummary,
    purposeIsClear,
    aiRecommendedStatus: gate.zone,
    blockingFoundationalIds: gate.blockingFoundationalIds,
    contextualCompletenessHints,
    requirements,
    questions,
    readinessScore: rawScore,
    readinessReasoning:
      gate.blockingFoundationalNames.length > 0
        ? `Blocked from READY because ${gate.blockingFoundationalNames.length} Foundational requirement(s) remain unresolved: ${gate.blockingFoundationalNames.slice(0, 3).join(', ')}.`
        : 'All detected Foundational requirements are confirmed.',
    analyzedAtIso: new Date().toISOString(),
  };
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function fetchHealthStatus(): Promise<HealthStatus> {
  try {
    const res = await fetchWithTimeout('/api/health', { method: 'GET' }, 8000);
    if (!res.ok) throw new Error('Health endpoint unavailable');
    return (await res.json()) as HealthStatus;
  } catch {
    return {
      ok: false,
      hasGeminiKey: false,
      hasResendKey: false,
      hasSmtp: false,
      hasFirebaseConfig: false,
      aiConfigured: false,
      emailProviderConfigured: false,
      emailProviderName: 'none',
      defaultBuilderEmailMasked: null,
      model: 'gemini-3.5-flash-lite',
    };
  }
}

export async function analyzeProjectWithServer(params: {
  text: string;
  piiRedactionEnabled: boolean;
  questionLanguage: string;
}): Promise<ProjectIntelligenceResult> {
  try {
    const res = await fetchWithTimeout(
      '/api/analyze-project',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      },
      52000
    );
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `Server responded ${res.status}`);
    }
    return (await res.json()) as ProjectIntelligenceResult;
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Rule-based fallback active (AI request timed out).'
        : err instanceof Error
        ? `Rule-based fallback active (${err.message}).`
        : 'Rule-based fallback active (backend unreachable).';
    return buildFallbackIntelligence(params.text, params.questionLanguage, msg);
  }
}

export async function reanalyzeAnswersWithServer(params: {
  redactedText: string;
  questionLanguage: string;
  projectType: string;
  projectDomain: string;
  requirements: DynamicRequirement[];
  questions: DynamicClarificationQuestion[];
}): Promise<ProjectIntelligenceResult> {
  try {
    const res = await fetchWithTimeout(
      '/api/reanalyze-answers',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      },
      52000
    );
    if (!res.ok) {
      throw new Error(`Server responded ${res.status}`);
    }
    return (await res.json()) as ProjectIntelligenceResult;
  } catch {
    // Deterministic local reconciliation if backend is unreachable
    const updatedReqs = params.requirements.map((req) => {
      const linkedQ = params.questions.find(
        (q) => q.related_requirement_id === req.id
      );
      if (linkedQ?.answer_status === 'answered' && linkedQ.user_answer) {
        return {
          ...req,
          status: 'confirmed' as const,
          approval_status: 'approved' as const,
          description: `${req.description} [Confirmed: ${linkedQ.user_answer}]`.slice(0, 320),
        };
      }
      if (linkedQ?.answer_status === 'undecided') {
        return {
          ...req,
          status: req.status === 'confirmed' ? ('unclear' as const) : req.status,
          approval_status: 'undecided' as const,
        };
      }
      return req;
    });

    const answeredCount = params.questions.filter((q) => q.answer_status === 'answered').length;
    const baseScore = buildFallbackIntelligence(params.redactedText, params.questionLanguage).readinessScore;
    const boosted = Math.min(98, baseScore + answeredCount * 9);
    const gate = evaluateHardBlockerGate(updatedReqs, boosted);

    return {
      ...buildFallbackIntelligence(
        params.redactedText,
        params.questionLanguage,
        'AI check could not finish right now. All your saved answers were kept — click Retry to try AI again.'
      ),
      projectType: params.projectType,
      projectDomain: params.projectDomain,
      requirements: updatedReqs,
      // Keep answered questions visible, editable, and counted
      questions: params.questions,
      readinessScore: boosted,
      aiRecommendedStatus: gate.zone,
      blockingFoundationalIds: gate.blockingFoundationalIds,
      readinessReasoning:
        gate.blockingFoundationalNames.length > 0
          ? `Still blocked from READY by: ${gate.blockingFoundationalNames.slice(0, 3).join(', ')}.`
          : 'All Foundational items resolved after clarification.',
    };
  }
}

export async function sendBriefToBuilder(
  payload: SendBuilderEmailPayload
): Promise<SendBuilderEmailResponse> {
  const res = await fetchWithTimeout(
    '/api/send-to-builder',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    20000
  );
  const rawText = await res.text();
  let data: (SendBuilderEmailResponse & { error?: string }) | null = null;
  try {
    data = JSON.parse(rawText) as SendBuilderEmailResponse & { error?: string };
  } catch {
    throw new Error(`Email service returned an unexpected response (${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(data.error || `Email request failed (${res.status})`);
  }
  return data;
}

export async function analyzeTripwireWithServer(params: {
  followUpText: string;
  originalAnalyzedText: string;
  detectedLanguage: string;
  piiRedactionEnabled: boolean;
  brief: {
    projectTitle: string;
    includedFeatures: string;
    technicalConstraints: string;
    timelineDeadline: string;
    budget: string;
  };
}): Promise<TripwireServerResult> {
  const res = await fetchWithTimeout(
    '/api/tripwire/analyze',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    52000
  );
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || `Tripwire request failed (${res.status})`);
  }
  return (await res.json()) as TripwireServerResult;
}

/**
 * Helper to derive human-friendly English summary string for existing UI compatibility.
 */
export function isLanguageNonEnglish(detectedLanguage: string): boolean {
  const l = detectedLanguage.toLowerCase();
  return l !== 'english' && !l.startsWith('english ');
}

export function mergeIntelCountSummary(
  intel: ProjectIntelligenceResult | null,
  analysis: AnalysisResult | null
): string {
  if (!intel) {
    return analysis ? analysis.stage1Language.language : 'Any language';
  }
  return `${intel.detectedLanguage} (${intel.detectedScript})`;
}
