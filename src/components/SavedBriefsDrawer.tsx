import {
  Check,
  Cloud,
  Copy,
  CopyPlus,
  FolderOpen,
  HardDrive,
  Link2,
  Lock,
  Save,
  Send,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { copyToClipboard } from '../clipboard';
import type { SavedBriefMeta, StorageMode } from '../workspaceStore';

interface SavedBriefsDrawerProps {
  open: boolean;
  onClose: () => void;
  variant?: 'drawer' | 'page';
  workspaceId: string;
  resumeUrl: string;
  storageMode: StorageMode;
  storageNotice: string | null;
  briefs: SavedBriefMeta[];
  activeBriefId: string | null;
  hasActiveAnalysis: boolean;
  isBusy: boolean;
  isLoadingList: boolean;
  onSaveCurrent: () => void;
  onOpenBrief: (brief: SavedBriefMeta) => void;
  onDuplicateBrief: (brief: SavedBriefMeta) => void;
  onDeleteBrief: (brief: SavedBriefMeta) => void;
  onToast: (message: string) => void;
}

function formatUpdatedAt(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function SavedBriefsDrawer({
  open,
  onClose,
  variant = 'drawer',
  workspaceId,
  resumeUrl,
  storageMode,
  storageNotice,
  briefs,
  activeBriefId,
  hasActiveAnalysis,
  isBusy,
  isLoadingList,
  onSaveCurrent,
  onOpenBrief,
  onDuplicateBrief,
  onDeleteBrief,
  onToast,
}: SavedBriefsDrawerProps) {
  const [copiedLink, setCopiedLink] = useState(false);

  if (!open) return null;

  const handleCopyResumeLink = async () => {
    const ok = await copyToClipboard(resumeUrl);
    if (ok) {
      setCopiedLink(true);
      onToast('Copied! (Workspace Resume Link)');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } else {
      onToast('Copy failed — please copy the link manually.');
    }
  };

  const isPage = variant === 'page';

  return (
    <div
      className={isPage ? 'mx-auto w-full max-w-4xl' : 'fixed inset-0 z-50 flex justify-end'}
      role={isPage ? 'region' : 'dialog'}
      aria-modal={isPage ? undefined : true}
      aria-label="Saved Briefs"
    >
      {/* Backdrop */}
      {!isPage && (
        <div
          className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-[2px]"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Panel */}
      <aside
        className={
          isPage
            ? 'flex w-full flex-col overflow-hidden rounded-2xl border border-[#1E3A5F] bg-[#060D1F] shadow-xl'
            : 'relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#1E3A5F] bg-[#060D1F] shadow-2xl'
        }
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#1E3A5F] bg-[#09142B] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className={isPage ? 'text-lg font-bold text-[#F1F5F9]' : 'text-sm font-semibold text-[#F1F5F9]'}>
                Saved Briefs
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap ${
                  storageMode === 'firestore'
                    ? 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]'
                    : 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]'
                }`}
              >
                {storageMode === 'firestore' ? (
                  <Cloud className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <HardDrive className="h-3 w-3" aria-hidden="true" />
                )}
                {storageMode === 'firestore' ? 'Cloud Synced' : 'Local Session Mode'}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#94A3B8]">
              Zero-login workspace scoped by a random capability ID. Saves run only on explicit actions.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isPage ? 'Back to Workspace' : 'Close Saved Briefs drawer'}
            className={
              isPage
                ? 'inline-flex items-center gap-1 rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer'
                : 'rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] p-1.5 text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer'
            }
          >
            {isPage ? (
              '← Workspace'
            ) : (
              <X className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Workspace Resume Link + Explicit Save */}
        <div className="space-y-3 border-b border-[#1E3A5F] bg-[#0F1D3D]/70 px-5 py-3.5">
          {storageNotice && (
            <p className="rounded-lg border border-[#F59E0B]/40 bg-[#78350F]/35 px-3 py-2 text-[11px] text-[#FCD34D]">
              {storageNotice}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <Link2 className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]" aria-hidden="true" />
              <span className="truncate font-mono text-[11px] text-[#CBD5E1]">
                {workspaceId.slice(0, 18)}…
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopyResumeLink}
              className="inline-flex items-center gap-1 rounded-md border border-[#38BDF8]/40 bg-[#1E3A5F]/55 px-2.5 py-1 text-[11px] font-semibold text-[#38BDF8] transition-colors hover:bg-[#1E3A5F]/55 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3 w-3 text-[#34D399]" aria-hidden="true" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  Copy Resume Link
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            disabled={!hasActiveAnalysis || isBusy}
            onClick={onSaveCurrent}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {isBusy ? 'Saving...' : 'Save Current Snapshot'}
          </button>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {isLoadingList ? (
            <div className="space-y-3">
              <div className="h-20 animate-pulse rounded-xl bg-[#0F1D3D]" />
              <div className="h-20 animate-pulse rounded-xl bg-[#0F1D3D]" />
            </div>
          ) : briefs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#1E3A5F] bg-[#09142B] p-6 text-center">
              <p className="text-xs font-semibold text-[#CBD5E1]">No saved briefs yet</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#94A3B8]">
                Analyze any client brief or click <strong className="text-[#E2E8F0]">Save Snapshot</strong> to keep immutable versions (<span className="font-mono">v1, v2...</span>) and compare diffs.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {briefs.map((brief) => {
                const isActive = brief.briefId === activeBriefId;
                const zoneClass =
                  brief.zone === 'READY'
                    ? 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399]'
                    : brief.zone === 'CAUTION'
                    ? 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D]'
                    : 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF]';

                return (
                  <li
                    key={brief.briefId}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      isActive
                        ? 'border-[#38BDF8]/40 bg-[#0F1D3D]'
                        : 'border-[#1E3A5F] bg-[#09142B] hover:border-[#38BDF8]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#F1F5F9]">
                          {brief.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-[#94A3B8]">
                          {brief.projectType} · {brief.language}
                        </p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${zoneClass}`}
                      >
                        {brief.readinessScore}/100
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#94A3B8]">
                      <span className="rounded bg-[#0F1D3D] px-1.5 py-0.5 text-[#CBD5E1]">
                        v{brief.latestVersion}
                      </span>
                      {brief.isLocked && (
                        <span className="inline-flex items-center gap-0.5 rounded border border-[#10B981]/35 bg-[#064E3B]/40 px-1.5 py-0.5 text-[#34D399]">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                          Locked
                        </span>
                      )}
                      {brief.escalatedAt && (
                        <span className="inline-flex items-center gap-0.5 rounded border border-[#38BDF8]/40 bg-[#1E3A5F]/55 px-1.5 py-0.5 text-[#38BDF8]">
                          <Send className="h-2.5 w-2.5" aria-hidden="true" />
                          Escalated
                        </span>
                      )}
                      {brief.hasPiiVault && (
                        <span className="inline-flex items-center gap-0.5 rounded border border-[#818CF8]/40 bg-[#312E81]/40 px-1.5 py-0.5 text-[#C4B5FD]">
                          <Shield className="h-2.5 w-2.5" aria-hidden="true" />
                          Vault
                        </span>
                      )}
                      <span className="ml-auto tabular-nums">
                        {formatUpdatedAt(brief.updatedAtIso)}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center gap-1.5 border-t border-[#1E3A5F]/70 pt-2.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onOpenBrief(brief)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-[#2563EB] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                      >
                        <FolderOpen className="h-3 w-3" aria-hidden="true" />
                        Open
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onDuplicateBrief(brief)}
                        className="inline-flex items-center justify-center gap-1 rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#38BDF8] hover:text-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                      >
                        <CopyPlus className="h-3 w-3" aria-hidden="true" />
                        Duplicate
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onDeleteBrief(brief)}
                        aria-label={`Delete ${brief.title}`}
                        className="inline-flex items-center justify-center rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-2 py-1 text-[#FDA4AF] transition-colors hover:border-[#F43F5E]/40 hover:bg-[#881337]/35 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
