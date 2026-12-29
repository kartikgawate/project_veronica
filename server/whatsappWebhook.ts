import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { redactPii } from '../src/piiRedactor.ts';
import { buildFallbackIntelligence } from '../src/projectIntelligence.ts';

const WORKSPACE_ID_REGEX = /^ws_[a-zA-Z0-9_-]{30,80}$/;
const EPHEMERAL_HASH_SALT = crypto.randomBytes(32).toString('hex');
const MAX_PROCESSED_IDS = 1000;
const MAX_STORED_DRAFTS = 200;
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000; // 24h

export interface WhatsAppDraftRecord {
  id: string;
  messageId: string;
  workspaceId: string;
  source: 'meta_webhook' | 'tester';
  senderHash: string;
  senderLabel: string;
  redactedText: string;
  detectedLanguage: string;
  projectType: string;
  readinessScore: number;
  readinessZone: 'BLOCKED' | 'CAUTION' | 'READY';
  receivedAtIso: string;
  acknowledged: boolean;
}

// Bounded in-memory dedup & workspace-scoped inbox (no raw phones or plaintext PII stored)
const processedMsgIds = new Set<string>();
const processedOrder: string[] = [];
const draftStore = new Map<string, WhatsAppDraftRecord>();

// Rate limiter (30/min per IP)
const waHits = new Map<string, number[]>();
const WA_WINDOW_MS = 60_000;
const WA_MAX_PER_MIN = 30;

export function whatsappRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const now = Date.now();
  const key = req.ip || 'local';
  const prev = (waHits.get(key) || []).filter((t) => now - t < WA_WINDOW_MS);
  if (prev.length >= WA_MAX_PER_MIN) {
    res.status(429).json({ error: 'Too many WhatsApp requests. Please wait a minute.' });
    return;
  }
  prev.push(now);
  waHits.set(key, prev);
  if (waHits.size > 400) {
    for (const [k, arr] of waHits.entries()) {
      const alive = arr.filter((t) => now - t < WA_WINDOW_MS);
      if (alive.length === 0) waHits.delete(k);
      else waHits.set(k, alive);
    }
  }
  next();
}

function hashSenderIdentifier(rawSender: string): string {
  const salt = (process.env.TOKEN_HASH_SALT || '').trim() || EPHEMERAL_HASH_SALT;
  const digest = crypto
    .createHash('sha256')
    .update(`${salt}:wa:${rawSender.trim()}`)
    .digest('hex');
  return `wa_${digest.slice(0, 12)}`;
}

function markMessageProcessed(msgId: string): boolean {
  const normalized = msgId.trim();
  if (!normalized) return true;
  if (processedMsgIds.has(normalized)) return false;
  processedMsgIds.add(normalized);
  processedOrder.push(normalized);
  if (processedOrder.length > MAX_PROCESSED_IDS) {
    const oldest = processedOrder.shift();
    if (oldest) processedMsgIds.delete(oldest);
  }
  return true;
}

function pruneDrafts(): void {
  const cutoff = Date.now() - DRAFT_TTL_MS;
  for (const [id, rec] of draftStore.entries()) {
    const ts = Date.parse(rec.receivedAtIso);
    if (Number.isNaN(ts) || ts < cutoff) {
      draftStore.delete(id);
    }
  }
  while (draftStore.size > MAX_STORED_DRAFTS) {
    const firstKey = draftStore.keys().next().value;
    if (!firstKey) break;
    draftStore.delete(firstKey);
  }
}

