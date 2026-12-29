export type TokenLedgerStatus =
  | 'active'
  | 'pending_verification'
  | 'quarantined'
  | 'blocked_stopword';

export type TokenPriority = 'foundational' | 'flexible' | 'optional';

export type VoteTier = 'tier1_anon' | 'tier2_signoff';

export type TaxonomyGroup = 'primary' | 'more' | 'dynamic';

export interface PriorityVotes {
  foundational: number;
  flexible: number;
  optional: number;
}

export interface TokenLedgerEntry {
  tokenId: string;
  field: string;
  specialization: string;
  tokenKey: string;
  label: string;
  description: string;
  taxonomyGroup: TaxonomyGroup;
  isSeedBaseline: boolean;
  confirmWeight: number;
  rejectWeight: number;
  priorityVotes: PriorityVotes;
  distinctContributorHashes: string[];
  verifiedQuorumCount: number;
  recentContradictionRatio: number;
  status: TokenLedgerStatus;
  driftScore: number;
  driftReason: string | null;
  lastUpdatedIso: string;
}

export interface SpecializationDef {
  id: string;
  field: string;
  specialization: string;
  group: TaxonomyGroup;
  summary: string;
  matchKeywords: string[];
}

export const TIER1_VOTE_WEIGHT = 0.25;
export const TIER2_VOTE_WEIGHT = 1.0;
export const CONSENSUS_QUORUM_MIN = 3;
export const DECAY_HALF_LIFE_DAYS = 90;
export const DRIFT_CONTRADICTION_THRESHOLD = 0.7;

/**
 * Multilingual stop-word & noise filler set (English + Hinglish + Marathi).
 * Prevents low-signal words from polluting the two-level token ledger.
 */
export const MULTILINGUAL_STOPWORDS = new Set<string>([
  // English fillers & generic project words
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'where',
  'what', 'why', 'how', 'who', 'which', 'this', 'that', 'these', 'those',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am', 'do', 'does', 'did',
  'have', 'has', 'had', 'will', 'would', 'shall', 'should', 'can', 'could', 'may',
  'might', 'must', 'to', 'of', 'in', 'on', 'at', 'by', 'for', 'with', 'about',
  'from', 'as', 'into', 'like', 'through', 'after', 'over', 'between', 'out',
  'against', 'during', 'without', 'before', 'under', 'around', 'among',
  'please', 'pls', 'plz', 'very', 'really', 'just', 'some', 'more', 'most',
  'much', 'many', 'also', 'too', 'only', 'even', 'here', 'there', 'now', 'soon',
  'good', 'best', 'nice', 'great', 'cool', 'modern', 'simple', 'basic', 'fast',
  'quick', 'cheap', 'asap', 'urgent', 'make', 'build', 'create', 'develop',
  'need', 'want', 'give', 'get', 'got', 'put', 'add', 'use', 'using', 'used',
  'website', 'web', 'site', 'app', 'application', 'software', 'system', 'project',
  'page', 'thing', 'things', 'stuff', 'work', 'help', 'hi', 'hello', 'hey', 'sir',
  'madam', 'bro', 'dear', 'thanks', 'thank', 'you', 'your', 'our', 'we', 'me',
  'my', 'mine', 'they', 'them', 'their', 'it', 'its', 'something', 'anything',
  'everything', 'nothing', 'etc', 'okay', 'ok', 'yes', 'no', 'yeah', 'yep',
  'test', 'testing', 'demo', 'sample', 'asdf', 'qwerty', 'xyz', 'abc',
  // Hinglish fillers
  'bhai', 'bhaiya', 'yaar', 'dost', 'ek', 'do', 'aur', 'bhi', 'hai', 'hain',
  'tha', 'thi', 'hoga', 'hona', 'ho', 'kar', 'karo', 'karna', 'karni', 'chahiye',
  'chahie', 'mera', 'meri', 'mere', 'hum', 'hamara', 'tum', 'aap', 'aapka',
  'kuch', 'thoda', 'bahut', 'bhot', 'zyada', 'jaldi', 'mast', 'accha', 'acha',
  'badhiya', 'sasta', 'wala', 'wali', 'wale', 'liye', 'ke', 'ki', 'ka', 'ko',
  'se', 'mein', 'par', 'pe', 'nahi', 'nai', 'kya', 'kaise', 'kab', 'kahan',
  'toh', 'abhi', 'phir', 'fir', 'bas', 'sirf', 'apna', 'apni', 'banao', 'banana',
  'banani', 'de', 'do', 'lena', 'dena', 'dekh', 'dekho', 'samajh', 'lagao',
  // Marathi fillers
  'aahe', 'ahe', 'ahet', 'sathi', 'saathi', 'ani', 'aani', 'pan', 'pn', 'mala',
  'tula', 'amhala', 'aamhala', 'tumhala', 'tyala', 'tila', 'hyala', 'majha',
  'majhi', 'maza', 'mazi', 'aapla', 'apla', 'ekdum', 'khup', 'khoop', 'jasta',
  'lavkar', 'changla', 'changli', 'mastach', 'bara', 'bare', 'hava', 'havi',
  'have', 'pahije', 'pahijel', 'karaycha', 'karaychi', 'karave', 'kara', 'banva',
  'banvaycha', 'banvaychi', 'dya', 'ghya', 'kay', 'ky', 'kasa', 'kashi', 'kase',
  'kuthe', 'kevha', 'nahi', 'nako', 'nakoy', 'he', 'te', 'ya', 'tya', 'chya',
  'madhe', 'var', 'hun', 'tar', 'na', 'ne', 'baap', 'dada', 'tai', 'bhau',
]);

