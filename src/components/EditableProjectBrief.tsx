import { FilePenLine, History, Link2, Lock, RotateCcw, Save } from 'lucide-react';
import type { SignoffStatus } from '../signoffStore';
import {
  BRIEF_FIELD_DEFINITIONS,
  isUnresolvedValue,
  type EditableBriefFields,
  type EditableBriefKey,
} from '../step3';

interface EditableProjectBriefProps {
  fields: EditableBriefFields;
  editedKeys: EditableBriefKey[];
  editCount: number;
  onFieldChange: (key: EditableBriefKey, value: string) => void;
  onResetToAnalyzed: () => void;
  activeVersionNumber?: number | null;
  isBriefLocked?: boolean;
  isPersistenceBusy?: boolean;
  onSaveSnapshot?: () => void;
  onOpenVersionHistory?: () => void;
  onSignOffLock?: () => void;
  signoffStatus?: SignoffStatus | 'draft';
  onOpenSignoffModal?: () => void;
}

const SIGNOFF_BADGE_MAP: Record<
  SignoffStatus | 'draft',
  { label: string; cls: string }
> = {
  draft: {
    label: 'Draft',
    cls: 'border-[#1E3A5F] bg-[#09142B] text-[#CBD5E1] hover:border-[#38BDF8]',
  },
  awaiting_client: {
    label: 'Awaiting Client',
    cls: 'border-[#38BDF8]/40 bg-[#1E3A5F]/55 text-[#38BDF8] hover:border-[#38BDF8]',
  },
  approved: {
    label: 'Approved',
    cls: 'border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399] hover:border-[#10B981]',
  },
  changes_requested: {
    label: 'Changes Requested',
    cls: 'border-[#F59E0B]/40 bg-[#78350F]/35 text-[#FCD34D] hover:border-[#F59E0B]',
  },
  revoked: {
    label: 'Revoked',
    cls: 'border-[#F43F5E]/40 bg-[#881337]/35 text-[#FDA4AF] hover:border-[#F43F5E]',
  },
};

