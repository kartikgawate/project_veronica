import type { Request, Response } from 'express';
import PDFDocument from 'pdfkit';
import { z } from 'zod';

const PdfExportSchema = z.object({
  projectTitle: z.string().trim().min(1).max(180),
  projectType: z.string().trim().min(1).max(140),
  detectedLanguage: z.string().trim().min(1).max(80),
  readinessScore: z.number().min(0).max(100),
  readinessZone: z.enum(['BLOCKED', 'CAUTION', 'READY']),
  redactedQuote: z.string().max(12000),
  evidenceSpans: z
    .array(
      z.object({
        label: z.string().max(80),
        quote: z.string().max(400),
        char_start: z.number().int().min(0),
        char_end: z.number().int().min(0),
      })
    )
    .max(25)
    .optional(),
  blockingItems: z.array(z.string().max(240)).max(25).optional(),
  confirmedItems: z.array(z.string().max(320)).max(40).optional(),
  unclearItems: z.array(z.string().max(320)).max(40).optional(),
  missingItems: z.array(z.string().max(320)).max(40).optional(),
  timeline: z.string().max(400).optional(),
  budget: z.string().max(400).optional(),
  deliverables: z
    .array(
      z.object({
        ears_type: z.string().max(24),
        priority: z.string().max(32),
        statement: z.string().max(480),
        status: z.string().max(32).optional(),
        scopeTag: z.enum(['Core', 'Later']).optional(),
      })
    )
    .max(60)
    .optional(),
  laterRequests: z
    .array(
      z.object({
        statement: z.string().max(480),
        priority: z.string().max(40),
        status: z.string().max(60).optional(),
      })
    )
    .max(40)
    .optional(),
  pendingQuestions: z
    .array(
      z.object({
        question: z.string().max(320),
        priority: z.string().max(40),
      })
    )
    .max(30)
    .optional(),
  sha256Seal: z.string().max(64).nullable().optional(),
  clientSignoffName: z.string().max(120).nullable().optional(),
  clientSignoffTimestamp: z.string().max(64).nullable().optional(),
  timestampIso: z.string().max(64).optional(),
});

// Complex scripts where standard pdfkit Helvetica lacks OpenType shaping/glyphs
const COMPLEX_SCRIPT_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'Devanagari', regex: /[\u0900-\u097F]/ },
  { name: 'Arabic', regex: /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/ },
  { name: 'CJK', regex: /[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/ },
  { name: 'Bengali', regex: /[\u0980-\u09FF]/ },
  { name: 'Gurmukhi', regex: /[\u0A00-\u0A7F]/ },
  { name: 'Gujarati', regex: /[\u0A80-\u0AFF]/ },
  { name: 'Tamil', regex: /[\u0B80-\u0BFF]/ },
  { name: 'Telugu', regex: /[\u0C00-\u0C7F]/ },
  { name: 'Kannada', regex: /[\u0C80-\u0CFF]/ },
  { name: 'Malayalam', regex: /[\u0D00-\u0D7F]/ },
  { name: 'Hebrew', regex: /[\u0590-\u05FF]/ },
  { name: 'Thai', regex: /[\u0E00-\u0E7F]/ },
];

export function detectComplexScripts(text: string): string[] {
  const hits: string[] = [];
  for (const s of COMPLEX_SCRIPT_PATTERNS) {
    if (s.regex.test(text)) hits.push(s.name);
  }
  return hits;
}

/**
 * Replaces symbols absent from PDFKit's built-in Helvetica WinAnsi encoding
 * (most importantly Indian Rupee ₹ U+20B9, arrows, math operators, and smart dashes)
 * so zero broken glyph boxes appear in standard executive Latin PDFs.
 */
