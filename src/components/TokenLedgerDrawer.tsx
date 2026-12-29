import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Database,
  FlaskConical,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  computeDecayedWeight,
  CONSENSUS_QUORUM_MIN,
  DECAY_HALF_LIFE_DAYS,
  dominantPriority,
  slugifySegment,
  type TokenLedgerEntry,
  type TokenLedgerStatus,
  type TokenPriority,
} from '../tokenGuardShared';
import {
  buildSpecializationCatalog,
  checkCandidateTokenWithGuard,
  type ActorIdentity,
  type TokenGuardCheckResponse,
} from '../tokenLedgerStore';
import type { StorageMode } from '../workspaceStore';

interface TokenLedgerDrawerProps {
  open: boolean;
  onClose: () => void;
  variant?: 'drawer' | 'page';
  entries: TokenLedgerEntry[];
  storageMode: StorageMode;
  identity: ActorIdentity | null;
  selectedField: string;
  selectedSpecialization: string;
  onSelectPair: (field: string, specialization: string) => void;
  isBusy: boolean;
  onVote: (params: {
    field: string;
    specialization: string;
    label: string;
    description?: string;
    voteAction: 'confirm' | 'reject';
    priorityVote: TokenPriority;
  }) => Promise<void>;
}

const STATUS_BADGE: Record<TokenLedgerStatus, { label: string; cls: string }> = {
  active: {
    label: 'Active',
    cls: 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]',
  },
  pending_verification: {
    label: 'Pending Verification',
    cls: 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]',
  },
  quarantined: {
    label: 'Quarantined',
    cls: 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]',
  },
  blocked_stopword: {
    label: 'Blocked Stop-word',
    cls: 'border-[#F43F5E]/55 bg-[#881337]/35 text-[#FDA4AF]',
  },
};