export function EditableProjectBrief({
  fields,
  editedKeys,
  editCount,
  onFieldChange,
  onResetToAnalyzed,
  activeVersionNumber = null,
  isBriefLocked = false,
  isPersistenceBusy = false,
  onSaveSnapshot,
  onOpenVersionHistory,
  onSignOffLock,
  signoffStatus = 'draft',
  onOpenSignoffModal,
}: EditableProjectBriefProps) {
  const isEdited = editCount > 0;
  const signoffBadge = SIGNOFF_BADGE_MAP[signoffStatus];

  return (
    <section
      aria-label="Editable Project Brief"
      className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <FilePenLine className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[#F1F5F9]">
                Editable Project Brief
              </h3>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap tabular-nums ${
                  isEdited
                    ? 'border-[#38BDF8]/40 bg-[#1E3A5F]/55 text-[#38BDF8]'
                    : 'border-[#1E3A5F] bg-[#09142B] text-[#CBD5E1]'
                }`}
              >
                {isEdited
                  ? `Edited • ${editCount} change${editCount === 1 ? '' : 's'} applied`
                  : 'Original Draft'}
              </span>
              {activeVersionNumber !== null && (
                <span className="inline-flex items-center rounded-full border border-[#1E3A5F] bg-[#09142B] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#38BDF8] tabular-nums">
                  v{activeVersionNumber}
                </span>
              )}
              {isBriefLocked && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#10B981]/35 bg-[#064E3B]/40 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#34D399]">
                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                  Signed-Off
                </span>
              )}
              {onOpenSignoffModal && (
                <button
                  type="button"
                  onClick={onOpenSignoffModal}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors cursor-pointer ${signoffBadge.cls}`}
                >
                  <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                  {signoffBadge.label}
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Edit any field inline to update state and recalculate the Readiness Gate live. Unresolved fields remain{' '}
              <span className="font-mono text-[#FCD34D]">To be confirmed</span>.
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onSaveSnapshot && (
              <button
                type="button"
                disabled={isPersistenceBusy}
                onClick={onSaveSnapshot}
                title={isPersistenceBusy ? 'Saving snapshot…' : 'Save Snapshot'}
                aria-label={isPersistenceBusy ? 'Saving snapshot' : 'Save Snapshot'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#1D4ED8] text-white transition-colors hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            {onOpenVersionHistory && (
              <button
                type="button"
                onClick={onOpenVersionHistory}
                title="Version History & Diff"
                aria-label="Version History and Diff"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#1E3A5F] bg-[#09142B] text-[#38BDF8] transition-colors hover:border-[#38BDF8] hover:bg-[#1E3A5F]/55 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                <History className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            {onSignOffLock && (
              <button
                type="button"
                disabled={isPersistenceBusy}
                onClick={onSignOffLock}
                title={isBriefLocked ? 'Lock New Snapshot' : 'Sign-Off Lock'}
                aria-label={isBriefLocked ? 'Lock New Snapshot' : 'Sign-Off Lock'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#10B981]/35 bg-[#064E3B]/40 text-[#34D399] transition-colors hover:bg-[#064E3B]/60 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onResetToAnalyzed}
              disabled={!isEdited}
              title="Reset to Analyzed Draft"
              aria-label="Reset to Analyzed Draft"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#1E3A5F] bg-[#09142B] text-[#CBD5E1] transition-colors hover:border-[#38BDF8] hover:text-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {BRIEF_FIELD_DEFINITIONS.map((def) => {
          const val = fields[def.key];
          const unresolved = isUnresolvedValue(val);
          const fieldModified = editedKeys.includes(def.key);

          const borderClass = unresolved
            ? def.riskWhenUnresolved === 'critical'
              ? 'border-[#F43F5E]/65 focus:border-[#F43F5E] focus:ring-[#F43F5E]/30'
              : 'border-[#F59E0B]/40 focus:border-[#F59E0B] focus:ring-[#F59E0B]/30'
            : fieldModified
            ? 'border-[#38BDF8]/40 focus:border-[#38BDF8] focus:ring-[#38BDF8]'
            : 'border-[#10B981]/35 focus:border-[#10B981] focus:ring-[#10B981]/30';

          const textClass = unresolved ? 'text-[#FCD34D] font-mono' : 'text-[#F1F5F9]';

          return (
            <div
              key={def.key}
              className={def.multiline ? 'sm:col-span-2' : 'sm:col-span-1'}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor={`brief-field-${def.key}`}
                  className="text-xs font-semibold text-[#E2E8F0]"
                >
                  {def.label}
                </label>
                <span className="font-mono text-[10px] tabular-nums">
                  {unresolved ? (
                    <span
                      className={
                        def.riskWhenUnresolved === 'critical'
                          ? 'text-[#FDA4AF]'
                          : 'text-[#FCD34D]'
                      }
                    >
                      Needs input
                    </span>
                  ) : fieldModified ? (
                    <span className="text-[#38BDF8]">
                      Edited{def.editBonusPoints ? ` · up to +${def.editBonusPoints}` : ''}
                    </span>
                  ) : (
                    <span className="text-[#34D399]">Confirmed</span>
                  )}
                </span>
              </div>

              {def.multiline ? (
                <textarea
                  id={`brief-field-${def.key}`}
                  rows={2}
                  value={val}
                  onChange={(e) => onFieldChange(def.key, e.target.value)}
                  placeholder={def.placeholder}
                  className={`w-full resize-y rounded-lg border bg-[#09142B] px-3 py-2 text-xs leading-relaxed placeholder-[#64748B] focus:outline-none focus:ring-2 transition-colors ${borderClass} ${textClass}`}
                />
              ) : (
                <input
                  id={`brief-field-${def.key}`}
                  type="text"
                  value={val}
                  onChange={(e) => onFieldChange(def.key, e.target.value)}
                  placeholder={def.placeholder}
                  className={`w-full rounded-lg border bg-[#09142B] px-3 py-2 text-xs placeholder-[#64748B] focus:outline-none focus:ring-2 transition-colors ${borderClass} ${textClass}`}
                />
              )}

              <p className="mt-1 text-[11px] text-[#94A3B8]">{def.hint}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
