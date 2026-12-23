import type { PiiRedactionMatch, PiiRedactionResult } from './types.ts';

function maskPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    const first2 = digits.slice(2, 4);
    const last2 = digits.slice(-2);
    return `+91-${first2}XXXXXX${last2}`;
  }
  if (digits.length === 10) {
    const first2 = digits.slice(0, 2);
    const last2 = digits.slice(-2);
    const hasPlus91 = raw.trim().startsWith('+91');
    return hasPlus91 ? `+91-${first2}XXXXXX${last2}` : `${first2}XXXXXX${last2}`;
  }
  if (digits.length >= 8) {
    const hasPlus = raw.trim().startsWith('+');
    const keepStart = hasPlus ? digits.slice(0, 4) : digits.slice(0, 2);
    const keepEnd = digits.slice(-2);
    const maskedLen = Math.max(4, digits.length - keepStart.length - keepEnd.length);
    return `${hasPlus ? '+' : ''}${keepStart}${'X'.repeat(maskedLen)}${keepEnd}`;
  }
  return '[PHONE_REDACTED]';
}

function maskAccountNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const last4 = digits.slice(-4);
  if (digits.length >= 15) {
    return `XXXX-XXXX-XXXX-${last4}`;
  }
  if (digits.length >= 13) {
    return `XXXX-XXXX-XX${last4}`;
  }
  return `XXXX-XXXX-${last4}`;
}

/**
 * Masks an email address for UI notices and session receipt logs (e.g. b***@agency.com).
 */
export function maskEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex === trimmed.length - 1) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  return `${local.slice(0, 1)}***@${domain}`;
}

interface RawSpanReplacement {
  start: number;
  end: number;
  type: 'email' | 'account' | 'phone';
  masked: string;
}

/**
 * Unicode-safe deterministic PII redactor.
 * Masks emails, 12-16 digit card/account numbers, and phone numbers across
 * any script (Latin, Devanagari, Arabic, Cyrillic, CJK, etc.) while keeping
 * exact UTF-16 character offsets aligned with the resulting redacted string.
 */
export function redactPii(input: string): PiiRedactionResult {
  if (!input) {
    return {
      redactedText: '',
      totalMasked: 0,
      counts: { phones: 0, emails: 0, accounts: 0 },
      matches: [],
    };
  }

  const replacements: RawSpanReplacement[] = [];

  const overlapsExisting = (start: number, end: number): boolean =>
    replacements.some((r) => start < r.end && end > r.start);

  // 1. Emails (Unicode-safe boundary check so emails next to Devanagari/CJK/Arabic punctuation match)
  const emailRegex = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![A-Za-z0-9._%+-])/gu;
  for (const match of input.matchAll(emailRegex)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (!overlapsExisting(start, end)) {
      replacements.push({
        start,
        end,
        type: 'email',
        masked: '[EMAIL_REDACTED]',
      });
    }
  }

  // 2. 12-16 digit card / bank / Aadhaar-length account numbers
  // Evaluated before phone regex so long digit sequences are never partially masked as phones.
  const accountRegex = /(?<![0-9])[0-9](?:[ -]?[0-9]){11,15}(?![0-9])/gu;
  for (const match of input.matchAll(accountRegex)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const end = start + raw.length;
    const digitCount = raw.replace(/\D/g, '').length;
    if (digitCount < 12 || digitCount > 16) continue;
    const charBefore = start > 0 ? input[start - 1] : '';
    if (charBefore === '+' && digitCount <= 13) {
      continue;
    }
    if (!overlapsExisting(start, end)) {
      replacements.push({
        start,
        end,
        type: 'account',
        masked: maskAccountNumber(raw),
      });
    }
  }

  // 3. Phone numbers (Indian +91/10-digit mobile and international E.164-like formats)
  // Uses Unicode-safe currency and digit guards without ASCII \b so non-Latin scripts stay untouched.
  const phoneRegex =
    /(?:\+91[\s.-]?[6-9]\d{4}[\s.-]?\d{5}|\+91[\s.-]?[6-9]\d{9}|\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}|(?<![0-9₹$€£¥,.])[6-9]\d{4}[\s-]\d{5}(?![0-9])|(?<![0-9₹$€£¥,.])[6-9]\d{9}(?![0-9])|(?<![0-9₹$€£¥,.])\d{3}[\s.-]\d{3}[\s.-]\d{4}(?![0-9]))/gu;
  for (const match of input.matchAll(phoneRegex)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const end = start + raw.length;
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 13) continue;
    if (!overlapsExisting(start, end)) {
      replacements.push({
        start,
        end,
        type: 'phone',
        masked: maskPhone(raw),
      });
    }
  }

  // Sort left to right and build redacted text with exact UTF-16 output offsets
  replacements.sort((a, b) => a.start - b.start);

  let cursor = 0;
  let redactedText = '';
  const matches: PiiRedactionMatch[] = [];
  const counts = { phones: 0, emails: 0, accounts: 0 };

  for (const item of replacements) {
    redactedText += input.slice(cursor, item.start);
    const outStart = redactedText.length;
    redactedText += item.masked;
    const outEnd = redactedText.length;
    cursor = item.end;

    matches.push({
      type: item.type,
      maskedValue: item.masked,
      char_start: outStart,
      char_end: outEnd,
    });

    if (item.type === 'phone') counts.phones += 1;
    if (item.type === 'email') counts.emails += 1;
    if (item.type === 'account') counts.accounts += 1;
  }

  redactedText += input.slice(cursor);

  return {
    redactedText,
    totalMasked: matches.length,
    counts,
    matches,
  };
}
