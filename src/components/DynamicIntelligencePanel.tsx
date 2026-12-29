import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Edit3,
  Globe,
  HelpCircle,
  Plus,
  RefreshCw,
  SkipForward,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  DynamicClarificationQuestion,
  DynamicQuestionPriority,
  DynamicRequirement,
  DynamicRequirementPriority,
  DynamicRequirementStatus,
  HealthStatus,
  ProjectIntelligenceResult,
} from '../projectIntelligence';

interface DynamicIntelligencePanelProps {
  intelligence: ProjectIntelligenceResult;
  health?: HealthStatus;
  isReanalyzing: boolean;
  onOverrideProjectMeta: (patch: { projectType?: string; projectDomain?: string }) => void;
  onUpdateRequirement: (
    id: string,
    patch: Partial<
      Pick<
        DynamicRequirement,
        'name' | 'description' | 'priority' | 'status' | 'approval_status'
      >
    >
  ) => void;
  onAddCustomRequirement: () => void;
  onAnswerQuestion: (questionId: string, answer: string) => void;
  onSkipQuestion: (questionId: string) => void;
  onMarkQuestionUndecided: (questionId: string) => void;
  onReanalyzeAnswers: () => void;
  onRetryAi?: () => void;
  onSelectOffsetSpan: (spanId: string, quote?: string | null) => void;
}

const PRIORITY_LABEL: Record<DynamicRequirementPriority, string> = {
  foundational: 'Foundational',
  flexible: 'Flexible / Add-on',
  optional: 'Optional',
};

const PRIORITY_BADGE: Record<DynamicRequirementPriority, string> = {
  foundational: 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]',
  flexible: 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]',
  optional: 'border-[#38BDF8]/40 bg-[#1E3A5F]/55 text-[#38BDF8]',
};

const STATUS_STYLE: Record<DynamicRequirementStatus, string> = {
  confirmed: 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]',
  unclear: 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]',
  missing: 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]',
};

const Q_PRIORITY_RANK: Record<DynamicQuestionPriority, number> = {
  critical_blocker: 1,
  addon_enhancement: 2,
  optional: 3,
};

const Q_PRIORITY_LABEL: Record<DynamicQuestionPriority, string> = {
  critical_blocker: 'Foundational Blocker',
  addon_enhancement: 'Flexible / Add-on',
  optional: 'Optional',
};