export function normalizeWinAnsiSymbols(raw: string): {
  text: string;
  normalizedTags: string[];
} {
  const tags = new Set<string>();
  let out = raw || '';

  if (/\u20B9/.test(out)) {
    tags.add('INR');
    out = out.replace(/\u20B9\s*/g, 'INR ');
  }
  if (/[\u2192\u2794]/.test(out)) {
    tags.add('arrows');
    out = out.replace(/[\u2192\u2794]/g, '->');
  }
  if (/\u2190/.test(out)) {
    tags.add('arrows');
    out = out.replace(/\u2190/g, '<-');
  }
  if (/\u2260/.test(out)) {
    tags.add('math');
    out = out.replace(/\u2260/g, '!=');
  }
  if (/\u2264/.test(out)) {
    tags.add('math');
    out = out.replace(/\u2264/g, '<=');
  }
  if (/\u2265/.test(out)) {
    tags.add('math');
    out = out.replace(/\u2265/g, '>=');
  }
  if (/[\u2713\u2714]/.test(out)) {
    out = out.replace(/[\u2713\u2714]/g, '[OK]');
  }
  if (/[\u2715\u2717\u2718]/.test(out)) {
    out = out.replace(/[\u2715\u2717\u2718]/g, '[X]');
  }
  out = out
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\u00A0/g, ' ')
    // Strip any remaining non-WinAnsi glyphs outside basic printable Latin-1 + Euro/Pound/Yen
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF\u20AC]/g, '');

  return { text: out, normalizedTags: Array.from(tags) };
}

function zoneColor(zone: 'BLOCKED' | 'CAUTION' | 'READY'): string {
  if (zone === 'READY') return '#059669';
  if (zone === 'CAUTION') return '#D97706';
  return '#E11D48';
}

