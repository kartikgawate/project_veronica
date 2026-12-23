import type { ProjectDomain } from './types';

export type SimulatorTimelineKey = '48h' | '2w' | '2m';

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
  getAlignmentClause: (domain: ProjectDomain, urgencyPhrase: string) => string;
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
  'fast',
  'immediately',
] as const;

const URGENCY_REGEX = /\b(ASAP|quickly|urgent|jaldi|fast|immediately)\b/gi;

export function detectUrgencyPhrases(text: string): string[] {
  const seen = new Set<string>();
  const matches: string[] = [];
  for (const m of text.matchAll(URGENCY_REGEX)) {
    const lower = m[0].toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      matches.push(m[0]);
    }
  }
  return matches;
}

export const TIMELINE_REALITIES: Record<SimulatorTimelineKey, TimelineReality> = {
  '48h': {
    key: '48h',
    label: '48 Hours',
    briefDeadlineValue: '48 hours (1-page static MVP)',
    outOfScopeAddition:
      '48-hour cap excludes custom backend, database, multi-page flows, login/auth, payment integration, and copywriting.',
    subtitle: '1-page static MVP · template UI · single CTA · 1 revision',
    deliverableScope:
      '1-page static MVP using a clean template UI, single core call-to-action, and mobile-safe layout with client-provided copy.',
    effortMultiplier: '1.0× focused sprint (rush window)',
    hiddenRisks:
      'Zero buffer for late content/assets, copy rewrites, or custom third-party integrations; QA limited to primary viewports.',
    revisionAllowance: '1 consolidated revision pass',
    getAlignmentClause: (domain, urgencyPhrase) =>
      `To honor "${urgencyPhrase}" for this ${domain} request, the 48-hour release covers a single-page static MVP with 1 revision pass; additional screens, backend logic, and custom integrations move to a follow-up update.`,
    clientExpectation: {
      deliverableScope:
        'Full custom multi-section product launched immediately with polished assets and all implied workflows.',
      effortMultiplier: '3.5×–5× compressed workload',
      hiddenRisks:
        'Scope overflow, rushed accessibility/QA gaps, missing client assets stalling launch, and burnout rework.',
      revisionAllowance: 'Open-ended "quick tweaks" expected',
      alignmentNote:
        'Without a written MVP cap, "48 hours" sets conflicting quality and feature expectations.',
    },
  },
  '2w': {
    key: '2w',
    label: '2 Weeks',
    briefDeadlineValue: '2 weeks (multi-page responsive build)',
    outOfScopeAddition:
      '2-week cap excludes persistent backend database, user authentication, admin dashboard, and native app store publishing.',
    subtitle: 'Multi-page responsive build · custom UI · core workflows · 2 revisions',
    deliverableScope:
      'Multi-page responsive build with custom UI polish, core client-facing workflows, embedded maps/forms, and cross-device QA.',
    effortMultiplier: '1.0× standard sprint cadence',
    hiddenRisks:
      'Delayed brand assets or stakeholder feedback beyond 24 hours shifts launch day proportionally; external API approvals add lead time.',
    revisionAllowance: '2 structured revision passes',
    getAlignmentClause: (domain, urgencyPhrase) =>
      `To replace "${urgencyPhrase}" with a firm ${domain} schedule, delivery is locked to 2 weeks covering the agreed multi-page responsive build and 2 consolidated feedback cycles upon timely asset handover.`,
    clientExpectation: {
      deliverableScope:
        'Everything live end-to-end with flexible last-minute feature additions inside the same delivery window.',
      effortMultiplier: '1.8×–2.5× hidden rework risk',
      hiddenRisks:
        'Mid-sprint feature requests push QA out, causing missed dates and surprise invoice friction.',
      revisionAllowance: 'Unlimited visual and flow changes',
      alignmentNote:
        'Converting vague urgency into a concrete 2-week checklist keeps feedback timely and verifiable.',
    },
  },
  '2m': {
    key: '2m',
    label: '2 Months',
    briefDeadlineValue: '2 months (full-stack app with testing & deployment)',
    outOfScopeAddition:
      '2-month scope excludes unapproved post-kickoff modules, custom ML training, and ongoing maintenance retainers after handover.',
    subtitle: 'Full-stack app · persistent DB · auth/testing · structured deployment',
    deliverableScope:
      'Full-stack application with persistent database schema, authentication/roles, automated & manual testing, and controlled production rollout.',
    effortMultiplier: '1.0× full engineering cycle',
    hiddenRisks:
      'External vendor onboarding, payment gateway KYC, app store reviews, and evolving business rules can stretch schedule if unapproved early.',
    revisionAllowance: '3 milestone review cycles + UAT sign-off',
    getAlignmentClause: (domain, urgencyPhrase) =>
      `Rather than targeting "${urgencyPhrase}" for a production ${domain} system, a 2-month schedule funds full-stack architecture, database persistence, authentication, end-to-end testing, and controlled deployment.`,
    clientExpectation: {
      deliverableScope:
        'Production-grade full-stack reliability delivered on an accelerated landing-page schedule.',
      effortMultiplier: '2.5×–4× underestimated complexity',
      hiddenRisks:
        'Security shortcuts, unverified edge cases, data loss risk, and high post-launch bug-fix cost.',
      revisionAllowance: 'Continuous scope pivots without milestone sign-off',
      alignmentNote:
        'Locking acceptance criteria per milestone protects reliability, security, and total delivery budget.',
    },
  },
};

export const TIMELINE_ORDER: SimulatorTimelineKey[] = ['48h', '2w', '2m'];
