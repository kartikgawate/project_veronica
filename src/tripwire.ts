import type { EditableBriefFields } from './step3';

export type TripwireCategory = 'New Scope' | 'Clarification' | 'Contradiction';
export type RiskLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export interface TripwireSample {
  id: string;
  label: string;
  categoryHint: TripwireCategory;
  text: string;
}

export interface TripwireMatch {
  id: string;
  clauseKey: string;
  category: TripwireCategory;
  clause: string;
  char_start: number;
  char_end: number;
  reason: string;
  impactNote: string;
  scheduleRisk: RiskLevel;
  costRisk: RiskLevel;
  scopeRisk: RiskLevel;
  suggestedEarsStatement?: string;
}

export interface TripwireImpactSummary {
  schedule: RiskLevel;
  cost: RiskLevel;
  scope: RiskLevel;
  overall: RiskLevel;
  headline: string;
}

export interface TripwireResult {
  inputText: string;
  matches: TripwireMatch[];
  counts: {
    newScope: number;
    clarification: number;
    contradiction: number;
  };
  impact: TripwireImpactSummary;
  emailReply: string;
  whatsappReply: string;
}

export const TRIPWIRE_SAMPLES: TripwireSample[] = [
  {
    id: 'sample-new-scope',
    label: 'New Scope',
    categoryHint: 'New Scope',
    text: 'Also add a login system, Razorpay payment gateway, and admin dashboard — same budget please.',
  },
  {
    id: 'sample-clarification',
    label: 'Clarification',
    categoryHint: 'Clarification',
    text: 'For the contact section, please use our WhatsApp number and list Monday to Saturday timings.',
  },
  {
    id: 'sample-contradiction',
    label: 'Contradiction',
    categoryHint: 'Contradiction',
    text: 'Actually skip the mobile version for now and we need everything done in 3 days instead of 3 weeks.',
  },
];

const RISK_ORDER: Record<RiskLevel, number> = {
  Low: 0,
  Medium: 1,
  High: 2,
  Critical: 3,
};

function maxRisk(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_ORDER[a] >= RISK_ORDER[b] ? a : b;
}

interface PatternRule {
  id: string;
  regex: RegExp;
  defaultCategory: TripwireCategory;
  inScopeCheck?: RegExp;
  reason: (clause: string, brief: EditableBriefFields) => string;
  impactNote: string;
  scheduleRisk: RiskLevel;
  costRisk: RiskLevel;
  scopeRisk: RiskLevel;
  toEars?: (clause: string) => string;
}

