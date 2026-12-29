import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  getFirebaseServices,
  handleFirestoreError,
  isFirebaseConfiguredClient,
  isQuotaOrOfflineError,
  OperationType,
} from './firebase';
import type { PiiVaultMapping } from './piiRedactor';
import type { EditableBriefFields, EditableDeliverable } from './step3';
import type { ReadinessZone } from './types';

export type StorageMode = 'firestore' | 'local';

export type SnapshotAction =
  | 'analyze'
  | 'snapshot'
  | 'restore'
  | 'sign_off_lock'
  | 'escalate'
  | 'duplicate'
  | 'client_signed_off';

export interface SavedBriefMeta {
  briefId: string;
  workspaceId: string;
  title: string;
  projectType: string;
  language: string;
  readinessScore: number;
  zone: ReadinessZone;
  latestVersion: number;
  isLocked: boolean;
  lockedAt: string | null;
  escalatedAt: string | null;
  currentSummary: string;
  hasPiiVault: boolean;
  vaultId: string | null;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface TripwireLogEntry {
  clauseKey: string;
  category: string;
  clause: string;
  loggedAtIso: string;
}

export interface BriefVersionSnapshot {
  versionId: string;
  briefId: string;
  workspaceId: string;
  versionNumber: number;
  action: SnapshotAction;
  changeNote: string;
  readinessScore: number;
  zone: ReadinessZone;
  isLocked: boolean;
  redactedBriefText: string;
  questionLanguage: string;
  projectType: string;
  language: string;
  canonicalBrief: EditableBriefFields;
  deliverables: EditableDeliverable[];
  answers: Record<string, string>;
  tripwireLogs: TripwireLogEntry[];
  vaultId: string | null;
  createdAtIso: string;
}

export interface PiiVaultMetadata {
  vaultId: string;
  tokenCount: number;
  expiresAt: string;
  vaultMode: 'persistent' | 'ephemeral';
}

export interface StoreOperationResult<T> {
  data: T;
  storageMode: StorageMode;
  notice?: string;
}

const WORKSPACE_STORAGE_KEY = 'veronica_workspace_id';
const WORKSPACE_ID_REGEX = /^ws_[a-zA-Z0-9_\-]{30,80}$/;
const LOCAL_BRIEFS_PREFIX = 'veronica_local_briefs_v1:';
const LOCAL_VERSIONS_PREFIX = 'veronica_local_versions_v1:';

// Bounds matching firebase-blueprint.json & firestore.rules verbatim
const MAX_TITLE_LEN = 160;
const MAX_PROJECT_TYPE_LEN = 160;
const MAX_LANGUAGE_LEN = 80;
const MAX_SUMMARY_LEN = 400;
const MAX_CHANGE_NOTE_LEN = 280;
const MAX_BRIEF_TEXT_LEN = 25000;
const MAX_DELIVERABLES = 80;
const MAX_TRIPWIRE_LOGS = 60;
const MAX_ANSWERS = 80;

function truncate(val: string, maxLen: number, fallback = ''): string {
  const cleaned = (val || '').trim();
  if (!cleaned) return fallback;
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function randomBase64Url(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateWorkspaceId(): string {
  return `ws_${randomBase64Url(24)}`;
}

export function generateBriefId(): string {
  return `br_${randomBase64Url(12)}`;
}

export function getOrCreateWorkspaceId(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('workspace')?.trim() || '';
    if (WORKSPACE_ID_REGEX.test(fromUrl)) {
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, fromUrl);
      return fromUrl;
    }

    const stored = window.localStorage.getItem(WORKSPACE_STORAGE_KEY)?.trim() || '';
    if (WORKSPACE_ID_REGEX.test(stored)) {
      return stored;
    }

    const fresh = generateWorkspaceId();
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return generateWorkspaceId();
  }
}

export function buildWorkspaceResumeUrl(workspaceId: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set('workspace', workspaceId);
  return url.toString();
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function readLocalBriefs(workspaceId: string): SavedBriefMeta[] {
  try {
    const raw = window.localStorage.getItem(`${LOCAL_BRIEFS_PREFIX}${workspaceId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as SavedBriefMeta[];
  } catch {
    return [];
  }
}

function writeLocalBriefs(workspaceId: string, briefs: SavedBriefMeta[]): void {
  try {
    window.localStorage.setItem(
      `${LOCAL_BRIEFS_PREFIX}${workspaceId}`,
      JSON.stringify(briefs.slice(0, 50))
    );
  } catch {
    // Ignore storage quota errors in restricted iframes
  }
}

function readLocalVersions(workspaceId: string, briefId: string): BriefVersionSnapshot[] {
  try {
    const raw = window.localStorage.getItem(
      `${LOCAL_VERSIONS_PREFIX}${workspaceId}:${briefId}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as BriefVersionSnapshot[];
  } catch {
    return [];
  }
}

function writeLocalVersions(
  workspaceId: string,
  briefId: string,
  versions: BriefVersionSnapshot[]
): void {
  try {
    window.localStorage.setItem(
      `${LOCAL_VERSIONS_PREFIX}${workspaceId}:${briefId}`,
      JSON.stringify(versions.slice(0, 50))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function deleteLocalVersions(workspaceId: string, briefId: string): void {
  try {
    window.localStorage.removeItem(`${LOCAL_VERSIONS_PREFIX}${workspaceId}:${briefId}`);
  } catch {
    // Ignore storage errors
  }
}

function sanitizeAnswers(answers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const entries = Object.entries(answers).slice(0, MAX_ANSWERS);
  for (const [k, v] of entries) {
    const safeKey = truncate(k, 100);
    if (!safeKey) continue;
    out[safeKey] = truncate(String(v ?? ''), 500);
  }
  return out;
}

function sanitizeDeliverables(deliverables: EditableDeliverable[]): EditableDeliverable[] {
  return deliverables.slice(0, MAX_DELIVERABLES).map((d) => ({
    id: truncate(d.id, 100, 'del-item'),
    ears_type: d.ears_type,
    statement: truncate(d.statement, 500, 'The system SHALL [define requirement].'),
    status: d.status === 'completed' ? 'completed' : 'pending',
    priority: d.priority,
    evidence_quote: truncate(d.evidence_quote, 300, 'User-added'),
    char_start: typeof d.char_start === 'number' ? d.char_start : null,
    char_end: typeof d.char_end === 'number' ? d.char_end : null,
  }));
}

function sanitizeCanonicalBrief(fields: EditableBriefFields): EditableBriefFields {
  return {
    projectTitle: truncate(fields.projectTitle, 160, 'Untitled Project'),
    languageDomain: truncate(fields.languageDomain, 200, 'English · General'),
    coreGoal: truncate(fields.coreGoal, 500, 'To be confirmed'),
    targetUsers: truncate(fields.targetUsers, 300, 'To be confirmed'),
    includedFeatures: truncate(fields.includedFeatures, 1000, 'To be confirmed'),
    outOfScope: truncate(fields.outOfScope, 800, 'To be confirmed'),
    contentOwner: truncate(fields.contentOwner, 200, 'To be confirmed'),
    technicalConstraints: truncate(fields.technicalConstraints, 600, 'To be confirmed'),
    timelineDeadline: truncate(fields.timelineDeadline, 200, 'To be confirmed'),
    budget: truncate(fields.budget, 200, 'To be confirmed'),
    definitionOfDone: truncate(fields.definitionOfDone, 600, 'To be confirmed'),
  };
}

function sanitizeTripwireLogs(logs: TripwireLogEntry[]): TripwireLogEntry[] {
  return logs.slice(0, MAX_TRIPWIRE_LOGS).map((l) => ({
    clauseKey: truncate(l.clauseKey, 160, 'clause'),
    category: truncate(l.category, 60, 'New Scope'),
    clause: truncate(l.clause, 300),
    loggedAtIso: truncate(l.loggedAtIso, 64, new Date().toISOString()),
  }));
}

function mapDocToBriefMeta(raw: Record<string, unknown>): SavedBriefMeta {
  return {
    briefId: String(raw.briefId || ''),
    workspaceId: String(raw.workspaceId || ''),
    title: String(raw.title || 'Untitled Project'),
    projectType: String(raw.projectType || 'General Project'),
    language: String(raw.language || 'English'),
    readinessScore: Math.max(0, Math.min(100, Number(raw.readinessScore) || 0)),
    zone:
      raw.zone === 'READY' || raw.zone === 'CAUTION' || raw.zone === 'BLOCKED'
        ? raw.zone
        : 'BLOCKED',
    latestVersion: Math.max(1, Number(raw.latestVersion) || 1),
    isLocked: Boolean(raw.isLocked),
    lockedAt: typeof raw.lockedAt === 'string' ? raw.lockedAt : null,
    escalatedAt: typeof raw.escalatedAt === 'string' ? raw.escalatedAt : null,
    currentSummary: typeof raw.currentSummary === 'string' ? raw.currentSummary : '',
    hasPiiVault: Boolean(raw.hasPiiVault),
    vaultId: typeof raw.vaultId === 'string' ? raw.vaultId : null,
    createdAtIso: toIsoString(raw.createdAt),
    updatedAtIso: toIsoString(raw.updatedAt),
  };
}

function mapDocToVersionSnapshot(raw: Record<string, unknown>): BriefVersionSnapshot {
  const canonicalRaw = (raw.canonicalBrief || {}) as Partial<EditableBriefFields>;
  return {
    versionId: String(raw.versionId || ''),
    briefId: String(raw.briefId || ''),
    workspaceId: String(raw.workspaceId || ''),
    versionNumber: Math.max(1, Number(raw.versionNumber) || 1),
    action: (raw.action as SnapshotAction) || 'snapshot',
    changeNote: String(raw.changeNote || ''),
    readinessScore: Math.max(0, Math.min(100, Number(raw.readinessScore) || 0)),
    zone:
      raw.zone === 'READY' || raw.zone === 'CAUTION' || raw.zone === 'BLOCKED'
        ? raw.zone
        : 'BLOCKED',
    isLocked: Boolean(raw.isLocked),
    redactedBriefText: String(raw.redactedBriefText || ''),
    questionLanguage: String(raw.questionLanguage || 'Match Input Language'),
    projectType: String(raw.projectType || 'General Project'),
    language: String(raw.language || 'English'),
    canonicalBrief: sanitizeCanonicalBrief({
      projectTitle: String(canonicalRaw.projectTitle || 'Untitled Project'),
      languageDomain: String(canonicalRaw.languageDomain || 'English · General'),
      coreGoal: String(canonicalRaw.coreGoal || 'To be confirmed'),
      targetUsers: String(canonicalRaw.targetUsers || 'To be confirmed'),
      includedFeatures: String(canonicalRaw.includedFeatures || 'To be confirmed'),
      outOfScope: String(canonicalRaw.outOfScope || 'To be confirmed'),
      contentOwner: String(canonicalRaw.contentOwner || 'To be confirmed'),
      technicalConstraints: String(canonicalRaw.technicalConstraints || 'To be confirmed'),
      timelineDeadline: String(canonicalRaw.timelineDeadline || 'To be confirmed'),
      budget: String(canonicalRaw.budget || 'To be confirmed'),
      definitionOfDone: String(canonicalRaw.definitionOfDone || 'To be confirmed'),
    }),
    deliverables: Array.isArray(raw.deliverables)
      ? sanitizeDeliverables(raw.deliverables as EditableDeliverable[])
      : [],
    answers:
      raw.answers && typeof raw.answers === 'object'
        ? sanitizeAnswers(raw.answers as Record<string, string>)
        : {},
    tripwireLogs: Array.isArray(raw.tripwireLogs)
      ? sanitizeTripwireLogs(raw.tripwireLogs as TripwireLogEntry[])
      : [],
    vaultId: typeof raw.vaultId === 'string' ? raw.vaultId : null,
    createdAtIso: toIsoString(raw.createdAt),
  };
}

export function getInitialStorageMode(): StorageMode {
  return isFirebaseConfiguredClient() ? 'firestore' : 'local';
}

export async function listSavedBriefs(
  workspaceId: string
): Promise<StoreOperationResult<SavedBriefMeta[]>> {
  const services = getFirebaseServices();
  if (!services) {
    const local = readLocalBriefs(workspaceId).sort((a, b) =>
      b.updatedAtIso.localeCompare(a.updatedAtIso)
    );
    return {
      data: local,
      storageMode: 'local',
      notice: 'Firebase not configured — using Local Session Mode.',
    };
  }

  const briefsPath = `workspaces/${workspaceId}/briefs`;
  try {
    const q = query(
      collection(services.db, briefsPath),
      where('workspaceId', '==', workspaceId),
      limit(50)
    );
    const snap = await getDocs(q);
    const rows = snap.docs
      .map((d) => mapDocToBriefMeta(d.data() as Record<string, unknown>))
      .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
    // Mirror summary locally so offline reload still shows recent briefs cleanly
    writeLocalBriefs(workspaceId, rows);
    return { data: rows, storageMode: 'firestore' };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, briefsPath);
    } catch {
      // Fall back smoothly without interrupting the user
    }
    const local = readLocalBriefs(workspaceId).sort((a, b) =>
      b.updatedAtIso.localeCompare(a.updatedAtIso)
    );
    const reason = isQuotaOrOfflineError(err)
      ? 'Cloud quota/offline — switched to Local Session Mode.'
      : 'Cloud sync unavailable — showing Local Session Mode.';
    return { data: local, storageMode: 'local', notice: reason };
  }
}

export async function loadBriefVersions(
  workspaceId: string,
  briefId: string
): Promise<StoreOperationResult<BriefVersionSnapshot[]>> {
  const services = getFirebaseServices();
  if (!services) {
    const local = readLocalVersions(workspaceId, briefId).sort(
      (a, b) => b.versionNumber - a.versionNumber
    );
    return { data: local, storageMode: 'local' };
  }

  const versionsPath = `workspaces/${workspaceId}/briefs/${briefId}/versions`;
  try {
    const q = query(
      collection(services.db, versionsPath),
      where('workspaceId', '==', workspaceId),
      where('briefId', '==', briefId),
      limit(50)
    );
    const snap = await getDocs(q);
    const rows = snap.docs
      .map((d) => mapDocToVersionSnapshot(d.data() as Record<string, unknown>))
      .sort((a, b) => b.versionNumber - a.versionNumber);
    writeLocalVersions(workspaceId, briefId, rows);
    return { data: rows, storageMode: 'firestore' };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, versionsPath);
    } catch {
      // Graceful fallback
    }
    const local = readLocalVersions(workspaceId, briefId).sort(
      (a, b) => b.versionNumber - a.versionNumber
    );
    return {
      data: local,
      storageMode: 'local',
      notice: isQuotaOrOfflineError(err)
        ? 'Cloud quota/offline — using Local Session Mode.'
        : 'Showing local version history.',
    };
  }
}

export interface SaveSnapshotInput {
  workspaceId: string;
  briefId: string | null;
  existingBrief: SavedBriefMeta | null;
  action: SnapshotAction;
  changeNote: string;
  title: string;
  projectType: string;
  language: string;
  questionLanguage: string;
  readinessScore: number;
  zone: ReadinessZone;
  redactedBriefText: string;
  canonicalBrief: EditableBriefFields;
  deliverables: EditableDeliverable[];
  answers: Record<string, string>;
  tripwireLogs: TripwireLogEntry[];
  vaultId: string | null;
  isLockAction?: boolean;
  isEscalateAction?: boolean;
}

export async function saveBriefSnapshot(
  input: SaveSnapshotInput
): Promise<StoreOperationResult<{ brief: SavedBriefMeta; version: BriefVersionSnapshot }>> {
  const nowIso = new Date().toISOString();
  const isCreate = !input.briefId || !input.existingBrief;
  const briefId = isCreate ? input.briefId || generateBriefId() : input.briefId!;
  const nextVersionNumber = isCreate ? 1 : (input.existingBrief?.latestVersion ?? 0) + 1;
  const versionId = `v${nextVersionNumber}_${randomBase64Url(4)}`;

  const safeTitle = truncate(input.title, MAX_TITLE_LEN, 'Untitled Project');
  const safeProjectType = truncate(input.projectType, MAX_PROJECT_TYPE_LEN, 'General Project');
  const safeLanguage = truncate(input.language, MAX_LANGUAGE_LEN, 'English');
  const safeQuestionLang = truncate(input.questionLanguage, MAX_LANGUAGE_LEN, 'Match Input Language');
  const safeSummary = truncate(
    input.canonicalBrief.coreGoal !== 'To be confirmed'
      ? input.canonicalBrief.coreGoal
      : input.redactedBriefText.slice(0, 220),
    MAX_SUMMARY_LEN
  );
  const safeScore = Math.max(0, Math.min(100, Math.round(input.readinessScore)));
  const safeNote = truncate(input.changeNote, MAX_CHANGE_NOTE_LEN, 'Saved snapshot');
  const safeCanonical = sanitizeCanonicalBrief(input.canonicalBrief);
  const safeDeliverables = sanitizeDeliverables(input.deliverables);
  const safeAnswers = sanitizeAnswers(input.answers);
  const safeTripwire = sanitizeTripwireLogs(input.tripwireLogs);
  const safeRedactedText = truncate(input.redactedBriefText, MAX_BRIEF_TEXT_LEN);
  const safeVaultId = input.vaultId ? truncate(input.vaultId, 64) : null;

  const isLocked = input.isLockAction ? true : Boolean(input.existingBrief?.isLocked);
  const lockedAt = input.isLockAction ? nowIso : input.existingBrief?.lockedAt ?? null;
  const escalatedAt = input.isEscalateAction ? nowIso : input.existingBrief?.escalatedAt ?? null;

  const meta: SavedBriefMeta = {
    briefId,
    workspaceId: input.workspaceId,
    title: safeTitle,
    projectType: safeProjectType,
    language: safeLanguage,
    readinessScore: safeScore,
    zone: input.zone,
    latestVersion: nextVersionNumber,
    isLocked,
    lockedAt,
    escalatedAt,
    currentSummary: safeSummary,
    hasPiiVault: Boolean(safeVaultId),
    vaultId: safeVaultId,
    createdAtIso: input.existingBrief?.createdAtIso ?? nowIso,
    updatedAtIso: nowIso,
  };

  const version: BriefVersionSnapshot = {
    versionId,
    briefId,
    workspaceId: input.workspaceId,
    versionNumber: nextVersionNumber,
    action: input.action,
    changeNote: safeNote,
    readinessScore: safeScore,
    zone: input.zone,
    isLocked: input.isLockAction ? true : isLocked,
    redactedBriefText: safeRedactedText,
    questionLanguage: safeQuestionLang,
    projectType: safeProjectType,
    language: safeLanguage,
    canonicalBrief: safeCanonical,
    deliverables: safeDeliverables,
    answers: safeAnswers,
    tripwireLogs: safeTripwire,
    vaultId: safeVaultId,
    createdAtIso: nowIso,
  };

  const saveLocalFallback = (notice?: string): StoreOperationResult<{ brief: SavedBriefMeta; version: BriefVersionSnapshot }> => {
    const briefs = readLocalBriefs(input.workspaceId).filter((b) => b.briefId !== briefId);
    writeLocalBriefs(input.workspaceId, [meta, ...briefs]);
    const prevVersions = readLocalVersions(input.workspaceId, briefId);
    writeLocalVersions(input.workspaceId, briefId, [version, ...prevVersions]);
    return { data: { brief: meta, version }, storageMode: 'local', notice };
  };

  const services = getFirebaseServices();
  if (!services) {
    return saveLocalFallback('Saved locally (Local Session Mode).');
  }

  const briefPath = `workspaces/${input.workspaceId}/briefs/${briefId}`;
  const versionPath = `${briefPath}/versions/${versionId}`;
  try {
    const batch = writeBatch(services.db);
    const briefRef = doc(services.db, briefPath);
    const versionRef = doc(services.db, versionPath);

    if (isCreate) {
      batch.set(briefRef, {
        briefId,
        workspaceId: input.workspaceId,
        title: safeTitle,
        projectType: safeProjectType,
        language: safeLanguage,
        readinessScore: safeScore,
        zone: input.zone,
        latestVersion: nextVersionNumber,
        isLocked,
        lockedAt,
        escalatedAt,
        currentSummary: safeSummary,
        hasPiiVault: Boolean(safeVaultId),
        vaultId: safeVaultId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (input.isLockAction) {
      batch.update(briefRef, {
        isLocked: true,
        lockedAt: nowIso,
        latestVersion: nextVersionNumber,
        readinessScore: safeScore,
        zone: input.zone,
        updatedAt: serverTimestamp(),
      });
    } else if (input.isEscalateAction) {
      batch.update(briefRef, {
        escalatedAt: nowIso,
        latestVersion: nextVersionNumber,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(briefRef, {
        title: safeTitle,
        projectType: safeProjectType,
        language: safeLanguage,
        readinessScore: safeScore,
        zone: input.zone,
        latestVersion: nextVersionNumber,
        currentSummary: safeSummary,
        hasPiiVault: Boolean(safeVaultId),
        vaultId: safeVaultId,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(versionRef, {
      versionId,
      briefId,
      workspaceId: input.workspaceId,
      versionNumber: nextVersionNumber,
      action: input.action,
      changeNote: safeNote,
      readinessScore: safeScore,
      zone: input.zone,
      isLocked: input.isLockAction ? true : isLocked,
      redactedBriefText: safeRedactedText,
      questionLanguage: safeQuestionLang,
      projectType: safeProjectType,
      language: safeLanguage,
      canonicalBrief: safeCanonical,
      deliverables: safeDeliverables,
      answers: safeAnswers,
      tripwireLogs: safeTripwire,
      vaultId: safeVaultId,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    // Mirror to localStorage cache for resilient reads
    const briefs = readLocalBriefs(input.workspaceId).filter((b) => b.briefId !== briefId);
    writeLocalBriefs(input.workspaceId, [meta, ...briefs]);
    const prevVersions = readLocalVersions(input.workspaceId, briefId);
    writeLocalVersions(input.workspaceId, briefId, [version, ...prevVersions]);

    return { data: { brief: meta, version }, storageMode: 'firestore' };
  } catch (err) {
    try {
      handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, briefPath);
    } catch {
      // Smoothly downgrade to Local Session Mode
    }
    return saveLocalFallback(
      isQuotaOrOfflineError(err)
        ? 'Cloud quota/offline — saved in Local Session Mode.'
        : 'Cloud save unavailable — saved in Local Session Mode.'
    );
  }
}

export async function duplicateSavedBrief(
  workspaceId: string,
  sourceBrief: SavedBriefMeta
): Promise<StoreOperationResult<{ brief: SavedBriefMeta; version: BriefVersionSnapshot }>> {
  const versionsRes = await loadBriefVersions(workspaceId, sourceBrief.briefId);
  const latest = versionsRes.data[0];
  if (!latest) {
    throw new Error('No version snapshot available to duplicate.');
  }

  return saveBriefSnapshot({
    workspaceId,
    briefId: null,
    existingBrief: null,
    action: 'duplicate',
    changeNote: `Duplicated from "${sourceBrief.title}" (v${latest.versionNumber})`,
    title: `${sourceBrief.title} (Copy)`.slice(0, MAX_TITLE_LEN),
    projectType: sourceBrief.projectType,
    language: sourceBrief.language,
    questionLanguage: latest.questionLanguage,
    readinessScore: latest.readinessScore,
    zone: latest.zone,
    redactedBriefText: latest.redactedBriefText,
    canonicalBrief: latest.canonicalBrief,
    deliverables: latest.deliverables,
    answers: latest.answers,
    tripwireLogs: latest.tripwireLogs,
    vaultId: null, // Duplicates never clone PII vault references
  });
}

export async function deleteSavedBriefDpdp(
  workspaceId: string,
  brief: SavedBriefMeta
): Promise<StoreOperationResult<{ deleted: boolean }>> {
  // Always wipe any associated encrypted PII vault entry immediately
  if (brief.vaultId) {
    await deletePiiVaultEntry(brief.vaultId, workspaceId).catch(() => {});
  }

  // Always wipe local cache copy
  writeLocalBriefs(
    workspaceId,
    readLocalBriefs(workspaceId).filter((b) => b.briefId !== brief.briefId)
  );
  deleteLocalVersions(workspaceId, brief.briefId);

  const services = getFirebaseServices();
  if (!services) {
    return { data: { deleted: true }, storageMode: 'local' };
  }

  const briefPath = `workspaces/${workspaceId}/briefs/${brief.briefId}`;
  const versionsPath = `${briefPath}/versions`;
  try {
    // Delete child immutable versions first, then parent brief document
    const q = query(
      collection(services.db, versionsPath),
      where('workspaceId', '==', workspaceId),
      where('briefId', '==', brief.briefId),
      limit(50)
    );
    const snap = await getDocs(q);
    const batch = writeBatch(services.db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(services.db, briefPath));
    await batch.commit();
    return { data: { deleted: true }, storageMode: 'firestore' };
  } catch (err) {
    try {
      await deleteDoc(doc(services.db, briefPath));
      return { data: { deleted: true }, storageMode: 'firestore' };
    } catch (innerErr) {
      try {
        handleFirestoreError(innerErr, OperationType.DELETE, briefPath);
      } catch {
        // Fallback already wiped local cache
      }
      return {
        data: { deleted: true },
        storageMode: 'local',
        notice: 'Local copy wiped; cloud delete will retry when back online.',
      };
    }
  }
}

// ---------- Side-by-Side Diff Engine ----------
export type DiffKind = 'added' | 'modified' | 'removed';

export interface DiffItem {
  id: string;
  section: 'Readiness' | 'Brief Field' | 'Deliverable' | 'Answer' | 'Tripwire';
  label: string;
  kind: DiffKind;
  before: string | null;
  after: string | null;
}

export interface VersionDiffSummary {
  items: DiffItem[];
  counts: {
    added: number;
    modified: number;
    removed: number;
  };
}

const FIELD_LABELS: Record<keyof EditableBriefFields, string> = {
  projectTitle: 'Project Title',
  languageDomain: 'Language & Domain',
  coreGoal: 'Core Goal',
  targetUsers: 'Target Users',
  includedFeatures: 'Included Features',
  outOfScope: 'Out of Scope',
  contentOwner: 'Content Owner',
  technicalConstraints: 'Technical Constraints',
  timelineDeadline: 'Timeline / Deadline',
  budget: 'Budget',
  definitionOfDone: 'Definition of Done',
};

export function computeVersionDiff(
  fromSnap: BriefVersionSnapshot,
  toSnap: BriefVersionSnapshot
): VersionDiffSummary {
  const items: DiffItem[] = [];

  if (fromSnap.readinessScore !== toSnap.readinessScore || fromSnap.zone !== toSnap.zone) {
    items.push({
      id: 'readiness-score',
      section: 'Readiness',
      label: 'Readiness Gate',
      kind: 'modified',
      before: `${fromSnap.readinessScore}/100 (${fromSnap.zone})`,
      after: `${toSnap.readinessScore}/100 (${toSnap.zone})`,
    });
  }

  if (fromSnap.isLocked !== toSnap.isLocked) {
    items.push({
      id: 'lock-state',
      section: 'Readiness',
      label: 'Sign-Off Lock',
      kind: toSnap.isLocked ? 'added' : 'removed',
      before: fromSnap.isLocked ? 'Locked' : 'Unlocked',
      after: toSnap.isLocked ? 'Locked' : 'Unlocked',
    });
  }

  // Canonical brief fields
  (Object.keys(FIELD_LABELS) as Array<keyof EditableBriefFields>).forEach((key) => {
    const before = (fromSnap.canonicalBrief[key] || '').trim();
    const after = (toSnap.canonicalBrief[key] || '').trim();
    if (before === after) return;
    const beforeEmpty = !before || before.toLowerCase() === 'to be confirmed';
    const afterEmpty = !after || after.toLowerCase() === 'to be confirmed';
    items.push({
      id: `field-${key}`,
      section: 'Brief Field',
      label: FIELD_LABELS[key],
      kind: beforeEmpty ? 'added' : afterEmpty ? 'removed' : 'modified',
      before: before || 'To be confirmed',
      after: after || 'To be confirmed',
    });
  });

  // Deliverables
  const fromDel = new Map(fromSnap.deliverables.map((d) => [d.id, d]));
  const toDel = new Map(toSnap.deliverables.map((d) => [d.id, d]));
  for (const [id, d] of toDel.entries()) {
    const prev = fromDel.get(id);
    if (!prev) {
      items.push({
        id: `del-add-${id}`,
        section: 'Deliverable',
        label: `${d.ears_type} · ${d.priority}`,
        kind: 'added',
        before: null,
        after: d.statement,
      });
    } else if (
      prev.statement !== d.statement ||
      prev.ears_type !== d.ears_type ||
      prev.status !== d.status ||
      prev.priority !== d.priority
    ) {
      items.push({
        id: `del-mod-${id}`,
        section: 'Deliverable',
        label: `${d.ears_type} · ${d.priority}`,
        kind: 'modified',
        before: `[${prev.status}] ${prev.statement}`,
        after: `[${d.status}] ${d.statement}`,
      });
    }
  }
  for (const [id, d] of fromDel.entries()) {
    if (!toDel.has(id)) {
      items.push({
        id: `del-rem-${id}`,
        section: 'Deliverable',
        label: `${d.ears_type} · ${d.priority}`,
        kind: 'removed',
        before: d.statement,
        after: null,
      });
    }
  }

  // Clarification answers
  const allAnsKeys = new Set([
    ...Object.keys(fromSnap.answers || {}),
    ...Object.keys(toSnap.answers || {}),
  ]);
  for (const key of allAnsKeys) {
    const before = (fromSnap.answers?.[key] || '').trim();
    const after = (toSnap.answers?.[key] || '').trim();
    if (before === after) continue;
    items.push({
      id: `ans-${key}`,
      section: 'Answer',
      label: `Question ${key}`,
      kind: !before ? 'added' : !after ? 'removed' : 'modified',
      before: before || null,
      after: after || null,
    });
  }

  // Tripwire logs
  const fromTrip = new Map(fromSnap.tripwireLogs.map((t) => [t.clauseKey, t]));
  const toTrip = new Map(toSnap.tripwireLogs.map((t) => [t.clauseKey, t]));
  for (const [key, t] of toTrip.entries()) {
    if (!fromTrip.has(key)) {
      items.push({
        id: `trip-add-${key}`,
        section: 'Tripwire',
        label: t.category,
        kind: 'added',
        before: null,
        after: t.clause,
      });
    }
  }
  for (const [key, t] of fromTrip.entries()) {
    if (!toTrip.has(key)) {
      items.push({
        id: `trip-rem-${key}`,
        section: 'Tripwire',
        label: t.category,
        kind: 'removed',
        before: t.clause,
        after: null,
      });
    }
  }

  return {
    items,
    counts: {
      added: items.filter((i) => i.kind === 'added').length,
      modified: items.filter((i) => i.kind === 'modified').length,
      removed: items.filter((i) => i.kind === 'removed').length,
    },
  };
}

// ---------- Server-Side Encrypted PII Vault Client Helpers ----------
export async function storePiiVaultMappings(
  workspaceId: string,
  mappings: PiiVaultMapping[]
): Promise<PiiVaultMetadata> {
  const res = await fetch('/api/pii-vault/store', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspaceId, mappings }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'Unable to store recovery map.' }));
    throw new Error(body.error || 'Unable to store recovery map.');
  }
  return (await res.json()) as PiiVaultMetadata;
}

export async function rehydrateFromPiiVault(params: {
  vaultId: string;
  workspaceId: string;
  text: string;
}): Promise<{ text: string; replacedCount: number; expiresAt: string; vaultMode: 'persistent' | 'ephemeral' }> {
  const res = await fetch('/api/pii-vault/rehydrate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Veronica-Rehydrate-Confirm': 'user-confirmed',
    },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'Unable to rehydrate text.' }));
    throw new Error(body.error || 'Unable to rehydrate text.');
  }
  return (await res.json()) as {
    text: string;
    replacedCount: number;
    expiresAt: string;
    vaultMode: 'persistent' | 'ephemeral';
  };
}

export async function deletePiiVaultEntry(
  vaultId: string,
  workspaceId: string
): Promise<boolean> {
  const res = await fetch(`/api/pii-vault/${encodeURIComponent(vaultId)}`, {
    method: 'DELETE',
    headers: { 'x-veronica-workspace-id': workspaceId },
  });
  if (!res.ok) return false;
  const data = (await res.json().catch(() => ({ deleted: false }))) as { deleted?: boolean };
  return Boolean(data.deleted);
}
