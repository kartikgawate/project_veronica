import { isUndecidedAnswer } from './analyzer';
import type {
  AnalysisResult,
  ReadinessDimensionKey,
  ReadinessResult,
} from './types';

export type TriagePriority = 'Critical' | 'Add-on' | 'Optional';
export type TriageBucket = 'Confirmed' | 'Unclear' | 'Missing';

export interface TriageItem {
  id: string;
  priority: TriagePriority;
  bucket: TriageBucket;
  originalBucket: TriageBucket;
  title: string;
  detail: string;
  char_start?: number;
  char_end?: number;
  riskReason?: string;
  briefField?: string;
  linkedQuestionId?: string;
  resolvedAnswer?: string;
  isFromResolution?: boolean;
}

export interface PrioritizedQuestion {
  id: string;
  priority: TriagePriority;
  tierNumber: 1 | 2 | 3;
  tierLabel: 'Critical Blockers' | 'Add-on Enhancements' | 'Optional Nice-to-Haves';
  sourceBucket: 'Unclear' | 'Missing';
  briefField: string;
  dimension: ReadinessDimensionKey;
  pointsValue: number;
  question: string;
  whyItMatters: string;
  quickOptions: string[];
  linkedSpanId?: string;
  linkedOffset?: { char_start: number; char_end: number; term: string };
  resolvedAnswer?: string;
}

export interface CriticalMissingElement {
  id: string;
  label: string;
  field: string;
  reason: string;
  linkedQuestionId: string;
  isMissing: boolean;
}

export interface TriageBriefFields {
  pagesScreens: string;
  budget: string;
  deadline: string;
  contentOwner: string;
  targetUsers: string;
  definitionOfDone: string;
  techStack: string;
}

export interface TriageSnapshot {
  criticalMissing: CriticalMissingElement[];
  activeMissingPills: CriticalMissingElement[];
  items: TriageItem[];
  confirmedItems: TriageItem[];
  unclearItems: TriageItem[];
  missingItems: TriageItem[];
  matrixCounts: Record<TriagePriority, Record<TriageBucket, number>>;
  questions: PrioritizedQuestion[];
  briefFields: TriageBriefFields;
}

const PRIORITIES: TriagePriority[] = ['Critical', 'Add-on', 'Optional'];
const BUCKETS: TriageBucket[] = ['Confirmed', 'Unclear', 'Missing'];

function hasPagesOrScreensEvidence(text: string): string | null {
  const m = text.match(/\b\d+\s*-?\s*(?:page|pages|screen|screens)\b/i);
  return m ? m[0] : null;
}

function hasContentOwnerEvidence(text: string): string | null {
  const m = text.match(/\bClient\s+will\s+supply\s+[^.]+/i);
  if (m) return m[0].trim();
  const m2 = text.match(/\b(?:we|client|team)\s+(?:will\s+)?(?:supply|provide)\s+(?:logo|photos|images|content|copy)\b/i);
  return m2 ? m2[0].trim() : null;
}

function hasDefinitionOfDoneEvidence(text: string): string | null {
  const m = text.match(
    /\b(?:definition of done|acceptance criteria|launch criteria|sign-?off|uat|qa checklist|lighthouse\s*[><=]?\s*\d+)\b/i
  );
  return m ? m[0] : null;
}

function hasSpecificTargetUsers(analysis: AnalysisResult): string | null {
  const specific = analysis.stage3Requirements.evidenceUsers.filter(
    (u) => u.toLowerCase() !== 'business'
  );
  return specific.length > 0 ? specific.join(', ') : null;
}

/**
 * Computes the complete Step 2 triage state from the Step 1 analysis result
 * and live in-memory clarification answers.
 */