const FEATURE_RULES: PatternRule[] = [
  {
    id: 'login-auth',
    regex: /\b(?:user\s+)?(?:login\s+system|authentication|auth\s+system|sign[- ]?up\s+flow|user\s+accounts?|login)\b/i,
    defaultCategory: 'New Scope',
    inScopeCheck: /\b(login|auth|sign[- ]?up|account)\b/i,
    reason: () => 'Authentication and user account management are not listed in the active brief.',
    impactNote: 'Requires backend sessions, validation, password reset flows, and security testing.',
    scheduleRisk: 'High',
    costRisk: 'High',
    scopeRisk: 'Critical',
    toEars: (c) => `WHEN a user accesses protected features, the system SHALL enforce ${c}.`,
  },
  {
    id: 'payment-gateway',
    regex: /\b(?:Razorpay\s+payment\s+gateway|Stripe\s+payment\s+gateway|payment\s+gateway|Razorpay|Stripe|UPI\s+checkout|online\s+payments?)\b/i,
    defaultCategory: 'New Scope',
    inScopeCheck: /\b(payment|razorpay|stripe|upi|checkout)\b/i,
    reason: () => 'Payment processing is not listed in the current requested scope.',
    impactNote: 'Adds KYC/API setup, webhook handling, failure recovery, and billing QA.',
    scheduleRisk: 'High',
    costRisk: 'Critical',
    scopeRisk: 'Critical',
    toEars: (c) => `WHEN a customer confirms checkout, the system SHALL process payment via ${c}.`,
  },
  {
    id: 'admin-dashboard',
    regex: /\badmin\s+(?:dashboard|panel|portal|console)\b/i,
    defaultCategory: 'New Scope',
    inScopeCheck: /\badmin\s+(?:dashboard|panel|portal|console)\b/i,
    reason: () => 'Staff admin dashboard is absent from the active Included Features.',
    impactNote: 'Introduces CRUD screens, access controls, data tables, and extra QA effort.',
    scheduleRisk: 'High',
    costRisk: 'High',
    scopeRisk: 'Critical',
    toEars: (c) => `WHERE authorized staff manage records, the system SHALL provide an ${c}.`,
  },
  {
    id: 'inventory-invoice',
    regex: /\b(?:inventory\s+management|invoice\s+generator|billing\s+module|GST\s+billing|PDF\s+export)\b/i,
    defaultCategory: 'New Scope',
    inScopeCheck: /\b(inventory|invoice|billing|pdf\s+export)\b/i,
    reason: () => 'Operational back-office feature is outside the active release scope.',
    impactNote: 'Adds data modeling, reporting logic, and print/export verification.',
    scheduleRisk: 'Medium',
    costRisk: 'High',
    scopeRisk: 'High',
    toEars: (c) => `The system SHALL support ${c} as an approved add-on capability.`,
  },
  {
    id: 'chatbot-analytics',
    regex: /\b(?:AI\s+chatbot|chatbot|live\s+GPS\s+tracking|GPS\s+tracking|real[- ]?time\s+tracking|order\s+tracking|push\s+notifications?|blog\s+CMS|multi[- ]?language\s+support|SMS\s+integration|email\s+automation|analytics\s+dashboard)\b/gi,
    defaultCategory: 'New Scope',
    inScopeCheck: /\b(chatbot|gps\s+tracking|real[- ]?time\s+tracking|order\s+tracking|push\s+notification|blog|cms|multi[- ]?language|sms\s+integration|email\s+automation|analytics\s+dashboard)\b/i,
    reason: () => 'External automation, tracking, or content system is not listed in Included Features.',
    impactNote: 'Requires extra service configuration, backend integration, and QA testing.',
    scheduleRisk: 'Medium',
    costRisk: 'Medium',
    scopeRisk: 'High',
    toEars: (c) => `The system SHALL integrate ${c} upon add-on approval.`,
  },
  {
    id: 'mobile-app-addon',
    regex: /\b(?:native\s+mobile\s+app|android\s+app|ios\s+app|play\s+store\s+publish(?:ing)?)\b/i,
    defaultCategory: 'New Scope',
    inScopeCheck: /\b(android\s+app|ios\s+app|native\s+mobile|flutter|react\s+native)\b/i,
    reason: () => 'Native mobile app delivery was not part of the active project brief.',
    impactNote: 'Significantly increases build complexity, store compliance, and release time.',
    scheduleRisk: 'Critical',
    costRisk: 'Critical',
    scopeRisk: 'Critical',
    toEars: (c) => `The system SHALL deliver ${c} as a separately scoped workstream.`,
  },
];

const CLARIFICATION_RULES: PatternRule[] = [
  {
    id: 'whatsapp-contact',
    regex: /\bWhatsApp\s+(?:number|link|button|chat)\b/i,
    defaultCategory: 'Clarification',
    reason: () => 'Specifies the exact contact channel detail for an existing contact/CTA section.',
    impactNote: 'Low effort refinement; confirms link destination without adding a new system.',
    scheduleRisk: 'Low',
    costRisk: 'Low',
    scopeRisk: 'Low',
  },
  {
    id: 'business-timings',
    regex: /\b(?:Monday\s+to\s+Saturday\s+timings|business\s+hours|opening\s+hours|clinic\s+timings|office\s+timings|timings)\b/i,
    defaultCategory: 'Clarification',
    reason: () => 'Provides operational copy details (hours of operation) for an existing section.',
    impactNote: 'Content-only clarification; zero structural or architectural impact.',
    scheduleRisk: 'Low',
    costRisk: 'Low',
    scopeRisk: 'Low',
  },
  {
    id: 'brand-copy-details',
    regex: /\b(?:brand\s+colors?|font\s+preference|address\s+details|phone\s+number|email\s+address|social\s+links?|footer\s+links?|map\s+pin)\b/i,
    defaultCategory: 'Clarification',
    reason: () => 'Supplies concrete contact or styling inputs for items in the current brief.',
    impactNote: 'Safe inline adjustment during normal UI assembly.',
    scheduleRisk: 'Low',
    costRisk: 'Low',
    scopeRisk: 'Low',
  },
];

