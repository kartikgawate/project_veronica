import {
  Code2,
  Copy,
  Download,
  FileText,
  Link2,
  Loader2,
  Mail,
  MessageSquareText,
  Printer,
  Send,
} from 'lucide-react';

interface StickyExportBarProps {
  formatMode: 'email' | 'whatsapp';
  readinessTotal: number;
  pdfBusy?: boolean;
  onCopyFullBrief: () => void;
  onCopyClientQuestions: () => void;
  onCopyEarsJson: () => void;
  onDownloadMarkdown: () => void;
  onDownloadPdf?: () => void;
  onPrintMultilingualPdf?: () => void;
  onOpenSendToTools?: () => void;
  onOpenBuilderEmail: () => void;
  onOpenSignoffModal?: () => void;
}

interface IconActionItem {
  id: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className: string;
  icon: React.ReactNode;
}

export function StickyExportBar({
  formatMode,
  readinessTotal,
  pdfBusy = false,
  onCopyFullBrief,
  onCopyClientQuestions,
  onCopyEarsJson,
  onDownloadMarkdown,
  onDownloadPdf,
  onPrintMultilingualPdf,
  onOpenSendToTools,
  onOpenBuilderEmail,
  onOpenSignoffModal,
}: StickyExportBarProps) {
  const actions: IconActionItem[] = [
    {
      id: 'copy-brief',
      label: 'Copy Full Brief',
      onClick: onCopyFullBrief,
      className:
        'bg-[#2563EB] text-white border-[#2563EB] hover:bg-[#1E40AF]',
      icon: <Copy className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'copy-questions',
      label: `Copy Questions (${formatMode === 'email' ? 'Email' : 'WhatsApp'})`,
      onClick: onCopyClientQuestions,
      className:
        'bg-[#0F1D3D] text-[#38BDF8] border-[#1E3A5F] hover:border-[#38BDF8] hover:bg-[#1E3A5F]/55',
      icon: <MessageSquareText className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'copy-json',
      label: 'Copy EARS JSON',
      onClick: onCopyEarsJson,
      className:
        'bg-[#0F1D3D] text-[#34D399] border-[#1E3A5F] hover:border-[#10B981] hover:bg-[#064E3B]/40',
      icon: <Code2 className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'download-md',
      label: 'Download Brief (.md)',
      onClick: onDownloadMarkdown,
      className:
        'bg-[#0F1D3D] text-[#34D399] border-[#1E3A5F] hover:border-[#10B981] hover:bg-[#064E3B]/40',
      icon: <Download className="h-4 w-4" aria-hidden="true" />,
    },
    ...(onDownloadPdf
      ? [
          {
            id: 'download-pdf',
            label: pdfBusy ? 'Generating PDF…' : 'Download PDF',
            onClick: onDownloadPdf,
            disabled: pdfBusy,
            className:
              'bg-[#0F1D3D] text-[#38BDF8] border-[#1E3A5F] hover:border-[#38BDF8] hover:bg-[#1E3A5F]/55',
            icon: pdfBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileText className="h-4 w-4" aria-hidden="true" />
            ),
          },
        ]
      : []),
    ...(onPrintMultilingualPdf
      ? [
          {
            id: 'print-pdf',
            label: 'Print / Multilingual PDF',
            onClick: onPrintMultilingualPdf,
            className:
              'bg-[#0F1D3D] text-[#CBD5E1] border-[#1E3A5F] hover:border-[#38BDF8] hover:text-[#38BDF8] hover:bg-[#1E3A5F]/55',
            icon: <Printer className="h-4 w-4" aria-hidden="true" />,
          },
        ]
      : []),
    ...(onOpenSignoffModal
      ? [
          {
            id: 'signoff',
            label: 'Share Sign-Off Link',
            onClick: onOpenSignoffModal,
            className:
              'bg-[#0F1D3D] text-[#34D399] border-[#1E3A5F] hover:border-[#10B981] hover:bg-[#064E3B]/40',
            icon: <Link2 className="h-4 w-4" aria-hidden="true" />,
          },
        ]
      : []),
    ...(onOpenSendToTools
      ? [
          {
            id: 'send-tools',
            label: 'Send to Tools (Jira, Trello, Notion, WhatsApp)',
            onClick: onOpenSendToTools,
            className:
              'bg-[#0F1D3D] text-[#FCD34D] border-[#1E3A5F] hover:border-[#F59E0B] hover:bg-[#78350F]/35',
            icon: <Send className="h-4 w-4" aria-hidden="true" />,
          },
        ]
      : []),
    {
      id: 'email-builder',
      label: 'Email to Builder',
      onClick: onOpenBuilderEmail,
      className:
        'bg-[#0F1D3D] text-[#38BDF8] border-[#1E3A5F] hover:border-[#38BDF8] hover:bg-[#1E3A5F]/55',
      icon: <Mail className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  return (
    <div
      role="region"
      aria-label="Quick Export Bar"
      className="no-print fixed inset-x-0 bottom-[57px] z-30 border-t border-[#1E3A5F] bg-[#09142B]/95 shadow-[0_-2px_10px_rgba(15,23,42,0.06)] backdrop-blur-sm md:bottom-0"
    >
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-3 py-2 sm:px-6 lg:px-8">
        <span
          className="shrink-0 font-mono text-xs font-bold text-[#F1F5F9] tabular-nums whitespace-nowrap"
          title={`Current Readiness Score: ${readinessTotal}/100`}
        >
          {readinessTotal}
          <span className="font-medium text-[#94A3B8]">/100</span>
        </span>

        <div className="flex items-center gap-1.5 overflow-x-auto sm:gap-2">
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              onClick={action.onClick}
              disabled={action.disabled}
              title={action.label}
              aria-label={action.label}
              className={`group relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] sm:h-10 sm:w-10 ${action.className}`}
            >
              {action.icon}
              <span className="sr-only">{action.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
