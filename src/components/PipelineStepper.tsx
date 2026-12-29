import { Check, Circle, Loader2 } from 'lucide-react';

interface PipelineStepperProps {
  /** 0 = idle, 1..4 = active stage running, 5 = all complete */
  stageProgress: number;
}

const STAGES = [
  { num: 1, title: 'Language Understanding', desc: 'EN / Hinglish / Marathi' },
  { num: 2, title: 'Intent Detection', desc: 'Domain & goal evidence' },
  { num: 3, title: 'Requirement Extraction', desc: 'EARS + char offsets' },
  { num: 4, title: 'Clarification Intelligence', desc: 'Vague flags & Q&A' },
];

export function PipelineStepper({ stageProgress }: PipelineStepperProps) {
  return (
    <div
      aria-label="Four-stage verification pipeline"
      className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-4 sm:p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[#F1F5F9]">
          Verification Pipeline
        </h2>
        <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
          {stageProgress === 0
            ? 'Ready'
            : stageProgress >= 5
            ? '4 / 4 complete'
            : `Stage ${stageProgress} / 4`}
        </span>
      </div>

      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {STAGES.map((stage) => {
          const isDone = stageProgress > stage.num || stageProgress >= 5;
          const isActive = stageProgress === stage.num && stageProgress < 5;

          return (
            <li
              key={stage.num}
              className={`flex items-start gap-2.5 rounded-lg px-3 py-2.5 transition-colors ${
                isDone
                  ? 'bg-[#064E3B]/40'
                  : isActive
                  ? 'bg-[#1E3A5F]/55'
                  : 'bg-[#09142B]'
              }`}
            >
              <span className="mt-0.5 shrink-0">
                {isDone ? (
                  <Check className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
                ) : isActive ? (
                  <Loader2
                    className="h-4 w-4 animate-spin text-[#38BDF8]"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <p
                  className={`text-xs font-semibold leading-snug ${
                    isDone
                      ? 'text-[#34D399]'
                      : isActive
                      ? 'text-[#38BDF8]'
                      : 'text-[#CBD5E1]'
                  }`}
                >
                  {stage.num}. {stage.title}
                </p>
                <p className="mt-0.5 text-[11px] text-[#94A3B8] truncate">
                  {stage.desc}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
