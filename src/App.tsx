import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { analyzeBrief } from './analyzer';
import { copyToClipboard, downloadTextFile } from './clipboard';
import { BriefInputPane } from './components/BriefInputPane';
import { BuilderEmailDrawer } from './components/BuilderEmailDrawer';
import { ClientSignoffModal } from './components/ClientSignoffModal';
import { Header } from './components/Header';
import { HelplineDrawer, type HelplineViewContext } from './components/HelplineDrawer';
import { HomePage } from './components/HomePage';
import { MobileBottomNav } from './components/MobileBottomNav';
import { NotFoundPage } from './components/NotFoundPage';
import { PrintableBriefView, type PrintableBriefData } from './components/PrintableBriefView';
import { SavedBriefsDrawer } from './components/SavedBriefsDrawer';
import {
  SendToToolsDrawer,
  type IncomingWhatsAppDraft,
} from './components/SendToToolsDrawer';
import { StickyExportBar } from './components/StickyExportBar';
import { TokenLedgerDrawer } from './components/TokenLedgerDrawer';
import { VersionHistoryModal } from './components/VersionHistoryModal';
import {
  navigateTo,
  resolveAppRoute,
  routeToPath,
  type ResolvedRoute,
} from './router';
import {
  VerificationResultsPane,
  type WorkspaceTab,
} from './components/VerificationResultsPane';
import {
  TIMELINE_REALITIES,
  type SimulatorTimelineKey,
} from './gapSimulator';
import { redactPii, tokenizePiiForVault } from './piiRedactor';
import { buildUnifiedOpenQuestions, splitDeliverablesCoreVsLater } from './openQuestions';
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
import {
  buildSignoffUrls,
  createClientSignoff,
  fetchClientSignoff,
  revokeClientSignoff,
  type ClientSignoffRecord,
} from './signoffStore';
import {
  findMissingIndustryPatterns,
  resolveFieldSpecialization,
  SEED_TOKENS,
  type TokenLedgerEntry,
  type TokenPriority,
} from './tokenGuardShared';
import {
  ensureSilentAnonIdentity,
  loadTokenLedger,
  recordTokenVote,
  type ActorIdentity,
} from './tokenLedgerStore';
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
import {
  buildWorkspaceResumeUrl,
  deletePiiVaultEntry,
  deleteSavedBriefDpdp,
  duplicateSavedBrief,
  getInitialStorageMode,
  getOrCreateWorkspaceId,
  listSavedBriefs,
  loadBriefVersions,
  saveBriefSnapshot,
  storePiiVaultMappings,
  type BriefVersionSnapshot,
  type PiiVaultMetadata,
  type SavedBriefMeta,
  type SnapshotAction,
  type StorageMode,
  type TripwireLogEntry,
} from './workspaceStore';

