import { signInAnonymously } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getFirebaseServices } from './firebase';
import {
  buildTokenId,
  computeUtcDayKey,
  evaluateCrossFieldDrift,
  evaluateStopwordAndNoise,
  normalizeTokenKey,
  resolveFieldSpecialization,
  SEED_SPECIALIZATIONS,
  SEED_TOKENS,
  slugifySegment,
  TIER1_VOTE_WEIGHT,
  TIER2_VOTE_WEIGHT,
  type PriorityVotes,
  type SpecializationDef,
  type TokenLedgerEntry,
  type TokenLedgerStatus,
  type TokenPriority,
  type VoteTier,
} from './tokenGuardShared';
import type { StorageMode } from './workspaceStore';

export type AnonAuthMode = 'firebase_anon' | 'local_hashed';

export interface ActorIdentity {
  uid: string | null;
  actorHash: string;
  authMode: AnonAuthMode;
}

export interface TokenGuardCheckResponse {
  allowed: boolean;
  status: TokenLedgerStatus;
  tokenId: string;
  normalizedKey: string;
  matchedStopwords: string[];
  driftScore: number;
  reason: string | null;
  decayHalfLifeDays: number;
  decayedWeight: number;
}

const LOCAL_LEDGER_KEY = 'veronica_token_ledger_v1';
const LOCAL_VOTES_KEY = 'veronica_token_votes_v1';
const LOCAL_SESSION_KEY = 'veronica_anon_session_v1';

let cachedIdentityPromise: Promise<ActorIdentity> | null = null;

function randomToken(bytesCount = 16): string {
  const arr = new Uint8Array(bytesCount);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getOrCreateLocalOpaqueSessionId(): string {
  try {
    const existing = window.localStorage.getItem(LOCAL_SESSION_KEY);
    if (existing && existing.length >= 16) return existing;
    const created = `sess_${randomToken(16)}`;
    window.localStorage.setItem(LOCAL_SESSION_KEY, created);
    return created;
  } catch {
    return `sess_${randomToken(16)}`;
  }
}

async function fallbackClientHash(opaqueId: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`veronica-ledger::${opaqueId}`)
  );
  const hex = Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `c_${hex.slice(0, 28)}`;
}

/**
 * Silently initializes Firebase Anonymous Auth in the background when enabled,
 * falling back gracefully to a salted local hashed session ID (ZERO login UI).
 */
export function ensureSilentAnonIdentity(): Promise<ActorIdentity> {
  if (cachedIdentityPromise) return cachedIdentityPromise;
  cachedIdentityPromise = (async (): Promise<ActorIdentity> => {
    let uid: string | null = null;
    let authMode: AnonAuthMode = 'local_hashed';

    const services = getFirebaseServices();
    if (services) {
      try {
        if (services.auth.currentUser?.uid) {
          uid = services.auth.currentUser.uid;
          authMode = 'firebase_anon';
        } else {
          const cred = await signInAnonymously(services.auth);
          uid = cred.user?.uid ?? null;
          if (uid) authMode = 'firebase_anon';
        }
      } catch {
        // Anonymous Auth disabled or offline — keep silent local fallback
        uid = null;
        authMode = 'local_hashed';
      }
    }

    const opaqueId = uid || getOrCreateLocalOpaqueSessionId();
    let actorHash: string;
    try {
      const resp = await fetch('/api/token-ledger/actor-hash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ opaqueId }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { actorHash?: string };
        actorHash = json.actorHash || (await fallbackClientHash(opaqueId));
      } else {
        actorHash = await fallbackClientHash(opaqueId);
      }
    } catch {
      actorHash = await fallbackClientHash(opaqueId);
    }

    return { uid, actorHash, authMode };
  })();
  return cachedIdentityPromise;
}

function readLocalLedger(): TokenLedgerEntry[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_LEDGER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TokenLedgerEntry[]) : [];
  } catch {
    return [];
  }
}

function writeLocalLedger(entries: TokenLedgerEntry[]): void {
  try {
    window.localStorage.setItem(LOCAL_LEDGER_KEY, JSON.stringify(entries.slice(0, 200)));
  } catch {
    // Ignore quota errors
  }
}

