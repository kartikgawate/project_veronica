import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  buildTokenId,
  computeDecayedWeight,
  computeUtcDayKey,
  DECAY_HALF_LIFE_DAYS,
  evaluateCrossFieldDrift,
  evaluateStopwordAndNoise,
  slugifySegment,
  TIER1_VOTE_WEIGHT,
  TIER2_VOTE_WEIGHT,
} from '../src/tokenGuardShared.ts';

const HASH_SALT = (() => {
  const envSalt = (process.env.TOKEN_HASH_SALT || '').trim();
  if (envSalt.length >= 16) return envSalt;
  return crypto.randomBytes(32).toString('hex');
})();

// Lightweight sliding-window rate limiter per IP (never stores/returns raw IP)
const tokenHits = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_REQ_PER_MIN = 40;

export function tokenGuardRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const now = Date.now();
  const key = req.ip || 'local';
  const prev = (tokenHits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (prev.length >= MAX_REQ_PER_MIN) {
    res.status(429).json({ error: 'Too many token ledger requests. Please wait a moment.' });
    return;
  }
  prev.push(now);
  tokenHits.set(key, prev);
  if (tokenHits.size > 500) {
    for (const [k, arr] of tokenHits.entries()) {
      const alive = arr.filter((t) => now - t < WINDOW_MS);
      if (alive.length === 0) tokenHits.delete(k);
      else tokenHits.set(k, alive);
    }
  }
  next();
}

export function hashContributorId(opaqueSessionId: string): string {
  const clean = (opaqueSessionId || '').trim().slice(0, 128);
  const digest = crypto
    .createHash('sha256')
    .update(`${HASH_SALT}::${clean}`)
    .digest('hex');
  return `c_${digest.slice(0, 28)}`;
}

const CheckTokenSchema = z.object({
  field: z.string().trim().min(2).max(80),
  specialization: z.string().trim().min(2).max(80),
  term: z.string().trim().min(1).max(80),
  confirmWeight: z.number().min(0).max(500).optional(),
  rejectWeight: z.number().min(0).max(500).optional(),
  recentContradictionRatio: z.number().min(0).max(1).optional(),
  isSeedBaseline: z.boolean().optional(),
  lastUpdatedIso: z.string().max(64).optional(),
});

export function handleTokenGuardCheck(req: Request, res: Response): void {
  const parsed = CheckTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid field, specialization, and candidate term.' });
    return;
  }

  const data = parsed.data;
  const stopResult = evaluateStopwordAndNoise(data.term);
  const tokenId = buildTokenId(data.field, data.specialization, stopResult.normalizedKey || 'term');

  if (stopResult.blocked) {
    res.json({
      allowed: false,
      status: 'blocked_stopword',
      tokenId,
      normalizedKey: stopResult.normalizedKey,
      matchedStopwords: stopResult.matchedStopwords,
      driftScore: 0,
      reason: stopResult.reason,
      decayHalfLifeDays: DECAY_HALF_LIFE_DAYS,
      decayedWeight: 0,
    });
    return;
  }

  const driftResult = evaluateCrossFieldDrift({
    field: data.field,
    specialization: data.specialization,
    tokenKey: stopResult.normalizedKey,
    label: data.term,
    confirmWeight: data.confirmWeight ?? 0,
    rejectWeight: data.rejectWeight ?? 0,
    recentContradictionRatio: data.recentContradictionRatio,
    isSeedBaseline: data.isSeedBaseline,
  });

  const rawNet = Math.max(0, (data.confirmWeight ?? 0) - (data.rejectWeight ?? 0));
  const decayedWeight = computeDecayedWeight(
    rawNet,
    data.lastUpdatedIso || new Date().toISOString()
  );

  res.json({
    allowed: !driftResult.quarantined,
    status: driftResult.quarantined ? 'quarantined' : 'pending_verification',
    tokenId,
    normalizedKey: stopResult.normalizedKey,
    matchedStopwords: stopResult.matchedStopwords,
    driftScore: driftResult.driftScore,
    reason: driftResult.reason,
    decayHalfLifeDays: DECAY_HALF_LIFE_DAYS,
    decayedWeight,
  });
}

const ActorHashSchema = z.object({
  opaqueId: z.string().trim().min(4).max(128),
});

export function handleTokenActorHash(req: Request, res: Response): void {
  const parsed = ActorHashSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid opaque session identifier is required.' });
    return;
  }
  res.json({
    actorHash: hashContributorId(parsed.data.opaqueId),
    utcDayKey: computeUtcDayKey(),
  });
}

const EvaluateVoteSchema = z.object({
  field: z.string().trim().min(2).max(80),
  specialization: z.string().trim().min(2).max(80),
  term: z.string().trim().min(1).max(80),
  opaqueId: z.string().trim().min(4).max(128),
  tier: z.enum(['tier1_anon', 'tier2_signoff']),
  voteAction: z.enum(['confirm', 'reject']),
  priorityVote: z.enum(['foundational', 'flexible', 'optional']),
  signoffHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  existingConfirmWeight: z.number().min(0).max(500).optional(),
  existingRejectWeight: z.number().min(0).max(500).optional(),
  isSeedBaseline: z.boolean().optional(),
});

export function handleTokenEvaluateVote(req: Request, res: Response): void {
  const parsed = EvaluateVoteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid token vote payload.' });
    return;
  }
  const d = parsed.data;
  if (d.tier === 'tier2_signoff' && !d.signoffHash) {
    res.status(400).json({ error: 'Verified sign-off votes require a 64-character SHA-256 signoffHash.' });
    return;
  }

  const stop = evaluateStopwordAndNoise(d.term);
  if (stop.blocked) {
    res.json({
      accepted: false,
      status: 'blocked_stopword',
      reason: stop.reason,
      matchedStopwords: stop.matchedStopwords,
    });
    return;
  }

  const weight = d.tier === 'tier2_signoff' ? TIER2_VOTE_WEIGHT : TIER1_VOTE_WEIGHT;
  const nextConfirm = (d.existingConfirmWeight ?? 0) + (d.voteAction === 'confirm' ? weight : 0);
  const nextReject = (d.existingRejectWeight ?? 0) + (d.voteAction === 'reject' ? weight : 0);
  const drift = evaluateCrossFieldDrift({
    field: d.field,
    specialization: d.specialization,
    tokenKey: stop.normalizedKey,
    label: d.term,
    confirmWeight: nextConfirm,
    rejectWeight: nextReject,
    isSeedBaseline: d.isSeedBaseline,
  });

  const actorHash = hashContributorId(d.opaqueId);
  const utcDayKey = computeUtcDayKey();
  const tokenId = buildTokenId(d.field, d.specialization, stop.normalizedKey);
  const receiptId = `tv_${slugifySegment(tokenId).slice(0, 48)}__${actorHash.slice(0, 20)}__${utcDayKey}`;

  res.json({
    accepted: true,
    tokenId,
    normalizedKey: stop.normalizedKey,
    actorHash,
    utcDayKey,
    receiptId,
    weight,
    tier: d.tier,
    nextStatus: drift.quarantined ? 'quarantined' : 'pending_verification',
    driftScore: drift.driftScore,
    driftReason: drift.reason,
  });
}
