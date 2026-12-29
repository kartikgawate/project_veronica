import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  getFirebaseServices,
  handleFirestoreError,
  isQuotaOrOfflineError,
  OperationType,
} from './firebase';
import type { EditableDeliverable } from './step3';
import type { StorageMode } from './workspaceStore';

export type SignoffStatus =
  | 'awaiting_client'
  | 'approved'
  | 'changes_requested'
  | 'revoked';

export interface CanonicalSignoffPayload {
  project_title: string;
  project_type: string;
  redacted_original_quote: string;
  confirmed_requirements: string[];
  excluded_scope: string;
  timeline: string;
  budget: string;
  deliverables: Array<{
    id: string;
    ears_type: string;
    statement: string;
    priority: string;
  }>;
  timestamp: string;
}

export interface SignoffQuestionItem {
  id: string;
  question: string;
  whyItMatters: string;
  priority: string;
  options: string[];
}

export interface ClientSignoffRecord {
  token: string;
  workspaceId: string;
  briefId: string;
  status: SignoffStatus;
  isLocked: boolean;
  sha256Hash: string;
  canonicalPayload: CanonicalSignoffPayload;
  criticalQuestions: SignoffQuestionItem[];
  clientAnswers: Record<string, string>;
  clientName: string | null;
  clientComment: string | null;
  notifyBuilderOnDecision: boolean;
  expiresAtIso: string;
  decidedAtIso: string | null;
  notificationSentAtIso: string | null;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface HelplineTicketRecord {
  ticketId: string;
  workspaceId: string;
  category: string;
  redactedSummary: string;
  maskedReplyEmail: string | null;
  status: 'sent' | 'preview_only' | 'failed';
  createdAtIso: string;
}

export interface HelplineEscalateResponse {
  ticketId: string;
  status: 'sent' | 'preview_only' | 'failed';
  provider: 'resend' | 'smtp' | 'none';
  maskedRecipient: string;
  mailtoUrl: string;
  redactedSummary: string;
  maskedReplyEmail: string | null;
  message: string;
  timestampIso: string;
}

const SIGNOFF_TOKEN_REGEX = /^so_[a-zA-Z0-9_\-]{16,40}$/;
const LOCAL_SIGNOFF_PREFIX = 'veronica_local_signoff_v1:';
const LOCAL_TICKETS_PREFIX = 'veronica_local_tickets_v1:';
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

function randomBase64Url(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateSignoffToken(): string {
  return `so_${randomBase64Url(16)}`;
}

export function isValidSignoffTokenClient(token: string): boolean {
  return SIGNOFF_TOKEN_REGEX.test(token.trim());
}

/**
 * Extracts a sign-off token from either pathname (`/signoff/:token`)
 * or hash alias (`#signoff/:token` or `#/signoff/:token`).
 */
export function resolveSignoffTokenFromLocation(): string | null {
  try {
    const pathMatch = window.location.pathname.match(/^\/signoff\/([a-zA-Z0-9_\-]+)/);
    if (pathMatch && isValidSignoffTokenClient(pathMatch[1])) {
      return pathMatch[1];
    }
    const hash = window.location.hash || '';
    const hashMatch = hash.match(/^#\/?signoff\/([a-zA-Z0-9_\-]+)/);
    if (hashMatch && isValidSignoffTokenClient(hashMatch[1])) {
      return hashMatch[1];
    }
    return null;
  } catch {
    return null;
  }
}

export function buildSignoffUrls(token: string): { pathUrl: string; hashUrl: string } {
  const configuredPublicUrl = (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined)
    ?.trim()
    .replace(/\/+$/, '');
  const origin = configuredPublicUrl || window.location.origin;
  return {
    pathUrl: `${origin}/signoff/${encodeURIComponent(token)}`,
    hashUrl: `${origin}/#signoff/${encodeURIComponent(token)}`,
  };
}

/**
 * Recursively sorts object keys so canonical JSON serialization produces
 * deterministic SHA-256 digests across browsers and reloads.
 */
function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = canonicalizeValue(record[key]);
    }
    return sorted;
  }
  return value;
}

