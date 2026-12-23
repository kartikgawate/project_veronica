import { AlertCircle, CheckCircle2, HelpCircle } from 'lucide-react';
import type { TriageItem } from '../triage';

interface ThreeBucketCardsProps {
  confirmedItems: TriageItem[];
  unclearItems: TriageItem[];
  missingItems: TriageItem[];
  onSelectOffsetItem: (id: string) => void;
  onJumpToQuestion: (questionId: string) => void;
}

export function ThreeBucketCards({
  confirmedItems,
  unclearItems,
  missingItems,
  onSelectOffsetItem,
  onJumpToQuestion,
}: ThreeBucketCardsProps) {
  return (
    <section
      aria-label="Three-Bucket Requirement Classification"
      className="grid grid-cols-1 gap-4 md:grid-cols-3"
    >
      {/* Bucket 1: Confirmed Requirements (Green) */}
      <div className="flex flex-col rounded-xl border border-[#10B981]/40 bg-[#0F1D3D] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 border-b border-[#1E3A5F] pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#F1F5F9] truncate">
              Confirmed Requirements
            </h3>
          </div>
          <span className="inline-flex items-center rounded-full border border-[#10B981]/40 bg-[#10B981]/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#34D399] tabular-nums shrink-0">
            {confirmedItems.length}
          </span>
        </div>

        <ul className="mt-3 flex-1 space-y-2.5">
          {confirmedItems.length === 0 ? (
            <li className="text-xs text-[#94A3B8]">
              No confirmed items yet. Resolve questions below to populate.
            </li>
          ) : (
            confirmedItems.map((item) => {
              const hasOffset =
                typeof item.char_start === 'number' &&
                typeof item.char_end === 'number';
              const rawHighlightId = item.id.replace(/^tri-/, '');

              return (
                <li
                  key={item.id}
                  className="rounded-lg bg-[#09142B] px-3 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-[#6EE7B7]">
                      {item.title}
                    </span>
                    {hasOffset ? (
                      <button
                        type="button"
                        onClick={() => onSelectOffsetItem(rawHighlightId)}
                        className="font-mono text-[10px] text-[#34D399] underline decoration-[#10B981]/40 underline-offset-2 tabular-nums hover:text-white cursor-pointer"
                      >
                        [{item.char_start}:{item.char_end}]
                      </button>
                    ) : (
                      <span className="font-mono text-[10px] text-[#34D399]">
                        {item.isFromResolution ? 'Resolved' : 'Explicit'}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[#CBD5E1]">
                    {item.detail}
                  </p>
                </li>
              );
            })
          )}
        </ul>
      </div>

      {/* Bucket 2: Unclear Wording (Amber) */}
      <div className="flex flex-col rounded-xl border border-[#F59E0B]/40 bg-[#0F1D3D] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 border-b border-[#1E3A5F] pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <HelpCircle className="h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#F1F5F9] truncate">
              Unclear Wording
            </h3>
          </div>
          <span className="inline-flex items-center rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#FCD34D] tabular-nums shrink-0">
            {unclearItems.length}
          </span>
        </div>

        <ul className="mt-3 flex-1 space-y-2.5">
          {unclearItems.length === 0 ? (
            <li className="text-xs text-[#34D399]">
              No unclear qualifiers remaining.
            </li>
          ) : (
            unclearItems.map((item) => {
              const hasOffset =
                typeof item.char_start === 'number' &&
                typeof item.char_end === 'number';
              const rawHighlightId = item.id.replace(/^tri-/, '');

              return (
                <li
                  key={item.id}
                  className="rounded-lg bg-[#09142B] px-3 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-mono font-semibold text-[#FCD34D]">
                      {item.title}
                    </span>
                    {hasOffset && (
                      <button
                        type="button"
                        onClick={() => onSelectOffsetItem(rawHighlightId)}
                        className="font-mono text-[10px] text-[#FCD34D] underline decoration-[#F59E0B]/40 underline-offset-2 tabular-nums hover:text-white cursor-pointer"
                      >
                        [{item.char_start}:{item.char_end}]
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[#CBD5E1]">
                    {item.riskReason ?? item.detail}
                  </p>
                  {item.linkedQuestionId && (
                    <button
                      type="button"
                      onClick={() => onJumpToQuestion(item.linkedQuestionId!)}
                      className="mt-1.5 text-[11px] font-medium text-[#FCD34D] hover:text-white underline underline-offset-2 cursor-pointer"
                    >
                      Clarify wording →
                    </button>
                  )}
                </li>
              );
            })
          )}
        </ul>
      </div>

      {/* Bucket 3: Missing Decisions (Red, strictly labeled "To be confirmed") */}
      <div className="flex flex-col rounded-xl border border-[#F43F5E]/40 bg-[#0F1D3D] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 border-b border-[#1E3A5F] pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#F43F5E]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#F1F5F9] truncate">
              Missing Decisions
            </h3>
          </div>
          <span className="inline-flex items-center rounded-full border border-[#F43F5E]/40 bg-[#F43F5E]/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#FDA4AF] tabular-nums shrink-0">
            {missingItems.length}
          </span>
        </div>

        <ul className="mt-3 flex-1 space-y-2.5">
          {missingItems.length === 0 ? (
            <li className="text-xs text-[#34D399]">
              All tracked decisions have been confirmed.
            </li>
          ) : (
            missingItems.map((item) => (
              <li
                key={item.id}
                className="rounded-lg bg-[#09142B] px-3 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-semibold text-[#FDA4AF]">
                    {item.title}
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">
                    {item.priority}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] font-medium text-[#FCA5A5]">
                  To be confirmed
                </p>
                {item.linkedQuestionId && (
                  <button
                    type="button"
                    onClick={() => onJumpToQuestion(item.linkedQuestionId!)}
                    className="mt-1.5 text-[11px] font-medium text-[#FDA4AF] hover:text-white underline underline-offset-2 cursor-pointer"
                  >
                    Resolve item →
                  </button>
                )}
              </li>
            ))
          )}
        </ul>
      </div>
    </section>
  );
}
