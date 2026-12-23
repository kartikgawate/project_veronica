export type DetectedLanguage =
  | 'English'
  | 'Hinglish (Code-Mixed)'
  | 'Marathi-English (Code-Mixed)';

export type ProjectDomain =
  | 'Web Development'
  | 'Mobile App'
  | 'E-Commerce'
  | 'UI/UX Design'
  | 'General Software';

export type EarsPattern = 'WHEN' | 'WHILE' | 'IF-THEN' | 'WHERE' | 'SHALL';

export type ReadinessDimensionKey =
  | 'coreFeatures'
  | 'intent'
  | 'targetUsers'
  | 'techConstraints'
  | 'timelineBudget'
  | 'resolvedAmbiguities';

export type ReadinessZone = 'BLOCKED' | 'CAUTION' | 'READY';

export interface SampleBrief {
  id: string;
  label: string;
  hint: string;
  text: string;
}

export type PiiMatchType = 'phone' | 'email' | 'account';

export interface PiiRedactionMatch {
  type: PiiMatchType;
  maskedValue: string;
  char_start: number;
  char_end: number;
}

export interface PiiRedactionResult {
  redactedText: string;
  totalMasked: number;
  counts: {
    phones: number;
    emails: number;
    accounts: number;
  };
  matches: PiiRedactionMatch[];
}

export interface LanguageStageResult {
  language: DetectedLanguage;
  matchedSignals: string[];
  codeMixRatio: number;
  note: string;
}

export interface IntentStageResult {
  domain: ProjectDomain;
  secondaryDomains: ProjectDomain[];
  goalStatement: string;
  evidence: string[];
  domainOffset: { char_start: number; char_end: number; term: string } | null;
}

export interface EarsRequirement {
  id: string;
  pattern: EarsPattern;
  statement: string;
  evidence: string;
  char_start: number;
  char_end: number;
  category: 'feature' | 'scope' | 'constraint' | 'asset' | 'deliverable';
}

export interface UnstatedDimension {
  label: string;
  value: 'To be confirmed';
  reason: string;
}

export interface VagueTermFlag {
  id: string;
  term: string;
  char_start: number;
  char_end: number;
  risk: 'high' | 'medium';
  impact: string;
  replacementHint: string;
}

export interface DeferredDecisionFlag {
  id: string;
  phrase: string;
  char_start: number;
  char_end: number;
  category: 'budget' | 'timeline' | 'scope';
  note: string;
}

export interface MissingDecision {
  id: string;
  title: string;
  dimension: ReadinessDimensionKey;
  severity: 'critical' | 'high' | 'medium';
  reason: string;
}

export interface ClarificationQuestion {
  id: string;
  rank: number;
  priority: 'Critical' | 'High' | 'Medium';
  dimension: ReadinessDimensionKey;
  linkedVagueId?: string;
  question: string;
  whyItMatters: string;
  quickOptions: string[];
  pointsValue: number;
}

export interface ReadinessBreakdownItem {
  key: ReadinessDimensionKey;
  label: string;
  max: number;
  baseScore: number;
  bonusFromAnswers: number;
  score: number;
  evidenceNote: string;
}

export interface ReadinessResult {
  total: number;
  baseTotal: number;
  zone: ReadinessZone;
  gateLabel: string;
  breakdown: ReadinessBreakdownItem[];
}

export interface AnalysisResult {
  analyzedText: string;
  piiApplied: boolean;
  piiSummary: {
    totalMasked: number;
    counts: PiiRedactionResult['counts'];
  };
  assumptionsCount: 0;
  stage1Language: LanguageStageResult;
  stage2Intent: IntentStageResult;
  stage3Requirements: {
    explicit: EarsRequirement[];
    unstated: UnstatedDimension[];
    evidenceTimeline: string[];
    evidenceBudget: string[];
    evidenceTech: string[];
    evidenceUsers: string[];
  };
  stage4Clarification: {
    vagueTerms: VagueTermFlag[];
    deferredDecisions: DeferredDecisionFlag[];
    missingDecisions: MissingDecision[];
    questions: ClarificationQuestion[];
  };
  readiness: ReadinessResult;
  analyzedAtIso: string;
}
