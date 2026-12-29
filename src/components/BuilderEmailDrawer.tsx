import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Link2,
  Mail,
  Send,
  Shield,
  X,
} from 'lucide-react';
import { copyToClipboard } from '../clipboard';
import {
  isLanguageNonEnglish,
  sendBriefToBuilder,
  type DeliveryReceiptEntry,
  type HealthStatus,
  type ProjectIntelligenceResult,
  type SendBuilderEmailPayload,
  type SendBuilderEmailResponse,
} from '../projectIntelligence';
import { buildUnifiedOpenQuestions } from '../openQuestions';
import type { EditableBriefFields, EditableDeliverable } from '../step3';
import type { TriageSnapshot } from '../triage';
import type { AnalysisResult } from '../types';
import {
  rehydrateFromPiiVault,
  type PiiVaultMetadata,
} from '../workspaceStore';

interface BuilderEmailDrawerProps {
  open: boolean;
  onClose: () => void;
  health: HealthStatus;
  analysis: AnalysisResult;
  intelligence: ProjectIntelligenceResult | null;
  triage: TriageSnapshot | null;
  briefFields: EditableBriefFields | null;
  deliverables: EditableDeliverable[];
  blockingFoundationalNames: string[];
  rawBrief: string;
  receipts: DeliveryReceiptEntry[];
  onReceiptAdded: (entry: DeliveryReceiptEntry) => void;
  onToast: (message: string) => void;
  workspaceId?: string;
  activeVault?: PiiVaultMetadata | null;
  onEscalated?: (note: string) => void;
  onOpenSignoffModal?: () => void;
  answers?: Record<string, string>;
}

