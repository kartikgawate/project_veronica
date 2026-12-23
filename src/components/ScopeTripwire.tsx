import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  Mail,
  MessageCircle,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import type { EditableBriefFields } from '../step3';
import {
  analyzeFollowUpMessage,
  TRIPWIRE_SAMPLES,
  type RiskLevel,
  type TripwireCategory,
  type TripwireMatch,
} from '../tripwire';

interface ScopeTripwireProps {
  hasAnalysis: boolean;
  briefFields: EditableBriefFields | null;
  originalAnalyzedText: string;
  followUpText: string;
  onFollowUpTextChange: (value: string) => void;
  loggedClauseKeys: string[];
  onLogAsAddOn: (match: TripwireMatch) => void;
  formatMode: 'email' | 'whatsapp';
  onFormatModeChange: (mode: 'email' | 'whatsapp') => void;
  onCopyReply: (text: string, modeLabel: string) => void;
  onGoToBriefAnalysis: () => void;
}

const CATEGORY_STYLE: Record<
  TripwireCategory,
  { badge: string; border: string; highlight: string }
> = {
  'New Scope': {
    badge: 'border-[#F43F5E]/45 bg-[#F43F5E]/15 text-[#FDA4AF]',
    border: 'border-[#F43F5E]/40',
    highlight: 'border-[#F43F5E]/60 bg-[#F43F5E]/20 text-[#FECDD3]',
  },
  Clarification: {
    badge: 'border-[#F59E0B]/45 bg-[#F59E0B]/15 text-[#FCD34D]',
    border: 'border-[#F59E0B]/40',
    highlight: 'border-[#F59E0B]/60 bg-[#F59E0B]/20 text-[#FDE68A]',
  },
  Contradiction: {
    badge: 'border-[#F97316]/50 bg-[#F97316]/15 text-[#FDBA74]',
    border: 'border-[#F97316]/45',
    highlight: 'border-[#F97316]/65 bg-[#F97316]/20 text-[#FED7AA]',
  },
};

const RISK_STYLE: Record<RiskLevel, string> = {
  Low: 'text-[#34D399] border-[#10B981]/35 bg-[#10B981]/10',
  Medium: 'text-[#FCD34D] border-[#F59E0B]/35 bg-[#F59E0B]/10',
  High: 'text-[#FDBA74] border-[#F97316]/40 bg-[#F97316]/10',
  Critical: 'text-[#FDA4AF] border-[#F43F5E]/45 bg-[#F43F5E]/15',
};

function buildHighlightedSegments(text: string, matches: TripwireMatch[]) {
  const segments: Array<{
    text: string;
    match?: TripwireMatch;
    key: string;
  }> = [];
  let cursor = 0;

  for (const m of matches) {
    if (m.char_start > cursor) {
      segments.push({
        text: text.slice(cursor, m.char_start),
        key: `plain-${cursor}-${m.char_start}`,
      });
    }
    segments.push({
      text: text.slice(m.char_start, m.char_end),
      match: m,
      key: m.id,
    });
    cursor = m.char_end;
  }

  if (cursor < text.length) {
    segments.push({
      text: text.slice(cursor),
      key: `plain-${cursor}-${text.length}`,
    });
  }

  return segments;
}