export async function computeCanonicalSha256(
  payload: CanonicalSignoffPayload
): Promise<string> {
  const canonicalJson = JSON.stringify(canonicalizeValue(payload));
  const encoded = new TextEncoder().encode(canonicalJson);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function truncate(val: string, maxLen: number): string {
  const cleaned = (val || '').trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function readLocalSignoff(token: string): ClientSignoffRecord | null {
  try {
    const raw = window.localStorage.getItem(`${LOCAL_SIGNOFF_PREFIX}${token}`);
    if (!raw) return null;
    return JSON.parse(raw) as ClientSignoffRecord;
  } catch {
    return null;
  }
}

function writeLocalSignoff(record: ClientSignoffRecord): void {
  try {
    window.localStorage.setItem(
      `${LOCAL_SIGNOFF_PREFIX}${record.token}`,
      JSON.stringify(record)
    );
  } catch {
    // Ignore storage quota issues
  }
}

function mapDocToSignoff(raw: Record<string, unknown>): ClientSignoffRecord {
  const payloadRaw = (raw.canonicalPayload || {}) as Partial<CanonicalSignoffPayload>;
  return {
    token: String(raw.token || ''),
    workspaceId: String(raw.workspaceId || ''),
    briefId: String(raw.briefId || ''),
    status: (raw.status as SignoffStatus) || 'awaiting_client',
    isLocked: Boolean(raw.isLocked),
    sha256Hash: String(raw.sha256Hash || ''),
    canonicalPayload: {
      project_title: String(payloadRaw.project_title || 'Untitled Project'),
      project_type: String(payloadRaw.project_type || 'General Project'),
      redacted_original_quote: String(payloadRaw.redacted_original_quote || ''),
      confirmed_requirements: Array.isArray(payloadRaw.confirmed_requirements)
        ? payloadRaw.confirmed_requirements.map(String)
        : [],
      excluded_scope: String(payloadRaw.excluded_scope || 'To be confirmed'),
      timeline: String(payloadRaw.timeline || 'To be confirmed'),
      budget: String(payloadRaw.budget || 'To be confirmed'),
      deliverables: Array.isArray(payloadRaw.deliverables)
        ? payloadRaw.deliverables.map((d) => ({
            id: String((d as { id?: unknown }).id || ''),
            ears_type: String((d as { ears_type?: unknown }).ears_type || 'SHALL'),
            statement: String((d as { statement?: unknown }).statement || ''),
            priority: String((d as { priority?: unknown }).priority || 'Flexible'),
          }))
        : [],
      timestamp: String(payloadRaw.timestamp || ''),
    },
    criticalQuestions: Array.isArray(raw.criticalQuestions)
      ? (raw.criticalQuestions as SignoffQuestionItem[])
      : [],
    clientAnswers:
      raw.clientAnswers && typeof raw.clientAnswers === 'object'
        ? (raw.clientAnswers as Record<string, string>)
        : {},
    clientName: typeof raw.clientName === 'string' ? raw.clientName : null,
    clientComment: typeof raw.clientComment === 'string' ? raw.clientComment : null,
    notifyBuilderOnDecision: Boolean(raw.notifyBuilderOnDecision),
    expiresAtIso: String(raw.expiresAtIso || ''),
    decidedAtIso: typeof raw.decidedAtIso === 'string' ? raw.decidedAtIso : null,
    notificationSentAtIso:
      typeof raw.notificationSentAtIso === 'string' ? raw.notificationSentAtIso : null,
    createdAtIso: toIso(raw.createdAt),
    updatedAtIso: toIso(raw.updatedAt),
  };
}

export interface CreateSignoffInput {
  workspaceId: string;
  briefId: string;
  projectTitle: string;
  projectType: string;
  redactedOriginalQuote: string;
  confirmedRequirements: string[];
  excludedScope: string;
  timeline: string;
  budget: string;
  deliverables: EditableDeliverable[];
  criticalQuestions: SignoffQuestionItem[];
  notifyBuilderOnDecision: boolean;
}

export async function createClientSignoff(
  input: CreateSignoffInput
): Promise<{ record: ClientSignoffRecord; storageMode: StorageMode; notice?: string }> {
  const token = generateSignoffToken();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + FOURTEEN_DAYS_MS).toISOString();

  const canonicalPayload: CanonicalSignoffPayload = {
    project_title: truncate(input.projectTitle || 'Untitled Project', 160),
    project_type: truncate(input.projectType || 'General Project', 120),
    redacted_original_quote: truncate(input.redactedOriginalQuote || '', 4000),
    confirmed_requirements: input.confirmedRequirements
      .slice(0, 25)
      .map((r) => truncate(r, 240)),
    excluded_scope: truncate(input.excludedScope || 'To be confirmed', 800),
    timeline: truncate(input.timeline || 'To be confirmed', 200),
    budget: truncate(input.budget || 'To be confirmed', 200),
    deliverables: input.deliverables.slice(0, 40).map((d) => ({
      id: truncate(d.id, 64),
      ears_type: truncate(d.ears_type, 24),
      statement: truncate(d.statement, 360),
      priority: truncate(d.priority, 32),
    })),
    timestamp: nowIso,
  };

  const sha256Hash = await computeCanonicalSha256(canonicalPayload);
  const safeQuestions = input.criticalQuestions.slice(0, 12).map((q) => ({
    id: truncate(q.id, 64),
    question: truncate(q.question, 300),
    whyItMatters: truncate(q.whyItMatters, 240),
    priority: truncate(q.priority, 32),
    options: (q.options || []).slice(0, 4).map((o) => truncate(o, 100)),
  }));

  const record: ClientSignoffRecord = {
    token,
    workspaceId: input.workspaceId,
    briefId: input.briefId,
    status: 'awaiting_client',
    isLocked: false,
    sha256Hash,
    canonicalPayload,
    criticalQuestions: safeQuestions,
    clientAnswers: {},
    clientName: null,
    clientComment: null,
    notifyBuilderOnDecision: input.notifyBuilderOnDecision,
    expiresAtIso,
    decidedAtIso: null,
    notificationSentAtIso: null,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };

  writeLocalSignoff(record);

  const services = getFirebaseServices();
  if (!services) {
    return {
      record,
      storageMode: 'local',
      notice:
        'Local preview only: Firebase is not configured, so this link works in this browser only.',
    };
  }

  const path = `signoffs/${token}`;
  try {
    await setDoc(doc(services.db, path), {
      token,
      workspaceId: input.workspaceId,
      briefId: input.briefId,
      status: 'awaiting_client',
      isLocked: false,
      sha256Hash,
      canonicalPayload,
      criticalQuestions: safeQuestions,
      clientAnswers: {},
      clientName: null,
      clientComment: null,
      notifyBuilderOnDecision: input.notifyBuilderOnDecision,
      expiresAtIso,
      decidedAtIso: null,
      notificationSentAtIso: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { record, storageMode: 'firestore' };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.CREATE, path);
    } catch {
      // Fall back honestly to local preview mode
    }
    return {
      record,
      storageMode: 'local',
      notice: isQuotaOrOfflineError(err)
        ? 'Local preview only: Cloud quota/offline — link works in this browser until Firestore is reachable.'
        : 'Local preview only: Could not save link to Firestore, saved in this browser instead.',
    };
  }
}

export async function fetchClientSignoff(
  token: string
): Promise<{ record: ClientSignoffRecord | null; storageMode: StorageMode; expired: boolean }> {
  if (!isValidSignoffTokenClient(token)) {
    return { record: null, storageMode: 'local', expired: false };
  }

  const services = getFirebaseServices();
  if (services) {
    const path = `signoffs/${token}`;
    try {
      const snap = await getDoc(doc(services.db, path));
      if (snap.exists()) {
        const record = mapDocToSignoff(snap.data() as Record<string, unknown>);
        writeLocalSignoff(record);
        const expired =
          !record.isLocked &&
          record.expiresAtIso &&
          new Date(record.expiresAtIso).getTime() < Date.now();
        return { record, storageMode: 'firestore', expired: Boolean(expired) };
      }
    } catch {
      // Fall through to local copy if present
    }
  }

  const local = readLocalSignoff(token);
  if (!local) {
    return { record: null, storageMode: services ? 'firestore' : 'local', expired: false };
  }
  const expired =
    !local.isLocked &&
    local.expiresAtIso &&
    new Date(local.expiresAtIso).getTime() < Date.now();
  return { record: local, storageMode: 'local', expired: Boolean(expired) };
}

export async function submitClientSignoffDecision(params: {
  record: ClientSignoffRecord;
  decision: 'approved' | 'changes_requested';
  clientName: string;
  clientComment: string;
  clientAnswers: Record<string, string>;
}): Promise<{ record: ClientSignoffRecord; storageMode: StorageMode; notice?: string }> {
  const { record, decision, clientName, clientComment, clientAnswers } = params;
  const nowIso = new Date().toISOString();
  const isLocking = decision === 'approved';
  const safeName = truncate(clientName, 120);
  const safeComment = truncate(clientComment, 1500);

  const safeAnswers: Record<string, string> = {};
  for (const [k, v] of Object.entries(clientAnswers).slice(0, 25)) {
    const key = truncate(k, 64);
    if (key && v.trim()) safeAnswers[key] = truncate(v, 500);
  }

  const updated: ClientSignoffRecord = {
    ...record,
    status: decision,
    isLocked: isLocking,
    clientName: safeName || null,
    clientComment: safeComment || null,
    clientAnswers: safeAnswers,
    decidedAtIso: nowIso,
    updatedAtIso: nowIso,
  };

  writeLocalSignoff(updated);

  const services = getFirebaseServices();
  if (!services) {
    return {
      record: updated,
      storageMode: 'local',
      notice: 'Saved in local preview mode (Firebase unavailable).',
    };
  }

  const path = `signoffs/${record.token}`;
  try {
    await updateDoc(doc(services.db, path), {
      status: decision,
      isLocked: isLocking,
      clientName: safeName || null,
      clientComment: safeComment || null,
      clientAnswers: safeAnswers,
      decidedAtIso: nowIso,
      updatedAt: serverTimestamp(),
    });
    return { record: updated, storageMode: 'firestore' };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } catch {
      // Preserve honest local fallback notice
    }
    return {
      record: updated,
      storageMode: 'local',
      notice: 'Saved locally — could not sync to cloud right now.',
    };
  }
}