export function DynamicIntelligencePanel({
  intelligence,
  health,
  isReanalyzing,
  onOverrideProjectMeta,
  onUpdateRequirement,
  onAddCustomRequirement,
  onAnswerQuestion,
  onSkipQuestion,
  onMarkQuestionUndecided,
  onReanalyzeAnswers,
  onRetryAi,
  onSelectOffsetSpan,
}: DynamicIntelligencePanelProps) {
  const [showAllQuestions, setShowAllQuestions] = useState(false);
  const [showRequirements, setShowRequirements] = useState(true);
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editingReqId, setEditingReqId] = useState<string | null>(null);

  const sortedQuestions = useMemo(() => {
    return [...intelligence.questions].sort((a, b) => {
      // Unresolved first, then priority
      const aDone = a.answer_status === 'answered' ? 1 : 0;
      const bDone = b.answer_status === 'answered' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return Q_PRIORITY_RANK[a.priority] - Q_PRIORITY_RANK[b.priority];
    });
  }, [intelligence.questions]);

  const DEFAULT_BATCH = 3;
  const visibleQuestions = showAllQuestions
    ? sortedQuestions
    : sortedQuestions.slice(0, DEFAULT_BATCH);
  const remainingCount = Math.max(0, sortedQuestions.length - DEFAULT_BATCH);

  const activeRequirements = intelligence.requirements.filter(
    (r) => r.approval_status !== 'rejected'
  );
  const dismissedCount = intelligence.requirements.length - activeRequirements.length;
  const answeredCount = intelligence.questions.filter(
    (q) => q.answer_status === 'answered'
  ).length;
  const unresolvedFoundational = activeRequirements.filter(
    (r) =>
      r.priority === 'foundational' &&
      r.is_domain_relevant &&
      (r.status !== 'confirmed' || r.approval_status === 'undecided')
  );

  const isAiActive = intelligence.engineMode === 'ai';

  const handleSaveQuestion = (q: DynamicClarificationQuestion) => {
    const val = (draftAnswers[q.id] ?? q.user_answer ?? '').trim();
    if (!val) return;
    onAnswerQuestion(q.id, val);
    setEditingQuestionId(null);
  };

  return (
    <section
      aria-label="Dynamic Requirements Analyst"
      className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6 space-y-5"
    >
      {/* Top Status & Language Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {isAiActive ? (
              <Sparkles className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
            ) : (
              <Cpu className="h-4 w-4 text-[#FCD34D]" aria-hidden="true" />
            )}
            <h3 className="text-sm font-semibold text-[#F1F5F9]">
              Project Intelligence & Smart Pacing
            </h3>
            <span className="group relative inline-flex">
              <span
                tabIndex={0}
                title={
                  health
                    ? `ok: ${Boolean(health.ok)} · model: ${health.model} · hasGeminiKey: ${Boolean(health.hasGeminiKey)} · hasResendKey: ${Boolean(health.hasResendKey)} · hasSmtp: ${Boolean(health.hasSmtp)} · hasFirebaseConfig: ${Boolean(health.hasFirebaseConfig)}`
                    : `model: ${intelligence.modelUsed ?? 'local-fallback'}`
                }
                className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                  isAiActive
                    ? 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]'
                    : 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]'
                }`}
              >
                {isAiActive ? 'AI Engine Active' : 'Rule-Based Fallback'}
              </span>
              {health && (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute left-0 top-full z-30 mt-1.5 hidden w-56 rounded-lg border border-[#1E3A5F] bg-[#060D1F] p-2.5 font-mono text-[10px] leading-relaxed text-[#CBD5E1] shadow-xl group-hover:block group-focus-within:block"
                >
                  <div className="mb-1 text-[#38BDF8] font-semibold">Health Flags</div>
                  <div className="flex justify-between"><span>ok</span><span className={health.ok ? 'text-[#34D399]' : 'text-[#FDA4AF]'}>{String(Boolean(health.ok))}</span></div>
                  <div className="flex justify-between gap-2"><span>model</span><span className="truncate text-[#E2E8F0]">{health.model}</span></div>
                  <div className="flex justify-between"><span>hasGeminiKey</span><span className={health.hasGeminiKey ? 'text-[#34D399]' : 'text-[#FCD34D]'}>{String(Boolean(health.hasGeminiKey))}</span></div>
                  <div className="flex justify-between"><span>hasResendKey</span><span className={health.hasResendKey ? 'text-[#34D399]' : 'text-[#94A3B8]'}>{String(Boolean(health.hasResendKey))}</span></div>
                  <div className="flex justify-between"><span>hasSmtp</span><span className={health.hasSmtp ? 'text-[#34D399]' : 'text-[#94A3B8]'}>{String(Boolean(health.hasSmtp))}</span></div>
                  <div className="flex justify-between"><span>hasFirebaseConfig</span><span className={health.hasFirebaseConfig ? 'text-[#34D399]' : 'text-[#94A3B8]'}>{String(Boolean(health.hasFirebaseConfig))}</span></div>
                </div>
              )}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#94A3B8] break-words">
            AI recommends, you decide. Adjust detected domain, confirm or edit requirements, or skip unclear questions without falsely marking them confirmed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#1E3A5F] bg-[#09142B] px-2.5 py-1 text-[#38BDF8]">
            <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {intelligence.detectedLanguage} · {intelligence.detectedScript}
          </span>
        </div>
      </div>

      {intelligence.engineNotice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#78350F]/35 px-3 py-2 text-xs text-[#FCD34D]">
          <div className="flex min-w-0 items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">
              {intelligence.engineNotice}
              {!isAiActive && ' All your saved answers are kept.'}
            </span>
          </div>
          {!isAiActive && (
            <button
              type="button"
              disabled={isReanalyzing}
              onClick={() => (onRetryAi ? onRetryAi() : onReanalyzeAnswers())}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#F59E0B] bg-[#0F1D3D] px-2.5 py-1 text-[11px] font-semibold text-[#FCD34D] hover:bg-[#78350F]/55 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3 w-3 ${isReanalyzing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Retry
            </button>
          )}
        </div>
      )}

      {/* Override Detected Project Type & Domain */}
      <div className="grid grid-cols-1 gap-3 rounded-lg bg-[#09142B] p-3.5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="override-project-type"
            className="text-[11px] font-medium text-[#94A3B8]"
          >
            Detected Project Type (editable override)
          </label>
          <input
            id="override-project-type"
            type="text"
            value={intelligence.projectType}
            onChange={(e) => onOverrideProjectMeta({ projectType: e.target.value })}
            className="mt-1 w-full rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-2.5 py-1.5 text-xs font-medium text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
          />
        </div>
        <div>
          <label
            htmlFor="override-project-domain"
            className="text-[11px] font-medium text-[#94A3B8]"
          >
            Detected Domain {intelligence.isNonSoftwareProject ? '· Physical / Non-Software' : '· Digital / Service'}
          </label>
          <input
            id="override-project-domain"
            type="text"
            value={intelligence.projectDomain}
            onChange={(e) => onOverrideProjectMeta({ projectDomain: e.target.value })}
            className="mt-1 w-full rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-2.5 py-1.5 text-xs font-medium text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
          />
        </div>
      </div>

      {/* Optional English Translation Summary for Non-English Briefs */}
      {intelligence.englishTranslationSummary && (
        <div className="rounded-lg border-l-2 border-[#38BDF8] bg-[#09142B] px-3.5 py-2.5">
          <p className="text-[11px] font-semibold text-[#38BDF8]">
            Optional English Translation Summary (for Builder)
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#E2E8F0]">
            {intelligence.englishTranslationSummary}
          </p>
        </div>
      )}

      {/* Purpose Discovery Alert */}
      {!intelligence.purposeIsClear && (
        <div className="rounded-lg border border-[#F59E0B]/40 bg-[#78350F]/35 px-3.5 py-2.5 text-xs text-[#FCD34D]">
          <strong className="font-semibold">Purpose discovery needed:</strong> The brief is too short to lock technical scope. Answer the discovery questions below first.
        </div>
      )}

      {/* Adaptive Contextual Completeness Hints */}
      {intelligence.contextualCompletenessHints.length > 0 && (
        <div>
          <p className="mb-2 text-[11px] font-semibold text-[#94A3B8]">
            Contextual Completeness Hints (adapted to {intelligence.projectDomain})
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {intelligence.contextualCompletenessHints.map((hint) => (
              <div
                key={hint.id}
                title={hint.reason}
                className="flex items-start justify-between gap-2 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-[#E2E8F0]">{hint.label}</p>
                  {hint.adaptedFrom !== hint.label && (
                    <p className="text-[10px] text-[#94A3B8]">
                      Adapted from {hint.adaptedFrom}
                    </p>
                  )}
                </div>
                <span
                  className={`shrink-0 font-mono text-[10px] font-semibold ${
                    hint.status === 'present'
                      ? 'text-[#34D399]'
                      : hint.status === 'not_applicable'
                      ? 'text-[#94A3B8]'
                      : 'text-[#FDA4AF]'
                  }`}
                >
                  {hint.status === 'present'
                    ? 'Present'
                    : hint.status === 'not_applicable'
                    ? 'N/A'
                    : 'Missing'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dynamic Smart Pacing Clarification Questions */}
      <div className="border-t border-[#1E3A5F] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
              <h4 className="text-xs font-semibold text-[#F1F5F9]">
                Smart Pacing Clarification Questions
              </h4>
              <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                ({sortedQuestions.length} total · {answeredCount} answered)
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-[#94A3B8]">
              Questions in <strong className="text-[#CBD5E1]">{intelligence.questionLanguage}</strong> · Unresolved Foundational blockers come first.
            </p>
          </div>

          <button
            type="button"
            onClick={onReanalyzeAnswers}
            disabled={isReanalyzing || (isAiActive && answeredCount === 0)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isReanalyzing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {isReanalyzing
              ? 'Re-analyzing...'
              : !isAiActive && answeredCount === 0
              ? 'Retry AI'
              : 'Re-analyze Answers'}
          </button>
        </div>

        <ol className="mt-3 space-y-2.5">
          {visibleQuestions.length === 0 ? (
            <li className="rounded-lg bg-[#09142B] p-3.5 text-xs text-[#34D399]">
              No open clarification questions remain. Review requirements below before sending to the builder.
            </li>
          ) : (
            visibleQuestions.map((q) => {
              const isAnswered = q.answer_status === 'answered' && Boolean(q.user_answer);
              const isSkipped = q.answer_status === 'skipped';
              const isUndecided = q.answer_status === 'undecided';
              const isEditing = editingQuestionId === q.id || !isAnswered;
              const draft = draftAnswers[q.id] ?? q.user_answer ?? '';

              return (
                <li
                  key={q.id}
                  className={`rounded-lg border p-3.5 transition-colors ${
                    isAnswered
                      ? 'border-[#10B981]/35 bg-[#064E3B]/40'
                      : isUndecided
                      ? 'border-[#F59E0B]/40 bg-[#78350F]/35'
                      : isSkipped
                      ? 'border-[#334155] bg-[#09142B]/70'
                      : q.priority === 'critical_blocker'
                      ? 'border-[#F43F5E]/40 bg-[#09142B]'
                      : 'border-[#1E3A5F] bg-[#09142B]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-mono text-[10px] font-semibold ${
                          q.priority === 'critical_blocker'
                            ? 'text-[#FDA4AF]'
                            : q.priority === 'addon_enhancement'
                            ? 'text-[#FCD34D]'
                            : 'text-[#38BDF8]'
                        }`}
                      >
                        {Q_PRIORITY_LABEL[q.priority]}
                      </span>
                      <span className="font-mono text-[10px] text-[#94A3B8]">
                        {q.question_language}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-medium">
                      {isAnswered && (
                        <span className="inline-flex items-center gap-1 text-[#34D399]">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Answered
                        </span>
                      )}
                      {isSkipped && (
                        <span className="text-[#94A3B8]">Skipped (Unresolved)</span>
                      )}
                      {isUndecided && (
                        <span className="text-[#FCD34D]">Undecided (Unresolved)</span>
                      )}
                    </div>
                  </div>

                  <p className="mt-1.5 text-sm font-medium text-[#F1F5F9]">
                    {q.question_text}
                  </p>
                  <p className="mt-0.5 text-xs text-[#94A3B8]">{q.reason}</p>

                  {isAnswered && !isEditing ? (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#09142B] px-3 py-2 text-xs">
                      <span className="text-[#6EE7B7]">{q.user_answer}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftAnswers((prev) => ({
                            ...prev,
                            [q.id]: q.user_answer ?? '',
                          }));
                          setEditingQuestionId(q.id);
                        }}
                        className="inline-flex items-center gap-1 text-[#38BDF8] hover:text-[#F1F5F9] cursor-pointer"
                      >
                        <Edit3 className="h-3 w-3" aria-hidden="true" />
                        Edit
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {(Array.isArray(q.options) ? q.options : []).map((opt, optIdx) => {
                          const selected = q.user_answer === opt && isAnswered;
                          return (
                            <button
                              key={`${q.id}-opt-${optIdx}`}
                              type="button"
                              onClick={() => {
                                setDraftAnswers((prev) => ({ ...prev, [q.id]: opt }));
                                onAnswerQuestion(q.id, opt);
                                setEditingQuestionId(null);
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

                      <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          value={draft}
                          onChange={(e) =>
                            setDraftAnswers((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
                            }))
                          }
                          placeholder="Type custom client answer..."
                          aria-label={`Answer for ${q.question_text}`}
                          className="min-w-0 flex-1 rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSaveQuestion(q)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => onSkipQuestion(q.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
                          >
                            <SkipForward className="h-3 w-3" aria-hidden="true" />
                            Skip
                          </button>
                          <button
                            type="button"
                            onClick={() => onMarkQuestionUndecided(q.id)}
                            className="rounded-md border border-[#F59E0B]/40 bg-[#78350F]/35 px-2.5 py-1.5 text-xs font-medium text-[#FCD34D] hover:bg-[#78350F]/35 cursor-pointer whitespace-nowrap"
                          >
                            Undecided
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </li>
              );
            })
          )}
        </ol>

        {remainingCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAllQuestions((prev) => !prev)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3 py-1.5 text-xs font-medium text-[#38BDF8] hover:border-[#38BDF8] hover:text-[#F1F5F9] cursor-pointer"
          >
            {showAllQuestions ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                Show Top 3 Only
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                Show Remaining ({remainingCount})
              </>
            )}
          </button>
        )}
      </div>

      {/* Dynamic Requirements Explorer */}
      <div className="border-t border-[#1E3A5F] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowRequirements((prev) => !prev)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#F1F5F9] cursor-pointer"
          >
            {showRequirements ? (
              <ChevronUp className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
            )}
            <span>
              Dynamic Requirements ({activeRequirements.length} active ·{' '}
              {unresolvedFoundational.length} foundational open
              {dismissedCount > 0 ? ` · ${dismissedCount} dismissed` : ''})
            </span>
          </button>

          <button
            type="button"
            onClick={onAddCustomRequirement}
            className="inline-flex items-center gap-1 rounded-md border border-[#38BDF8]/40 bg-[#1E3A5F]/55 px-2.5 py-1 text-xs font-semibold text-[#38BDF8] hover:bg-[#1E3A5F]/55 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Custom Requirement
          </button>
        </div>

        {showRequirements && (
          <ul className="mt-3 space-y-2.5">
            {activeRequirements.map((req) => {
              const isEditingDesc = editingReqId === req.id;
              return (
                <li
                  key={req.id}
                  className="rounded-lg border border-[#1E3A5F] bg-[#09142B] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${PRIORITY_BADGE[req.priority]}`}
                      >
                        {PRIORITY_LABEL[req.priority]}
                      </span>
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${STATUS_STYLE[req.status]}`}
                      >
                        {req.status}
                      </span>
                      <span className="font-mono text-[10px] text-[#94A3B8]">
                        {req.origin}
                        {req.approval_status === 'undecided' ? ' · undecided' : ''}
                      </span>
                    </div>

                    {req.evidence_quote &&
                      req.char_start !== null &&
                      req.char_end !== null && (
                        <button
                          type="button"
                          onClick={() => onSelectOffsetSpan(req.id, req.evidence_quote)}
                          className="font-mono text-[11px] text-[#38BDF8] underline decoration-[#38BDF8]/40 underline-offset-2 hover:text-[#F1F5F9] cursor-pointer tabular-nums"
                        >
                          [{req.char_start}:{req.char_end}] “{req.evidence_quote}”
                        </button>
                      )}
                  </div>

                  {isEditingDesc ? (
                    <div className="mt-2 space-y-2">
                      <input
                        type="text"
                        value={req.name}
                        onChange={(e) =>
                          onUpdateRequirement(req.id, { name: e.target.value })
                        }
                        aria-label="Requirement name"
                        className="w-full rounded border border-[#1E3A5F] bg-[#0F1D3D] px-2.5 py-1 text-xs font-semibold text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
                      />
                      <textarea
                        rows={2}
                        value={req.description}
                        onChange={(e) =>
                          onUpdateRequirement(req.id, { description: e.target.value })
                        }
                        aria-label="Requirement description"
                        className="w-full rounded border border-[#1E3A5F] bg-[#0F1D3D] px-2.5 py-1 text-xs text-[#CBD5E1] focus:border-[#38BDF8] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setEditingReqId(null)}
                        className="rounded bg-[#2563EB] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Done Editing
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="mt-2 text-sm font-semibold text-[#F1F5F9]">
                        {req.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#CBD5E1]">
                        {req.description}
                      </p>
                    </>
                  )}

                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    Why classified: {req.classification_reason}
                  </p>

                  {/* User Control Actions */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[#1E3A5F]/60 pt-2.5">
                    <select
                      aria-label={`Priority for ${req.name}`}
                      value={req.priority}
                      onChange={(e) =>
                        onUpdateRequirement(req.id, {
                          priority: e.target.value as DynamicRequirementPriority,
                        })
                      }
                      className="rounded border border-[#1E3A5F] bg-[#0F1D3D] px-2 py-1 text-[11px] text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none"
                    >
                      <option value="foundational">Foundational</option>
                      <option value="flexible">Flexible / Add-on</option>
                      <option value="optional">Optional</option>
                    </select>

                    <select
                      aria-label={`Status for ${req.name}`}
                      value={req.status}
                      onChange={(e) =>
                        onUpdateRequirement(req.id, {
                          status: e.target.value as DynamicRequirementStatus,
                          approval_status:
                            e.target.value === 'confirmed' ? 'approved' : req.approval_status,
                        })
                      }
                      className="rounded border border-[#1E3A5F] bg-[#0F1D3D] px-2 py-1 text-[11px] text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none"
                    >
                      <option value="confirmed">Confirmed</option>
                      <option value="unclear">Unclear</option>
                      <option value="missing">Missing</option>
                    </select>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateRequirement(req.id, {
                          status: 'confirmed',
                          approval_status: 'approved',
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border border-[#10B981]/35 bg-[#064E3B]/40 px-2 py-1 text-[11px] font-medium text-[#34D399] hover:bg-[#064E3B]/60 cursor-pointer"
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Confirm
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setEditingReqId(isEditingDesc ? null : req.id)
                      }
                      className="inline-flex items-center gap-1 rounded border border-[#1E3A5F] bg-[#0F1D3D] px-2 py-1 text-[11px] text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9] cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" aria-hidden="true" />
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateRequirement(req.id, {
                          approval_status: 'rejected',
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border border-[#1E3A5F] bg-[#0F1D3D] px-2 py-1 text-[11px] text-[#94A3B8] hover:border-[#F43F5E]/40 hover:text-[#FDA4AF] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Dismiss
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