export function buildTriageSnapshot(
  analysis: AnalysisResult,
  answers: Record<string, string>
): TriageSnapshot {
  const text = analysis.analyzedText;
  const resolveAnswer = (qId: string): string | undefined => {
    const val = (answers[qId] ?? '').trim();
    if (val.length === 0 || isUndecidedAnswer(val)) return undefined;
    return val;
  };

  const langLower = analysis.stage1Language.language.toLowerCase();
  const isMarathi = langLower.includes('marathi');
  const isHindi = !isMarathi && (langLower.includes('hindi') || langLower.includes('hinglish'));
  const hasUrgencyCue =
    /(?:^|[^\p{L}\p{N}])(asap|urgent|urgently|quickly|immediately|fast|jaldi|lavkar|लवकर|तातडीने|त्वरित|लगेच|जल्दी|तुरंत|फटाफट)(?=$|[^\p{L}\p{N}])/iu.test(
      text
    );

  // Detect base presence of the 6 critical elements
  const basePages = hasPagesOrScreensEvidence(text);
  const baseBudget = analysis.stage3Requirements.evidenceBudget[0] ?? null;
  const baseDeadline = analysis.stage3Requirements.evidenceTimeline[0] ?? null;
  const baseContentOwner = hasContentOwnerEvidence(text);
  const baseTargetUsers = hasSpecificTargetUsers(analysis);
  const baseDoD = hasDefinitionOfDoneEvidence(text);

  const qMap = {
    pages: 'triage-q-pages-screens',
    budget: 'triage-q-budget',
    deadline: 'triage-q-deadline',
    contentOwner: 'triage-q-content-owner',
    targetUsers: 'triage-q-target-users',
    dod: 'triage-q-definition-of-done',
    tech: 'triage-q-tech-platform',
    fulfillment: 'triage-q-fulfillment-channel',
    hosting: 'triage-q-hosting-domain',
    analytics: 'triage-q-analytics',
    seo: 'triage-q-seo-schema',
  };

  const criticalChecks: CriticalMissingElement[] = [
    {
      id: 'crit-pages',
      label: 'Pages/Screens',
      field: 'Pages/Screens',
      reason: 'No exact page or screen count stated in the client brief.',
      linkedQuestionId: qMap.pages,
      isMissing: !basePages && !resolveAnswer(qMap.pages),
    },
    {
      id: 'crit-budget',
      label: 'Budget',
      field: 'Budget',
      reason: analysis.stage4Clarification.deferredDecisions.some(
        (d) => d.category === 'budget'
      )
        ? 'Budget explicitly deferred — no approved cost ceiling.'
        : 'No numeric budget amount or range found in brief.',
      linkedQuestionId: qMap.budget,
      isMissing: !baseBudget && !resolveAnswer(qMap.budget),
    },
    {
      id: 'crit-deadline',
      label: 'Deadline',
      field: 'Deadline',
      reason: 'No concrete calendar date or numeric duration specified.',
      linkedQuestionId: qMap.deadline,
      isMissing: !baseDeadline && !resolveAnswer(qMap.deadline),
    },
    {
      id: 'crit-content-owner',
      label: 'Content Owner',
      field: 'Content Owner',
      reason: 'Unclear who supplies final copy, logos, and media assets.',
      linkedQuestionId: qMap.contentOwner,
      isMissing: !baseContentOwner && !resolveAnswer(qMap.contentOwner),
    },
    {
      id: 'crit-target-users',
      label: 'Target Users',
      field: 'Target Users',
      reason: 'Primary customer segment or business vertical is unstated.',
      linkedQuestionId: qMap.targetUsers,
      isMissing: !baseTargetUsers && !resolveAnswer(qMap.targetUsers),
    },
    {
      id: 'crit-dod',
      label: 'Definition of Done',
      field: 'Definition of Done',
      reason: 'No measurable acceptance or sign-off criteria stated.',
      linkedQuestionId: qMap.dod,
      isMissing: !baseDoD && !resolveAnswer(qMap.dod),
    },
  ];

  const activeMissingPills = criticalChecks.filter((c) => c.isMissing);

  const briefFields: TriageBriefFields = {
    pagesScreens: basePages ?? resolveAnswer(qMap.pages) ?? 'To be confirmed',
    budget: baseBudget ?? resolveAnswer(qMap.budget) ?? 'To be confirmed',
    deadline: baseDeadline ?? resolveAnswer(qMap.deadline) ?? 'To be confirmed',
    contentOwner:
      baseContentOwner ?? resolveAnswer(qMap.contentOwner) ?? 'To be confirmed',
    targetUsers:
      baseTargetUsers ?? resolveAnswer(qMap.targetUsers) ?? 'To be confirmed',
    definitionOfDone:
      baseDoD ?? resolveAnswer(qMap.dod) ?? 'To be confirmed',
    techStack:
      analysis.stage3Requirements.evidenceTech.join(', ') ||
      resolveAnswer(qMap.tech) ||
      'To be confirmed',
  };

  const items: TriageItem[] = [];
  const questions: PrioritizedQuestion[] = [];

  // 1. Confirmed base items from explicit EARS requirements
  for (const req of analysis.stage3Requirements.explicit) {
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

    items.push({
      id: `tri-${req.id}`,
      priority,
      bucket: 'Confirmed',
      originalBucket: 'Confirmed',
      title: req.evidence,
      detail: req.statement,
      char_start: req.char_start,
      char_end: req.char_end,
      briefField: req.category,
    });
  }

  // Confirmed timeline/budget/tech base signals if explicitly present
  if (baseDeadline) {
    items.push({
      id: 'tri-base-deadline',
      priority: 'Critical',
      bucket: 'Confirmed',
      originalBucket: 'Confirmed',
      title: `Deadline: ${baseDeadline}`,
      detail: 'Explicit numeric delivery window quoted in client brief.',
      briefField: 'Deadline',
    });
  }
  if (baseBudget) {
    items.push({
      id: 'tri-base-budget',
      priority: 'Critical',
      bucket: 'Confirmed',
      originalBucket: 'Confirmed',
      title: `Budget: ${baseBudget}`,
      detail: 'Explicit budget envelope quoted in client brief.',
      briefField: 'Budget',
    });
  }
  if (baseTargetUsers) {
    items.push({
      id: 'tri-base-users',
      priority: 'Critical',
      bucket: 'Confirmed',
      originalBucket: 'Confirmed',
      title: `Target Users: ${baseTargetUsers}`,
      detail: 'Explicit audience/vertical extracted from brief.',
      briefField: 'Target Users',
    });
  }

  // 2. Unclear Wording items (vague terms + deferred phrases)
  for (const vt of analysis.stage4Clarification.vagueTerms) {
    const qId = `triage-q-vague-${vt.id}`;
    const ans = resolveAnswer(qId);
    const priority: TriagePriority = vt.risk === 'high' ? 'Critical' : 'Add-on';

    items.push({
      id: `tri-${vt.id}`,
      priority,
      bucket: ans ? 'Confirmed' : 'Unclear',
      originalBucket: 'Unclear',
      title: `“${vt.term}”`,
      detail: ans ? `Clarified: ${ans}` : vt.impact,
      char_start: vt.char_start,
      char_end: vt.char_end,
      riskReason: vt.impact,
      linkedQuestionId: qId,
      resolvedAnswer: ans,
      isFromResolution: Boolean(ans),
      briefField: vt.risk === 'high' ? 'Deadline / SLA' : 'Design & UX Criteria',
    });

    const lowerTerm = vt.term.toLowerCase();
    const isUrgentTerm = [
      'quickly',
      'asap',
      'urgent',
      'urgently',
      'immediately',
      'jaldi',
      'lavkar',
      'लवकर',
      'तातडीने',
      'त्वरित',
      'लगेच',
      'जल्दी',
      'तुरंत',
    ].includes(lowerTerm);
    const isSimpleTerm = ['simple', 'साधी', 'साधे', 'सरळ', 'आसान', 'सिंपल'].includes(lowerTerm);

    const vagueQuestion = isMarathi
      ? isUrgentTerm
        ? `तुम्ही “${vt.term}” असे म्हटले आहे — काम पूर्ण करण्याची नेमकी तारीख किंवा आठवडे कोणते?`
        : `“${vt.term}” ऐवजी नेमके मोजता येणारे लक्ष्य काय असेल?`
      : isHindi
      ? isUrgentTerm
        ? `आपने “${vt.term}” लिखा है — प्रोजेक्ट पूरा करने की सटीक तारीख या समय-सीमा क्या है?`
        : `“${vt.term}” के बदले सटीक और मापने योग्य लक्ष्य क्या होगा?`
      : `What measurable target replaces the vague term “${vt.term}”?`;

    const vagueOptions = isMarathi
      ? isUrgentTerm
        ? ['२ आठवड्यात MVP लॉन्च', '३ आठवड्यांत टप्प्याटप्प्याने', '३० दिवसांत लवचिक']
        : isSimpleTerm
        ? ['फक्त ४ मुख्य पेजेस', 'सोपा एक-पायरी फ्लो', 'v1 मध्ये अ‍ॅडमिन लॉगिन नाही']
        : ['२ डिझाइन संदर्भ लिंक्स', 'साधे स्वच्छ लेआउट', 'मोबाइल-फर्स्ट थीम']
      : isHindi
      ? isUrgentTerm
        ? ['2 हफ्तों में MVP लॉन्च', '3 हफ्तों में चरणबद्ध डिलीवरी', '30 दिन का लचीला लक्ष्य']
        : isSimpleTerm
        ? ['सिर्फ 4 मुख्य स्क्रीन', 'सिंगल-स्टेप ऑर्डर/बुकिंग फ्लो', 'v1 में एडमिन लॉगिन नहीं']
        : ['2 विज़ुअल रेफरेंस लिंक', 'साफ़ और सरल लेआउट', 'मोबाइल-फर्स्ट थीम']
      : isUrgentTerm
      ? ['Launch MVP within 2 weeks', 'Phased delivery in 3 weeks', 'Flexible 30-day target']
      : isSimpleTerm
      ? ['Up to 4 core screens only', 'Single-step order flow', 'No admin login in v1']
      : ['2 visual reference links attached', 'Minimal editorial dark layout', 'Clean high-contrast clinic theme'];

    questions.push({
      id: qId,
      priority,
      tierNumber: priority === 'Critical' ? 1 : 2,
      tierLabel:
        priority === 'Critical' ? 'Critical Blockers' : 'Add-on Enhancements',
      sourceBucket: 'Unclear',
      briefField: vt.risk === 'high' ? 'Schedule / SLA' : 'Visual & Scope Criteria',
      dimension: 'resolvedAmbiguities',
      pointsValue: 5,
      question: vagueQuestion,
      whyItMatters: isMarathi
        ? isUrgentTerm
          ? 'घाइच्या शब्दाऐवजी ठोस तारीख ठरवल्यास काम वेळेवर आणि तणावाशिवाय पूर्ण होते.'
          : vt.impact
        : isHindi
        ? isUrgentTerm
          ? 'जल्दबाजी वाले शब्दों की जगह सटीक तारीख तय करने से डिलीवरी समय पर होती है।'
          : vt.impact
        : vt.impact,
      quickOptions: vagueOptions,
      linkedSpanId: vt.id,
      linkedOffset: { char_start: vt.char_start, char_end: vt.char_end, term: vt.term },
      resolvedAnswer: ans,
    });
  }

  for (const df of analysis.stage4Clarification.deferredDecisions) {
    const isBudgetDeferred = df.category === 'budget';
    const qId = isBudgetDeferred ? qMap.budget : qMap.deadline;
    const ans = resolveAnswer(qId);
    // Do not double-add a question if the critical check creates the budget/deadline item below;
    // record the deferred phrase in Unclear -> Confirmed for accurate offset tracking.
    items.push({
      id: `tri-${df.id}`,
      priority: 'Critical',
      bucket: ans ? 'Confirmed' : 'Unclear',
      originalBucket: 'Unclear',
      title: `Deferred: “${df.phrase}”`,
      detail: ans ? `Resolved: ${ans}` : df.note,
      char_start: df.char_start,
      char_end: df.char_end,
      riskReason: df.note,
      linkedQuestionId: qId,
      resolvedAnswer: ans,
      isFromResolution: Boolean(ans),
      briefField: isBudgetDeferred ? 'Budget' : 'Deadline',
    });
  }

  // 3. Missing Critical Decisions (linked strictly to the 6 core checks)
  const addCriticalMissing = (
    present: boolean,
    qId: string,
    title: string,
    field: string,
    dimension: ReadinessDimensionKey,
    pointsValue: number,
    question: string,
    whyItMatters: string,
    quickOptions: string[]
  ) => {
    if (present) return;
    const ans = resolveAnswer(qId);
    items.push({
      id: `tri-missing-${qId}`,
      priority: 'Critical',
      bucket: ans ? 'Confirmed' : 'Missing',
      originalBucket: 'Missing',
      title,
      detail: ans ? `Confirmed: ${ans}` : 'To be confirmed',
      linkedQuestionId: qId,
      resolvedAnswer: ans,
      isFromResolution: Boolean(ans),
      briefField: field,
    });

    questions.push({
      id: qId,
      priority: 'Critical',
      tierNumber: 1,
      tierLabel: 'Critical Blockers',
      sourceBucket: 'Missing',
      briefField: field,
      dimension,
      pointsValue,
      question,
      whyItMatters,
      quickOptions,
      resolvedAnswer: ans,
    });
  };

  addCriticalMissing(
    Boolean(basePages),
    qMap.pages,
    'Pages / Screens Scope',
    'Pages/Screens',
    'coreFeatures',
    8,
    isMarathi
      ? 'पहिल्या रिलीझमध्ये नेमकी किती पेजेस किंवा स्क्रीन हवी आहेत?'
      : isHindi
      ? 'पहले रिलीज़ में सटीक कितने पेज या स्क्रीन चाहिए?'
      : 'How many exact pages or screens are required in the initial release?',
    isMarathi
      ? 'पेजेस/स्क्रीनच्या संख्येवरून डिझाइन, डेव्हलपमेंट आणि टेस्टिंगचा वेळ ठरतो.'
      : isHindi
      ? 'पेज या स्क्रीन की संख्या से डिज़ाइन और डेवलपमेंट का समय तय होता है।'
      : 'Exact page/screen count directly drives UI, routing, and QA effort.',
    isMarathi
      ? ['५ पेजेस (होम, अबाउट, सेवा, गॅलरी, संपर्क)', '४ मुख्य अ‍ॅप स्क्रीन', 'एक सिंगल लँडिंग पेज']
      : isHindi
      ? ['5 पेज (होम, अबाउट, सर्विस, गैलरी, कॉन्टैक्ट)', '4 मुख्य ऐप स्क्रीन', 'सिर्फ 1 लैंडिंग पेज']
      : ['5 pages (Home, About, Menu/Services, Gallery, Contact)', '4 core app screens (Catalog, Cart, Checkout, Track)', 'Single high-converting landing page']
  );

  addCriticalMissing(
    Boolean(baseBudget),
    qMap.budget,
    'Budget Ceiling',
    'Budget',
    'timelineBudget',
    8,
    isMarathi
      ? 'या प्रोजेक्टसाठी तुमचे मंजूर बजेट किंवा खर्च मर्यादा काय आहे?'
      : isHindi
      ? 'इस प्रोजेक्ट के लिए आपका तय बजट या अधिकतम सीमा क्या है?'
      : 'What is the approved budget ceiling or range for this project?',
    isMarathi
      ? 'बजेटनुसार फीचर्स, डिझाइन आणि थर्ड-पार्टी टूल्सची निवड ठरते.'
      : isHindi
      ? 'बजट के आधार पर फीचर्स और थर्ड-पार्टी सेवाओं का दायरा तय होता है।'
      : 'Commercial boundaries determine build depth and third-party services.',
    ['₹25,000–₹35,000', '₹35,000–₹60,000', '₹60,000–₹1,00,000']
  );

  addCriticalMissing(
    Boolean(baseDeadline),
    qMap.deadline,
    'Delivery Deadline',
    'Deadline',
    'timelineBudget',
    7,
    isMarathi
      ? hasUrgencyCue
        ? 'तुम्ही काम लवकर/तातडीने हवे असे म्हटले आहे — नेमकी लॉन्च तारीख किंवा आठवडे कोणते?'
        : 'या प्रोजेक्टसाठी नेमकी लॉन्च तारीख किंवा कामाचा कालावधी (आठवडे) किती आहे?'
      : isHindi
      ? hasUrgencyCue
        ? 'आपने काम जल्दी/तुरंत होने को कहा है — सटीक लॉन्च तारीख या कितने हफ्ते हैं?'
        : 'इस प्रोजेक्ट की सटीक लॉन्च तारीख या समय-सीमा (हफ्तों में) क्या है?'
      : hasUrgencyCue
      ? 'You marked this as urgent — what exact launch deadline or delivery window applies?'
      : 'What is the exact launch deadline or delivery window in weeks?',
    isMarathi
      ? 'ठोस तारीख ठरवल्यास काम योग्य गतीने होते आणि नंतरच्या अडचणी टळतात.'
      : isHindi
      ? 'तय समय-सीमा से काम सही गति से होता है और देरी की आशंका कम रहती है।'
      : 'Fixes sprint pacing and prevents open-ended urgency expectations.',
    isMarathi
      ? ['२ आठवडे (MVP)', '३ आठवडे', '४–६ आठवडे']
      : isHindi
      ? ['2 हफ्ते (MVP)', '3 हफ्ते', '4–6 हफ्ते']
      : ['2 weeks (MVP)', '3 weeks', '4–6 weeks']
  );

  addCriticalMissing(
    Boolean(baseContentOwner),
    qMap.contentOwner,
    'Content & Asset Owner',
    'Content Owner',
    'coreFeatures',
    3,
    isMarathi
      ? 'अंतिम लोगो, फोटो आणि मजकूर (copy) काम सुरू होण्यापूर्वी कोण देईल?'
      : isHindi
      ? 'फाइनल लोगो, फोटो और टेक्स्ट कंटेंट काम शुरू होने से पहले कौन देगा?'
      : 'Who will supply the final logo, photos, and text copy before build?',
    isMarathi
      ? 'वेळेवर कंटेंट न मिळणे हे लॉन्चला उशीर होण्याचे मुख्य कारण आहे.'
      : isHindi
      ? 'कंटेंट देर से मिलना लॉन्च में देरी का सबसे बड़ा कारण होता है।'
      : 'Missing client assets are the #1 cause of launch delays.',
    isMarathi
      ? ['क्लायंट लोगो, फोटो व मजकूर देईल', 'क्लायंट लोगो देईल; डेव्हलपर मजकूर लिहील', 'स्टॉक फोटो + नवीन लोगो आवश्यक']
      : isHindi
      ? ['क्लाइंट लोगो, फोटो और टेक्स्ट देगा', 'क्लाइंट लोगो देगा; डेवलपर टेक्स्ट लिखेगा', 'स्टॉक फोटो + नया लोगो चाहिए']
      : ['Client supplies logo, photos & copy', 'Client supplies logo; developer drafts copy', 'Stock media + new logo required']
  );

  addCriticalMissing(
    Boolean(baseTargetUsers),
    qMap.targetUsers,
    'Target Users & Segment',
    'Target Users',
    'targetUsers',
    12,
    isMarathi
      ? 'मुख्य ग्राहक/वापरकर्ते कोण आहेत आणि त्यांनी येथे नेमकी कोणती कृती करावी?'
      : isHindi
      ? 'मुख्य यूज़र/ग्राहक कौन हैं और उन्हें यहाँ मुख्य रूप से क्या करना होगा?'
      : 'Who are the primary end users and what key action should they complete?',
    isMarathi
      ? 'वापरकर्त्यांनुसार पेजची मांडणी, भाषा आणि बटणे ठरवली जातात.'
      : isHindi
      ? 'यूज़र के अनुसार लेआउट, भाषा और मुख्य फ्लो तैयार होता है।'
      : 'Shapes layout hierarchy, language tone, and conversion flow.',
    isMarathi
      ? ['स्थानिक ग्राहक बुकिंगसाठी', 'मोबाइलवर ऑनलाइन ऑर्डर देणारे', 'B2B कोटेशन मागणारे ग्राहक']
      : isHindi
      ? ['स्थानीय ग्राहक बुकिंग के लिए', 'मोबाइल से ऑनलाइन ऑर्डर करने वाले', 'B2B कोटेशन माँगने वाले ग्राहक']
      : ['Local walk-in customers booking visits', 'Mobile shoppers placing repeat orders', 'B2B leads requesting quotes']
  );

  addCriticalMissing(
    Boolean(baseDoD),
    qMap.dod,
    'Definition of Done',
    'Definition of Done',
    'resolvedAmbiguities',
    4,
    isMarathi
      ? 'काम पूर्ण झाले आणि हस्तांतरणासाठी तयार आहे हे कोणत्या निकषांवरून ठरवायचे?'
      : isHindi
      ? 'किन मानकों पर तय होगा कि प्रोजेक्ट पूरा और हैंडओवर के लिए तैयार है?'
      : 'What acceptance criteria confirm the build is ready for handover?',
    isMarathi
      ? 'स्पष्ट निकष असतील तर अनावश्यक बदल आणि वाद टळतात.'
      : isHindi
      ? 'स्पष्ट स्वीकृति मानकों से बार-बार के बदलाव और विवाद नहीं होते।'
      : 'Prevents endless post-launch revision loops.',
    isMarathi
      ? ['मोबाइल टेस्ट + लाइव्ह डिप्लॉय + क्लायंट मंजुरी', 'Chrome व Safari वर मुख्य फ्लो तपासणी', 'वेगवान लोड आणि झिरो त्रुटी']
      : isHindi
      ? ['मोबाइल टेस्ट + लाइव डिप्लॉय + क्लाइंट मंजूरी', 'Chrome और Safari पर मुख्य फ्लो जाँच', 'तेज़ लोड और ज़ीरो कंसोल एरर']
      : ['Mobile tested + live deploy + client sign-off', 'Core user flow verified on Chrome & Safari', 'Lighthouse 90+ & zero console errors']
  );

  // Missing Tech Stack / Platform (Critical if none stated)
  if (analysis.stage3Requirements.evidenceTech.length === 0) {
    const ans = resolveAnswer(qMap.tech);
    items.push({
      id: `tri-missing-${qMap.tech}`,
      priority: 'Critical',
      bucket: ans ? 'Confirmed' : 'Missing',
      originalBucket: 'Missing',
      title: 'Tech Stack / Platform',
      detail: ans ? `Confirmed: ${ans}` : 'To be confirmed',
      linkedQuestionId: qMap.tech,
      resolvedAnswer: ans,
      isFromResolution: Boolean(ans),
      briefField: 'Tech Stack',
    });

    questions.push({
      id: qMap.tech,
      priority: 'Critical',
      tierNumber: 1,
      tierLabel: 'Critical Blockers',
      sourceBucket: 'Missing',
      briefField: 'Tech Stack',
      dimension: 'techConstraints',
      pointsValue: 13,
      question:
        analysis.stage2Intent.domain === 'Mobile App'
          ? 'Which target platform is required: Android only, cross-platform (Flutter/RN), or mobile-first PWA?'
          : 'Do you require a specific tech stack, CMS, or hosting constraint?',
      whyItMatters:
        'Platform decisions change architecture, app-store lead times, and maintenance cost.',
      quickOptions:
        analysis.stage2Intent.domain === 'Mobile App'
          ? ['Cross-platform (Flutter / RN)', 'Android-first APK', 'Mobile-first Web App (PWA)']
          : ['React + Tailwind static site', 'Next.js + headless CMS', 'WordPress / managed builder'],
      resolvedAnswer: ans,
    });
  }

  // 4. Add-on Enhancements (Missing secondary integrations)
  if (
    analysis.stage3Requirements.unstated.some(
      (u) => u.label === 'Notification / Fulfillment Channel'
    )
  ) {
    const ans = resolveAnswer(qMap.fulfillment);
    items.push({
      id: `tri-missing-${qMap.fulfillment}`,
      priority: 'Add-on',
      bucket: ans ? 'Confirmed' : 'Missing',
      originalBucket: 'Missing',
      title: 'Booking / Order Notifications',
      detail: ans ? `Confirmed: ${ans}` : 'To be confirmed',
      linkedQuestionId: qMap.fulfillment,
      resolvedAnswer: ans,
      isFromResolution: Boolean(ans),
      briefField: 'Notifications',
    });

    questions.push({
      id: qMap.fulfillment,
      priority: 'Add-on',
      tierNumber: 2,
      tierLabel: 'Add-on Enhancements',
      sourceBucket: 'Missing',
      briefField: 'Notifications',
      dimension: 'coreFeatures',
      pointsValue: 4,
      question:
        'Where should incoming bookings or orders be sent (Email, WhatsApp, or dashboard)?',
      whyItMatters: 'Clarifies whether backend webhook or email wiring is needed.',
      quickOptions: [
        'Instant email + SMS alert',
        'WhatsApp Business notification',
        'Google Sheet / CRM sync',
      ],
      resolvedAnswer: ans,
    });
  }

  if (
    analysis.stage3Requirements.unstated.some(
      (u) => u.label === 'Hosting, Domain & Launch Ownership'
    )
  ) {
    const ans = resolveAnswer(qMap.hosting);
    items.push({
      id: `tri-missing-${qMap.hosting}`,
      priority: 'Add-on',
      bucket: ans ? 'Confirmed' : 'Missing',
      originalBucket: 'Missing',
      title: 'Hosting & Domain Ownership',
      detail: ans ? `Confirmed: ${ans}` : 'To be confirmed',
      linkedQuestionId: qMap.hosting,
      resolvedAnswer: ans,
      isFromResolution: Boolean(ans),
      briefField: 'Hosting & Domain',
    });

    questions.push({
      id: qMap.hosting,
      priority: 'Add-on',
      tierNumber: 2,
      tierLabel: 'Add-on Enhancements',
      sourceBucket: 'Missing',
      briefField: 'Hosting & Domain',
      dimension: 'techConstraints',
      pointsValue: 3,
      question:
        'Who will own and pay for the domain name, hosting, and SSL setup?',
      whyItMatters: 'Ensures smooth handover and clarifies recurring charges.',
      quickOptions: [
        'Client owns domain & Vercel/host',
        'Developer sets up under client email',
        'Deploy on existing client server',
      ],
      resolvedAnswer: ans,
    });
  }

  // 5. Optional Nice-to-Haves
  if (!/\banalytics\b/i.test(text)) {
    const ans = resolveAnswer(qMap.analytics);
    items.push({
      id: `tri-missing-${qMap.analytics}`,
      priority: 'Optional',
      bucket: ans ? 'Confirmed' : 'Missing',
      originalBucket: 'Missing',
      title: 'Analytics & Event Tracking',
      detail: ans ? `Confirmed: ${ans}` : 'To be confirmed',
      linkedQuestionId: qMap.analytics,
      resolvedAnswer: ans,
      isFromResolution: Boolean(ans),
      briefField: 'Analytics',
    });

    questions.push({
      id: qMap.analytics,
      priority: 'Optional',
      tierNumber: 3,
      tierLabel: 'Optional Nice-to-Haves',
      sourceBucket: 'Missing',
      briefField: 'Analytics',
      dimension: 'coreFeatures',
      pointsValue: 2,
      question:
        'Would you like basic visitor and conversion tracking (e.g., button clicks & bookings) included?',
      whyItMatters: 'Measures ROI after launch without affecting core MVP build.',
      quickOptions: [
        'Yes — privacy-friendly pageview counter',
        'Yes — GA4 conversion events',
        'Not needed for initial launch',
      ],
      resolvedAnswer: ans,
    });
  }

  if (!/\bSEO\b/i.test(text)) {
    const ans = resolveAnswer(qMap.seo);
    items.push({
      id: `tri-missing-${qMap.seo}`,
      priority: 'Optional',
      bucket: ans ? 'Confirmed' : 'Missing',
      originalBucket: 'Missing',
      title: 'SEO Meta & Local Schema',
      detail: ans ? `Confirmed: ${ans}` : 'To be confirmed',
      linkedQuestionId: qMap.seo,
      resolvedAnswer: ans,
      isFromResolution: Boolean(ans),
      briefField: 'SEO & Schema',
    });

    questions.push({
      id: qMap.seo,
      priority: 'Optional',
      tierNumber: 3,
      tierLabel: 'Optional Nice-to-Haves',
      sourceBucket: 'Missing',
      briefField: 'SEO & Schema',
      dimension: 'techConstraints',
      pointsValue: 2,
      question:
        'Should we add OpenGraph social previews, sitemap, and local business SEO metadata?',
      whyItMatters: 'Helps local search discovery and cleaner link previews on WhatsApp.',
      quickOptions: [
        'Yes — meta tags, OG card & sitemap',
        'Basic page titles only',
        'Skip for now (add later)',
      ],
      resolvedAnswer: ans,
    });
  }

  // Build 3×3 Matrix Counts
  const matrixCounts: Record<TriagePriority, Record<TriageBucket, number>> = {
    Critical: { Confirmed: 0, Unclear: 0, Missing: 0 },
    'Add-on': { Confirmed: 0, Unclear: 0, Missing: 0 },
    Optional: { Confirmed: 0, Unclear: 0, Missing: 0 },
  };
  for (const item of items) {
    matrixCounts[item.priority][item.bucket] += 1;
  }

  // Sort questions strictly by tier (#1 Critical → #2 Add-on → #3 Optional)
  questions.sort((a, b) => a.tierNumber - b.tierNumber);

  const confirmedItems = items.filter((i) => i.bucket === 'Confirmed');
  const unclearItems = items.filter((i) => i.bucket === 'Unclear');
  const missingItems = items.filter((i) => i.bucket === 'Missing');

  // Guard type usage
  void PRIORITIES;
  void BUCKETS;

  return {
    criticalMissing: criticalChecks,
    activeMissingPills,
    items,
    confirmedItems,
    unclearItems,
    missingItems,
    matrixCounts,
    questions,
    briefFields,
  };
}