export async function revokeClientSignoff(
  record: ClientSignoffRecord
): Promise<{ record: ClientSignoffRecord; storageMode: StorageMode }> {
  const nowIso = new Date().toISOString();
  const updated: ClientSignoffRecord = {
    ...record,
    status: 'revoked',
    isLocked: true,
    updatedAtIso: nowIso,
  };
  writeLocalSignoff(updated);

  const services = getFirebaseServices();
  if (!services) {
    return { record: updated, storageMode: 'local' };
  }
  const path = `signoffs/${record.token}`;
  try {
    await updateDoc(doc(services.db, path), {
      status: 'revoked',
      isLocked: true,
      updatedAt: serverTimestamp(),
    });
    return { record: updated, storageMode: 'firestore' };
  } catch {
    return { record: updated, storageMode: 'local' };
  }
}

// ---------- Helpline Escalation API + Ticket Persistence ----------
function readLocalTickets(workspaceId: string): HelplineTicketRecord[] {
  try {
    const raw = window.localStorage.getItem(`${LOCAL_TICKETS_PREFIX}${workspaceId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HelplineTicketRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalTickets(workspaceId: string, tickets: HelplineTicketRecord[]): void {
  try {
    window.localStorage.setItem(
      `${LOCAL_TICKETS_PREFIX}${workspaceId}`,
      JSON.stringify(tickets.slice(0, 20))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function escalateHelplineBlocker(params: {
  workspaceId: string;
  category: string;
  summary: string;
  replyToEmail?: string;
  currentView?: string;
  briefTitle?: string;
  readinessScore?: number;
}): Promise<{
  response: HelplineEscalateResponse;
  ticket: HelplineTicketRecord;
  storageMode: StorageMode;
}> {
  const res = await fetch('/api/helpline/escalate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: params.category,
      summary: params.summary,
      replyToEmail: params.replyToEmail || '',
      currentView: params.currentView,
      briefTitle: params.briefTitle,
      readinessScore: params.readinessScore,
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'Unable to submit escalation.' }));
    throw new Error(body.error || 'Unable to submit escalation.');
  }
  const response = (await res.json()) as HelplineEscalateResponse;

  const ticket: HelplineTicketRecord = {
    ticketId: response.ticketId,
    workspaceId: params.workspaceId,
    category: truncate(params.category, 80),
    redactedSummary: truncate(response.redactedSummary, 1500),
    maskedReplyEmail: response.maskedReplyEmail,
    status: response.status,
    createdAtIso: response.timestampIso,
  };

  const existingLocal = readLocalTickets(params.workspaceId).filter(
    (t) => t.ticketId !== ticket.ticketId
  );
  writeLocalTickets(params.workspaceId, [ticket, ...existingLocal]);

  const services = getFirebaseServices();
  if (!services) {
    return { response, ticket, storageMode: 'local' };
  }

  const path = `workspaces/${params.workspaceId}/helplineTickets/${ticket.ticketId}`;
  try {
    await setDoc(doc(services.db, path), {
      ticketId: ticket.ticketId,
      workspaceId: ticket.workspaceId,
      category: ticket.category,
      redactedSummary: ticket.redactedSummary,
      maskedReplyEmail: ticket.maskedReplyEmail,
      status: ticket.status,
      createdAt: serverTimestamp(),
    });
    return { response, ticket, storageMode: 'firestore' };
  } catch {
    return { response, ticket, storageMode: 'local' };
  }
}

export async function listHelplineTickets(
  workspaceId: string
): Promise<HelplineTicketRecord[]> {
  const services = getFirebaseServices();
  if (services) {
    const path = `workspaces/${workspaceId}/helplineTickets`;
    try {
      const q = query(
        collection(services.db, path),
        where('workspaceId', '==', workspaceId),
        limit(20)
      );
      const snap = await getDocs(q);
      const rows = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            ticketId: String(data.ticketId || ''),
            workspaceId: String(data.workspaceId || ''),
            category: String(data.category || ''),
            redactedSummary: String(data.redactedSummary || ''),
            maskedReplyEmail:
              typeof data.maskedReplyEmail === 'string' ? data.maskedReplyEmail : null,
            status: (data.status as HelplineTicketRecord['status']) || 'preview_only',
            createdAtIso: toIso(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
      writeLocalTickets(workspaceId, rows);
      return rows;
    } catch {
      // Fall back to local cache
    }
  }
  return readLocalTickets(workspaceId);
}
