import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Fingerprint,
  HelpCircle,
  Lock,
  Mail,
  MessageSquareWarning,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  computeCanonicalSha256,
  fetchClientSignoff,
  submitClientSignoffDecision,
  type ClientSignoffRecord,
} from '../signoffStore';
import { sendBriefToBuilder, type SendBuilderEmailPayload } from '../projectIntelligence';
import { recordTier2SignoffOutcomes } from '../tokenLedgerStore';
import type { StorageMode } from '../workspaceStore';

interface ClientSignoffViewProps {
  token: string;
}

type HashCheckState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'verified'; computedHash: string }
  | { status: 'mismatch'; computedHash: string };

type NotifyReceipt = {
  status: 'sent' | 'preview_only' | 'failed';
  message: string;
  maskedRecipient?: string;
};

function formatDisplayDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function ClientSignoffView({ token }: ClientSignoffViewProps) {
  const [record, setRecord] = useState<ClientSignoffRecord | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode>('firestore');
  const [isLoading, setIsLoading] = useState(true);
  const [isExpired, setIsExpired] = useState(false);

  const [clientName, setClientName] = useState('');
  const [clientComment, setClientComment] = useState('');
  const [clientAnswers, setClientAnswers] = useState<Record<string, string>>({});

  const [hashExpanded, setHashExpanded] = useState(false);
  const [hashCheck, setHashCheck] = useState<HashCheckState>({ status: 'idle' });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [notifyReceipt, setNotifyReceipt] = useState<NotifyReceipt | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    fetchClientSignoff(token)
      .then((res) => {
        if (!active) return;
        setRecord(res.record);
        setStorageMode(res.storageMode);
        setIsExpired(res.expired);
        if (res.record) {
          setClientName(res.record.clientName || '');
          setClientComment(res.record.clientComment || '');
          setClientAnswers(res.record.clientAnswers || {});
        }
      })
      .catch(() => {
        if (!active) return;
        setRecord(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const statusMeta = useMemo(() => {
    if (!record) return null;
    if (record.status === 'approved') {
      return {
        label: 'Approved & Locked',
        badge: 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]',
        icon: Lock,
      };
    }
    if (record.status === 'changes_requested') {
      return {
        label: 'Changes Requested',
        badge: 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]',
        icon: MessageSquareWarning,
      };
    }
    if (record.status === 'revoked') {
      return {
        label: 'Link Revoked',
        badge: 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]',
        icon: ShieldAlert,
      };
    }
    if (isExpired) {
      return {
        label: 'Link Expired',
        badge: 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]',
        icon: Clock,
      };
    }
    return {
      label: 'Awaiting Client Sign-Off',
      badge: 'border-[#38BDF8]/40 bg-[#1E3A5F]/55 text-[#38BDF8]',
      icon: Clock,
    };
  }, [record, isExpired]);

  const handleVerifyIntegrity = async () => {
    if (!record) return;
    setHashCheck({ status: 'checking' });
    try {
      const computed = await computeCanonicalSha256(record.canonicalPayload);
      if (computed.toLowerCase() === record.sha256Hash.toLowerCase()) {
        setHashCheck({ status: 'verified', computedHash: computed });
      } else {
        setHashCheck({ status: 'mismatch', computedHash: computed });
      }
    } catch {
      setHashCheck({ status: 'mismatch', computedHash: 'verification-error' });
    }
  };

  const triggerOptionalBuilderNotification = async (
    updated: ClientSignoffRecord,
    decision: 'approved' | 'changes_requested'
  ) => {
    if (!updated.notifyBuilderOnDecision) return;
    const p = updated.canonicalPayload;
    const statusLabel = decision === 'approved' ? 'APPROVED & LOCKED' : 'CHANGES REQUESTED';
    const payload: SendBuilderEmailPayload = {
      useServerDefaultRecipient: true,
      clientName: updated.clientName || undefined,
      subject: `[Veronica Sign-Off] ${p.project_title} — ${statusLabel}`,
      projectTitle: p.project_title,
      projectType: p.project_type,
      projectDomain: p.project_type,
      detectedLanguage: 'Client Sign-Off',
      readinessScore: decision === 'approved' ? 100 : 70,
      aiRecommendedStatus: decision === 'approved' ? 'READY' : 'CAUTION',
      includePiiRedactedOnly: true,
      includeEnglishTranslation: false,
      englishTranslationSummary: null,
      briefText: [
        `Client Sign-Off Decision: ${statusLabel}`,
        `Client Name: ${updated.clientName || 'Not provided'}`,
        `Comment: ${updated.clientComment || 'None'}`,
        `SHA-256 Seal: ${updated.sha256Hash}`,
        `Decided At: ${updated.decidedAtIso || new Date().toISOString()}`,
        '',
        'Original Redacted Quote:',
        p.redacted_original_quote,
      ].join('\n'),
      confirmedItems: p.confirmed_requirements.map((req) => ({
        name: req.slice(0, 80),
        description: req,
      })),
      unclearItems: [],
      missingItems: [],
      blockingItems: [],
      openQuestions: updated.criticalQuestions
        .filter((q) => !updated.clientAnswers[q.id])
        .map((q) => ({ question: q.question, priority: q.priority })),
      answeredClarifications: updated.criticalQuestions
        .filter((q) => Boolean(updated.clientAnswers[q.id]))
        .map((q) => ({
          question: q.question,
          answer: updated.clientAnswers[q.id],
        })),
      deliverables: p.deliverables.map((d) => ({
        earsType: d.ears_type,
        statement: d.statement,
        priority: d.priority,
        status: decision === 'approved' ? 'approved' : 'pending',
      })),
      previewOnly: false,
      approveAndSendConfirmed: true,
    };

    try {
      const resp = await sendBriefToBuilder(payload);
      setNotifyReceipt({
        status: resp.status,
        message: resp.message,
        maskedRecipient: resp.maskedRecipient,
      });
    } catch {
      setNotifyReceipt({
        status: 'failed',
        message: 'Sign-off saved safely, but builder email notification could not be dispatched.',
      });
    }
  };

  const handleDecision = async (decision: 'approved' | 'changes_requested') => {
    if (!record || record.isLocked || record.status === 'revoked' || isExpired || isSubmitting) {
      return;
    }
    setFormError(null);
    setStatusNotice(null);

    const trimmedName = clientName.trim();
    const trimmedComment = clientComment.trim();
    if (!trimmedName) {
      setFormError('Please enter your name before submitting your decision.');
      return;
    }
    if (decision === 'changes_requested' && !trimmedComment) {
      setFormError('Please add a brief note describing the changes you would like.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitClientSignoffDecision({
        record,
        decision,
        clientName: trimmedName,
        clientComment: trimmedComment,
        clientAnswers,
      });
      setRecord(res.record);
      setStorageMode(res.storageMode);
      if (res.notice) setStatusNotice(res.notice);
      if (decision === 'approved') {
        void recordTier2SignoffOutcomes({
          projectType: res.record.canonicalPayload.project_type,
          projectTitle: res.record.canonicalPayload.project_title,
          redactedQuote: res.record.canonicalPayload.redacted_original_quote,
          confirmedRequirements: res.record.canonicalPayload.confirmed_requirements,
          sha256Hash: res.record.sha256Hash,
        });
      }
      await triggerOptionalBuilderNotification(res.record, decision);
    } catch {
      setFormError('Unable to save your response right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isActionable = Boolean(
    record && !record.isLocked && record.status !== 'revoked' && !isExpired
  );

  return (
    <div className="min-h-screen bg-[#060D1F] text-[#F1F5F9]">
      {/* Clean Client Header */}
      <header className="bg-[#1D4ED8] text-white shadow-sm">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#0F1D3D] p-0.5 shadow-sm">
              <img
                src="/assets/aistudio/image_2d9117f6.png"
                alt="Veronica logo"
                className="h-full w-full rounded-md object-cover object-center scale-[1.18]"
              />
            </div>
            <div className="min-w-0">
              <p className="text-base font-bold tracking-tight text-white leading-tight">
                Veronica
              </p>
              <p className="text-[11px] font-medium text-[#DBEAFE]">
                Client Sign-Off &amp; Scope Verification
              </p>
            </div>
          </div>

          {statusMeta && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1D3D] px-3 py-1 font-mono text-[11px] font-semibold text-[#38BDF8] whitespace-nowrap"
            >
              <statusMeta.icon className="h-3.5 w-3.5" aria-hidden="true" />
              {statusMeta.label}
            </span>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8 space-y-5">
        {isLoading ? (
          <div className="space-y-4 rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-6">
            <div className="h-6 w-56 animate-pulse rounded bg-[#1E3A5F]" />
            <div className="h-24 animate-pulse rounded-lg bg-[#09142B]" />
            <div className="h-36 animate-pulse rounded-lg bg-[#09142B]" />
          </div>
        ) : !record ? (
          <section className="rounded-xl border border-[#F43F5E]/40 bg-[#0F1D3D] p-8 text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-[#FDA4AF]" aria-hidden="true" />
            <h1 className="mt-4 text-lg font-semibold text-[#F1F5F9]">
              Sign-Off Link Not Found
            </h1>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#94A3B8]">
              This client sign-off link is invalid, was removed, or belongs to a local browser preview on another device. Ask your builder to share a fresh link.
            </p>
            <a
              href="/"
              className="mt-6 inline-flex items-center justify-center rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              Open Veronica Workspace
            </a>
          </section>
        ) : (
          <>
            {storageMode === 'local' && (
              <div className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#78350F]/35 px-4 py-2.5 text-xs text-[#FCD34D]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Local preview mode: this snapshot is stored in this browser session only and is not synced to cloud storage yet.
                </span>
              </div>
            )}

            {/* Locked / Expired / Revoked Banners */}
            {record.status === 'approved' && (
              <section
                aria-label="Sign-off sealed confirmation"
                className="rounded-xl border border-[#10B981]/35 bg-[#064E3B]/40 p-5"
              >
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-[#34D399]" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-semibold text-[#6EE7B7]">
                      Approved &amp; Immutably Locked
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#6EE7B7]">
                      Signed off by <strong>{record.clientName || 'Client'}</strong> on{' '}
                      {formatDisplayDate(record.decidedAtIso)}. This scope snapshot is sealed and cannot be altered.
                    </p>
                    {record.clientComment && (
                      <p className="mt-2 rounded-lg bg-[#060D1F]/70 px-3 py-2 text-xs text-[#E2E8F0]">
                        “{record.clientComment}”
                      </p>
                    )}
                    <p className="mt-2 break-all font-mono text-[10px] text-[#34D399]">
                      SHA-256 Seal: {record.sha256Hash}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {record.status === 'revoked' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#F43F5E]/40 bg-[#881337]/35 p-4 text-xs text-[#FDA4AF]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  This sign-off link was revoked by the builder. Please request an updated link before signing off.
                </span>
              </div>
            )}

            {isExpired && record.status !== 'revoked' && !record.isLocked && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#F43F5E]/40 bg-[#881337]/35 p-4 text-xs text-[#FDA4AF]">
                <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  This sign-off link expired on {formatDisplayDate(record.expiresAtIso)}. Ask your builder to generate a fresh link.
                </span>
              </div>
            )}

            {record.status === 'changes_requested' && (
              <div className="rounded-xl border border-[#F59E0B]/40 bg-[#78350F]/35 p-4 text-xs text-[#FCD34D]">
                <p className="font-semibold">Changes Requested by {record.clientName || 'Client'}</p>
                {record.clientComment && (
                  <p className="mt-1 text-[#FDE68A]">“{record.clientComment}”</p>
                )}
                <p className="mt-1 text-[11px] text-[#FCD34D]/85">
                  Updated {formatDisplayDate(record.decidedAtIso)}. You can still update your answers or approve once ready.
                </p>
              </div>
            )}

            {notifyReceipt && (
              <div
                className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
                  notifyReceipt.status === 'sent'
                    ? 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]'
                    : notifyReceipt.status === 'preview_only'
                    ? 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]'
                    : 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]'
                }`}
              >
                <Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold">
                    {notifyReceipt.status === 'sent'
                      ? 'Builder Notification Sent'
                      : notifyReceipt.status === 'preview_only'
                      ? 'Builder Notification Preview Only'
                      : 'Builder Notification Failed'}
                  </p>
                  <p className="mt-0.5">{notifyReceipt.message}</p>
                </div>
              </div>
            )}

            {/* Project Summary */}
            <section className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#38BDF8]">
                    {record.canonicalPayload.project_type}
                  </p>
                  <h1 className="mt-1 text-xl font-bold text-[#F1F5F9] sm:text-2xl">
                    {record.canonicalPayload.project_title}
                  </h1>
                </div>
                <div className="text-right font-mono text-[11px] text-[#94A3B8]">
                  <p>Snapshot: {formatDisplayDate(record.canonicalPayload.timestamp)}</p>
                  <p>Expires: {formatDisplayDate(record.expiresAtIso)}</p>
                </div>
              </div>

              {record.canonicalPayload.redacted_original_quote && (
                <div className="mt-4 rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4">
                  <p className="text-[11px] font-semibold text-[#94A3B8]">
                    Redacted Original Brief Quote
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-[#E2E8F0]">
                    {record.canonicalPayload.redacted_original_quote}
                  </p>
                </div>
              )}

              {/* Timeline & Budget */}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-lg border border-[#1E3A5F] bg-[#09142B] p-3.5">
                  <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" aria-hidden="true" />
                  <div>
                    <p className="text-[11px] font-medium text-[#94A3B8]">Timeline / Deadline</p>
                    <p className="mt-0.5 text-sm font-semibold text-[#F1F5F9]">
                      {record.canonicalPayload.timeline || 'To be confirmed'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-lg border border-[#1E3A5F] bg-[#09142B] p-3.5">
                  <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-[#34D399]" aria-hidden="true" />
                  <div>
                    <p className="text-[11px] font-medium text-[#94A3B8]">Estimated Budget</p>
                    <p className="mt-0.5 text-sm font-semibold text-[#F1F5F9]">
                      {record.canonicalPayload.budget || 'To be confirmed'}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Included vs Out-of-Scope */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#10B981]/35 bg-[#0F1D3D] p-5">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[#34D399]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Included Scope ({record.canonicalPayload.confirmed_requirements.length})
                </h2>
                {record.canonicalPayload.confirmed_requirements.length === 0 ? (
                  <p className="mt-3 text-xs text-[#94A3B8]">
                    Confirmed scope details are listed in Deliverables below.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2 text-xs text-[#E2E8F0]">
                    {record.canonicalPayload.confirmed_requirements.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
                        <span className="leading-relaxed">{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-xl border border-[#F59E0B]/40 bg-[#0F1D3D] p-5">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[#FCD34D]">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  Explicitly Out of Scope
                </h2>
                <p className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-[#E2E8F0]">
                  {record.canonicalPayload.excluded_scope || 'To be confirmed'}
                </p>
              </div>
            </section>

            {/* Deliverables */}
            <section className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6">
              <h2 className="text-sm font-semibold text-[#F1F5F9]">
                {record.status === 'approved' ? 'Agreed Deliverables' : 'Requested Deliverables (Pending Sign-Off)'} ({record.canonicalPayload.deliverables.length})
              </h2>
              {record.canonicalPayload.deliverables.length === 0 ? (
                <p className="mt-3 text-xs text-[#94A3B8]">
                  No formal deliverable lines attached to this snapshot.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-[#1E3A5F]">
                  {record.canonicalPayload.deliverables.map((d) => (
                    <li key={d.id} className="py-3 first:pt-1 last:pb-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded border border-[#BFDBFE] bg-[#1E3A5F]/55 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#38BDF8]">
                          {d.ears_type}
                        </span>
                        <span className="rounded border border-[#1E3A5F] bg-[#09142B] px-1.5 py-0.5 font-mono text-[10px] text-[#CBD5E1]">
                          {d.priority}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#F1F5F9]">
                        {d.statement}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Pending Critical Questions (Inline Answers) */}
            {record.criticalQuestions.length > 0 && (
              <section className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
                  <HelpCircle className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
                  Clarification Questions ({record.criticalQuestions.length})
                </h2>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  {isActionable
                    ? 'Please answer any open questions below before approving or requesting changes.'
                    : 'Recorded client answers for this snapshot.'}
                </p>

                <div className="mt-4 space-y-4">
                  {record.criticalQuestions.map((q) => {
                    const currentAnswer = clientAnswers[q.id] || '';
                    return (
                      <div
                        key={q.id}
                        className="rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-[#F1F5F9]">
                            {q.question}
                          </p>
                          <span className="rounded border border-[#F59E0B]/40 bg-[#78350F]/35 px-1.5 py-0.5 font-mono text-[10px] text-[#FCD34D]">
                            {q.priority}
                          </span>
                        </div>
                        {q.whyItMatters && (
                          <p className="mt-1 text-[11px] text-[#94A3B8]">
                            {q.whyItMatters}
                          </p>
                        )}
                        {isActionable ? (
                          <div className="mt-2.5 space-y-2">
                            {q.options && q.options.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {q.options.map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() =>
                                      setClientAnswers((prev) => ({ ...prev, [q.id]: opt }))
                                    }
                                    className={`rounded-md border px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
                                      currentAnswer === opt
                                        ? 'border-[#38BDF8] bg-[#1E3A5F]/55 text-[#38BDF8]'
                                        : 'border-[#1E3A5F] bg-[#0F1D3D] text-[#CBD5E1] hover:border-[#38BDF8]'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                ))}
                              </div>
                            )}
                            <input
                              type="text"
                              value={currentAnswer}
                              onChange={(e) =>
                                setClientAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: e.target.value,
                                }))
                              }
                              placeholder="Type your answer..."
                              maxLength={500}
                              className="w-full rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                            />
                          </div>
                        ) : (
                          <p className="mt-2 font-mono text-xs text-[#38BDF8]">
                            {currentAnswer ? `Answer: ${currentAnswer}` : 'No answer provided'}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Expandable SHA-256 Integrity Fingerprint */}
            <section className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] overflow-hidden">
              <button
                type="button"
                onClick={() => setHashExpanded((prev) => !prev)}
                className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-[#09142B]/50 cursor-pointer"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-[#CBD5E1]">
                  <Fingerprint className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
                  SHA-256 Integrity Fingerprint
                </span>
                {hashExpanded ? (
                  <ChevronUp className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
                )}
              </button>

              {hashExpanded && (
                <div className="border-t border-[#1E3A5F] bg-[#09142B] p-5 space-y-3">
                  <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                    This SHA-256 digest is computed over the normalized canonical snapshot (title, project type, redacted quote, included scope, exclusions, timeline, budget, deliverables, and timestamp). Any tampering changes the hash immediately.
                  </p>
                  <div className="rounded-lg border border-[#1E3A5F] bg-[#060D1F] p-3 font-mono text-[11px] break-all text-[#38BDF8]">
                    {record.sha256Hash}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleVerifyIntegrity()}
                      disabled={hashCheck.status === 'checking'}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#1E3A5F]/55 px-3 py-1.5 text-xs font-semibold text-[#38BDF8] hover:bg-[#1E3A5F]/55 disabled:opacity-50 cursor-pointer"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {hashCheck.status === 'checking'
                        ? 'Verifying...'
                        : 'Verify Hash Integrity'}
                    </button>

                    {hashCheck.status === 'verified' && (
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#34D399]">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Verified Match — Snapshot Untampered
                      </span>
                    )}
                    {hashCheck.status === 'mismatch' && (
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#FDA4AF]">
                        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                        Hash Mismatch — Content Altered!
                      </span>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Decision Form */}
            {isActionable && (
              <section className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#F1F5F9]">
                    Confirm Your Decision
                  </h2>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    Approving locks this scope snapshot permanently under its SHA-256 fingerprint.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="signoff-client-name"
                    className="block text-xs font-semibold text-[#E2E8F0]"
                  >
                    Your Full Name
                  </label>
                  <input
                    id="signoff-client-name"
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="e.g., Priya Sharma"
                    maxLength={120}
                    className="mt-1.5 w-full rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3 py-2 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="signoff-client-comment"
                    className="block text-xs font-semibold text-[#E2E8F0]"
                  >
                    Comments or Change Requests{' '}
                    <span className="font-normal text-[#94A3B8]">
                      (required when requesting changes)
                    </span>
                  </label>
                  <textarea
                    id="signoff-client-comment"
                    rows={3}
                    value={clientComment}
                    onChange={(e) => setClientComment(e.target.value)}
                    placeholder="Optional approval note, or specify what needs adjusting..."
                    maxLength={1500}
                    className="mt-1.5 w-full rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3 py-2 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                  />
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-[#F43F5E]/40 bg-[#881337]/35 px-3 py-2 text-xs text-[#FDA4AF]"
                  >
                    {formError}
                  </div>
                )}

                {statusNotice && (
                  <div className="rounded-lg border border-[#F59E0B]/40 bg-[#78350F]/35 px-3 py-2 text-xs text-[#FCD34D]">
                    {statusNotice}
                  </div>
                )}

                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleDecision('approved')}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#047857] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#065F46] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    {isSubmitting ? 'Locking Sign-Off...' : 'Approve & Lock Sign-Off'}
                  </button>

                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleDecision('changes_requested')}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#78350F]/35 px-4 py-2.5 text-xs font-semibold text-[#FCD34D] transition-colors hover:bg-[#78350F]/55 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                  >
                    <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
                    {isSubmitting ? 'Submitting...' : 'Request Changes'}
                  </button>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-[#1E3A5F] bg-[#060D1F] px-4 py-5 text-center text-[11px] text-[#94A3B8]">
        Sealed by Veronica · Team Six Spartans
      </footer>
    </div>
  );
}
