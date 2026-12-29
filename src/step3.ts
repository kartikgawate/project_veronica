import type {
  AnalysisResult,
  EarsPattern,
  ReadinessDimensionKey,
  ReadinessResult,
} from './types';
import {
  formatQuestionsMessage,
  type TriagePriority,
  type TriageSnapshot,
} from './triage';

export type EditableBriefKey =
  | 'projectTitle'
  | 'languageDomain'
  | 'coreGoal'
  | 'targetUsers'
  | 'includedFeatures'
  | 'outOfScope'
  | 'contentOwner'
  | 'technicalConstraints'
  | 'timelineDeadline'
  | 'budget'
  | 'definitionOfDone';

export type EditableBriefFields = Record<EditableBriefKey, string>;

export type BriefEditMap = Partial<Record<EditableBriefKey, string>>;

export interface EditableDeliverable {
  id: string;
  ears_type: EarsPattern;
  statement: string;
  status: 'pending' | 'completed';
  priority: TriagePriority;
  evidence_quote: string;
  char_start: number | null;
  char_end: number | null;
}

export interface PydanticDeliverableRecord {
  id: string;
  ears_type: EarsPattern;
  statement: string;
  status: 'pending' | 'completed';
  priority: TriagePriority;
  evidence_quote: string;
  char_start: number | null;
  char_end: number | null;
  readiness_score: number;
}

export interface BriefFieldMeta {
  key: EditableBriefKey;
  label: string;
  multiline: boolean;
  riskWhenUnresolved: 'critical' | 'secondary';
  dimension?: ReadinessDimensionKey;
  editBonusPoints?: number;
  placeholder: string;
  hint: string;
}

export const BRIEF_FIELD_DEFINITIONS: BriefFieldMeta[] = [
  {
    key: 'projectTitle',
    label: 'Project Title',
    multiline: false,
    riskWhenUnresolved: 'secondary',
    placeholder: 'e.g., Pune Dental Clinic Marketing Website',
    hint: 'Short client-facing title for handoff and quotes.',
  },
  {
    key: 'languageDomain',
    label: 'Detected Language & Domain',
    multiline: false,
    riskWhenUnresolved: 'secondary',
    dimension: 'intent',
    editBonusPoints: 4,
    placeholder: 'e.g., English · Web Development',
    hint: 'Source brief language mix and primary software domain.',
  },
  {
    key: 'coreGoal',
    label: 'Core Goal',
    multiline: true,
    riskWhenUnresolved: 'critical',
    dimension: 'intent',
    editBonusPoints: 5,
    placeholder: 'State the concrete business outcome this build must achieve.',
    hint: 'Derived strictly from client wording or clarified response.',
  },
  {
    key: 'targetUsers',
    label: 'Target Users',
    multiline: false,
    riskWhenUnresolved: 'critical',
    dimension: 'targetUsers',
    editBonusPoints: 12,
    placeholder: 'e.g., Local dental patients in Pune booking consultations',
    hint: 'Primary persona, vertical, or geographic audience.',
  },
  {
    key: 'includedFeatures',
    label: 'Included Features',
    multiline: true,
    riskWhenUnresolved: 'critical',
    dimension: 'coreFeatures',
    editBonusPoints: 12,
    placeholder: 'List exact pages, screens, and user flows in v1 scope.',
    hint: 'Only confirmed, explicit features belong here.',
  },
  {
    key: 'outOfScope',
    label: 'Out of Scope',
    multiline: true,
    riskWhenUnresolved: 'secondary',
    placeholder: 'e.g., Multi-branch CRM, payment gateway, native iOS app',
    hint: 'Explicit exclusions protect timeline and budget.',
  },
  {
    key: 'contentOwner',
    label: 'Content Owner',
    multiline: false,
    riskWhenUnresolved: 'critical',
    dimension: 'coreFeatures',
    editBonusPoints: 3,
    placeholder: 'e.g., Client supplies logo, photos, and final copy',
    hint: 'Who delivers brand assets, images, and written copy.',
  },
  {
    key: 'technicalConstraints',
    label: 'Technical Constraints / Platform',
    multiline: false,
    riskWhenUnresolved: 'critical',
    dimension: 'techConstraints',
    editBonusPoints: 13,
    placeholder: 'e.g., React + Tailwind CSS, mobile responsive, Vercel hosting',
    hint: 'Framework, CMS, OS platform, or integration constraints.',
  },
  {
    key: 'timelineDeadline',
    label: 'Timeline / Deadline',
    multiline: false,
    riskWhenUnresolved: 'critical',
    dimension: 'timelineBudget',
    editBonusPoints: 7,
    placeholder: 'e.g., 3 weeks from asset handover',
    hint: 'Numeric duration or target launch date.',
  },
  {
    key: 'budget',
    label: 'Budget',
    multiline: false,
    riskWhenUnresolved: 'critical',
    dimension: 'timelineBudget',
    editBonusPoints: 8,
    placeholder: 'e.g., ₹35,000 fixed milestone',
    hint: 'Approved cost ceiling or payment range.',
  },
  {
    key: 'definitionOfDone',
    label: 'Definition of Done',
    multiline: true,
    riskWhenUnresolved: 'critical',
    dimension: 'resolvedAmbiguities',
    editBonusPoints: 5,
    placeholder: 'e.g., Mobile tested, live deploy, client sign-off on all 5 pages',
    hint: 'Verifiable launch and acceptance criteria.',
  },
];