/**
 * Cross-field leakage rules catching obviously mismatched concepts injected
 * into unrelated specializations (e.g. "shopping cart" pushed into Clinic or Terrace Renovation).
 */
const CROSS_FIELD_LEAKAGE_RULES: Array<{
  terms: string[];
  disallowedSpecializations: string[];
  reason: string;
}> = [
  {
    terms: ['shopping cart', 'cart', 'checkout', 'coupon', 'promo code', 'wishlist', 'flash sale', 'sku'],
    disallowedSpecializations: ['clinic_healthcare', 'terrace_home_renovation', 'interior_fit_out', 'event_wedding_planning'],
    reason: 'E-commerce cart/checkout concepts conflict with this non-retail specialization.',
  },
  {
    terms: ['waterproofing', 'cement', 'plaster', 'debris disposal', 'brickwork', 'scaffolding', 'tiling'],
    disallowedSpecializations: ['e_commerce', 'cafe_restaurant', 'clinic_healthcare', 'b2b_dashboard_crm', 'online_course_coaching'],
    reason: 'Construction/renovation material terms do not belong in a software/digital specialization.',
  },
  {
    terms: ['doctor roster', 'emergency disclaimer', 'patient triage', 'prescription', 'icu', 'clinic room'],
    disallowedSpecializations: ['e_commerce', 'cafe_restaurant', 'terrace_home_renovation', 'visual_identity_packaging', 'event_wedding_planning'],
    reason: 'Healthcare clinical requirements conflict with this non-medical specialization.',
  },
  {
    terms: ['wedding', 'guest headcount', 'bridal', 'mandap', 'banquet', 'catering menu'],
    disallowedSpecializations: ['b2b_dashboard_crm', 'e_commerce', 'terrace_home_renovation', 'clinic_healthcare'],
    reason: 'Event planning concepts show cross-field leakage into this specialization.',
  },
  {
    terms: ['dieline', 'bleed margin', 'cmyk', 'pantone'],
    disallowedSpecializations: ['cafe_restaurant', 'clinic_healthcare', 'delivery_local_services', 'terrace_home_renovation'],
    reason: 'Print-packaging terms do not match this specialization.',
  },
];

export function slugifySegment(raw: string): string {
  const cleaned = (raw || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.slice(0, 48) || 'general';
}

export function normalizeTokenKey(raw: string): string {
  return slugifySegment(raw);
}

export function buildTokenId(field: string, specialization: string, tokenKey: string): string {
  const f = slugifySegment(field).slice(0, 28);
  const s = slugifySegment(specialization).slice(0, 32);
  const t = normalizeTokenKey(tokenKey).slice(0, 44);
  return `tl_${f}__${s}__${t}`;
}

export function computeUtcDayKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * 90-day gentle half-life decay so stale trends fade gracefully
 * instead of locking rankings forever.
 */
export function computeDecayedWeight(
  rawWeight: number,
  lastUpdatedIso: string,
  nowMs = Date.now()
): number {
  const safeWeight = Number.isFinite(rawWeight) ? Math.max(0, rawWeight) : 0;
  const updatedMs = Date.parse(lastUpdatedIso);
  if (!Number.isFinite(updatedMs)) return Number(safeWeight.toFixed(2));
  const ageDays = Math.max(0, (nowMs - updatedMs) / (24 * 60 * 60 * 1000));
  const factor = Math.pow(0.5, ageDays / DECAY_HALF_LIFE_DAYS);
  return Number((safeWeight * factor).toFixed(2));
}

export interface StopwordCheckResult {
  blocked: boolean;
  normalizedKey: string;
  matchedStopwords: string[];
  reason: string | null;
}

export function evaluateStopwordAndNoise(rawTerm: string): StopwordCheckResult {
  const trimmed = (rawTerm || '').trim();
  const normalizedKey = normalizeTokenKey(trimmed);

  if (!trimmed || trimmed.length < 3) {
    return {
      blocked: true,
      normalizedKey,
      matchedStopwords: [],
      reason: 'Too short — candidate patterns must be at least 3 characters.',
    };
  }

  if (trimmed.length > 64) {
    return {
      blocked: true,
      normalizedKey,
      matchedStopwords: [],
      reason: 'Too long — keep pattern labels concise (max 64 characters).',
    };
  }

  // Block pure numbers, currency, or punctuation-only noise
  const alphaOnly = trimmed.replace(/[^a-zA-Z\u0900-\u097F]/g, '');
  if (alphaOnly.length < 3) {
    return {
      blocked: true,
      normalizedKey,
      matchedStopwords: [],
      reason: 'Numeric or punctuation-only tokens are blocked from the ledger.',
    };
  }

  // Block repeated junk characters like "aaaa" or "xxxx"
  if (/^(.)\1{2,}$/i.test(alphaOnly)) {
    return {
      blocked: true,
      normalizedKey,
      matchedStopwords: [],
      reason: 'Repeated filler characters are blocked.',
    };
  }

  // Split words (ASCII + Devanagari transliteration / space)
  const words = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9\s\u0900-\u097F]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) {
    return {
      blocked: true,
      normalizedKey,
      matchedStopwords: [],
      reason: 'No meaningful words detected.',
    };
  }

  const matchedStopwords = words.filter((w) => MULTILINGUAL_STOPWORDS.has(w));
  const meaningfulWords = words.filter(
    (w) => !MULTILINGUAL_STOPWORDS.has(w) && w.replace(/[^a-z\u0900-\u097F]/g, '').length >= 2
  );

  if (meaningfulWords.length === 0) {
    return {
      blocked: true,
      normalizedKey,
      matchedStopwords,
      reason: `Blocked stop-word/filler phrase (${matchedStopwords.slice(0, 4).join(', ')}).`,
    };
  }

  return {
    blocked: false,
    normalizedKey,
    matchedStopwords,
    reason: null,
  };
}

