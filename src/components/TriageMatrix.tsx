import { Grid3X3, RotateCcw } from 'lucide-react';
import type { TriageBucket, TriagePriority } from '../triage';

export interface MatrixFilter {
  priority: TriagePriority;
  bucket: TriageBucket;
}

interface TriageMatrixProps {
  matrixCounts: Record<TriagePriority, Record<TriageBucket, number>>;
  activeFilter: MatrixFilter | null;
  onSelectCell: (filter: MatrixFilter | null) => void;
}

const ROWS: TriagePriority[] = ['Critical', 'Add-on', 'Optional'];
const COLS: TriageBucket[] = ['Confirmed', 'Unclear', 'Missing'];

export function TriageMatrix({
  matrixCounts,
  activeFilter,
  onSelectCell,
}: TriageMatrixProps) {
  return (
    <section
      aria-label="Interactive Dual-Axis Triage 3x3 Matrix"
      className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Grid3X3 className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#F1F5F9]">
              Interactive Dual-Axis Triage Matrix (3×3)
            </h3>
          </div>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Click any cell to filter the Prioritized Client Questions below.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onSelectCell(null)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeFilter === null
              ? 'border-[#38BDF8]/60 bg-[#38BDF8]/15 text-[#7DD3FC]'
              : 'border-[#1E3A5F] bg-[#09142B] text-[#CBD5E1] hover:border-[#38BDF8]/60 hover:text-white'
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Show All
        </button>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[460px] border-separate border-spacing-2 text-left">
          <thead>
            <tr>
              <th className="w-[120px] px-2 py-1 text-xs font-medium text-[#94A3B8]">
                Priority \ Status
              </th>
              {COLS.map((col) => (
                <th
                  key={col}
                  className={`px-3 py-1 text-center text-xs font-semibold ${
                    col === 'Confirmed'
                      ? 'text-[#34D399]'
                      : col === 'Unclear'
                      ? 'text-[#FCD34D]'
                      : 'text-[#FDA4AF]'
                  }`}
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row}>
                <th
                  scope="row"
                  className={`px-2 py-2 text-xs font-semibold whitespace-nowrap ${
                    row === 'Critical'
                      ? 'text-[#FDA4AF]'
                      : row === 'Add-on'
                      ? 'text-[#FCD34D]'
                      : 'text-[#7DD3FC]'
                  }`}
                >
                  {row}
                </th>
                {COLS.map((col) => {
                  const count = matrixCounts[row][col];
                  const isActive =
                    activeFilter?.priority === row &&
                    activeFilter?.bucket === col;
                  const isCriticalUnclear =
                    row === 'Critical' && col === 'Unclear';
                  const isCriticalMissing =
                    row === 'Critical' && col === 'Missing';

                  let cellClasses =
                    'border-[#1E3A5F] bg-[#09142B] text-[#E2E8F0] hover:border-[#38BDF8]/60';
                  let subLabel = 'View items';

                  if (isCriticalUnclear) {
                    cellClasses =
                      'border-2 border-[#F59E0B] bg-[#F59E0B]/10 text-[#FCD34D] hover:bg-[#F59E0B]/20';
                    subLabel = 'High risk wording';
                  } else if (isCriticalMissing) {
                    cellClasses =
                      'border-2 border-[#F43F5E] bg-[#F43F5E]/10 text-[#FDA4AF] hover:bg-[#F43F5E]/20';
                    subLabel = 'Release blocker';
                  } else if (col === 'Confirmed') {
                    cellClasses =
                      'border border-[#10B981]/35 bg-[#10B981]/10 text-[#6EE7B7] hover:border-[#10B981]/70';
                    subLabel = 'Evidence locked';
                  } else if (col === 'Unclear') {
                    cellClasses =
                      'border border-[#F59E0B]/30 bg-[#09142B] text-[#FCD34D] hover:border-[#F59E0B]/60';
                    subLabel = 'Needs metric';
                  } else if (col === 'Missing') {
                    cellClasses =
                      'border border-[#F43F5E]/30 bg-[#09142B] text-[#FDA4AF] hover:border-[#F43F5E]/60';
                    subLabel = 'To be confirmed';
                  }

                  if (isActive) {
                    cellClasses += ' ring-2 ring-[#38BDF8]';
                  }

                  return (
                    <td key={`${row}-${col}`} className="p-0">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectCell(
                            isActive ? null : { priority: row, bucket: col }
                          )
                        }
                        className={`flex w-full flex-col items-center justify-center rounded-lg border px-3 py-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${cellClasses}`}
                      >
                        <span className="font-mono text-2xl font-bold leading-none tabular-nums">
                          {count}
                        </span>
                        <span className="mt-1.5 text-[11px] font-medium text-[#CBD5E1] opacity-90">
                          {subLabel}
                        </span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {activeFilter && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#CBD5E1]">
          <span>Filtered questions:</span>
          <span className="inline-flex items-center rounded-full border border-[#38BDF8]/50 bg-[#38BDF8]/15 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#7DD3FC]">
            {activeFilter.priority} × {activeFilter.bucket}
          </span>
        </div>
      )}
    </section>
  );
}
