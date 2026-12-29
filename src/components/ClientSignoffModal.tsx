import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Fingerprint,
  Link2,
  Lock,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { copyToClipboard } from '../clipboard';
import { buildSignoffUrls, type ClientSignoffRecord } from '../signoffStore';
import type { StorageMode } from '../workspaceStore';

interface ClientSignoffModalProps {
  open: boolean;
  onClose: () => void;
  briefTitle: string;
  activeSignoff: ClientSignoffRecord | null;
  storageMode: StorageMode;
  notice: string | null;
  isBusy: boolean;
  onCreateLink: (notifyBuilderOnDecision: boolean) => void;
  onSyncStatus: () => void;
  onRevokeLink: () => void;
  onToast: (message: string) => void;
}

function statusDisplay(status: ClientSignoffRecord['status'] | 'draft') {
  switch (status) {
    case 'approved':
      return {
        label: 'Approved & Locked',
        cls: 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]',
      };
    case 'changes_requested':
      return {
        label: 'Changes Requested',
        cls: 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]',
      };
    case 'revoked':
      return {
        label: 'Revoked',
        cls: 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]',
      };
    case 'awaiting_client':
      return {
        label: 'Awaiting Client',
        cls: 'border-[#38BDF8]/40 bg-[#1E3A5F]/55 text-[#38BDF8]',
      };
    default:
      return {
        label: 'Draft',
        cls: 'border-[#1E3A5F] bg-[#09142B] text-[#CBD5E1]',
      };
  }
}