function saveDraftForWorkspace(params: {
  messageId: string;
  workspaceId: string;
  source: 'meta_webhook' | 'tester';
  rawSender: string;
  senderLabel: string;
  messageText: string;
}): WhatsAppDraftRecord {
  pruneDrafts();
  const redactedText = redactPii(params.messageText).redactedText;
  const intel = buildFallbackIntelligence(redactedText, 'Match Input Language', null);
  const id = `wad_${crypto.randomBytes(8).toString('hex')}`;
  const record: WhatsAppDraftRecord = {
    id,
    messageId: params.messageId,
    workspaceId: params.workspaceId,
    source: params.source,
    senderHash: hashSenderIdentifier(params.rawSender),
    senderLabel: params.senderLabel.slice(0, 48),
    redactedText,
    detectedLanguage: intel.detectedLanguage,
    projectType: intel.projectType,
    readinessScore: intel.readinessScore,
    readinessZone: intel.aiRecommendedStatus,
    receivedAtIso: new Date().toISOString(),
    acknowledged: false,
  };
  draftStore.set(id, record);
  return record;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyMetaSignature(rawBody: Buffer, headerSig: string | undefined): boolean {
  if (!headerSig || !headerSig.startsWith('sha256=')) return false;
  const providedHex = headerSig.slice('sha256='.length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;

  const secrets = [
    process.env.WHATSAPP_APP_SECRET?.trim(),
    process.env.WHATSAPP_APP_SECRET_PREVIOUS?.trim(),
  ].filter((s): s is string => Boolean(s));

  const providedBuf = Buffer.from(providedHex, 'hex');
  for (const secret of secrets) {
    const expectedBuf = crypto.createHmac('sha256', secret).update(rawBody).digest();
    if (
      expectedBuf.length === providedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      return true;
    }
  }
  return false;
}

// GET /api/webhooks/whatsapp — Meta webhook verification challenge
export function handleWhatsAppVerify(req: Request, res: Response): void {
  const verifyToken = (process.env.WHATSAPP_VERIFY_TOKEN || '').trim();
  const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : '';
  const token =
    typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : '';
  const challenge =
    typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : '';

  if (!verifyToken) {
    res.status(403).send('WhatsApp webhook verification token is not configured.');
    return;
  }
  if (mode === 'subscribe' && challenge && timingSafeStringEqual(token, verifyToken)) {
    res.status(200).type('text/plain').send(challenge);
    return;
  }
  res.status(403).send('Invalid verification token.');
}

// POST /api/webhooks/whatsapp — Meta incoming webhook (MUST be mounted with express.raw BEFORE express.json)
export function handleWhatsAppIncoming(req: Request, res: Response): void {
  const hasSecret = Boolean(
    process.env.WHATSAPP_APP_SECRET?.trim() || process.env.WHATSAPP_APP_SECRET_PREVIOUS?.trim()
  );
  if (!hasSecret) {
    res.status(503).json({
      error:
        'WhatsApp webhook receiver is offline: set WHATSAPP_APP_SECRET on the server to verify Meta signatures.',
    });
    return;
  }

  const rawBody = Buffer.isBuffer(req.body) ? req.body : null;
  if (!rawBody) {
    res.status(400).json({ error: 'Raw webhook body missing.' });
    return;
  }

  const signatureHeader = req.get('x-hub-signature-256');
  if (!verifyMetaSignature(rawBody, signatureHeader)) {
    res.status(401).json({ error: 'Invalid or missing X-Hub-Signature-256.' });
    return;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    res.status(400).json({ error: 'Malformed JSON payload.' });
    return;
  }

  const configuredWs = (process.env.WHATSAPP_DEFAULT_WORKSPACE_ID || '').trim();
  const targetWorkspace = WORKSPACE_ID_REGEX.test(configuredWs) ? configuredWs : 'unassigned';

  const entries = Array.isArray((payload as { entry?: unknown[] })?.entry)
    ? ((payload as { entry: Array<{ changes?: Array<{ value?: { messages?: Array<Record<string, unknown>> } }> }> }).entry)
    : [];

  let queued = 0;
  let duplicates = 0;

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const messages = Array.isArray(change?.value?.messages) ? change.value.messages : [];
      for (const msg of messages) {
        const msgType = typeof msg.type === 'string' ? msg.type : '';
        const textBody =
          typeof (msg.text as { body?: unknown } | undefined)?.body === 'string'
            ? ((msg.text as { body: string }).body)
            : '';
        if (msgType !== 'text' || !textBody.trim()) continue;

        const msgId =
          typeof msg.id === 'string' && msg.id.trim()
            ? msg.id.trim()
            : `meta_${crypto.randomBytes(6).toString('hex')}`;
        if (!markMessageProcessed(msgId)) {
          duplicates += 1;
          continue;
        }
        const fromRaw = typeof msg.from === 'string' ? msg.from : 'unknown';
        saveDraftForWorkspace({
          messageId: msgId,
          workspaceId: targetWorkspace,
          source: 'meta_webhook',
          rawSender: fromRaw,
          senderLabel: 'WhatsApp Business',
          messageText: textBody.slice(0, 12000),
        });
        queued += 1;
      }
    }
  }

  res.status(200).json({
    ok: true,
    queued,
    duplicates,
    routedToConfiguredWorkspace: targetWorkspace !== 'unassigned',
  });
}

