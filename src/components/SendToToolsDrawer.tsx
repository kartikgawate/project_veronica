import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Inbox,
  Loader2,
  MessageCircle,
  Send,
  ShieldCheck,
  Webhook,
  X,
} from 'lucide-react';
import type { HealthStatus } from '../projectIntelligence';

export interface DeliverablePushItem {
  id?: string;
  ears_type: string;
  priority: string;
  statement: string;
  evidence_quote?: string | null;
  char_start?: number | null;
  char_end?: number | null;
}

export interface IncomingWhatsAppDraft {
  id: string;
  messageId: string;
  workspaceId: string;
  source: 'meta_webhook' | 'tester';
  senderHash: string;
  senderLabel: string;
  redactedText: string;
  detectedLanguage: string;
  projectType: string;
  readinessScore: number;
  readinessZone: 'BLOCKED' | 'CAUTION' | 'READY';
  receivedAtIso: string;
}

interface SendToToolsDrawerProps {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  health: HealthStatus;
  projectTitle: string;
  projectType: string;
  readinessScore: number;
  readinessZone: 'BLOCKED' | 'CAUTION' | 'READY';
  redactedQuote: string;
  deliverables: DeliverablePushItem[];
  blockingItems: string[];
  pendingQuestions: string[];
  signoffUrl?: string | null;
  onToast: (message: string) => void;
  onImportWhatsAppDrafts: (drafts: IncomingWhatsAppDraft[]) => Promise<void>;
}

type DrawerTab = 'tools' | 'webhook' | 'tester';

