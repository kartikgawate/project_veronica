import type { AnalysisResult, ProjectDomain } from './types';

export type SimulatorTimelineKey = '48h' | '2w' | '2m';

export interface BriefFeatureEvaluation {
  feature: string;
  included: boolean;
  note: string;
}

export interface TimelineReality {
  key: SimulatorTimelineKey;
  label: string;
  briefDeadlineValue: string;
  outOfScopeAddition: string;
  subtitle: string;
  deliverableScope: string;
  effortMultiplier: string;
  hiddenRisks: string;
  revisionAllowance: string;
  optionalExtrasNote: string;
  getAlignmentClause: (
    domain: ProjectDomain,
    urgencyPhrase: string,
    briefFeatures?: string[]
  ) => string;
  clientExpectation: {
    deliverableScope: string;
    effortMultiplier: string;
    hiddenRisks: string;
    revisionAllowance: string;
    alignmentNote: string;
  };
}

export const MANUAL_URGENCY_OPTIONS = [
  'ASAP',
  'quickly',
  'urgent',
  'jaldi',
  'lavkar',
  'लवकर',
  'तातडीने',
  'जल्दी',
  'तुरंत',
  'fast',
  'immediately',
] as const;

const URGENCY_REGEX =
  /(?:^|[^\p{L}\p{N}])(ASAP|quickly|urgent|urgently|jaldi|lavkar|लवकर|तातडीने|त्वरित|लगेच|जल्दी|तुरंत|fast|immediately)(?=$|[^\p{L}\p{N}])/giu;

export function detectUrgencyPhrases(text: string): string[] {
  const seen = new Set<string>();
  const matches: string[] = [];
  for (const m of text.matchAll(URGENCY_REGEX)) {
    const token = m[1];
    const lower = token.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      matches.push(token);
    }
  }
  return matches;
}

/**
 * Extracts ONLY features explicitly stated in the client's brief or edited Included Features field.
 * Never invents unrequested backend/admin/ML features.
 */
export function extractClientBriefFeatures(
  analysis: AnalysisResult,
  includedFeaturesField?: string
): string[] {
  const seen = new Set<string>();
  const items: string[] = [];

  const addUnique = (raw: string) => {
    const cleaned = raw.trim().replace(/^[•\-*\d.)\s]+/, '').trim();
    if (cleaned.length < 3) return;
    const lower = cleaned.toLowerCase();
    if (lower === 'to be confirmed' || lower === 'tbd' || lower === 'tbc') return;
    if (seen.has(lower)) return;
    seen.add(lower);
    items.push(cleaned);
  };

  for (const req of analysis.stage3Requirements.explicit) {
    if (req.category === 'asset') continue;
    addUnique(req.evidence);
  }

  if (includedFeaturesField && !/to be confirmed/i.test(includedFeaturesField)) {
    for (const part of includedFeaturesField.split(/[;\n,]+/)) {
      addUnique(part);
    }
  }

  return items;
}

/**
 * Evaluates whether each feature explicitly requested in the client's brief fits
 * inside the chosen timeline window or should move to a later phase.
 */
export function evaluateFeaturesForTimeline(
  features: string[],
  timelineKey: SimulatorTimelineKey
): BriefFeatureEvaluation[] {
  const COMPLEX_PATTERN =
    /\b(payment|razorpay|stripe|upi|login|auth|admin|dashboard|inventory|billing|invoice|booking|calendar|multi-?user|tracking|delivery|chat|sms|whatsapp\s*api|android\s*app|ios\s*app|mobile\s*app)\b|ऑनलाइन\s*पेमेंट|पेमेंट|डिलीवरी|बुकिंग|लॉगिन|डॅशबोर्ड|डैशबोर्ड/iu;
  const MEDIUM_PATTERN = /\b(gallery|form|contact|maps?|menu|catalog|reviews?|search|filter|pages?|screens?)\b|गॅलरी|गैलरी|मेन्यू|संपर्क/iu;

  return features.map((feature, index) => {
    const isComplex = COMPLEX_PATTERN.test(feature);
    const isMedium = MEDIUM_PATTERN.test(feature);

    if (timelineKey === '48h') {
      if (isComplex) {
        return {
          feature,
          included: false,
          note: 'Moved to later phase — too complex to test safely in 48 hours.',
        };
      }
      if (index < 2) {
        return {
          feature,
          included: true,
          note: 'Included in the 48-hour core release.',
        };
      }
      return {
        feature,
        included: false,
        note: 'Moved to later phase to keep the 48-hour launch on time.',
      };
    }

    if (timelineKey === '2w') {
      if (isComplex && index >= 2) {
        return {
          feature,
          included: false,
          note: 'Moved to later phase unless narrowed to a simple flow or given extra time.',
        };
      }
      return {
        feature,
        included: true,
        note: isMedium
          ? 'Included in the 2-week release with cross-device QA.'
          : 'Included in the 2-week core build.',
      };
    }

    // 2m
    return {
      feature,
      included: true,
      note: 'Included in the 2-month schedule with full testing and review.',
    };
  });
}