// POST /api/webhooks/whatsapp/simulate — Scoped Webhook Tester (saves ONLY to caller's workspaceId)
const SimulateSchema = z.object({
  workspaceId: z.string().regex(WORKSPACE_ID_REGEX, 'Valid workspace ID is required.'),
  messageText: z.string().trim().min(4).max(12000),
  senderLabel: z.string().trim().max(48).optional(),
  messageId: z.string().trim().max(120).optional(),
});

export function handleWhatsAppSimulate(req: Request, res: Response): void {
  const parsed = SimulateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid workspace ID and client message (at least 4 characters).' });
    return;
  }

  const { workspaceId, messageText, senderLabel, messageId } = parsed.data;
  const resolvedId = messageId?.trim() || `sim_${crypto.randomBytes(8).toString('hex')}`;
  if (!markMessageProcessed(`sim:${workspaceId}:${resolvedId}`)) {
    res.json({
      status: 'duplicate',
      message: 'Duplicate message ID skipped (idempotency guard).',
      workspaceId,
    });
    return;
  }

  const draft = saveDraftForWorkspace({
    messageId: resolvedId,
    workspaceId,
    source: 'tester',
    rawSender: `${workspaceId}:${senderLabel || 'tester'}`,
    senderLabel: senderLabel || 'Webhook Tester',
    messageText,
  });

  res.json({
    status: 'queued',
    workspaceId,
    draft,
    redactedText: draft.redactedText,
    readinessScore: draft.readinessScore,
    readinessZone: draft.readinessZone,
    senderHash: draft.senderHash,
    message: 'Simulated WhatsApp draft redacted and queued in your workspace inbox.',
  });
}

// GET /api/webhooks/whatsapp/inbox?workspaceId=ws_... — Workspace-isolated draft inbox
export function handleWhatsAppInboxList(req: Request, res: Response): void {
  const workspaceId = typeof req.query.workspaceId === 'string' ? req.query.workspaceId.trim() : '';
  if (!WORKSPACE_ID_REGEX.test(workspaceId)) {
    res.status(400).json({ error: 'Valid workspaceId query parameter is required.' });
    return;
  }
  pruneDrafts();
  const drafts = Array.from(draftStore.values())
    .filter((d) => d.workspaceId === workspaceId && !d.acknowledged)
    .sort((a, b) => b.receivedAtIso.localeCompare(a.receivedAtIso));

  res.json({
    workspaceId,
    defaultMetaRoutingConfigured: WORKSPACE_ID_REGEX.test(
      (process.env.WHATSAPP_DEFAULT_WORKSPACE_ID || '').trim()
    ),
    drafts,
  });
}

// POST /api/webhooks/whatsapp/inbox/ack — Acknowledge imported drafts strictly within caller's workspace
const AckSchema = z.object({
  workspaceId: z.string().regex(WORKSPACE_ID_REGEX),
  draftIds: z.array(z.string().min(4).max(64)).min(1).max(50),
});

export function handleWhatsAppInboxAck(req: Request, res: Response): void {
  const parsed = AckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid inbox acknowledgement payload.' });
    return;
  }

  let acked = 0;
  for (const id of parsed.data.draftIds) {
    const rec = draftStore.get(id);
    if (rec && rec.workspaceId === parsed.data.workspaceId && !rec.acknowledged) {
      rec.acknowledged = true;
      acked += 1;
    }
  }
  res.json({ ok: true, acknowledged: acked });
}