export function ScopeTripwire({
  hasAnalysis,
  briefFields,
  originalAnalyzedText,
  followUpText,
  onFollowUpTextChange,
  loggedClauseKeys,
  onLogAsAddOn,
  formatMode,
  onFormatModeChange,
  onCopyReply,
  onGoToBriefAnalysis,
}: ScopeTripwireProps) {
  const [copiedReply, setCopiedReply] = useState(false);

  const result = useMemo(() => {
    if (!briefFields || !followUpText.trim()) return null;
    return analyzeFollowUpMessage(followUpText, briefFields, originalAnalyzedText);
  }, [briefFields, followUpText, originalAnalyzedText]);

  const highlightedSegments = useMemo(() => {
    if (!result) return [];
    return buildHighlightedSegments(result.inputText, result.matches);
  }, [result]);

  if (!hasAnalysis || !briefFields) {
    return (
      <section className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-6 sm:p-8">
        <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#1E3A5F] bg-[#09142B]">
          <ShieldAlert className="h-5 w-5 text-[#F43F5E]" aria-hidden="true" />
        </div>
        <h3 className="mt-4 text-base font-semibold text-[#F1F5F9]">
          Analyze a brief first to arm Scope Tripwire
        </h3>
        <p className="mt-2 max-w-[58ch] text-xs leading-relaxed text-[#94A3B8]">
          Scope Tripwire compares follow-up client messages directly against your active Project Brief&apos;s Included Features, Timeline/Deadline, and Budget to catch scope creep and contradictions.
        </p>
        <button
          type="button"
          onClick={onGoToBriefAnalysis}
          className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Go to Brief Analysis
        </button>
      </section>
    );
  }

  const activeReply = result
    ? formatMode === 'email'
      ? result.emailReply
      : result.whatsappReply
    : '';

  const handleCopyClick = () => {
    if (!activeReply) return;
    onCopyReply(
      activeReply,
      formatMode === 'email' ? 'Standard Email' : 'WhatsApp-Ready'
    );
    setCopiedReply(true);
    window.setTimeout(() => setCopiedReply(false), 1800);
  };

  return (
    <section
      aria-label="Scope-Creep Tripwire"
      className="space-y-5 rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#F43F5E]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#F1F5F9]">
              Scope-Creep Tripwire
            </h3>
          </div>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Paste any follow-up client message to flag New Scope, Clarifications, and Contradictions against your active brief.
          </p>
        </div>
      </div>

      {/* Compact Read-Only Snapshot of Active Project Brief */}
      <div className="rounded-lg border border-[#1E3A5F] bg-[#09142B] p-3.5">
        <p className="mb-2 text-[11px] font-semibold text-[#94A3B8]">
          Active Scope Baseline (Read-Only)
        </p>
        <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-[11px] text-[#94A3B8]">Included Features</dt>
            <dd
              title={briefFields.includedFeatures}
              className={`mt-0.5 truncate font-medium ${
                briefFields.includedFeatures === 'To be confirmed'
                  ? 'font-mono text-[#FCD34D]'
                  : 'text-[#F1F5F9]'
              }`}
            >
              {briefFields.includedFeatures}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] text-[#94A3B8]">Timeline / Deadline</dt>
            <dd
              title={briefFields.timelineDeadline}
              className={`mt-0.5 truncate font-mono text-[11px] font-medium ${
                briefFields.timelineDeadline === 'To be confirmed'
                  ? 'text-[#FDA4AF]'
                  : 'text-[#34D399]'
              }`}
            >
              {briefFields.timelineDeadline}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] text-[#94A3B8]">Budget</dt>
            <dd
              title={briefFields.budget}
              className={`mt-0.5 truncate font-mono text-[11px] font-medium ${
                briefFields.budget === 'To be confirmed'
                  ? 'text-[#FDA4AF]'
                  : 'text-[#34D399]'
              }`}
            >
              {briefFields.budget}
            </dd>
          </div>
        </dl>
      </div>

      {/* Follow-Up Samples */}
      <div>
        <p className="mb-2 text-xs font-medium text-[#94A3B8]">
          Try Follow-Up Sample
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {TRIPWIRE_SAMPLES.map((sample) => {
            const isSelected = followUpText.trim() === sample.text.trim();
            return (
              <button
                key={sample.id}
                type="button"
                onClick={() => onFollowUpTextChange(sample.text)}
                className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? CATEGORY_STYLE[sample.categoryHint].border + ' bg-[#2563EB]/15 text-white'
                    : 'border-[#1E3A5F] bg-[#09142B] text-[#CBD5E1] hover:border-[#38BDF8]/60 hover:text-white'
                }`}
              >
                <span className="text-xs font-semibold">{sample.label}</span>
                <span className="mt-0.5 line-clamp-1 text-[11px] text-[#94A3B8]">
                  {sample.text}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Follow-Up Textarea */}
      <div>
        <textarea
          value={followUpText}
          onChange={(e) => onFollowUpTextChange(e.target.value)}
          rows={4}
          placeholder="Paste follow-up client message to check against active scope..."
          aria-label="Follow-up client message"
          className="w-full resize-y rounded-lg border border-[#1E3A5F] bg-[#09142B] p-3.5 text-sm leading-relaxed text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/30"
        />
      </div>

      {/* Live Classification Output */}
      {result && (
        <div className="space-y-4">
          {/* Impact Assessment Banner */}
          <div className="rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#F1F5F9]">
                Impact Assessment
              </p>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <span className={`rounded border px-2 py-0.5 ${RISK_STYLE[result.impact.schedule]}`}>
                  Schedule: {result.impact.schedule}
                </span>
                <span className={`rounded border px-2 py-0.5 ${RISK_STYLE[result.impact.cost]}`}>
                  Cost: {result.impact.cost}
                </span>
                <span className={`rounded border px-2 py-0.5 ${RISK_STYLE[result.impact.scope]}`}>
                  Scope: {result.impact.scope}
                </span>
              </div>
            </div>
            <p className="mt-2 text-xs text-[#CBD5E1]">{result.impact.headline}</p>
          </div>

          {/* Inline Highlighted Follow-Up Text */}
          {result.matches.length > 0 && (
            <div className="rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4 text-sm leading-relaxed text-[#E2E8F0]">
              {highlightedSegments.map((seg) =>
                seg.match ? (
                  <mark
                    key={seg.key}
                    title={`${seg.match.category} [${seg.match.char_start}:${seg.match.char_end}]`}
                    className={`mx-0.5 inline rounded border px-1 py-0.5 ${CATEGORY_STYLE[seg.match.category].highlight}`}
                  >
                    {seg.text}
                    <sup className="ml-1 font-mono text-[10px] opacity-85 tabular-nums">
                      [{seg.match.char_start}:{seg.match.char_end}]
                    </sup>
                  </mark>
                ) : (
                  <span key={seg.key}>{seg.text}</span>
                )
              )}
            </div>
          )}

          {/* Matched Clauses Cards */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#CBD5E1]">
                Classified Clauses
              </span>
              <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                {result.counts.newScope} New Scope · {result.counts.clarification} Clarification · {result.counts.contradiction} Contradiction
              </span>
            </div>

            {result.matches.length === 0 ? (
              <p className="rounded-lg bg-[#10B981]/10 px-3.5 py-2.5 text-xs text-[#34D399]">
                No unstated scope, contradictions, or clarifications matched in this follow-up note.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {result.matches.map((m) => {
                  const style = CATEGORY_STYLE[m.category];
                  const isLogged = loggedClauseKeys.includes(m.clauseKey);

                  return (
                    <li
                      key={m.id}
                      className={`rounded-lg border ${style.border} bg-[#09142B] p-3.5`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${style.badge}`}
                          >
                            {m.category === 'New Scope' ? (
                              <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                            ) : m.category === 'Clarification' ? (
                              <HelpCircle className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                            )}
                            {m.category}
                          </span>
                          <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                            [{m.char_start}:{m.char_end}]
                          </span>
                        </div>

                        {m.category === 'New Scope' && (
                          <button
                            type="button"
                            disabled={isLogged}
                            onClick={() => onLogAsAddOn(m)}
                            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                              isLogged
                                ? 'border border-[#10B981]/45 bg-[#10B981]/15 text-[#34D399] cursor-default'
                                : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8] cursor-pointer'
                            }`}
                          >
                            {isLogged ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Logged
                              </>
                            ) : (
                              <>
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                Log as Add-on Deliverable
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      <p className="mt-2 font-mono text-xs font-semibold text-white">
                        “{m.clause}”
                      </p>
                      <p className="mt-1 text-xs text-[#CBD5E1]">{m.reason}</p>
                      <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                        {m.impactNote}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Auto-Drafted Polite Client Reply */}
          <div className="border-t border-[#1E3A5F] pt-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-semibold text-[#F1F5F9]">
                Auto-Drafted Polite Client Reply
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-lg border border-[#1E3A5F] bg-[#09142B] p-0.5">
                  <button
                    type="button"
                    onClick={() => onFormatModeChange('email')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                    onClick={() => onFormatModeChange('whatsapp')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      formatMode === 'whatsapp'
                        ? 'bg-[#10B981] text-[#060D1F] font-semibold'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    WhatsApp-Ready
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyClick}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedReply ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#6EE7B7]" aria-hidden="true" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy Reply
                    </>
                  )}
                </button>
              </div>
            </div>

            <pre className="mt-2.5 max-h-[260px] overflow-auto whitespace-pre-wrap rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4 font-mono text-xs leading-relaxed text-[#CBD5E1]">
              {activeReply}
            </pre>
          </div>
        </div>
      )}
    </section>
  );
}
