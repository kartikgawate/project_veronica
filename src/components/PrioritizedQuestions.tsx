import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Mail,
  MessageCircle,
  RotateCcw,
} from 'lucide-react';
import {
  formatQuestionsMessage,
  type PrioritizedQuestion,
  type TriageBriefFields,
} from '../triage';
import type { MatrixFilter } from './TriageMatrix';

interface PrioritizedQuestionsProps {
  questions: PrioritizedQuestion[];
  briefFields: TriageBriefFields;
  domain: string;
  readinessTotal: number;
  answers: Record<string, string>;
  activeFilter: MatrixFilter | null;
  focusedQuestionId: string | null;
  formatMode?: 'email' | 'whatsapp';
  onFormatModeChange?: (mode: 'email' | 'whatsapp') => void;
  onClearFilter: () => void;
  onResolveQuestion: (questionId: string, answer: string) => void;
  onResetAllAnswers: () => void;
  onSelectOffsetSpan: (spanId: string) => void;
  onCopyDraft: (text: string, modeLabel: string) => void;
}

const TIER_META: Record<
  1 | 2 | 3,
  {
    title: string;
    badgeClass: string;
    headingClass: string;
    borderClass: string;
  }
> = {
  1: {
    title: '#1 Critical Blockers',
    badgeClass: 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]',
    headingClass: 'text-[#FDA4AF]',
    borderClass: 'border-[#F43F5E]/40',
  },
  2: {
    title: '#2 Add-on Enhancements',
    badgeClass: 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]',
    headingClass: 'text-[#FCD34D]',
    borderClass: 'border-[#F59E0B]/40',
  },
  3: {
    title: '#3 Optional Nice-to-Haves',
    badgeClass: 'border-[#38BDF8]/40 bg-[#1E3A5F]/55 text-[#38BDF8]',
    headingClass: 'text-[#38BDF8]',
    borderClass: 'border-[#38BDF8]/40',
  },
};

