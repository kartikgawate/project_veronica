import { ArrowLeft, Compass, Database, FolderKanban, HelpCircle } from 'lucide-react';

interface NotFoundPageProps {
  path: string;
  onNavigate: (path: string) => void;
}

export function NotFoundPage({ path, onNavigate }: NotFoundPageProps) {
  return (
    <section
      aria-label="Page not found"
      className="mx-auto my-10 max-w-xl rounded-2xl border border-[#1E3A5F] bg-[#0F1D3D] p-8 text-center shadow-sm"
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#1E3A5F]/55 text-[#38BDF8]">
        <Compass className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="mt-4 text-xs font-semibold text-[#38BDF8]">
        404 · Page Not Found
      </p>
      <h2 className="mt-2 text-2xl font-bold text-[#F1F5F9]">
        We couldn&apos;t find that page
      </h2>
      <p className="mt-2 text-sm text-[#94A3B8]">
        No Veronica page is mapped to{' '}
        <span className="rounded bg-[#09142B] px-1.5 py-0.5 font-mono text-xs text-[#F1F5F9]">
          {path}
        </span>
        .
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Home
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/verify')}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#FACC15] px-4 py-2 text-xs font-bold text-[#0F172A] transition-colors hover:bg-[#F59E0B] cursor-pointer"
        >
          Verify Brief
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/briefs')}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#38BDF8] hover:text-[#38BDF8] cursor-pointer"
        >
          <FolderKanban className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
          Saved Briefs
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/ledger')}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#38BDF8] hover:text-[#38BDF8] cursor-pointer"
        >
          <Database className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
          Token Ledger
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/guide')}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#38BDF8] hover:text-[#38BDF8] cursor-pointer"
        >
          <HelpCircle className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
          Guide
        </button>
      </div>
    </section>
  );
}