function readLocalVoteReceipts(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(LOCAL_VOTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeLocalVoteReceipt(receiptId: string, voteAction: string): void {
  try {
    const existing = readLocalVoteReceipts();
    existing[receiptId] = voteAction;
    // Keep cache compact
    const keys = Object.keys(existing);
    if (keys.length > 200) {
      for (const oldKey of keys.slice(0, keys.length - 200)) {
        delete existing[oldKey];
      }
    }
    window.localStorage.setItem(LOCAL_VOTES_KEY, JSON.stringify(existing));
  } catch {
    // Ignore quota errors
  }
}

function mergeWithSeedBaseline(dynamicRows: TokenLedgerEntry[]): TokenLedgerEntry[] {
  const byId = new Map<string, TokenLedgerEntry>();
  for (const seed of SEED_TOKENS) {
    byId.set(seed.tokenId, { ...seed });
  }
  for (const row of dynamicRows) {
    if (!row || !row.tokenId) continue;
    const seed = byId.get(row.tokenId);
    if (seed && seed.isSeedBaseline) {
      // Never allow client cache/remote noise to overwrite an active Seed Baseline
      byId.set(row.tokenId, {
        ...seed,
        confirmWeight: Math.max(seed.confirmWeight, row.confirmWeight ?? 0),
        rejectWeight: Math.max(0, row.rejectWeight ?? 0),
        priorityVotes: row.priorityVotes || seed.priorityVotes,
        distinctContributorHashes: Array.from(
          new Set([...seed.distinctContributorHashes, ...(row.distinctContributorHashes || [])])
        ).slice(0, 200),
        verifiedQuorumCount: Math.max(seed.verifiedQuorumCount, row.verifiedQuorumCount ?? 0),
        driftScore: Math.max(0, Math.min(1, row.driftScore ?? 0)),
        driftReason: row.driftReason ?? null,
        status: seed.status, // Seed baseline stays protected
        lastUpdatedIso: row.lastUpdatedIso || seed.lastUpdatedIso,
      });
    } else {
      byId.set(row.tokenId, row);
    }
  }
  return Array.from(byId.values());
}

function mapDocToTokenEntry(data: Record<string, unknown>): TokenLedgerEntry {
  const pvRaw = (data.priorityVotes || {}) as Partial<PriorityVotes>;
  return {
    tokenId: String(data.tokenId || ''),
    field: String(data.field || 'General'),
    specialization: String(data.specialization || 'General'),
    tokenKey: String(data.tokenKey || ''),
    label: String(data.label || ''),
    description: typeof data.description === 'string' ? data.description : '',
    taxonomyGroup: (data.taxonomyGroup as TokenLedgerEntry['taxonomyGroup']) || 'dynamic',
    isSeedBaseline: Boolean(data.isSeedBaseline),
    confirmWeight: Number(data.confirmWeight || 0),
    rejectWeight: Number(data.rejectWeight || 0),
    priorityVotes: {
      foundational: Number(pvRaw.foundational || 0),
      flexible: Number(pvRaw.flexible || 0),
      optional: Number(pvRaw.optional || 0),
    },
    distinctContributorHashes: Array.isArray(data.distinctContributorHashes)
      ? data.distinctContributorHashes.map(String)
      : [],
    verifiedQuorumCount: Number(data.verifiedQuorumCount || 0),
    recentContradictionRatio: Number(data.recentContradictionRatio || 0),
    status: (data.status as TokenLedgerStatus) || 'pending_verification',
    driftScore: Number(data.driftScore || 0),
    driftReason: typeof data.driftReason === 'string' ? data.driftReason : null,
    lastUpdatedIso: String(data.lastUpdatedIso || new Date().toISOString()),
  };
}

export async function loadTokenLedger(): Promise<{
  entries: TokenLedgerEntry[];
  storageMode: StorageMode;
}> {
  const localRows = readLocalLedger();
  const services = getFirebaseServices();
  if (!services) {
    return { entries: mergeWithSeedBaseline(localRows), storageMode: 'local' };
  }

  try {
    const snap = await getDocs(query(collection(services.db, 'token_ledger'), limit(120)));
    const remoteRows = snap.docs
      .map((d) => mapDocToTokenEntry(d.data() as Record<string, unknown>));
    const merged = mergeWithSeedBaseline([...localRows, ...remoteRows]);
    writeLocalLedger(merged.filter((r) => !r.isSeedBaseline || r.distinctContributorHashes.length > 3));
    return { entries: merged, storageMode: 'firestore' };
  } catch {
    return { entries: mergeWithSeedBaseline(localRows), storageMode: 'local' };
  }
}

export function buildSpecializationCatalog(entries: TokenLedgerEntry[]): {
  primary: SpecializationDef[];
  more: SpecializationDef[];
  dynamic: SpecializationDef[];
} {
  const knownIds = new Set(SEED_SPECIALIZATIONS.map((s) => s.id));
  const dynamicMap = new Map<string, SpecializationDef>();

  for (const e of entries) {
    const id = `${slugifySegment(e.field)}__${slugifySegment(e.specialization)}`;
    if (!knownIds.has(id) && !dynamicMap.has(id)) {
      dynamicMap.set(id, {
        id,
        field: e.field,
        specialization: e.specialization,
        group: 'dynamic',
        summary: 'Discovered dynamically during brief analysis.',
        matchKeywords: [],
      });
    }
  }

  return {
    primary: SEED_SPECIALIZATIONS.filter((s) => s.group === 'primary'),
    more: SEED_SPECIALIZATIONS.filter((s) => s.group === 'more'),
    dynamic: Array.from(dynamicMap.values()),
  };
}

export async function checkCandidateTokenWithGuard(params: {
  field: string;
  specialization: string;
  term: string;
  confirmWeight?: number;
  rejectWeight?: number;
  isSeedBaseline?: boolean;
}): Promise<TokenGuardCheckResponse> {
  try {
    const resp = await fetch('/api/token-ledger/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (resp.ok) {
      return (await resp.json()) as TokenGuardCheckResponse;
    }
  } catch {
    // Fall back to identical shared client guard
  }

  const stop = evaluateStopwordAndNoise(params.term);
  const tokenId = buildTokenId(params.field, params.specialization, stop.normalizedKey || 'term');
  if (stop.blocked) {
    return {
      allowed: false,
      status: 'blocked_stopword',
      tokenId,
      normalizedKey: stop.normalizedKey,
      matchedStopwords: stop.matchedStopwords,
      driftScore: 0,
      reason: stop.reason,
      decayHalfLifeDays: 90,
      decayedWeight: 0,
    };
  }
  const drift = evaluateCrossFieldDrift({
    field: params.field,
    specialization: params.specialization,
    tokenKey: stop.normalizedKey,
    label: params.term,
    confirmWeight: params.confirmWeight ?? 0,
    rejectWeight: params.rejectWeight ?? 0,
    isSeedBaseline: params.isSeedBaseline,
  });
  return {
    allowed: !drift.quarantined,
    status: drift.quarantined ? 'quarantined' : 'pending_verification',
    tokenId,
    normalizedKey: stop.normalizedKey,
    matchedStopwords: stop.matchedStopwords,
    driftScore: drift.driftScore,
    reason: drift.reason,
    decayHalfLifeDays: 90,
    decayedWeight: Math.max(0, (params.confirmWeight ?? 0) - (params.rejectWeight ?? 0)),
  };
}

export function makeReceiptId(tokenId: string, actorHash: string, utcDayKey: string): string {
  return `tv_${slugifySegment(tokenId).slice(0, 48)}__${actorHash.slice(0, 20)}__${utcDayKey}`;
}

export async function recordTokenVote(params: {
  entries: TokenLedgerEntry[];
  field: string;
  specialization: string;
  label: string;
  description?: string;
  voteAction: 'confirm' | 'reject';
  priorityVote: TokenPriority;
  tier?: VoteTier;
  signoffHash?: string;
}): Promise<{
  accepted: boolean;
  status: TokenLedgerStatus;
  message: string;
  updatedEntry?: TokenLedgerEntry;
  storageMode: StorageMode;
  dailyCapHit?: boolean;
}> {
  const tier: VoteTier = params.tier ?? 'tier1_anon';
  const identity = await ensureSilentAnonIdentity();
  const stop = evaluateStopwordAndNoise(params.label);

  if (stop.blocked) {
    return {
      accepted: false,
      status: 'blocked_stopword',
      message: stop.reason || 'Blocked by multilingual stop-word filter.',
      storageMode: getFirebaseServices() ? 'firestore' : 'local',
    };
  }

  const tokenId = buildTokenId(params.field, params.specialization, stop.normalizedKey);
  const utcDayKey = computeUtcDayKey();
  const receiptActor = params.signoffHash
    ? `so_${params.signoffHash.slice(0, 16)}`
    : identity.actorHash;
  const receiptId = makeReceiptId(tokenId, receiptActor, utcDayKey);

  // Enforce 24h per-actor cap locally first
  const localReceipts = readLocalVoteReceipts();
  if (localReceipts[receiptId]) {
    return {
      accepted: false,
      status: 'pending_verification',
      dailyCapHit: true,
      message: 'Daily cap reached: max 1 vote per token per 24 hours.',
      storageMode: getFirebaseServices() ? 'firestore' : 'local',
    };
  }

  const existing = params.entries.find((e) => e.tokenId === tokenId) || null;
  const weight = tier === 'tier2_signoff' ? TIER2_VOTE_WEIGHT : TIER1_VOTE_WEIGHT;
  const nextConfirm = (existing?.confirmWeight ?? 0) + (params.voteAction === 'confirm' ? weight : 0);
  const nextReject = (existing?.rejectWeight ?? 0) + (params.voteAction === 'reject' ? weight : 0);
  const totalNonSeedConfirm = Math.max(0, nextConfirm - (existing?.isSeedBaseline ? 3.5 : 0));
  const totalVotes = totalNonSeedConfirm + nextReject;
  const recentContradictionRatio = totalVotes > 0 ? nextReject / totalVotes : 0;

  const drift = evaluateCrossFieldDrift({
    field: params.field,
    specialization: params.specialization,
    tokenKey: stop.normalizedKey,
    label: params.label.trim(),
    confirmWeight: nextConfirm,
    rejectWeight: nextReject,
    recentContradictionRatio,
    isSeedBaseline: existing?.isSeedBaseline,
  });

  // Never allow anonymous votes to promote a token to active OR demote an active baseline
  const nextStatus: TokenLedgerStatus = existing?.status === 'active'
    ? 'active'
    : drift.quarantined
    ? 'quarantined'
    : 'pending_verification';

  const nowIso = new Date().toISOString();
  const nextContributors = Array.from(
    new Set([...(existing?.distinctContributorHashes || []), receiptActor])
  ).slice(0, 200);
  const nextQuorum =
    (existing?.verifiedQuorumCount ?? 0) + (tier === 'tier2_signoff' ? 1 : 0);
  const nextPriorityVotes: PriorityVotes = {
    foundational:
      (existing?.priorityVotes.foundational ?? 0) + (params.priorityVote === 'foundational' ? 1 : 0),
    flexible:
      (existing?.priorityVotes.flexible ?? 0) + (params.priorityVote === 'flexible' ? 1 : 0),
    optional:
      (existing?.priorityVotes.optional ?? 0) + (params.priorityVote === 'optional' ? 1 : 0),
  };

  const updatedEntry: TokenLedgerEntry = {
    tokenId,
    field: params.field.trim().slice(0, 80),
    specialization: params.specialization.trim().slice(0, 80),
    tokenKey: stop.normalizedKey,
    label: existing?.label || params.label.trim().slice(0, 80),
    description:
      existing?.description ||
      (params.description || 'Community candidate pending multi-user verified consensus.').slice(0, 280),
    taxonomyGroup: existing?.taxonomyGroup || 'dynamic',
    isSeedBaseline: existing?.isSeedBaseline ?? false,
    confirmWeight: Number(nextConfirm.toFixed(2)),
    rejectWeight: Number(nextReject.toFixed(2)),
    priorityVotes: nextPriorityVotes,
    distinctContributorHashes: nextContributors,
    verifiedQuorumCount: nextQuorum,
    recentContradictionRatio: Number(recentContradictionRatio.toFixed(2)),
    status: nextStatus,
    driftScore: drift.driftScore,
    driftReason: drift.reason,
    lastUpdatedIso: nowIso,
  };

  const services = getFirebaseServices();
  let storageMode: StorageMode = 'local';

  if (services) {
    try {
      // Atomic 24h cap check against immutable remote receipt
      const receiptRef = doc(services.db, 'token_votes', receiptId);
      const existingReceipt = await getDoc(receiptRef);
      if (existingReceipt.exists()) {
        writeLocalVoteReceipt(receiptId, params.voteAction);
        return {
          accepted: false,
          status: existing?.status || 'pending_verification',
          dailyCapHit: true,
          message: 'Daily cap reached: max 1 vote per token per 24 hours.',
          storageMode: 'firestore',
        };
      }

      const receiptPayload: Record<string, unknown> = {
        receiptId,
        tokenId,
        voterIdHash: receiptActor,
        tier,
        voteAction: params.voteAction,
        priorityVote: params.priorityVote,
        weight,
        utcDayKey,
        createdAt: serverTimestamp(),
      };
      if (identity.uid && identity.authMode === 'firebase_anon') {
        receiptPayload.voterUid = identity.uid;
      }
      if (tier === 'tier2_signoff' && params.signoffHash) {
        receiptPayload.signoffHash = params.signoffHash;
      }

      await setDoc(receiptRef, receiptPayload);

      const ledgerRef = doc(services.db, 'token_ledger', tokenId);
      const existingRemote = await getDoc(ledgerRef);
      const ledgerPayload = {
        tokenId: updatedEntry.tokenId,
        field: updatedEntry.field,
        specialization: updatedEntry.specialization,
        tokenKey: updatedEntry.tokenKey,
        label: updatedEntry.label,
        description: updatedEntry.description,
        taxonomyGroup: updatedEntry.taxonomyGroup,
        isSeedBaseline: existingRemote.exists()
          ? Boolean(existingRemote.data()?.isSeedBaseline)
          : false,
        confirmWeight: updatedEntry.confirmWeight,
        rejectWeight: updatedEntry.rejectWeight,
        priorityVotes: updatedEntry.priorityVotes,
        distinctContributorHashes: updatedEntry.distinctContributorHashes,
        verifiedQuorumCount: updatedEntry.verifiedQuorumCount,
        recentContradictionRatio: updatedEntry.recentContradictionRatio,
        status: existingRemote.exists() && existingRemote.data()?.status === 'active'
          ? 'active'
          : drift.quarantined
          ? 'quarantined'
          : 'pending_verification',
        driftScore: updatedEntry.driftScore,
        driftReason: updatedEntry.driftReason,
        lastUpdatedIso: updatedEntry.lastUpdatedIso,
        updatedAt: serverTimestamp(),
      };

      if (existingRemote.exists()) {
        await updateDoc(ledgerRef, ledgerPayload);
      } else {
        await setDoc(ledgerRef, {
          ...ledgerPayload,
          isSeedBaseline: false,
          confirmWeight: params.voteAction === 'confirm' ? weight : 0,
          rejectWeight: params.voteAction === 'reject' ? weight : 0,
          verifiedQuorumCount: tier === 'tier2_signoff' ? 1 : 0,
          status: drift.quarantined ? 'quarantined' : 'pending_verification',
        });
      }
      storageMode = 'firestore';
    } catch {
      storageMode = 'local';
    }
  }

  writeLocalVoteReceipt(receiptId, params.voteAction);
  const currentLocal = readLocalLedger().filter((r) => r.tokenId !== updatedEntry.tokenId);
  writeLocalLedger([updatedEntry, ...currentLocal]);

  const msg = drift.quarantined
    ? `Flagged & quarantined: ${drift.reason}`
    : tier === 'tier2_signoff'
    ? `Recorded verified SHA-256 sign-off signal (+${weight.toFixed(2)}x).`
    : `Recorded pending vote (+${weight.toFixed(2)}x · max 1/24h). Cannot alter active baseline alone.`;

  return {
    accepted: true,
    status: updatedEntry.status,
    message: msg,
    updatedEntry,
    storageMode,
  };
}

/**
 * Verified sign-off feedback hook triggered when a client locks /signoff/:token with SHA-256 seal.
 * Records up to 3 top confirmed requirements as 1.0x verified consensus signals
 * without ever blocking or failing the client lock confirmation.
 */
export async function recordTier2SignoffOutcomes(params: {
  projectType: string;
  projectTitle: string;
  redactedQuote: string;
  confirmedRequirements: string[];
  sha256Hash: string;
}): Promise<void> {
  if (!/^[a-f0-9]{64}$/.test(params.sha256Hash)) return;
  try {
    const resolved = resolveFieldSpecialization(
      params.projectType,
      params.projectTitle,
      params.redactedQuote
    );
    const { entries } = await loadTokenLedger();
    const candidates = params.confirmedRequirements.slice(0, 3);
    for (const rawItem of candidates) {
      const label = rawItem.split(':')[0]?.trim().slice(0, 60) || rawItem.trim().slice(0, 60);
      if (label.length < 3) continue;
      await recordTokenVote({
        entries,
        field: resolved.field,
        specialization: resolved.specialization,
        label,
        description: 'Corroborated via locked SHA-256 Client Sign-Off.',
        voteAction: 'confirm',
        priorityVote: 'foundational',
        tier: 'tier2_signoff',
        signoffHash: params.sha256Hash,
      });
    }
  } catch {
    // Non-blocking best effort feedback signal
  }
}

export function getTokenKeyFromLabel(label: string): string {
  return normalizeTokenKey(label);
}