export function TokenLedgerDrawer({
  open,
  onClose,
  variant = 'drawer',
  entries,
  storageMode,
  identity,
  selectedField,
  selectedSpecialization,
  onSelectPair,
  isBusy,
  onVote,
}: TokenLedgerDrawerProps) {
  const [showMoreSpecs, setShowMoreSpecs] = useState(false);
  const [testTerm, setTestTerm] = useState('');
  const [testResult, setTestResult] = useState<TokenGuardCheckResponse | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  const [newLabel, setNewLabel] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPriority, setNewPriority] = useState<TokenPriority>('flexible');
  const [votingTokenId, setVotingTokenId] = useState<string | null>(null);
  const [priorityPick, setPriorityPick] = useState<Record<string, TokenPriority>>({});

  const catalog = useMemo(() => buildSpecializationCatalog(entries), [entries]);

  const activeSpecTokens = useMemo(() => {
    const fSlug = slugifySegment(selectedField);
    const sSlug = slugifySegment(selectedSpecialization);
    return entries
      .filter(
        (e) =>
          slugifySegment(e.field) === fSlug &&
          slugifySegment(e.specialization) === sSlug
      )
      .sort((a, b) => {
        // Active first, then pending, then quarantined
        const rank = { active: 0, pending_verification: 1, quarantined: 2, blocked_stopword: 3 };
        if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
        const da = computeDecayedWeight(a.confirmWeight - a.rejectWeight, a.lastUpdatedIso);
        const db = computeDecayedWeight(b.confirmWeight - b.rejectWeight, b.lastUpdatedIso);
        return db - da;
      });
  }, [entries, selectedField, selectedSpecialization]);

  if (!open) return null;

  const isSelected = (field: string, spec: string) =>
    slugifySegment(field) === slugifySegment(selectedField) &&
    slugifySegment(spec) === slugifySegment(selectedSpecialization);

  const handleRunTest = async (e: FormEvent) => {
    e.preventDefault();
    if (!testTerm.trim() || isTesting) return;
    setIsTesting(true);
    try {
      const res = await checkCandidateTokenWithGuard({
        field: selectedField,
        specialization: selectedSpecialization,
        term: testTerm.trim(),
      });
      setTestResult(res);
    } finally {
      setIsTesting(false);
    }
  };

  const handleAddCandidate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim() || isBusy) return;
    setVotingTokenId('__new__');
    try {
      await onVote({
        field: selectedField,
        specialization: selectedSpecialization,
        label: newLabel.trim(),
        description: newDesc.trim() || undefined,
        voteAction: 'confirm',
        priorityVote: newPriority,
      });
      setNewLabel('');
      setNewDesc('');
    } finally {
      setVotingTokenId(null);
    }
  };

  const handleRowVote = async (
    entry: TokenLedgerEntry,
    voteAction: 'confirm' | 'reject'
  ) => {
    if (isBusy || votingTokenId) return;
    setVotingTokenId(entry.tokenId);
    try {
      await onVote({
        field: entry.field,
        specialization: entry.specialization,
        label: entry.label,
        description: entry.description,
        voteAction,
        priorityVote: priorityPick[entry.tokenId] ?? dominantPriority(entry.priorityVotes),
      });
    } finally {
      setVotingTokenId(null);
    }
  };

  const secondaryPairs = [...catalog.more, ...catalog.dynamic];

  const isPage = variant === 'page';

  return (
    <div
      className={isPage ? 'mx-auto w-full max-w-5xl' : 'fixed inset-0 z-50 flex justify-end'}
      role={isPage ? 'region' : 'dialog'}
      aria-modal={isPage ? undefined : false}
      aria-label="Field to Specialization Weighted Token Ledger"
    >
      {!isPage && (
        <div
          className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-[2px]"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={
          isPage
            ? 'flex w-full flex-col overflow-hidden rounded-2xl border border-[#1E3A5F] bg-[#060D1F] shadow-xl'
            : 'relative z-10 flex h-full w-full max-w-xl flex-col border-l border-[#1E3A5F] bg-[#060D1F] shadow-2xl'
        }
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#1E3A5F] bg-[#09142B] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Database className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
              <h2 className={isPage ? 'text-lg font-bold text-[#F1F5F9]' : 'text-sm font-semibold text-[#F1F5F9]'}>
                Weighted Token Ledger
              </h2>
              <span className="rounded bg-[#0F1D3D] px-2 py-0.5 font-mono text-[10px] text-[#38BDF8]">
                {DECAY_HALF_LIFE_DAYS}d half-life
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#94A3B8]">
              Two-level industry patterns with stop-word blocking, drift quarantine &amp; hashed zero-login anti-poisoning.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isPage ? 'Back to Workspace' : 'Close Token Ledger drawer'}
            className={
              isPage
                ? 'inline-flex items-center gap-1 rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer'
                : 'rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] p-1.5 text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer'
            }
          >
            {isPage ? '← Workspace' : <X className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Read-only Trust & Storage Posture */}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3.5 py-2.5 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 font-mono ${
                identity?.authMode === 'firebase_anon'
                  ? 'text-[#34D399]'
                  : 'text-[#FCD34D]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {identity?.authMode === 'firebase_anon'
                ? 'Anon Auth UID Active'
                : 'Local Hashed Session'}
            </span>
            <span className="text-[#94A3B8]">·</span>
            <span
              className={`font-mono ${
                storageMode === 'firestore' ? 'text-[#38BDF8]' : 'text-[#FCD34D]'
              }`}
            >
              {storageMode === 'firestore' ? 'Firestore Synced' : 'Local Preview Cache'}
            </span>
            <span className="text-[#94A3B8]">·</span>
            <span className="inline-flex items-center gap-1 font-mono text-[#94A3B8]">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Moderation Read-Only
            </span>
            {identity?.authMode !== 'firebase_anon' && (
              <p className="w-full text-[10px] leading-relaxed text-[#94A3B8]">
                Zero login required. To bind votes to a Firebase Anonymous Auth UID across sessions, enable Anonymous sign-in under Firebase Console → Authentication.
              </p>
            )}
          </div>

          {/* Two-Level Field → Specialization Picker (Top 6 + "See more") */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#F1F5F9]">
                Field → Specialization
              </h3>
              <span className="font-mono text-[10px] text-[#94A3B8]">
                {catalog.primary.length} top · {secondaryPairs.length} more
              </span>
            </div>

            <div className="grid max-h-60 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {catalog.primary.map((item) => {
                const active = isSelected(item.field, item.specialization);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectPair(item.field, item.specialization)}
                    className={`rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#38BDF8] bg-[#1E3A5F]/55 text-[#38BDF8]'
                        : 'border-[#1E3A5F] bg-[#0F1D3D] text-[#CBD5E1] hover:border-[#38BDF8]'
                    }`}
                  >
                    <p className="font-mono text-[10px] text-[#38BDF8] truncate">
                      {item.field}
                    </p>
                    <p className="text-xs font-semibold truncate">
                      {item.specialization}
                    </p>
                  </button>
                );
              })}

              {showMoreSpecs &&
                secondaryPairs.map((item) => {
                  const active = isSelected(item.field, item.specialization);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectPair(item.field, item.specialization)}
                      className={`rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#38BDF8] bg-[#1E3A5F]/55 text-[#38BDF8]'
                          : 'border-[#1E3A5F] bg-[#09142B] text-[#CBD5E1] hover:border-[#38BDF8]'
                      }`}
                    >
                      <p className="flex items-center justify-between gap-1 font-mono text-[10px] text-[#94A3B8]">
                        <span className="truncate">{item.field}</span>
                        {item.group === 'dynamic' && (
                          <span className="text-[#FCD34D]">Dynamic</span>
                        )}
                      </p>
                      <p className="text-xs font-semibold truncate">
                        {item.specialization}
                      </p>
                    </button>
                  );
                })}
            </div>

            {secondaryPairs.length > 0 && (
              <button
                type="button"
                onClick={() => setShowMoreSpecs((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-md border border-[#1E3A5F] bg-[#09142B] px-3 py-1 text-[11px] font-medium text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer"
              >
                {showMoreSpecs ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    Show fewer specializations
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    See more ({secondaryPairs.length} software &amp; non-software fields)
                  </>
                )}
              </button>
            )}
          </section>

          {/* Stop-Word & Cross-Field Drift Live Tester */}
          <section className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-4 space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#F1F5F9]">
              <FlaskConical className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
              Stop-Word &amp; Drift Guard Tester
            </h3>
            <p className="text-[11px] text-[#94A3B8]">
              Test multilingual fillers (e.g. <span className="font-mono text-[#CBD5E1]">bhai</span>,{' '}
              <span className="font-mono text-[#CBD5E1]">aahe</span>,{' '}
              <span className="font-mono text-[#CBD5E1]">website</span>) or mismatched terms (e.g.{' '}
              <span className="font-mono text-[#CBD5E1]">shopping cart</span> in Clinic).
            </p>
            <form onSubmit={(e) => void handleRunTest(e)} className="flex gap-2">
              <input
                type="text"
                value={testTerm}
                onChange={(e) => setTestTerm(e.target.value)}
                placeholder="Type candidate term to test..."
                maxLength={80}
                className="min-w-0 flex-1 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
              />
              <button
                type="submit"
                disabled={isTesting || !testTerm.trim()}
                className="rounded-lg border border-[#38BDF8]/40 bg-[#1E3A5F]/55 px-3 py-1.5 text-xs font-semibold text-[#38BDF8] hover:bg-[#1E3A5F]/55 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {isTesting ? 'Checking...' : 'Test'}
              </button>
            </form>

            {testResult && (
              <div
                className={`rounded-lg border px-3 py-2 text-[11px] ${
                  testResult.status === 'blocked_stopword'
                    ? 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]'
                    : testResult.status === 'quarantined'
                    ? 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]'
                    : 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]'
                }`}
              >
                <p className="font-mono font-semibold uppercase">
                  {testResult.status.replace('_', ' ')} · Drift {(testResult.driftScore * 100).toFixed(0)}%
                </p>
                <p className="mt-0.5 leading-relaxed">
                  {testResult.reason ||
                    `Passed guard for ${selectedField} → ${selectedSpecialization}. Key: ${testResult.normalizedKey}`}
                </p>
              </div>
            )}
          </section>

          {/* Token Entries List */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#F1F5F9]">
                  {selectedField} → {selectedSpecialization}
                </h3>
                <p className="text-[10px] text-[#94A3B8]">
                  Anonymous votes count as <span className="font-mono text-[#FCD34D]">0.25x pending_verification</span> (max 1/token/24h).
                </p>
              </div>
              <span className="font-mono text-[10px] text-[#94A3B8] tabular-nums">
                {activeSpecTokens.length} pattern{activeSpecTokens.length === 1 ? '' : 's'}
              </span>
            </div>

            {activeSpecTokens.length === 0 ? (
              <p className="rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4 text-xs text-[#94A3B8]">
                No patterns recorded for this specialization yet. Propose one below — it will enter as <span className="font-mono text-[#FCD34D]">pending_verification</span>.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {activeSpecTokens.map((entry) => {
                  const badge = STATUS_BADGE[entry.status];
                  const decayed = computeDecayedWeight(
                    entry.confirmWeight - entry.rejectWeight,
                    entry.lastUpdatedIso
                  );
                  const currentPick =
                    priorityPick[entry.tokenId] ?? dominantPriority(entry.priorityVotes);
                  const rowBusy = isBusy || votingTokenId === entry.tokenId;

                  return (
                    <li
                      key={entry.tokenId}
                      className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-xs font-semibold text-[#F1F5F9]">
                              {entry.label}
                            </p>
                            {entry.isSeedBaseline && (
                              <span className="rounded border border-[#38BDF8]/40 bg-[#1E3A5F]/55 px-1.5 py-0 font-mono text-[9px] font-semibold text-[#38BDF8]">
                                Seed Baseline
                              </span>
                            )}
                          </div>
                          {entry.description && (
                            <p className="mt-0.5 text-[11px] leading-snug text-[#94A3B8]">
                              {entry.description}
                            </p>
                          )}
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-[#CBD5E1] tabular-nums">
                        <span>Decayed: <strong className="text-[#34D399]">{decayed.toFixed(2)}</strong></span>
                        <span>Raw: +{entry.confirmWeight.toFixed(2)} / -{entry.rejectWeight.toFixed(2)}</span>
                        <span>Quorum: {entry.verifiedQuorumCount}/{CONSENSUS_QUORUM_MIN}</span>
                        <span className={entry.driftScore > 0.7 ? 'text-[#FDA4AF]' : 'text-[#94A3B8]'}>
                          Drift: {Math.round(entry.driftScore * 100)}%
                        </span>
                      </div>

                      {entry.driftReason && (
                        <p className="flex items-start gap-1.5 rounded bg-[#881337]/35 px-2.5 py-1.5 text-[10px] text-[#FDA4AF]">
                          <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                          {entry.driftReason}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E3A5F]/70 pt-2">
                        <select
                          aria-label={`Priority vote for ${entry.label}`}
                          value={currentPick}
                          onChange={(e) =>
                            setPriorityPick((prev) => ({
                              ...prev,
                              [entry.tokenId]: e.target.value as TokenPriority,
                            }))
                          }
                          className="rounded border border-[#1E3A5F] bg-[#09142B] px-2 py-1 font-mono text-[10px] text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none"
                        >
                          <option value="foundational">Foundational</option>
                          <option value="flexible">Flexible</option>
                          <option value="optional">Optional</option>
                        </select>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => void handleRowVote(entry, 'confirm')}
                            className="inline-flex items-center gap-1 rounded-md border border-[#10B981]/35 bg-[#064E3B]/40 px-2.5 py-1 text-[10px] font-semibold text-[#34D399] hover:bg-[#064E3B]/40 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                          >
                            <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                            {votingTokenId === entry.tokenId ? 'Voting...' : 'Confirm (+0.25x)'}
                          </button>
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => void handleRowVote(entry, 'reject')}
                            className="inline-flex items-center gap-1 rounded-md border border-[#F59E0B]/40 bg-[#78350F]/35 px-2.5 py-1 text-[10px] font-semibold text-[#FCD34D] hover:bg-[#78350F]/35 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                          >
                            <ThumbsDown className="h-3 w-3" aria-hidden="true" />
                            Flag Drift
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Propose New Candidate Token */}
          <section className="rounded-xl border border-[#1E3A5F] bg-[#09142B] p-4 space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#F1F5F9]">
              <Plus className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
              Suggest New Pattern (Pending Verification)
            </h3>
            <p className="flex items-start gap-1.5 text-[10px] text-[#94A3B8]">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[#FCD34D]" aria-hidden="true" />
              Submitted terms pass stop-word &amp; cross-field checks and cannot self-promote to Active.
            </p>
            <form onSubmit={(e) => void handleAddCandidate(e)} className="space-y-2">
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g., Accessibility Compliance or Kitchen Printer Sync"
                maxLength={64}
                className="w-full rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
              />
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Short description (optional, never paste client PII)"
                maxLength={180}
                className="w-full rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as TokenPriority)}
                  className="rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-2.5 py-1.5 text-xs text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none"
                >
                  <option value="foundational">Foundational</option>
                  <option value="flexible">Flexible</option>
                  <option value="optional">Optional</option>
                </select>
                <button
                  type="submit"
                  disabled={isBusy || votingTokenId === '__new__' || !newLabel.trim()}
                  className="flex-1 rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  {votingTokenId === '__new__' ? 'Checking & Saving...' : 'Submit Candidate (+0.25x)'}
                </button>
              </div>
            </form>
          </section>
        </div>
      </aside>
    </div>
  );
}
