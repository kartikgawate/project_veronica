import { Code2, Copy, Download, Mail, MessageSquareText } from 'lucide-react';

interface StickyExportBarProps {
  formatMode: 'email' | 'whatsapp';
  readinessTotal: number;
  onCopyFullBrief: () => void;
  onCopyClientQuestions: () => void;
  onCopyEarsJson: () => void;
  onDownloadMarkdown: () => void;
  onOpenBuilderEmail: () => void;
}

export function StickyExportBar({
  formatMode,
  readinessTotal,
  onCopyFullBrief,
  onCopyClientQuestions,
  onCopyEarsJson,
  onDownloadMarkdown,
  onOpenBuilderEmail,
}: StickyExportBarProps) {
  return (
    <div
      role="region"
      aria-label="1-Click Copy and Export Bar"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#1E3A5F] bg-[#060D1F]/95 backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-6 lg:px-8">
        <p className="hidden font-mono text-xs text-[#94A3B8] md:block tabular-nums whitespace-nowrap">
          Export live spec · Readiness{' '}
          <span className="font-semibold text-[#F1F5F9]">{readinessTotal}/100</span>
        </p>

        <div className="flex w-full items-center gap-1.5 overflow-x-auto pb-0.5 sm:w-auto sm:gap-2 sm:overflow-visible sm:pb-0">
          <button
            type="button"
            onClick={onCopyFullBrief}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Copy Full Brief
          </button>

          <button
            type="button"
            onClick={onCopyClientQuestions}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#38BDF8]/60 hover:text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <MessageSquareText className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
            Copy Client Questions ({formatMode === 'email' ? 'Email' : 'WhatsApp'})
          </button>

          <button
            type="button"
            onClick={onCopyEarsJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#0F1D3D] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#38BDF8]/60 hover:text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <Code2 className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
            Copy EARS JSON
          </button>

          <button
            type="button"
            onClick={onDownloadMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#10B981]/45 bg-[#10B981]/15 px-3 py-1.5 text-xs font-semibold text-[#34D399] transition-colors hover:bg-[#10B981]/25 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download Brief (.md)
          </button>

          <button
            type="button"
            onClick={onOpenBuilderEmail}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/15 px-3 py-1.5 text-xs font-semibold text-[#7DD3FC] transition-colors hover:bg-[#38BDF8]/25 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            Deliver to Builder
          </button>
        </div>
      </div>
    </div>
  );
}
