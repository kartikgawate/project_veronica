import { useState } from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import type { ClarificationQuestion } from '../types';

interface ClarificationQAProps {
  questions: ClarificationQuestion[];
  answers: Record<string, string>;
  onAnswerChange: (questionId: string, answer: string) => void;
  onResetAnswers: () => void;
  onFocusLinkedSpan?: (linkedVagueId: string) => void;
}

const PRIORITY_STYLES: Record<ClarificationQuestion['priority'], string> = {
  Critical: 'text-[#FDA4AF] bg-[#881337]/35 border-[#F43F5E]/40',
  High: 'text-[#FCD34D] bg-[#78350F]/35 border-[#F59E0B]/40',
  Medium: 'text-[#38BDF8] bg-[#1E3A5F]/55 border-[#38BDF8]/40',
};

export function ClarificationQA({
  questions,
  answers,
  onAnswerChange,
  onResetAnswers,
  onFocusLinkedSpan,
}: ClarificationQAProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const answeredCount = questions.filter(
    (q) => (answers[q.id] ?? '').trim().length > 0
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#94A3B8] tabular-nums">
          {answeredCount} of {questions.length} clarified · Answering updates the Readiness Gate live without altering original client evidence.
        </p>
        {answeredCount > 0 && (
          <button
            type="button"
            onClick={() => {
              setDrafts({});
              onResetAnswers();
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset answers
          </button>
        )}
      </div>

      {questions.length === 0 ? (
        <div className="rounded-lg bg-[#09142B] p-4 text-xs text-[#94A3B8]">
          No open clarification questions remain for this brief.
        </div>
      ) : (
        <ol className="divide-y divide-[#1E3A5F]">
          {questions.map((q) => {
            const currentAnswer = (answers[q.id] ?? '').trim();
            const isResolved = currentAnswer.length > 0;
            const draftVal = drafts[q.id] ?? currentAnswer;

            return (
              <li key={q.id} className="py-4 first:pt-1 last:pb-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#94A3B8] tabular-nums">
                      Q{q.rank}
                    </span>
                    <span
                      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${PRIORITY_STYLES[q.priority]}`}
                    >
                      {q.priority}
                    </span>
                    <span className="font-mono text-[11px] text-[#34D399] tabular-nums">
                      +{q.pointsValue} pts max
                    </span>
                    {q.linkedVagueId && onFocusLinkedSpan && (
                      <button
                        type="button"
                        onClick={() => onFocusLinkedSpan(q.linkedVagueId!)}
                        className="font-mono text-[11px] text-[#FCD34D] underline decoration-[#F59E0B]/50 underline-offset-2 hover:text-[#F1F5F9] cursor-pointer"
                      >
                        Jump to span
                      </button>
                    )}
                  </div>

                  {isResolved && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#34D399]">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Clarified
                    </span>
                  )}
                </div>

                <p className="mt-2 text-sm font-medium text-[#F1F5F9]">
                  {q.question}
                </p>
                <p className="mt-1 text-xs text-[#94A3B8]">{q.whyItMatters}</p>

                {/* Quick Option Chips */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {q.quickOptions.map((opt) => {
                    const isPicked = currentAnswer === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setDrafts((prev) => ({ ...prev, [q.id]: opt }));
                          onAnswerChange(q.id, isPicked ? '' : opt);
                        }}
                        className={`rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                          isPicked
                            ? 'border-[#10B981] bg-[#064E3B]/40 text-[#6EE7B7]'
                            : 'border-[#1E3A5F] bg-[#09142B] text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>

                {/* Custom Answer Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onAnswerChange(q.id, draftVal.trim());
                  }}
                  className="mt-2.5 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={draftVal}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder="Or enter client's explicit answer..."
                    className="min-w-0 flex-1 rounded-md border border-[#1E3A5F] bg-[#09142B] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isResolved ? 'Update' : 'Apply'}
                  </button>
                </form>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
