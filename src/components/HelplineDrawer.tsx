import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  HelpCircle,
  LifeBuoy,
  Send,
  X,
} from 'lucide-react';
import {
  escalateHelplineBlocker,
  listHelplineTickets,
  type HelplineEscalateResponse,
  type HelplineTicketRecord,
} from '../signoffStore';

export type HelplineViewContext = 'zero' | 'analysis' | 'simulator' | 'tripwire';

interface HelplineDrawerProps {
  open: boolean;
  onClose: () => void;
  variant?: 'drawer' | 'page';
  workspaceId: string;
  currentView: HelplineViewContext;
  briefTitle?: string;
  readinessScore?: number;
  onToast: (message: string) => void;
}

const VIEW_GUIDE: Record<HelplineViewContext, { title: string; summary: string; steps: string[] }> = {
  zero: {
    title: 'Getting Started',
    summary: 'Paste any client message in any language — Veronica locks every requirement to exact quote offsets without guessing missing facts.',
    steps: [
      'Paste a client brief or click a sample on the left.',
      'Keep PII Redaction ON to mask emails, phones, and cards before analysis.',
      'Click Analyze Brief to generate a Readiness Gate score and prioritized questions.',
    ],
  },
  analysis: {
    title: 'Brief Analysis View',
    summary: 'Review evidence-locked requirements, resolve ambiguous terms, and edit fields inline. Unstated facts always stay "To be confirmed".',
    steps: [
      'Answer Critical Questions to lift Foundational blockers.',
      'Edit Project Brief fields inline or save an immutable snapshot.',
      'Use Sign-Off Link to send a clean, SHA-256 sealed copy to your client.',
    ],
  },
  simulator: {
    title: 'Gap Simulator View',
    summary: 'Compare Client Expectations vs Realistic Scope across 48 Hours, 2 Weeks, and 2 Months to push back with evidence.',
    steps: [
      'Pick a delivery window to inspect effort multiplier and risk level.',
      'Insert the chosen timeline and exclusions directly into the Project Brief.',
    ],
  },
  tripwire: {
    title: 'Scope Tripwire View',
    summary: 'Paste any follow-up client message to flag New Scope, Clarifications, and Contradictions with verified character offsets.',
    steps: [
      'Paste the follow-up message and run analysis.',
      'Log any New Scope item as an Add-on Deliverable in one click.',
      'Copy the polite reply matched to your client’s language.',
    ],
  },
};

const FAQS = [
  {
    q: 'Why is a brief Blocked?',
    a: 'A brief is marked Blocked when its Readiness score is under 60 OR any Foundational requirement is still missing/unclear (like budget, core workflow, or launch scope). Resolving those items unlocks Ready status — Veronica never assumes missing facts.',
  },
  {
    q: 'What does the PII toggle protect?',
    a: 'When enabled, phone numbers, emails, and payment card numbers are masked locally BEFORE text is sent to Gemini, Firestore, or shareable sign-off links. You can also turn on the optional 24-hour encrypted vault for authorized local re-export.',
  },
  {
    q: 'What does the SHA-256 seal prove?',
    a: 'Veronica hashes the normalized snapshot (title, redacted quote, included scope, exclusions, timeline, budget, deliverables, and timestamp) with SHA-256. Clients can click Verify Hash Integrity anytime to confirm nothing was altered after sharing.',
  },
];

const CATEGORIES = [
  'Blocked Requirements',
  'Ambiguity / Scope Conflict',
  'Client Sign-Off Issue',
  'Privacy / PII Question',
  'Technical Error',
];

