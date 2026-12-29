import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  FileSearch,
  Globe,
  HelpCircle,
  Layers,
} from 'lucide-react';
import type { AnalysisResult, EarsPattern } from '../types';
import type { SimulatorTimelineKey } from '../gapSimulator';
import type {
  EditableBriefFields,
  EditableBriefKey,
  EditableDeliverable,
} from '../step3';
import type { TriageSnapshot } from '../triage';
import type { TripwireMatch } from '../tripwire';
import type {
  DynamicRequirement,
  HealthStatus,
  ProjectIntelligenceResult,
} from '../projectIntelligence';
import type { SignoffStatus } from '../signoffStore';
import type { TokenLedgerEntry } from '../tokenGuardShared';
import { ClarificationQA } from './ClarificationQA';
import { DeliverablesChecklist } from './DeliverablesChecklist';
import { DynamicIntelligencePanel } from './DynamicIntelligencePanel';
import { EditableProjectBrief } from './EditableProjectBrief';
import { EvidenceLockQuote } from './EvidenceLockQuote';
import { GapSimulator } from './GapSimulator';
import { IndustryPatternsStrip } from './IndustryPatternsStrip';
import { JsonExportPanel } from './JsonExportPanel';
import { PipelineStepper } from './PipelineStepper';
import { PrioritizedQuestions } from './PrioritizedQuestions';
import { ReadinessGate } from './ReadinessGate';
import { ScopeTripwire } from './ScopeTripwire';
import { ThreeBucketCards } from './ThreeBucketCards';
import { TriageMatrix, type MatrixFilter } from './TriageMatrix';

export type WorkspaceTab = 'analysis' | 'simulator' | 'tripwire';

interface VerificationResultsPaneProps {
  stageProgress: number;
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  simTimeline: SimulatorTimelineKey;
  onSelectSimTimeline: (timeline: SimulatorTimelineKey) => void;
  simManualUrgency: string;
  onSimManualUrgencyChange: (phrase: string) => void;
  lastInsertedTimeline: SimulatorTimelineKey | null;
  onInsertTimelineIntoBrief: (timeline: SimulatorTimelineKey) => void;
  followUpText: string;
  onFollowUpTextChange: (value: string) => void;
  loggedClauseKeys: string[];
  onLogTripwireAddOn: (match: TripwireMatch) => void;
  analysis: AnalysisResult | null;
  triage: TriageSnapshot | null;
  answers: Record<string, string>;
  formatMode: 'email' | 'whatsapp';
  onFormatModeChange: (mode: 'email' | 'whatsapp') => void;
  editableBriefFields: EditableBriefFields | null;
  editedBriefKeys: EditableBriefKey[];
  briefEditCount: number;
  onBriefFieldChange: (key: EditableBriefKey, value: string) => void;
  onResetBriefToAnalyzed: () => void;
  deliverables: EditableDeliverable[];
  onToggleDeliverableComplete: (id: string) => void;
  onUpdateDeliverable: (
    id: string,
    patch: Partial<Pick<EditableDeliverable, 'statement' | 'ears_type' | 'priority'>>
  ) => void;
  onDeleteDeliverable: (id: string) => void;
  onAddDeliverable: () => void;
  activeHighlightId: string | null;
  onSelectHighlight: (id: string) => void;
  onAnswerChange: (questionId: string, answer: string) => void;
  onResetAnswers: () => void;
  onCopyDraft: (text: string, modeLabel: string) => void;
  jsonExpanded: boolean;
  onToggleJsonExpanded: () => void;
  jsonCopied: boolean;
  onCopyJson: (jsonText: string) => void;
  onDownloadJson: (jsonText: string) => void;
  onQuickLoadDetailed: () => void;
  onQuickLoadVague: () => void;
  intelligence: ProjectIntelligenceResult | null;
  health: HealthStatus;
  piiRedactionEnabled: boolean;
  aiRecommendedStatus?: 'BLOCKED' | 'CAUTION' | 'READY';
  blockingFoundationalNames?: string[];
  isReanalyzing: boolean;
  onOverrideProjectMeta: (patch: { projectType?: string; projectDomain?: string }) => void;
  onUpdateDynamicRequirement: (
    id: string,
    patch: Partial<
      Pick<
        DynamicRequirement,
        'name' | 'description' | 'priority' | 'status' | 'approval_status'
      >
    >
  ) => void;
  onAddCustomRequirement: () => void;
  onAnswerDynamicQuestion: (questionId: string, answer: string) => void;
  onSkipDynamicQuestion: (questionId: string) => void;
  onMarkDynamicQuestionUndecided: (questionId: string) => void;
  onReanalyzeAnswers: () => void;
  onRetryAi?: () => void;
  activeVersionNumber?: number | null;
  isBriefLocked?: boolean;
  isPersistenceBusy?: boolean;
  onSaveSnapshot?: () => void;
  onOpenVersionHistory?: () => void;
  onSignOffLock?: () => void;
  signoffStatus?: SignoffStatus | 'draft';
  onOpenSignoffModal?: () => void;
  industryField?: string;
  industrySpecialization?: string;
  industryIsDynamic?: boolean;
  suggestedPatterns?: TokenLedgerEntry[];
  onOpenLedgerForPair?: (field: string, specialization: string) => void;
}

