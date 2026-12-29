import { useMemo } from 'react';
import { Check, Copy, Download, ChevronDown, ChevronUp } from 'lucide-react';
import { buildExportSpec } from '../analyzer';
import type { AnalysisResult } from '../types';

interface JsonExportPanelProps {
  analysis: AnalysisResult;
  answers: Record<string, string>;
  briefFields?: Record<string, string>;
  expanded: boolean;
  onToggleExpanded: () => void;
  copied: boolean;
  onCopyJson: (jsonText: string) => void;
  onDownloadJson: (jsonText: string) => void;
}

export function JsonExportPanel({
  analysis,
  answers,
  briefFields,
  expanded,
  onToggleExpanded,
  copied,
  onCopyJson,
  onDownloadJson,
}: JsonExportPanelProps) {
  const jsonText = useMemo(() => {
    const spec = buildExportSpec(analysis, answers, briefFields);
    return JSON.stringify(spec, null, 2);
  }, [analysis, answers, briefFields]);

  return (
    <section
      aria-label="Evidence-Locked JSON Specification Export"
      className="rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#F1F5F9]">
            Evidence-Locked JSON Spec
          </h3>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Includes exact offsets, EARS statements, TBC items, and Q&A resolutions (never raw PII).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onCopyJson(jsonText)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#38BDF8] hover:text-[#F1F5F9] whitespace-nowrap cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy JSON
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onDownloadJson(jsonText)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download JSON
          </button>

          <button
            type="button"
            onClick={onToggleExpanded}
            className="inline-flex items-center gap-1 rounded-lg border border-[#1E3A5F] bg-[#09142B] px-2.5 py-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:text-[#F1F5F9] whitespace-nowrap cursor-pointer"
          >
            {expanded ? (
              <>
                Hide
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                Inspect
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <pre className="mt-4 max-h-[380px] overflow-auto rounded-lg border border-[#1E3A5F] bg-[#09142B] p-4 font-mono text-xs leading-relaxed text-[#38BDF8]">
          <code>{jsonText}</code>
        </pre>
      )}
    </section>
  );
}
