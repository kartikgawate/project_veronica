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

export function isUndecidedAnswer(value: string | null | undefined): boolean {
  if (typeof value !== 'string') return true;
  const n = value.trim().toLowerCase();
  return (
    n.length === 0 ||
    n === 'undecided' ||
    n.startsWith('undecided ') ||
    n.startsWith('undecided-') ||
    n.startsWith('undecided—') ||
    n.startsWith('undecided:') ||
    n === 'not decided' ||
    n.startsWith('not decided') ||
    n === 'not sure' ||
    n.startsWith('not sure') ||
    n === 'unsure' ||
    n.startsWith('unsure ') ||
    n === 'tbd' ||
    n === 'tbc' ||
    n === 'tba' ||
    n === 'to be confirmed' ||
    n === 'to be decided' ||
    n === 'decide later' ||
    n === 'pending' ||
    n === 'later' ||
    n === 'maybe later' ||
    n === 'no idea' ||
    n === 'unknown' ||
    n === 'अनिश्चित' ||
    n === 'ठरलेले नाही' ||
    n === 'अजून ठरलेले नाही' ||
    n === 'तय नहीं' ||
    n === 'अभी तय नहीं'
  );
}

function findUnicodeMatches(
  text: string,
  term: string
): Array<{ value: string; start: number; end: number }> {
  const isAscii = /^[a-z0-9\s\-_]+$/i.test(term);
  const rx = isAscii
    ? new RegExp(`\\b${escapeRegex(term)}\\b`, 'gi')
    : new RegExp(`(?:^|[^\\p{L}\\p{N}])(${escapeRegex(term)})(?=$|[^\\p{L}\\p{N}])`, 'giu');
  const results: Array<{ value: string; start: number; end: number }> = [];
  for (const m of text.matchAll(rx)) {
    if (m.index === undefined) continue;
    if (isAscii) {
      results.push({ value: m[0], start: m.index, end: m.index + m[0].length });
    } else {
      const captured = m[1] || m[0];
      const offset = m[0].indexOf(captured);
      const start = m.index + Math.max(0, offset);
      results.push({ value: captured, start, end: start + captured.length });
    }
  }
  return results;
}

function findAllWordMatches(
  text: string,
  term: string
): Array<{ value: string; start: number; end: number }> {
  return findUnicodeMatches(text, term);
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
  'tatadine',
  'hava',
  'havi',
  'have',
  'karayche',
  'karaycha',
  // Devanagari Marathi
  'मला',
  'आम्हाला',
  'माझ्या',
  'पाहिजे',
  'हवे',
  'हवा',
  'हवी',
  'आहे',
  'आणि',
  'साठी',
  'लवकर',
  'तातडीने',
  'त्वरित',
  'लगेच',
  'बनवायची',
  'बनवायचा',
  'बनवायचे',
  'करायचे',
  'नंतर',
  'बघू',
  'खर्च',
  'किंमत',
  'अंदाजपत्रक',
  'नाही',
];

const HINGLISH_KEYWORDS = [
  'bhai',
  'ek',
  'mast',
  'banvani',
  'banwani',
  'banana',
  'banani',
  'hai',
  'mere',
  'mera',
  'meri',
  'mujhe',
  'humko',
  'ke liye',
  'chahiye',
  'baad mein',
  'dekhte',
  'dekhenge',
  'hain',
  'karna',
  'karni',
  'hoga',
  'aur',
  'bhi',
  'nahi',
  'bohot',
  'bahut',
  'jaldi',
  'turant',
  'sasta',
  'paisa',
  'karo',
  'yaar',
  'dost',
  'wala',
  'wali',
  // Devanagari Hindi
  'मुझे',
  'हमें',
  'मेरा',
  'मेरी',
  'मेरे',
  'चाहिए',
  'है',
  'हैं',
  'और',
  'के लिए',
  'जल्दी',
  'तुरंत',
  'फटाफट',
  'बनानी',
  'बनाना',
  'बजट',
  'बाद में',
  'देखते',
  'देखेंगे',
  'नहीं',
  'बहुत',
  'अच्छा',
  'बढ़िया',
];