export function handleExportPdf(req: Request, res: Response): void {
  const parsed = PdfExportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Analyze a brief before exporting a PDF.' });
    return;
  }

  const d = parsed.data;
  const combinedText = [
    d.projectTitle,
    d.projectType,
    d.detectedLanguage,
    d.redactedQuote,
    ...(d.confirmedItems || []),
    ...(d.unclearItems || []),
    ...(d.missingItems || []),
    ...(d.deliverables || []).map((x) => x.statement),
    ...(d.pendingQuestions || []).map((x) => x.question),
  ].join('\n');

  const complexScripts = detectComplexScripts(combinedText);
  if (complexScripts.length > 0) {
    res.setHeader('X-Veronica-Requires-Print-View', 'true');
    res.setHeader('X-Veronica-Detected-Scripts', complexScripts.join(','));
    res.status(200).json({
      requiresPrintView: true,
      detectedScripts: complexScripts,
      message: `This brief contains ${complexScripts.join(', ')} script text. Use "Print / Multilingual PDF" so Noto fonts render every glyph crisply without boxes.`,
    });
    return;
  }

  const allNormalizedTags = new Set<string>();
  const clean = (s: string) => {
    const r = normalizeWinAnsiSymbols(s);
    r.normalizedTags.forEach((t) => allNormalizedTags.add(t));
    return r.text;
  };

  // Pre-scan symbols so response header can accurately disclose INR/symbol normalization
  clean(combinedText);

  const safeFileSlug =
    d.projectTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'veronica-brief';

  const timestampStr = d.timestampIso || new Date().toISOString();

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeFileSlug}-veronica.pdf"`
  );
  if (allNormalizedTags.size > 0) {
    res.setHeader(
      'X-Veronica-Normalized-Symbols',
      Array.from(allNormalizedTags).join(',')
    );
  }

  const doc = new PDFDocument({
    size: 'A4',
    bufferPages: true,
    margins: { top: 44, bottom: 52, left: 44, right: 44 },
    info: {
      Title: clean(`Veronica Specification - ${d.projectTitle}`),
      Author: 'Veronica - Team Six Spartans',
      Subject: clean(`Evidence-Locked Requirements Specification (${d.readinessZone})`),
    },
  });

  doc.pipe(res);

  const pageWidth = doc.page.width;
  const left = 44;
  const contentWidth = pageWidth - left * 2;

  const ensureSpace = (neededHeight: number) => {
    if (doc.y + neededHeight > doc.page.height - 58) {
      doc.addPage();
    }
  };

  const sectionHeading = (title: string) => {
    ensureSpace(34);
    doc.moveDown(0.7);
    const y = doc.y;
    doc.fillColor('#2563EB').rect(left, y + 2, 3, 13).fill();
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(clean(title), left + 9, y, { width: contentWidth - 9 });
    doc.moveDown(0.35);
    doc
      .strokeColor('#E2E8F0')
      .lineWidth(0.75)
      .moveTo(left, doc.y)
      .lineTo(left + contentWidth, doc.y)
      .stroke();
    doc.moveDown(0.45);
  };

  // --- Executive White + Cobalt Header Band ---
  doc.rect(0, 0, pageWidth, 84).fill('#0F1D3D');
  doc.rect(0, 84, pageWidth, 4).fill('#2563EB');

  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(19)
    .text('VERONICA', left, 24, { width: 320 });
  doc
    .fillColor('#93C5FD')
    .font('Helvetica')
    .fontSize(9.5)
    .text('Evidence-Locked Requirements Specification  |  Team Six Spartans', left, 49, {
      width: 380,
    });

  doc
    .fillColor('#CBD5E1')
    .font('Helvetica')
    .fontSize(8)
    .text(`Generated: ${timestampStr.replace('T', ' ').slice(0, 19)} UTC`, left + 330, 30, {
      width: contentWidth - 330,
      align: 'right',
    });
  doc
    .fillColor('#38BDF8')
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .text('Assumptions: 0  |  PII-Redacted', left + 330, 46, {
      width: contentWidth - 330,
      align: 'right',
    });

  doc.y = 108;

  // --- Project Title & Metadata Card ---
  const cardY = doc.y;
  const metaHeight = d.timeline || d.budget ? 86 : 74;
  doc.roundedRect(left, cardY, contentWidth, metaHeight, 6).fillAndStroke('#F8FAFC', '#CBD5E1');

  doc
    .fillColor('#0F172A')
    .font('Helvetica-Bold')
    .fontSize(14)
    .text(clean(d.projectTitle), left + 14, cardY + 12, { width: contentWidth - 150 });

  doc
    .fillColor('#475569')
    .font('Helvetica')
    .fontSize(9)
    .text(
      `Type: ${clean(d.projectType)}   |   Language: ${clean(d.detectedLanguage)}`,
      left + 14,
      cardY + 34,
      { width: contentWidth - 150 }
    );

  if (d.timeline || d.budget) {
    const lineParts: string[] = [];
    if (d.timeline) lineParts.push(`Timeline: ${clean(d.timeline)}`);
    if (d.budget) lineParts.push(`Budget: ${clean(d.budget)}`);
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(8.3)
      .text(lineParts.join('   |   '), left + 14, cardY + 50, {
        width: contentWidth - 150,
      });
  }

  if (allNormalizedTags.has('INR')) {
    doc
      .fillColor('#64748B')
      .font('Helvetica-Oblique')
      .fontSize(7.5)
      .text('Note: Rupee symbol rendered as "INR" in standard PDF. Use Print View for native glyph.', left + 14, cardY + (d.timeline || d.budget ? 66 : 52), {
        width: contentWidth - 150,
      });
  }

  // Readiness Score Badge (Right side)
  const badgeColor = zoneColor(d.readinessZone);
  doc
    .roundedRect(left + contentWidth - 122, cardY + 12, 108, 50, 6)
    .fillAndStroke('#FFFFFF', badgeColor);
  doc
    .fillColor(badgeColor)
    .font('Helvetica-Bold')
    .fontSize(18)
    .text(`${Math.round(d.readinessScore)}/100`, left + contentWidth - 122, cardY + 20, {
      width: 108,
      align: 'center',
    });
  doc
    .fillColor(badgeColor)
    .font('Helvetica-Bold')
    .fontSize(8)
    .text(d.readinessZone, left + contentWidth - 122, cardY + 43, {
      width: 108,
      align: 'center',
    });

  doc.y = cardY + metaHeight + 12;

  // --- Blocking Foundational Items ---
  if (d.blockingItems && d.blockingItems.length > 0) {
    ensureSpace(44);
    doc
      .fillColor('#BE123C')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text('Blocking Foundational Gaps (Must Resolve Before Build):', left, doc.y);
    doc.moveDown(0.25);
    for (const item of d.blockingItems.slice(0, 12)) {
      ensureSpace(16);
      doc
        .fillColor('#881337')
        .font('Helvetica')
        .fontSize(8.5)
        .text(`- ${clean(item)}`, left + 10, doc.y, { width: contentWidth - 10 });
    }
    doc.moveDown(0.3);
  }

  // --- PII-Redacted Evidence Lock Quote ---
  sectionHeading('1. PII-Redacted Source Quote & Evidence Lock Offsets');
  doc
    .fillColor('#334155')
    .font('Helvetica')
    .fontSize(8.5)
    .text(clean(d.redactedQuote || '(No quote provided)'), left + 6, doc.y, {
      width: contentWidth - 12,
      lineGap: 2,
    });
  doc.moveDown(0.4);

  if (d.evidenceSpans && d.evidenceSpans.length > 0) {
    for (const sp of d.evidenceSpans.slice(0, 12)) {
      ensureSpace(18);
      doc
        .fillColor('#2563EB')
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(`[${sp.char_start}:${sp.char_end}] ${clean(sp.label)}: `, left + 8, doc.y, {
          continued: true,
        })
        .fillColor('#475569')
        .font('Helvetica')
        .text(`"${clean(sp.quote)}"`, { width: contentWidth - 16 });
    }
  }

  // --- Confirmed / Unclear / Missing Summary ---
  sectionHeading('2. Confirmed / Unclear / Missing Summary');
  const writeBucket = (label: string, color: string, items: string[]) => {
    ensureSpace(24);
    doc
      .fillColor(color)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(`${label} (${items.length})`, left + 4, doc.y);
    doc.moveDown(0.15);
    if (items.length === 0) {
      doc
        .fillColor('#64748B')
        .font('Helvetica-Oblique')
        .fontSize(8)
        .text('None recorded.', left + 12, doc.y);
    } else {
      for (const item of items.slice(0, 15)) {
        ensureSpace(14);
        doc
          .fillColor('#1E293B')
          .font('Helvetica')
          .fontSize(8.2)
          .text(`- ${clean(item)}`, left + 12, doc.y, { width: contentWidth - 16 });
      }
    }
    doc.moveDown(0.35);
  };

  writeBucket('Confirmed Requirements', '#059669', d.confirmedItems || []);
  writeBucket('Unclear / Needs Clarification', '#D97706', d.unclearItems || []);
  writeBucket('Missing Decisions (To be confirmed)', '#E11D48', d.missingItems || []);

  // --- EARS Deliverables Table (Original Brief = Core) ---
  sectionHeading('3. Deliverables Checklist (Core Scope)');
  const allDelivs = d.deliverables || [];
  const coreDelivs = allDelivs.filter((item) => item.scopeTag !== 'Later');
  const implicitLater = allDelivs
    .filter((item) => item.scopeTag === 'Later')
    .map((item) => ({
      statement: item.statement,
      priority: item.priority,
      status: 'Not yet approved',
    }));
  const laterReqs = [...(d.laterRequests || []), ...implicitLater];

  if (coreDelivs.length === 0) {
    doc
      .fillColor('#64748B')
      .font('Helvetica-Oblique')
      .fontSize(8.5)
      .text('No core deliverable statements added yet.', left + 4, doc.y);
  } else {
    const colPatternW = 60;
    const colPriorityW = 66;
    const colTagW = 42;
    const colStatusW = 58;
    const colStmtW = contentWidth - colPatternW - colPriorityW - colTagW - colStatusW;

    ensureSpace(24);
    const thY = doc.y;
    doc.rect(left, thY, contentWidth, 18).fill('#0F1D3D');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.5);
    doc.text('PATTERN', left + 6, thY + 5, { width: colPatternW - 8 });
    doc.text('PRIORITY', left + colPatternW + 4, thY + 5, { width: colPriorityW - 6 });
    doc.text('SCOPE', left + colPatternW + colPriorityW + 4, thY + 5, { width: colTagW - 6 });
    doc.text('DELIVERABLE STATEMENT', left + colPatternW + colPriorityW + colTagW + 4, thY + 5, {
      width: colStmtW - 8,
    });
    doc.text('STATUS', left + colPatternW + colPriorityW + colTagW + colStmtW + 4, thY + 5, {
      width: colStatusW - 8,
    });
    doc.y = thY + 20;

    coreDelivs.slice(0, 35).forEach((item, idx) => {
      const stmtText = clean(item.statement);
      const rowH = Math.max(20, doc.heightOfString(stmtText, { width: colStmtW - 10 }) + 10);
      ensureSpace(rowH + 4);
      const ry = doc.y;
      if (idx % 2 === 1) {
        doc.rect(left, ry, contentWidth, rowH).fill('#F8FAFC');
      }
      doc.strokeColor('#E2E8F0').lineWidth(0.5).moveTo(left, ry + rowH).lineTo(left + contentWidth, ry + rowH).stroke();

      doc.fillColor('#2563EB').font('Helvetica-Bold').fontSize(7.5).text(clean(item.ears_type), left + 6, ry + 5, { width: colPatternW - 8 });
      doc.fillColor('#334155').font('Helvetica').fontSize(7.5).text(clean(item.priority), left + colPatternW + 4, ry + 5, { width: colPriorityW - 6 });
      doc.fillColor('#047857').font('Helvetica-Bold').fontSize(7.2).text('Core', left + colPatternW + colPriorityW + 4, ry + 5, { width: colTagW - 6 });
      doc.fillColor('#0F172A').font('Helvetica').fontSize(8).text(stmtText, left + colPatternW + colPriorityW + colTagW + 4, ry + 5, { width: colStmtW - 10 });
      doc.fillColor('#475569').font('Helvetica').fontSize(7.5).text(clean(item.status || 'pending'), left + colPatternW + colPriorityW + colTagW + colStmtW + 4, ry + 5, { width: colStatusW - 8 });
      doc.y = ry + rowH;
    });
  }

  // --- Requested Later - Not Yet Approved ---
  if (laterReqs.length > 0) {
    sectionHeading('Requested later - not yet approved');
    const seenLater = new Set<string>();
    for (const reqItem of laterReqs) {
      const key = reqItem.statement.trim().toLowerCase();
      if (seenLater.has(key)) continue;
      seenLater.add(key);
      ensureSpace(18);
      doc
        .fillColor('#B45309')
        .font('Helvetica-Bold')
        .fontSize(8)
        .text(`[${clean(reqItem.priority)}] `, left + 6, doc.y, { continued: true })
        .fillColor('#1E293B')
        .font('Helvetica')
        .text(`${clean(reqItem.statement)} — `, { continued: true })
        .fillColor('#B45309')
        .font('Helvetica-Oblique')
        .text(clean(reqItem.status || 'Not yet approved'), { width: contentWidth - 12 });
      doc.moveDown(0.2);
    }
  }

  // --- Pending Clarification Questions (Deduplicated) ---
  const dedupedQuestions: Array<{ question: string; priority: string }> = [];
  const seenQ = new Set<string>();
  for (const q of d.pendingQuestions || []) {
    const norm = q.question
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
    if (!norm || seenQ.has(norm)) continue;
    seenQ.add(norm);
    dedupedQuestions.push(q);
  }

  if (dedupedQuestions.length > 0) {
    sectionHeading('4. Open Clarification Questions');
    dedupedQuestions.slice(0, 20).forEach((q, idx) => {
      ensureSpace(20);
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .fontSize(8.2)
        .text(`${idx + 1}. [${clean(q.priority)}] `, left + 4, doc.y, { continued: true })
        .font('Helvetica')
        .fillColor('#334155')
        .text(clean(q.question), { width: contentWidth - 12 });
      doc.moveDown(0.22);
    });
  }

  // --- SHA-256 Sign-Off Seal (if locked) ---
  if (d.sha256Seal) {
    ensureSpace(58);
    doc.moveDown(0.5);
    const sy = doc.y;
    doc.roundedRect(left, sy, contentWidth, 48, 5).fillAndStroke('#ECFDF5', '#10B981');
    doc
      .fillColor('#065F46')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(
        `SHA-256 Immutable Sign-Off Seal${d.clientSignoffName ? ` - Approved by ${clean(d.clientSignoffName)}` : ''}`,
        left + 12,
        sy + 9,
        { width: contentWidth - 24 }
      );
    doc
      .fillColor('#047857')
      .font('Courier')
      .fontSize(7.5)
      .text(clean(d.sha256Seal), left + 12, sy + 24, { width: contentWidth - 24 });
    if (d.clientSignoffTimestamp) {
      doc
        .fillColor('#065F46')
        .font('Helvetica')
        .fontSize(7)
        .text(`Locked At: ${clean(d.clientSignoffTimestamp)}`, left + 12, sy + 35, {
          width: contentWidth - 24,
        });
    }
    doc.y = sy + 56;
  }

  // Stamp footer cleanly on every rendered page WITHOUT triggering an extra footer-only page
  const pageRange = doc.bufferedPageRange();
  for (let i = pageRange.start; i < pageRange.start + pageRange.count; i++) {
    doc.switchToPage(i);
    const oldBottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .fillColor('#64748B')
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        `Veronica - Evidence-Locked Requirements Verifier  |  Team Six Spartans  |  Page ${i + 1} of ${pageRange.count}`,
        left,
        doc.page.height - 28,
        { width: contentWidth, align: 'center', lineBreak: false }
      );
    doc.page.margins.bottom = oldBottomMargin;
  }

  doc.end();
}