const CONTRADICTION_RULES: PatternRule[] = [
  {
    id: 'same-budget-freeze',
    regex: /\b(?:same\s+budget(?:\s+please)?|no\s+extra\s+(?:cost|charge|budget)|without\s+extra\s+cost|for\s+free|keep\s+the\s+same\s+price)\b/gi,
    defaultCategory: 'Contradiction',
    reason: (_c, brief) =>
      brief.budget && brief.budget !== 'To be confirmed'
        ? `Attempts to hold the active budget (${brief.budget}) fixed while altering scope.`
        : 'Freezes pricing while simultaneously introducing unapproved extra work.',
    impactNote: 'Direct commercial conflict; added effort cannot be absorbed safely under fixed cost.',
    scheduleRisk: 'Medium',
    costRisk: 'Critical',
    scopeRisk: 'High',
  },
  {
    id: 'skip-mobile',
    regex: /\b(?:skip|drop|remove|ignore|forget|cut|omit|without)\s+(?:the\s+)?mobile(?:\s+(?:version|responsiveness|view|support|layout|design|app|site))?\b/gi,
    defaultCategory: 'Contradiction',
    reason: (_c, brief) =>
      /mobile|responsive/i.test(brief.includedFeatures + ' ' + brief.technicalConstraints)
        ? 'Reverses the mobile responsiveness requirement in the current brief.'
        : 'Removes baseline mobile support, conflicting with standard multi-device web delivery.',
    impactNote: 'Creates UX/SEO regressions and risks rework once mobile visitors test the site.',
    scheduleRisk: 'Low',
    costRisk: 'Medium',
    scopeRisk: 'High',
  },
  {
    id: 'timeline-compression',
    regex: /\b(?:(?:make|move|set|change|push)\s+(?:the\s+)?deadline\s+(?:to\s+)?\d+\s*(?:hours?|days?|weeks?|months?)(?:\s+instead\s+of\s+\d+\s*(?:hours?|days?|weeks?|months?))?|(?:done\s+in\s+)?\d+\s*(?:hours?|days?|weeks?|months?)\s+instead\s+of\s+\d+\s*(?:hours?|days?|weeks?|months?)|cut\s+the\s+deadline|need\s+it\s+tomorrow|earlier\s+deadline|sooner\s+than\s+planned)\b/gi,
    defaultCategory: 'Contradiction',
    reason: (_c, brief) =>
      brief.timelineDeadline && brief.timelineDeadline !== 'To be confirmed'
        ? `Directly contradicts the current requested timeline (${brief.timelineDeadline}).`
        : 'Compresses schedule aggressively without reducing deliverable scope.',
    impactNote: 'Severe delivery risk; requires dropping features or adding dedicated sprint capacity.',
    scheduleRisk: 'Critical',
    costRisk: 'High',
    scopeRisk: 'High',
  },
  {
    id: 'drop-feature',
    regex: /\b(?:skip|cancel|drop|remove|cut|omit)\s+(?:the\s+)?(?:online\s+)?(?:booking|bookings|appointment|appointments|payment|payments|menu|catalog|gallery|contact(?:\s+form)?|search|filter|filters|notifications?|maps?|order\s+tracking|tracking|delivery|reviews?|dashboard|admin|login|checkout|cart|whatsapp)\b/gi,
    defaultCategory: 'Contradiction',
    reason: () => 'Removes or conflicts with a feature tracked in the current brief.',
    impactNote: 'Changes requested deliverables and requires written confirmation before development continues.',
    scheduleRisk: 'Medium',
    costRisk: 'Medium',
    scopeRisk: 'High',
  },
];

function extractNumericDays(text: string): number | null {
  const m = text.match(/(\d+)\s*(hour|hours|day|days|week|weeks|month|months)/i);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit.startsWith('hour')) return n / 24;
  if (unit.startsWith('day')) return n;
  if (unit.startsWith('week')) return n * 7;
  if (unit.startsWith('month')) return n * 30;
  return null;
}