export function ClientSignoffModal({
  open,
  onClose,
  briefTitle,
  activeSignoff,
  storageMode,
  notice,
  isBusy,
  onCreateLink,
  onSyncStatus,
  onRevokeLink,
  onToast,
}: ClientSignoffModalProps) {
  const [notifyBuilder, setNotifyBuilder] = useState(false);

  if (!open) return null;

  const badge = statusDisplay(activeSignoff?.status ?? 'draft');
  const urls = activeSignoff ? buildSignoffUrls(activeSignoff.token) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Client Sign-Off Link"
    >
      <div
        className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-xl border border-[#1E3A5F] bg-[#060D1F] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#1E3A5F] bg-[#09142B] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Link2 className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#F1F5F9]">
                Shareable Client Sign-Off Link
              </h2>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${badge.cls}`}
              >
                {badge.label}
              </span>
            </div>
            <p className="mt-1 truncate text-xs text-[#94A3B8]">
              {briefTitle} · SHA-256 sealed · 14-day default expiry
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Client Sign-Off modal"
            className="rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] p-1.5 text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-5">
          {notice && (
            <div className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#78350F]/35 px-3.5 py-2.5 text-xs text-[#FCD34D]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          {storageMode === 'local' && activeSignoff && !notice && (
            <div className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#78350F]/35 px-3.5 py-2.5 text-xs text-[#FCD34D]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Local Preview Only: Firebase is not active, so this link works in this browser only.
              </span>
            </div>
          )}

          {urls && /ais-dev-/i.test(urls.pathUrl) && (
            <div className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#78350F]/35 px-3.5 py-2.5 text-xs text-[#FCD34D]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                This link uses the private editor preview address. Publish the app (or open the public shared URL) before sending it to clients in incognito.
              </span>
            </div>
          )}

          <p className="text-xs leading-relaxed text-[#CBD5E1]">
            Share a clean, mobile-friendly view containing only the Project Summary, Included vs Out-of-Scope, Timeline/Budget, Deliverables, pending Critical Questions, and a verifiable SHA-256 Integrity Fingerprint. Internal diagnostics stay hidden.
          </p>

          <label className="flex items-start gap-2.5 rounded-lg border border-[#1E3A5F] bg-[#09142B] p-3 text-xs text-[#E2E8F0] cursor-pointer">
            <input
              type="checkbox"
              checked={notifyBuilder}
              onChange={(e) => setNotifyBuilder(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#2563EB]"
            />
            <span>
              Notify builder email automatically when client decides
              <span className="mt-0.5 block text-[11px] text-[#94A3B8]">
                Uses configured server mail (Resend/SMTP) or shows an honest preview-only receipt.
              </span>
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onCreateLink(notifyBuilder)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {isBusy
                ? 'Creating Link...'
                : activeSignoff
                ? 'Create Fresh Sign-Off Link'
                : 'Create Client Sign-Off Link'}
            </button>

            {activeSignoff && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onSyncStatus}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-2 text-xs font-medium text-[#E2E8F0] hover:border-[#38BDF8] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
                Check Client Status
              </button>
            )}
          </div>

          {activeSignoff && urls && (
            <div className="space-y-3 rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4">
              <div>
                <p className="mb-1 text-[11px] font-semibold text-[#94A3B8]">
                  Primary Share Link (Direct Route)
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={urls.pathUrl}
                    aria-label="Primary client sign-off URL"
                    className="min-w-0 flex-1 rounded-md border border-[#1E3A5F] bg-[#060D1F] px-2.5 py-1.5 font-mono text-[11px] text-[#38BDF8]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(urls.pathUrl);
                      onToast(ok ? 'Copied! (Client Sign-Off Link)' : 'Copy failed.');
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-2.5 py-1.5 text-[11px] font-medium text-[#E2E8F0] hover:border-[#38BDF8] cursor-pointer"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Copy
                  </button>
                  <a
                    href={urls.pathUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open sign-off link in new tab"
                    className="rounded-md border border-[#1E3A5F] bg-[#0F1D3D] p-1.5 text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>

              <div>
                <p className="mb-1 text-[11px] font-semibold text-[#94A3B8]">
                  Hash Alias Link (Fallback)
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={urls.hashUrl}
                    aria-label="Hash alias client sign-off URL"
                    className="min-w-0 flex-1 rounded-md border border-[#1E3A5F] bg-[#060D1F] px-2.5 py-1.5 font-mono text-[11px] text-[#CBD5E1]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(urls.hashUrl);
                      onToast(ok ? 'Copied! (Hash Alias Sign-Off Link)' : 'Copy failed.');
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-2.5 py-1.5 text-[11px] font-medium text-[#E2E8F0] hover:border-[#38BDF8] cursor-pointer"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Copy
                  </button>
                </div>
              </div>

              <div className="rounded-md border border-[#1E3A5F] bg-[#060D1F] p-2.5">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold text-[#94A3B8]">
                  <Fingerprint className="h-3 w-3 text-[#38BDF8]" aria-hidden="true" />
                  SHA-256 Integrity Seal
                </p>
                <p className="mt-1 break-all font-mono text-[10px] text-[#34D399]">
                  {activeSignoff.sha256Hash}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                <span>
                  Expires {new Date(activeSignoff.expiresAtIso).toLocaleDateString()}
                  {activeSignoff.clientName ? ` · Last response: ${activeSignoff.clientName}` : ''}
                </span>

                {activeSignoff.status === 'approved' ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#34D399]">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Immutably Locked
                  </span>
                ) : activeSignoff.status === 'revoked' ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#FDA4AF]">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Revoked
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onRevokeLink}
                    className="rounded border border-[#F43F5E]/40 bg-[#881337]/35 px-2.5 py-1 text-[11px] font-semibold text-[#FDA4AF] hover:bg-[#881337]/35 disabled:opacity-50 cursor-pointer"
                  >
                    Revoke Link
                  </button>
                )}
              </div>

              {activeSignoff.clientComment && (
                <div className="rounded-md border border-[#1E3A5F] bg-[#0F1D3D] p-2.5 text-xs text-[#E2E8F0]">
                  <span className="font-semibold text-[#38BDF8]">Client Note: </span>
                  {activeSignoff.clientComment}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