/**
 * Computes live Readiness Gate score incorporating answers from both
 * Step 1 analysis and Step 2 Prioritized Client Questions without exceeding
 * each dimension's maximum weight.
 */
export function computeCombinedReadiness(
  analysis: AnalysisResult,
  triage: TriageSnapshot,
  answers: Record<string, string>
): ReadinessResult {
  const baseBreakdown = analysis.readiness.breakdown;

  // Sum bonus strictly from Step 2 resolved questions per dimension
  const bonusByDim: Record<ReadinessDimensionKey, number> = {
    coreFeatures: 0,
    intent: 0,
    targetUsers: 0,
    techConstraints: 0,
    timelineBudget: 0,
    resolvedAmbiguities: 0,
  };

  for (const q of triage.questions) {
    const val = (answers[q.id] ?? '').trim();
    if (val.length > 0 && !isUndecidedAnswer(val)) {
      bonusByDim[q.dimension] += q.pointsValue;
    }
  }

  // Also include any Step 1 questions if answered via Step 1 ClarificationQA
  for (const q of analysis.stage4Clarification.questions) {
    const val = (answers[q.id] ?? '').trim();
    if (val.length > 0 && !isUndecidedAnswer(val)) {
      bonusByDim[q.dimension] += q.pointsValue;
    }
  }

  const breakdown = baseBreakdown.map((item) => {
    const bonus = bonusByDim[item.key] ?? 0;
    const score = Math.min(item.max, item.baseScore + bonus);
    const appliedBonus = score - item.baseScore;
    return {
      ...item,
      bonusFromAnswers: appliedBonus,
      score,
    };
  });

  const baseTotal = breakdown.reduce((sum, i) => sum + i.baseScore, 0);
  const total = Math.min(
    100,
    breakdown.reduce((sum, i) => sum + i.score, 0)
  );

  const missingCriticalCount = triage.activeMissingPills.length;
  let zone: ReadinessResult['zone'] = 'BLOCKED';
  let gateLabel = 'BLOCKED — Targeted Clarification Required';
  if (total >= 80 && missingCriticalCount === 0) {
    zone = 'READY';
    gateLabel = 'READY — Builder-Ready Spec Unlocked';
  } else if (total >= 60) {
    zone = 'CAUTION';
    gateLabel =
      total >= 80 && missingCriticalCount > 0
        ? `CAUTION — Blocked from READY (${missingCriticalCount} core item${missingCriticalCount === 1 ? '' : 's'} undecided)`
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
 * Generates copy-ready client clarification messages in Standard Email or
 * WhatsApp-Ready format strictly from unresolved (or all filtered) questions.
 */
export function formatQuestionsMessage(
  questions: PrioritizedQuestion[],
  mode: 'email' | 'whatsapp',
  domain: string,
  readinessTotal: number
): string {
  const openQuestions = questions.filter((q) => !q.resolvedAnswer);
  const list = openQuestions.length > 0 ? openQuestions : questions;

  if (list.length === 0) {
    return 'All prioritized questions are resolved. Ready to finalize scope.';
  }

  const tier1 = list.filter((q) => q.tierNumber === 1);
  const tier2 = list.filter((q) => q.tierNumber === 2);
  const tier3 = list.filter((q) => q.tierNumber === 3);

  if (mode === 'whatsapp') {
    const lines: string[] = [
      `Hi! Quick questions before we lock the ${domain} scope (current readiness: ${readinessTotal}/100):`,
      '',
    ];
    if (tier1.length > 0) {
      lines.push('*1) Must-Confirm Blockers*');
      tier1.forEach((q, idx) => lines.push(`${idx + 1}. ${q.question}`));
      lines.push('');
    }
    if (tier2.length > 0) {
      lines.push('*2) Add-on Details*');
      tier2.forEach((q, idx) => lines.push(`${idx + 1}. ${q.question}`));
      lines.push('');
    }
    if (tier3.length > 0) {
      lines.push('*3) Optional Nice-to-Haves*');
      tier3.forEach((q, idx) => lines.push(`${idx + 1}. ${q.question}`));
      lines.push('');
    }
    lines.push('Reply with quick points and we will finalize the plan.');
    return lines.join('\n').trim();
  }

  // Standard Email format
  const lines: string[] = [
    `Subject: Quick Clarifications Needed — ${domain} Project Scope`,
    '',
    'Hello,',
    '',
    `Thanks for sharing your brief. To ensure we quote accurately with zero assumptions (current Readiness Gate: ${readinessTotal}/100), could you confirm the following points?`,
    '',
  ];
  if (tier1.length > 0) {
    lines.push('#1 Critical Blockers');
    tier1.forEach((q, idx) =>
      lines.push(`  ${idx + 1}. [${q.briefField}] ${q.question}`)
    );
    lines.push('');
  }
  if (tier2.length > 0) {
    lines.push('#2 Add-on Enhancements');
    tier2.forEach((q, idx) =>
      lines.push(`  ${idx + 1}. [${q.briefField}] ${q.question}`)
    );
    lines.push('');
  }
  if (tier3.length > 0) {
    lines.push('#3 Optional Nice-to-Haves');
    tier3.forEach((q, idx) =>
      lines.push(`  ${idx + 1}. [${q.briefField}] ${q.question}`)
    );
    lines.push('');
  }
  lines.push('Once confirmed, we will send the builder-ready specification and timeline.');
  lines.push('');
  lines.push('Best regards,');
  return lines.join('\n').trim();
}
