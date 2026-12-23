import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Code2,
  ListChecks,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import type { EarsPattern } from '../types';
import {
  buildPydanticDeliverablesSchema,
  type EditableDeliverable,
} from '../step3';
import type { TriagePriority } from '../triage';

interface DeliverablesChecklistProps {
  deliverables: EditableDeliverable[];
  readinessScore: number;
  onToggleComplete: (id: string) => void;
  onUpdateDeliverable: (
    id: string,
    patch: Partial<Pick<EditableDeliverable, 'statement' | 'ears_type' | 'priority'>>
  ) => void;
  onDeleteDeliverable: (id: string) => void;
  onAddDeliverable: () => void;
  onSelectOffsetSpan: (spanId: string) => void;
}

const EARS_OPTIONS: EarsPattern[] = ['SHALL', 'WHEN', 'WHILE', 'IF-THEN', 'WHERE'];
const PRIORITY_OPTIONS: TriagePriority[] = ['Critical', 'Add-on', 'Optional'];

const EARS_BADGE_STYLE: Record<EarsPattern, string> = {
  SHALL: 'border-[#2563EB]/60 bg-[#2563EB]/20 text-[#93C5FD]',
  WHEN: 'border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#7DD3FC]',
  WHILE: 'border-[#10B981]/50 bg-[#10B981]/15 text-[#6EE7B7]',
  'IF-THEN': 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#FCD34D]',
  WHERE: 'border-[#818CF8]/50 bg-[#6366F1]/20 text-[#C7D2FE]',
};

const PRIORITY_STYLE: Record<TriagePriority, string> = {
  Critical: 'text-[#FDA4AF]',
  'Add-on': 'text-[#FCD34D]',
  Optional: 'text-[#7DD3FC]',
};

