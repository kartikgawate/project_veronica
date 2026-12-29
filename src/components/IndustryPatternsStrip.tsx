import { useState } from 'react';
import { Database, HelpCircle, Sparkles } from 'lucide-react';
import {
  computeDecayedWeight,
  CONSENSUS_QUORUM_MIN,
  DECAY_HALF_LIFE_DAYS,
  dominantPriority,
  type TokenLedgerEntry,
} from '../tokenGuardShared';

interface IndustryPatternsStripProps {
  field: string;
  specialization: string;
  isDynamicPair: boolean;
  patterns: TokenLedgerEntry[];
  onOpenLedgerForPair: (field: string, specialization: string) => void;
}

export function IndustryPatternsStrip({
  field,
  specialization,
  isDynamicPair,
  patterns,
  onOpenLedgerForPair,
}: IndustryPatternsStripProps) {
  const [openWhyId, setOpenWhyId] = useState<string | null>(null);

  if (patterns.length === 0) return null;

  return (
    <section
      aria-label="Industry Pattern Suggestions from Token Ledger"
      className="rounded-xl border border-[#F59E0B]/40 bg-[#0F1D3D] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#FCD34D]" aria-hidden="true" />
            <h3 className="text-xs font-semibold text-[#F1F5F9]">
              Industry Pattern (Suggested) · {field} → {specialization}
            </h3>
            {isDynamicPair && (
              <span className="rounded border border-[#38BDF8]/40 bg-[#1E3A5F]/55 px-1.5 py-0 font-mono text-[10px] text-[#38BDF8]">
                Dynamic
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-[#94A3B8]">
            Missing patterns surfaced from the active ledger — never auto-confirmed and never override verbatim Evidence Lock quotes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenLedgerForPair(field, specialization)}
          className="inline-flex items-center gap-1 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-2.5 py-1 text-[11px] font-medium text-[#38BDF8] hover:border-[#38BDF8] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Database className="h-3 w-3" aria-hidden="true" />
          Open Ledger
        </button>
      </div>

      <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {patterns.slice(0, 6).map((p) => {
          const decayed = computeDecayedWeight(
            p.confirmWeight - p.rejectWeight,
            p.lastUpdatedIso
          );
          const priority = dominantPriority(p.priorityVotes);
          const expanded = openWhyId === p.tokenId;

          return (
            <li
              key={p.tokenId}
              className="rounded-lg border border-[#1E3A5F] bg-[#09142B] p-3 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-block rounded border border-[#F59E0B]/40 bg-[#78350F]/35 px-1.5 py-0 font-mono text-[9px] font-semibold text-[#FCD34D]">
                    Industry Pattern (Suggested)
                  </span>
                  <p className="mt-1 font-semibold text-[#F1F5F9] leading-snug">
                    {p.label}
                  </p>
                </div>

                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenWhyId(expanded ? null : p.tokenId)}
                  className="inline-flex items-center gap-1 rounded border border-[#1E3A5F] bg-[#0F1D3D] px-1.5 py-0.5 font-mono text-[10px] text-[#38BDF8] hover:border-[#38BDF8] shrink-0 cursor-pointer"
                >
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                  Why?
                </button>
              </div>

              {p.description && (
                <p className="mt-1 text-[11px] leading-snug text-[#94A3B8]">
                  {p.description}
                </p>
              )}

              {expanded && (
                <div className="mt-2 rounded border border-[#38BDF8]/40 bg-[#060D1F] p-2.5 font-mono text-[10px] leading-relaxed text-[#CBD5E1] space-y-0.5">
                  <p>
                    Source:{' '}
                    <span className="text-[#38BDF8]">
                      {p.isSeedBaseline ? 'Seed Baseline + Verified Quorum' : 'Verified SHA-256 Sign-Off'}
                    </span>
                  </p>
                  <p>
                    Quorum: <span className="text-[#34D399]">{p.verifiedQuorumCount}/{CONSENSUS_QUORUM_MIN}</span> · Priority: {priority}
                  </p>
                  <p>
                    Weight: <span className="text-[#34D399]">{decayed.toFixed(2)}</span> decayed ({DECAY_HALF_LIFE_DAYS}d half-life) · Drift: {Math.round(p.driftScore * 100)}%
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
