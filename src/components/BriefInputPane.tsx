import { useEffect, useMemo, useRef } from 'react';
import {
  ArrowRight,
  Cpu,
  Edit3,
  Eye,
  Globe,
  Shield,
  Sparkles,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import {
  QUESTION_LANGUAGE_PRESETS,
  type HealthStatus,
} from '../projectIntelligence';
import { SAMPLE_BRIEFS } from '../samples';
import type { AnalysisResult, PiiRedactionResult, SampleBrief } from '../types';
import type { PiiVaultMetadata } from '../workspaceStore';

interface BriefInputPaneProps {
  rawBrief: string;
  onRawBriefChange: (value: string) => void;
  onSelectSample: (sample: SampleBrief) => void;
  piiRedactionEnabled: boolean;
  onTogglePiiRedaction: () => void;
  piiVaultEnabled?: boolean;
  onTogglePiiVault?: () => void;
  activeVault?: PiiVaultMetadata | null;
  piiPreview: PiiRedactionResult;
  analysis: AnalysisResult | null;
  viewMode: 'edit' | 'evidence';
  onViewModeChange: (mode: 'edit' | 'evidence') => void;
  activeHighlightId: string | null;
  onSelectHighlight: (id: string) => void;
  isAnalyzing: boolean;
  validationError: string | null;
  engineMode: 'ai' | 'fallback' | null;
  aiConfigured: boolean;
  health: HealthStatus;
  questionLanguage: string;
  onQuestionLanguageChange: (lang: string) => void;
  onAnalyze: () => void;
  onClearAll: () => void;
}

interface TextSegment {
  text: string;
  start: number;
  end: number;
  highlight?: {
    id: string;
    kind: 'requirement' | 'vague' | 'deferred';
    label: string;
  };
}

function buildEvidenceSegments(analysis: AnalysisResult): TextSegment[] {
  const text = analysis.analyzedText;
  const spans: Array<{
    start: number;
    end: number;
    id: string;
    kind: 'requirement' | 'vague' | 'deferred';
    label: string;
    priority: number;
  }> = [];

  for (const vt of analysis.stage4Clarification.vagueTerms) {
    spans.push({
      start: vt.char_start,
      end: vt.char_end,
      id: vt.id,
      kind: 'vague',
      label: `Vague term "${vt.term}" [${vt.char_start}:${vt.char_end}]`,
      priority: 3,
    });
  }

  for (const df of analysis.stage4Clarification.deferredDecisions) {
    spans.push({
      start: df.char_start,
      end: df.char_end,
      id: df.id,
      kind: 'deferred',
      label: `Deferred ${df.category} [${df.char_start}:${df.char_end}]`,
      priority: 2,
    });
  }

  for (const req of analysis.stage3Requirements.explicit) {
    spans.push({
      start: req.char_start,
      end: req.char_end,
      id: req.id,
      kind: 'requirement',
      label: `${req.pattern} requirement [${req.char_start}:${req.char_end}]`,
      priority: 1,
    });
  }

  spans.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return b.priority - a.priority;
  });

  // Resolve any overlapping intervals cleanly, preferring higher-priority span
  const nonOverlapping: typeof spans = [];
  for (const span of spans) {
    const overlaps = nonOverlapping.some(
      (kept) => span.start < kept.end && span.end > kept.start
    );
    if (!overlaps) nonOverlapping.push(span);
  }

  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const span of nonOverlapping) {
    if (span.start > cursor) {
      segments.push({
        text: text.slice(cursor, span.start),
        start: cursor,
        end: span.start,
      });
    }
    segments.push({
      text: text.slice(span.start, span.end),
      start: span.start,
      end: span.end,
      highlight: {
        id: span.id,
        kind: span.kind,
        label: span.label,
      },
    });
    cursor = span.end;
  }

  if (cursor < text.length) {
    segments.push({
      text: text.slice(cursor),
      start: cursor,
      end: text.length,
    });
  }

  return segments;
}