export function isUnresolvedValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    normalized.length === 0 ||
    normalized === 'to be confirmed' ||
    normalized === 'tbc' ||
    normalized === 'tbd' ||
    normalized === 'tba' ||
    normalized === 'undecided' ||
    normalized === 'not decided' ||
    normalized === 'not sure' ||
    normalized === 'unsure' ||
    normalized.startsWith('undecided ') ||
    normalized.startsWith('undecided—') ||
    normalized.startsWith('undecided-') ||
    normalized.includes('to be confirmed') ||
    normalized.includes('decide later')
  );
}

/**
 * Derives the baseline 11-field Editable Project Brief strictly from Step 1
 * analysis and Step 2 resolved clarification answers (never inventing missing info).
 */
export function buildBaseBriefFields(
  analysis: AnalysisResult,
  triage: TriageSnapshot
): EditableBriefFields {
  const domain = analysis.stage2Intent.domain;
  const userSummary =
    triage.briefFields.targetUsers !== 'To be confirmed'
      ? triage.briefFields.targetUsers
      : 'To be confirmed';

  const contextCue =
    analysis.stage3Requirements.evidenceUsers.find(
      (u) => u.toLowerCase() !== 'business'
    ) ?? '';

  const projectTitle = contextCue
    ? `${contextCue.charAt(0).toUpperCase() + contextCue.slice(1)} — ${domain}`
    : `${domain} Project Brief`;

  const explicitFeatureList = analysis.stage3Requirements.explicit
    .filter((r) => r.category !== 'asset')
    .map((r) => r.evidence);

  const pagesValue = triage.briefFields.pagesScreens;
  const includedParts = [...explicitFeatureList];
  if (
    pagesValue !== 'To be confirmed' &&
    !includedParts.some((p) =>
      p.toLowerCase().includes(pagesValue.toLowerCase())
    )
  ) {
    includedParts.unshift(pagesValue);
  }

  return {
    projectTitle,
    languageDomain: `${analysis.stage1Language.language} · ${domain}`,
    coreGoal: analysis.stage2Intent.goalStatement.startsWith('To be confirmed')
      ? 'To be confirmed'
      : analysis.stage2Intent.goalStatement,
    targetUsers: userSummary,
    includedFeatures:
      includedParts.length > 0 ? includedParts.join('; ') : 'To be confirmed',
    outOfScope: 'To be confirmed',
    contentOwner: triage.briefFields.contentOwner,
    technicalConstraints: triage.briefFields.techStack,
    timelineDeadline: triage.briefFields.deadline,
    budget: triage.briefFields.budget,
    definitionOfDone: triage.briefFields.definitionOfDone,
  };
}

/**
 * Merges base fields with explicit inline user edits and counts exact changes.
 */