interface IntegrationResultState {
  tool: 'notion' | 'jira' | 'trello';
  status: 'preview_only' | 'synced' | 'partial' | 'failed';
  message: string;
  notionVersion?: string;
  markdownVersion?: string;
  pageUrl?: string | null;
  issues?: Array<{ key: string; url: string }>;
  cards?: Array<{ name: string; url: string }>;
  markdown?: string;
  jsonPreview?: string;
  csvPreview?: string;
  payloadPreview?: string;
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const SendToToolsDrawer: React.FC<SendToToolsDrawerProps> = ({
  open,
  onClose,
  workspaceId,
  health,
  projectTitle,
  projectType,
  readinessScore,
  readinessZone,
  redactedQuote,
  deliverables,
  blockingItems,
  pendingQuestions,
  signoffUrl,
  onToast,
  onImportWhatsAppDrafts,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('tools');
  const [busyTool, setBusyTool] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<IntegrationResultState | null>(null);

  // Outbound webhook state
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookResult, setWebhookResult] = useState<{
    status: 'sent' | 'failed';
    message: string;
    signed?: boolean;
  } | null>(null);

  // WhatsApp Webhook Tester state
  const [simMessage, setSimMessage] = useState(
    'Need a clinic appointment booking site with doctor roster and WhatsApp reminders. Call me at +91 98200 11223 or email owner@myclinic.in. Budget ₹45,000.'
  );
  const [simSenderLabel, setSimSenderLabel] = useState('Local Clinic Inquiry');
  const [simMessageId, setSimMessageId] = useState('');
  const [testerOutput, setTesterOutput] = useState<{
    status: 'queued' | 'duplicate' | 'error';
    message: string;
    redactedText?: string;
    senderHash?: string;
    readinessScore?: number;
    readinessZone?: string;
  } | null>(null);
  const [inboxMetaNote, setInboxMetaNote] = useState<string | null>(null);
  const [inboxCount, setInboxCount] = useState<number>(0);

  if (!open) return null;

  const hasContent = redactedQuote.trim().length > 0 || deliverables.length > 0;
  const safeDeliverables = deliverables.slice(0, 15);

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`Copied ${label}.`);
    } catch {
      onToast(`Unable to copy ${label}.`);
    }
  };

  const pushToNotion = async () => {
    if (!hasContent) {
      onToast('Analyze a brief before exporting to Notion.');
      return;
    }
    setBusyTool('notion');
    try {
      const res = await fetch('/api/integrations/notion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectTitle: projectTitle || 'Veronica Project Brief',
          projectType,
          readinessScore,
          readinessZone,
          redactedQuote,
          deliverables: safeDeliverables,
          blockingItems,
          signoffUrl: signoffUrl || undefined,
        }),
      });
      const data = await res.json();
      setLastResult({
        tool: 'notion',
        status: data.status || 'failed',
        message: data.message || data.error || 'Notion export finished.',
        notionVersion: data.notionVersion,
        markdownVersion: data.markdownVersion,
        pageUrl: data.pageUrl,
        markdown: data.markdown,
        payloadPreview: data.payloadPreview,
      });
      if (data.status === 'synced') {
        onToast('Created live Notion page (API 2026-12-01).');
      } else if (data.status === 'preview_only') {
        onToast('Notion in Preview / Offline Fallback — copy Markdown v2 below.');
      } else {
        onToast(data.error || 'Notion push failed.');
      }
    } catch {
      onToast('Network error while contacting Notion route.');
    } finally {
      setBusyTool(null);
    }
  };

  const pushToJira = async () => {
    if (safeDeliverables.length === 0) {
      onToast('Add at least one EARS deliverable before exporting to Jira.');
      return;
    }
    setBusyTool('jira');
    try {
      const res = await fetch('/api/integrations/jira', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectTitle: projectTitle || 'Veronica Project Brief',
          deliverables: safeDeliverables,
        }),
      });
      const data = await res.json();
      setLastResult({
        tool: 'jira',
        status: data.status || 'failed',
        message: data.message || data.error || 'Jira export finished.',
        issues: data.issues,
        jsonPreview: data.jsonPreview,
        csvPreview: data.csvPreview,
      });
      if (data.status === 'synced' || data.status === 'partial') {
        onToast(data.message);
      } else if (data.status === 'preview_only') {
        onToast('Jira in Preview / Offline Fallback — JSON & CSV ready.');
      } else {
        onToast(data.error || data.message || 'Jira push failed.');
      }
    } catch {
      onToast('Network error while contacting Jira route.');
    } finally {
      setBusyTool(null);
    }
  };

  const pushToTrello = async () => {
    if (safeDeliverables.length === 0 && blockingItems.length === 0) {
      onToast('Analyze a brief to generate deliverables or blockers for Trello.');
      return;
    }
    setBusyTool('trello');
    try {
      const res = await fetch('/api/integrations/trello', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectTitle: projectTitle || 'Veronica Project Brief',
          deliverables: safeDeliverables,
          blockers: blockingItems.slice(0, 10),
        }),
      });
      const data = await res.json();
      setLastResult({
        tool: 'trello',
        status: data.status || 'failed',
        message: data.message || data.error || 'Trello export finished.',
        cards: data.cards,
        jsonPreview: data.jsonPreview,
      });
      if (data.status === 'synced' || data.status === 'partial') {
        onToast(data.message);
      } else if (data.status === 'preview_only') {
        onToast('Trello in Preview / Offline Fallback — card JSON ready.');
      } else {
        onToast(data.error || data.message || 'Trello push failed.');
      }
    } catch {
      onToast('Network error while contacting Trello route.');
    } finally {
      setBusyTool(null);
    }
  };

  const sendWebhook = async () => {
    const trimmed = webhookUrl.trim();
    if (!trimmed) {
      onToast('Enter an HTTPS webhook URL first.');
      return;
    }
    setBusyTool('webhook');
    setWebhookResult(null);
    try {
      const res = await fetch('/api/integrations/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUrl: trimmed,
          payload: {
            source: 'veronica',
            projectTitle,
            projectType,
            readinessScore: Math.round(readinessScore),
            readinessZone,
            redactedQuote: redactedQuote.slice(0, 4000),
            blockingItems,
            deliverables: safeDeliverables,
            timestampIso: new Date().toISOString(),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setWebhookResult({
          status: 'failed',
          message: data.error || data.message || `Webhook rejected (HTTP ${res.status}).`,
        });
        onToast(data.error || 'Webhook delivery blocked or failed.');
      } else {
        setWebhookResult({
          status: 'sent',
          signed: Boolean(data.signed),
          message: data.message,
        });
        onToast(data.message);
      }
    } catch {
      setWebhookResult({ status: 'failed', message: 'Network error sending webhook.' });
    } finally {
      setBusyTool(null);
    }
  };

  // Manual WhatsApp share link strictly built from PII-redacted content (zero raw phone/email/card)
  const buildSafeWhatsAppUrl = () => {
    const lines = [
      `*${projectTitle || 'Project Brief'}* — Veronica Scope Check`,
      `Readiness: ${Math.round(readinessScore)}/100 (${readinessZone})`,
      '',
      `Redacted Summary: ${redactedQuote.slice(0, 260)}${redactedQuote.length > 260 ? '…' : ''}`,
    ];
    if (pendingQuestions.length > 0) {
      lines.push('', '*Please confirm:*');
      pendingQuestions.slice(0, 4).forEach((q, idx) => lines.push(`${idx + 1}. ${q}`));
    }
    if (signoffUrl) {
      lines.push('', `Review & Sign Off: ${signoffUrl}`);
    }
    return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  const checkWhatsAppInbox = async (silentIfEmpty = false) => {
    setBusyTool('inbox');
    try {
      const res = await fetch(
        `/api/webhooks/whatsapp/inbox?workspaceId=${encodeURIComponent(workspaceId)}`
      );
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Could not check WhatsApp inbox.');
        return;
      }
      setInboxMetaNote(
        data.defaultMetaRoutingConfigured
          ? 'Live Meta webhooks route to the server-configured workspace ID.'
          : 'WHATSAPP_DEFAULT_WORKSPACE_ID is unset — only Webhook Tester drafts route to this browser workspace.'
      );
      const drafts: IncomingWhatsAppDraft[] = Array.isArray(data.drafts) ? data.drafts : [];
      setInboxCount(drafts.length);
      if (drafts.length === 0) {
        if (!silentIfEmpty) onToast('No new incoming WhatsApp drafts for this workspace.');
        return;
      }
      await onImportWhatsAppDrafts(drafts);
      await fetch('/api/webhooks/whatsapp/inbox/ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          draftIds: drafts.map((d) => d.id),
        }),
      });
      setInboxCount(0);
    } catch {
      onToast('Network error checking WhatsApp inbox.');
    } finally {
      setBusyTool(null);
    }
  };

  const runWebhookTester = async () => {
    if (simMessage.trim().length < 4) {
      onToast('Enter at least 4 characters for the test message.');
      return;
    }
    setBusyTool('simulate');
    try {
      const res = await fetch('/api/webhooks/whatsapp/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          messageText: simMessage,
          senderLabel: simSenderLabel || 'Webhook Tester',
          messageId: simMessageId.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTesterOutput({ status: 'error', message: data.error || 'Simulation failed.' });
        return;
      }
      if (data.status === 'duplicate') {
        setTesterOutput({
          status: 'duplicate',
          message: data.message,
        });
        onToast('Duplicate Message ID blocked (idempotency active).');
        return;
      }
      setTesterOutput({
        status: 'queued',
        message: data.message,
        redactedText: data.redactedText,
        senderHash: data.senderHash,
        readinessScore: data.readinessScore,
        readinessZone: data.readinessZone,
      });
      await checkWhatsAppInbox(true);
    } catch {
      setTesterOutput({ status: 'error', message: 'Network error running Webhook Tester.' });
    } finally {
      setBusyTool(null);
    }
  };

  const modeBadge = (configured?: boolean) =>
    configured ? (
      <span className="rounded-md border border-[#10B981]/35 bg-[#064E3B]/40 px-2 py-0.5 text-[10px] font-semibold text-[#34D399]">
        Live
      </span>
    ) : (
      <span className="rounded-md border border-[#F59E0B]/40 bg-[#78350F]/35 px-2 py-0.5 text-[10px] font-semibold text-[#FCD34D]">
        Preview / Offline Fallback
      </span>
    );

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print" role="dialog" aria-modal="true" aria-label="Send to Tools">
      <div className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-[#1E3A5F] bg-[#09142B] text-[#F1F5F9] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1E3A5F] px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-[#F1F5F9] flex items-center gap-2">
              <Send className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
              Send to Tools
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Server-only credentials · Honest Preview / Offline Fallback when unset
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Send to Tools drawer"
            className="rounded-lg border border-[#1E3A5F] p-1.5 text-[#94A3B8] hover:border-[#38BDF8] hover:text-[#F1F5F9] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[#1E3A5F] px-5 gap-4 text-xs font-semibold">
          {(
            [
              { id: 'tools', label: 'Jira / Trello / Notion' },
              { id: 'webhook', label: 'Webhook & WhatsApp' },
              { id: 'tester', label: 'Webhook Tester' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`py-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === t.id
                  ? 'border-[#38BDF8] text-[#38BDF8]'
                  : 'border-transparent text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {activeTab === 'tools' && (
            <>
              <div className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#F1F5F9]">Notion Page (API 2026-12-01)</h3>
                    <p className="text-xs text-[#94A3B8]">
                      Exports Notion-flavored Markdown v2 with readiness summary, quotes & EARS checklist.
                    </p>
                  </div>
                  {modeBadge(health.hasNotionConfig)}
                </div>
                <button
                  type="button"
                  onClick={pushToNotion}
                  disabled={busyTool !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  {busyTool === 'notion' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {health.hasNotionConfig ? 'Create Notion Page' : 'Generate Notion Markdown v2'}
                </button>
              </div>

              <div className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#F1F5F9]">Jira Cloud Issues</h3>
                    <p className="text-xs text-[#94A3B8]">
                      Pushes up to 15 EARS deliverables with evidence quote + [start:end] offsets.
                    </p>
                  </div>
                  {modeBadge(health.hasJiraConfig)}
                </div>
                <button
                  type="button"
                  onClick={pushToJira}
                  disabled={busyTool !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#1E3A5F]/55 px-3 py-1.5 text-xs font-semibold text-[#38BDF8] hover:bg-[#1E3A5F]/55 disabled:opacity-50 cursor-pointer"
                >
                  {busyTool === 'jira' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {health.hasJiraConfig ? 'Push to Jira' : 'Generate Jira JSON & CSV'}
                </button>
              </div>

              <div className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#F1F5F9]">Trello Cards</h3>
                    <p className="text-xs text-[#94A3B8]">
                      Turns Foundational blockers and deliverables into structured Trello cards.
                    </p>
                  </div>
                  {modeBadge(health.hasTrelloConfig)}
                </div>
                <button
                  type="button"
                  onClick={pushToTrello}
                  disabled={busyTool !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#10B981]/35 bg-[#064E3B]/40 px-3 py-1.5 text-xs font-semibold text-[#34D399] hover:bg-[#064E3B]/60 disabled:opacity-50 cursor-pointer"
                >
                  {busyTool === 'trello' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {health.hasTrelloConfig ? 'Push to Trello' : 'Generate Trello Card JSON'}
                </button>
              </div>

              {lastResult && (
                <div className="rounded-xl border border-[#1E3A5F] bg-[#060D1F] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-[#38BDF8]">
                      {lastResult.tool} · {lastResult.status.replace('_', ' ')}
                    </span>
                    {lastResult.notionVersion && (
                      <span className="font-mono text-[10px] text-[#94A3B8]">
                        v{lastResult.notionVersion} / {lastResult.markdownVersion}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#CBD5E1]">{lastResult.message}</p>

                  {lastResult.pageUrl && (
                    <a
                      href={lastResult.pageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#34D399] hover:underline"
                    >
                      Open Notion Page <ExternalLink className="h-3 w-3" />
                    </a>
                  )}

                  {lastResult.issues && lastResult.issues.length > 0 && (
                    <ul className="space-y-1 text-xs">
                      {lastResult.issues.map((iss) => (
                        <li key={iss.key}>
                          <a
                            href={iss.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#34D399] hover:underline"
                          >
                            {iss.key} <ExternalLink className="h-3 w-3" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}

                  {lastResult.cards && lastResult.cards.length > 0 && (
                    <ul className="space-y-1 text-xs">
                      {lastResult.cards.map((c, i) => (
                        <li key={i}>
                          <a
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#34D399] hover:underline"
                          >
                            {c.name} <ExternalLink className="h-3 w-3" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}

                  {lastResult.markdown && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#94A3B8]">
                          Notion Markdown v2
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => copyText('Notion Markdown v2', lastResult.markdown!)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#38BDF8] hover:underline cursor-pointer"
                          >
                            <Copy className="h-3 w-3" /> Copy
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadTextFile('veronica-notion-v2.md', lastResult.markdown!, 'text/markdown')
                            }
                            className="inline-flex items-center gap-1 text-[11px] text-[#34D399] hover:underline cursor-pointer"
                          >
                            <Download className="h-3 w-3" /> .md
                          </button>
                        </div>
                      </div>
                      <pre className="max-h-44 overflow-auto rounded-lg border border-[#1E3A5F] bg-[#09142B] p-2.5 font-mono text-[11px] text-[#E2E8F0] whitespace-pre-wrap">
                        {lastResult.markdown}
                      </pre>
                    </div>
                  )}

                  {lastResult.csvPreview && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile('veronica-jira-import.csv', lastResult.csvPreview!, 'text/csv')
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-2.5 py-1 text-[11px] font-semibold text-[#34D399] hover:border-[#34D399]/60 cursor-pointer"
                      >
                        <Download className="h-3 w-3" /> Download Jira CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText('Jira CSV', lastResult.csvPreview!)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#38BDF8] hover:underline cursor-pointer"
                      >
                        <Copy className="h-3 w-3" /> Copy CSV
                      </button>
                    </div>
                  )}

                  {lastResult.jsonPreview && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#94A3B8]">
                          Payload JSON Preview
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => copyText('JSON payload', lastResult.jsonPreview!)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#38BDF8] hover:underline cursor-pointer"
                          >
                            <Copy className="h-3 w-3" /> Copy
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadTextFile(
                                `veronica-${lastResult.tool}.json`,
                                lastResult.jsonPreview!,
                                'application/json'
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] text-[#34D399] hover:underline cursor-pointer"
                          >
                            <Download className="h-3 w-3" /> .json
                          </button>
                        </div>
                      </div>
                      <pre className="max-h-44 overflow-auto rounded-lg border border-[#1E3A5F] bg-[#09142B] p-2.5 font-mono text-[11px] text-[#CBD5E1]">
                        {lastResult.jsonPreview}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {activeTab === 'webhook' && (
            <>
              {/* Manual Zero-PII WhatsApp Share */}
              <div className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#F1F5F9] flex items-center gap-2">
                    <MessageCircle className="h-4 w-4 text-[#34D399]" />
                    Manual WhatsApp Share (Zero Raw PII)
                  </h3>
                  <span className="rounded-md border border-[#10B981]/35 bg-[#064E3B]/40 px-2 py-0.5 text-[10px] font-semibold text-[#34D399]">
                    Always Ready
                  </span>
                </div>
                <p className="text-xs text-[#94A3B8]">
                  Opens WhatsApp pre-filled with your PII-redacted summary, open questions, and sign-off link. No raw phone numbers, emails, or card numbers included.
                </p>
                <a
                  href={buildSafeWhatsAppUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46]"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Share via WhatsApp
                </a>
              </div>

              {/* Signed HTTPS Outbound Webhook */}
              <div className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#F1F5F9] flex items-center gap-2">
                    <Webhook className="h-4 w-4 text-[#38BDF8]" />
                    Signed HTTPS Webhook
                  </h3>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                      health.hasWebhookSecret
                        ? 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]'
                        : 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]'
                    }`}
                  >
                    {health.hasWebhookSecret ? 'HMAC-SHA256 Signed' : 'Unsigned Preview'}
                  </span>
                </div>
                <p className="text-xs text-[#94A3B8]">
                  Only public HTTPS endpoints are permitted. Private, localhost, and cloud metadata IPs are blocked on the server.
                </p>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://hooks.example.com/veronica"
                  className="w-full rounded-lg border border-[#1E3A5F] bg-[#060D1F] px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#94A3B8] focus:border-[#38BDF8] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={sendWebhook}
                  disabled={busyTool !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  {busyTool === 'webhook' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Send Spec Snapshot
                </button>
                {webhookResult && (
                  <p
                    className={`text-xs rounded-lg border p-2.5 ${
                      webhookResult.status === 'sent'
                        ? 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]'
                        : 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]'
                    }`}
                  >
                    {webhookResult.message}
                  </p>
                )}
              </div>
            </>
          )}

          {activeTab === 'tester' && (
            <>
              <div className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#F1F5F9] flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-[#38BDF8]" />
                    WhatsApp Draft Ownership & Inbox
                  </h3>
                  {modeBadge(health.hasWhatsAppWebhook)}
                </div>
                <p className="text-xs text-[#94A3B8]">
                  Incoming drafts are isolated strictly to your browser&apos;s workspace ID (
                  <span className="font-mono text-[#CBD5E1]">{workspaceId.slice(0, 14)}…</span>
                  ). Sender phone numbers are hashed and message bodies PII-redacted before storage.
                </p>
                {inboxMetaNote && (
                  <p className="text-[11px] text-[#38BDF8]">{inboxMetaNote}</p>
                )}
                <button
                  type="button"
                  onClick={() => checkWhatsAppInbox(false)}
                  disabled={busyTool !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#1E3A5F]/55 px-3 py-1.5 text-xs font-semibold text-[#38BDF8] hover:bg-[#1E3A5F]/55 disabled:opacity-50 cursor-pointer"
                >
                  {busyTool === 'inbox' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Inbox className="h-3.5 w-3.5" />
                  )}
                  Check WhatsApp Inbox{inboxCount > 0 ? ` (${inboxCount})` : ''}
                </button>
              </div>

              <div className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-4 space-y-3">
                <h3 className="text-sm font-semibold text-[#F1F5F9]">Webhook Tester</h3>
                <p className="text-xs text-[#94A3B8]">
                  Send a sample client WhatsApp message into your workspace inbox to verify PII redaction, duplicate blocking, and Saved Briefs auto-capture.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block text-[11px] text-[#94A3B8]">
                    Sender Label
                    <input
                      type="text"
                      value={simSenderLabel}
                      onChange={(e) => setSimSenderLabel(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#1E3A5F] bg-[#060D1F] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
                    />
                  </label>
                  <label className="block text-[11px] text-[#94A3B8]">
                    Optional Message ID (dedup test)
                    <input
                      type="text"
                      value={simMessageId}
                      onChange={(e) => setSimMessageId(e.target.value)}
                      placeholder="Auto-generated if blank"
                      className="mt-1 w-full rounded-lg border border-[#1E3A5F] bg-[#060D1F] px-2.5 py-1.5 text-xs text-[#F1F5F9] placeholder:text-[#94A3B8] focus:border-[#38BDF8] focus:outline-none"
                    />
                  </label>
                </div>
                <textarea
                  rows={4}
                  maxLength={12000}
                  value={simMessage}
                  onChange={(e) => setSimMessage(e.target.value)}
                  className="w-full rounded-lg border border-[#1E3A5F] bg-[#060D1F] p-2.5 text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={runWebhookTester}
                  disabled={busyTool !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  {busyTool === 'simulate' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Simulate Incoming WhatsApp Draft
                </button>

                {testerOutput && (
                  <div className="rounded-lg border border-[#1E3A5F] bg-[#060D1F] p-3 space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-[#38BDF8]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {testerOutput.status === 'queued'
                        ? `Saved to Workspace (${testerOutput.readinessScore}/100 · ${testerOutput.readinessZone})`
                        : testerOutput.status === 'duplicate'
                        ? 'Duplicate Blocked'
                        : 'Error'}
                    </div>
                    <p className="text-[#CBD5E1]">{testerOutput.message}</p>
                    {testerOutput.senderHash && (
                      <p className="font-mono text-[10px] text-[#94A3B8]">
                        Sender Hash: {testerOutput.senderHash} (no raw phone stored)
                      </p>
                    )}
                    {testerOutput.redactedText && (
                      <pre className="rounded border border-[#1E3A5F] bg-[#09142B] p-2 font-mono text-[11px] text-[#E2E8F0] whitespace-pre-wrap">
                        {testerOutput.redactedText}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};