export interface DriftCheckResult {
  quarantined: boolean;
  driftScore: number;
  reason: string | null;
}

export function evaluateCrossFieldDrift(params: {
  field: string;
  specialization: string;
  tokenKey: string;
  label: string;
  confirmWeight: number;
  rejectWeight: number;
  recentContradictionRatio?: number;
  isSeedBaseline?: boolean;
}): DriftCheckResult {
  const specSlug = slugifySegment(params.specialization);
  const haystack = `${params.label} ${params.tokenKey.replace(/_/g, ' ')}`.toLowerCase();

  // Check explicit cross-field leakage rules first
  for (const rule of CROSS_FIELD_LEAKAGE_RULES) {
    const matchesTerm = rule.terms.some((t) => haystack.includes(t));
    if (matchesTerm && rule.disallowedSpecializations.includes(specSlug)) {
      return {
        quarantined: true,
        driftScore: 0.92,
        reason: rule.reason,
      };
    }
  }

  const totalVotes = Math.max(0, params.confirmWeight) + Math.max(0, params.rejectWeight);
  const computedRatio =
    typeof params.recentContradictionRatio === 'number'
      ? Math.max(0, Math.min(1, params.recentContradictionRatio))
      : totalVotes > 0
      ? Math.max(0, params.rejectWeight) / totalVotes
      : 0;

  // Quarantine when >70% recent contradiction hits an established/voted token
  if (computedRatio > DRIFT_CONTRADICTION_THRESHOLD && (totalVotes >= 1 || params.isSeedBaseline)) {
    return {
      quarantined: true,
      driftScore: Number(computedRatio.toFixed(2)),
      reason: `Recent votes contradict baseline (${Math.round(computedRatio * 100)}% contradiction > 70% threshold).`,
    };
  }

  return {
    quarantined: false,
    driftScore: Number(computedRatio.toFixed(2)),
    reason: null,
  };
}

export function dominantPriority(votes: PriorityVotes): TokenPriority {
  if (votes.foundational >= votes.flexible && votes.foundational >= votes.optional) {
    return 'foundational';
  }
  if (votes.flexible >= votes.optional) return 'flexible';
  return 'optional';
}