export function resolveBriefFields(
  base: EditableBriefFields,
  edits: BriefEditMap
): { fields: EditableBriefFields; editCount: number; editedKeys: EditableBriefKey[] } {
  const fields: EditableBriefFields = { ...base };
  const editedKeys: EditableBriefKey[] = [];

  for (const def of BRIEF_FIELD_DEFINITIONS) {
    const key = def.key;
    if (Object.prototype.hasOwnProperty.call(edits, key)) {
      const override = edits[key] ?? '';
      fields[key] = override;
      if (override.trim() !== base[key].trim()) {
        editedKeys.push(key);
      }
    }
  }

  return { fields, editCount: editedKeys.length, editedKeys };
}

/**
 * Seeds the interactive EARS Deliverables Checklist from extracted Step 1
 * explicit requirements (preserving exact offsets & evidence quotes).
 */
export function seedDeliverablesFromAnalysis(
  analysis: AnalysisResult
): EditableDeliverable[] {
  return analysis.stage3Requirements.explicit.map((req) => {
    const isCritical =
      req.category === 'deliverable' ||
      req.category === 'scope' ||
      req.id.includes('booking') ||
      req.id.includes('online-order');
    const isOptional = req.category === 'asset';
    const priority: TriagePriority = isCritical
      ? 'Critical'
      : isOptional
      ? 'Optional'
      : 'Add-on';

    return {
      id: `del-${req.id}`,
      ears_type: req.pattern,
      statement: req.statement,
      status: 'pending',
      priority,
      evidence_quote: req.evidence,
      char_start: req.char_start,
      char_end: req.char_end,
    };
  });
}

/**
 * Builds the live Pydantic-compatible JSON schema array from deliverables
 * and the current Readiness Gate score.
 */
export function buildPydanticDeliverablesSchema(
  deliverables: EditableDeliverable[],
  readinessScore: number
): PydanticDeliverableRecord[] {
  return deliverables.map((d) => ({
    id: d.id,
    ears_type: d.ears_type,
    statement: d.statement,
    status: d.status,
    priority: d.priority,
    evidence_quote: d.evidence_quote,
    char_start: d.char_start,
    char_end: d.char_end,
    readiness_score: readinessScore,
  }));
}

/**
 * Extends combined Readiness Gate calculation to react immediately when
 * Editable Project Brief fields are updated away from (or back to) "To be confirmed".
 */
export function applyBriefEditsToReadiness(
  readiness: ReadinessResult,
  baseFields: EditableBriefFields,
  liveFields: EditableBriefFields
): ReadinessResult {
  const editBonusByDim: Record<ReadinessDimensionKey, number> = {
    coreFeatures: 0,
    intent: 0,
    targetUsers: 0,
    techConstraints: 0,
    timelineBudget: 0,
    resolvedAmbiguities: 0,
  };

  for (const def of BRIEF_FIELD_DEFINITIONS) {
    if (!def.dimension || !def.editBonusPoints) continue;
    const wasUnresolved = isUnresolvedValue(baseFields[def.key]);
    const isNowResolved = !isUnresolvedValue(liveFields[def.key]);
    if (wasUnresolved && isNowResolved) {
      editBonusByDim[def.dimension] += def.editBonusPoints;
    }
  }

  const breakdown = readiness.breakdown.map((item) => {
    const extra = editBonusByDim[item.key] ?? 0;
    const score = Math.min(item.max, item.score + extra);
    const appliedBonus = score - item.baseScore;
    return {
      ...item,
      score,
      bonusFromAnswers: appliedBonus,
    };
  });

  const baseTotal = breakdown.reduce((sum, i) => sum + i.baseScore, 0);
  const total = Math.min(
    100,
    breakdown.reduce((sum, i) => sum + i.score, 0)
  );

  const blockingKeys: EditableBriefKey[] = [
    'budget',
    'timelineDeadline',
    'coreGoal',
    'includedFeatures',
    'targetUsers',
  ];
  const unresolvedBlockers = blockingKeys.filter((k) =>
    isUnresolvedValue(liveFields[k])
  );

  let zone: ReadinessResult['zone'] = 'BLOCKED';
  let gateLabel = 'BLOCKED — Targeted Clarification Required';
  if (total >= 80 && unresolvedBlockers.length === 0) {
    zone = 'READY';
    gateLabel = 'READY — Builder-Ready Spec Unlocked';
  } else if (total >= 60) {
    zone = 'CAUTION';
    gateLabel =
      total >= 80 && unresolvedBlockers.length > 0
        ? `CAUTION — Blocked from READY (${unresolvedBlockers.length} core item${unresolvedBlockers.length === 1 ? '' : 's'} undecided)`
        : 'CAUTION — Explicit Assumptions Flagged';
  }

  return {
    total,
    baseTotal,
    zone,
    gateLabel,
    breakdown,
  };
}

