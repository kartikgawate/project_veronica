import type { SampleBrief } from './types';

export const SAMPLE_BRIEFS: SampleBrief[] = [
  {
    id: 'vague-english',
    label: 'Vague English',
    hint: 'High ambiguity',
    text: 'Build a modern website quickly for my business.',
  },
  {
    id: 'hinglish-mixed',
    label: 'Hinglish Mixed',
    hint: 'Code-mixed cafe brief',
    text: 'Bhai ek mast modern website banvani hai mere cafe ke liye, ASAP chahiye with online menu and WhatsApp order. Budget baad mein dekhte hain.',
  },
  {
    id: 'marathi-english',
    label: 'Marathi-English Mixed',
    hint: 'Code-mixed shop app',
    text: 'Mala ek simple app pahije mazya shop sathi, customer online order deu shakel ani delivery track karel. Urgent aahe, cost nantar baghu.',
  },
  {
    id: 'detailed-brief',
    label: 'Detailed Brief',
    hint: 'Structured clinic spec',
    text: 'We need a 5-page React marketing website for a Pune dental clinic with online appointment booking, Google Maps embed, and mobile responsiveness. Deadline is 3 weeks. Budget is ₹35,000. Client will supply logo and doctor photos.',
  },
];