interface ToastState {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export default function App() {
  // Active workspace state (briefs save to Cloud Firestore or local browser storage only on explicit actions)
  const [rawBrief, setRawBrief] = useState<string>('');
  const [piiRedactionEnabled, setPiiRedactionEnabled] = useState<boolean>(true);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [formatMode, setFormatMode] = useState<'email' | 'whatsapp'>('email');
  const [briefEdits, setBriefEdits] = useState<BriefEditMap>({});
  const [deliverables, setDeliverables] = useState<EditableDeliverable[]>([]);
  const [route, setRoute] = useState<ResolvedRoute>(() => resolveAppRoute());
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => {
    const initial = resolveAppRoute();
    if (initial.page === 'simulator') return 'simulator';
    if (initial.page === 'tripwire') return 'tripwire';
    return 'analysis';
  });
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
    ok: false,
    hasGeminiKey: false,
    hasResendKey: false,
    hasSmtp: false,
    hasFirebaseConfig: false,
    aiConfigured: false,
    emailProviderConfigured: false,
    emailProviderName: 'none',
    defaultBuilderEmailMasked: null,
    model: 'gemini-3.5-flash-lite',
  });
  const [questionLanguage, setQuestionLanguage] = useState<string>(
    'Match Input Language'
  );
  const [intelligence, setIntelligence] =
    useState<ProjectIntelligenceResult | null>(null);
  const [isReanalyzing, setIsReanalyzing] = useState<boolean>(false);
  const [builderEmailOpen, setBuilderEmailOpen] = useState<boolean>(false);
  const [deliveryReceipts, setDeliveryReceipts] = useState<DeliveryReceiptEntry[]>([]);

  // Zero-login workspace persistence (Firestore + Local Session Mode fallback) & PII vault
  const [workspaceId] = useState<string>(() => getOrCreateWorkspaceId());
  const [storageMode, setStorageMode] = useState<StorageMode>(() => getInitialStorageMode());
  const [storageNotice, setStorageNotice] = useState<string | null>(null);
  const [savedBriefs, setSavedBriefs] = useState<SavedBriefMeta[]>([]);
  const [isLoadingBriefs, setIsLoadingBriefs] = useState<boolean>(false);
  const [savedBriefsOpen, setSavedBriefsOpen] = useState<boolean>(false);
  const [activeBriefMeta, setActiveBriefMeta] = useState<SavedBriefMeta | null>(null);
  const [briefVersions, setBriefVersions] = useState<BriefVersionSnapshot[]>([]);
  const [isLoadingVersions, setIsLoadingVersions] = useState<boolean>(false);
  const [versionModalOpen, setVersionModalOpen] = useState<boolean>(false);
  const [isPersistenceBusy, setIsPersistenceBusy] = useState<boolean>(false);
  const [tripwireLogs, setTripwireLogs] = useState<TripwireLogEntry[]>([]);
  const [piiVaultEnabled, setPiiVaultEnabled] = useState<boolean>(false);
  const [activeVault, setActiveVault] = useState<PiiVaultMetadata | null>(null);

  // Shareable SHA-256 Client Sign-Off & Guided Helpline state
  const [helplineOpen, setHelplineOpen] = useState<boolean>(false);
  const [signoffModalOpen, setSignoffModalOpen] = useState<boolean>(false);
  const [activeSignoff, setActiveSignoff] = useState<ClientSignoffRecord | null>(null);
  const [signoffStorageMode, setSignoffStorageMode] = useState<StorageMode>('firestore');
  const [signoffNotice, setSignoffNotice] = useState<string | null>(null);
  const [isSignoffBusy, setIsSignoffBusy] = useState<boolean>(false);

  // Branded PDF Export & Send-to-Tools Drawer state
  const [sendToToolsOpen, setSendToToolsOpen] = useState<boolean>(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);

  // Two-level Field → Specialization Weighted Token Ledger (zero-login silent anon auth)
  const [tokenLedgerOpen, setTokenLedgerOpen] = useState<boolean>(false);
  const [tokenEntries, setTokenEntries] = useState<TokenLedgerEntry[]>(() => SEED_TOKENS);
  const [tokenStorageMode, setTokenStorageMode] = useState<StorageMode>('local');
  const [anonIdentity, setAnonIdentity] = useState<ActorIdentity | null>(null);
  const [ledgerField, setLedgerField] = useState<string>('Web Development');
  const [ledgerSpec, setLedgerSpec] = useState<string>('Cafe / Restaurant');
  const [isTokenVoteBusy, setIsTokenVoteBusy] = useState<boolean>(false);

  const timersRef = useRef<number[]>([]);
  const toastTimerRef = useRef<number | null>(null);
  const customDeliverableSeqRef = useRef<number>(1);
  const customReqSeqRef = useRef<number>(1);
  const analysisRunIdRef = useRef<number>(0);
  const persistenceInFlightRef = useRef<boolean>(false);

  const resumeUrl = useMemo(() => buildWorkspaceResumeUrl(workspaceId), [workspaceId]);

  const handleNavigate = useCallback((path: string) => {
    setSavedBriefsOpen(false);
    setTokenLedgerOpen(false);
    setHelplineOpen(false);
    navigateTo(path);
  }, []);

  const handleWorkspaceTabChange = useCallback((tab: WorkspaceTab) => {
    setActiveTab(tab);
    const targetPage =
      tab === 'simulator' ? 'simulator' : tab === 'tripwire' ? 'tripwire' : 'workspace';
    navigateTo(routeToPath(targetPage));
  }, []);

  useEffect(() => {
    const syncRoute = () => {
      const next = resolveAppRoute();
      setRoute(next);
      if (next.page === 'simulator') setActiveTab('simulator');
      else if (next.page === 'tripwire') setActiveTab('tripwire');
      else if (next.page === 'workspace') setActiveTab('analysis');
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchHealthStatus()
      .then((status) => {
        if (active) setHealth(status);
      })
      .catch(() => {
        // Fallback default health state stays active
      });

    setIsLoadingBriefs(true);
    listSavedBriefs(workspaceId)
      .then((res) => {
        if (!active) return;
        setSavedBriefs(res.data);
        setStorageMode(res.storageMode);
        setStorageNotice(res.notice ?? null);
      })
      .catch(() => {
        if (!active) return;
        setStorageMode('local');
        setStorageNotice('Cloud sync unavailable — showing Local Session Mode.');
      })
      .finally(() => {
        if (active) setIsLoadingBriefs(false);
      });

    // Silently initialize Firebase Anonymous Auth + load Token Ledger (zero login UI)
    ensureSilentAnonIdentity()
      .then((id) => {
        if (active) setAnonIdentity(id);
      })
      .catch(() => {});

    loadTokenLedger()
      .then((res) => {
        if (!active) return;
        setTokenEntries(res.entries);
        setTokenStorageMode(res.storageMode);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [workspaceId]);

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

  const showToast = useCallback(
    (message: string, action?: { label: string; onClick: () => void }) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({
        id: Date.now(),
        message,
        actionLabel: action?.label,
        onAction: action?.onClick,
      });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, action ? 7000 : 3200);
    },
    []
  );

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

  // Keep Readiness Gate dynamically synchronized with Step 1, Step 2 answers, Step 3 edits, AND Hard Blocker rules.
  // GUARANTEE: `total` always equals the exact sum of the 6 `breakdown` bars, and `READY` is never shown while
  // budget, deadline, or any foundational/critical item remains unresolved or undecided.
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

    const sumTotal = Math.min(
      100,
      editedReadiness.breakdown.reduce((acc, item) => acc + item.score, 0)
    );
    const exactBase = { ...editedReadiness, total: sumTotal };

    const gated =
      intelligence && intelligence.requirements.length > 0
        ? applyContextualGateToReadiness(exactBase, intelligence.requirements)
        : {
            ...exactBase,
            aiRecommendedStatus: exactBase.zone,
            blockingFoundationalNames: [] as string[],
          };

    const budgetOpen =
      !resolvedBrief ||
      /^(|to be confirmed|tbc|tbd|tba|undecided|not decided|not sure)$/i.test(
        resolvedBrief.fields.budget.trim()
      ) ||
      /to be confirmed|undecided|decide later/i.test(resolvedBrief.fields.budget);
    const deadlineOpen =
      !resolvedBrief ||
      /^(|to be confirmed|tbc|tbd|tba|undecided|not decided|not sure)$/i.test(
        resolvedBrief.fields.timelineDeadline.trim()
      ) ||
      /to be confirmed|undecided|decide later/i.test(resolvedBrief.fields.timelineDeadline);

    const extraBlockers: string[] = [];
    if (budgetOpen && !gated.blockingFoundationalNames.some((n) => /budget/i.test(n))) {
      extraBlockers.push('Budget');
    }
    if (deadlineOpen && !gated.blockingFoundationalNames.some((n) => /deadline|timeline/i.test(n))) {
      extraBlockers.push('Deadline');
    }
    const allBlockers = [...gated.blockingFoundationalNames, ...extraBlockers];

    if (gated.zone === 'READY' && (allBlockers.length > 0 || triage.activeMissingPills.length > 0)) {
      const blockerCount = Math.max(allBlockers.length, triage.activeMissingPills.length);
      return {
        ...gated,
        zone: 'CAUTION' as const,
        aiRecommendedStatus: 'CAUTION' as const,
        gateLabel: `CAUTION — Blocked from READY (${blockerCount} core item${blockerCount === 1 ? '' : 's'} undecided)`,
        blockingFoundationalNames: allBlockers,
      };
    }

    return {
      ...gated,
      blockingFoundationalNames: allBlockers,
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

  // Match analyzed brief to Field → Specialization & surface missing active industry patterns (Suggested only)
  const matchedTaxonomy = useMemo(() => {
    if (!liveAnalysis) {
      return {
        field: 'Web Development',
        specialization: 'Cafe / Restaurant',
        isDynamic: false,
      };
    }
    return resolveFieldSpecialization(
      intelligence?.projectType || liveAnalysis.stage2Intent.domain,
      intelligence?.projectDomain || liveAnalysis.stage2Intent.domain,
      liveAnalysis.analyzedText
    );
  }, [intelligence, liveAnalysis]);

  const suggestedPatterns = useMemo(() => {
    if (!liveAnalysis) return [];
    const confirmedLabels = intelligence
      ? intelligence.requirements
          .filter((r) => r.status === 'confirmed' && r.approval_status !== 'rejected')
          .map((r) => `${r.name} ${r.description}`)
      : (triage?.confirmedItems ?? []).map((i) => `${i.title} ${i.detail}`);
    return findMissingIndustryPatterns(
      tokenEntries,
      matchedTaxonomy.field,
      matchedTaxonomy.specialization,
      liveAnalysis.analyzedText,
      confirmedLabels
    );
  }, [intelligence, liveAnalysis, matchedTaxonomy, tokenEntries, triage]);

  useEffect(() => {
    if (!liveAnalysis) return;
    setLedgerField(matchedTaxonomy.field);
    setLedgerSpec(matchedTaxonomy.specialization);
  }, [liveAnalysis, matchedTaxonomy.field, matchedTaxonomy.specialization]);

  const handleTokenVote = async (params: {
    field: string;
    specialization: string;
    label: string;
    description?: string;
    voteAction: 'confirm' | 'reject';
    priorityVote: TokenPriority;
  }) => {
    if (isTokenVoteBusy) return;
    setIsTokenVoteBusy(true);
    try {
      const res = await recordTokenVote({
        entries: tokenEntries,
        field: params.field,
        specialization: params.specialization,
        label: params.label,
        description: params.description,
        voteAction: params.voteAction,
        priorityVote: params.priorityVote,
        tier: 'tier1_anon',
      });
      setTokenStorageMode(res.storageMode);
      if (res.updatedEntry) {
        setTokenEntries((prev) => {
          const rest = prev.filter((e) => e.tokenId !== res.updatedEntry!.tokenId);
          return [res.updatedEntry!, ...rest];
        });
      }
      showToast(res.message);
    } finally {
      setIsTokenVoteBusy(false);
    }
  };

  const persistExplicitSnapshot = useCallback(
    async (params: {
      action: SnapshotAction;
      changeNote: string;
      analysisOverride?: AnalysisResult;
      intelligenceOverride?: ProjectIntelligenceResult | null;
      briefFieldsOverride?: ReturnType<typeof buildBaseBriefFields>;
      deliverablesOverride?: EditableDeliverable[];
      answersOverride?: Record<string, string>;
      tripwireLogsOverride?: TripwireLogEntry[];
      vaultIdOverride?: string | null;
      targetBriefMeta?: SavedBriefMeta | null;
      isLockAction?: boolean;
      isEscalateAction?: boolean;
      silentToast?: boolean;
    }) => {
      if (persistenceInFlightRef.current) return null;
      const effAnalysis = params.analysisOverride ?? liveAnalysis;
      if (!effAnalysis) return null;
      const effTriage = buildTriageSnapshot(
        effAnalysis,
        params.answersOverride ?? answers
      );
      const effFields =
        params.briefFieldsOverride ??
        (resolvedBrief?.fields && !params.analysisOverride
          ? resolvedBrief.fields
          : buildBaseBriefFields(effAnalysis, effTriage));
      const effIntel = params.intelligenceOverride ?? intelligence;
      const effDeliverables = params.deliverablesOverride ?? deliverables;
      const effAnswers = params.answersOverride ?? answers;
      const effTripwire = params.tripwireLogsOverride ?? tripwireLogs;
      const effVaultId =
        params.vaultIdOverride !== undefined
          ? params.vaultIdOverride
          : activeVault?.vaultId ?? null;
      const effMeta =
        params.targetBriefMeta !== undefined ? params.targetBriefMeta : activeBriefMeta;

      const projectTitle =
        effFields.projectTitle && effFields.projectTitle !== 'To be confirmed'
          ? effFields.projectTitle
          : effIntel?.projectType || `${effAnalysis.stage2Intent.domain} Project`;

      persistenceInFlightRef.current = true;
      setIsPersistenceBusy(true);
      try {
        const res = await saveBriefSnapshot({
          workspaceId,
          briefId: effMeta?.briefId ?? null,
          existingBrief: effMeta,
          action: params.action,
          changeNote: params.changeNote,
          title: projectTitle,
          projectType: effIntel?.projectType || effAnalysis.stage2Intent.domain,
          language: effIntel?.detectedLanguage || effAnalysis.stage1Language.language,
          questionLanguage,
          readinessScore: effAnalysis.readiness.total,
          zone: effAnalysis.readiness.zone,
          redactedBriefText: effAnalysis.analyzedText,
          canonicalBrief: effFields,
          deliverables: effDeliverables,
          answers: effAnswers,
          tripwireLogs: effTripwire,
          vaultId: effVaultId,
          isLockAction: params.isLockAction,
          isEscalateAction: params.isEscalateAction,
        });

        setActiveBriefMeta(res.data.brief);
        setStorageMode(res.storageMode);
        setStorageNotice(res.notice ?? null);
        setSavedBriefs((prev) => {
          const rest = prev.filter((b) => b.briefId !== res.data.brief.briefId);
          return [res.data.brief, ...rest];
        });
        setBriefVersions((prev) => {
          const rest = prev.filter((v) => v.versionId !== res.data.version.versionId);
          return [res.data.version, ...rest].sort(
            (a, b) => b.versionNumber - a.versionNumber
          );
        });

        if (!params.silentToast) {
          showToast(
            res.storageMode === 'firestore'
              ? `Saved v${res.data.version.versionNumber} to Cloud (${params.action.replace('_', ' ')}).`
              : `Saved v${res.data.version.versionNumber} in Local Session Mode.`
          );
        }
        return res.data;
      } catch {
        if (!params.silentToast) {
          showToast('Unable to save snapshot right now — your workspace remains intact.');
        }
        return null;
      } finally {
        persistenceInFlightRef.current = false;
        setIsPersistenceBusy(false);
      }
    },
    [
      activeBriefMeta,
      activeVault,
      answers,
      deliverables,
      intelligence,
      liveAnalysis,
      questionLanguage,
      resolvedBrief,
      showToast,
      tripwireLogs,
      workspaceId,
    ]
  );

  const runAnalysisPipeline = useCallback(
    (inputText: string, useRedaction: boolean, preferredQuestionLang?: string) => {
      const trimmed = inputText.trim();
      if (!trimmed) {
        setValidationError('Paste a client project brief or select a sample first.');
        return;
      }
      if (trimmed.length > 20000) {
        setValidationError(
          'This brief exceeds the 20,000-character limit. Please shorten it and try again.'
        );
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
      setTripwireLogs([]);
      setActiveVault(null);
      setActiveBriefMeta(null);
      setBriefVersions([]);
      setActiveSignoff(null);
      setSignoffNotice(null);
      setActiveTab('analysis');
      setJsonCopied(false);
      setAnalysis(null);
      setStageProgress(1);

      const effectiveLang = preferredQuestionLang ?? questionLanguage;
      const runId = analysisRunIdRef.current;

      // Optional tokenized 24h encrypted PII recovery map (runs BEFORE Gemini or Firestore)
      const tokenized =
        useRedaction && piiVaultEnabled ? tokenizePiiForVault(trimmed) : null;
      const safeTextForServer =
        tokenized && tokenized.totalTokenized > 0 ? tokenized.tokenizedText : trimmed;
      const vaultPromise: Promise<PiiVaultMetadata | null> =
        tokenized && tokenized.totalTokenized > 0
          ? storePiiVaultMappings(workspaceId, tokenized.mappings).catch(() => null)
          : Promise.resolve(null);

      // Kick off real server-side AI analysis using ONLY redacted/tokenized text
      const intelPromise = analyzeProjectWithServer({
        text: safeTextForServer,
        piiRedactionEnabled: tokenized && tokenized.totalTokenized > 0 ? false : useRedaction,
        questionLanguage: effectiveLang,
      }).catch(() =>
        buildFallbackIntelligence(
          useRedaction ? safeTextForServer : trimmed,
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
            const localSourceText =
              tokenized && tokenized.totalTokenized > 0 ? tokenized.tokenizedText : trimmed;
            const localRedactionFlag =
              tokenized && tokenized.totalTokenized > 0 ? false : useRedaction;
            const result = analyzeBrief(localSourceText, localRedactionFlag, {});
            if (tokenized && tokenized.totalTokenized > 0) {
              result.piiApplied = true;
              result.piiSummary = {
                totalMasked: tokenized.totalTokenized,
                counts: tokenized.counts,
              };
            }
            const [intelResult, storedVault] = await Promise.all([intelPromise, vaultPromise]);
            if (analysisRunIdRef.current !== runId) return;
            const seededDeliverables = seedDeliverablesFromAnalysis(result);
            setAnalysis(result);
            setIntelligence(intelResult);
            setDeliverables(seededDeliverables);
            setActiveVault(storedVault);
            setStageProgress(5);
            setViewMode('evidence');

            // Explicit Analyze action saves initial v1 snapshot (never auto-saved on keystrokes)
            void persistExplicitSnapshot({
              action: 'analyze',
              changeNote: 'Initial analyzed brief snapshot',
              analysisOverride: result,
              intelligenceOverride: intelResult,
              deliverablesOverride: seededDeliverables,
              answersOverride: {},
              tripwireLogsOverride: [],
              vaultIdOverride: storedVault?.vaultId ?? null,
              targetBriefMeta: null,
              silentToast: true,
            });
          } catch {
            if (analysisRunIdRef.current !== runId) return;
            setStageProgress(0);
            setValidationError('Unable to complete analysis. Please try again.');
          }
        })();
      }, 780);

      timersRef.current = [t2, t3, t4, tDone];
    },
    [clearScheduledTimers, piiVaultEnabled, persistExplicitSnapshot, questionLanguage, workspaceId]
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
    setActiveTab('analysis');
    handleNavigate('/verify');
    runAnalysisPipeline(sample.text, piiRedactionEnabled);
  };

  const handleQuickVerifyText = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setRawBrief(trimmed);
    setActiveTab('analysis');
    handleNavigate('/verify');
    runAnalysisPipeline(trimmed, piiRedactionEnabled);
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
    setTripwireLogs((prev) => [
      ...prev,
      {
        clauseKey: match.clauseKey,
        category: match.category,
        clause: match.clause,
        loggedAtIso: new Date().toISOString(),
      },
    ]);
    showToast(`Logged "${match.clause}" as an Add-on Deliverable.`);
  };

  const handleSaveSnapshot = () => {
    void persistExplicitSnapshot({
      action: 'snapshot',
      changeNote:
        resolvedBrief && resolvedBrief.editCount > 0
          ? `Manual snapshot (${resolvedBrief.editCount} brief edit${resolvedBrief.editCount === 1 ? '' : 's'})`
          : 'Manual snapshot saved',
    });
  };

  const handleSignOffLock = () => {
    void persistExplicitSnapshot({
      action: 'sign_off_lock',
      changeNote: 'Brief signed off and locked as immutable milestone',
      isLockAction: true,
    });
  };

  const handleCreateClientSignoff = async (notifyBuilderOnDecision: boolean) => {
    if (!liveAnalysis || !resolvedBrief || isSignoffBusy) return;
    setIsSignoffBusy(true);
    setSignoffNotice(null);
    try {
      const briefId = activeBriefMeta?.briefId || `draft-${Date.now()}`;
      const projectTitle =
        resolvedBrief.fields.projectTitle &&
        resolvedBrief.fields.projectTitle !== 'To be confirmed'
          ? resolvedBrief.fields.projectTitle
          : intelligence?.projectType || `${liveAnalysis.stage2Intent.domain} Project`;

      const confirmedRequirements = intelligence
        ? intelligence.requirements
            .filter((r) => r.approval_status !== 'rejected' && r.status === 'confirmed')
            .map((r) => `${r.name}: ${r.description}`)
        : (triage?.confirmedItems ?? []).map((i) => `${i.title}: ${i.detail}`);

      const criticalQuestions = buildUnifiedOpenQuestions({
        intelligence,
        triage,
        answers,
      }).map((q) => ({
        id: q.id,
        question: q.question,
        whyItMatters: q.whyItMatters || '',
        priority: q.priority,
        options: q.options || [],
      }));

      const res = await createClientSignoff({
        workspaceId,
        briefId,
        projectTitle,
        projectType: intelligence?.projectType || liveAnalysis.stage2Intent.domain,
        redactedOriginalQuote: liveAnalysis.analyzedText,
        confirmedRequirements,
        excludedScope: resolvedBrief.fields.outOfScope || 'To be confirmed',
        timeline: resolvedBrief.fields.timelineDeadline || 'To be confirmed',
        budget: resolvedBrief.fields.budget || 'To be confirmed',
        deliverables,
        criticalQuestions,
        notifyBuilderOnDecision,
      });

      setActiveSignoff(res.record);
      setSignoffStorageMode(res.storageMode);
      setSignoffNotice(res.notice ?? null);
      showToast(
        res.storageMode === 'firestore'
          ? 'Client Sign-Off link created & SHA-256 sealed.'
          : 'Sign-Off link created in Local Preview Only mode.'
      );
    } catch {
      setSignoffNotice('Unable to create sign-off link right now. Please try again.');
    } finally {
      setIsSignoffBusy(false);
    }
  };

  const handleSyncClientSignoffStatus = async () => {
    if (!activeSignoff || isSignoffBusy) return;
    setIsSignoffBusy(true);
    try {
      const res = await fetchClientSignoff(activeSignoff.token);
      if (!res.record) {
        setSignoffNotice('Could not find sign-off record.');
        return;
      }
      const prevStatus = activeSignoff.status;
      setActiveSignoff(res.record);
      setSignoffStorageMode(res.storageMode);
      if (res.record.status === 'approved' && prevStatus !== 'approved') {
        await persistExplicitSnapshot({
          action: 'client_signed_off',
          changeNote: `Client signed off (${res.record.clientName || 'Client'}) · SHA-256 ${res.record.sha256Hash.slice(0, 12)}…`,
          isLockAction: true,
        });
      } else {
        showToast(`Sign-off status synced: ${res.record.status.replace('_', ' ')}.`);
      }
    } catch {
      setSignoffNotice('Unable to sync status right now.');
    } finally {
      setIsSignoffBusy(false);
    }
  };

  const handleRevokeClientSignoff = async () => {
    if (!activeSignoff || isSignoffBusy) return;
    setIsSignoffBusy(true);
    try {
      const res = await revokeClientSignoff(activeSignoff);
      setActiveSignoff(res.record);
      setSignoffStorageMode(res.storageMode);
      showToast('Client Sign-Off link revoked.');
    } finally {
      setIsSignoffBusy(false);
    }
  };

  const handleOpenVersionHistory = async () => {
    setVersionModalOpen(true);
    if (!activeBriefMeta) return;
    setIsLoadingVersions(true);
    try {
      const res = await loadBriefVersions(workspaceId, activeBriefMeta.briefId);
      setBriefVersions(res.data);
      setStorageMode(res.storageMode);
      if (res.notice) setStorageNotice(res.notice);
    } finally {
      setIsLoadingVersions(false);
    }
  };

  const handleRestoreVersion = async (snapshot: BriefVersionSnapshot, note: string) => {
    const restoredAnalysis = analyzeBrief(
      snapshot.redactedBriefText || rawBrief || 'Project brief',
      false,
      snapshot.answers
    );
    setRawBrief(snapshot.redactedBriefText);
    setAnalysis(restoredAnalysis);
    setAnswers(snapshot.answers);
    setBriefEdits(snapshot.canonicalBrief);
    setDeliverables(snapshot.deliverables);
    setTripwireLogs(snapshot.tripwireLogs);
    setLoggedClauseKeys(snapshot.tripwireLogs.map((l) => l.clauseKey));
    setStageProgress(5);
    setViewMode('evidence');

    await persistExplicitSnapshot({
      action: 'restore',
      changeNote: note,
      analysisOverride: restoredAnalysis,
      briefFieldsOverride: snapshot.canonicalBrief,
      deliverablesOverride: snapshot.deliverables,
      answersOverride: snapshot.answers,
      tripwireLogsOverride: snapshot.tripwireLogs,
    });
  };

  const handleOpenSavedBrief = async (brief: SavedBriefMeta) => {
    setIsLoadingVersions(true);
    try {
      const res = await loadBriefVersions(workspaceId, brief.briefId);
      setStorageMode(res.storageMode);
      const latest = res.data[0];
      if (!latest) {
        showToast('No saved snapshots found for this brief.');
        return;
      }
      const restoredAnalysis = analyzeBrief(latest.redactedBriefText || 'Project brief', false, latest.answers);
      setRawBrief(latest.redactedBriefText);
      setAnalysis(restoredAnalysis);
      setAnswers(latest.answers);
      setBriefEdits(latest.canonicalBrief);
      setDeliverables(latest.deliverables);
      setTripwireLogs(latest.tripwireLogs);
      setLoggedClauseKeys(latest.tripwireLogs.map((l) => l.clauseKey));
      setQuestionLanguage(latest.questionLanguage || 'Match Input Language');
      setActiveBriefMeta(brief);
      setBriefVersions(res.data);
      setActiveVault(
        brief.vaultId
          ? {
              vaultId: brief.vaultId,
              tokenCount: 1,
              expiresAt: '',
              vaultMode: health.vaultMode === 'persistent' ? 'persistent' : 'ephemeral',
            }
          : null
      );
      setStageProgress(5);
      setViewMode('evidence');
      setSavedBriefsOpen(false);
      if (route.page === 'briefs' || route.page === 'home' || route.page === 'guide' || route.page === 'ledger' || route.page === 'not_found') {
        handleNavigate('/verify');
      }
      showToast(`Opened "${brief.title}" (v${latest.versionNumber}).`);
    } finally {
      setIsLoadingVersions(false);
    }
  };

  const handleDuplicateBrief = async (brief: SavedBriefMeta) => {
    if (persistenceInFlightRef.current) return;
    persistenceInFlightRef.current = true;
    setIsPersistenceBusy(true);
    try {
      const res = await duplicateSavedBrief(workspaceId, brief);
      setStorageMode(res.storageMode);
      setSavedBriefs((prev) => [res.data.brief, ...prev]);
      showToast(`Duplicated "${brief.title}".`);
    } catch {
      showToast('Unable to duplicate brief.');
    } finally {
      persistenceInFlightRef.current = false;
      setIsPersistenceBusy(false);
    }
  };

  const handleDeleteSavedBrief = async (brief: SavedBriefMeta) => {
    if (persistenceInFlightRef.current) return;
    persistenceInFlightRef.current = true;
    setIsPersistenceBusy(true);
    try {
      const res = await deleteSavedBriefDpdp(workspaceId, brief);
      setStorageMode(res.storageMode);
      setSavedBriefs((prev) => prev.filter((b) => b.briefId !== brief.briefId));
      if (activeBriefMeta?.briefId === brief.briefId) {
        setActiveBriefMeta(null);
        setBriefVersions([]);
        setActiveVault(null);
      }
      showToast(`Deleted "${brief.title}" (DPDP wipe complete).`);
    } catch {
      showToast('Delete failed — please retry.');
    } finally {
      persistenceInFlightRef.current = false;
      setIsPersistenceBusy(false);
    }
  };

  const handleClearAll = () => {
    if (activeVault?.vaultId) {
      void deletePiiVaultEntry(activeVault.vaultId, workspaceId).catch(() => {});
    }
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
    setTripwireLogs([]);
    setActiveVault(null);
    setActiveBriefMeta(null);
    setBriefVersions([]);
    setActiveSignoff(null);
    setSignoffNotice(null);
    setSignoffModalOpen(false);
    setVersionModalOpen(false);
    setStageProgress(0);
    setActiveHighlightId(null);
    setValidationError(null);
    setViewMode('edit');
    setJsonExpanded(false);
    setJsonCopied(false);
    setBuilderEmailOpen(false);
    setDeliveryReceipts([]);
    showToast('Brief & encrypted vault wiped (DPDP 1-click reset).');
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

  const syncDynamicAnswerToBriefAndTriage = (
    q: { related_requirement_id?: string | null; question_text: string } | undefined,
    value: string | null
  ) => {
    if (!q) return;
    const hint = `${q.related_requirement_id ?? ''} ${q.question_text}`.toLowerCase();
    const isBudget = /budget|बजेट|बजट|cost ceiling|खर्च/.test(hint);
    const isDeadline = /deadline|timeline|launch|week|date|तारीख|आठवडे|हफ्त|समय|लवकर|जल्दी|urgent/.test(hint);
    const isPages = /page|screen|पेज|स्क्रीन/.test(hint);
    const isUsers = /user|audience|customer|ग्राहक|वापरकर्त|यूज़र/.test(hint);
    const isOwner = /logo|copy|asset|content owner|मजकूर|कंटेंट/.test(hint);
    const isDod = /acceptance|done|sign-?off|handover|निकष|मानक/.test(hint);

    setAnswers((prev) => {
      const next = { ...prev };
      const apply = (k: string) => {
        if (value && value.trim()) {
          next[k] = value.trim();
        } else {
          delete next[k];
        }
      };
      if (isBudget) apply('triage-q-budget');
      if (isDeadline) apply('triage-q-deadline');
      if (isPages) apply('triage-q-pages-screens');
      if (isUsers) apply('triage-q-target-users');
      if (isOwner) apply('triage-q-content-owner');
      if (isDod) apply('triage-q-definition-of-done');
      return next;
    });

    if (isBudget || isDeadline || isPages || isUsers || isOwner || isDod) {
      setBriefEdits((prev) => {
        const next = { ...prev };
        if (isBudget) {
          if (value && value.trim()) next.budget = value.trim();
          else delete next.budget;
        }
        if (isDeadline) {
          if (value && value.trim()) next.timelineDeadline = value.trim();
          else delete next.timelineDeadline;
        }
        if (isUsers && value && value.trim()) next.targetUsers = value.trim();
        if (isOwner && value && value.trim()) next.contentOwner = value.trim();
        if (isDod && value && value.trim()) next.definitionOfDone = value.trim();
        return next;
      });
    }
  };

  const handleAnswerDynamicQuestion = (questionId: string, answer: string) => {
    const cleanAnswer = answer.trim();
    const targetQ = intelligence?.questions.find((q) => q.id === questionId);
    const isUndecided =
      /^(undecided|not decided|not sure|unsure|decide later|tbd|tbc|to be confirmed)$/i.test(
        cleanAnswer
      );

    if (isUndecided) {
      handleMarkDynamicQuestionUndecided(questionId);
      return;
    }

    setIntelligence((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        questions: prev.questions.map((q) =>
          q.id === questionId
            ? { ...q, answer_status: 'answered', user_answer: cleanAnswer }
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
    syncDynamicAnswerToBriefAndTriage(targetQ, cleanAnswer);
    showToast('Answer saved — score, brief, deadline & budget updated.');
  };

  const handleSkipDynamicQuestion = (questionId: string) => {
    const targetQ = intelligence?.questions.find((q) => q.id === questionId);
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
    syncDynamicAnswerToBriefAndTriage(targetQ, null);
    showToast('Question skipped — remains unresolved.');
  };

  const handleMarkDynamicQuestionUndecided = (questionId: string) => {
    const targetQ = intelligence?.questions.find((q) => q.id === questionId);
    setIntelligence((prev) => {
      if (!prev) return prev;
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
    syncDynamicAnswerToBriefAndTriage(targetQ, null);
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
          ? 'Re-analyzed with AI — updated requirements and open questions.'
          : 'AI was unavailable — all saved answers were kept. Click Retry anytime.'
      );
    } catch {
      showToast('AI could not finish — all your saved answers were kept. Click Retry to try again.');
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

  const printableBriefData = useMemo<PrintableBriefData | null>(() => {
    if (!liveAnalysis || !triage || !resolvedBrief) return null;
    const { coreDeliverables, laterRequests } = splitDeliverablesCoreVsLater(
      deliverables,
      tripwireLogs
    );
    const evidenceSpans = coreDeliverables
      .filter((d) => typeof d.char_start === 'number' && typeof d.char_end === 'number' && d.evidence_quote)
      .slice(0, 15)
      .map((d) => ({
        label: d.ears_type,
        quote: d.evidence_quote,
        char_start: d.char_start as number,
        char_end: d.char_end as number,
      }));
    const pendingQs = buildUnifiedOpenQuestions({
      intelligence,
      triage,
      answers,
    }).map((q) => ({ question: q.question, priority: q.priority }));
    return {
      projectTitle: resolvedBrief.fields.projectTitle || 'Untitled Project Brief',
      projectType: intelligence?.projectType || liveAnalysis.stage2Intent.domain || 'Project Spec',
      detectedLanguage:
        intelligence?.detectedLanguage || liveAnalysis.stage1Language.language || 'English',
      readinessScore: liveAnalysis.readiness.total,
      readinessZone: liveAnalysis.readiness.zone,
      timeline: resolvedBrief.fields.timelineDeadline || 'To be confirmed',
      budget: resolvedBrief.fields.budget || 'To be confirmed',
      redactedQuote: liveAnalysis.analyzedText,
      evidenceSpans,
      blockingItems: liveGateResult?.blockingFoundationalNames ?? [],
      confirmedItems: triage.confirmedItems.map((i) => `${i.title}: ${i.detail}`),
      unclearItems: triage.unclearItems.map((i) => `${i.title}: ${i.detail}`),
      missingItems: triage.missingItems.map((i) => `${i.title}: ${i.detail}`),
      deliverables: coreDeliverables.map((d) => ({
        ears_type: d.ears_type,
        priority: d.priority,
        statement: d.statement,
        status: d.status,
        scopeTag: 'Core' as const,
      })),
      laterRequests: laterRequests.map((l) => ({
        statement: l.statement,
        priority: l.priority,
        status: l.status,
      })),
      pendingQuestions: pendingQs,
      sha256Seal: activeSignoff?.isLocked ? activeSignoff.sha256Hash : null,
      clientSignoffName: activeSignoff?.isLocked ? activeSignoff.clientName : null,
      clientSignoffTimestamp: activeSignoff?.isLocked ? activeSignoff.decidedAtIso : null,
    };
  }, [liveAnalysis, triage, resolvedBrief, deliverables, tripwireLogs, answers, intelligence, liveGateResult, activeSignoff]);

  const handlePrintMultilingualPdf = () => {
    if (!printableBriefData) {
      showToast('Analyze a brief before printing.');
      return;
    }
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (!printableBriefData) {
      showToast('Analyze a brief before downloading a PDF.');
      return;
    }
    setIsDownloadingPdf(true);
    try {
      const res = await fetch('/api/export/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...printableBriefData,
          timestampIso: new Date().toISOString(),
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        if (data.requiresPrintView) {
          showToast(
            data.message ||
              'Complex script detected — opening Print / Multilingual PDF for crisp glyphs.',
            { label: 'Open Print View', onClick: () => window.print() }
          );
          return;
        }
        showToast(data.error || 'Could not generate PDF.');
        return;
      }
      if (!res.ok) {
        showToast(`PDF export failed (HTTP ${res.status}).`);
        return;
      }
      const normalizedHeader = res.headers.get('x-veronica-normalized-symbols');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${printableBriefData.projectTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'veronica-brief'}-veronica.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      if (normalizedHeader && normalizedHeader.includes('INR')) {
        showToast('Downloaded executive PDF (₹ shown as INR — use Print View for native ₹ glyph).', {
          label: 'Print View',
          onClick: () => window.print(),
        });
      } else {
        showToast('Downloaded executive A4 PDF.');
      }
    } catch {
      showToast('Network error while generating PDF.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleImportWhatsAppDrafts = useCallback(
    async (drafts: IncomingWhatsAppDraft[]) => {
      if (drafts.length === 0) return;
      let lastSavedBrief: SavedBriefMeta | null = null;
      for (const draft of drafts) {
        const parsed = analyzeBrief(draft.redactedText, false, {});
        const baseFields = buildBaseBriefFields(parsed, buildTriageSnapshot(parsed, {}));
        const seededDeliverables = seedDeliverablesFromAnalysis(parsed);
        const title = `${draft.senderLabel}: ${draft.projectType}`.slice(0, 120);
        const saveRes = await saveBriefSnapshot({
          workspaceId,
          briefId: null,
          existingBrief: null,
          action: 'analyze',
          changeNote: `Incoming WhatsApp draft (${draft.source === 'tester' ? 'Webhook Tester' : 'Meta Business'}, ${draft.senderHash})`,
          title,
          projectType: draft.projectType,
          language: draft.detectedLanguage,
          questionLanguage: 'Match Input Language',
          readinessScore: draft.readinessScore,
          zone: draft.readinessZone,
          redactedBriefText: draft.redactedText,
          canonicalBrief: { ...baseFields, projectTitle: title },
          deliverables: seededDeliverables,
          answers: {},
          tripwireLogs: [],
          vaultId: null,
        });
        setStorageMode(saveRes.storageMode);
        lastSavedBrief = saveRes.data.brief;
        setSavedBriefs((prev) => [
          saveRes.data.brief,
          ...prev.filter((b) => b.briefId !== saveRes.data.brief.briefId),
        ]);
      }
      if (lastSavedBrief) {
        const briefToOpen = lastSavedBrief;
        showToast(
          `Saved ${drafts.length} incoming WhatsApp draft${drafts.length > 1 ? 's' : ''} to Saved Briefs.`,
          {
            label: 'Open Incoming Draft',
            onClick: () => {
              setSendToToolsOpen(false);
              void handleOpenSavedBrief(briefToOpen);
            },
          }
        );
      }
    },
    [workspaceId, showToast]
  );

  const activeSignoffUrl = activeSignoff ? buildSignoffUrls(activeSignoff.token).pathUrl : null;
  const isAnalyzing = stageProgress >= 1 && stageProgress <= 4;
  const isWorkspaceRoute =
    route.page === 'workspace' || route.page === 'simulator' || route.page === 'tripwire';

  return (
    <>
      {printableBriefData && <PrintableBriefView data={printableBriefData} />}
      <div className="no-print flex min-h-screen flex-col bg-[#060D1F] text-[#F1F5F9]">
      <Header
        savedBriefs={savedBriefs}
        savedBriefsCount={savedBriefs.length}
        storageMode={storageMode}
        activePage={route.page}
        onNavigate={handleNavigate}
        onOpenSavedBrief={(brief) => void handleOpenSavedBrief(brief)}
        onSelectSample={handleQuickSampleAndAnalyze}
        onQuickVerifyText={handleQuickVerifyText}
      />

      <main
        className={`mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-8 ${
          liveAnalysis && isWorkspaceRoute ? 'pb-32 md:pb-16' : 'pb-24 md:pb-8'
        }`}
      >
        {route.page === 'home' && (
          <HomePage
            savedBriefs={savedBriefs}
            onNavigate={handleNavigate}
            onSelectSample={handleQuickSampleAndAnalyze}
            onOpenSavedBrief={(brief) => void handleOpenSavedBrief(brief)}
          />
        )}
        {route.page === 'briefs' && (
          <SavedBriefsDrawer
            open
            variant="page"
            onClose={() => handleNavigate('/')}
            workspaceId={workspaceId}
            resumeUrl={resumeUrl}
            storageMode={storageMode}
            storageNotice={storageNotice}
            briefs={savedBriefs}
            activeBriefId={activeBriefMeta?.briefId ?? null}
            hasActiveAnalysis={Boolean(liveAnalysis)}
            isBusy={isPersistenceBusy}
            isLoadingList={isLoadingBriefs}
            onSaveCurrent={handleSaveSnapshot}
            onOpenBrief={(brief) => void handleOpenSavedBrief(brief)}
            onDuplicateBrief={(brief) => void handleDuplicateBrief(brief)}
            onDeleteBrief={(brief) => void handleDeleteSavedBrief(brief)}
            onToast={showToast}
          />
        )}

        {route.page === 'ledger' && (
          <TokenLedgerDrawer
            open
            variant="page"
            onClose={() => handleNavigate('/')}
            entries={tokenEntries}
            storageMode={tokenStorageMode}
            identity={anonIdentity}
            selectedField={ledgerField}
            selectedSpecialization={ledgerSpec}
            onSelectPair={(field, specialization) => {
              setLedgerField(field);
              setLedgerSpec(specialization);
            }}
            isBusy={isTokenVoteBusy}
            onVote={handleTokenVote}
          />
        )}

        {route.page === 'guide' && (
          <HelplineDrawer
            open
            variant="page"
            onClose={() => handleNavigate('/')}
            workspaceId={workspaceId}
            currentView={(!liveAnalysis ? 'zero' : activeTab) as HelplineViewContext}
            briefTitle={
              activeBriefMeta?.title ||
              resolvedBrief?.fields.projectTitle ||
              undefined
            }
            readinessScore={liveAnalysis?.readiness.total}
            onToast={showToast}
          />
        )}

        {route.page === 'not_found' && (
          <NotFoundPage path={route.path} onNavigate={handleNavigate} />
        )}

        {isWorkspaceRoute && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start">
          <BriefInputPane
            rawBrief={rawBrief}
            onRawBriefChange={handleRawBriefChange}
            onSelectSample={handleSelectSample}
            piiRedactionEnabled={piiRedactionEnabled}
            onTogglePiiRedaction={handleTogglePii}
            piiVaultEnabled={piiVaultEnabled}
            onTogglePiiVault={() => setPiiVaultEnabled((prev) => !prev)}
            activeVault={activeVault}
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
            health={health}
            questionLanguage={questionLanguage}
            onQuestionLanguageChange={setQuestionLanguage}
            onAnalyze={handleAnalyze}
            onClearAll={handleClearAll}
          />

          <VerificationResultsPane
            stageProgress={stageProgress}
            activeTab={activeTab}
            onTabChange={handleWorkspaceTabChange}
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
            health={health}
            piiRedactionEnabled={piiRedactionEnabled}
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
            onRetryAi={handleReanalyzeAnswers}
            activeVersionNumber={activeBriefMeta?.latestVersion ?? null}
            isBriefLocked={Boolean(activeBriefMeta?.isLocked)}
            isPersistenceBusy={isPersistenceBusy}
            onSaveSnapshot={handleSaveSnapshot}
            onOpenVersionHistory={handleOpenVersionHistory}
            onSignOffLock={handleSignOffLock}
            signoffStatus={activeSignoff?.status ?? 'draft'}
            onOpenSignoffModal={() => setSignoffModalOpen(true)}
            industryField={matchedTaxonomy.field}
            industrySpecialization={matchedTaxonomy.specialization}
            industryIsDynamic={matchedTaxonomy.isDynamic}
            suggestedPatterns={suggestedPatterns}
            onOpenLedgerForPair={(field, specialization) => {
              setLedgerField(field);
              setLedgerSpec(specialization);
              setTokenLedgerOpen(true);
            }}
          />
        </div>
        )}
      </main>

      <footer
        className={`border-t border-[#1E3A5F] bg-[#0F1D3D] ${
          liveAnalysis && isWorkspaceRoute ? 'pb-36 md:pb-16' : 'pb-20 md:pb-0'
        }`}
      >
        <div className="mx-auto max-w-[1440px] px-4 py-4 text-center text-xs leading-relaxed text-[#94A3B8] sm:px-6 lg:px-8">
          Veronica — Evidence-Locked Requirements Verifier · Team Six Spartans (Vishwajeet Suryawanshi, Ankita Pawar, Chandrakant Khaire, Kartik Gawate, Bhavesh Shelke) · Clarify. Align. Build. · Zero login · Local/Cloud DPDP delete controls built in.
        </div>
      </footer>

      <MobileBottomNav
        activePage={route.page}
        savedBriefsCount={savedBriefs.length}
        onNavigate={handleNavigate}
      />

      {/* Bottom Sticky 1-Click Copy & Export Bar */}
      {liveAnalysis && isWorkspaceRoute && (
        <StickyExportBar
          formatMode={formatMode}
          readinessTotal={liveAnalysis.readiness.total}
          pdfBusy={isDownloadingPdf}
          onCopyFullBrief={handleCopyFullBrief}
          onCopyClientQuestions={handleCopyClientQuestions}
          onCopyEarsJson={handleCopyEarsJson}
          onDownloadMarkdown={handleDownloadMarkdown}
          onDownloadPdf={() => void handleDownloadPdf()}
          onPrintMultilingualPdf={handlePrintMultilingualPdf}
          onOpenSendToTools={() => setSendToToolsOpen(true)}
          onOpenBuilderEmail={() => setBuilderEmailOpen(true)}
          onOpenSignoffModal={() => setSignoffModalOpen(true)}
        />
      )}

      {/* Saved Briefs Slide-Over Drawer */}
      <SavedBriefsDrawer
        open={savedBriefsOpen}
        onClose={() => setSavedBriefsOpen(false)}
        workspaceId={workspaceId}
        resumeUrl={resumeUrl}
        storageMode={storageMode}
        storageNotice={storageNotice}
        briefs={savedBriefs}
        activeBriefId={activeBriefMeta?.briefId ?? null}
        hasActiveAnalysis={Boolean(liveAnalysis)}
        isBusy={isPersistenceBusy}
        isLoadingList={isLoadingBriefs}
        onSaveCurrent={handleSaveSnapshot}
        onOpenBrief={(brief) => void handleOpenSavedBrief(brief)}
        onDuplicateBrief={(brief) => void handleDuplicateBrief(brief)}
        onDeleteBrief={(brief) => void handleDeleteSavedBrief(brief)}
        onToast={showToast}
      />

      {/* Version History & Diff Modal */}
      <VersionHistoryModal
        open={versionModalOpen}
        onClose={() => setVersionModalOpen(false)}
        briefTitle={
          activeBriefMeta?.title ||
          resolvedBrief?.fields.projectTitle ||
          'Current Project Brief'
        }
        versions={briefVersions}
        storageMode={storageMode}
        isLoading={isLoadingVersions}
        isBusy={isPersistenceBusy}
        onRestoreAsNewVersion={(snapshot, note) =>
          void handleRestoreVersion(snapshot, note)
        }
      />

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
          answers={answers}
          receipts={deliveryReceipts}
          onReceiptAdded={(entry) =>
            setDeliveryReceipts((prev) => [entry, ...prev])
          }
          onToast={showToast}
          workspaceId={workspaceId}
          activeVault={activeVault}
          onEscalated={(note) => {
            void persistExplicitSnapshot({
              action: 'escalate',
              changeNote: note,
              isEscalateAction: true,
            });
          }}
          onOpenSignoffModal={() => {
            setBuilderEmailOpen(false);
            setSignoffModalOpen(true);
          }}
        />
      )}

      {/* Shareable SHA-256 Client Sign-Off Modal */}
      {liveAnalysis && (
        <ClientSignoffModal
          open={signoffModalOpen}
          onClose={() => setSignoffModalOpen(false)}
          briefTitle={
            activeBriefMeta?.title ||
            resolvedBrief?.fields.projectTitle ||
            'Current Project Brief'
          }
          activeSignoff={activeSignoff}
          storageMode={signoffStorageMode}
          notice={signoffNotice}
          isBusy={isSignoffBusy}
          onCreateLink={(notify) => void handleCreateClientSignoff(notify)}
          onSyncStatus={() => void handleSyncClientSignoffStatus()}
          onRevokeLink={() => void handleRevokeClientSignoff()}
          onToast={showToast}
        />
      )}

      {/* Guided Helpline & Escalation Drawer */}
      <HelplineDrawer
        open={helplineOpen}
        onClose={() => setHelplineOpen(false)}
        workspaceId={workspaceId}
        currentView={
          (!liveAnalysis ? 'zero' : activeTab) as HelplineViewContext
        }
        briefTitle={
          activeBriefMeta?.title ||
          resolvedBrief?.fields.projectTitle ||
          undefined
        }
        readinessScore={liveAnalysis?.readiness.total}
        onToast={showToast}
      />

      {/* Two-Level Field → Specialization Weighted Token Ledger Drawer */}
      <TokenLedgerDrawer
        open={tokenLedgerOpen}
        onClose={() => setTokenLedgerOpen(false)}
        entries={tokenEntries}
        storageMode={tokenStorageMode}
        identity={anonIdentity}
        selectedField={ledgerField}
        selectedSpecialization={ledgerSpec}
        onSelectPair={(field, specialization) => {
          setLedgerField(field);
          setLedgerSpec(specialization);
        }}
        isBusy={isTokenVoteBusy}
        onVote={handleTokenVote}
      />

      {/* Send to Tools Drawer (Jira, Trello, Notion, Webhook, WhatsApp & Webhook Tester) */}
      <SendToToolsDrawer
        open={sendToToolsOpen}
        onClose={() => setSendToToolsOpen(false)}
        workspaceId={workspaceId}
        health={health}
        projectTitle={
          activeBriefMeta?.title ||
          resolvedBrief?.fields.projectTitle ||
          'Veronica Project Brief'
        }
        projectType={
          intelligence?.projectType || liveAnalysis?.stage2Intent.domain || 'Project Spec'
        }
        readinessScore={liveAnalysis?.readiness.total ?? 0}
        readinessZone={liveAnalysis?.readiness.zone ?? 'BLOCKED'}
        redactedQuote={liveAnalysis?.analyzedText ?? ''}
        deliverables={deliverables}
        blockingItems={liveGateResult?.blockingFoundationalNames ?? []}
        pendingQuestions={buildUnifiedOpenQuestions({
          intelligence,
          triage,
          answers,
        }).map((q) => q.question)}
        signoffUrl={activeSignoffUrl}
        onToast={showToast}
        onImportWhatsAppDrafts={handleImportWhatsAppDrafts}
      />

      {/* Toast Notification (positioned cleanly above sticky bar when visible) */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`fixed right-4 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium shadow-xl ${
            liveAnalysis && isWorkspaceRoute ? 'bottom-32 md:bottom-16' : 'bottom-20 md:bottom-5'
          } ${
            toast.message.startsWith('Copied!')
              ? 'border-[#10B981]/35 bg-[#0F172A] text-white'
              : 'border-[#2B4C7E] bg-[#0F172A] text-white'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <span className="leading-snug">{toast.message}</span>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => {
                  const fn = toast.onAction;
                  setToast(null);
                  fn?.();
                }}
                className="ml-2 inline-flex items-center rounded bg-[#FACC15] px-2 py-0.5 text-[11px] font-bold text-[#0F172A] hover:bg-[#F59E0B] cursor-pointer"
              >
                {toast.actionLabel}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="ml-1 shrink-0 text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
      </div>
    </>
  );
}
