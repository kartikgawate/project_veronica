import { AlertTriangle, CheckCircle2, OctagonAlert } from 'lucide-react';
import type { ReadinessResult } from '../types';

interface ReadinessGateProps {
  readiness: ReadinessResult;
  aiRecommendedStatus?: 'BLOCKED' | 'CAUTION' | 'READY';
  blockingFoundationalNames?: string[];
}

const ZONE_META = {
  BLOCKED: {
    color: '#F43F5E',
    textClass: 'text-[#FDA4AF]',
    barClass: 'bg-[#F43F5E]',
    bgClass: 'bg-[#881337]/35 border-[#F43F5E]/40',
    shortLabel: 'BLOCKED',
    Icon: OctagonAlert,
  },
  CAUTION: {
    color: '#F59E0B',
    textClass: 'text-[#FCD34D]',
    barClass: 'bg-[#F59E0B]',
    bgClass: 'bg-[#78350F]/35 border-[#F59E0B]/40',
    shortLabel: 'CAUTION',
    Icon: AlertTriangle,
  },
  READY: {
    color: '#10B981',
    textClass: 'text-[#34D399]',
    barClass: 'bg-[#10B981]',
    bgClass: 'bg-[#064E3B]/40 border-[#10B981]/35',
    shortLabel: 'READY',
    Icon: CheckCircle2,
  },
} as const;

export function ReadinessGate({
  readiness,
  aiRecommendedStatus,
  blockingFoundationalNames = [],
}: ReadinessGateProps) {
  const zone = ZONE_META[readiness.zone];
  const ZoneIcon = zone.Icon;

  // Semi-circular SVG arc gauge
  const radius = 56;
  const circumference = Math.PI * radius;
  const progress = Math.max(0, Math.min(100, readiness.total)) / 100;
  const dashOffset = circumference * (1 - progress);
  const delta = readiness.total - readiness.baseTotal;

  return (
    <section
      aria-label="Readiness Gate Score"
      className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        {/* Gauge + Headline */}
        <div className="flex items-center gap-5">
          <div className="relative h-[88px] w-[140px] shrink-0">
            <svg
              viewBox="0 0 140 84"
              className="h-full w-full overflow-visible"
              aria-hidden="true"
            >
              {/* Track */}
              <path
                d="M 14 74 A 56 56 0 0 1 126 74"
                fill="none"
                stroke="#1E3A5F"
                strokeWidth="12"
                strokeLinecap="round"
              />
              {/* Progress */}
              <path
                d="M 14 74 A 56 56 0 0 1 126 74"
                fill="none"
                stroke={zone.color}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                style={{ transition: 'stroke-dashoffset 450ms cubic-bezier(0.16, 1, 0.3, 1), stroke 250ms ease' }}
              />
            </svg>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center">
              <span className="font-mono text-3xl font-bold leading-none text-[#F1F5F9] tabular-nums">
                {readiness.total}
              </span>
              <span className="mt-1 font-mono text-[11px] text-[#94A3B8] tabular-nums">
                / 100
              </span>
            </div>
          </div>

          <div className="min-w-0">
            <p className="text-xs font-medium text-[#94A3B8]">
              Readiness Gate
            </p>
            <div
              className={`mt-1.5 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${zone.bgClass} ${zone.textClass}`}
            >
              <ZoneIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{readiness.gateLabel}</span>
            </div>
            <p className="mt-2 text-xs text-[#94A3B8] tabular-nums">
              Base brief evidence: <strong className="font-mono text-[#CBD5E1]">{readiness.baseTotal}</strong>
              {delta > 0 && (
                <>
                  {' '}· From clarified answers:{' '}
                  <strong className="font-mono text-[#34D399]">+{delta}</strong>
                </>
              )}
              {aiRecommendedStatus && (
                <>
                  {' '}· AI Recommended:{' '}
                  <strong className={`font-mono ${ZONE_META[aiRecommendedStatus].textClass}`}>
                    {aiRecommendedStatus}
                  </strong>
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Hard Blocker Warning when unresolved Foundational items block READY */}
      {blockingFoundationalNames.length > 0 && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-lg border border-[#F43F5E]/40 bg-[#881337]/35 px-3.5 py-2.5 text-xs text-[#FDA4AF]"
        >
          <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <span className="font-semibold">Hard Blocker Rule:</span>{' '}
            READY status is locked until these Foundational requirement(s) are confirmed:{' '}
            <span className="text-[#F1F5F9]">
              {blockingFoundationalNames.join(', ')}
            </span>
          </div>
        </div>
      )}

      {/* Horizontal Zone Bar with Markers */}
      <div className="mt-5">
        <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#09142B]">
          <div
            className={`h-full rounded-full transition-all duration-500 ${zone.barClass}`}
            style={{ width: `${Math.max(2, readiness.total)}%` }}
          />
          <span
            className="absolute inset-y-0 w-px bg-[#060D1F]"
            style={{ left: '60%' }}
            aria-hidden="true"
          />
          <span
            className="absolute inset-y-0 w-px bg-[#060D1F]"
            style={{ left: '80%' }}
            aria-hidden="true"
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-[#94A3B8] tabular-nums">
          <span>0</span>
          <span>60 Caution</span>
          <span>80 Ready</span>
          <span>100</span>
        </div>
      </div>

      {/* 6 Real Weighted Dimensions */}
      <div className="mt-5 grid grid-cols-1 gap-x-6 gap-y-3 border-t border-[#1E3A5F] pt-5 sm:grid-cols-2">
        {readiness.breakdown.map((item) => {
          const pct = Math.round((item.score / item.max) * 100);
          const itemBarColor =
            pct >= 80
              ? 'bg-[#10B981]'
              : pct >= 50
              ? 'bg-[#F59E0B]'
              : 'bg-[#F43F5E]';

          return (
            <div key={item.key} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#E2E8F0]">{item.label}</span>
                <span className="font-mono text-[#CBD5E1] tabular-nums whitespace-nowrap">
                  {item.score}/{item.max}
                  {item.bonusFromAnswers > 0 && (
                    <span className="ml-1 text-[#34D399]">
                      (+{item.bonusFromAnswers})
                    </span>
                  )}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#09142B]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${itemBarColor}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-[11px] leading-snug text-[#94A3B8] break-words" title={item.evidenceNote}>
                {item.evidenceNote}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