export const SEED_SPECIALIZATIONS: SpecializationDef[] = [
  // Top 6 (most-used, shown immediately at top of scroll list)
  {
    id: 'web_development__cafe_restaurant',
    field: 'Web Development',
    specialization: 'Cafe / Restaurant',
    group: 'primary',
    summary: 'Food ordering, menus, delivery zones, and operating hours.',
    matchKeywords: ['cafe', 'coffee', 'restaurant', 'bakery', 'hotel', 'food', 'menu', 'dine', 'kitchen', 'tiffin'],
  },
  {
    id: 'web_development__clinic_healthcare',
    field: 'Web Development',
    specialization: 'Clinic / Healthcare',
    group: 'primary',
    summary: 'Appointments, doctor profiles, clinic location, and emergency notices.',
    matchKeywords: ['clinic', 'doctor', 'hospital', 'dental', 'dentist', 'health', 'patient', 'medical', 'therapy', 'physio'],
  },
  {
    id: 'web_development__e_commerce',
    field: 'Web Development',
    specialization: 'E-Commerce',
    group: 'primary',
    summary: 'Checkout, returns/refunds, shipping zones, and stock synchronization.',
    matchKeywords: ['ecommerce', 'e-commerce', 'shop', 'store', 'cart', 'checkout', 'catalog', 'product', 'retail', 'boutique'],
  },
  {
    id: 'web_development__portfolio_agency',
    field: 'Web Development',
    specialization: 'Portfolio / Agency',
    group: 'primary',
    summary: 'Case studies, inquiry forms, asset ownership, and responsive targets.',
    matchKeywords: ['portfolio', 'agency', 'studio', 'freelancer', 'showcase', 'landing', 'personal site'],
  },
  {
    id: 'mobile_app__delivery_local_services',
    field: 'Mobile App',
    specialization: 'Delivery / Local Services',
    group: 'primary',
    summary: 'Tracking states, rider/vendor apps, service pin codes, and payment modes.',
    matchKeywords: ['delivery', 'courier', 'driver', 'rider', 'fleet', 'booking app', 'salon', 'repair', 'home service', 'mobile app'],
  },
  {
    id: 'saas_software__b2b_dashboard_crm',
    field: 'SaaS / Software',
    specialization: 'B2B Dashboard / CRM',
    group: 'primary',
    summary: 'Role permissions, data export/import, subscription tiers, and audit logs.',
    matchKeywords: ['saas', 'crm', 'dashboard', 'erp', 'admin panel', 'portal', 'b2b', 'analytics', 'inventory'],
  },
  // Secondary 6 (tucked cleanly under "See more" toggle)
  {
    id: 'renovation_construction__terrace_home_renovation',
    field: 'Renovation / Construction',
    specialization: 'Terrace / Home Renovation',
    group: 'more',
    summary: 'Waterproofing warranty, material grades, debris clearing, and site access.',
    matchKeywords: ['terrace', 'renovation', 'waterproof', 'roof', 'construction', 'civil', 'masonry', 'plaster', 'painting', 'home repair'],
  },
  {
    id: 'renovation_construction__interior_fit_out',
    field: 'Renovation / Construction',
    specialization: 'Interior Fit-Out',
    group: 'more',
    summary: '3D approvals, MEP points, carpentry finish specs, and handover snag lists.',
    matchKeywords: ['interior', 'fit-out', 'modular', 'wardrobe', 'false ceiling', 'carpentry', 'furniture', 'office setup'],
  },
  {
    id: 'design_branding__visual_identity_packaging',
    field: 'Design / Branding',
    specialization: 'Visual Identity / Packaging',
    group: 'more',
    summary: 'Usage rights, print dielines/bleed, color profiles, and revision caps.',
    matchKeywords: ['logo', 'branding', 'brand identity', 'packaging', 'label', 'brochure', 'poster', 'figma', 'ui/ux'],
  },
  {
    id: 'marketing_growth__local_seo_social_campaign',
    field: 'Marketing / Growth',
    specialization: 'Local SEO / Social Campaign',
    group: 'more',
    summary: 'Ad budget, target area, conversion KPIs, and content calendar owner.',
    matchKeywords: ['seo', 'marketing', 'instagram', 'ads', 'campaign', 'social media', 'lead gen', 'google business'],
  },
  {
    id: 'operations_events__event_wedding_planning',
    field: 'Operations / Events',
    specialization: 'Event / Wedding Planning',
    group: 'more',
    summary: 'Guest count, backup vendor plan, power/permits, and run-of-show timing.',
    matchKeywords: ['wedding', 'event', 'conference', 'festival', 'catering', 'venue', 'stage', 'concert', 'party'],
  },
  {
    id: 'education_edtech__online_course_coaching',
    field: 'Education / EdTech',
    specialization: 'Online Course / Coaching',
    group: 'more',
    summary: 'Live vs recorded delivery, certificates, quizzes, and cohort calendar.',
    matchKeywords: ['course', 'coaching', 'tuition', 'lms', 'edtech', 'student', 'teacher', 'training', 'workshop', 'batch'],
  },
];

const SEED_ISO = '2026-12-01T00:00:00.000Z';

function makeSeedToken(params: {
  field: string;
  specialization: string;
  tokenKey: string;
  label: string;
  description: string;
  group: TaxonomyGroup;
  priority: TokenPriority;
  confirmWeight?: number;
  quorum?: number;
}): TokenLedgerEntry {
  const tokenId = buildTokenId(params.field, params.specialization, params.tokenKey);
  const weight = params.confirmWeight ?? 3.5;
  const pv: PriorityVotes = {
    foundational: params.priority === 'foundational' ? 3 : 0,
    flexible: params.priority === 'flexible' ? 3 : 0,
    optional: params.priority === 'optional' ? 3 : 0,
  };
  return {
    tokenId,
    field: params.field,
    specialization: params.specialization,
    tokenKey: normalizeTokenKey(params.tokenKey),
    label: params.label,
    description: params.description,
    taxonomyGroup: params.group,
    isSeedBaseline: true,
    confirmWeight: weight,
    rejectWeight: 0,
    priorityVotes: pv,
    distinctContributorHashes: ['seed_baseline_1', 'seed_baseline_2', 'seed_baseline_3'],
    verifiedQuorumCount: params.quorum ?? 3,
    recentContradictionRatio: 0,
    status: 'active',
    driftScore: 0,
    driftReason: null,
    lastUpdatedIso: SEED_ISO,
  };
}