export function HelplineDrawer({
  open,
  onClose,
  variant = 'drawer',
  workspaceId,
  currentView,
  briefTitle,
  readinessScore,
  onToast,
}: HelplineDrawerProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [summary, setSummary] = useState('');
  const [replyEmail, setReplyEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<HelplineEscalateResponse | null>(null);
  const [tickets, setTickets] = useState<HelplineTicketRecord[]>([]);

  useEffect(() => {
    if (!open) return;
    listHelplineTickets(workspaceId)
      .then((rows) => setTickets(rows))
      .catch(() => {});
  }, [open, workspaceId]);

  if (!open) return null;

  const guide = VIEW_GUIDE[currentView];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError(null);
    setResult(null);

    if (summary.trim().length < 10) {
      setFormError('Please describe the blocker in at least 10 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await escalateHelplineBlocker({
        workspaceId,
        category,
        summary: summary.trim(),
        replyToEmail: replyEmail.trim() || undefined,
        currentView,
        briefTitle,
        readinessScore,
      });
      setResult(res.response);
      setTickets((prev) => [res.ticket, ...prev.filter((t) => t.ticketId !== res.ticket.ticketId)]);
      setSummary('');
      onToast(
        res.response.status === 'sent'
          ? `Escalation ${res.response.ticketId} sent.`
          : `Ticket ${res.response.ticketId} logged (${res.response.status.replace('_', ' ')}).`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit escalation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isPage = variant === 'page';

  return (
    <div
      className={isPage ? 'mx-auto w-full max-w-4xl' : 'fixed inset-0 z-50 flex justify-end'}
      role={isPage ? 'region' : 'dialog'}
      aria-modal={isPage ? undefined : false}
      aria-label="Guided Helpline and Escalation"
    >
      {!isPage && (
        <div
          className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-[2px]"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={
          isPage
            ? 'flex w-full flex-col overflow-hidden rounded-2xl border border-[#1E3A5F] bg-[#060D1F] shadow-xl'
            : 'relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#1E3A5F] bg-[#060D1F] shadow-2xl'
        }
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#1E3A5F] bg-[#09142B] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <LifeBuoy className="h-5 w-5 text-[#38BDF8]" aria-hidden="true" />
            <div>
              <h2 className={isPage ? 'text-lg font-bold text-[#F1F5F9]' : 'text-sm font-semibold text-[#F1F5F9]'}>
                Guided Helpline
              </h2>
              <p className="text-[11px] text-[#94A3B8]">
                Plain-language walkthrough &amp; blocker escalation
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isPage ? 'Back to Workspace' : 'Close Guided Helpline'}
            className={
              isPage
                ? 'inline-flex items-center gap-1 rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer'
                : 'rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] p-1.5 text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer'
            }
          >
            {isPage ? '← Workspace' : <X className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Current View Guide */}
          <section className="rounded-xl border border-[#38BDF8]/40 bg-[#0F1D3D] p-4">
            <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              Current View · {guide.title}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[#E2E8F0]">
              {guide.summary}
            </p>
            <ol className="mt-3 space-y-1.5 text-[11px] text-[#CBD5E1]">
              {guide.steps.map((step, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#1E3A5F]/55 font-mono text-[10px] font-semibold text-[#38BDF8]">
                    {i + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* 3 Quick FAQs */}
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#F1F5F9]">
              <HelpCircle className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
              Quick FAQs
            </h3>
            <div className="space-y-2">
              {FAQS.map((faq, idx) => {
                const expanded = openFaq === idx;
                return (
                  <div
                    key={faq.q}
                    className="overflow-hidden rounded-lg border border-[#1E3A5F] bg-[#09142B]"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(expanded ? null : idx)}
                      className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-[#E2E8F0] hover:bg-[#0F1D3D]/80 cursor-pointer"
                    >
                      <span>{faq.q}</span>
                      {expanded ? (
                        <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                      )}
                    </button>
                    {expanded && (
                      <p className="border-t border-[#1E3A5F] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#CBD5E1]">
                        {faq.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Escalate Unresolved Blocker */}
          <section className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-4">
            <h3 className="text-xs font-semibold text-[#F1F5F9]">
              Escalate Unresolved Blocker
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-[#94A3B8]">
              Summaries are automatically PII-redacted before saving or dispatching.
            </p>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-3 space-y-3">
              <div>
                <label
                  htmlFor="helpline-category"
                  className="block text-[11px] font-medium text-[#CBD5E1]"
                >
                  Issue Category
                </label>
                <select
                  id="helpline-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#1E3A5F] bg-[#09142B] px-3 py-1.5 text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="helpline-summary"
                  className="block text-[11px] font-medium text-[#CBD5E1]"
                >
                  Blocker Summary
                </label>
                <textarea
                  id="helpline-summary"
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Describe what is blocked or needs review..."
                  maxLength={1500}
                  className="mt-1 w-full rounded-md border border-[#1E3A5F] bg-[#09142B] px-3 py-2 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="helpline-email"
                  className="block text-[11px] font-medium text-[#CBD5E1]"
                >
                  Reply Email <span className="text-[#94A3B8]">(optional)</span>
                </label>
                <input
                  id="helpline-email"
                  type="email"
                  value={replyEmail}
                  onChange={(e) => setReplyEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="mt-1 w-full rounded-md border border-[#1E3A5F] bg-[#09142B] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#F43F5E]/40 bg-[#881337]/35 px-3 py-2 text-[11px] text-[#FDA4AF]"
                >
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {isSubmitting ? 'Submitting Escalation...' : 'Submit Escalation'}
              </button>
            </form>

            {result && (
              <div
                className={`mt-3 rounded-lg border p-3 text-xs ${
                  result.status === 'sent'
                    ? 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]'
                    : result.status === 'preview_only'
                    ? 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]'
                    : 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-mono font-semibold">
                    {result.status === 'sent' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {result.ticketId}
                  </span>
                  <span className="font-mono text-[10px] uppercase">
                    {result.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed">{result.message}</p>
                {result.mailtoUrl && result.mailtoUrl.startsWith('mailto:') && (
                  <a
                    href={result.mailtoUrl}
                    className="mt-2 inline-flex items-center gap-1 font-semibold underline underline-offset-2"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    Open in Email App
                  </a>
                )}
              </div>
            )}
          </section>

          {/* Recent Tickets */}
          {tickets.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold text-[#CBD5E1]">
                Recent Escalation Tickets
              </h3>
              <ul className="space-y-2">
                {tickets.slice(0, 5).map((t) => (
                  <li
                    key={t.ticketId}
                    className="rounded-lg border border-[#1E3A5F] bg-[#09142B] p-3 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#38BDF8]">
                        {t.ticketId}
                      </span>
                      <span
                        className={`font-mono text-[10px] uppercase ${
                          t.status === 'sent'
                            ? 'text-[#34D399]'
                            : t.status === 'preview_only'
                            ? 'text-[#FCD34D]'
                            : 'text-[#FDA4AF]'
                        }`}
                      >
                        {t.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="mt-0.5 font-medium text-[#E2E8F0]">{t.category}</p>
                    <p className="mt-0.5 line-clamp-2 text-[#94A3B8]">
                      {t.redactedSummary}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