function buildPoliteReplies(
  matches: TripwireMatch[],
  brief: EditableBriefFields,
  isSignedOff = false
): { emailReply: string; whatsappReply: string } {
  const scopeLabel = isSignedOff ? 'agreed scope' : 'current requested scope';
  const briefLabel = isSignedOff ? 'original approved brief' : 'current brief';
  const newScope = matches.filter((m) => m.category === 'New Scope');
  const clarifications = matches.filter((m) => m.category === 'Clarification');
  const contradictions = matches.filter((m) => m.category === 'Contradiction');

  if (matches.length === 0) {
    const emptyMsg =
      `Thanks for the follow-up message! We checked it against the ${scopeLabel} and did not flag any new scope additions or timeline conflicts. We will proceed with the current plan.`;
    return { emailReply: emptyMsg, whatsappReply: emptyMsg };
  }

  // Standard Email
  const emailLines: string[] = [
    `Subject: Scope & Schedule Check — ${brief.projectTitle}`,
    '',
    'Hi,',
    '',
    `Thanks for sending over these updates. We checked them against the ${scopeLabel} so there are no surprises later:`,
    '',
  ];

  if (clarifications.length > 0) {
    emailLines.push('1. Clarifications (Included — No Extra Cost)');
    clarifications.forEach((m) =>
      emailLines.push(`   - "${m.clause}" — noted and included in the ${scopeLabel}.`)
    );
    emailLines.push('');
  }

  if (newScope.length > 0) {
    emailLines.push('2. New Scope Requests (Separate Add-on Estimate)');
    newScope.forEach((m) =>
      emailLines.push(
        `   - "${m.clause}" — outside the ${scopeLabel}. We can log this as an optional add-on with an updated timeline and quote.`
      )
    );
    emailLines.push('');
  }

  if (contradictions.length > 0) {
    emailLines.push('3. Schedule / Constraint Conflicts to Confirm');
    contradictions.forEach((m) =>
      emailLines.push(`   - "${m.clause}" — ${m.reason}`)
    );
    emailLines.push('');
  }

  emailLines.push(
    `Please let us know whether you prefer to keep the ${briefLabel} or confirm the updated add-ons and timeline in writing.`
  );
  emailLines.push('');
  emailLines.push('Best regards,');

  // WhatsApp-Ready
  const waLines: string[] = [
    `Hi! Quick scope check on your latest message against *${brief.projectTitle}*:`,
    '',
  ];

  if (clarifications.length > 0) {
    waLines.push('*Noted (included):*');
    clarifications.forEach((m) => waLines.push(`• "${m.clause}"`));
    waLines.push('');
  }

  if (newScope.length > 0) {
    waLines.push('*New scope (add-on quote needed):*');
    newScope.forEach((m) => waLines.push(`• "${m.clause}"`));
    waLines.push('');
  }

  if (contradictions.length > 0) {
    waLines.push('*Conflicts with current plan:*');
    contradictions.forEach((m) => waLines.push(`• "${m.clause}" — ${m.reason}`));
    waLines.push('');
  }

  waLines.push(
    isSignedOff
      ? 'Should we keep the agreed scope as signed off, or send a quick add-on estimate for the extras?'
      : 'Should we keep the current requested scope, or send a quick add-on estimate for the extras?'
  );

  return {
    emailReply: emailLines.join('\n').trim(),
    whatsappReply: waLines.join('\n').trim(),
  };
}

/**
 * Deterministic scope-creep classifier.
 * Compares pasted follow-up text directly against active Editable Project Brief
 * fields and produces real JavaScript [char_start:char_end] offsets for EVERY match.
 */