export const SEED_TOKENS: TokenLedgerEntry[] = [
  // Web Development → Cafe / Restaurant (Top)
  makeSeedToken({ field: 'Web Development', specialization: 'Cafe / Restaurant', tokenKey: 'online_menu', label: 'Online Menu & Categories', description: 'Digital menu structure, item prices, and photo ownership.', group: 'primary', priority: 'foundational', confirmWeight: 4.5 }),
  makeSeedToken({ field: 'Web Development', specialization: 'Cafe / Restaurant', tokenKey: 'whatsapp_ordering', label: 'WhatsApp / Direct Ordering', description: 'Whether orders route via WhatsApp message or in-site checkout.', group: 'primary', priority: 'foundational', confirmWeight: 4.0 }),
  makeSeedToken({ field: 'Web Development', specialization: 'Cafe / Restaurant', tokenKey: 'table_delivery_radius', label: 'Table Booking & Delivery Radius', description: 'Seat reservation rules and local delivery coverage area.', group: 'primary', priority: 'flexible', confirmWeight: 3.5 }),
  makeSeedToken({ field: 'Web Development', specialization: 'Cafe / Restaurant', tokenKey: 'opening_hours', label: 'Opening Hours & Holiday Notice', description: 'Daily timings, peak cut-off, and closed-day status.', group: 'primary', priority: 'foundational', confirmWeight: 3.5 }),
  makeSeedToken({ field: 'Web Development', specialization: 'Cafe / Restaurant', tokenKey: 'allergen_veg_tags', label: 'Veg / Non-Veg & Allergen Tags', description: 'Dietary filtering labels for menu clarity.', group: 'primary', priority: 'optional', confirmWeight: 2.5 }),

  // Web Development → Clinic / Healthcare (Top)
  makeSeedToken({ field: 'Web Development', specialization: 'Clinic / Healthcare', tokenKey: 'appointment_booking', label: 'Appointment Booking Flow', description: 'Time-slot selection, confirmation SMS/WhatsApp, and rescheduling policy.', group: 'primary', priority: 'foundational', confirmWeight: 4.8 }),
  makeSeedToken({ field: 'Web Development', specialization: 'Clinic / Healthcare', tokenKey: 'doctor_roster', label: 'Doctor Roster & Credentials', description: 'Specialties, consultation timings, and verified degrees.', group: 'primary', priority: 'foundational', confirmWeight: 4.2 }),
  makeSeedToken({ field: 'Web Development', specialization: 'Clinic / Healthcare', tokenKey: 'clinic_address_map', label: 'Clinic Address & Map Directions', description: 'Branch location, parking notes, and embedded map link.', group: 'primary', priority: 'foundational', confirmWeight: 3.8 }),
  makeSeedToken({ field: 'Web Development', specialization: 'Clinic / Healthcare', tokenKey: 'emergency_disclaimer', label: 'Emergency Care Disclaimer', description: 'Notice clarifying the site does not handle live medical emergencies.', group: 'primary', priority: 'foundational', confirmWeight: 4.0 }),
  makeSeedToken({ field: 'Web Development', specialization: 'Clinic / Healthcare', tokenKey: 'patient_privacy_notice', label: 'Patient Data Privacy Notice', description: 'Consent & minimal data handling statement for intake forms.', group: 'primary', priority: 'flexible', confirmWeight: 3.2 }),

  // Web Development → E-Commerce (Top)
  makeSeedToken({ field: 'Web Development', specialization: 'E-Commerce', tokenKey: 'checkout_payment_method', label: 'Checkout & Payment Gateway', description: 'Supported UPI, cards, COD, and settlement account setup.', group: 'primary', priority: 'foundational', confirmWeight: 5.0 }),
  makeSeedToken({ field: 'Web Development', specialization: 'E-Commerce', tokenKey: 'refund_return_policy', label: 'Refund & Return Policy', description: 'Return window, damaged-item rules, and refund turnaround.', group: 'primary', priority: 'foundational', confirmWeight: 4.4 }),
  makeSeedToken({ field: 'Web Development', specialization: 'E-Commerce', tokenKey: 'shipping_zones', label: 'Shipping Zones & Rates', description: 'Serviceable pin codes, flat vs weight shipping, and free-delivery threshold.', group: 'primary', priority: 'foundational', confirmWeight: 4.2 }),
  makeSeedToken({ field: 'Web Development', specialization: 'E-Commerce', tokenKey: 'inventory_sync', label: 'Inventory & Stock Alerts', description: 'Real-time out-of-stock handling and SKU tracking owner.', group: 'primary', priority: 'flexible', confirmWeight: 3.6 }),
  makeSeedToken({ field: 'Web Development', specialization: 'E-Commerce', tokenKey: 'tax_gst_invoicing', label: 'Tax / GST Invoice Format', description: 'Automated invoice numbering and tax-inclusive pricing rules.', group: 'primary', priority: 'flexible', confirmWeight: 3.2 }),

  // Web Development → Portfolio / Agency (Top)
  makeSeedToken({ field: 'Web Development', specialization: 'Portfolio / Agency', tokenKey: 'case_study_slots', label: 'Case-Study Slots & Count', description: 'Number of featured projects and media assets per case study.', group: 'primary', priority: 'foundational', confirmWeight: 4.0 }),
  makeSeedToken({ field: 'Web Development', specialization: 'Portfolio / Agency', tokenKey: 'lead_contact_form', label: 'Lead / Inquiry Form Fields', description: 'Required fields, spam protection, and notification email target.', group: 'primary', priority: 'foundational', confirmWeight: 3.8 }),
  makeSeedToken({ field: 'Web Development', specialization: 'Portfolio / Agency', tokenKey: 'brand_assets_owner', label: 'Copy & Brand Assets Owner', description: 'Who supplies final photos, testimonials, and copywriting.', group: 'primary', priority: 'foundational', confirmWeight: 3.6 }),
  makeSeedToken({ field: 'Web Development', specialization: 'Portfolio / Agency', tokenKey: 'responsive_breakpoints', label: 'Responsive & Browser Targets', description: 'Desktop, tablet, and mobile viewport support expectations.', group: 'primary', priority: 'flexible', confirmWeight: 3.0 }),

  // Mobile App → Delivery / Local Services (Top)
  makeSeedToken({ field: 'Mobile App', specialization: 'Delivery / Local Services', tokenKey: 'live_tracking_status', label: 'Order Status & Live Tracking', description: 'Status milestones (Accepted, Dispatched, Delivered) and GPS scope.', group: 'primary', priority: 'foundational', confirmWeight: 4.4 }),
  makeSeedToken({ field: 'Mobile App', specialization: 'Delivery / Local Services', tokenKey: 'driver_vendor_roles', label: 'Customer, Vendor & Rider Roles', description: 'Separate screens/permissions for each actor in the flow.', group: 'primary', priority: 'foundational', confirmWeight: 4.2 }),
  makeSeedToken({ field: 'Mobile App', specialization: 'Delivery / Local Services', tokenKey: 'service_pin_codes', label: 'Service Area Pin Codes', description: 'Geo-fencing rules defining serviceable neighborhoods.', group: 'primary', priority: 'foundational', confirmWeight: 3.7 }),
  makeSeedToken({ field: 'Mobile App', specialization: 'Delivery / Local Services', tokenKey: 'cod_upi_options', label: 'COD & UPI Payment Modes', description: 'Cash reconciliation rules and online payment fallback.', group: 'primary', priority: 'flexible', confirmWeight: 3.3 }),

  // SaaS / Software → B2B Dashboard / CRM (Top)
  makeSeedToken({ field: 'SaaS / Software', specialization: 'B2B Dashboard / CRM', tokenKey: 'user_roles_permissions', label: 'User Roles & Permissions (RBAC)', description: 'Admin, manager, and viewer access boundaries.', group: 'primary', priority: 'foundational', confirmWeight: 4.6 }),
  makeSeedToken({ field: 'SaaS / Software', specialization: 'B2B Dashboard / CRM', tokenKey: 'csv_import_export', label: 'CSV / Excel Import & Export', description: 'Bulk upload format, validation errors, and report downloads.', group: 'primary', priority: 'flexible', confirmWeight: 3.6 }),
  makeSeedToken({ field: 'SaaS / Software', specialization: 'B2B Dashboard / CRM', tokenKey: 'billing_tier_model', label: 'Subscription & Billing Model', description: 'Seat-based vs flat plans, trial length, and renewal policy.', group: 'primary', priority: 'foundational', confirmWeight: 3.9 }),
  makeSeedToken({ field: 'SaaS / Software', specialization: 'B2B Dashboard / CRM', tokenKey: 'audit_log_scope', label: 'Audit Trail & Change History', description: 'Which critical edits must record actor and timestamp.', group: 'primary', priority: 'optional', confirmWeight: 2.9 }),

  // Secondary 6 ("See more")
  makeSeedToken({ field: 'Renovation / Construction', specialization: 'Terrace / Home Renovation', tokenKey: 'waterproofing_warranty', label: 'Waterproofing Method & Warranty', description: 'Chemical coat/brickbat coba spec and written warranty years.', group: 'more', priority: 'foundational', confirmWeight: 4.4 }),
  makeSeedToken({ field: 'Renovation / Construction', specialization: 'Terrace / Home Renovation', tokenKey: 'material_grade_spec', label: 'Material Brand & Grade Spec', description: 'Approved cement, tile, paint, and pipe brands.', group: 'more', priority: 'foundational', confirmWeight: 4.1 }),
  makeSeedToken({ field: 'Renovation / Construction', specialization: 'Terrace / Home Renovation', tokenKey: 'debris_disposal', label: 'Debris Removal & Cleanup', description: 'Who hauls rubble and handles final wash-down.', group: 'more', priority: 'flexible', confirmWeight: 3.4 }),
  makeSeedToken({ field: 'Renovation / Construction', specialization: 'Terrace / Home Renovation', tokenKey: 'site_access_hours', label: 'Working Hours & Society Permissions', description: 'Permitted noise hours, lift access, and water/power supply.', group: 'more', priority: 'foundational', confirmWeight: 3.6 }),

  makeSeedToken({ field: 'Renovation / Construction', specialization: 'Interior Fit-Out', tokenKey: 'layout_3d_approvals', label: '2D / 3D Layout Sign-Off', description: 'Revision count before carpentry execution begins.', group: 'more', priority: 'foundational', confirmWeight: 4.0 }),
  makeSeedToken({ field: 'Renovation / Construction', specialization: 'Interior Fit-Out', tokenKey: 'electrical_plumbing_points', label: 'Electrical & Plumbing Points', description: 'Final switchboard, light, and socket count per room.', group: 'more', priority: 'foundational', confirmWeight: 3.9 }),
  makeSeedToken({ field: 'Renovation / Construction', specialization: 'Interior Fit-Out', tokenKey: 'carpentry_finish_spec', label: 'Laminate / Plywood Finish Grade', description: 'BWP vs MR grade ply, edge-banding, and hardware brands.', group: 'more', priority: 'flexible', confirmWeight: 3.4 }),
  makeSeedToken({ field: 'Renovation / Construction', specialization: 'Interior Fit-Out', tokenKey: 'handover_snag_list', label: 'Handover Snag Checklist', description: 'Final inspection items before releasing retention balance.', group: 'more', priority: 'optional', confirmWeight: 3.0 }),

  makeSeedToken({ field: 'Design / Branding', specialization: 'Visual Identity / Packaging', tokenKey: 'logo_usage_rights', label: 'Source Files & IP Usage Rights', description: 'Vector master delivery (.AI/.SVG) and ownership transfer.', group: 'more', priority: 'foundational', confirmWeight: 4.2 }),
  makeSeedToken({ field: 'Design / Branding', specialization: 'Visual Identity / Packaging', tokenKey: 'print_dielines_bleed', label: 'Print Dielines & Bleed Spec', description: 'Exact box/label dimensions and printer bleed requirements.', group: 'more', priority: 'foundational', confirmWeight: 3.9 }),
  makeSeedToken({ field: 'Design / Branding', specialization: 'Visual Identity / Packaging', tokenKey: 'color_system_cmyk_rgb', label: 'CMYK & RGB Color System', description: 'Digital vs print color fidelity codes.', group: 'more', priority: 'flexible', confirmWeight: 3.2 }),
  makeSeedToken({ field: 'Design / Branding', specialization: 'Visual Identity / Packaging', tokenKey: 'revision_round_cap', label: 'Concept & Revision Round Cap', description: 'Included concept count and extra-round fee.', group: 'more', priority: 'foundational', confirmWeight: 3.7 }),

  makeSeedToken({ field: 'Marketing / Growth', specialization: 'Local SEO / Social Campaign', tokenKey: 'ad_spend_budget', label: 'Media Ad Spend vs Agency Fee', description: 'Separate clarity between platform ad budget and management retainer.', group: 'more', priority: 'foundational', confirmWeight: 4.4 }),
  makeSeedToken({ field: 'Marketing / Growth', specialization: 'Local SEO / Social Campaign', tokenKey: 'target_geography', label: 'Target City / Audience Profile', description: 'Geo-radius, language, and customer demographic.', group: 'more', priority: 'foundational', confirmWeight: 4.0 }),
  makeSeedToken({ field: 'Marketing / Growth', specialization: 'Local SEO / Social Campaign', tokenKey: 'conversion_metric', label: 'Primary Conversion KPI', description: 'Leads, store visits, calls, or ROAS benchmark.', group: 'more', priority: 'flexible', confirmWeight: 3.5 }),
  makeSeedToken({ field: 'Marketing / Growth', specialization: 'Local SEO / Social Campaign', tokenKey: 'content_calendar_owner', label: 'Shoots & Approval Owner', description: 'Who supplies raw reels/photos and signs off captions.', group: 'more', priority: 'flexible', confirmWeight: 3.2 }),

  makeSeedToken({ field: 'Operations / Events', specialization: 'Event / Wedding Planning', tokenKey: 'guest_headcount_range', label: 'Guest Headcount & Buffer', description: 'Confirmed count plus 10–15% overflow catering allowance.', group: 'more', priority: 'foundational', confirmWeight: 4.3 }),
  makeSeedToken({ field: 'Operations / Events', specialization: 'Event / Wedding Planning', tokenKey: 'vendor_contingency', label: 'Backup / Rain Contingency Plan', description: 'Alternative cover, backup DJ/generator, and cancellation clause.', group: 'more', priority: 'foundational', confirmWeight: 4.0 }),
  makeSeedToken({ field: 'Operations / Events', specialization: 'Event / Wedding Planning', tokenKey: 'venue_power_permits', label: 'Power Load & Local Permits', description: 'Sound curfew, municipal permissions, and genset capacity.', group: 'more', priority: 'flexible', confirmWeight: 3.5 }),
  makeSeedToken({ field: 'Operations / Events', specialization: 'Event / Wedding Planning', tokenKey: 'run_of_show_schedule', label: 'Run-of-Show Timeline', description: 'Setup, vendor load-in, stage cues, and teardown schedule.', group: 'more', priority: 'optional', confirmWeight: 3.0 }),

  makeSeedToken({ field: 'Education / EdTech', specialization: 'Online Course / Coaching', tokenKey: 'live_vs_recorded_modules', label: 'Live vs Recorded Format', description: 'Ratio of Zoom live sessions to pre-recorded video lessons.', group: 'more', priority: 'foundational', confirmWeight: 4.2 }),
  makeSeedToken({ field: 'Education / EdTech', specialization: 'Online Course / Coaching', tokenKey: 'certificate_criteria', label: 'Certificate & Completion Rules', description: 'Attendance percentage or exam score needed to graduate.', group: 'more', priority: 'flexible', confirmWeight: 3.3 }),
  makeSeedToken({ field: 'Education / EdTech', specialization: 'Online Course / Coaching', tokenKey: 'assessment_format', label: 'Quizzes & Assignment Reviews', description: 'Auto-graded MCQ vs mentor feedback expectations.', group: 'more', priority: 'flexible', confirmWeight: 3.2 }),
  makeSeedToken({ field: 'Education / EdTech', specialization: 'Online Course / Coaching', tokenKey: 'cohort_schedule', label: 'Batch Dates & Replay Access', description: 'Class timezone, duration, and video access window.', group: 'more', priority: 'foundational', confirmWeight: 3.8 }),
];