export function BriefInputPane({
  rawBrief,
  onRawBriefChange,
  onSelectSample,
  piiRedactionEnabled,
  onTogglePiiRedaction,
  piiVaultEnabled = false,
  onTogglePiiVault,
  activeVault = null,
  piiPreview,
  analysis,
  viewMode,
  onViewModeChange,
  activeHighlightId,
  onSelectHighlight,
  isAnalyzing,
  validationError,
  engineMode,
  aiConfigured,
  health,
  questionLanguage,
  onQuestionLanguageChange,
  onAnalyze,
  onClearAll,
}: BriefInputPaneProps) {
  const spanRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const segments = useMemo(() => {
    if (!analysis) return [];
    return buildEvidenceSegments(analysis);
  }, [analysis]);

  useEffect(() => {
    if (!activeHighlightId || viewMode !== 'evidence') return;
    const node = spanRefs.current[activeHighlightId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeHighlightId, viewMode]);

  const maskedBreakdownParts: string[] = [];
  if (piiPreview.counts.phones > 0) {
    maskedBreakdownParts.push(
      `${piiPreview.counts.phones} phone${piiPreview.counts.phones > 1 ? 's' : ''}`
    );
  }
  if (piiPreview.counts.emails > 0) {
    maskedBreakdownParts.push(
      `${piiPreview.counts.emails} email${piiPreview.counts.emails > 1 ? 's' : ''}`
    );
  }
  if (piiPreview.counts.accounts > 0) {
    maskedBreakdownParts.push(
      `${piiPreview.counts.accounts} card/acct${piiPreview.counts.accounts > 1 ? 's' : ''}`
    );
  }

  const showEvidenceMode = Boolean(analysis) && viewMode === 'evidence';

  return (
    <section
      aria-label="Client Brief Input and Evidence View"
      className="flex flex-col rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6 lg:sticky lg:top-6 lg:self-start"
    >
      {/* Top Row: Section Heading + Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#F1F5F9]">
            Client Brief Input
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-[#94A3B8] break-words">
            Any project, any language · PII masked before analysis; saved briefs &amp; sign-offs stored locally or in Cloud Firestore (optional 24h encrypted PII vault)
          </p>
        </div>

        {analysis && (
          <div className="inline-flex items-center rounded-lg border border-[#1E3A5F] bg-[#09142B] p-0.5">
            <button
              type="button"
              onClick={() => onViewModeChange('evidence')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'evidence'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Evidence
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('edit')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'edit'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit
            </button>
          </div>
        )}
      </div>

      {/* 4 One-Click Sample Buttons */}
      <div className="mt-4">
        <p className="mb-2 text-xs font-medium text-[#94A3B8]">Try Sample Brief</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {SAMPLE_BRIEFS.map((sample) => {
            const isSelected = rawBrief.trim() === sample.text.trim();
            return (
              <button
                key={sample.id}
                type="button"
                onClick={() => onSelectSample(sample)}
                className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                  isSelected
                    ? 'border-[#38BDF8]/40 bg-[#1E3A5F]/55 text-[#F1F5F9]'
                    : 'border-[#1E3A5F] bg-[#09142B] text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9]'
                }`}
              >
                <span className="text-xs font-semibold break-words">
                  {sample.label}
                </span>
                <span className="mt-0.5 text-[11px] text-[#94A3B8] break-words">
                  {sample.hint}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* PII Redaction, AI Engine Badge & Question Language Toolbar */}
      <div className="mt-4 space-y-2.5 rounded-lg bg-[#09142B] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <button
              type="button"
              role="switch"
              aria-checked={piiRedactionEnabled}
              aria-label="Toggle Pre-Analysis PII Redaction"
              onClick={onTogglePiiRedaction}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                piiRedactionEnabled ? 'bg-[#10B981]' : 'bg-[#334155]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[#0F1D3D] transition-transform ${
                  piiRedactionEnabled ? 'translate-x-[18px]' : 'translate-x-1'
                }`}
              />
            </button>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E2E8F0]">
              <Shield className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
              Pre-Analysis PII Redaction
            </span>
          </label>

          {piiRedactionEnabled && piiPreview.totalMasked > 0 ? (
            <span className="inline-flex items-center rounded-md border border-[#10B981]/35 bg-[#064E3B]/40 px-2 py-0.5 font-mono text-[11px] font-medium text-[#34D399] tabular-nums whitespace-nowrap">
              {piiPreview.totalMasked} masked ({maskedBreakdownParts.join(', ')})
            </span>
          ) : (
            <span className="font-mono text-[11px] text-[#94A3B8] whitespace-nowrap">
              {piiRedactionEnabled ? 'Active · 0 PII detected' : 'Disabled'}
            </span>
          )}
        </div>

        {/* Optional Server-Side Encrypted 24h PII Vault Toggle */}
        {piiRedactionEnabled && onTogglePiiVault && (
          <div className="space-y-1 border-t border-[#1E3A5F]/50 pt-2">
            <label className="flex items-start gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={piiVaultEnabled}
                onChange={onTogglePiiVault}
                className="mt-0.5 h-3.5 w-3.5 rounded border-[#1E3A5F] bg-[#0F1D3D] text-[#2563EB] focus:ring-[#38BDF8]"
              />
              <span className="text-[11px] leading-snug text-[#CBD5E1]">
                Encrypted 24h recovery map for authorized re-export{' '}
                <span className="font-mono text-[10px] text-[#38BDF8]">
                  ([PHONE_1], [EMAIL_1])
                </span>
              </span>
            </label>
            {piiVaultEnabled && (
              <p
                className={`pl-5 text-[10px] leading-snug ${
                  health.vaultMode === 'persistent' ? 'text-[#34D399]' : 'text-[#FCD34D]'
                }`}
              >
                {health.vaultMode === 'persistent'
                  ? 'Persistent AES-256-GCM Vault active (24h TTL; ciphertext only).'
                  : 'Ephemeral Vault Mode — set PII_VAULT_KEY for persistent recovery.'}
                {activeVault && (
                  <span className="ml-1.5 font-mono text-[#38BDF8]">
                    · Stored {activeVault.tokenCount} token{activeVault.tokenCount === 1 ? '' : 's'}
                  </span>
                )}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E3A5F]/70 pt-2">
          {/* AI Engine Status Badge with compact health-flag tooltip */}
          <span className="group relative inline-flex">
            <span
              tabIndex={0}
              title={`ok: ${Boolean(health.ok)} · model: ${health.model} · hasGeminiKey: ${Boolean(health.hasGeminiKey)} · hasResendKey: ${Boolean(health.hasResendKey)} · hasSmtp: ${Boolean(health.hasSmtp)} · hasFirebaseConfig: ${Boolean(health.hasFirebaseConfig)}`}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                engineMode === 'ai' || (engineMode === null && aiConfigured)
                  ? 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]'
                  : 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]'
              }`}
            >
              {engineMode === 'ai' || (engineMode === null && aiConfigured) ? (
                <Sparkles className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Cpu className="h-3 w-3" aria-hidden="true" />
              )}
              {engineMode === 'ai' || (engineMode === null && aiConfigured)
                ? 'AI Engine Active'
                : 'Rule-Based Fallback'}
            </span>
            <div
              role="tooltip"
              className="pointer-events-none absolute left-0 top-full z-30 mt-1.5 hidden w-56 rounded-lg border border-[#1E3A5F] bg-[#060D1F] p-2.5 font-mono text-[10px] leading-relaxed text-[#CBD5E1] shadow-xl group-hover:block group-focus-within:block"
            >
              <div className="mb-1 text-[#38BDF8] font-semibold">Health Flags</div>
              <div className="flex justify-between"><span>ok</span><span className={health.ok ? 'text-[#34D399]' : 'text-[#FDA4AF]'}>{String(Boolean(health.ok))}</span></div>
              <div className="flex justify-between gap-2"><span>model</span><span className="truncate text-[#E2E8F0]">{health.model}</span></div>
              <div className="flex justify-between"><span>hasGeminiKey</span><span className={health.hasGeminiKey ? 'text-[#34D399]' : 'text-[#FCD34D]'}>{String(Boolean(health.hasGeminiKey))}</span></div>
              <div className="flex justify-between"><span>hasResendKey</span><span className={health.hasResendKey ? 'text-[#34D399]' : 'text-[#94A3B8]'}>{String(Boolean(health.hasResendKey))}</span></div>
              <div className="flex justify-between"><span>hasSmtp</span><span className={health.hasSmtp ? 'text-[#34D399]' : 'text-[#94A3B8]'}>{String(Boolean(health.hasSmtp))}</span></div>
              <div className="flex justify-between"><span>hasFirebaseConfig</span><span className={health.hasFirebaseConfig ? 'text-[#34D399]' : 'text-[#94A3B8]'}>{String(Boolean(health.hasFirebaseConfig))}</span></div>
            </div>
          </span>

          {/* Question Language Selector */}
          <div className="flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <label htmlFor="question-language-select" className="text-[11px] text-[#94A3B8] whitespace-nowrap">
              Questions:
            </label>
            <select
              id="question-language-select"
              value={
                (QUESTION_LANGUAGE_PRESETS as readonly string[]).includes(questionLanguage)
                  ? questionLanguage
                  : '__custom__'
              }
              onChange={(e) => {
                if (e.target.value === '__custom__') {
                  onQuestionLanguageChange('Portuguese');
                } else {
                  onQuestionLanguageChange(e.target.value);
                }
              }}
              className="rounded border border-[#1E3A5F] bg-[#0F1D3D] px-2 py-0.5 text-[11px] text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none"
            >
              {QUESTION_LANGUAGE_PRESETS.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
              <option value="__custom__">Other language...</option>
            </select>
          </div>
        </div>

        {!(QUESTION_LANGUAGE_PRESETS as readonly string[]).includes(questionLanguage) && (
          <input
            type="text"
            value={questionLanguage}
            onChange={(e) => onQuestionLanguageChange(e.target.value)}
            placeholder="Type preferred language (e.g., Japanese, Tamil, Portuguese)..."
            aria-label="Custom question language"
            className="w-full rounded border border-[#1E3A5F] bg-[#0F1D3D] px-2.5 py-1 text-[11px] text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
          />
        )}
      </div>

      {/* Textarea or Offset-Locked Evidence View */}
      <div className="mt-4">
        {showEvidenceMode && analysis ? (
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
              <span>Click any highlighted span to focus its citation</span>
              <span className="font-mono text-[11px] tabular-nums">
                {analysis.analyzedText.length} chars
              </span>
            </div>
            <div className="min-h-[190px] max-h-[340px] overflow-y-auto rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4 font-sans text-[15px] leading-relaxed text-[#E2E8F0]">
              {segments.map((seg, idx) => {
                if (!seg.highlight) {
                  return <span key={`${seg.start}-${idx}`}>{seg.text}</span>;
                }
                const { id, kind, label } = seg.highlight;
                const isActive = activeHighlightId === id;

                const styleMap = {
                  requirement: isActive
                    ? 'bg-[#2563EB]/30 text-[#DBEAFE] border-[#38BDF8] ring-2 ring-[#38BDF8] evidence-flash'
                    : 'bg-[#1E3A5F]/55 text-[#38BDF8] border-[#38BDF8]/40 hover:bg-[#1E3A5F]/55',
                  vague: isActive
                    ? 'bg-[#78350F]/55 text-[#FDE68A] border-[#F59E0B] ring-2 ring-[#F59E0B]/60 evidence-flash'
                    : 'bg-[#78350F]/35 text-[#FCD34D] border-[#F59E0B]/40 hover:bg-[#78350F]/55',
                  deferred: isActive
                    ? 'bg-[#881337]/55 text-[#FECDD3] border-[#F43F5E] ring-2 ring-[#F43F5E]/60 evidence-flash'
                    : 'bg-[#881337]/35 text-[#FDA4AF] border-[#F43F5E]/40 hover:bg-[#881337]/55',
                };

                return (
                  <button
                    key={id}
                    ref={(el) => {
                      spanRefs.current[id] = el;
                    }}
                    type="button"
                    title={label}
                    onClick={() => onSelectHighlight(id)}
                    className={`mx-0.5 inline rounded border px-1 py-0.5 text-left transition-colors cursor-pointer ${styleMap[kind]}`}
                  >
                    {seg.text}
                    <sup className="ml-1 font-mono text-[10px] opacity-80 tabular-nums">
                      [{seg.start}:{seg.end}]
                    </sup>
                  </button>
                );
              })}
            </div>

            {/* Quiet Legend */}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#94A3B8]">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#38BDF8]/40 border border-[#38BDF8]" />
                Explicit EARS
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#F59E0B]/40 border border-[#F59E0B]" />
                Vague term
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#F43F5E]/40 border border-[#F43F5E]" />
                Deferred decision
              </span>
            </div>
          </div>
        ) : (
          <div>
            <textarea
              id="veronica-brief-input"
              value={rawBrief}
              onChange={(e) => onRawBriefChange(e.target.value)}
              maxLength={20000}
              rows={7}
              placeholder="Describe any project (software, renovation, booking, safety, bakery, portfolio) in any language..."
              className="w-full resize-y rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4 text-[15px] leading-relaxed text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
              <span>
                Tip: Add a phone, email, or 16-digit card number to preview live PII masking.
              </span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  rawBrief.length >= 19000 ? 'text-[#FCD34D]' : ''
                }`}
              >
                {rawBrief.length.toLocaleString()} / 20,000 chars
              </span>
            </div>
          </div>
        )}

        {/* Live sanitized preview when editing and PII was masked */}
        {!showEvidenceMode && piiRedactionEnabled && piiPreview.totalMasked > 0 && (
          <div className="mt-3 rounded-lg border border-[#10B981]/35 bg-[#09142B] p-3">
            <p className="text-[11px] font-medium text-[#34D399]">
              Redacted text that will be analyzed
            </p>
            <p className="mt-1 break-words font-mono text-xs leading-relaxed text-[#CBD5E1]">
              {piiPreview.redactedText}
            </p>
          </div>
        )}
      </div>

      {/* Validation Error */}
      {validationError && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-lg border border-[#F43F5E]/40 bg-[#881337]/35 px-3 py-2 text-xs text-[#FDA4AF]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onAnalyze}
          disabled={isAnalyzing}
          className="inline-flex min-h-[44px] flex-1 min-w-[170px] items-center justify-center gap-2 rounded-lg bg-[#FACC15] px-5 py-2.5 text-sm font-bold text-[#0F172A] shadow-sm transition-colors hover:bg-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-60 text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
        >
          <span>{isAnalyzing ? 'Analyzing Brief...' : 'Analyze Brief →'}</span>
          {!isAnalyzing && <ArrowRight className="h-4 w-4 sr-only" aria-hidden="true" />}
        </button>

        <button
          type="button"
          onClick={onClearAll}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-4 py-2.5 text-sm font-medium text-[#CBD5E1] transition-colors hover:border-[#F43F5E]/60 hover:text-[#FDA4AF] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E]"
        >
          <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Clear &amp; Delete Brief</span>
        </button>
      </div>
    </section>
  );
}