export function analyzeFollowUpMessage(
  inputText: string,
  brief: EditableBriefFields,
  originalAnalyzedText: string,
  isSignedOff = false
): TripwireResult {
  const trimmed = inputText;
  const activeScopeBlob = `${brief.includedFeatures} ${brief.technicalConstraints} ${originalAnalyzedText}`;
  const matches: TripwireMatch[] = [];
  const usedRanges: Array<{ start: number; end: number }> = [];

  const overlaps = (start: number, end: number) =>
    usedRanges.some((r) => start < r.end && end > r.start);

  const runRuleSet = (rules: PatternRule[]) => {
    for (const rule of rules) {
      const baseFlags = rule.regex.flags.includes('g')
        ? rule.regex.flags
        : `${rule.regex.flags}g`;
      const rx = new RegExp(rule.regex.source, baseFlags);
      for (const m of trimmed.matchAll(rx)) {
        if (m.index === undefined) continue;
        const start = m.index;
        const end = start + m[0].length;
        if (overlaps(start, end)) continue;

        const alreadyInScope =
          rule.defaultCategory === 'New Scope' &&
          rule.inScopeCheck &&
          rule.inScopeCheck.test(activeScopeBlob);

        const category: TripwireCategory = alreadyInScope
          ? 'Clarification'
          : rule.defaultCategory;

        usedRanges.push({ start, end });
        const exactClause = trimmed.slice(start, end);

        matches.push({
          id: `tw-${rule.id}-${start}`,
          clauseKey: `${rule.id}:${exactClause.toLowerCase()}`,
          category,
          clause: exactClause,
          char_start: start,
          char_end: end,
          reason: alreadyInScope
            ? `"${exactClause}" already appears in the current brief; treating as a detail clarification.`
            : rule.reason(exactClause, brief),
          impactNote: alreadyInScope
            ? 'Confirms an existing requirement rather than introducing new build scope.'
            : rule.impactNote,
          scheduleRisk: alreadyInScope ? 'Low' : rule.scheduleRisk,
          costRisk: alreadyInScope ? 'Low' : rule.costRisk,
          scopeRisk: alreadyInScope ? 'Low' : rule.scopeRisk,
          suggestedEarsStatement:
            category === 'New Scope' && rule.toEars
              ? rule.toEars(exactClause)
              : undefined,
        });
      }
    }
  };

  // Evaluate contradictions first so direct conflicts always take priority
  runRuleSet(CONTRADICTION_RULES);
  runRuleSet(FEATURE_RULES);
  runRuleSet(CLARIFICATION_RULES);

  // Additional dynamic deadline comparison against active brief Timeline/Deadline
  const briefDays = extractNumericDays(brief.timelineDeadline);
  if (briefDays !== null) {
    const deadlineRx = /\b(?:in|within|by)\s+\d+\s*(?:hours?|days?|weeks?|months?)\b/gi;
    for (const deadlineCue of trimmed.matchAll(deadlineRx)) {
      if (deadlineCue.index === undefined) continue;
      const start = deadlineCue.index;
      const end = start + deadlineCue[0].length;
      const requestedDays = extractNumericDays(deadlineCue[0]);
      if (requestedDays !== null && requestedDays < briefDays && !overlaps(start, end)) {
        usedRanges.push({ start, end });
        const exactClause = trimmed.slice(start, end);
        matches.push({
          id: `tw-dyn-deadline-${start}`,
          clauseKey: `dyn-deadline:${exactClause.toLowerCase()}`,
          category: 'Contradiction',
          clause: exactClause,
          char_start: start,
          char_end: end,
          reason: `Shortens delivery below the current requested timeline (${brief.timelineDeadline}).`,
          impactNote: 'Compressed window requires scope reduction or rush capacity.',
          scheduleRisk: 'Critical',
          costRisk: 'High',
          scopeRisk: 'High',
        });
      }
    }
  }

  matches.sort((a, b) => a.char_start - b.char_start);

  const counts = {
    newScope: matches.filter((m) => m.category === 'New Scope').length,
    clarification: matches.filter((m) => m.category === 'Clarification').length,
    contradiction: matches.filter((m) => m.category === 'Contradiction').length,
  };

  let schedule: RiskLevel = 'Low';
  let cost: RiskLevel = 'Low';
  let scope: RiskLevel = 'Low';
  for (const m of matches) {
    schedule = maxRisk(schedule, m.scheduleRisk);
    cost = maxRisk(cost, m.costRisk);
    scope = maxRisk(scope, m.scopeRisk);
  }
  const overall = maxRisk(maxRisk(schedule, cost), scope);

  const scopeWord = isSignedOff ? 'agreed scope' : 'current requested scope';
  let headline = `No scope creep or conflicts detected against the ${scopeWord}.`;
  if (counts.contradiction > 0 && counts.newScope > 0) {
    headline = 'Both unapproved scope additions and direct brief conflicts detected — pause build until re-aligned.';
  } else if (counts.contradiction > 0) {
    headline = 'Direct contradiction with the current timeline, budget, or constraint — confirm change in writing.';
  } else if (counts.newScope > 0) {
    headline = `Unstated features detected outside the ${scopeWord} — quote as Add-on Deliverables before building.`;
  } else if (counts.clarification > 0) {
    headline = `Follow-up refines items in the ${scopeWord} — safe to incorporate.`;
  }

  const { emailReply, whatsappReply } = buildPoliteReplies(matches, brief, isSignedOff);

  return {
    inputText: trimmed,
    matches,
    counts,
    impact: { schedule, cost, scope, overall, headline },
    emailReply,
    whatsappReply,
  };
}
