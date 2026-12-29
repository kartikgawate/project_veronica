import { useMemo, useState } from 'react';
import { AlertOctagon, Quote } from 'lucide-react';
import type { AnalysisResult } from '../types';
import type { CriticalMissingElement } from '../triage';

interface EvidenceLockQuoteProps {
  analysis: AnalysisResult;
  activeMissingPills: CriticalMissingElement[];
  onJumpToQuestion: (questionId: string) => void;
  activeHighlightId: string | null;
  onSelectHighlight: (id: string) => void;
}

interface QuoteSpan {
  id: string;
  start: number;
  end: number;
  kind: 'confirmed' | 'unclear';
  reason: string;
  exactText: string;
}

interface QuoteSegment {
  text: string;
  start: number;
  end: number;
  span?: QuoteSpan;
}

function buildQuoteSegments(analysis: AnalysisResult): QuoteSegment[] {
  const text = analysis.analyzedText;
  const spans: QuoteSpan[] = [];

  // Amber: unclear / vague terms & deferred decisions (higher priority on overlap)
  for (const vt of analysis.stage4Clarification.vagueTerms) {
    spans.push({
      id: vt.id,
      start: vt.char_start,
      end: vt.char_end,
      kind: 'unclear',
      exactText: text.slice(vt.char_start, vt.char_end),
      reason: `Unclear wording (${vt.risk} risk): ${vt.impact}`,
    });
  }

  for (const df of analysis.stage4Clarification.deferredDecisions) {
    spans.push({
      id: df.id,
      start: df.char_start,
      end: df.char_end,
      kind: 'unclear',
      exactText: text.slice(df.char_start, df.char_end),
      reason: `Deferred ${df.category}: ${df.note}`,
    });
  }

  // Green: confirmed requirements & constraints
  for (const req of analysis.stage3Requirements.explicit) {
    spans.push({
      id: req.id,
      start: req.char_start,
      end: req.char_end,
      kind: 'confirmed',
      exactText: text.slice(req.char_start, req.char_end),
      reason: `Confirmed ${req.pattern} (${req.category}): ${req.statement}`,
    });
  }

  // Sort: earliest start first; unclear wins ties so risky qualifiers stay visible
  spans.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    if (a.kind === b.kind) return b.end - a.end;
    return a.kind === 'unclear' ? -1 : 1;
  });

  const nonOverlapping: QuoteSpan[] = [];
  for (const sp of spans) {
    const overlaps = nonOverlapping.some(
      (kept) => sp.start < kept.end && sp.end > kept.start
    );
    if (!overlaps) nonOverlapping.push(sp);
  }

  const segments: QuoteSegment[] = [];
  let cursor = 0;

  for (const sp of nonOverlapping) {
    if (sp.start > cursor) {
      segments.push({
        text: text.slice(cursor, sp.start),
        start: cursor,
        end: sp.start,
      });
    }
    segments.push({
      text: text.slice(sp.start, sp.end),
      start: sp.start,
      end: sp.end,
      span: sp,
    });
    cursor = sp.end;
  }

  if (cursor < text.length) {
    segments.push({
      text: text.slice(cursor),
      start: cursor,
      end: text.length,
    });
  }

  return segments;
}