export function DeliverablesChecklist({
  deliverables,
  readinessScore,
  onToggleComplete,
  onUpdateDeliverable,
  onDeleteDeliverable,
  onAddDeliverable,
  onSelectOffsetSpan,
}: DeliverablesChecklistProps) {
  const [view, setView] = useState<'checklist' | 'json'>('checklist');

  const completedCount = deliverables.filter(
    (d) => d.status === 'completed'
  ).length;

  const schemaJson = useMemo(() => {
    const records = buildPydanticDeliverablesSchema(deliverables, readinessScore);
    return JSON.stringify(records, null, 2);
  }, [deliverables, readinessScore]);

  return (
    <section
      aria-label="Deliverables Checklist EARS Syntax"
      className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <ListChecks className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#F1F5F9]">
              Deliverables Checklist (EARS Syntax)
            </h3>
            <span className="inline-flex items-center rounded-full border border-[#10B981]/40 bg-[#10B981]/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#34D399] tabular-nums whitespace-nowrap">
              {completedCount}/{deliverables.length} completed
            </span>
          </div>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Verify, edit wording, adjust EARS pattern or priority, and inspect the live Pydantic JSON schema.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented Toggle */}
          <div className="inline-flex items-center rounded-lg border border-[#1E3A5F] bg-[#09142B] p-0.5">
            <button
              type="button"
              onClick={() => setView('checklist')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'checklist'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
              Checklist View
            </button>
            <button
              type="button"
              onClick={() => setView('json')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'json'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              Pydantic JSON Schema View
            </button>
          </div>

          <button
            type="button"
            onClick={onAddDeliverable}
            className="inline-flex items-center gap-1 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#060D1F] transition-colors hover:bg-[#34D399] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Deliverable
          </button>
        </div>
      </div>

      {view === 'checklist' ? (
        <ul className="mt-4 space-y-2.5">
          {deliverables.length === 0 ? (
            <li className="rounded-lg bg-[#09142B] p-4 text-xs text-[#94A3B8]">
              No deliverables yet. Click{' '}
              <strong className="text-[#E2E8F0]">+ Add Deliverable</strong> to add an EARS requirement.
            </li>
          ) : (
            deliverables.map((item) => {
              const isDone = item.status === 'completed';
              const hasOffset = item.char_start !== null && item.char_end !== null;
              const rawHighlightId = item.id.replace(/^del-/, '');

              return (
                <li
                  key={item.id}
                  className={`rounded-lg border p-3.5 transition-colors ${
                    isDone
                      ? 'border-[#10B981]/40 bg-[#10B981]/5'
                      : 'border-[#1E3A5F] bg-[#09142B]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Check / Uncheck */}
                      <button
                        type="button"
                        onClick={() => onToggleComplete(item.id)}
                        aria-label={
                          isDone
                            ? `Mark ${item.id} incomplete`
                            : `Mark ${item.id} completed`
                        }
                        className="text-[#CBD5E1] hover:text-[#10B981] cursor-pointer shrink-0"
                      >
                        {isDone ? (
                          <CheckSquare className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                        ) : (
                          <Square className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
                        )}
                      </button>

                      {/* Color-coded EARS Badge Dropdown */}
                      <select
                        aria-label={`EARS type for ${item.id}`}
                        value={item.ears_type}
                        onChange={(e) =>
                          onUpdateDeliverable(item.id, {
                            ears_type: e.target.value as EarsPattern,
                          })
                        }
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-[#38BDF8] cursor-pointer ${EARS_BADGE_STYLE[item.ears_type]}`}
                      >
                        {EARS_OPTIONS.map((opt) => (
                          <option
                            key={opt}
                            value={opt}
                            className="bg-[#0F1D3D] text-[#F1F5F9]"
                          >
                            {opt}
                          </option>
                        ))}
                      </select>

                      {/* Priority Dropdown */}
                      <select
                        aria-label={`Priority for ${item.id}`}
                        value={item.priority}
                        onChange={(e) =>
                          onUpdateDeliverable(item.id, {
                            priority: e.target.value as TriagePriority,
                          })
                        }
                        className={`rounded border border-[#1E3A5F] bg-[#0F1D3D] px-2 py-0.5 text-[11px] font-medium focus:outline-none focus:ring-2 focus:ring-[#38BDF8] cursor-pointer ${PRIORITY_STYLE[item.priority]}`}
                      >
                        {PRIORITY_OPTIONS.map((opt) => (
                          <option
                            key={opt}
                            value={opt}
                            className="bg-[#0F1D3D] text-[#F1F5F9]"
                          >
                            {opt}
                          </option>
                        ))}
                      </select>

                      {/* Offset or User-added label */}
                      {hasOffset ? (
                        <button
                          type="button"
                          onClick={() => onSelectOffsetSpan(rawHighlightId)}
                          className="font-mono text-[10px] text-[#38BDF8] underline decoration-[#38BDF8]/40 underline-offset-2 tabular-nums hover:text-white cursor-pointer"
                        >
                          [{item.char_start}:{item.char_end}]
                        </button>
                      ) : (
                        <span className="font-mono text-[10px] text-[#94A3B8]">
                          User-added
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteDeliverable(item.id)}
                      aria-label={`Delete deliverable ${item.id}`}
                      className="rounded p-1 text-[#64748B] transition-colors hover:bg-[#F43F5E]/15 hover:text-[#FDA4AF] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Inline Editable Statement */}
                  <textarea
                    rows={2}
                    value={item.statement}
                    onChange={(e) =>
                      onUpdateDeliverable(item.id, {
                        statement: e.target.value,
                      })
                    }
                    aria-label={`Statement for ${item.id}`}
                    className={`mt-2.5 w-full resize-y rounded-md border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-2 text-xs leading-relaxed focus:border-[#38BDF8] focus:outline-none ${
                      isDone
                        ? 'text-[#94A3B8] line-through'
                        : 'text-[#F1F5F9]'
                    }`}
                  />

                  <p className="mt-1 font-mono text-[10px] text-[#94A3B8]">
                    Evidence: “{item.evidence_quote}”
                  </p>
                </li>
              );
            })
          )}
        </ul>
      ) : (
        <div className="mt-4">
          <p className="mb-2 text-[11px] text-[#94A3B8]">
            Live schema reflecting edits, status toggles, EARS types, priorities, and current Readiness score (<span className="font-mono text-[#34D399] tabular-nums">{readinessScore}/100</span>).
          </p>
          <pre className="max-h-[420px] overflow-auto rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4 font-mono text-xs leading-relaxed text-[#7DD3FC]">
            <code>{schemaJson}</code>
          </pre>
        </div>
      )}
    </section>
  );
}
