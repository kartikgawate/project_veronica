import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  FileSearch,
  FolderKanban,
  HelpCircle,
  MessageSquareText,
} from 'lucide-react';
import { SAMPLE_BRIEFS } from '../samples';
import type { SavedBriefMeta } from '../workspaceStore';

interface HomePageProps {
  savedBriefs: SavedBriefMeta[];
  onNavigate: (path: string) => void;
  onSelectSample: (sampleId: string) => void;
  onOpenSavedBrief: (brief: SavedBriefMeta) => void;
}

const TOOL_TILES = [
  {
    title: 'Verify Brief',
    subtitle: 'Check gaps, Simulator & Scope Tripwire',
    path: '/verify',
    icon: FileSearch,
    iconBg: 'bg-[#1E3A5F]/55 text-[#38BDF8]',
  },
  {
    title: 'Saved Briefs',
    subtitle: 'Open past work, versions & sign-offs',
    path: '/briefs',
    icon: FolderKanban,
    iconBg: 'bg-[#064E3B]/40 text-[#34D399]',
  },
  {
    title: 'Token Ledger',
    subtitle: 'Common requirements by industry',
    path: '/ledger',
    icon: Database,
    iconBg: 'bg-[#0C4A6E]/45 text-[#38BDF8]',
  },
  {
    title: 'Help Guide',
    subtitle: 'Simple tips & team escalation',
    path: '/guide',
    icon: HelpCircle,
    iconBg: 'bg-[#4C1D95]/35 text-[#C4B5FD]',
  },
] as const;

export function HomePage({
  savedBriefs,
  onNavigate,
  onSelectSample,
  onOpenSavedBrief,
}: HomePageProps) {
  const recentBriefs = savedBriefs.slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Main Welcome Banner (familiar bright blue card + high-contrast amber primary button) */}
      <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-[#1D4ED8] to-[#1E40AF] text-white shadow-sm">
        <div className="grid grid-cols-1 items-center gap-6 px-6 py-8 sm:px-8 lg:grid-cols-[1.35fr_0.65fr] lg:py-10">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#DBEAFE]">
              Zero login · Free to use · Works in English, Hinglish, Marathi &amp; more
            </p>
            <h2 className="mt-2 text-2xl font-bold leading-tight tracking-tight text-white sm:text-4xl">
              Check any client message before you start building
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#EFF6FF] sm:text-base">
              Paste a WhatsApp chat, email, or project note. Veronica highlights exact quotes,
              lists what is missing, writes clear follow-up questions, and gives you a ready-to-share PDF.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/verify')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#FACC15] px-5 py-2.5 text-sm font-bold text-[#0F172A] shadow-sm transition-colors hover:bg-[#F59E0B] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                Paste &amp; Verify Brief
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onSelectSample('detailed-brief')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
              >
                Try Sample Brief
              </button>
            </div>
          </div>

          <div className="hidden rounded-xl bg-white/10 p-5 backdrop-blur-xs lg:block">
            <p className="text-xs font-semibold text-[#DBEAFE]">Simple 3-Step Flow</p>
            <ol className="mt-3 space-y-3 text-sm text-white">
              <li className="flex items-start gap-2.5">
                <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-[#FACC15]" aria-hidden="true" />
                <span>Paste any rough client message or try a sample</span>
              </li>
              <li className="flex items-start gap-2.5">
                <FileSearch className="mt-0.5 h-4 w-4 shrink-0 text-[#FACC15]" aria-hidden="true" />
                <span>See confirmed items, unclear points &amp; questions</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FACC15]" aria-hidden="true" />
                <span>Download PDF or share a sign-off link</span>
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* Quick Tools Grid */}
      <section aria-label="Quick tools" className="rounded-2xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-[#F1F5F9]">Quick Tools</h3>
          <span className="text-xs font-medium text-[#94A3B8]">Tap any tool to open</span>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {TOOL_TILES.map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.path}
                type="button"
                onClick={() => onNavigate(tile.path)}
                className="group flex flex-col items-start rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-3.5 text-left transition-all hover:border-[#38BDF8] hover:bg-[#09142B] hover:shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                <div className={`mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl ${tile.iconBg}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-sm font-bold text-[#F1F5F9] group-hover:text-[#38BDF8]">
                  {tile.title}
                </span>
                <span className="mt-0.5 text-xs leading-snug text-[#94A3B8]">
                  {tile.subtitle}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Ready-to-Try Sample Briefs */}
      <section aria-label="Sample briefs" className="rounded-2xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-[#F1F5F9]">Try a Ready Example</h3>
            <p className="text-xs text-[#94A3B8]">One tap opens the verifier and checks it immediately</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/verify')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#38BDF8] hover:underline cursor-pointer whitespace-nowrap"
          >
            Write your own
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SAMPLE_BRIEFS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => onSelectSample(sample.id)}
              className="group flex h-full flex-col justify-between rounded-xl border border-[#1E3A5F] bg-[#09142B] p-4 text-left transition-all hover:border-[#38BDF8] hover:bg-[#1E3A5F]/55 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            >
              <div>
                <p className="text-xs font-semibold text-[#38BDF8]">{sample.hint}</p>
                <p className="mt-1 text-sm font-bold text-[#F1F5F9]">{sample.label}</p>
                <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-[#94A3B8]">
                  {sample.text}
                </p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#38BDF8]">
                Check now
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Saved Briefs */}
      <section aria-label="Recent saved briefs" className="rounded-2xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-[#F1F5F9]">Your Recent Briefs</h3>
          <button
            type="button"
            onClick={() => onNavigate('/briefs')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#38BDF8] hover:underline cursor-pointer whitespace-nowrap"
          >
            View all
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {recentBriefs.length === 0 ? (
          <div className="flex flex-col items-center justify-between gap-4 rounded-xl border border-dashed border-[#2B4C7E] bg-[#09142B] px-6 py-8 text-center sm:flex-row sm:text-left">
            <div>
              <p className="text-sm font-semibold text-[#F1F5F9]">No saved briefs yet</p>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Verify a client message and click Save to keep it here for later.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/verify')}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] cursor-pointer"
            >
              Start First Brief
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentBriefs.map((brief) => {
              const scoreColor =
                brief.zone === 'READY'
                  ? 'text-[#34D399]'
                  : brief.zone === 'CAUTION'
                  ? 'text-[#FCD34D]'
                  : 'text-[#FDA4AF]';
              return (
                <button
                  key={brief.briefId}
                  type="button"
                  onClick={() => onOpenSavedBrief(brief)}
                  className="flex h-full flex-col justify-between rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-4 text-left transition-all hover:border-[#38BDF8] hover:shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-[#94A3B8]">
                        {brief.projectType || 'Project Brief'}
                      </span>
                      <span className={`font-mono text-xs font-bold tabular-nums ${scoreColor}`}>
                        {brief.readinessScore}/100
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm font-bold text-[#F1F5F9]">
                      {brief.title}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {brief.zone}
                    </span>
                    <span className="font-semibold text-[#38BDF8]">Open →</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