export function BuilderEmailDrawer({
  open,
  onClose,
  health,
  analysis,
  intelligence,
  triage,
  briefFields,
  deliverables,
  blockingFoundationalNames,
  rawBrief,
  receipts,
  onReceiptAdded,
  onToast,
  workspaceId,
  activeVault = null,
  onEscalated,
  onOpenSignoffModal,
  answers = {},
}: BuilderEmailDrawerProps) {
  const [recipientEmail, setRecipientEmail] = useState('');
  const [useDefaultRecipient, setUseDefaultRecipient] = useState(
    Boolean(health.defaultBuilderEmailMasked)
  );
  const [clientName, setClientName] = useState('');
  const [replyToEmail, setReplyToEmail] = useState('');
  const [includeRedactedOnly, setIncludeRedactedOnly] = useState(true);
  const [includeTranslation, setIncludeTranslation] = useState(true);
  const [autoSendWhenApproved, setAutoSendWhenApproved] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<SendBuilderEmailResponse | null>(null);
  const [previewTab, setPreviewTab] = useState<'html' | 'text'>('html');
  const [rehydrateConfirmChecked, setRehydrateConfirmChecked] = useState(false);
  const [isRehydrating, setIsRehydrating] = useState(false);
  const [rehydratedText, setRehydratedText] = useState<string | null>(null);
  const [rehydrateError, setRehydrateError] = useState<string | null>(null);
  const initializedDefaultRef = useRef(Boolean(health.defaultBuilderEmailMasked));

  useEffect(() => {
    if (!initializedDefaultRef.current && health.defaultBuilderEmailMasked) {
      initializedDefaultRef.current = true;
      setUseDefaultRecipient(true);
    }
  }, [health.defaultBuilderEmailMasked]);

  const detectedLanguage =
    intelligence?.detectedLanguage ?? analysis.stage1Language.language;
  const nonEnglish = isLanguageNonEnglish(detectedLanguage);
  const allFoundationalConfirmed = blockingFoundationalNames.length === 0;

  const basePayload = useMemo((): Omit<SendBuilderEmailPayload, 'previewOnly' | 'approveAndSendConfirmed'> => {
    const projectTitle =
      briefFields?.projectTitle && briefFields.projectTitle !== 'To be confirmed'
        ? briefFields.projectTitle
        : intelligence?.projectType || `${analysis.stage2Intent.domain} Project`;

    const confirmedItems = intelligence
      ? intelligence.requirements
          .filter((r) => r.approval_status !== 'rejected' && r.status === 'confirmed')
          .map((r) => ({
            name: r.name,
            description: r.description,
            evidence: r.evidence_quote,
          }))
      : (triage?.confirmedItems ?? []).map((i) => ({
          name: i.title,
          description: i.detail,
        }));

    const unclearItems = intelligence
      ? intelligence.requirements
          .filter((r) => r.approval_status !== 'rejected' && r.status === 'unclear')
          .map((r) => ({ name: r.name, description: r.description }))
      : (triage?.unclearItems ?? []).map((i) => ({
          name: i.title,
          description: i.detail,
        }));

    const missingItems = intelligence
      ? intelligence.requirements
          .filter((r) => r.approval_status !== 'rejected' && r.status === 'missing')
          .map((r) => ({ name: r.name, description: r.description }))
      : (triage?.missingItems ?? []).map((i) => ({
          name: i.title,
          description: i.detail,
        }));

    const answeredClarifications = intelligence
      ? intelligence.questions
          .filter((q) => q.answer_status === 'answered' && q.user_answer)
          .map((q) => ({ question: q.question_text, answer: q.user_answer! }))
      : (triage?.questions ?? [])
          .filter((q) => Boolean(q.resolvedAnswer))
          .map((q) => ({ question: q.question, answer: q.resolvedAnswer! }));

    const openQuestions = buildUnifiedOpenQuestions({
      intelligence,
      triage,
      answers,
    }).map((q) => ({ question: q.question, priority: q.priority }));

    return {
      recipientEmail: useDefaultRecipient && health.defaultBuilderEmailMasked ? undefined : recipientEmail.trim(),
      useServerDefaultRecipient: useDefaultRecipient && Boolean(health.defaultBuilderEmailMasked),
      clientName: clientName.trim() || undefined,
      replyToEmail: replyToEmail.trim() || undefined,
      subject: `[Veronica Brief] ${projectTitle} — Readiness ${analysis.readiness.total}/100`,
      projectTitle,
      projectType: intelligence?.projectType ?? analysis.stage2Intent.domain,
      projectDomain: intelligence?.projectDomain ?? analysis.stage2Intent.domain,
      detectedLanguage,
      readinessScore: analysis.readiness.total,
      aiRecommendedStatus: analysis.readiness.zone,
      includePiiRedactedOnly: includeRedactedOnly,
      includeEnglishTranslation: includeTranslation && nonEnglish,
      englishTranslationSummary: intelligence?.englishTranslationSummary ?? null,
      briefText: includeRedactedOnly ? analysis.analyzedText : rawBrief || analysis.analyzedText,
      confirmedItems,
      unclearItems,
      missingItems,
      blockingItems: blockingFoundationalNames,
      openQuestions,
      answeredClarifications,
      deliverables: deliverables.map((d) => ({
        earsType: d.ears_type,
        statement: d.statement,
        priority: d.priority,
        status: d.status,
      })),
    };
  }, [
    analysis,
    answers,
    blockingFoundationalNames,
    briefFields,
    clientName,
    deliverables,
    detectedLanguage,
    health.defaultBuilderEmailMasked,
    includeRedactedOnly,
    includeTranslation,
    intelligence,
    nonEnglish,
    rawBrief,
    recipientEmail,
    replyToEmail,
    triage,
    useDefaultRecipient,
  ]);

  if (!open) return null;

  const handlePreview = async () => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const resp = await sendBriefToBuilder({
        ...basePayload,
        previewOnly: true,
        approveAndSendConfirmed: false,
      });
      setPreviewData(resp);
      setPreviewTab('html');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate preview.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = async () => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const resp = await sendBriefToBuilder({
        ...basePayload,
        previewOnly: false,
        approveAndSendConfirmed: true,
      });
      setPreviewData(resp);

      const receiptStatus: DeliveryReceiptEntry['status'] =
        resp.status === 'sent'
          ? 'Sent'
          : resp.status === 'preview_only'
          ? 'Preview Only'
          : 'Failed';

      onReceiptAdded({
        id: `rcpt-${Date.now()}`,
        timestampIso: resp.timestampIso,
        maskedRecipient: resp.maskedRecipient,
        channel: resp.provider === 'none' ? 'Preview / mailto' : resp.provider.toUpperCase(),
        status: receiptStatus,
        note: resp.message,
      });

      if (resp.status === 'sent') {
        onToast(`Brief sent to builder (${resp.maskedRecipient}).`);
        onEscalated?.(`Escalated via ${resp.provider.toUpperCase()} to ${resp.maskedRecipient}`);
      } else if (resp.status === 'preview_only') {
        onToast('No email provider configured — opened honest Preview Only mode.');
      } else {
        onToast('Email dispatch failed — use mailto or Copy Email Body.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send brief.';
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyBody = async () => {
    let textToCopy = previewData?.text ?? '';
    if (!textToCopy) {
      try {
        const resp = await sendBriefToBuilder({
          ...basePayload,
          previewOnly: true,
          approveAndSendConfirmed: false,
        });
        setPreviewData(resp);
        textToCopy = resp.text;
      } catch {
        setErrorMsg('Could not build email text to copy.');
        return;
      }
    }
    const ok = await copyToClipboard(textToCopy);
    onToast(ok ? 'Copied! (Builder Email Body)' : 'Copy failed — retry from Preview.');
  };

  const safeMailtoHref =
    previewData?.mailtoUrl && previewData.mailtoUrl.startsWith('mailto:')
      ? previewData.mailtoUrl
      : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Deliver Brief to Builder"
      className="fixed inset-0 z-50 flex items-center justify-end bg-[#0F172A]/45 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-[#1E3A5F] bg-[#0F1D3D] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#1E3A5F] bg-[#09142B] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Mail className="h-5 w-5 text-[#38BDF8]" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-[#F1F5F9]">
                Deliver to Builder
              </h2>
              <p className="text-[11px] text-[#94A3B8]">
                {health.emailProviderConfigured
                  ? `Server email active (${health.emailProviderName.toUpperCase()})`
                  : 'Preview-only mode (no email provider configured on server)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close builder email drawer"
            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#09142B] hover:text-[#F1F5F9] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Recipient */}
          <div className="space-y-2.5 rounded-lg bg-[#09142B] p-4 border border-[#1E3A5F]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="builder-email-input"
                className="text-xs font-semibold text-[#E2E8F0]"
              >
                Builder Email Address
              </label>
              {health.defaultBuilderEmailMasked && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#38BDF8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useDefaultRecipient}
                    onChange={(e) => setUseDefaultRecipient(e.target.checked)}
                    className="rounded border-[#1E3A5F]"
                  />
                  Use server default ({health.defaultBuilderEmailMasked})
                </label>
              )}
            </div>
            <input
              id="builder-email-input"
              type="email"
              disabled={useDefaultRecipient && Boolean(health.defaultBuilderEmailMasked)}
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              placeholder="builder@studio.com"
              className="w-full rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-2 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none disabled:opacity-50"
            />

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="builder-client-name"
                  className="text-[11px] text-[#94A3B8]"
                >
                  Client Name (optional)
                </label>
                <input
                  id="builder-client-name"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Client / organization"
                  className="mt-1 w-full rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="builder-reply-to"
                  className="text-[11px] text-[#94A3B8]"
                >
                  Reply-To Email (optional)
                </label>
                <input
                  id="builder-reply-to"
                  type="email"
                  value={replyToEmail}
                  onChange={(e) => setReplyToEmail(e.target.value)}
                  placeholder="client@example.com"
                  className="mt-1 w-full rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Safety & Approval Toggles */}
          <div className="space-y-2.5 rounded-lg bg-[#09142B] p-4 border border-[#1E3A5F] text-xs">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="inline-flex items-center gap-2 text-[#E2E8F0]">
                <Shield className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                Include PII-Redacted Copy Only
              </span>
              <input
                type="checkbox"
                checked={includeRedactedOnly}
                onChange={(e) => setIncludeRedactedOnly(e.target.checked)}
                className="h-4 w-4 accent-[#10B981]"
              />
            </label>

            {nonEnglish && (
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[#E2E8F0]">
                  Include English Translation Summary
                </span>
                <input
                  type="checkbox"
                  checked={includeTranslation}
                  onChange={(e) => setIncludeTranslation(e.target.checked)}
                  className="h-4 w-4 accent-[#38BDF8]"
                />
              </label>
            )}

            <label className="flex items-start justify-between gap-3 cursor-pointer border-t border-[#1E3A5F] pt-2.5">
              <span className="text-[#CBD5E1] leading-snug">
                Auto-send to builder when all Foundational requirements are confirmed &amp; I click Approve &amp; Send
                <span className="mt-0.5 block text-[11px] text-[#94A3B8]">
                  Unapproved drafts never send automatically.
                </span>
              </span>
              <input
                type="checkbox"
                checked={autoSendWhenApproved}
                onChange={(e) => setAutoSendWhenApproved(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#2563EB]"
              />
            </label>
          </div>

          {blockingFoundationalNames.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#78350F]/35 px-3.5 py-2.5 text-xs text-[#FCD34D]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {blockingFoundationalNames.length} Foundational item(s) still open:{' '}
                <strong>{blockingFoundationalNames.slice(0, 3).join(', ')}</strong>. They will be listed clearly in the email handoff.
              </span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-[#F43F5E]/40 bg-[#881337]/35 px-3.5 py-2 text-xs text-[#FDA4AF]"
            >
              {errorMsg}
            </div>
          )}

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePreview}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3.5 py-2 text-xs font-semibold text-[#E2E8F0] hover:border-[#38BDF8] hover:text-[#F1F5F9] disabled:opacity-50 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
              Preview Email
            </button>

            <button
              type="button"
              onClick={handleSend}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {isLoading
                ? 'Working...'
                : autoSendWhenApproved && allFoundationalConfirmed
                ? 'Approve & Send to Builder'
                : 'Send Brief to Builder'}
            </button>

            <button
              type="button"
              onClick={handleCopyBody}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9] cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy Email Body
            </button>

            {onOpenSignoffModal && (
              <button
                type="button"
                onClick={onOpenSignoffModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#10B981]/35 bg-[#064E3B]/40 px-3 py-2 text-xs font-semibold text-[#34D399] hover:bg-[#064E3B]/60 cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                Create Client Sign-Off Link
              </button>
            )}

            {safeMailtoHref && (
              <a
                href={safeMailtoHref}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#10B981]/35 bg-[#064E3B]/40 px-3 py-2 text-xs font-semibold text-[#34D399] hover:bg-[#064E3B]/60"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Open in Email App
              </a>
            )}
          </div>

          {/* Safe Sandboxed Preview Output */}
          {previewData && (
            <div className="rounded-lg border border-[#1E3A5F] bg-[#09142B] overflow-hidden">
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A5F] px-3.5 py-2 text-xs ${
                  previewData.status === 'sent'
                    ? 'bg-[#064E3B]/40 text-[#34D399]'
                    : previewData.status === 'failed'
                    ? 'bg-[#881337]/35 text-[#FDA4AF]'
                    : 'bg-[#78350F]/35 text-[#FCD34D]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 font-medium">
                  {previewData.status === 'sent' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {previewData.message}
                </span>

                <div className="inline-flex rounded border border-[#1E3A5F] bg-[#0F1D3D] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('html')}
                    className={`rounded px-2 py-0.5 text-[11px] cursor-pointer ${
                      previewTab === 'html'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-[#94A3B8]'
                    }`}
                  >
                    HTML
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('text')}
                    className={`rounded px-2 py-0.5 text-[11px] cursor-pointer ${
                      previewTab === 'text'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-[#94A3B8]'
                    }`}
                  >
                    Plain Text
                  </button>
                </div>
              </div>

              {previewTab === 'html' ? (
                <iframe
                  title="Builder email HTML preview"
                  sandbox=""
                  srcDoc={previewData.html}
                  className="h-[340px] w-full bg-[#060D1F]"
                />
              ) : (
                <pre className="max-h-[340px] overflow-auto whitespace-pre-wrap p-4 font-mono text-[11px] leading-relaxed text-[#CBD5E1]">
                  {previewData.text}
                </pre>
              )}
            </div>
          )}

          {/* Explicit Authorized Local Rehydration (never auto-called, never saved to AI/Firestore) */}
          {activeVault && workspaceId && (
            <div className="rounded-lg border border-[#818CF8]/40 bg-[#09142B] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C4B5FD]">
                  <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  Authorized Local Re-Export (24h Encrypted Vault)
                </p>
                <span className="font-mono text-[10px] text-[#94A3B8]">
                  {activeVault.tokenCount} token{activeVault.tokenCount === 1 ? '' : 's'} · {activeVault.vaultMode}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                Rehydrated values stay strictly in this local view for download/copy — never sent to Gemini, Firestore, or public sign-off links.
              </p>
              <label className="flex items-start gap-2 text-[11px] text-[#CBD5E1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rehydrateConfirmChecked}
                  onChange={(e) => setRehydrateConfirmChecked(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-[#1E3A5F] bg-[#0F1D3D] text-[#6366F1]"
                />
                <span>I confirm I am authorized to restore masked PII tokens locally for export.</span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!rehydrateConfirmChecked || isRehydrating}
                  onClick={async () => {
                    setRehydrateError(null);
                    setIsRehydrating(true);
                    try {
                      const sourceText = previewData?.text || analysis.analyzedText;
                      const res = await rehydrateFromPiiVault({
                        vaultId: activeVault.vaultId,
                        workspaceId,
                        text: sourceText,
                      });
                      setRehydratedText(res.text);
                      onToast(`Restored ${res.replacedCount} token${res.replacedCount === 1 ? '' : 's'} locally.`);
                    } catch (err) {
                      setRehydrateError(err instanceof Error ? err.message : 'Unable to rehydrate tokens.');
                    } finally {
                      setIsRehydrating(false);
                    }
                  }}
                  className="rounded-lg border border-[#818CF8]/40 bg-[#312E81]/40 px-3 py-1.5 text-xs font-semibold text-[#C4B5FD] hover:bg-[#6366F1]/30 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  {isRehydrating ? 'Rehydrating...' : 'Rehydrate Locally'}
                </button>
                {rehydratedText && (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyToClipboard(rehydratedText);
                        onToast(ok ? 'Copied! (Local rehydrated export)' : 'Copy failed.');
                      }}
                      className="rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs text-[#E2E8F0] hover:border-[#38BDF8] cursor-pointer"
                    >
                      Copy Rehydrated
                    </button>
                    <button
                      type="button"
                      onClick={() => setRehydratedText(null)}
                      className="rounded-lg px-2 py-1.5 text-xs text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                    >
                      Hide
                    </button>
                  </>
                )}
              </div>
              {rehydrateError && (
                <p className="text-[11px] text-[#FDA4AF]">{rehydrateError}</p>
              )}
              {rehydratedText && (
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded border border-[#1E3A5F] bg-[#060D1F] p-3 font-mono text-[11px] text-[#E2E8F0]">
                  {rehydratedText}
                </pre>
              )}
            </div>
          )}

          {/* Session Delivery Receipt Log */}
          {receipts.length > 0 && (
            <div className="border-t border-[#1E3A5F] pt-4">
              <h3 className="text-xs font-semibold text-[#CBD5E1]">
                Session Delivery Receipt Log
              </h3>
              <ul className="mt-2 space-y-1.5">
                {receipts.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#1E3A5F] bg-[#09142B] px-3 py-2 text-[11px]"
                  >
                    <div className="font-mono text-[#E2E8F0]">
                      {r.maskedRecipient} · {r.channel}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono font-semibold ${
                          r.status === 'Sent'
                            ? 'text-[#34D399]'
                            : r.status === 'Preview Only'
                            ? 'text-[#FCD34D]'
                            : 'text-[#FDA4AF]'
                        }`}
                      >
                        {r.status}
                      </span>
                      <span className="font-mono text-[#94A3B8]">
                        {new Date(r.timestampIso).toLocaleTimeString()}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
