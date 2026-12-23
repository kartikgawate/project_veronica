import { FilePenLine, RotateCcw } from 'lucide-react';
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
}

export function EditableProjectBrief({
  fields,
  editedKeys,
  editCount,
  onFieldChange,
  onResetToAnalyzed,
}: EditableProjectBriefProps) {
  const isEdited = editCount > 0;

  return (
    <section
      aria-label="Editable Project Brief"
      className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <FilePenLine className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#F1F5F9]">
              Editable Project Brief
            </h3>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap tabular-nums ${
                isEdited
                  ? 'border-[#38BDF8]/45 bg-[#38BDF8]/15 text-[#7DD3FC]'
                  : 'border-[#1E3A5F] bg-[#09142B] text-[#CBD5E1]'
              }`}
            >
              {isEdited
                ? `Edited • ${editCount} change${editCount === 1 ? '' : 's'} applied`
                : 'Original Draft'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Edit any field inline to update state and recalculate the Readiness Gate live. Unresolved fields remain{' '}
            <span className="font-mono text-[#FCD34D]">To be confirmed</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={onResetToAnalyzed}
          disabled={!isEdited}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#38BDF8]/60 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset to Analyzed Draft
        </button>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {BRIEF_FIELD_DEFINITIONS.map((def) => {
          const val = fields[def.key];
          const unresolved = isUnresolvedValue(val);
          const fieldModified = editedKeys.includes(def.key);

          const borderClass = unresolved
            ? def.riskWhenUnresolved === 'critical'
              ? 'border-[#F43F5E]/65 focus:border-[#F43F5E] focus:ring-[#F43F5E]/30'
              : 'border-[#F59E0B]/60 focus:border-[#F59E0B] focus:ring-[#F59E0B]/30'
            : fieldModified
            ? 'border-[#38BDF8]/60 focus:border-[#38BDF8] focus:ring-[#38BDF8]/30'
            : 'border-[#10B981]/45 focus:border-[#10B981] focus:ring-[#10B981]/30';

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
                    <span className="text-[#7DD3FC]">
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

              <p className="mt-1 text-[11px] text-[#64748B]">{def.hint}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