/**
 * Matches an analyzed brief to the closest Field → Specialization pair,
 * or returns a normalized dynamic pair for newly discovered project types.
 */
export function resolveFieldSpecialization(
  projectType: string,
  projectDomain: string,
  rawText: string
): { field: string; specialization: string; isDynamic: boolean } {
  const haystack = `${projectType} ${projectDomain} ${rawText}`.toLowerCase();

  let best: { def: SpecializationDef; score: number } | null = null;
  for (const def of SEED_SPECIALIZATIONS) {
    let score = 0;
    for (const kw of def.matchKeywords) {
      if (haystack.includes(kw)) score += 1;
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { def, score };
    }
  }

  if (best) {
    return {
      field: best.def.field,
      specialization: best.def.specialization,
      isDynamic: false,
    };
  }

  const fallbackField = (projectDomain || 'General Software').trim().slice(0, 60) || 'General Software';
  const fallbackSpec = (projectType || 'Custom Project').trim().slice(0, 60) || 'Custom Project';
  return {
    field: fallbackField,
    specialization: fallbackSpec,
    isDynamic: true,
  };
}

/**
 * Finds active, non-quarantined industry pattern tokens that are NOT yet covered
 * in the analyzed brief text or confirmed requirements.
 * NEVER auto-marks items as Confirmed; surfaced purely as suggestions.
 */
