import {
  AlertTriangle,
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Scale,
} from 'lucide-react';
import {
  detectUrgencyPhrases,
  evaluateFeaturesForTimeline,
  extractClientBriefFeatures,
  MANUAL_URGENCY_OPTIONS,
  TIMELINE_ORDER,
  TIMELINE_REALITIES,
  type SimulatorTimelineKey,
} from '../gapSimulator';
import type { AnalysisResult } from '../types';

interface GapSimulatorProps {
  analysis: AnalysisResult | null;
  includedFeaturesField?: string;
  selectedTimeline: SimulatorTimelineKey;
  onSelectTimeline: (timeline: SimulatorTimelineKey) => void;
  manualUrgency: string;
  onManualUrgencyChange: (phrase: string) => void;
  lastInsertedTimeline: SimulatorTimelineKey | null;
  onInsertTimelineIntoBrief: (timeline: SimulatorTimelineKey) => void;
  onGoToBriefAnalysis: () => void;
}

export function GapSimulator({
  analysis,
  includedFeaturesField,
  selectedTimeline,
  onSelectTimeline,
  manualUrgency,
  onManualUrgencyChange,
  lastInsertedTimeline,
  onInsertTimelineIntoBrief,
  onGoToBriefAnalysis,
}: GapSimulatorProps) {
  if (!analysis) {
    return (
      <section className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-6 sm:p-8">
        <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#1E3A5F] bg-[#09142B]">
          <Scale className="h-5 w-5 text-[#38BDF8]" aria-hidden="true" />
        </div>
        <h3 className="mt-4 text-base font-semibold text-[#F1F5F9]">
          Analyze a brief first to simulate expectation gaps
        </h3>
        <p className="mt-2 max-w-[58ch] text-xs leading-relaxed text-[#94A3B8]">
          The Expectation Gap Simulator pulls urgency wording and requested features directly from your analyzed client brief to compare implied expectations against realistic delivery timelines.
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

  const detectedUrgency = detectUrgencyPhrases(analysis.analyzedText);
  const activeUrgencyPhrase =
    detectedUrgency.length > 0 ? detectedUrgency[0] : manualUrgency || 'ASAP';
  const reality = TIMELINE_REALITIES[selectedTimeline];
  const domain = analysis.stage2Intent.domain;
  const briefFeatures = extractClientBriefFeatures(analysis, includedFeaturesField);
  const featureEvaluations = evaluateFeaturesForTimeline(briefFeatures, selectedTimeline);
  const includedCount = featureEvaluations.filter((f) => f.included).length;
  const alignmentClause = reality.getAlignmentClause(
    domain,
    activeUrgencyPhrase,
    featureEvaluations.filter((f) => f.included).map((f) => f.feature)
  );
  const alreadyInsertedCurrent = lastInsertedTimeline === selectedTimeline;

  return (
    <section
      aria-label="Expectation Gap Simulator"
      className="space-y-5 rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
    >
      {/* Header & Detected Urgency Context */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 shrink-0 text-[#38BDF8]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#F1F5F9]">
              Expectation Gap Simulator
            </h3>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
            Compare client speed expectations against realistic delivery windows using only the features requested in your{' '}
            <strong className="font-semibold text-[#F1F5F9]">{domain}</strong> brief.
          </p>
        </div>

        <span className="inline-flex items-center self-start rounded-md border border-[#38BDF8]/40 bg-[#09142B] px-2.5 py-1 font-mono text-[11px] font-medium text-[#38BDF8] whitespace-nowrap shrink-0">
          {domain}
        </span>
      </div>

      {/* Urgency Phrase Source */}
      <div className="rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4">
        {detectedUrgency.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-[#CBD5E1]">
                Urgency wording detected in brief:
              </span>
              {detectedUrgency.map((term) => (
                <span
                  key={term}
                  className="inline-flex items-center rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#FCD34D]"
                >
                  “{term}”
                </span>
              ))}
            </div>
            <span className="font-mono text-[11px] text-[#34D399]">
              Auto-pulled from brief
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#CBD5E1]">
              No vague urgency phrase was detected in this brief. Pick one to simulate a rushed request:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {MANUAL_URGENCY_OPTIONS.map((phrase) => {
                const isSelected = activeUrgencyPhrase.toLowerCase() === phrase.toLowerCase();
                return (
                  <button
                    key={phrase}
                    type="button"
                    onClick={() => onManualUrgencyChange(phrase)}
                    className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#FCD34D]'
                        : 'border-[#1E3A5F] bg-[#0F1D3D] text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {phrase}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3 Concrete Delivery Timeline Toggle */}
      <div>
        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#CBD5E1]">
          <Clock className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
          Choose Realistic Delivery Timeline
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {TIMELINE_ORDER.map((key) => {
            const option = TIMELINE_REALITIES[key];
            const isActive = selectedTimeline === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectTimeline(key)}
                className={`flex flex-col items-start rounded-lg border p-3.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                  isActive
                    ? 'border-[#38BDF8] bg-[#2563EB]/20 text-[#F1F5F9] ring-1 ring-[#38BDF8]'
                    : 'border-[#1E3A5F] bg-[#09142B] text-[#CBD5E1] hover:border-[#38BDF8]/70'
                }`}
              >
                <span className="font-mono text-sm font-bold text-[#F1F5F9]">
                  {option.label}
                </span>
                <span className="mt-1 text-[11px] leading-snug text-[#94A3B8]">
                  {option.subtitle}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Brief Feature Inclusion Matrix */}
      <div className="rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#F1F5F9]">
            Requested Brief Features for {reality.label}
          </p>
          <span className="font-mono text-[11px] text-[#38BDF8] tabular-nums">
            {includedCount}/{featureEvaluations.length} included
          </span>
        </div>

        {featureEvaluations.length === 0 ? (
          <p className="mt-2 text-xs text-[#94A3B8]">
            No specific features were detected in the brief yet. Add them in Included Features to see timeline fit.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {featureEvaluations.map((item) => (
              <li
                key={item.feature}
                className="flex flex-col gap-1 rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#F1F5F9]">{item.feature}</p>
                  <p className="text-[11px] text-[#94A3B8]">{item.note}</p>
                </div>
                <span
                  className={`inline-flex self-start items-center rounded border px-2 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap shrink-0 sm:self-center ${
                    item.included
                      ? 'border-[#34D399]/40 bg-[#34D399]/10 text-[#34D399]'
                      : 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#FCD34D]'
                  }`}
                >
                  {item.included ? 'Included' : 'Later Phase'}
                </span>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-3 rounded border border-[#1E3A5F] bg-[#0F1D3D]/60 px-3 py-2 text-[11px] text-[#94A3B8]">
          <strong className="font-semibold text-[#CBD5E1]">Optional:</strong>{' '}
          {reality.optionalExtrasNote.replace(/^Optional\s*\([^)]*\):\s*/i, '')} (only if you ask for them later).
        </p>
      </div>

      {/* Side-by-Side Comparison: Path A vs Path B */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Path A — Client Expectation */}
        <article className="flex flex-col rounded-xl border border-[#F59E0B]/40 bg-[#09142B] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A5F] pb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#FCD34D]" aria-hidden="true" />
              <h4 className="text-xs font-semibold text-[#FCD34D]">
                Path A — Client Expectation ({reality.label})
              </h4>
            </div>
            <span className="font-mono text-[10px] text-[#FDA4AF]">
              “{activeUrgencyPhrase}”
            </span>
          </div>

          <dl className="mt-3.5 space-y-3 text-xs">
            <div>
              <dt className="font-medium text-[#94A3B8]">Deliverable Scope</dt>
              <dd className="mt-0.5 leading-relaxed text-[#CBD5E1]">
                {reality.clientExpectation.deliverableScope}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-[#94A3B8]">Effort Multiplier</dt>
              <dd className="mt-0.5 font-mono text-[#FDA4AF] tabular-nums">
                {reality.clientExpectation.effortMultiplier}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-[#94A3B8]">Hidden Risks</dt>
              <dd className="mt-0.5 leading-relaxed text-[#CBD5E1]">
                {reality.clientExpectation.hiddenRisks}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-[#94A3B8]">Revision Allowance</dt>
              <dd className="mt-0.5 text-[#F1F5F9]">
                {reality.clientExpectation.revisionAllowance}
              </dd>
            </div>
            <div className="border-t border-[#1E3A5F] pt-3">
              <dt className="font-medium text-[#FCD34D]">Risk Exposure Note</dt>
              <dd className="mt-0.5 leading-relaxed text-[#CBD5E1]">
                {reality.clientExpectation.alignmentNote}
              </dd>
            </div>
          </dl>
        </article>

        {/* Path B — Realistic Delivery Scope */}
        <article className="flex flex-col rounded-xl border border-[#34D399]/40 bg-[#09142B] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A5F] pb-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
              <h4 className="text-xs font-semibold text-[#34D399]">
                Path B — Realistic Delivery Scope
              </h4>
            </div>
            <span className="font-mono text-[10px] text-[#34D399]">
              {reality.label}
            </span>
          </div>

          <dl className="mt-3.5 space-y-3 text-xs">
            <div>
              <dt className="font-medium text-[#94A3B8]">Deliverable Scope</dt>
              <dd className="mt-0.5 leading-relaxed text-[#F1F5F9]">
                {reality.deliverableScope}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-[#94A3B8]">Effort Multiplier</dt>
              <dd className="mt-0.5 font-mono text-[#34D399] tabular-nums">
                {reality.effortMultiplier}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-[#94A3B8]">Hidden Risks</dt>
              <dd className="mt-0.5 leading-relaxed text-[#CBD5E1]">
                {reality.hiddenRisks}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-[#94A3B8]">Revision Allowance</dt>
              <dd className="mt-0.5 text-[#F1F5F9]">
                {reality.revisionAllowance}
              </dd>
            </div>
            <div className="border-t border-[#1E3A5F] pt-3">
              <dt className="font-medium text-[#38BDF8]">
                Recommended Alignment Clause
              </dt>
              <dd className="mt-1 rounded-md border border-[#38BDF8]/30 bg-[#0F1D3D] p-2.5 leading-relaxed text-[#F1F5F9]">
                {alignmentClause}
              </dd>
            </div>
          </dl>
        </article>
      </div>

      {/* Insert Action Bar */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 text-xs text-[#CBD5E1]">
          <p className="font-medium text-[#F1F5F9]">
            Lock <span className="font-mono text-[#38BDF8]">{reality.label}</span> into Editable Project Brief
          </p>
          <p className="mt-0.5 text-[11px] text-[#94A3B8]">
            Updates <span className="font-mono">Timeline / Deadline</span> and appends phase notes to <span className="font-mono">Out of Scope</span> without erasing existing text.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onInsertTimelineIntoBrief(selectedTimeline)}
          className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
            alreadyInsertedCurrent
              ? 'bg-[#047857] text-white hover:bg-[#065F46]'
              : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
          }`}
        >
          {alreadyInsertedCurrent ? (
            <>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Inserted ({reality.label})
            </>
          ) : (
            <>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              Insert Chosen Timeline into Brief
            </>
          )}
        </button>
      </div>
    </section>
  );
}