/**
 * Generates the complete Markdown brief for "Copy Full Brief" and
 * "Download Brief (.md)".
 */
export function buildFullBriefMarkdown(params: {
  analysis: AnalysisResult;
  triage: TriageSnapshot;
  briefFields: EditableBriefFields;
  editCount: number;
  deliverables: EditableDeliverable[];
  formatMode: 'email' | 'whatsapp';
}): string {
  const { analysis, triage, briefFields, editCount, deliverables, formatMode } =
    params;
  const completedCount = deliverables.filter((d) => d.status === 'completed').length;
  const openQuestions = triage.questions.filter((q) => !q.resolvedAnswer);

  const lines: string[] = [
    `# ${briefFields.projectTitle}`,
    '',
    `> Verified by **Veronica — Evidence-Locked Requirements Verifier** · Team Six Spartans`,
    `> **Readiness Gate:** ${analysis.readiness.total}/100 (${analysis.readiness.gateLabel})`,
    `> **Draft Status:** ${
      editCount > 0
        ? `Edited • ${editCount} change${editCount === 1 ? '' : 's'} applied`
        : 'Original Draft'
    } · **Assumptions:** 0`,
    '',
    '## 1. Project Brief Summary',
    '',
    ...BRIEF_FIELD_DEFINITIONS.map(
      (def) => `- **${def.label}:** ${briefFields[def.key] || 'To be confirmed'}`
    ),
    '',
    '## 2. Readiness Breakdown',
    '',
    ...analysis.readiness.breakdown.map(
      (b) => `- ${b.label}: **${b.score}/${b.max}** (${b.evidenceNote})`
    ),
    '',
    `## 3. Triage Buckets`,
    '',
    `### Confirmed Requirements (${triage.confirmedItems.length})`,
    ...(triage.confirmedItems.length > 0
      ? triage.confirmedItems.map(
          (item) =>
            `- ${item.title}${
              typeof item.char_start === 'number' && typeof item.char_end === 'number'
                ? ` \`[${item.char_start}:${item.char_end}]\``
                : ''
            } — ${item.detail}`
        )
      : ['- None yet.']),
    '',
    `### Unclear Wording (${triage.unclearItems.length})`,
    ...(triage.unclearItems.length > 0
      ? triage.unclearItems.map(
          (item) =>
            `- ${item.title}${
              typeof item.char_start === 'number' && typeof item.char_end === 'number'
                ? ` \`[${item.char_start}:${item.char_end}]\``
                : ''
            } — ${item.riskReason ?? item.detail}`
        )
      : ['- None remaining.']),
    '',
    `### Missing Decisions (${triage.missingItems.length})`,
    ...(triage.missingItems.length > 0
      ? triage.missingItems.map(
          (item) => `- [${item.priority}] ${item.title}: To be confirmed`
        )
      : ['- All tracked decisions confirmed.']),
    '',
    `## 4. EARS Deliverables Checklist (${completedCount}/${deliverables.length} completed)`,
    '',
    ...(deliverables.length > 0
      ? deliverables.map(
          (d) =>
            `- [${d.status === 'completed' ? 'x' : ' '}] **${d.ears_type}** (${
              d.priority
            }) — ${d.statement} ${
              d.char_start !== null && d.char_end !== null
                ? `\`[${d.char_start}:${d.char_end}]\``
                : `_(${d.evidence_quote})_`
            }`
        )
      : ['- No deliverables listed.']),
    '',
    `## 5. Unresolved Client Questions (${openQuestions.length})`,
    '',
    formatQuestionsMessage(
      triage.questions,
      formatMode,
      analysis.stage2Intent.domain,
      analysis.readiness.total
    ),
    '',
    '---',
    'Veronica — Evidence-Locked Requirements Verifier | Team Six Spartans | Clarify. Align. Build.',
  ];

  return lines.join('\n');
}