export function EvidenceLockQuote({
  analysis,
  activeMissingPills,
  onJumpToQuestion,
  activeHighlightId,
  onSelectHighlight,
}: EvidenceLockQuoteProps) {
  const [hoveredSpan, setHoveredSpan] = useState<QuoteSpan | null>(null);
  const [pinnedSpan, setPinnedSpan] = useState<QuoteSpan | null>(null);

  const segments = useMemo(() => buildQuoteSegments(analysis), [analysis]);
  const activeTooltip = pinnedSpan ?? hoveredSpan;

  return (
    <section
      aria-label="Evidence Lock Original Request Quoted"
      className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Quote className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[#F1F5F9]">
            Evidence Lock (Original Request Quoted)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#94A3B8]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm border border-[#10B981] bg-[#064E3B]/60" />
            Confirmed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm border border-[#F59E0B] bg-[#78350F]/55" />
            Unclear / Vague
          </span>
        </div>
      </div>

      <p className="mt-1 text-xs text-[#94A3B8]">
        {analysis.piiApplied && analysis.piiSummary.totalMasked > 0
          ? `Showing redacted copy (${analysis.piiSummary.totalMasked} PII item${
              analysis.piiSummary.totalMasked > 1 ? 's' : ''
            } masked). Hover or click any highlight to inspect its exact offset.`
          : 'Exact text analyzed. Hover or click any highlight to inspect its exact offset.'}
      </p>

      {/* Quoted Request Box */}
      <div className="mt-3.5 rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4 text-[15px] leading-relaxed text-[#E2E8F0]">
        {segments.map((seg, i) => {
          if (!seg.span) {
            return <span key={`${seg.start}-${i}`}>{seg.text}</span>;
          }
          const sp = seg.span;
          const isPinnedOrActive =
            pinnedSpan?.id === sp.id || activeHighlightId === sp.id;
          const classes =
            sp.kind === 'confirmed'
              ? isPinnedOrActive
                ? 'border-[#10B981] bg-[#064E3B]/60 text-[#6EE7B7] ring-2 ring-[#10B981]/60'
                : 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399] hover:bg-[#064E3B]/60'
              : isPinnedOrActive
              ? 'border-[#F59E0B] bg-[#78350F]/55 text-[#FDE68A] ring-2 ring-[#F59E0B]/60'
              : 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D] hover:bg-[#78350F]/55';

          return (
            <button
              key={sp.id}
              type="button"
              onMouseEnter={() => setHoveredSpan(sp)}
              onMouseLeave={() => setHoveredSpan(null)}
              onFocus={() => setHoveredSpan(sp)}
              onBlur={() => setHoveredSpan(null)}
              onClick={() => {
                setPinnedSpan((prev) => (prev?.id === sp.id ? null : sp));
                onSelectHighlight(sp.id);
              }}
              title={`offset [${sp.start}:${sp.end}] → "${sp.exactText}" • ${sp.reason}`}
              className={`mx-0.5 inline rounded border px-1 py-0.5 text-left transition-colors cursor-pointer ${classes}`}
            >
              {seg.text}
            </button>
          );
        })}
      </div>

      {/* Live Hover / Click Offset Tooltip Bar */}
      <div
        aria-live="polite"
        className="mt-2.5 min-h-[38px] rounded-lg bg-[#09142B] px-3 py-2 font-mono text-xs text-[#CBD5E1]"
      >
        {activeTooltip ? (
          <p className="break-words">
            <span
              className={
                activeTooltip.kind === 'confirmed'
                  ? 'font-semibold text-[#34D399]'
                  : 'font-semibold text-[#FCD34D]'
              }
            >
              offset [{activeTooltip.start}:{activeTooltip.end}]
            </span>
            <span className="mx-1.5 text-[#94A3B8]">→</span>
            <span className="text-[#F1F5F9]">“{activeTooltip.exactText}”</span>
            <span className="mx-1.5 text-[#94A3B8]">•</span>
            <span className="font-sans text-[#CBD5E1]">
              {activeTooltip.reason}
            </span>
          </p>
        ) : (
          <p className="font-sans text-xs text-[#94A3B8]">
            Hover or click any highlighted phrase above to view{' '}
            <span className="font-mono text-[#94A3B8]">
              offset [start:end] → &quot;exact text&quot; • reason
            </span>
            .
          </p>
        )}
      </div>

      {/* Missing Critical Decision Pills */}
      <div className="mt-4 border-t border-[#1E3A5F] pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#CBD5E1]">
            <AlertOctagon className="h-3.5 w-3.5 text-[#FDA4AF]" aria-hidden="true" />
            Missing Critical Elements
          </span>
          <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
            {activeMissingPills.length} absent
          </span>
        </div>

        {activeMissingPills.length === 0 ? (
          <p className="mt-2 rounded-lg bg-[#064E3B]/40 px-3 py-2 text-xs text-[#34D399]">
            All 6 critical elements (Pages/Screens, Budget, Deadline, Content Owner, Target Users, Definition of Done) are confirmed.
          </p>
        ) : (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {activeMissingPills.map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => onJumpToQuestion(pill.linkedQuestionId)}
                title={`${pill.reason} Click to answer.`}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#F43F5E]/40 bg-[#881337]/35 px-3 py-1 text-xs font-medium text-[#FDA4AF] transition-colors hover:border-[#F43F5E] hover:bg-[#881337]/55 hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#F43F5E]" aria-hidden="true" />
                {pill.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