export function PrioritizedQuestions({
  questions,
  briefFields,
  domain,
  readinessTotal,
  answers,
  activeFilter,
  focusedQuestionId,
  formatMode: controlledFormatMode,
  onFormatModeChange,
  onClearFilter,
  onResolveQuestion,
  onResetAllAnswers,
  onSelectOffsetSpan,
  onCopyDraft,
}: PrioritizedQuestionsProps) {
  const [internalFormatMode, setInternalFormatMode] = useState<'email' | 'whatsapp'>('email');
  const formatMode = controlledFormatMode ?? internalFormatMode;
  const setFormatMode = onFormatModeChange ?? setInternalFormatMode;
  const [draftInputs, setDraftInputs] = useState<Record<string, string>>({});
  const [copiedDraft, setCopiedDraft] = useState(false);
  const questionRefs = useRef<Record<string, HTMLLIElement | null>>({});

  useEffect(() => {
    if (!focusedQuestionId) return;
    const node = questionRefs.current[focusedQuestionId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [focusedQuestionId, activeFilter]);

  const filteredQuestions = useMemo(() => {
    if (!activeFilter) return questions;
    return questions.filter((q) => {
      if (q.priority !== activeFilter.priority) return false;
      if (activeFilter.bucket === 'Confirmed') return Boolean(q.resolvedAnswer);
      return !q.resolvedAnswer && q.sourceBucket === activeFilter.bucket;
    });
  }, [questions, activeFilter]);

  const formattedMessage = useMemo(
    () =>
      formatQuestionsMessage(
        filteredQuestions,
        formatMode,
        domain,
        readinessTotal
      ),
    [filteredQuestions, formatMode, domain, readinessTotal]
  );

  const resolvedTotal = questions.filter((q) => Boolean(q.resolvedAnswer)).length;

  const groupedTiers: Array<{ tier: 1 | 2 | 3; list: PrioritizedQuestion[] }> = (
    [
      { tier: 1, list: filteredQuestions.filter((q) => q.tierNumber === 1) },
      { tier: 2, list: filteredQuestions.filter((q) => q.tierNumber === 2) },
      { tier: 3, list: filteredQuestions.filter((q) => q.tierNumber === 3) },
    ] as Array<{ tier: 1 | 2 | 3; list: PrioritizedQuestion[] }>
  ).filter((g) => g.list.length > 0);

  const handleCopyClick = () => {
    onCopyDraft(
      formattedMessage,
      formatMode === 'email' ? 'Standard Email' : 'WhatsApp-Ready'
    );
    setCopiedDraft(true);
    window.setTimeout(() => setCopiedDraft(false), 1800);
  };

  const briefFieldRows: Array<{ label: string; value: string }> = [
    { label: 'Pages/Screens', value: briefFields.pagesScreens },
    { label: 'Budget', value: briefFields.budget },
    { label: 'Deadline', value: briefFields.deadline },
    { label: 'Content Owner', value: briefFields.contentOwner },
    { label: 'Target Users', value: briefFields.targetUsers },
    { label: 'Tech Stack', value: briefFields.techStack },
    { label: 'Definition of Done', value: briefFields.definitionOfDone },
  ];

  return (
    <section
      aria-label="Prioritized Client Questions"
      className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
    >
      {/* Header + Email / WhatsApp Format Toggle */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[#F1F5F9]">
            Prioritized Client Questions
          </h3>
          <p className="mt-0.5 text-xs text-[#94A3B8] tabular-nums">
            {resolvedTotal} of {questions.length} resolved · Resolving moves items to Confirmed and boosts Readiness Gate live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-[#1E3A5F] bg-[#09142B] p-0.5">
            <button
              type="button"
              onClick={() => setFormatMode('email')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                formatMode === 'email'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              Standard Email
            </button>
            <button
              type="button"
              onClick={() => setFormatMode('whatsapp')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                formatMode === 'whatsapp'
                  ? 'bg-[#047857] text-white font-semibold'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              WhatsApp-Ready
            </button>
          </div>

          {resolvedTotal > 0 && (
            <button
              type="button"
              onClick={() => {
                setDraftInputs({});
                onResetAllAnswers();
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Live Project Brief Fields Snapshot */}
      <div className="mt-4 rounded-lg bg-[#09142B] p-3.5">
        <p className="mb-2 text-[11px] font-semibold text-[#94A3B8]">
          Live Project Brief Fields
        </p>
        <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {briefFieldRows.map((row) => {
            const isTbc = row.value === 'To be confirmed';
            return (
              <div key={row.label} className="min-w-0">
                <dt className="text-[11px] text-[#94A3B8]">{row.label}</dt>
                <dd
                  title={row.value}
                  className={`truncate font-mono text-[11px] font-medium ${
                    isTbc ? 'text-[#FDA4AF]' : 'text-[#34D399]'
                  }`}
                >
                  {row.value}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>

      {/* Filter Indicator */}
      {activeFilter && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#38BDF8]/40 bg-[#1E3A5F]/55 px-3 py-2 text-xs text-[#38BDF8]">
          <span>
            Showing <strong>{filteredQuestions.length}</strong> question(s) matching{' '}
            <span className="font-mono">
              {activeFilter.priority} × {activeFilter.bucket}
            </span>
          </span>
          <button
            type="button"
            onClick={onClearFilter}
            className="font-medium text-[#F1F5F9] underline underline-offset-2 cursor-pointer"
          >
            Show All
          </button>
        </div>
      )}

      {/* Ranked Tier Lists */}
      <div className="mt-5 space-y-5">
        {groupedTiers.length === 0 ? (
          <div className="rounded-lg bg-[#09142B] p-4 text-xs text-[#94A3B8]">
            No questions match this matrix cell yet. Click{' '}
            <button
              type="button"
              onClick={onClearFilter}
              className="font-medium text-[#38BDF8] underline underline-offset-2 cursor-pointer"
            >
              Show All
            </button>{' '}
            to view all prioritized questions.
          </div>
        ) : (
          groupedTiers.map(({ tier, list }) => {
            const meta = TIER_META[tier];
            return (
              <div key={tier}>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <h4 className={`text-xs font-semibold ${meta.headingClass}`}>
                    {meta.title}
                  </h4>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${meta.badgeClass}`}
                  >
                    {list.filter((q) => !q.resolvedAnswer).length} open · {list.length} total
                  </span>
                </div>

                <ol className="space-y-2.5">
                  {list.map((q) => {
                    const currentAnswer = (answers[q.id] ?? '').trim();
                    const isResolved = currentAnswer.length > 0;
                    const draft = draftInputs[q.id] ?? currentAnswer;
                    const isFocused = focusedQuestionId === q.id;

                    return (
                      <li
                        key={q.id}
                        ref={(el) => {
                          questionRefs.current[q.id] = el;
                        }}
                        className={`rounded-lg border p-3.5 transition-colors ${
                          isResolved
                            ? 'border-[#10B981]/35 bg-[#064E3B]/40'
                            : isFocused
                            ? 'border-[#38BDF8] bg-[#09142B] ring-1 ring-[#38BDF8]'
                            : `${meta.borderClass} bg-[#09142B]`
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-semibold text-[#CBD5E1]">
                              {q.briefField}
                            </span>
                            <span className="font-mono text-[11px] text-[#34D399] tabular-nums">
                              +{q.pointsValue} pts
                            </span>
                            {q.linkedOffset && q.linkedSpanId && (
                              <button
                                type="button"
                                onClick={() => onSelectOffsetSpan(q.linkedSpanId!)}
                                className="font-mono text-[11px] text-[#FCD34D] underline underline-offset-2 hover:text-[#F1F5F9] cursor-pointer tabular-nums"
                              >
                                [{q.linkedOffset.char_start}:{q.linkedOffset.char_end}]
                              </button>
                            )}
                          </div>

                          {isResolved && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#34D399]">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Resolved
                            </span>
                          )}
                        </div>

                        <p className="mt-1.5 text-sm font-medium text-[#F1F5F9]">
                          {q.question}
                        </p>
                        <p className="mt-0.5 text-xs text-[#94A3B8]">
                          {q.whyItMatters}
                        </p>

                        {/* Quick-pick chips */}
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {q.quickOptions.map((opt) => {
                            const selected = currentAnswer === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => {
                                  setDraftInputs((prev) => ({ ...prev, [q.id]: opt }));
                                  onResolveQuestion(q.id, selected ? '' : opt);
                                }}
                                className={`rounded-md border px-2 py-1 text-[11px] transition-colors cursor-pointer ${
                                  selected
                                    ? 'border-[#10B981] bg-[#064E3B]/40 text-[#6EE7B7]'
                                    : 'border-[#1E3A5F] bg-[#0F1D3D] text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9]'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>

                        {/* Inline answer input + Resolve button */}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            onResolveQuestion(q.id, draft.trim());
                          }}
                          className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center"
                        >
                          <input
                            type="text"
                            value={draft}
                            onChange={(e) =>
                              setDraftInputs((prev) => ({
                                ...prev,
                                [q.id]: e.target.value,
                              }))
                            }
                            placeholder={`Type client confirmation for ${q.briefField}...`}
                            aria-label={`Answer for ${q.briefField}`}
                            className="min-w-0 flex-1 rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                          />
                          <button
                            type="submit"
                            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              isResolved
                                ? 'bg-[#047857] text-white hover:bg-[#065F46]'
                                : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                            }`}
                          >
                            {isResolved ? 'Update' : 'Resolve'}
                          </button>
                        </form>
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })
        )}
      </div>

      {/* Formatted Ready-to-Send Client Draft */}
      <div className="mt-5 border-t border-[#1E3A5F] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#CBD5E1]">
            {formatMode === 'email'
              ? 'Standard Email Draft'
              : 'WhatsApp-Ready Draft'}
          </p>
          <button
            type="button"
            onClick={handleCopyClick}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1E3A5F] bg-[#09142B] px-3 py-1 text-xs font-medium text-[#E2E8F0] hover:border-[#38BDF8] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
          >
            {copiedDraft ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy {formatMode === 'email' ? 'Email' : 'WhatsApp'}
              </>
            )}
          </button>
        </div>
        <pre className="mt-2 max-h-[220px] overflow-auto whitespace-pre-wrap rounded-lg border border-[#1E3A5F] bg-[#09142B] p-3.5 font-mono text-xs leading-relaxed text-[#CBD5E1]">
          {formattedMessage}
        </pre>
      </div>
    </section>
  );
}