export function findMissingIndustryPatterns(
  tokens: TokenLedgerEntry[],
  field: string,
  specialization: string,
  analyzedText: string,
  confirmedLabels: string[],
  nowMs = Date.now()
): TokenLedgerEntry[] {
  const fSlug = slugifySegment(field);
  const sSlug = slugifySegment(specialization);
  const haystack = `${analyzedText} ${confirmedLabels.join(' ')}`.toLowerCase();

  return tokens
    .filter(
      (t) =>
        slugifySegment(t.field) === fSlug &&
        slugifySegment(t.specialization) === sSlug &&
        t.status === 'active' &&
        t.driftScore <= DRIFT_CONTRADICTION_THRESHOLD
    )
    .filter((t) => {
      const words = t.tokenKey
        .split('_')
        .filter((w) => w.length >= 4 && !MULTILINGUAL_STOPWORDS.has(w));
      if (words.length === 0) return true;
      const hitCount = words.filter((w) => haystack.includes(w)).length;
      // Treat as missing unless at least half the core key terms appear
      return hitCount < Math.ceil(words.length / 2);
    })
    .sort((a, b) => {
      const scoreA = computeDecayedWeight(a.confirmWeight - a.rejectWeight, a.lastUpdatedIso, nowMs);
      const scoreB = computeDecayedWeight(b.confirmWeight - b.rejectWeight, b.lastUpdatedIso, nowMs);
      return scoreB - scoreA;
    });
}