function runStage1Language(text: string): LanguageStageResult {
  const matchedMarathi: string[] = [];
  const matchedHinglish: string[] = [];

  for (const kw of MARATHI_KEYWORDS) {
    if (findUnicodeMatches(text, kw).length > 0) {
      matchedMarathi.push(kw);
    }
  }

  for (const kw of HINGLISH_KEYWORDS) {
    if (findUnicodeMatches(text, kw).length > 0) {
      matchedHinglish.push(kw);
    }
  }

  const tokens = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}']+/u)
    .filter(Boolean);
  const tokenCount = Math.max(tokens.length, 1);

  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  let language: DetectedLanguage = 'English';
  let matchedSignals: string[] = [];
  let note =
    'Standard English brief detected. Evaluating explicit requirements and vague qualifiers strictly from text.';

  const strongMarathiTokens = matchedMarathi.filter(
    (kw) => !['ek', 'nahi', 'नाही'].includes(kw)
  );
  const strongHinglishTokens = matchedHinglish.filter(
    (kw) => !['ek', 'nahi', 'नहीं'].includes(kw)
  );

  if (strongMarathiTokens.length >= 2 || (hasDevanagari && strongMarathiTokens.length > strongHinglishTokens.length)) {
    language = 'Marathi-English (Code-Mixed)';
    matchedSignals = Array.from(new Set(matchedMarathi));
    note = `Detected ${matchedSignals.length} Marathi lexical marker(s); requirements are extracted verbatim without translation assumptions.`;
  } else if (strongHinglishTokens.length >= 2 || (hasDevanagari && strongHinglishTokens.length > 0)) {
    language = 'Hinglish (Code-Mixed)';
    matchedSignals = Array.from(new Set(matchedHinglish));
    note = `Detected ${matchedSignals.length} Hindi/Hinglish lexical marker(s); intent and deferrals are extracted from exact matched phrases.`;
  } else if (strongMarathiTokens.length === 1 && matchedHinglish.length === 0) {
    language = 'Marathi-English (Code-Mixed)';
    matchedSignals = strongMarathiTokens;
    note = 'Single Marathi lexical cue detected alongside project requirements.';
  } else if (strongHinglishTokens.length === 1 && matchedMarathi.length === 0) {
    language = 'Hinglish (Code-Mixed)';
    matchedSignals = strongHinglishTokens;
    note = 'Single Hindi/Hinglish lexical cue detected alongside project requirements.';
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
    regex: /(\b(mobile app|android app|ios app|flutter|react native|app)\b|मोबाइल\s*अॅप|मोबाईल\s*अॅप|अॅप|ऐप)/iu,
  },
  {
    domain: 'E-Commerce',
    regex: /(\b(e-?commerce|online store|shopping cart|checkout|storefront|product catalog)\b|ऑनलाइन\s*दुकान|ऑनलाइन\s*स्टोर|ई-कॉमर्स|कार्ट)/iu,
  },
  {
    domain: 'UI/UX Design',
    regex: /\b(ui\/ux|wireframe|figma|prototype|design system|mockup|redesign)\b/i,
  },
  {
    domain: 'Web Development',
    regex: /(\b(marketing website|landing page|web app|website|web portal|site|portfolio|webpage)\b|वेबसाइट|वेबसाईट|पोर्टफोलिओ)/iu,
  },
  {
    domain: 'General Software',
    regex: /(\b(software|dashboard|crm|erp|automation|api|backend|platform|system|tool)\b|सॉफ्टवेअर|सॉफ्टवेयर|डॅशबोर्ड|डैशबोर्ड|सिस्टम)/iu,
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
  // Marathi / Hindi Devanagari feature matchers
  {
    id: 'devanagari-booking',
    pattern: 'WHEN',
    regex: /(ऑनलाइन\s*बुकिंग|अपॉइंटमेंट\s*बुकिंग|बुकिंग|अपॉइंटमेंट)/iu,
    category: 'feature',
    toStatement: (m) =>
      `WHEN a visitor submits a request, the system SHALL support ${m}.`,
  },
  {
    id: 'devanagari-order',
    pattern: 'WHEN',
    regex: /(ऑनलाइन\s*ऑर्डर|व्हाट्सअॅप\s*ऑर्डर|व्हाट्सऐप\s*ऑर्डर|ऑर्डर)/iu,
    category: 'feature',
    toStatement: (m) =>
      `WHEN a customer places a request, the system SHALL support ${m}.`,
  },
  {
    id: 'devanagari-menu',
    pattern: 'SHALL',
    regex: /(ऑनलाइन\s*मेनू|मेनू|मेन्यू|कॅटलॉग|कैटलॉग)/iu,
    category: 'feature',
    toStatement: (m) => `The system SHALL display ${m} for browsing.`,
  },
  {
    id: 'devanagari-payment',
    pattern: 'WHEN',
    regex: /(ऑनलाइन\s*पेमेंट|पेमेंट|यूपीआय|रेझरपे)/iu,
    category: 'feature',
    toStatement: (m) =>
      `WHEN checkout is confirmed, the system SHALL integrate ${m}.`,
  },
  {
    id: 'devanagari-login',
    pattern: 'WHEN',
    regex: /(लॉगिन|साइन\s*अप|खाते|लॉग\s*इन)/iu,
    category: 'feature',
    toStatement: (m) =>
      `WHEN a user accesses protected actions, the system SHALL enforce ${m}.`,
  },
  {
    id: 'devanagari-delivery-track',
    pattern: 'WHILE',
    regex: /(डिलिव्हरी\s*ट्रॅक(?:िंग)?|डिलीवरी\s*ट्रैकिंग|ट्रॅकिंग|ट्रैकिंग)/iu,
    category: 'feature',
    toStatement: (m) =>
      `WHILE fulfillment is active, the system SHALL provide ${m}.`,
  },
  {
    id: 'devanagari-maps',
    pattern: 'WHERE',
    regex: /(गुगल\s*मॅप|गूगल\s*मैप|नकाशा|मॅप)/iu,
    category: 'feature',
    toStatement: (m) =>
      `WHERE the location is shown, the system SHALL embed ${m}.`,
  },
  {
    id: 'devanagari-dashboard',
    pattern: 'WHERE',
    regex: /(अॅडमिन\s*पॅनेल|एडमिन\s*पैनल|डॅशबोर्ड|डैशबोर्ड)/iu,
    category: 'feature',
    toStatement: (m) =>
      `WHERE staff manage records, the system SHALL provide ${m}.`,
  },
  {
    id: 'devanagari-mobile',
    pattern: 'WHILE',
    regex: /(मोबाइल\s*रिस्पॉन्सिव्ह|मोबाईल\s*व्हर्जन|मोबाइल\s*फ्रेंडली)/iu,
    category: 'constraint',
    toStatement: (m) =>
      `WHILE viewed on mobile devices, the system SHALL support ${m}.`,
  },
  // Fallback deliverable matchers (only used if no richer overlapping span already covers them)
  {
    id: 'generic-website',
    pattern: 'SHALL',
    regex: /(\bwebsite\b|वेबसाइट|वेबसाईट)/iu,
    category: 'deliverable',
    toStatement: (m) =>
      `The system SHALL provide a ${m} (pages, sections, and interactions To be confirmed).`,
  },
  {
    id: 'generic-app',
    pattern: 'SHALL',
    regex: /(\bapp\b|अॅप|ऐप)/iu,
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
    /(?:\b(?:deadline\s+is\s+|in\s+|within\s+|by\s+)?\d+\s*(?:days?|weeks?|months?)\b|\d+\s*(?:दिवस|आठवडे|महिने|दिन|हफ्ते|हफ़्ते|महीने))/iu
  );
  if (deadlineMatch) evidenceTimeline.push(deadlineMatch.value.trim());

  const evidenceBudget: string[] = [];
  const budgetMatch = findFirstMatch(
    text,
    /(?:budget\s+is\s+)?(?:₹|Rs\.?\s?|INR\s?|\$)\s?[\d,]+(?:\s?(?:k|K|lakhs?|lakh|हजार|लाख))?/iu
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
    /(ग्राहक|रुग्ण|मरीज|विद्यार्थी|छात्र|कॅफे|कैफे|दुकान|हॉटेल|होटल|क्लिनिक|डॉक्टर|बेकरी|रेस्टॉरंट)/iu,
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
  // Romanized & Devanagari Marathi/Hindi vague & urgency terms
  {
    term: 'lavkar',
    risk: 'high',
    impact: 'Urgency phrase without a firm launch date or sprint duration.',
    replacementHint: 'Confirm an exact deadline in days or weeks.',
  },
  {
    term: 'jaldi',
    risk: 'high',
    impact: 'Urgency phrase without a firm launch date or sprint duration.',
    replacementHint: 'Confirm an exact deadline in days or weeks.',
  },
  {
    term: 'लवकर',
    risk: 'high',
    impact: 'निश्चित तारीख किंवा आठवडे न देता व्यक्त केलेली घाई (तातडीचा कालावधी स्पष्ट नाही).',
    replacementHint: 'नेमकी तारीख किंवा दिवस/आठवडे स्पष्ट करा.',
  },
  {
    term: 'तातडीने',
    risk: 'high',
    impact: 'निश्चित अंतिम तारीख न दिल्यास वेळापत्रकावरून वाद होऊ शकतो.',
    replacementHint: 'पहिला टप्पा (MVP) कधी हवा ते निश्चित करा.',
  },
  {
    term: 'त्वरित',
    risk: 'high',
    impact: 'निश्चित वेळेअभावी कामाचा वेग आणि दर्जा याबद्दल गैरसमज होऊ शकतो.',
    replacementHint: 'नेमकी लॉन्च तारीख किंवा आठवडे सांगा.',
  },
  {
    term: 'साधे',
    risk: 'medium',
    impact: '"साधे" हा शब्द अस्पष्ट आहे — नेमकी पाने आणि फीचर्स स्पष्ट नाहीत.',
    replacementHint: 'पहिल्या टप्प्यातील नेमकी पाने व फीचर्स लिहा.',
  },
  {
    term: 'आधुनिक',
    risk: 'medium',
    impact: 'डिझाइनची आवड व्यक्तिनिष्ठ असते; संदर्भ उदाहरण आवश्यक आहे.',
    replacementHint: '२ संदर्भ वेबसाइट किंवा रंगांची पसंती द्या.',
  },
  {
    term: 'छान',
    risk: 'medium',
    impact: 'अस्पष्ट गुणवत्तेचा शब्द; मोजता येणारे निकष नाहीत.',
    replacementHint: 'पसंतीचे डिझाइन उदाहरण किंवा उद्दिष्ट सांगा.',
  },
  {
    term: 'जल्दी',
    risk: 'high',
    impact: 'निश्चित तारीख या हफ्ते न होने से समय-सीमा पर विवाद हो सकता है।',
    replacementHint: 'सटीक लॉन्च तारीख या हफ्ते तय करें।',
  },
  {
    term: 'तुरंत',
    risk: 'high',
    impact: 'अत्यधिक जल्दबाज़ी वाले शब्द में ठोस डिलीवरी तारीख नहीं है।',
    replacementHint: 'MVP की पक्की अंतिम तारीख तय करें।',
  },
  {
    term: 'सिंपल',
    risk: 'medium',
    impact: '"सिंपल" अस्पष्ट है — कितने पेज और फीचर्स चाहिए यह स्पष्ट नहीं है।',
    replacementHint: 'पहले वर्ज़न के सटीक पेज और फीचर्स बताएं।',
  },
  {
    term: 'मस्त',
    risk: 'medium',
    impact: 'डिज़ाइन पसंद स्पष्ट करने के लिए ठोस उदाहरण चाहिए।',
    replacementHint: '2 रेफरेंस वेबसाइट या रंग थीम साझा करें।',
  },
  {
    term: 'अच्छा',
    risk: 'medium',
    impact: 'अस्पष्ट गुणवत्ता शब्द; मापने योग्य मानदंड नहीं हैं।',
    replacementHint: 'रेफरेंस लिंक या स्पष्ट लक्ष्य बताएं।',
  },
  {
    term: 'बढ़िया',
    risk: 'medium',
    impact: 'अस्पष्ट गुणवत्ता शब्द; मापने योग्य मानदंड नहीं हैं।',
    replacementHint: 'रेफरेंस लिंक या स्पष्ट लक्ष्य बताएं।',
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
    regex: /(बजट\s*(?:नंतर|बाद\s*में)|खर्च\s*नंतर|किंमत\s*नंतर)/iu,
    category: 'budget',
    note: 'Budget explicitly deferred — approved cost range is still open.',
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

const URGENCY_CUE_REGEX =
  /(\b(?:urgent|asap|quickly|immediately|fast|jaldi|turant|lavkar|tatadine)\b|लवकर|तातडीने|त्वरित|लगेच|जल्दी|तुरंत|फटाफट)/iu;

function runStage4Clarification(
  text: string,
  stage3: ReturnType<typeof runStage3Requirements>,
  stage2: IntentStageResult,
  stage1: LanguageStageResult
) {
  const isMarathi = stage1.language.toLowerCase().includes('marathi');
  const isHindi = stage1.language.toLowerCase().includes('hinglish') || stage1.language.toLowerCase().includes('hindi');
  const hasUrgencyCue = URGENCY_CUE_REGEX.test(text);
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
    const onlyBudgetMissing = stage3.evidenceBudget.length === 0 && !missingBoth;
    const urgencyLabel = hasUrgencyCue
      ? isMarathi
        ? ' (तातडीचे काम नमूद आहे)'
        : isHindi
        ? ' (जल्दी/तुरंत बताया गया है)'
        : ' (urgency mentioned)'
      : '';

    const questionText = isMarathi
      ? missingBoth
        ? `निश्चित बजेट आणि लॉन्च तारीख (दिवस/आठवडे) काय आहे${urgencyLabel}?`
        : onlyBudgetMissing
        ? 'या कामासाठी निश्चित बजेट मर्यादा काय आहे?'
        : `नेमकी डिलिव्हरी तारीख किंवा आठवडे किती आहेत${urgencyLabel}?`
      : isHindi
      ? missingBoth
        ? `तय बजट और लॉन्च की पक्की तारीख (दिन/हफ्ते) क्या है${urgencyLabel}?`
        : onlyBudgetMissing
        ? 'इस काम के लिए तय बजट सीमा क्या है?'
        : `डिलीवरी की सटीक तारीख या कितने हफ्ते हैं${urgencyLabel}?`
      : missingBoth
      ? `What is the approved budget ceiling and exact target delivery date${urgencyLabel}?`
      : onlyBudgetMissing
      ? 'What is the confirmed budget range for this scope?'
      : `What is the exact launch deadline in weeks or calendar date${urgencyLabel}?`;

    const whyText = isMarathi
      ? 'बजेट आणि निश्चित अंतिम तारीख स्पष्ट असल्याशिवाय कामाचा आवाका आणि वेळापत्रक ठरवता येत नाही.'
      : isHindi
      ? 'बजट और पक्की समय-सीमा तय किए बिना स्कोप और शेड्यूल लॉक नहीं हो सकता।'
      : 'Scope sizing and sprint scheduling cannot be locked without firm commercial and time boundaries.';

    const opts = isMarathi
      ? ['₹25,000–₹40,000 · 3 आठवडे', '₹40,000–₹75,000 · 4–6 आठवडे', '₹75,000+ · 8 आठवडे']
      : isHindi
      ? ['₹25,000–₹40,000 · 3 हफ्ते', '₹40,000–₹75,000 · 4–6 हफ्ते', '₹75,000+ · 8 हफ्ते']
      : [
          '₹25,000–₹40,000 · 3 weeks',
          '₹40,000–₹75,000 · 4–6 weeks',
          '₹75,000+ · 8 weeks',
        ];

    addQuestion({
      id: 'q-timeline-budget',
      priority: 'Critical',
      dimension: 'timelineBudget',
      question: questionText,
      whyItMatters: whyText,
      quickOptions: opts,
      pointsValue: 15,
    });
  }

  // Always add a dedicated deadline question if client signaled urgency without giving a numeric duration
  if (hasUrgencyCue && stage3.evidenceTimeline.length === 0 && stage3.evidenceBudget.length > 0) {
    // Already covered above when timeline missing, skip duplicate
  } else if (hasUrgencyCue && stage3.evidenceTimeline.length === 0) {
    // Ensure explicit deadline clarification exists even if budget/timeline combined question is present
    const alreadyAsksDeadline = questions.some((q) =>
      /(deadline|date|weeks|तारीख|आठवडे|हफ्ते|कधी)/iu.test(q.question)
    );
    if (!alreadyAsksDeadline) {
      addQuestion({
        id: 'q-urgent-deadline',
        priority: 'Critical',
        dimension: 'timelineBudget',
        question: isMarathi
          ? 'तुम्ही तातडीचे नमूद केले आहे — पहिला टप्पा (MVP) नेमक्या किती दिवसांत हवा?'
          : isHindi
          ? 'आपने जल्दी कहा है — पहला वर्ज़न (MVP) ठीक कितने दिनों या हफ्तों में चाहिए?'
          : 'You mentioned urgency — what is the exact target launch date or day count?',
        whyItMatters: isMarathi
          ? 'अंदाजे घाईऐवजी नेमकी तारीख ठरल्यास कामाची व्याप्ती योग्य ठेवता येते.'
          : isHindi
          ? 'सटीक तारीख तय होने से डिलीवरी और फीचर्स पर गलतफहमी नहीं होती।'
          : 'Turns vague urgency into a verifiable delivery commitment.',
        quickOptions: isMarathi
          ? ['48 तास (फक्त 1-पेज MVP)', '2 आठवडे', '1 महिना']
          : isHindi
          ? ['48 घंटे (1-पेज MVP)', '2 हफ्ते', '1 महीना']
          : ['48 hours (1-page MVP)', '2 weeks', '1 month'],
        pointsValue: 7,
      });
    }
  }

  if (featureReqs.length < 2) {
    addQuestion({
      id: 'q-core-features',
      priority: 'Critical',
      dimension: 'coreFeatures',
      question: isMarathi
        ? 'पहिल्या टप्प्यात कोणती नेमकी पाने किंवा मुख्य फीचर्स हवी आहेत?'
        : isHindi
        ? 'पहले वर्ज़न में कौन-से सटीक पेज या मुख्य फीचर्स चाहिए?'
        : 'Which exact pages, screens, or user actions must ship in the first release?',
      whyItMatters: isMarathi
        ? 'अनावश्यक बदल टाळून तपासता येणारे कामाचे टप्पे निश्चित होतात.'
        : isHindi
        ? 'स्कोप क्रीप रुकता है और स्पष्ट डिलीवरेबल्स तय होते हैं।'
        : 'Prevents scope creep and replaces implicit feature expectations with testable deliverables.',
      quickOptions: isMarathi
        ? ['5 पाने + संपर्क फॉर्म + नकाशा', 'मेनू/कॅटलॉग + WhatsApp ऑर्डर', 'लॉगिन + डॅशबोर्ड']
        : isHindi
        ? ['5 पेज + संपर्क फॉर्म + मैप', 'कैटलॉग + WhatsApp ऑर्डर', 'लॉगिन + डैशबोर्ड']
        : [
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
      question: isMarathi
        ? stage2.domain === 'Mobile App'
          ? 'हे अॅप फक्त Android, दोन्ही (Android + iOS), की मोबाइल वेबसाइट असावे?'
          : 'तुमची कोणती पसंतीची टेक्नॉलॉजी, CMS किंवा होस्टिंग आहे का?'
        : isHindi
        ? stage2.domain === 'Mobile App'
          ? 'क्या ऐप केवल Android, दोनों (Android + iOS), या मोबाइल वेब ऐप (PWA) चाहिए?'
          : 'क्या आपकी कोई पसंदीदा टेक्नॉलॉजी, CMS या होस्टिंग है?'
        : stage2.domain === 'Mobile App'
        ? 'Should the app target Android only, iOS & Android cross-platform, or a mobile-first web app (PWA)?'
        : 'Do you have a preferred tech stack, CMS, or hosting constraint?',
      whyItMatters: isMarathi
        ? 'प्लॅटफॉर्म निवडीवर खर्च, वेळ आणि भविष्यातील देखभाल ठरते.'
        : isHindi
        ? 'प्लेटफ़ॉर्म के चयन से मेहनत, समय और खर्च तय होता है।'
        : 'Platform choice drives effort, store review lead time, and ongoing maintenance cost.',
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
      question: isMarathi
        ? 'मुख्य वापरकर्ते कोण आहेत आणि त्यांनी पहिली कोणती कृती करावी?'
        : isHindi
        ? 'मुख्य यूज़र्स कौन हैं और उन्हें सबसे पहले क्या करना है?'
        : 'Who are the primary end users, and what single action should they complete first?',
      whyItMatters: isMarathi
        ? 'खऱ्या ग्राहकांनुसार डिझाइन आणि माहितीची मांडणी ठरते.'
        : isHindi
        ? 'असली यूज़र्स के हिसाब से डिज़ाइन और फ्लो तय होता है।'
        : 'Information architecture, tone, and conversion flow depend on the real audience.',
      quickOptions: isMarathi
        ? ['स्थानिक ग्राहक (बुकिंग/चौकशी)', 'ऑनलाइन खरेदीदार', 'B2B कोटेशन मागणारे ग्राहक']
        : isHindi
        ? ['स्थानीय ग्राहक (बुकिंग/पूछताछ)', 'ऑनलाइन खरीदार', 'B2B कोटेशन मांगने वाले']
        : [
            'Local walk-in customers booking visits',
            'B2B decision makers requesting quotes',
            'Repeat shoppers placing mobile orders',
          ],
      pointsValue: 12,
    });
  }

  for (const vt of vagueTerms.slice(0, 3)) {
    const isUrgencyTerm =
      /^(quickly|asap|urgent|fast|lavkar|jaldi|लवकर|तातडीने|त्वरित|जल्दी|तुरंत)$/iu.test(
        vt.term
      );
    const isSimpleTerm = /^(simple|साधे|सिंपल)$/iu.test(vt.term);
    addQuestion({
      id: `q-vague-${vt.id}`,
      priority: vt.risk === 'high' ? 'Critical' : 'Medium',
      dimension: 'resolvedAmbiguities',
      linkedVagueId: vt.id,
      question: isMarathi
        ? `"${vt.term}" या शब्दाऐवजी नेमके मोजता येणारे उद्दिष्ट काय आहे?`
        : isHindi
        ? `"${vt.term}" शब्द के बदले सटीक मापने योग्य लक्ष्य क्या होगा?`
        : `Clarify the subjective term "${vt.term}" — what measurable criterion defines success?`,
      whyItMatters: vt.impact,
      quickOptions: isUrgencyTerm
        ? isMarathi
          ? ['पक्की मर्यादा: 2 आठवडे (MVP)', 'टप्प्याटप्प्याने: 3 आठवडे', '30 दिवसांत लवचिक']
          : isHindi
          ? ['पक्की सीमा: 2 हफ्ते (MVP)', 'चरणबद्ध: 3 हफ्ते', '30 दिन में लचीला']
          : ['Hard cutoff: 2 weeks (MVP)', 'Phased: core in 3 weeks', 'Flexible within 30 days']
        : isSimpleTerm
        ? isMarathi
          ? ['कमाल 4 मुख्य पाने', 'एका पायरीची बुकिंग/ऑर्डर', 'MVP मध्ये अॅडमिन पॅनेल नाही']
          : isHindi
          ? ['अधिकतम 4 मुख्य पेज', 'सिंगल-स्टेप ऑर्डर फ्लो', 'MVP में एडमिन लॉगिन नहीं']
          : ['Max 4 core screens', 'Single-flow checkout only', 'Zero admin login for MVP']
        : isMarathi
        ? ['2 संदर्भ वेबसाइट लिंक द्या', 'स्वच्छ आणि साधे डिझाइन', 'डार्क प्रोफेशनल थीम']
        : isHindi
        ? ['2 रेफरेंस वेबसाइट लिंक दें', 'साफ़ और सिंपल डिज़ाइन', 'डार्क प्रोफेशनल थीम']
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
      question: isMarathi
        ? 'नवीन बुकिंग किंवा ऑर्डर कोठे यावी (ईमेल, WhatsApp की डॅशबोर्ड)?'
        : isHindi
        ? 'नई बुकिंग या ऑर्डर कहाँ आनी चाहिए (ईमेल, WhatsApp या डैशबोर्ड)?'
        : 'Where should new appointment bookings or orders be delivered (Email, WhatsApp, or database dashboard)?',
      whyItMatters: isMarathi
        ? 'डिझाइन मंजुरीनंतर बँकएंड कामाचा गोंधळ टळतो.'
        : isHindi
        ? 'UI अप्रूवल के बाद बैकएंड इंटीग्रेशन का खर्च छूटता नहीं।'
        : 'Avoids missing backend integration effort after UI approval.',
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
      question: isMarathi
        ? 'डोमेन, होस्टिंग आणि API खाती कोणाच्या नावावर आणि खर्चाने असतील?'
        : isHindi
        ? 'डोमेन, होस्टिंग और API अकाउंट का मालिक कौन होगा और भुगतान कौन करेगा?'
        : 'Who will own and pay for the domain, hosting account, and third-party APIs?',
      whyItMatters: isMarathi
        ? 'प्रोजेक्ट हस्तांतरण आणि चालू खर्च स्पष्ट राहतात.'
        : isHindi
        ? 'हैंडओवर साफ़ रहता है और आगे के खर्च स्पष्ट होते हैं।'
        : 'Keeps handover clean and clarifies recurring operational charges.',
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
    return typeof val === 'string' && !isUndecidedAnswer(val);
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

  const hasUnresolvedTimelineOrBudget =
    (stage3.evidenceTimeline.length === 0 || stage3.evidenceBudget.length === 0) &&
    !answeredQuestions.some((q) => q.dimension === 'timelineBudget');
  const hasCriticalOpen = stage4.missingDecisions.some(
    (m) =>
      m.severity === 'critical' &&
      !answeredQuestions.some((q) => q.dimension === m.dimension)
  );

  let zone: ReadinessZone = 'BLOCKED';
  let gateLabel = 'BLOCKED — Targeted Clarification Required';
  if (total >= 80 && !hasUnresolvedTimelineOrBudget && !hasCriticalOpen) {
    zone = 'READY';
    gateLabel = 'READY — Builder-Ready Spec Unlocked';
  } else if (total >= 60) {
    zone = 'CAUTION';
    gateLabel =
      hasUnresolvedTimelineOrBudget || hasCriticalOpen
        ? 'CAUTION — Budget, Deadline or Foundational Item Open'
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
    stage2Intent,
    stage1Language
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
    assumptions_count: 0,
    thesis: 'Language ≠ Intent ≠ Requirements ≠ Readiness',
    privacy: {
      storage_mode: 'session-and-optional-cloud-firestore',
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

