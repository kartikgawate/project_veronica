import { redactPii } from './piiRedactor';
import type {
  AnalysisResult,
  ClarificationQuestion,
  DeferredDecisionFlag,
  DetectedLanguage,
  EarsPattern,
  EarsRequirement,
  IntentStageResult,
  LanguageStageResult,
  MissingDecision,
  ProjectDomain,
  ReadinessBreakdownItem,
  ReadinessDimensionKey,
  ReadinessResult,
  ReadinessZone,
  UnstatedDimension,
  VagueTermFlag,
} from './types';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findFirstMatch(
  text: string,
  pattern: RegExp
): { value: string; start: number; end: number } | null {
  const flags = pattern.flags.includes('i') ? pattern.flags : `${pattern.flags}i`;
  const rx = new RegExp(pattern.source, flags.replace('g', ''));
  const m = rx.exec(text);
  if (!m || m.index === undefined) return null;
  return {
    value: m[0],
    start: m.index,
    end: m.index + m[0].length,
  };
}

function findAllWordMatches(
  text: string,
  term: string
): Array<{ value: string; start: number; end: number }> {
  const rx = new RegExp(`\\b${escapeRegex(term)}\\b`, 'gi');
  const results: Array<{ value: string; start: number; end: number }> = [];
  for (const m of text.matchAll(rx)) {
    if (m.index !== undefined) {
      results.push({ value: m[0], start: m.index, end: m.index + m[0].length });
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// Stage 1 — Language Understanding
// ---------------------------------------------------------------------------

const MARATHI_KEYWORDS = [
  'mala',
  'pahije',
  'mazya',
  'majhya',
  'sathi',
  'deu',
  'shakel',
  'ani',
  'karel',
  'aahe',
  'ahe',
  'nantar',
  'baghu',
  'banvaycha',
  'banvun',
  'dya',
  'kharch',
  'amhala',
  'tyanna',
  'madhe',
  'pan',
  'nahi',
  'kahi',
  'purn',
  'lavkar',
];

const HINGLISH_KEYWORDS = [
  'bhai',
  'ek',
  'mast',
  'banvani',
  'banwani',
  'banana',
  'hai',
  'mere',
  'mera',
  'meri',
  'ke liye',
  'chahiye',
  'baad mein',
  'dekhte',
  'hain',
  'karna',
  'karni',
  'mera',
  'hoga',
  'aur',
  'bhi',
  'nahi',
  'bohot',
  'jaldi',
  'sasta',
  'paisa',
  'karo',
  'yaar',
  'dost',
  'wala',
  'wali',
];

function runStage1Language(text: string): LanguageStageResult {
  const matchedMarathi: string[] = [];
  const matchedHinglish: string[] = [];

  for (const kw of MARATHI_KEYWORDS) {
    if (findFirstMatch(text, new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i'))) {
      matchedMarathi.push(kw);
    }
  }

  for (const kw of HINGLISH_KEYWORDS) {
    if (findFirstMatch(text, new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i'))) {
      matchedHinglish.push(kw);
    }
  }

  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9']+/)
    .filter(Boolean);
  const tokenCount = Math.max(tokens.length, 1);

  let language: DetectedLanguage = 'English';
  let matchedSignals: string[] = [];
  let note =
    'Standard English brief detected. Evaluating explicit requirements and vague qualifiers strictly from text.';

  // Marathi-English markers take priority when distinct Marathi tokens are present
  const strongMarathiTokens = matchedMarathi.filter(
    (kw) => !['ek', 'nahi'].includes(kw)
  );
  const strongHinglishTokens = matchedHinglish.filter(
    (kw) => !['ek', 'nahi'].includes(kw)
  );

  if (strongMarathiTokens.length >= 2) {
    language = 'Marathi-English (Code-Mixed)';
    matchedSignals = Array.from(new Set(matchedMarathi));
    note = `Detected ${matchedSignals.length} Marathi-English code-mixed lexical markers; English requirement nouns are preserved verbatim without translation assumptions.`;
  } else if (strongHinglishTokens.length >= 2) {
    language = 'Hinglish (Code-Mixed)';
    matchedSignals = Array.from(new Set(matchedHinglish));
    note = `Detected ${matchedSignals.length} Hinglish code-mixed lexical markers; intent and deferrals are extracted from exact matched phrases.`;
  } else if (strongMarathiTokens.length === 1 && matchedHinglish.length === 0) {
    language = 'Marathi-English (Code-Mixed)';
    matchedSignals = strongMarathiTokens;
    note = 'Single Marathi lexical cue detected alongside English requirements.';
  } else if (strongHinglishTokens.length === 1 && matchedMarathi.length === 0) {
    language = 'Hinglish (Code-Mixed)';
    matchedSignals = strongHinglishTokens;
    note = 'Single Hinglish lexical cue detected alongside English requirements.';
  }

  const codeMixRatio = Math.min(
    1,
    Number((matchedSignals.length / tokenCount).toFixed(2))
  );

  return {
    language,
    matchedSignals,
    codeMixRatio,
    note,
  };
}

// ---------------------------------------------------------------------------
// Stage 2 — Intent Detection
// ---------------------------------------------------------------------------

interface DomainRule {
  domain: ProjectDomain;
  regex: RegExp;
}

const DOMAIN_RULES: DomainRule[] = [
  {
    domain: 'Mobile App',
    regex: /\b(mobile app|android app|ios app|flutter|react native|app)\b/i,
  },
  {
    domain: 'E-Commerce',
    regex: /\b(e-?commerce|online store|shopping cart|checkout|storefront|product catalog)\b/i,
  },
  {
    domain: 'UI/UX Design',
    regex: /\b(ui\/ux|wireframe|figma|prototype|design system|mockup|redesign)\b/i,
  },
  {
    domain: 'Web Development',
    regex: /\b(marketing website|landing page|web app|website|web portal|site|portfolio|webpage)\b/i,
  },
  {
    domain: 'General Software',
    regex: /\b(software|dashboard|crm|erp|automation|api|backend|platform|system|tool)\b/i,
  },
];

function runStage2Intent(text: string): IntentStageResult {
  const matchedDomains: Array<{
    domain: ProjectDomain;
    term: string;
    start: number;
    end: number;
  }> = [];

  for (const rule of DOMAIN_RULES) {
    const match = findFirstMatch(text, rule.regex);
    if (match) {
      matchedDomains.push({
        domain: rule.domain,
        term: match.value,
        start: match.start,
        end: match.end,
      });
    }
  }

  const primary = matchedDomains[0] ?? {
    domain: 'General Software' as ProjectDomain,
    term: '',
    start: -1,
    end: -1,
  };

  const secondaryDomains = matchedDomains
    .slice(1)
    .map((m) => m.domain)
    .filter((d) => d !== primary.domain);

  const evidence: string[] = [];
  if (primary.term) evidence.push(primary.term);

  // Pull contextual domain nouns strictly from text
  const contextRegex =
    /\b(cafe|dental clinic|clinic|shop|business|restaurant|hotel|agency|school|hospital|store|startup)\b/i;
  const contextMatch = findFirstMatch(text, contextRegex);
  if (contextMatch && !evidence.includes(contextMatch.value)) {
    evidence.push(contextMatch.value);
  }

  const actionMatch = findFirstMatch(
    text,
    /\b(build|create|need|develop|design|launch|want|pahije|banvani|banwani)\b/i
  );

  let goalStatement = 'To be confirmed — no explicit software deliverable phrase matched.';
  if (primary.term && contextMatch) {
    goalStatement = `Deliver a ${primary.term} for the stated "${contextMatch.value}" context.`;
  } else if (primary.term && actionMatch) {
    goalStatement = `Deliver a ${primary.term} based on explicit request cue "${actionMatch.value}".`;
  } else if (primary.term) {
    goalStatement = `Deliver a ${primary.term} (target outcome requires confirmation).`;
  }

  return {
    domain: primary.domain,
    secondaryDomains,
    goalStatement,
    evidence,
    domainOffset:
      primary.start >= 0
        ? { char_start: primary.start, char_end: primary.end, term: primary.term }
        : null,
  };
}

// ---------------------------------------------------------------------------
// Stage 3 — Requirement Extraction (EARS syntax with exact JS char offsets)
// ---------------------------------------------------------------------------

interface EarsRule {
  id: string;
  pattern: EarsPattern;
  regex: RegExp;
  category: EarsRequirement['category'];
  toStatement: (matched: string) => string;
}

const EARS_RULES: EarsRule[] = [
  {
    id: 'react-marketing-site',
    pattern: 'SHALL',
    regex: /\b\d+-page\s+React\s+marketing\s+website\b/i,
    category: 'deliverable',
    toStatement: (m) => `The system SHALL deliver a ${m}.`,
  },
  {
    id: 'page-count-site',
    pattern: 'SHALL',
    regex: /\b\d+-page\s+(?:website|site|web app)\b/i,
    category: 'scope',
    toStatement: (m) => `The system SHALL be structured as a ${m}.`,
  },
  {
    id: 'appointment-booking',
    pattern: 'WHEN',
    regex: /\bonline\s+appointment\s+booking\b/i,
    category: 'feature',
    toStatement: (m) =>
      `WHEN a visitor selects an appointment slot, the system SHALL provide ${m}.`,
  },
  {
    id: 'google-maps-embed',
    pattern: 'WHERE',
    regex: /\bGoogle\s+Maps\s+embed\b/i,
    category: 'feature',
    toStatement: (m) =>
      `WHERE the location view is displayed, the system SHALL include a ${m}.`,
  },
  {
    id: 'mobile-responsiveness',
    pattern: 'WHILE',
    regex: /\bmobile\s+responsiveness\b/i,
    category: 'constraint',
    toStatement: (m) =>
      `WHILE viewed on mobile viewports, the system SHALL maintain ${m}.`,
  },
  {
    id: 'client-assets',
    pattern: 'IF-THEN',
    regex: /\bClient\s+will\s+supply\s+[^.]+/i,
    category: 'asset',
    toStatement: (m) =>
      `IF the client delivers the stated materials (${m.replace(/\.$/, '')}), THEN the build SHALL incorporate them without placeholder copy.`,
  },
  {
    id: 'online-menu',
    pattern: 'SHALL',
    regex: /\bonline\s+menu\b/i,
    category: 'feature',
    toStatement: (m) => `The system SHALL display an ${m} for browsing.`,
  },
  {
    id: 'whatsapp-order',
    pattern: 'WHEN',
    regex: /\bWhatsApp\s+order(?:ing)?\b/i,
    category: 'feature',
    toStatement: (m) =>
      `WHEN a customer submits an order, the system SHALL route the request via ${m}.`,
  },
  {
    id: 'online-order',
    pattern: 'WHEN',
    regex: /\bonline\s+order(?:ing)?\b/i,
    category: 'feature',
    toStatement: (m) =>
      `WHEN a customer submits an ${m}, the system SHALL capture the order details for processing.`,
  },
  {
    id: 'delivery-track',
    pattern: 'WHILE',
    regex: /\bdelivery\s+track(?:ing)?\b/i,
    category: 'feature',
    toStatement: (m) =>
      `WHILE an order is in fulfillment, the system SHALL support ${m}.`,
  },
  {
    id: 'login-auth',
    pattern: 'WHEN',
    regex: /\b(?:user\s+)?(?:login|sign\s?up|authentication|auth)\b/i,
    category: 'feature',
    toStatement: (m) =>
      `WHEN a user accesses protected actions, the system SHALL enforce ${m}.`,
  },
  {
    id: 'payment-gateway',
    pattern: 'WHEN',
    regex: /\b(?:payment\s+gateway|online\s+payments?|upi|stripe|razorpay)\b/i,
    category: 'feature',
    toStatement: (m) =>
      `WHEN checkout is confirmed, the system SHALL integrate ${m}.`,
  },
  {
    id: 'admin-panel',
    pattern: 'WHERE',
    regex: /\badmin\s+(?:panel|dashboard|portal)\b/i,
    category: 'feature',
    toStatement: (m) =>
      `WHERE staff manage records, the system SHALL provide an ${m}.`,
  },
  {
    id: 'seo',
    pattern: 'WHILE',
    regex: /\bSEO(?:\s+optimization)?\b/i,
    category: 'constraint',
    toStatement: (m) =>
      `WHILE pages are served publicly, the system SHALL follow ${m} fundamentals.`,
  },
  {
    id: 'analytics',
    pattern: 'WHEN',
    regex: /\b(?:google\s+analytics|analytics\s+tracking|analytics)\b/i,
    category: 'feature',
    toStatement: (m) =>
      `WHEN users interact with key pages, the system SHALL emit events to ${m}.`,
  },
  {
    id: 'multilingual',
    pattern: 'WHERE',
    regex: /\b(?:multi-?language|multilingual|marathi|hindi)\s+support\b/i,
    category: 'feature',
    toStatement: (m) =>
      `WHERE users select a display language, the system SHALL offer ${m}.`,
  },
  // Fallback deliverable matchers (only used if no richer overlapping span already covers them)
  {
    id: 'generic-website',
    pattern: 'SHALL',
    regex: /\bwebsite\b/i,
    category: 'deliverable',
    toStatement: (m) =>
      `The system SHALL provide a ${m} (pages, sections, and interactions To be confirmed).`,
  },
  {
    id: 'generic-app',
    pattern: 'SHALL',
    regex: /\bapp\b/i,
    category: 'deliverable',
    toStatement: (m) =>
      `The system SHALL provide an ${m} (target platform iOS/Android/Web To be confirmed).`,
  },
];

function runStage3Requirements(text: string) {
  const explicit: EarsRequirement[] = [];
  const usedRanges: Array<{ start: number; end: number }> = [];

  const overlaps = (start: number, end: number) =>
    usedRanges.some((r) => start < r.end && end > r.start);

  for (const rule of EARS_RULES) {
    const m = findFirstMatch(text, rule.regex);
    if (!m) continue;
    if (overlaps(m.start, m.end)) continue;

    usedRanges.push({ start: m.start, end: m.end });
    explicit.push({
      id: `req-${rule.id}`,
      pattern: rule.pattern,
      statement: rule.toStatement(m.value),
      evidence: m.value,
      char_start: m.start,
      char_end: m.end,
      category: rule.category,
    });
  }

  explicit.sort((a, b) => a.char_start - b.char_start);

  // Extract concrete timeline, budget, tech, and target-user evidence (no guesses)
  const evidenceTimeline: string[] = [];
  const deadlineMatch = findFirstMatch(
    text,
    /\b(?:deadline\s+is\s+|in\s+|within\s+|by\s+)?\d+\s*(?:days?|weeks?|months?)\b/i
  );
  if (deadlineMatch) evidenceTimeline.push(deadlineMatch.value.trim());

  const evidenceBudget: string[] = [];
  const budgetMatch = findFirstMatch(
    text,
    /(?:budget\s+is\s+)?(?:₹|Rs\.?\s?|INR\s?|\$)\s?[\d,]+(?:\s?(?:k|K|lakhs?|lakh))?/i
  );
  if (budgetMatch) evidenceBudget.push(budgetMatch.value.trim());

  const evidenceTech: string[] = [];
  const techPatterns = [
    /\bReact(?:\.js)?\b/i,
    /\bNext\.js\b/i,
    /\bVue(?:\.js)?\b/i,
    /\bAngular\b/i,
    /\bFlutter\b/i,
    /\bReact\s+Native\b/i,
    /\bNode\.js\b/i,
    /\bWordPress\b/i,
    /\bShopify\b/i,
    /\bTailwind(?:\s+CSS)?\b/i,
    /\bGoogle\s+Maps\s+embed\b/i,
    /\bmobile\s+responsiveness\b/i,
    /\bresponsive\b/i,
    /\biOS\b/,
    /\bAndroid\b/i,
    /\bFirebase\b/i,
    /\bPostgreSQL\b/i,
    /\bMongoDB\b/i,
  ];
  for (const tp of techPatterns) {
    const m = findFirstMatch(text, tp);
    if (m && !evidenceTech.some((t) => t.toLowerCase() === m.value.toLowerCase())) {
      evidenceTech.push(m.value);
    }
  }

  const evidenceUsers: string[] = [];
  const userPatterns = [
    /\bPune\s+dental\s+clinic\b/i,
    /\bdental\s+clinic\b/i,
    /\bcustomers?\b/i,
    /\bpatients?\b/i,
    /\bcafe\b/i,
    /\bshop\b/i,
    /\bstudents?\b/i,
    /\bdoctors?\b/i,
    /\bbusiness\b/i,
    /\bstaff\b/i,
    /\badmins?\b/i,
    /\brestaurant\b/i,
  ];
  for (const up of userPatterns) {
    const m = findFirstMatch(text, up);
    if (m && !evidenceUsers.some((u) => u.toLowerCase() === m.value.toLowerCase())) {
      // Avoid duplicating "dental clinic" when "Pune dental clinic" already exists
      if (
        evidenceUsers.some((u) =>
          u.toLowerCase().includes(m.value.toLowerCase())
        )
      ) {
        continue;
      }
      evidenceUsers.push(m.value);
    }
  }

  const unstated: UnstatedDimension[] = [];

  if (evidenceTimeline.length === 0) {
    unstated.push({
      label: 'Exact Delivery Deadline',
      value: 'To be confirmed',
      reason: 'No calendar date or numeric duration (days/weeks/months) found in brief.',
    });
  }
  if (evidenceBudget.length === 0) {
    unstated.push({
      label: 'Confirmed Budget Cap',
      value: 'To be confirmed',
      reason: 'No currency amount or price range found in brief.',
    });
  }
  if (evidenceTech.length === 0) {
    unstated.push({
      label: 'Tech Stack & Target Platform',
      value: 'To be confirmed',
      reason: 'No framework, CMS, or OS platform explicitly specified.',
    });
  }
  if (!findFirstMatch(text, /\b(hosting|domain|deploy|vercel|aws|server|cloud|play store|app store)\b/i)) {
    unstated.push({
      label: 'Hosting, Domain & Launch Ownership',
      value: 'To be confirmed',
      reason: 'Deployment environment and domain ownership are not stated.',
    });
  }
  if (!findFirstMatch(text, /\b(supply|provide|logo|photos|content|copywriting)\b/i)) {
    unstated.push({
      label: 'Brand Assets & Content Supply',
      value: 'To be confirmed',
      reason: 'Responsibility for logos, photos, and final copy is unstated.',
    });
  }
  if (
    findFirstMatch(text, /\b(booking|order|form|contact)\b/i) &&
    !findFirstMatch(text, /\b(email notification|sms|webhook|database|admin panel|whatsapp)\b/i)
  ) {
    unstated.push({
      label: 'Notification / Fulfillment Channel',
      value: 'To be confirmed',
      reason: 'How staff receive and confirm incoming bookings or orders is not stated.',
    });
  }

  return {
    explicit,
    unstated,
    evidenceTimeline,
    evidenceBudget,
    evidenceTech,
    evidenceUsers,
  };
}

// ---------------------------------------------------------------------------
// Stage 4 — Clarification Intelligence
// ---------------------------------------------------------------------------

const VAGUE_TERMS: Array<{
  term: string;
  risk: 'high' | 'medium';
  impact: string;
  replacementHint: string;
}> = [
  {
    term: 'modern',
    risk: 'medium',
    impact: 'Subjective aesthetic descriptor with no layout, brand, or reference baseline.',
    replacementHint: 'Specify 2 reference sites, brand colors, or light/dark direction.',
  },
  {
    term: 'quickly',
    risk: 'high',
    impact: 'Unbounded timeline expectation creates schedule disputes.',
    replacementHint: 'Replace with an exact launch date or sprint duration in weeks.',
  },
  {
    term: 'ASAP',
    risk: 'high',
    impact: 'Urgency phrase without a verifiable deadline or phase cutoff.',
    replacementHint: 'Confirm MVP cutoff date and mandatory launch features.',
  },
  {
    term: 'urgent',
    risk: 'high',
    impact: 'High-pressure qualifier without numeric delivery commitment.',
    replacementHint: 'Define target delivery date and acceptable phased rollout.',
  },
  {
    term: 'mast',
    risk: 'medium',
    impact: 'Colloquial Hinglish praise word giving no measurable UX acceptance criteria.',
    replacementHint: 'Define visual mood, typography style, and concrete reference examples.',
  },
  {
    term: 'simple',
    risk: 'medium',
    impact: 'Ambiguous scope cap — "simple" varies widely in screen count and workflows.',
    replacementHint: 'Enumerate exact screen count and core user flows in scope.',
  },
  {
    term: 'affordable',
    risk: 'high',
    impact: 'No numeric budget ceiling or payment milestone structure.',
    replacementHint: 'State a firm budget range in INR/USD.',
  },
  {
    term: 'best',
    risk: 'medium',
    impact: 'Non-testable quality adjective without benchmark criteria.',
    replacementHint: 'Replace with measurable targets (load time, conversion goal, accessibility).',
  },
  {
    term: 'professional',
    risk: 'medium',
    impact: 'Broad brand tone cue that needs concrete visual/copy standards.',
    replacementHint: 'Provide brand guidelines, tone examples, or competitor benchmarks.',
  },
  {
    term: 'clean',
    risk: 'medium',
    impact: 'Visual density preference lacking component or wireframe specification.',
    replacementHint: 'Share wireframe sketches or sample layouts illustrating desired spacing.',
  },
  {
    term: 'fast',
    risk: 'high',
    impact: 'Conflates performance SLA and delivery speed without numbers.',
    replacementHint: 'Distinguish page speed target (e.g., LCP < 2.5s) from build deadline.',
  },
];

const DEFERRED_PATTERNS: Array<{
  regex: RegExp;
  category: DeferredDecisionFlag['category'];
  note: string;
}> = [
  {
    regex: /\bBudget\s+baad\s+mein\s+dekhte\s+hain\b/i,
    category: 'budget',
    note: 'Budget explicitly deferred — commercial alignment missing before build.',
  },
  {
    regex: /\bcost\s+nantar\s+baghu\b/i,
    category: 'budget',
    note: 'Cost explicitly deferred (Marathi-English) — estimate cannot be approved yet.',
  },
  {
    regex: /\bbudget\s+(?:tbd|later|discuss\s+later|will\s+decide\s+later)\b/i,
    category: 'budget',
    note: 'Budget explicitly deferred — no approved cost envelope.',
  },
  {
    regex: /\bdeadline\s+(?:tbd|later|flexible)\b/i,
    category: 'timeline',
    note: 'Timeline explicitly left open — milestone schedule cannot be locked.',
  },
];

function runStage4Clarification(
  text: string,
  stage3: ReturnType<typeof runStage3Requirements>,
  stage2: IntentStageResult
) {
  const vagueTerms: VagueTermFlag[] = [];
  for (const def of VAGUE_TERMS) {
    const matches = findAllWordMatches(text, def.term);
    for (const m of matches) {
      vagueTerms.push({
        id: `vague-${def.term.toLowerCase()}-${m.start}`,
        term: m.value,
        char_start: m.start,
        char_end: m.end,
        risk: def.risk,
        impact: def.impact,
        replacementHint: def.replacementHint,
      });
    }
  }
  vagueTerms.sort((a, b) => a.char_start - b.char_start);

  const deferredDecisions: DeferredDecisionFlag[] = [];
  for (const dp of DEFERRED_PATTERNS) {
    const m = findFirstMatch(text, dp.regex);
    if (m) {
      deferredDecisions.push({
        id: `defer-${dp.category}-${m.start}`,
        phrase: m.value,
        char_start: m.start,
        char_end: m.end,
        category: dp.category,
        note: dp.note,
      });
    }
  }

  const missingDecisions: MissingDecision[] = [];
  const featureReqs = stage3.explicit.filter(
    (r) => r.category === 'feature' || r.category === 'scope'
  );

  if (featureReqs.length < 2) {
    missingDecisions.push({
      id: 'miss-features',
      title: 'Core Features & Exact Page/Screen Scope',
      dimension: 'coreFeatures',
      severity: 'critical',
      reason: `Only ${featureReqs.length} explicit feature/scope item(s) stated in the brief.`,
    });
  }

  const hasSpecificUser = stage3.evidenceUsers.some(
    (u) => !['business'].includes(u.toLowerCase())
  );
  if (!hasSpecificUser) {
    missingDecisions.push({
      id: 'miss-users',
      title: 'Target Users & Business Vertical',
      dimension: 'targetUsers',
      severity: 'high',
      reason: 'Primary user persona, location, or customer segment is not defined.',
    });
  }

  if (stage3.evidenceTech.length === 0) {
    missingDecisions.push({
      id: 'miss-tech',
      title: 'Tech Stack / Target Platform',
      dimension: 'techConstraints',
      severity: 'high',
      reason: `No platform, framework, or hosting constraint specified for ${stage2.domain}.`,
    });
  }

  if (stage3.evidenceTimeline.length === 0) {
    missingDecisions.push({
      id: 'miss-timeline',
      title: 'Exact Delivery Deadline',
      dimension: 'timelineBudget',
      severity: 'critical',
      reason: 'No calendar deadline or numeric week/day duration found.',
    });
  }

  if (stage3.evidenceBudget.length === 0) {
    missingDecisions.push({
      id: 'miss-budget',
      title: 'Confirmed Budget Envelope',
      dimension: 'timelineBudget',
      severity: 'critical',
      reason:
        deferredDecisions.some((d) => d.category === 'budget')
          ? 'Client explicitly deferred budget discussion.'
          : 'No budget figure or acceptable range stated.',
    });
  }

  if (
    stage3.unstated.some((u) => u.label === 'Hosting, Domain & Launch Ownership')
  ) {
    missingDecisions.push({
      id: 'miss-hosting',
      title: 'Hosting, Domain & Launch Ownership',
      dimension: 'techConstraints',
      severity: 'medium',
      reason: 'Launch account ownership and hosting plan are not stated.',
    });
  }

  if (
    stage3.unstated.some((u) => u.label === 'Notification / Fulfillment Channel')
  ) {
    missingDecisions.push({
      id: 'miss-fulfillment',
      title: 'Booking / Order Notification Channel',
      dimension: 'coreFeatures',
      severity: 'medium',
      reason: 'Not specified where incoming bookings or orders should be delivered.',
    });
  }

  // Generate ranked clarification questions tied cleanly to real gaps & vague terms
  const questions: ClarificationQuestion[] = [];
  let qRank = 1;

  const addQuestion = (q: Omit<ClarificationQuestion, 'rank'>) => {
    questions.push({ ...q, rank: qRank });
    qRank += 1;
  };

  if (stage3.evidenceBudget.length === 0 || stage3.evidenceTimeline.length === 0) {
    const missingBoth =
      stage3.evidenceBudget.length === 0 && stage3.evidenceTimeline.length === 0;
    addQuestion({
      id: 'q-timeline-budget',
      priority: 'Critical',
      dimension: 'timelineBudget',
      question: missingBoth
        ? 'What is the approved budget ceiling and exact target delivery date?'
        : stage3.evidenceBudget.length === 0
        ? 'What is the confirmed budget range for this scope?'
        : 'What is the exact launch deadline in weeks or calendar date?',
      whyItMatters:
        'Scope sizing and sprint scheduling cannot be locked without firm commercial and time boundaries.',
      quickOptions: [
        '₹25,000–₹40,000 · 3 weeks',
        '₹40,000–₹75,000 · 4–6 weeks',
        '₹75,000+ · 8 weeks',
      ],
      pointsValue: 15,
    });
  }

  if (featureReqs.length < 2) {
    addQuestion({
      id: 'q-core-features',
      priority: 'Critical',
      dimension: 'coreFeatures',
      question:
        'Which exact pages, screens, or user actions must ship in the first release?',
      whyItMatters:
        'Prevents scope creep and replaces implicit feature expectations with testable deliverables.',
      quickOptions: [
        '5 pages + contact form + Maps',
        'Catalog + WhatsApp inquiry flow',
        'Auth + dashboard + CRUD workflow',
      ],
      pointsValue: 18,
    });
  }

  if (stage3.evidenceTech.length === 0) {
    addQuestion({
      id: 'q-tech-platform',
      priority: 'High',
      dimension: 'techConstraints',
      question:
        stage2.domain === 'Mobile App'
          ? 'Should the app target Android only, iOS & Android cross-platform, or a mobile-first web app (PWA)?'
          : 'Do you have a preferred tech stack, CMS, or hosting constraint?',
      whyItMatters:
        'Platform choice drives effort, store review lead time, and ongoing maintenance cost.',
      quickOptions:
        stage2.domain === 'Mobile App'
          ? ['Cross-platform (Flutter / RN)', 'Android-first APK', 'Mobile-first Web App (PWA)']
          : ['React + Tailwind static site', 'Next.js + managed CMS', 'WordPress / no-code'],
      pointsValue: 12,
    });
  }

  if (!hasSpecificUser) {
    addQuestion({
      id: 'q-target-users',
      priority: 'High',
      dimension: 'targetUsers',
      question:
        'Who are the primary end users, and what single action should they complete first?',
      whyItMatters:
        'Information architecture, tone, and conversion flow depend on the real audience.',
      quickOptions: [
        'Local walk-in customers booking visits',
        'B2B decision makers requesting quotes',
        'Repeat shoppers placing mobile orders',
      ],
      pointsValue: 12,
    });
  }

  for (const vt of vagueTerms.slice(0, 3)) {
    addQuestion({
      id: `q-vague-${vt.id}`,
      priority: vt.risk === 'high' ? 'Critical' : 'Medium',
      dimension: 'resolvedAmbiguities',
      linkedVagueId: vt.id,
      question: `Clarify the subjective term "${vt.term}" — what measurable criterion defines success?`,
      whyItMatters: vt.impact,
      quickOptions:
        vt.term.toLowerCase() === 'quickly' ||
        vt.term.toLowerCase() === 'asap' ||
        vt.term.toLowerCase() === 'urgent'
          ? ['Hard cutoff: 2 weeks (MVP)', 'Phased: core in 3 weeks', 'Flexible within 30 days']
          : vt.term.toLowerCase() === 'simple'
          ? ['Max 4 core screens', 'Single-flow checkout only', 'Zero admin login for MVP']
          : ['Share 2 visual reference links', 'Minimal clean editorial layout', 'Bold dark SaaS aesthetic'],
      pointsValue: 5,
    });
  }

  if (
    stage3.unstated.some((u) => u.label === 'Notification / Fulfillment Channel')
  ) {
    addQuestion({
      id: 'q-fulfillment-channel',
      priority: 'Medium',
      dimension: 'coreFeatures',
      question:
        'Where should new appointment bookings or orders be delivered (Email, WhatsApp, or database dashboard)?',
      whyItMatters: 'Avoids missing backend integration effort after UI approval.',
      quickOptions: ['Clinic email + SMS alert', 'WhatsApp Business message', 'Google Sheet / CRM webhook'],
      pointsValue: 4,
    });
  }

  if (
    stage3.unstated.some((u) => u.label === 'Hosting, Domain & Launch Ownership')
  ) {
    addQuestion({
      id: 'q-hosting-domain',
      priority: 'Medium',
      dimension: 'techConstraints',
      question: 'Who will own and pay for the domain, hosting account, and third-party APIs?',
      whyItMatters: 'Keeps handover clean and clarifies recurring operational charges.',
      quickOptions: ['Client owns domain & Vercel/host', 'Agency manages on retainer', 'Deploy to existing client host'],
      pointsValue: 3,
    });
  }

  // Sort strictly by priority rank so Critical always appears first
  const priorityWeight: Record<ClarificationQuestion['priority'], number> = {
    Critical: 0,
    High: 1,
    Medium: 2,
  };
  questions.sort((a, b) => priorityWeight[a.priority] - priorityWeight[b.priority]);
  questions.forEach((q, idx) => {
    q.rank = idx + 1;
  });

  return {
    vagueTerms,
    deferredDecisions,
    missingDecisions,
    questions,
  };
}

// ---------------------------------------------------------------------------
// Readiness Gate Calculator (Exact 6 weights totaling 100)
// Core Features (25), Intent (15), Target Users (15),
// Tech Constraints (15), Timeline & Budget (15), Resolved Ambiguities (15)
// ---------------------------------------------------------------------------

export function computeReadiness(
  stage2: IntentStageResult,
  stage3: AnalysisResult['stage3Requirements'],
  stage4: AnalysisResult['stage4Clarification'],
  answers: Record<string, string>
): ReadinessResult {
  const answeredQuestions = stage4.questions.filter((q) => {
    const val = answers[q.id];
    return typeof val === 'string' && val.trim().length > 0;
  });

  const bonusForDimension = (dim: ReadinessDimensionKey) =>
    answeredQuestions
      .filter((q) => q.dimension === dim)
      .reduce((acc, q) => acc + q.pointsValue, 0);

  // 1. Core Features (max 25)
  const featureCount = stage3.explicit.filter(
    (r) => r.category === 'feature' || r.category === 'scope'
  ).length;
  const hasAssets = stage3.explicit.some((r) => r.category === 'asset');
  let baseFeatures = 3;
  if (featureCount === 1) baseFeatures = 9;
  else if (featureCount === 2) baseFeatures = 14;
  else if (featureCount === 3) baseFeatures = 19;
  else if (featureCount >= 4) baseFeatures = 22;
  if (hasAssets) baseFeatures = Math.min(25, baseFeatures + 2);
  if (
    featureCount >= 4 &&
    stage3.unstated.some((u) => u.label === 'Notification / Fulfillment Channel')
  ) {
    baseFeatures = Math.min(baseFeatures, 23);
  }
  const bonusFeatures = bonusForDimension('coreFeatures');
  const coreFeaturesScore = Math.min(25, baseFeatures + bonusFeatures);

  // 2. Intent (max 15)
  let baseIntent = 5;
  if (stage2.domainOffset) baseIntent = 11;
  if (stage2.evidence.length >= 2) baseIntent = 14;
  if (
    stage2.evidence.length >= 2 &&
    stage3.explicit.some((r) => r.category === 'deliverable')
  ) {
    baseIntent = 15;
  }
  const bonusIntent = bonusForDimension('intent');
  const intentScore = Math.min(15, baseIntent + bonusIntent);

  // 3. Target Users (max 15)
  const hasSpecificVertical = stage3.evidenceUsers.some((u) =>
    /dental|clinic|cafe|shop|patient|student|doctor|restaurant/i.test(u)
  );
  const hasGeoOrPersona = stage3.evidenceUsers.some((u) =>
    /pune|dental clinic|customer|patient|staff|admin/i.test(u)
  );
  let baseUsers = 0;
  if (stage3.evidenceUsers.length > 0) baseUsers = 3;
  if (hasSpecificVertical) baseUsers = 9;
  if (hasSpecificVertical && hasGeoOrPersona) baseUsers = 14;
  if (stage3.evidenceUsers.some((u) => /pune\s+dental\s+clinic/i.test(u))) {
    baseUsers = 14;
  }
  const bonusUsers = bonusForDimension('targetUsers');
  const targetUsersScore = Math.min(15, baseUsers + bonusUsers);

  // 4. Tech Constraints (max 15)
  let baseTech = 0;
  if (stage3.evidenceTech.length === 1) baseTech = 7;
  else if (stage3.evidenceTech.length === 2) baseTech = 11;
  else if (stage3.evidenceTech.length >= 3) baseTech = 13;
  const bonusTech = bonusForDimension('techConstraints');
  const techScore = Math.min(15, baseTech + bonusTech);

  // 5. Timeline & Budget (max 15)
  let baseTimelineBudget = 0;
  if (stage3.evidenceTimeline.length > 0) baseTimelineBudget += 7;
  if (stage3.evidenceBudget.length > 0) baseTimelineBudget += 8;
  const bonusTimelineBudget = bonusForDimension('timelineBudget');
  const timelineBudgetScore = Math.min(15, baseTimelineBudget + bonusTimelineBudget);

  // 6. Resolved Ambiguities (max 15)
  const totalVague = stage4.vagueTerms.length;
  const baseAmbiguities = Math.max(0, 15 - totalVague * 5);
  const resolvedVagueCount = answeredQuestions.filter(
    (q) => q.linkedVagueId
  ).length;
  const bonusAmbiguities = resolvedVagueCount * 5;
  const resolvedAmbiguitiesScore = Math.min(15, baseAmbiguities + bonusAmbiguities);

  const breakdown: ReadinessBreakdownItem[] = [
    {
      key: 'coreFeatures',
      label: 'Core Features',
      max: 25,
      baseScore: baseFeatures,
      bonusFromAnswers: bonusFeatures,
      score: coreFeaturesScore,
      evidenceNote:
        featureCount > 0
          ? `${featureCount} explicit feature/scope statement(s)`
          : 'No explicit feature clauses matched',
    },
    {
      key: 'intent',
      label: 'Intent',
      max: 15,
      baseScore: baseIntent,
      bonusFromAnswers: bonusIntent,
      score: intentScore,
      evidenceNote: stage2.domainOffset
        ? `Matched "${stage2.domainOffset.term}" → ${stage2.domain}`
        : 'Generic intent cue only',
    },
    {
      key: 'targetUsers',
      label: 'Target Users',
      max: 15,
      baseScore: baseUsers,
      bonusFromAnswers: bonusUsers,
      score: targetUsersScore,
      evidenceNote:
        stage3.evidenceUsers.length > 0
          ? stage3.evidenceUsers.join(', ')
          : 'No target user or business segment stated',
    },
    {
      key: 'techConstraints',
      label: 'Tech Constraints',
      max: 15,
      baseScore: baseTech,
      bonusFromAnswers: bonusTech,
      score: techScore,
      evidenceNote:
        stage3.evidenceTech.length > 0
          ? stage3.evidenceTech.join(', ')
          : 'Platform/stack To be confirmed',
    },
    {
      key: 'timelineBudget',
      label: 'Timeline & Budget',
      max: 15,
      baseScore: baseTimelineBudget,
      bonusFromAnswers: bonusTimelineBudget,
      score: timelineBudgetScore,
      evidenceNote: [
        stage3.evidenceTimeline[0] ?? 'Deadline TBC',
        stage3.evidenceBudget[0] ?? 'Budget TBC',
      ].join(' · '),
    },
    {
      key: 'resolvedAmbiguities',
      label: 'Resolved Ambiguities',
      max: 15,
      baseScore: baseAmbiguities,
      bonusFromAnswers: bonusAmbiguities,
      score: resolvedAmbiguitiesScore,
      evidenceNote:
        totalVague === 0
          ? '0 vague qualifiers flagged'
          : `${resolvedVagueCount} of ${totalVague} vague term(s) clarified`,
    },
  ];

  const baseTotal = breakdown.reduce((sum, item) => sum + item.baseScore, 0);
  const total = Math.min(
    100,
    breakdown.reduce((sum, item) => sum + item.score, 0)
  );

  let zone: ReadinessZone = 'BLOCKED';
  let gateLabel = 'BLOCKED — Targeted Clarification Required';
  if (total >= 80) {
    zone = 'READY';
    gateLabel = 'READY — Builder-Ready Spec Unlocked';
  } else if (total >= 60) {
    zone = 'CAUTION';
    gateLabel = 'CAUTION — Explicit Assumptions Flagged';
  }

  return {
    total,
    baseTotal,
    zone,
    gateLabel,
    breakdown,
  };
}

// ---------------------------------------------------------------------------
// Public Entry Point
// ---------------------------------------------------------------------------

export function analyzeBrief(
  rawInput: string,
  enablePiiRedaction: boolean,
  existingAnswers: Record<string, string> = {}
): AnalysisResult {
  const pii = enablePiiRedaction
    ? redactPii(rawInput)
    : {
        redactedText: rawInput,
        totalMasked: 0,
        counts: { phones: 0, emails: 0, accounts: 0 },
        matches: [],
      };

  const analyzedText = pii.redactedText.trim();
  const stage1Language = runStage1Language(analyzedText);
  const stage2Intent = runStage2Intent(analyzedText);
  const stage3Requirements = runStage3Requirements(analyzedText);
  const stage4Clarification = runStage4Clarification(
    analyzedText,
    stage3Requirements,
    stage2Intent
  );
  const readiness = computeReadiness(
    stage2Intent,
    stage3Requirements,
    stage4Clarification,
    existingAnswers
  );

  return {
    analyzedText,
    piiApplied: enablePiiRedaction,
    piiSummary: {
      totalMasked: pii.totalMasked,
      counts: pii.counts,
    },
    assumptionsCount: 0,
    stage1Language,
    stage2Intent,
    stage3Requirements,
    stage4Clarification,
    readiness,
    analyzedAtIso: new Date().toISOString(),
  };
}

export function buildExportSpec(
  analysis: AnalysisResult,
  answers: Record<string, string>,
  briefFields?: Record<string, string>
) {
  const resolvedEntries = Object.entries(answers)
    .filter(([, val]) => val.trim().length > 0)
    .map(([question_id, explicit_answer]) => ({
      question_id,
      explicit_answer: explicit_answer.trim(),
    }));

  return {
    verifier: 'Veronica — Evidence-Locked Requirements Verifier',
    author: 'Team Six Spartans',
    event: 'CodeWarriors India 2026',
    assumptions_count: 0,
    thesis: 'Language ≠ Intent ≠ Requirements ≠ Readiness',
    privacy: {
      storage_mode: 'in-memory-ephemeral',
      pii_redaction_enabled: analysis.piiApplied,
      masked_items: analysis.piiSummary,
    },
    source_text_analyzed: analysis.analyzedText,
    language_understanding: analysis.stage1Language,
    intent_detection: analysis.stage2Intent,
    explicit_requirements_ears: analysis.stage3Requirements.explicit.map((r) => ({
      id: r.id,
      pattern: r.pattern,
      statement: r.statement,
      evidence: r.evidence,
      char_start: r.char_start,
      char_end: r.char_end,
    })),
    unstated_dimensions: analysis.stage3Requirements.unstated,
    flagged_vague_terms: analysis.stage4Clarification.vagueTerms.map((v) => ({
      term: v.term,
      char_start: v.char_start,
      char_end: v.char_end,
      risk: v.risk,
      impact: v.impact,
    })),
    deferred_decisions: analysis.stage4Clarification.deferredDecisions,
    missing_critical_decisions: analysis.stage4Clarification.missingDecisions,
    project_brief_fields: briefFields ?? null,
    clarification_resolutions: resolvedEntries,
    readiness_gate: analysis.readiness,
  };
}

