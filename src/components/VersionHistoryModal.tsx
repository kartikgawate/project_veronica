import { useEffect, useMemo, useState } from 'react';
import {
  GitCompareArrows,
  History,
  Lock,
  MinusCircle,
  PencilLine,
  PlusCircle,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import {
  computeVersionDiff,
  type BriefVersionSnapshot,
  type DiffKind,
  type StorageMode,
} from '../workspaceStore';

interface VersionHistoryModalProps {
  open: boolean;
  onClose: () => void;
  briefTitle: string;
  versions: BriefVersionSnapshot[];
  storageMode: StorageMode;
  isLoading: boolean;
  isBusy: boolean;
  onRestoreAsNewVersion: (snapshot: BriefVersionSnapshot, note: string) => void;
}

const ACTION_LABEL: Record<BriefVersionSnapshot['action'], string> = {
  analyze: 'Initial Analysis',
  snapshot: 'Saved Snapshot',
  restore: 'Restored Version',
  sign_off_lock: 'Sign-Off Lock',
  client_signed_off: 'Client Signed-Off',
  escalate: 'Escalated',
  duplicate: 'Duplicated',
};

const DIFF_STYLE: Record<DiffKind, { card: string; badge: string; label: string }> = {
  added: {
    card: 'border-[#10B981]/35 bg-[#064E3B]/40',
    badge: 'bg-[#064E3B]/40 text-[#34D399] border-[#10B981]/35',
    label: 'Added',
  },
  modified: {
    card: 'border-[#F59E0B]/40 bg-[#78350F]/35',
    badge: 'bg-[#78350F]/35 text-[#FCD34D] border-[#F59E0B]/40',
    label: 'Modified',
  },
  removed: {
    card: 'border-[#F43F5E]/40 bg-[#881337]/35',
    badge: 'bg-[#881337]/35 text-[#FDA4AF] border-[#F43F5E]/40',
    label: 'Removed',
  },
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function VersionHistoryModal({
  open,
  onClose,
  briefTitle,
  versions,
  storageMode,
  isLoading,
  isBusy,
  onRestoreAsNewVersion,
}: VersionHistoryModalProps) {
  const [fromId, setFromId] = useState<string>('');
  const [toId, setToId] = useState<string>('');
  const [restoreNote, setRestoreNote] = useState<string>('');

  useEffect(() => {
    if (!open || versions.length === 0) return;
    const latest = versions[0];
    const previous = versions[1] ?? versions[0];
    setToId(latest.versionId);
    setFromId(previous.versionId);
  }, [open, versions]);

  const fromSnap = useMemo(
    () => versions.find((v) => v.versionId === fromId) ?? versions[versions.length - 1] ?? null,
    [versions, fromId]
  );
  const toSnap = useMemo(
    () => versions.find((v) => v.versionId === toId) ?? versions[0] ?? null,
    [versions, toId]
  );

  const diff = useMemo(() => {
    if (!fromSnap || !toSnap || fromSnap.versionId === toSnap.versionId) return null;
    return computeVersionDiff(fromSnap, toSnap);
  }, [fromSnap, toSnap]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Version History and Diff Viewer"
    >
      <div
        className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#1E3A5F] bg-[#060D1F] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#1E3A5F] bg-[#09142B] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <History className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#F1F5F9]">
                Version History &amp; Diff
              </h2>
              <span className="rounded bg-[#0F1D3D] px-2 py-0.5 font-mono text-[10px] text-[#CBD5E1]">
                {versions.length} snapshot{versions.length === 1 ? '' : 's'} ·{' '}
                {storageMode === 'firestore' ? 'Firestore' : 'Local'}
              </span>
            </div>
            <p className="mt-1 truncate text-xs text-[#94A3B8]">
              {briefTitle} — snapshots are immutable; restoring appends a new version.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Version History modal"
            className="rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] p-1.5 text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 overflow-hidden md:grid-cols-[260px_minmax(0,1fr)]">
          {/* Left Timeline */}
          <div className="overflow-y-auto border-b border-[#1E3A5F] bg-[#09142B]/55 p-4 md:border-b-0 md:border-r">
            <p className="mb-2.5 text-[11px] font-semibold text-[#94A3B8]">
              Immutable Snapshots
            </p>
            {isLoading ? (
              <div className="space-y-2">
                <div className="h-16 animate-pulse rounded-lg bg-[#0F1D3D]" />
                <div className="h-16 animate-pulse rounded-lg bg-[#0F1D3D]" />
              </div>
            ) : versions.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">
                No snapshots saved yet. Click Save Snapshot on the brief to record v1.
              </p>
            ) : (
              <ul className="space-y-2">
                {versions.map((v) => {
                  const isSelectedTo = v.versionId === toSnap?.versionId;
                  const isSelectedFrom = v.versionId === fromSnap?.versionId;
                  return (
                    <li
                      key={v.versionId}
                      className={`rounded-lg border p-2.5 transition-colors ${
                        isSelectedTo
                          ? 'border-[#38BDF8]/40 bg-[#0F1D3D]'
                          : isSelectedFrom
                          ? 'border-[#F59E0B]/55 bg-[#0F1D3D]/70'
                          : 'border-[#1E3A5F] bg-[#09142B]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#F1F5F9]">
                          v{v.versionNumber}
                        </span>
                        <span className="font-mono text-[10px] text-[#38BDF8] tabular-nums">
                          {v.readinessScore}/100
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] font-medium text-[#CBD5E1]">
                        {ACTION_LABEL[v.action]}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[10px] text-[#94A3B8]">
                        {v.changeNote}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-[#94A3B8]">
                        {v.isLocked && (
                          <span className="inline-flex items-center gap-0.5 text-[#34D399]">
                            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                            Locked
                          </span>
                        )}
                        {v.action === 'escalate' && (
                          <span className="inline-flex items-center gap-0.5 text-[#38BDF8]">
                            <Send className="h-2.5 w-2.5" aria-hidden="true" />
                            Escalated
                          </span>
                        )}
                        <span className="ml-auto tabular-nums">
                          {formatDate(v.createdAtIso)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Right Diff Viewer */}
          <div className="flex flex-col overflow-y-auto p-5">
            {versions.length === 0 ? (
              <div className="flex flex-1 items-center justify-center text-xs text-[#94A3B8]">
                Save a snapshot first to inspect version diffs.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#1E3A5F] bg-[#09142B] p-3">
                  <GitCompareArrows className="h-4 w-4 shrink-0 text-[#38BDF8]" aria-hidden="true" />
                  <label className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                    From:
                    <select
                      value={fromSnap?.versionId || ''}
                      onChange={(e) => setFromId(e.target.value)}
                      className="rounded border border-[#1E3A5F] bg-[#0F1D3D] px-2 py-1 font-mono text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
                    >
                      {versions.map((v) => (
                        <option key={v.versionId} value={v.versionId}>
                          v{v.versionNumber} ({v.readinessScore}/100)
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                    To:
                    <select
                      value={toSnap?.versionId || ''}
                      onChange={(e) => setToId(e.target.value)}
                      className="rounded border border-[#1E3A5F] bg-[#0F1D3D] px-2 py-1 font-mono text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
                    >
                      {versions.map((v) => (
                        <option key={v.versionId} value={v.versionId}>
                          v{v.versionNumber} ({v.readinessScore}/100)
                        </option>
                      ))}
                    </select>
                  </label>

                  {diff && (
                    <div className="ml-auto flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                      <span className="rounded border border-[#10B981]/35 bg-[#064E3B]/40 px-1.5 py-0.5 text-[#34D399]">
                        +{diff.counts.added} Added
                      </span>
                      <span className="rounded border border-[#F59E0B]/40 bg-[#78350F]/35 px-1.5 py-0.5 text-[#FCD34D]">
                        ~{diff.counts.modified} Modified
                      </span>
                      <span className="rounded border border-[#F43F5E]/40 bg-[#881337]/35 px-1.5 py-0.5 text-[#FDA4AF]">
                        -{diff.counts.removed} Removed
                      </span>
                    </div>
                  )}
                </div>

                {/* Diff Items */}
                <div className="mt-4 flex-1 space-y-2.5">
                  {fromSnap?.versionId === toSnap?.versionId ? (
                    <p className="rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4 text-xs text-[#94A3B8]">
                      Select two different snapshots to compare Added, Modified, and Removed changes.
                    </p>
                  ) : diff && diff.items.length === 0 ? (
                    <p className="rounded-lg border border-[#10B981]/35 bg-[#064E3B]/40 p-4 text-xs text-[#34D399]">
                      v{fromSnap?.versionNumber} and v{toSnap?.versionNumber} have identical canonical content.
                    </p>
                  ) : (
                    diff?.items.map((item) => {
                      const style = DIFF_STYLE[item.kind];
                      return (
                        <div
                          key={item.id}
                          className={`rounded-lg border p-3 text-xs ${style.card}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#F1F5F9]">
                              <span className="mr-1.5 font-mono text-[10px] text-[#94A3B8]">
                                {item.section}
                              </span>
                              {item.label}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${style.badge}`}
                            >
                              {item.kind === 'added' ? (
                                <PlusCircle className="h-3 w-3" aria-hidden="true" />
                              ) : item.kind === 'modified' ? (
                                <PencilLine className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <MinusCircle className="h-3 w-3" aria-hidden="true" />
                              )}
                              {style.label}
                            </span>
                          </div>

                          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <div className="rounded bg-[#060D1F]/80 p-2 font-mono text-[11px] text-[#CBD5E1]">
                              <span className="mb-0.5 block text-[10px] text-[#94A3B8]">
                                v{fromSnap?.versionNumber} (Before)
                              </span>
                              {item.before ? item.before : <span className="text-[#94A3B8]">—</span>}
                            </div>
                            <div className="rounded bg-[#060D1F]/80 p-2 font-mono text-[11px] text-[#F1F5F9]">
                              <span className="mb-0.5 block text-[10px] text-[#94A3B8]">
                                v{toSnap?.versionNumber} (After)
                              </span>
                              {item.after ? item.after : <span className="text-[#94A3B8]">—</span>}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Restore Footer */}
                {fromSnap && (
                  <div className="mt-4 flex flex-col gap-2 border-t border-[#1E3A5F] pt-3.5 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={restoreNote}
                      onChange={(e) => setRestoreNote(e.target.value)}
                      placeholder={`Optional note for restoring v${fromSnap.versionNumber}...`}
                      maxLength={200}
                      className="flex-1 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        const note =
                          restoreNote.trim() ||
                          `Restored state from v${fromSnap.versionNumber}`;
                        setRestoreNote('');
                        onRestoreAsNewVersion(fromSnap, note);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      {isBusy
                        ? 'Restoring...'
                        : `Restore v${fromSnap.versionNumber} as New Version`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