export const TIMELINE_REALITIES: Record<SimulatorTimelineKey, TimelineReality> = {
  '48h': {
    key: '48h',
    label: '48 Hours',
    briefDeadlineValue: '48 hours (focused core MVP)',
    outOfScopeAddition:
      '48-hour cap moves secondary requested items to a later phase. Extras not in the brief are optional and separately scoped.',
    subtitle: 'Core brief items only · 1 revision · secondary items later',
    deliverableScope:
      'Focused first version covering only the highest-priority items explicitly stated in your brief, using a clean mobile-ready layout.',
    effortMultiplier: '1.0× focused sprint (rush window)',
    hiddenRisks:
      'No buffer for late client assets, copy changes, or unapproved extras; QA focuses on primary screens only.',
    revisionAllowance: '1 consolidated revision pass',
    optionalExtrasNote:
      'Optional (only if you request later): extra pages, integrations, analytics, or automation.',
    getAlignmentClause: (domain, urgencyPhrase, briefFeatures = []) => {
      const list =
        briefFeatures.length > 0
          ? briefFeatures.slice(0, 2).join(', ')
          : 'the top priority items from your brief';
      return `To honor "${urgencyPhrase}" for this ${domain} request, the 48-hour release covers ${list} with 1 revision pass. Remaining items move to a follow-up phase.`;
    },
    clientExpectation: {
      deliverableScope:
        'Expects every requested item finished and tested inside 48 hours without trimming scope.',
      effortMultiplier: '3.5×–5× compressed workload',
      hiddenRisks:
        'Missing assets stall launch immediately and rushed checks increase post-launch fixes.',
      revisionAllowance: 'Open-ended "quick tweaks" expected within 48 hours',
      alignmentNote:
        'Without locking which requested items ship first, a 48-hour launch creates conflicting expectations.',
    },
  },
  '2w': {
    key: '2w',
    label: '2 Weeks',
    briefDeadlineValue: '2 weeks (core requested scope)',
    outOfScopeAddition:
      '2-week schedule covers the requested brief items listed as Included. Any unrequested extras remain optional add-ons.',
    subtitle: 'Most requested items · responsive QA · 2 revisions',
    deliverableScope:
      'Responsive build covering the included items from your brief with structured feedback and cross-device testing.',
    effortMultiplier: '1.0× standard sprint cadence',
    hiddenRisks:
      'Late feedback or delayed content beyond 24 hours shifts the 2-week target day-for-day.',
    revisionAllowance: '2 structured revision passes',
    optionalExtrasNote:
      'Optional (only if you request later): custom dashboards, extra integrations, or additional languages.',
    getAlignmentClause: (domain, urgencyPhrase, briefFeatures = []) => {
      const list =
        briefFeatures.length > 0
          ? briefFeatures.slice(0, 4).join(', ')
          : 'the confirmed items from your brief';
      return `To replace "${urgencyPhrase}" with a firm ${domain} schedule, delivery is locked to 2 weeks covering ${list} and 2 feedback cycles upon timely asset handover.`;
    },
    clientExpectation: {
      deliverableScope:
        'Expects the full 2-week build plus last-minute additions inside the same 2-week window.',
      effortMultiplier: '1.8×–2.5× hidden rework risk',
      hiddenRisks:
        'Adding new requests mid-sprint delays testing and risks missing the 2-week target.',
      revisionAllowance: 'Unlimited visual and flow changes during the 2 weeks',
      alignmentNote:
        'Listing which requested items are inside the 2-week window keeps feedback timely and predictable.',
    },
  },
  '2m': {
    key: '2m',
    label: '2 Months',
    briefDeadlineValue: '2 months (full requested scope + testing)',
    outOfScopeAddition:
      '2-month schedule covers all requested items in the current brief. Post-handover extras remain optional.',
    subtitle: 'All requested items · staged reviews · full testing',
    deliverableScope:
      'Complete implementation of all requested items from your brief with milestone reviews, thorough testing, and controlled launch.',
    effortMultiplier: '1.0× full delivery cycle',
    hiddenRisks:
      'External approvals or changing requirements mid-project can still shift milestones if not confirmed early.',
    revisionAllowance: '3 milestone review cycles + sign-off',
    optionalExtrasNote:
      'Optional (only if you request later): ongoing maintenance, future modules, or growth experiments.',
    getAlignmentClause: (domain, urgencyPhrase, briefFeatures = []) => {
      const list =
        briefFeatures.length > 0
          ? briefFeatures.join(', ')
          : 'all requested items in your brief';
      return `Rather than targeting "${urgencyPhrase}" for this ${domain} build, a 2-month schedule covers ${list} with staged reviews, testing, and controlled launch.`;
    },
    clientExpectation: {
      deliverableScope:
        'Expects every requested item finished to full 2-month quality on a much shorter timeline.',
      effortMultiplier: '2.5×–4× underestimated complexity',
      hiddenRisks:
        'Compressing a 2-month scope leads to skipped testing, rework, and avoidable launch bugs.',
      revisionAllowance: 'Continuous scope changes without milestone approval',
      alignmentNote:
        'Approving each requested item by milestone keeps quality, schedule, and budget aligned.',
    },
  },
};

export const TIMELINE_ORDER: SimulatorTimelineKey[] = ['48h', '2w', '2m'];
