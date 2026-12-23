import { Lock, ShieldCheck } from 'lucide-react';

export function Header() {
  return (
    <header className="border-b border-[#1E3A5F] bg-[#060D1F]">
      <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          {/* Brand Mark */}
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#1E3A5F] bg-[#0F1D3D]"
              aria-hidden="true"
            >
              <svg
                width="26"
                height="26"
                viewBox="0 0 28 28"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M4.5 6L14 23L23.5 6"
                  stroke="#38BDF8"
                  strokeWidth="2.6"
                  strokeLinecap="square"
                  strokeLinejoin="miter"
                />
                <path
                  d="M9.5 6L14 14.5L18.5 6"
                  stroke="#2563EB"
                  strokeWidth="2"
                  strokeLinecap="square"
                  strokeLinejoin="miter"
                />
                <rect x="12.5" y="21.5" width="3" height="3" fill="#10B981" />
              </svg>
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight text-[#F1F5F9] leading-tight sm:text-2xl">
                Veronica
              </h1>
              <p className="text-xs font-medium text-[#94A3B8] sm:text-sm truncate">
                Evidence-Locked Requirements Verifier
              </p>
            </div>
          </div>

          {/* Requested Status Pills */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/35 bg-[#10B981]/10 px-3 py-1 font-mono text-xs font-medium text-[#34D399] whitespace-nowrap shrink-0 tabular-nums">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Assumptions: 0
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/35 bg-[#38BDF8]/10 px-3 py-1 text-xs font-medium text-[#38BDF8] whitespace-nowrap shrink-0">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Evidence-Locked
            </span>
            <span className="inline-flex items-center rounded-full border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1 text-xs font-medium text-[#CBD5E1] whitespace-nowrap shrink-0">
              Zero-Login MVP
            </span>
          </div>
        </div>
      </div>

      {/* Thesis Strip */}
      <div className="border-t border-[#1E3A5F]/80 bg-[#09142B]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6 lg:px-8">
          <p className="font-mono text-xs font-medium tracking-wide text-[#CBD5E1] sm:text-[13px]">
            <span>Language</span>
            <span className="mx-2 text-[#38BDF8]" aria-hidden="true">≠</span>
            <span>Intent</span>
            <span className="mx-2 text-[#38BDF8]" aria-hidden="true">≠</span>
            <span>Requirements</span>
            <span className="mx-2 text-[#38BDF8]" aria-hidden="true">≠</span>
            <span className="text-[#10B981]">Readiness</span>
          </p>
          <p className="text-xs text-[#94A3B8] whitespace-nowrap">
            Team Six Spartans · CodeWarriors India 2026
          </p>
        </div>
      </div>
    </header>
  );
}
