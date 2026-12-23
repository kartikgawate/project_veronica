import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { analyzeBrief } from './analyzer';
import { copyToClipboard, downloadTextFile } from './clipboard';
import { BriefInputPane } from './components/BriefInputPane';
import { BuilderEmailDrawer } from './components/BuilderEmailDrawer';
import { Header } from './components/Header';
import { StickyExportBar } from './components/StickyExportBar';
import {
  VerificationResultsPane,
  type WorkspaceTab,
} from './components/VerificationResultsPane';
import {
  TIMELINE_REALITIES,
  type SimulatorTimelineKey,
} from './gapSimulator';
import { redactPii } from './piiRedactor';
import {
  analyzeProjectWithServer,
  applyContextualGateToReadiness,
  buildFallbackIntelligence,
  fetchHealthStatus,
  reanalyzeAnswersWithServer,
  type DeliveryReceiptEntry,
  type DynamicRequirement,
  type HealthStatus,
  type ProjectIntelligenceResult,
} from './projectIntelligence';
import { SAMPLE_BRIEFS } from './samples';
import type { TripwireMatch } from './tripwire';
import {
  applyBriefEditsToReadiness,
  buildBaseBriefFields,
  buildFullBriefMarkdown,
  buildPydanticDeliverablesSchema,
  resolveBriefFields,
  seedDeliverablesFromAnalysis,
  type BriefEditMap,
  type EditableBriefKey,
  type EditableDeliverable,
} from './step3';
import {
  buildTriageSnapshot,
  computeCombinedReadiness,
  formatQuestionsMessage,
  type TriageSnapshot,
} from './triage';
import type { AnalysisResult, SampleBrief } from './types';

interface ToastState {
  id: number;
  message: string;
}