const EARS_STYLE: Record<EarsPattern, string> = {
  WHEN: 'text-[#38BDF8] bg-[#1E3A5F]/55 border-[#38BDF8]/40',
  WHILE: 'text-[#34D399] bg-[#064E3B]/40 border-[#10B981]/35',
  'IF-THEN': 'text-[#FCD34D] bg-[#78350F]/35 border-[#F59E0B]/40',
  WHERE: 'text-[#C4B5FD] bg-[#312E81]/40 border-[#818CF8]/40',
  SHALL: 'text-[#38BDF8] bg-[#1E3A5F]/55 border-[#BFDBFE]',
};

export function VerificationResultsPane({
  stageProgress,
  activeTab,
  onTabChange,
  simTimeline,
  onSelectSimTimeline,
  simManualUrgency,
  onSimManualUrgencyChange,
  lastInsertedTimeline,
  onInsertTimelineIntoBrief,
  followUpText,
  onFollowUpTextChange,
  loggedClauseKeys,
  onLogTripwireAddOn,
  analysis,
  triage,
  answers,
  formatMode,
  onFormatModeChange,
  editableBriefFields,
  editedBriefKeys,
  briefEditCount,
  onBriefFieldChange,
  onResetBriefToAnalyzed,
  deliverables,
  onToggleDeliverableComplete,
  onUpdateDeliverable,
  onDeleteDeliverable,
  onAddDeliverable,
  activeHighlightId,
  onSelectHighlight,
  onAnswerChange,
  onResetAnswers,
  onCopyDraft,
  jsonExpanded,
  onToggleJsonExpanded,
  jsonCopied,
  onCopyJson,
  onDownloadJson,
  onQuickLoadDetailed,
  onQuickLoadVague,
  intelligence,
  health,
  piiRedactionEnabled,
  aiRecommendedStatus,
  blockingFoundationalNames,
  isReanalyzing,
  onOverrideProjectMeta,
  onUpdateDynamicRequirement,
  onAddCustomRequirement,
  onAnswerDynamicQuestion,
  onSkipDynamicQuestion,
  onMarkDynamicQuestionUndecided,
  onReanalyzeAnswers,
  onRetryAi,
  activeVersionNumber = null,
  isBriefLocked = false,
  isPersistenceBusy = false,
  onSaveSnapshot,
  onOpenVersionHistory,
  onSignOffLock,
  signoffStatus = 'draft',
  onOpenSignoffModal,
  industryField = 'Web Development',
  industrySpecialization = 'Cafe / Restaurant',
  industryIsDynamic = false,
  suggestedPatterns = [],
  onOpenLedgerForPair,
}: VerificationResultsPaneProps) {
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const [matrixFilter, setMatrixFilter] = useState<MatrixFilter | null>(null);
  const [focusedQuestionId, setFocusedQuestionId] = useState<string | null>(null);

  useEffect(() => {
    if (!analysis) {
      setMatrixFilter(null);
      setFocusedQuestionId(null);
    }
  }, [analysis]);

  useEffect(() => {
    if (!activeHighlightId) return;
    const el = cardRefs.current[activeHighlightId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeHighlightId]);

  const handleJumpToQuestion = (questionId: string) => {
    setMatrixFilter(null);
    setFocusedQuestionId(questionId);
  };

  const isRunning = stageProgress >= 1 && stageProgress <= 4;

  return (
    <div className="flex flex-col gap-5 min-w-0">
      <PipelineStepper stageProgress={stageProgress} />

      {/* Zero State */}
      {!analysis && !isRunning && (
        <>
          <nav
            aria-label="Workspace tools"
            className="flex flex-wrap items-center gap-1 rounded-xl border border-[#1E3A5F] bg-[#09142B] p-1"
          >
            {(
              [
                { id: 'analysis', label: 'Brief Analysis' },
                { id: 'simulator', label: 'Gap Simulator' },
                { id: 'tripwire', label: 'Scope Tripwire' },
              ] as Array<{ id: WorkspaceTab; label: string }>
            ).map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => onTabChange(tab.id)}
                  className={`flex-1 min-w-[110px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                    isSelected
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-[#94A3B8] hover:bg-[#1E3A5F]/50 hover:text-[#F1F5F9]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {activeTab === 'simulator' && (
            <GapSimulator
              analysis={null}
              selectedTimeline={simTimeline}
              onSelectTimeline={onSelectSimTimeline}
              manualUrgency={simManualUrgency}
              onManualUrgencyChange={onSimManualUrgencyChange}
              lastInsertedTimeline={lastInsertedTimeline}
              onInsertTimelineIntoBrief={onInsertTimelineIntoBrief}
              onGoToBriefAnalysis={() => onTabChange('analysis')}
            />
          )}

          {activeTab === 'tripwire' && (
            <ScopeTripwire
              hasAnalysis={false}
              briefFields={null}
              originalAnalyzedText=""
              followUpText={followUpText}
              onFollowUpTextChange={onFollowUpTextChange}
              loggedClauseKeys={loggedClauseKeys}
              onLogAsAddOn={onLogTripwireAddOn}
              formatMode={formatMode}
              onFormatModeChange={onFormatModeChange}
              onCopyReply={onCopyDraft}
              onGoToBriefAnalysis={() => onTabChange('analysis')}
              detectedLanguage="English"
              piiRedactionEnabled={piiRedactionEnabled}
              aiConfigured={health.aiConfigured}
            />
          )}

          {activeTab === 'analysis' && (
            <section className="flex flex-col items-start rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-6 sm:p-8">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#09142B] border border-[#1E3A5F]">
                <FileSearch className="h-5 w-5 text-[#38BDF8]" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-[#F1F5F9]">
                Ready to verify a client brief
              </h2>
              <p className="mt-2 max-w-[60ch] text-sm leading-relaxed text-[#94A3B8]">
                Paste any project description in any world language on the left and click{' '}
                <strong className="font-semibold text-[#E2E8F0]">Analyze Brief →</strong>.
                Every requirement and vague term will be locked to exact character offsets —
                unstated scope always stays <span className="font-mono text-[#FCD34D]">To be confirmed</span>.
              </p>

              <div className="mt-6 grid w-full grid-cols-1 gap-3 border-t border-[#1E3A5F] pt-5 sm:grid-cols-3">
                <div>
                  <p className="text-xs font-semibold text-[#E2E8F0]">Offset-Locked EARS</p>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    Every requirement cites exact <span className="font-mono">[start:end]</span> indices.
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#E2E8F0]">Ambiguity Detection</p>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    Flags vague qualifiers like modern, ASAP, mast, simple, and urgent.
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#E2E8F0]">Live Readiness Gate</p>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    6 weighted factors score 0–100 and re-calculate as you clarify.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={onQuickLoadVague}
                  className="rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#F43F5E]/40 hover:text-[#F1F5F9] cursor-pointer"
                >
                  Try Vague English (&lt;60 Blocked)
                </button>
                <button
                  type="button"
                  onClick={onQuickLoadDetailed}
                  className="rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#10B981]/35 hover:text-[#F1F5F9] cursor-pointer"
                >
                  Try Detailed Brief (80+ Ready)
                </button>
              </div>
            </section>
          )}
        </>
      )}

      {/* Running Skeleton */}
      {isRunning && (
        <section
          aria-live="polite"
          className="space-y-4 rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-6"
        >
          <div className="h-5 w-48 animate-pulse rounded bg-[#1E3A5F]" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="h-24 animate-pulse rounded-lg bg-[#09142B]" />
            <div className="h-24 animate-pulse rounded-lg bg-[#09142B]" />
          </div>
          <div className="h-14 animate-pulse rounded-lg bg-[#09142B]" />
        </section>
      )}

      {/* Populated Verification Report */}
      {analysis && !isRunning && (
        <>
          <ReadinessGate
            readiness={analysis.readiness}
            aiRecommendedStatus={aiRecommendedStatus}
            blockingFoundationalNames={blockingFoundationalNames}
          />

          {/* Navigation Tab Strip directly beneath the Readiness Gate */}
          <nav
            aria-label="Workspace tools"
            className="flex flex-wrap items-center gap-1 rounded-xl border border-[#1E3A5F] bg-[#09142B] p-1"
          >
            {(
              [
                { id: 'analysis', label: 'Brief Analysis' },
                { id: 'simulator', label: 'Gap Simulator' },
                { id: 'tripwire', label: 'Scope Tripwire' },
              ] as Array<{ id: WorkspaceTab; label: string }>
            ).map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => onTabChange(tab.id)}
                  className={`flex-1 min-w-[110px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                    isSelected
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-[#94A3B8] hover:bg-[#1E3A5F]/50 hover:text-[#F1F5F9]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {activeTab === 'simulator' && (
            <GapSimulator
              analysis={analysis}
              includedFeaturesField={editableBriefFields?.includedFeatures}
              selectedTimeline={simTimeline}
              onSelectTimeline={onSelectSimTimeline}
              manualUrgency={simManualUrgency}
              onManualUrgencyChange={onSimManualUrgencyChange}
              lastInsertedTimeline={lastInsertedTimeline}
              onInsertTimelineIntoBrief={onInsertTimelineIntoBrief}
              onGoToBriefAnalysis={() => onTabChange('analysis')}
            />
          )}

          {activeTab === 'tripwire' && (
            <ScopeTripwire
              hasAnalysis={Boolean(analysis)}
              briefFields={editableBriefFields}
              originalAnalyzedText={analysis.analyzedText}
              followUpText={followUpText}
              onFollowUpTextChange={onFollowUpTextChange}
              loggedClauseKeys={loggedClauseKeys}
              onLogAsAddOn={onLogTripwireAddOn}
              formatMode={formatMode}
              onFormatModeChange={onFormatModeChange}
              onCopyReply={onCopyDraft}
              onGoToBriefAnalysis={() => onTabChange('analysis')}
              detectedLanguage={
                intelligence?.detectedLanguage ?? analysis.stage1Language.language
              }
              piiRedactionEnabled={piiRedactionEnabled}
              aiConfigured={health.aiConfigured}
              isSignedOff={signoffStatus === 'approved'}
            />
          )}

          {activeTab === 'analysis' && (
            <>
          {intelligence && (
            <DynamicIntelligencePanel
              intelligence={intelligence}
              health={health}
              isReanalyzing={isReanalyzing}
              onOverrideProjectMeta={onOverrideProjectMeta}
              onUpdateRequirement={onUpdateDynamicRequirement}
              onAddCustomRequirement={onAddCustomRequirement}
              onAnswerQuestion={onAnswerDynamicQuestion}
              onSkipQuestion={onSkipDynamicQuestion}
              onMarkQuestionUndecided={onMarkDynamicQuestionUndecided}
              onReanalyzeAnswers={onReanalyzeAnswers}
              onRetryAi={onRetryAi}
              onSelectOffsetSpan={(spanId) => onSelectHighlight(spanId)}
            />
          )}

          {suggestedPatterns.length > 0 && onOpenLedgerForPair && (
            <IndustryPatternsStrip
              field={industryField}
              specialization={industrySpecialization}
              isDynamicPair={industryIsDynamic}
              patterns={suggestedPatterns}
              onOpenLedgerForPair={onOpenLedgerForPair}
            />
          )}

          {/* Step 2 — Directly below Readiness Gate */}
          {triage && (
            <>
              <EvidenceLockQuote
                analysis={analysis}
                activeMissingPills={triage.activeMissingPills}
                onJumpToQuestion={handleJumpToQuestion}
                activeHighlightId={activeHighlightId}
                onSelectHighlight={onSelectHighlight}
              />

              <ThreeBucketCards
                confirmedItems={triage.confirmedItems}
                unclearItems={triage.unclearItems}
                missingItems={triage.missingItems}
                onSelectOffsetItem={onSelectHighlight}
                onJumpToQuestion={handleJumpToQuestion}
              />

              <TriageMatrix
                matrixCounts={triage.matrixCounts}
                activeFilter={matrixFilter}
                onSelectCell={setMatrixFilter}
              />

              <PrioritizedQuestions
                questions={triage.questions}
                briefFields={triage.briefFields}
                domain={analysis.stage2Intent.domain}
                readinessTotal={analysis.readiness.total}
                answers={answers}
                activeFilter={matrixFilter}
                focusedQuestionId={focusedQuestionId}
                formatMode={formatMode}
                onFormatModeChange={onFormatModeChange}
                onClearFilter={() => setMatrixFilter(null)}
                onResolveQuestion={onAnswerChange}
                onResetAllAnswers={onResetAnswers}
                onSelectOffsetSpan={onSelectHighlight}
                onCopyDraft={onCopyDraft}
              />
            </>
          )}

          {/* Step 3 — Below Prioritized Questions, above Stage 1–4 report */}
          {editableBriefFields && (
            <EditableProjectBrief
              fields={editableBriefFields}
              editedKeys={editedBriefKeys}
              editCount={briefEditCount}
              onFieldChange={onBriefFieldChange}
              onResetToAnalyzed={onResetBriefToAnalyzed}
              activeVersionNumber={activeVersionNumber}
              isBriefLocked={isBriefLocked}
              isPersistenceBusy={isPersistenceBusy}
              onSaveSnapshot={onSaveSnapshot}
              onOpenVersionHistory={onOpenVersionHistory}
              onSignOffLock={onSignOffLock}
              signoffStatus={signoffStatus}
              onOpenSignoffModal={onOpenSignoffModal}
            />
          )}

          <DeliverablesChecklist
            deliverables={deliverables}
            readinessScore={analysis.readiness.total}
            onToggleComplete={onToggleDeliverableComplete}
            onUpdateDeliverable={onUpdateDeliverable}
            onDeleteDeliverable={onDeleteDeliverable}
            onAddDeliverable={onAddDeliverable}
            onSelectOffsetSpan={onSelectHighlight}
          />

          {/* Stages 1 & 2 Summary */}
          <section
            aria-label="Language and Intent Detection"
            className="grid grid-cols-1 gap-5 rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:grid-cols-2 sm:p-6"
          >
            {/* Stage 1 */}
            <div>
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[#F1F5F9]">
                  Stage 1 · Language Understanding
                </h3>
              </div>
              <p className="mt-2.5 text-base font-semibold text-[#38BDF8]">
                {analysis.stage1Language.language}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                {analysis.stage1Language.note}
              </p>
              {analysis.stage1Language.matchedSignals.length > 0 && (
                <p className="mt-2.5 font-mono text-[11px] text-[#CBD5E1]">
                  Matched cues:{' '}
                  {analysis.stage1Language.matchedSignals.join(' · ')}
                </p>
              )}
            </div>

            {/* Stage 2 */}
            <div className="border-t border-[#1E3A5F] pt-4 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
              <div className="flex items-center gap-2">
                <Crosshair className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[#F1F5F9]">
                  Stage 2 · Intent Detection
                </h3>
              </div>
              <p className="mt-2.5 text-base font-semibold text-[#F1F5F9]">
                {analysis.stage2Intent.domain}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                {analysis.stage2Intent.goalStatement}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-[#CBD5E1]">
                <span>
                  Evidence:{' '}
                  {analysis.stage2Intent.evidence.length > 0
                    ? analysis.stage2Intent.evidence.join(', ')
                    : 'To be confirmed'}
                </span>
                {analysis.stage2Intent.domainOffset && (
                  <span className="text-[#38BDF8] tabular-nums">
                    [{analysis.stage2Intent.domainOffset.char_start}:
                    {analysis.stage2Intent.domainOffset.char_end}]
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* Stage 3 — Explicit EARS Requirements */}
          <section
            aria-label="Explicit EARS Requirements"
            className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[#F1F5F9]">
                  Stage 3 · Requirement Extraction (EARS Syntax)
                </h3>
              </div>
              <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                {analysis.stage3Requirements.explicit.length} explicit ·{' '}
                {analysis.stage3Requirements.unstated.length} unstated
              </span>
            </div>

            {analysis.stage3Requirements.explicit.length === 0 ? (
              <p className="mt-3 rounded-lg bg-[#09142B] p-4 text-xs text-[#94A3B8]">
                No explicit feature clauses matched. Nothing was invented.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#1E3A5F]">
                {analysis.stage3Requirements.explicit.map((req) => {
                  const isActive = activeHighlightId === req.id;
                  return (
                    <li
                      key={req.id}
                      ref={(el) => {
                        cardRefs.current[req.id] = el;
                      }}
                      className={`py-3.5 first:pt-1 last:pb-1 transition-colors rounded-md ${
                        isActive ? 'bg-[#1E3A5F]/55 px-2.5 -mx-2.5' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${EARS_STYLE[req.pattern]}`}
                        >
                          {req.pattern}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectHighlight(req.id)}
                          className="font-mono text-[11px] text-[#38BDF8] hover:text-[#F1F5F9] underline decoration-[#38BDF8]/40 underline-offset-2 tabular-nums cursor-pointer"
                        >
                          char {req.char_start}–{req.char_end}
                        </button>
                      </div>
                      <p className="mt-2 text-sm text-[#F1F5F9]">
                        {req.statement}
                      </p>
                      <p className="mt-1 font-mono text-xs text-[#94A3B8]">
                        “{req.evidence}”
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Unstated Dimensions → To be confirmed */}
            {analysis.stage3Requirements.unstated.length > 0 && (
              <div className="mt-5 border-t border-[#1E3A5F] pt-4">
                <h4 className="text-xs font-semibold text-[#CBD5E1]">
                  Unstated Dimensions (Zero Assumptions)
                </h4>
                <div className="mt-2.5 overflow-x-auto">
                  <table className="w-full min-w-[420px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#1E3A5F] text-[#94A3B8]">
                        <th className="py-2 pr-3 font-medium">Dimension</th>
                        <th className="py-2 px-3 font-medium">Status</th>
                        <th className="py-2 pl-3 font-medium">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E3A5F]/60">
                      {analysis.stage3Requirements.unstated.map((dim) => (
                        <tr key={dim.label}>
                          <td className="py-2 pr-3 font-medium text-[#E2E8F0] whitespace-nowrap">
                            {dim.label}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-[#FCD34D] whitespace-nowrap">
                            {dim.value}
                          </td>
                          <td className="py-2 pl-3 text-[#94A3B8]">
                            {dim.reason}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* Stage 4 — Clarification Intelligence */}
          <section
            aria-label="Ambiguity Flags and Clarification Intelligence"
            className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-[#FCD34D]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[#F1F5F9]">
                  Stage 4 · Clarification Intelligence
                </h3>
              </div>
              <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                {analysis.stage4Clarification.vagueTerms.length} vague ·{' '}
                {analysis.stage4Clarification.missingDecisions.length} missing
              </span>
            </div>

            {/* Flagged Vague Terms */}
            <div className="mt-4">
              <h4 className="text-xs font-semibold text-[#CBD5E1]">
                Flagged Vague Terms
              </h4>
              {analysis.stage4Clarification.vagueTerms.length === 0 ? (
                <p className="mt-2 rounded-lg bg-[#064E3B]/40 px-3.5 py-2.5 text-xs text-[#34D399]">
                  0 vague qualifiers detected in this brief.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-[#1E3A5F]">
                  {analysis.stage4Clarification.vagueTerms.map((vt) => {
                    const isActive = activeHighlightId === vt.id;
                    return (
                      <li
                        key={vt.id}
                        ref={(el) => {
                          cardRefs.current[vt.id] = el;
                        }}
                        className={`py-3 first:pt-1 last:pb-1 rounded-md transition-colors ${
                          isActive ? 'bg-[#78350F]/35 px-2.5 -mx-2.5' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#FCD34D]">
                              “{vt.term}”
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                vt.risk === 'high'
                                  ? 'text-[#FDA4AF]'
                                  : 'text-[#FCD34D]'
                              }`}
                            >
                              {vt.risk === 'high' ? 'High risk' : 'Medium risk'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onSelectHighlight(vt.id)}
                            className="font-mono text-[11px] text-[#FCD34D] underline decoration-[#F59E0B]/40 underline-offset-2 tabular-nums hover:text-[#F1F5F9] cursor-pointer"
                          >
                            char {vt.char_start}–{vt.char_end}
                          </button>
                        </div>
                        <p className="mt-1 text-xs text-[#94A3B8]">{vt.impact}</p>
                        <p className="mt-0.5 text-[11px] text-[#CBD5E1]">
                          Fix: {vt.replacementHint}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Deferred Decisions */}
            {analysis.stage4Clarification.deferredDecisions.length > 0 && (
              <div className="mt-4 border-t border-[#1E3A5F] pt-4">
                <h4 className="text-xs font-semibold text-[#FDA4AF]">
                  Explicitly Deferred Decisions
                </h4>
                <ul className="mt-2 space-y-2">
                  {analysis.stage4Clarification.deferredDecisions.map((df) => {
                    const isActive = activeHighlightId === df.id;
                    return (
                      <li
                        key={df.id}
                        ref={(el) => {
                          cardRefs.current[df.id] = el;
                        }}
                        className={`flex flex-wrap items-baseline justify-between gap-2 rounded-lg px-3 py-2 text-xs ${
                          isActive
                            ? 'bg-[#881337]/35 ring-1 ring-[#F43F5E]'
                            : 'bg-[#09142B]'
                        }`}
                      >
                        <div>
                          <span className="font-mono font-semibold text-[#FDA4AF]">
                            “{df.phrase}”
                          </span>
                          <span className="ml-2 text-[#CBD5E1]">{df.note}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectHighlight(df.id)}
                          className="font-mono text-[11px] text-[#FDA4AF] underline underline-offset-2 tabular-nums cursor-pointer"
                        >
                          char {df.char_start}–{df.char_end}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Missing Critical Decisions */}
            {analysis.stage4Clarification.missingDecisions.length > 0 && (
              <div className="mt-4 border-t border-[#1E3A5F] pt-4">
                <h4 className="text-xs font-semibold text-[#CBD5E1]">
                  Missing Critical Decisions
                </h4>
                <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {analysis.stage4Clarification.missingDecisions.map((md) => (
                    <li
                      key={md.id}
                      className="rounded-lg bg-[#09142B] px-3 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#F1F5F9]">
                          {md.title}
                        </span>
                        <span
                          className={`font-mono text-[10px] font-semibold ${
                            md.severity === 'critical'
                              ? 'text-[#FDA4AF]'
                              : md.severity === 'high'
                              ? 'text-[#FCD34D]'
                              : 'text-[#38BDF8]'
                          }`}
                        >
                          {md.severity}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#94A3B8]">
                        {md.reason}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Ranked Interactive Q&A */}
            <div className="mt-5 border-t border-[#1E3A5F] pt-4">
              <div className="mb-3 flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
                <h4 className="text-xs font-semibold text-[#F1F5F9]">
                  Ranked Clarification Questions
                </h4>
              </div>
              <ClarificationQA
                questions={analysis.stage4Clarification.questions}
                answers={answers}
                onAnswerChange={onAnswerChange}
                onResetAnswers={onResetAnswers}
                onFocusLinkedSpan={(id) => onSelectHighlight(id)}
              />
            </div>
          </section>

          <JsonExportPanel
            analysis={analysis}
            answers={answers}
            briefFields={
              triage
                ? {
                    pages_screens: triage.briefFields.pagesScreens,
                    budget: triage.briefFields.budget,
                    deadline: triage.briefFields.deadline,
                    content_owner: triage.briefFields.contentOwner,
                    target_users: triage.briefFields.targetUsers,
                    tech_stack: triage.briefFields.techStack,
                    definition_of_done: triage.briefFields.definitionOfDone,
                  }
                : undefined
            }
            expanded={jsonExpanded}
            onToggleExpanded={onToggleJsonExpanded}
            copied={jsonCopied}
            onCopyJson={onCopyJson}
            onDownloadJson={onDownloadJson}
          />
            </>
          )}
        </>
      )}
    </div>
  );
}