export default function App() {
  // Strictly in-memory DPDP ephemeral state (no localStorage/sessionStorage/cookies)
  const [rawBrief, setRawBrief] = useState<string>('');
  const [piiRedactionEnabled, setPiiRedactionEnabled] = useState<boolean>(true);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [formatMode, setFormatMode] = useState<'email' | 'whatsapp'>('email');
  const [briefEdits, setBriefEdits] = useState<BriefEditMap>({});
  const [deliverables, setDeliverables] = useState<EditableDeliverable[]>([]);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('analysis');
  const [simTimeline, setSimTimeline] = useState<SimulatorTimelineKey>('2w');
  const [simManualUrgency, setSimManualUrgency] = useState<string>('ASAP');
  const [lastInsertedTimeline, setLastInsertedTimeline] =
    useState<SimulatorTimelineKey | null>(null);
  const [followUpText, setFollowUpText] = useState<string>('');
  const [loggedClauseKeys, setLoggedClauseKeys] = useState<string[]>([]);
  const [stageProgress, setStageProgress] = useState<number>(0);
  const [viewMode, setViewMode] = useState<'edit' | 'evidence'>('edit');
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [jsonExpanded, setJsonExpanded] = useState<boolean>(false);
  const [jsonCopied, setJsonCopied] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Server AI intelligence, global language & Builder Email drawer state
  const [health, setHealth] = useState<HealthStatus>({
    aiConfigured: false,
    emailProviderConfigured: false,
    emailProviderName: 'none',
    defaultBuilderEmailMasked: null,
    model: 'gemini-helium',
  });
  const [questionLanguage, setQuestionLanguage] = useState<string>(
    'Match Input Language'
  );
  const [intelligence, setIntelligence] =
    useState<ProjectIntelligenceResult | null>(null);
  const [isReanalyzing, setIsReanalyzing] = useState<boolean>(false);
  const [builderEmailOpen, setBuilderEmailOpen] = useState<boolean>(false);
  const [deliveryReceipts, setDeliveryReceipts] = useState<DeliveryReceiptEntry[]>([]);

  const timersRef = useRef<number[]>([]);
  const toastTimerRef = useRef<number | null>(null);
  const customDeliverableSeqRef = useRef<number>(1);
  const customReqSeqRef = useRef<number>(1);
  const analysisRunIdRef = useRef<number>(0);

  useEffect(() => {
    let active = true;
    fetchHealthStatus()
      .then((status) => {
        if (active) setHealth(status);
      })
      .catch(() => {
        // Fallback default health state stays active
      });
    return () => {
      active = false;
    };
  }, []);

  const clearScheduledTimers = useCallback(() => {
    analysisRunIdRef.current += 1;
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledTimers();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [clearScheduledTimers]);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  const piiPreview = useMemo(() => redactPii(rawBrief), [rawBrief]);

  // Step 2 live triage snapshot (Evidence Lock missing pills, 3-Bucket cards, 3x3 matrix, Q&A)
  const triage = useMemo<TriageSnapshot | null>(() => {
    if (!analysis) return null;
    return buildTriageSnapshot(analysis, answers);
  }, [analysis, answers]);

  // Step 3 Editable Project Brief baseline + user overrides
  const baseBriefFields = useMemo(() => {
    if (!analysis || !triage) return null;
    return buildBaseBriefFields(analysis, triage);
  }, [analysis, triage]);

  const resolvedBrief = useMemo(() => {
    if (!baseBriefFields) return null;
    return resolveBriefFields(baseBriefFields, briefEdits);
  }, [baseBriefFields, briefEdits]);

  // Keep Readiness Gate dynamically synchronized with Step 1, Step 2 answers, Step 3 edits, AND Foundational Hard Blocker rule
  const liveGateResult = useMemo(() => {
    if (!analysis || !triage) return null;
    const step2Readiness = computeCombinedReadiness(analysis, triage, answers);
    const editedReadiness =
      baseBriefFields && resolvedBrief
        ? applyBriefEditsToReadiness(
            step2Readiness,
            baseBriefFields,
            resolvedBrief.fields
          )
        : step2Readiness;

    if (intelligence && intelligence.requirements.length > 0) {
      // Blend server AI readiness when available while honoring user answers/edits
      const effectiveBase =
        intelligence.engineMode === 'ai'
          ? {
              ...editedReadiness,
              total: Math.max(
                editedReadiness.total,
                Math.min(100, intelligence.readinessScore + (editedReadiness.total - editedReadiness.baseTotal))
              ),
            }
          : editedReadiness;
      return applyContextualGateToReadiness(effectiveBase, intelligence.requirements);
    }

    return {
      ...editedReadiness,
      aiRecommendedStatus: editedReadiness.zone,
      blockingFoundationalNames: [] as string[],
    };
  }, [analysis, triage, answers, baseBriefFields, resolvedBrief, intelligence]);

  const liveAnalysis = useMemo<AnalysisResult | null>(() => {
    if (!analysis || !liveGateResult) return analysis;
    return {
      ...analysis,
      readiness: {
        total: liveGateResult.total,
        baseTotal: liveGateResult.baseTotal,
        zone: liveGateResult.zone,
        gateLabel: liveGateResult.gateLabel,
        breakdown: liveGateResult.breakdown,
      },
    };
  }, [analysis, liveGateResult]);

  const runAnalysisPipeline = useCallback(
    (inputText: string, useRedaction: boolean, preferredQuestionLang?: string) => {
      const trimmed = inputText.trim();
      if (!trimmed) {
        setValidationError('Paste a client project brief or select a sample first.');
        return;
      }

      clearScheduledTimers();
      setValidationError(null);
      setActiveHighlightId(null);
      setAnswers({});
      setBriefEdits({});
      setDeliverables([]);
      setIntelligence(null);
      setLastInsertedTimeline(null);
      setLoggedClauseKeys([]);
      setActiveTab('analysis');
      setJsonCopied(false);
      setAnalysis(null);
      setStageProgress(1);

      const effectiveLang = preferredQuestionLang ?? questionLanguage;
      const runId = analysisRunIdRef.current;

      // Kick off real server-side AI analysis with immediate fallback handler
      const intelPromise = analyzeProjectWithServer({
        text: trimmed,
        piiRedactionEnabled: useRedaction,
        questionLanguage: effectiveLang,
      }).catch(() =>
        buildFallbackIntelligence(
          trimmed,
          effectiveLang,
          'Rule-based fallback active (analysis request interrupted).'
        )
      );

      // Deterministic visual progression while server responds
      const t2 = window.setTimeout(() => {
        if (analysisRunIdRef.current === runId) setStageProgress(2);
      }, 210);
      const t3 = window.setTimeout(() => {
        if (analysisRunIdRef.current === runId) setStageProgress(3);
      }, 430);
      const t4 = window.setTimeout(() => {
        if (analysisRunIdRef.current === runId) setStageProgress(4);
      }, 650);
      const tDone = window.setTimeout(() => {
        void (async () => {
          try {
            const result = analyzeBrief(trimmed, useRedaction, {});
            const intelResult = await intelPromise;
            if (analysisRunIdRef.current !== runId) return;
            setAnalysis(result);
            setIntelligence(intelResult);
            setDeliverables(seedDeliverablesFromAnalysis(result));
            setStageProgress(5);
            setViewMode('evidence');
          } catch {
            if (analysisRunIdRef.current !== runId) return;
            setStageProgress(0);
            setValidationError('Unable to complete analysis. Please try again.');
          }
        })();
      }, 780);

      timersRef.current = [t2, t3, t4, tDone];
    },
    [clearScheduledTimers, questionLanguage]
  );

  const handleAnalyze = () => {
    runAnalysisPipeline(rawBrief, piiRedactionEnabled);
  };

  const handleSelectSample = (sample: SampleBrief) => {
    clearScheduledTimers();
    setRawBrief(sample.text);
    setValidationError(null);
    setAnalysis(null);
    setIntelligence(null);
    setAnswers({});
    setBriefEdits({});
    setDeliverables([]);
    setLastInsertedTimeline(null);
    setLoggedClauseKeys([]);
    setFollowUpText('');
    setActiveTab('analysis');
    setStageProgress(0);
    setActiveHighlightId(null);
    setViewMode('edit');
    setJsonExpanded(false);
    setJsonCopied(false);
    showToast(`Loaded "${sample.label}" sample brief.`);
  };

  const handleQuickSampleAndAnalyze = (sampleId: string) => {
    const sample = SAMPLE_BRIEFS.find((s) => s.id === sampleId);
    if (!sample) return;
    setRawBrief(sample.text);
    runAnalysisPipeline(sample.text, piiRedactionEnabled);
  };

  const handleTogglePii = () => {
    setPiiRedactionEnabled((prev) => {
      const next = !prev;
      if (analysis) {
        const updated = analyzeBrief(rawBrief.trim(), next, answers);
        setAnalysis(updated);
        setDeliverables(seedDeliverablesFromAnalysis(updated));
        setActiveHighlightId(null);
        showToast(
          next
            ? 'PII redaction enabled — offsets re-locked to sanitized text.'
            : 'PII redaction disabled — offsets re-locked to raw text.'
        );
      }
      return next;
    });
  };

  const handleRawBriefChange = (value: string) => {
    setRawBrief(value);
    if (validationError) setValidationError(null);
  };

  const handleAnswerChange = (questionId: string, answer: string) => {
    setAnswers((prev) => {
      const next = { ...prev };
      if (!answer) {
        delete next[questionId];
      } else {
        next[questionId] = answer;
      }
      return next;
    });
    if (answer) {
      showToast('Clarification resolved — Readiness Gate & brief updated.');
    }
  };

  const handleResetAnswers = () => {
    setAnswers({});
    showToast('Clarification answers cleared — Readiness reset to base evidence.');
  };

  // Step 3 Editable Project Brief handlers
  const handleBriefFieldChange = (key: EditableBriefKey, value: string) => {
    setBriefEdits((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetBriefToAnalyzed = () => {
    setBriefEdits({});
    showToast('Project Brief reset to analyzed draft.');
  };

  // Step 3 EARS Deliverables Checklist handlers
  const handleToggleDeliverableComplete = (id: string) => {
    setDeliverables((prev) =>
      prev.map((d) =>
        d.id === id
          ? { ...d, status: d.status === 'completed' ? 'pending' : 'completed' }
          : d
      )
    );
  };

  const handleUpdateDeliverable = (
    id: string,
    patch: Partial<Pick<EditableDeliverable, 'statement' | 'ears_type' | 'priority'>>
  ) => {
    setDeliverables((prev) =>
      prev.map((d) => (d.id === id ? { ...d, ...patch } : d))
    );
  };

  const handleDeleteDeliverable = (id: string) => {
    setDeliverables((prev) => prev.filter((d) => d.id !== id));
    showToast('Deliverable removed from checklist.');
  };

  const handleAddDeliverable = () => {
    const seq = customDeliverableSeqRef.current;
    customDeliverableSeqRef.current += 1;
    const newItem: EditableDeliverable = {
      id: `del-custom-${seq}`,
      ears_type: 'SHALL',
      statement: 'The system SHALL [describe measurable deliverable here].',
      status: 'pending',
      priority: 'Add-on',
      evidence_quote: 'User-added (not in original brief)',
      char_start: null,
      char_end: null,
    };
    setDeliverables((prev) => [...prev, newItem]);
  };

  // Gap Simulator: update Timeline/Deadline and append exclusions to Out of Scope (stay on tab)
  const handleInsertTimelineIntoBrief = (timelineKey: SimulatorTimelineKey) => {
    if (!resolvedBrief) return;
    const reality = TIMELINE_REALITIES[timelineKey];
    const currentOutOfScope = resolvedBrief.fields.outOfScope.trim();
    const isUnset =
      !currentOutOfScope ||
      currentOutOfScope.toLowerCase() === 'to be confirmed';

    let nextOutOfScope = reality.outOfScopeAddition;
    if (!isUnset) {
      nextOutOfScope = currentOutOfScope.includes(reality.outOfScopeAddition)
        ? currentOutOfScope
        : `${currentOutOfScope}\n${reality.outOfScopeAddition}`;
    }

    setBriefEdits((prev) => ({
      ...prev,
      timelineDeadline: reality.briefDeadlineValue,
      outOfScope: nextOutOfScope,
    }));
    setLastInsertedTimeline(timelineKey);
    showToast(
      `Inserted ${reality.label} deadline & exclusions into Project Brief.`
    );
  };

  // Scope Tripwire: append New Scope clause as Add-on Deliverable and lock card as Logged
  const handleLogTripwireAddOn = (match: TripwireMatch) => {
    if (loggedClauseKeys.includes(match.clauseKey)) return;
    const seq = customDeliverableSeqRef.current;
    customDeliverableSeqRef.current += 1;

    const newItem: EditableDeliverable = {
      id: `del-addon-${seq}`,
      ears_type: 'SHALL',
      statement:
        match.suggestedEarsStatement ??
        `The system SHALL support "${match.clause}" as an approved add-on.`,
      status: 'pending',
      priority: 'Add-on',
      evidence_quote: `Follow-up quote: ${match.clause}`,
      char_start: null,
      char_end: null,
    };

    setDeliverables((prev) => [...prev, newItem]);
    setLoggedClauseKeys((prev) => [...prev, match.clauseKey]);
    showToast(`Logged "${match.clause}" as an Add-on Deliverable.`);
  };

  const handleClearAll = () => {
    clearScheduledTimers();
    setRawBrief('');
    setAnalysis(null);
    setIntelligence(null);
    setAnswers({});
    setFormatMode('email');
    setBriefEdits({});
    setDeliverables([]);
    setActiveTab('analysis');
    setSimTimeline('2w');
    setSimManualUrgency('ASAP');
    setLastInsertedTimeline(null);
    setFollowUpText('');
    setLoggedClauseKeys([]);
    setStageProgress(0);
    setActiveHighlightId(null);
    setValidationError(null);
    setViewMode('edit');
    setJsonExpanded(false);
    setJsonCopied(false);
    setBuilderEmailOpen(false);
    setDeliveryReceipts([]);
    showToast('Brief wiped from session memory (DPDP 1-click reset).');
  };

  // Dynamic AI Analyst & Smart Pacing handlers ("AI Recommends, User Decides")
  const handleOverrideProjectMeta = (patch: {
    projectType?: string;
    projectDomain?: string;
  }) => {
    setIntelligence((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleUpdateDynamicRequirement = (
    id: string,
    patch: Partial<
      Pick<
        DynamicRequirement,
        'name' | 'description' | 'priority' | 'status' | 'approval_status'
      >
    >
  ) => {
    setIntelligence((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        requirements: prev.requirements.map((r) =>
          r.id === id ? { ...r, ...patch } : r
        ),
      };
    });
    if (patch.approval_status === 'rejected') {
      showToast('Requirement suggestion dismissed.');
    } else if (patch.status === 'confirmed') {
      showToast('Requirement confirmed — Readiness Gate recalculated.');
    }
  };

  const handleAddCustomRequirement = () => {
    const seq = customReqSeqRef.current;
    customReqSeqRef.current += 1;
    setIntelligence((prev) => {
      if (!prev) return prev;
      const custom: DynamicRequirement = {
        id: `req-user-${seq}`,
        name: `Custom Requirement #${seq}`,
        description: 'Describe the specific requirement, constraint, or acceptance target.',
        priority: 'foundational',
        status: 'unclear',
        classification_reason: 'Added manually by user.',
        evidence_quote: null,
        char_start: null,
        char_end: null,
        origin: 'user_added',
        approval_status: 'pending',
        is_domain_relevant: true,
      };
      return {
        ...prev,
        requirements: [...prev.requirements, custom],
      };
    });
    showToast('Custom requirement added — edit details inline.');
  };

  const handleAnswerDynamicQuestion = (questionId: string, answer: string) => {
    setIntelligence((prev) => {
      if (!prev) return prev;
      const targetQ = prev.questions.find((q) => q.id === questionId);
      return {
        ...prev,
        questions: prev.questions.map((q) =>
          q.id === questionId
            ? { ...q, answer_status: 'answered', user_answer: answer }
            : q
        ),
        requirements: targetQ
          ? prev.requirements.map((r) =>
              r.id === targetQ.related_requirement_id
                ? { ...r, status: 'confirmed', approval_status: 'approved' }
                : r
            )
          : prev.requirements,
      };
    });
    showToast('Answer saved — Readiness Gate updated. Click Re-analyze Answers to check for new gaps.');
  };

  const handleSkipDynamicQuestion = (questionId: string) => {
    setIntelligence((prev) => {
      if (!prev) return prev;
      // Never mark skipped items as confirmed or approved
      return {
        ...prev,
        questions: prev.questions.map((q) =>
          q.id === questionId
            ? { ...q, answer_status: 'skipped', user_answer: null }
            : q
        ),
      };
    });
    showToast('Question skipped — remains unresolved.');
  };

  const handleMarkDynamicQuestionUndecided = (questionId: string) => {
    setIntelligence((prev) => {
      if (!prev) return prev;
      const targetQ = prev.questions.find((q) => q.id === questionId);
      // Never mark undecided items as confirmed
      return {
        ...prev,
        questions: prev.questions.map((q) =>
          q.id === questionId
            ? { ...q, answer_status: 'undecided', user_answer: null }
            : q
        ),
        requirements: targetQ
          ? prev.requirements.map((r) =>
              r.id === targetQ.related_requirement_id
                ? {
                    ...r,
                    status: r.status === 'confirmed' ? 'unclear' : r.status,
                    approval_status: 'undecided',
                  }
                : r
            )
          : prev.requirements,
      };
    });
    showToast('Marked as Undecided — kept open in Readiness Gate.');
  };

  const handleReanalyzeAnswers = async () => {
    if (!intelligence) return;
    setIsReanalyzing(true);
    try {
      const updated = await reanalyzeAnswersWithServer({
        redactedText: intelligence.redactedText,
        questionLanguage,
        projectType: intelligence.projectType,
        projectDomain: intelligence.projectDomain,
        requirements: intelligence.requirements,
        questions: intelligence.questions,
      });
      setIntelligence(updated);
      showToast(
        updated.engineMode === 'ai'
          ? 'Re-analyzed with Gemini — updated requirements and open questions.'
          : 'Re-evaluated using rule-based fallback.'
      );
    } catch {
      showToast('Re-analysis failed — keeping your current answers intact.');
    } finally {
      setIsReanalyzing(false);
    }
  };

  const handleSelectHighlight = (id: string) => {
    setViewMode('evidence');
    setActiveHighlightId(id);
  };

  const handleCopyDraft = async (text: string, modeLabel: string) => {
    const ok = await copyToClipboard(text);
    showToast(
      ok
        ? `Copied! (${modeLabel} draft)`
        : 'Copy failed — select and copy text from the draft box.'
    );
  };

  const handleCopyJson = async (jsonText: string) => {
    const ok = await copyToClipboard(jsonText);
    if (ok) {
      setJsonCopied(true);
      showToast('Copied! (Evidence-locked JSON spec)');
      window.setTimeout(() => setJsonCopied(false), 2000);
    } else {
      showToast('Copy failed — expand JSON below to copy manually.');
      setJsonExpanded(true);
    }
  };

  const handleDownloadJson = (jsonText: string) => {
    downloadTextFile(jsonText, 'veronica-spec.json', 'application/json');
    showToast('Downloaded veronica-spec.json.');
  };

  // Sticky Export Bar handlers
  const handleCopyFullBrief = async () => {
    if (!liveAnalysis || !triage || !resolvedBrief) return;
    const md = buildFullBriefMarkdown({
      analysis: liveAnalysis,
      triage,
      briefFields: resolvedBrief.fields,
      editCount: resolvedBrief.editCount,
      deliverables,
      formatMode,
    });
    const ok = await copyToClipboard(md);
    showToast(ok ? 'Copied! (Full Project Brief)' : 'Copy failed — please retry.');
  };

  const handleCopyClientQuestions = async () => {
    if (!liveAnalysis || !triage) return;
    const message = formatQuestionsMessage(
      triage.questions,
      formatMode,
      liveAnalysis.stage2Intent.domain,
      liveAnalysis.readiness.total
    );
    const label = formatMode === 'email' ? 'Standard Email' : 'WhatsApp-Ready';
    const ok = await copyToClipboard(message);
    showToast(ok ? `Copied! (${label} Questions)` : 'Copy failed — please retry.');
  };

  const handleCopyEarsJson = async () => {
    if (!liveAnalysis) return;
    const schema = buildPydanticDeliverablesSchema(
      deliverables,
      liveAnalysis.readiness.total
    );
    const ok = await copyToClipboard(JSON.stringify(schema, null, 2));
    showToast(ok ? 'Copied! (EARS JSON Schema)' : 'Copy failed — please retry.');
  };

  const handleDownloadMarkdown = () => {
    if (!liveAnalysis || !triage || !resolvedBrief) return;
    const md = buildFullBriefMarkdown({
      analysis: liveAnalysis,
      triage,
      briefFields: resolvedBrief.fields,
      editCount: resolvedBrief.editCount,
      deliverables,
      formatMode,
    });
    downloadTextFile(md, 'veronica-project-brief.md', 'text/markdown;charset=utf-8');
    showToast('Downloaded veronica-project-brief.md.');
  };

  const isAnalyzing = stageProgress >= 1 && stageProgress <= 4;

  return (
    <div className="flex min-h-screen flex-col bg-[#060D1F] text-[#F1F5F9]">
      <Header />

      <main
        className={`mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 ${
          liveAnalysis ? 'pb-12' : ''
        }`}
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start">
          <BriefInputPane
            rawBrief={rawBrief}
            onRawBriefChange={handleRawBriefChange}
            onSelectSample={handleSelectSample}
            piiRedactionEnabled={piiRedactionEnabled}
            onTogglePiiRedaction={handleTogglePii}
            piiPreview={piiPreview}
            analysis={liveAnalysis}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            activeHighlightId={activeHighlightId}
            onSelectHighlight={handleSelectHighlight}
            isAnalyzing={isAnalyzing}
            validationError={validationError}
            engineMode={intelligence?.engineMode ?? null}
            aiConfigured={health.aiConfigured}
            questionLanguage={questionLanguage}
            onQuestionLanguageChange={setQuestionLanguage}
            onAnalyze={handleAnalyze}
            onClearAll={handleClearAll}
          />

          <VerificationResultsPane
            stageProgress={stageProgress}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            simTimeline={simTimeline}
            onSelectSimTimeline={setSimTimeline}
            simManualUrgency={simManualUrgency}
            onSimManualUrgencyChange={setSimManualUrgency}
            lastInsertedTimeline={lastInsertedTimeline}
            onInsertTimelineIntoBrief={handleInsertTimelineIntoBrief}
            followUpText={followUpText}
            onFollowUpTextChange={setFollowUpText}
            loggedClauseKeys={loggedClauseKeys}
            onLogTripwireAddOn={handleLogTripwireAddOn}
            analysis={liveAnalysis}
            triage={triage}
            answers={answers}
            formatMode={formatMode}
            onFormatModeChange={setFormatMode}
            editableBriefFields={resolvedBrief?.fields ?? null}
            editedBriefKeys={resolvedBrief?.editedKeys ?? []}
            briefEditCount={resolvedBrief?.editCount ?? 0}
            onBriefFieldChange={handleBriefFieldChange}
            onResetBriefToAnalyzed={handleResetBriefToAnalyzed}
            deliverables={deliverables}
            onToggleDeliverableComplete={handleToggleDeliverableComplete}
            onUpdateDeliverable={handleUpdateDeliverable}
            onDeleteDeliverable={handleDeleteDeliverable}
            onAddDeliverable={handleAddDeliverable}
            activeHighlightId={activeHighlightId}
            onSelectHighlight={handleSelectHighlight}
            onAnswerChange={handleAnswerChange}
            onResetAnswers={handleResetAnswers}
            onCopyDraft={handleCopyDraft}
            jsonExpanded={jsonExpanded}
            onToggleJsonExpanded={() => setJsonExpanded((prev) => !prev)}
            jsonCopied={jsonCopied}
            onCopyJson={handleCopyJson}
            onDownloadJson={handleDownloadJson}
            onQuickLoadVague={() => handleQuickSampleAndAnalyze('vague-english')}
            onQuickLoadDetailed={() => handleQuickSampleAndAnalyze('detailed-brief')}
            intelligence={intelligence}
            aiRecommendedStatus={liveGateResult?.aiRecommendedStatus}
            blockingFoundationalNames={liveGateResult?.blockingFoundationalNames}
            isReanalyzing={isReanalyzing}
            onOverrideProjectMeta={handleOverrideProjectMeta}
            onUpdateDynamicRequirement={handleUpdateDynamicRequirement}
            onAddCustomRequirement={handleAddCustomRequirement}
            onAnswerDynamicQuestion={handleAnswerDynamicQuestion}
            onSkipDynamicQuestion={handleSkipDynamicQuestion}
            onMarkDynamicQuestionUndecided={handleMarkDynamicQuestionUndecided}
            onReanalyzeAnswers={handleReanalyzeAnswers}
          />
        </div>
      </main>

      <footer
        className={`border-t border-[#1E3A5F] bg-[#060D1F] ${
          liveAnalysis ? 'pb-20 sm:pb-16' : ''
        }`}
      >
        <div className="mx-auto max-w-[1440px] px-4 py-4 text-center text-xs leading-relaxed text-[#94A3B8] sm:px-6 lg:px-8">
          Veronica — Evidence-Locked Requirements Verifier | Team Six Spartans (Vishwajeet Suryawanshi, Ankita Pawar, Chandrakant Khaire, Kartik Gawate, Bhavesh Shelke) | CodeWarriors India 2026 | Clarify. Align. Build.
        </div>
      </footer>

      {/* Bottom Sticky 1-Click Copy & Export Bar */}
      {liveAnalysis && (
        <StickyExportBar
          formatMode={formatMode}
          readinessTotal={liveAnalysis.readiness.total}
          onCopyFullBrief={handleCopyFullBrief}
          onCopyClientQuestions={handleCopyClientQuestions}
          onCopyEarsJson={handleCopyEarsJson}
          onDownloadMarkdown={handleDownloadMarkdown}
          onOpenBuilderEmail={() => setBuilderEmailOpen(true)}
        />
      )}

      {/* Builder Email Handoff Drawer */}
      {liveAnalysis && (
        <BuilderEmailDrawer
          open={builderEmailOpen}
          onClose={() => setBuilderEmailOpen(false)}
          health={health}
          analysis={liveAnalysis}
          intelligence={intelligence}
          triage={triage}
          briefFields={resolvedBrief?.fields ?? null}
          deliverables={deliverables}
          blockingFoundationalNames={liveGateResult?.blockingFoundationalNames ?? []}
          rawBrief={rawBrief}
          receipts={deliveryReceipts}
          onReceiptAdded={(entry) =>
            setDeliveryReceipts((prev) => [entry, ...prev])
          }
          onToast={showToast}
        />
      )}

      {/* Toast Notification (positioned cleanly above sticky bar when visible) */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`fixed right-5 z-50 flex max-w-sm items-center gap-2.5 rounded-lg border px-4 py-3 text-xs font-medium shadow-lg ${
            liveAnalysis ? 'bottom-20 sm:bottom-16' : 'bottom-5'
          } ${
            toast.message.startsWith('Copied!')
              ? 'border-[#10B981]/50 bg-[#0F1D3D] text-[#ECFDF5]'
              : 'border-[#1E3A5F] bg-[#0F1D3D] text-[#F1F5F9]'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
          <span className="leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="ml-1 shrink-0 text-[#94A3B8] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
