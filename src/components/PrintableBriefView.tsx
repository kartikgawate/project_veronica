import React from 'react';

export interface PrintableBriefData {
  projectTitle: string;
  projectType: string;
  detectedLanguage: string;
  readinessScore: number;
  readinessZone: 'BLOCKED' | 'CAUTION' | 'READY';
  redactedQuote: string;
  evidenceSpans: Array<{
    label: string;
    quote: string;
    char_start: number;
    char_end: number;
  }>;
  blockingItems: string[];
  confirmedItems: string[];
  unclearItems: string[];
  missingItems: string[];
  timeline?: string;
  budget?: string;
  deliverables: Array<{
    ears_type: string;
    priority: string;
    statement: string;
    status?: string;
    scopeTag?: 'Core' | 'Later';
  }>;
  laterRequests?: Array<{
    statement: string;
    priority: string;
    status?: string;
  }>;
  pendingQuestions: Array<{
    question: string;
    priority: string;
  }>;
  sha256Seal?: string | null;
  clientSignoffName?: string | null;
  clientSignoffTimestamp?: string | null;
}

interface PrintableBriefViewProps {
  data: PrintableBriefData;
}

export const PrintableBriefView: React.FC<PrintableBriefViewProps> = ({ data }) => {
  const zoneStyle =
    data.readinessZone === 'READY'
      ? 'border-emerald-600 text-emerald-700 bg-emerald-50'
      : data.readinessZone === 'CAUTION'
      ? 'border-amber-600 text-amber-700 bg-amber-50'
      : 'border-rose-600 text-rose-700 bg-rose-50';

  const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  return (
    <div className="print-only bg-white text-slate-900 p-2 leading-relaxed">
      {/* Executive Header */}
      <div className="print-avoid-break rounded-lg overflow-hidden border border-slate-300 mb-5">
        <div className="bg-[#0F1D3D] text-white px-6 py-4 flex items-center justify-between border-b-4 border-[#2563EB]">
          <div>
            <h1 className="text-xl font-bold tracking-wide">VERONICA</h1>
            <p className="text-xs text-blue-200 mt-0.5">
              Evidence-Locked Requirements Specification · Team Six Spartans
            </p>
          </div>
          <div className="text-right text-[11px] text-slate-200">
            <div>Generated: {generatedAt}</div>
            <div className="font-semibold text-sky-300 mt-0.5">
              Assumptions: 0 · PII-Redacted
            </div>
          </div>
        </div>

        <div className="bg-slate-50 px-6 py-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 break-words">
              {data.projectTitle}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Type: <span className="font-medium text-slate-800">{data.projectType}</span>
              {' · '}
              Language: <span className="font-medium text-slate-800">{data.detectedLanguage}</span>
            </p>
            {(data.timeline || data.budget) && (
              <p className="text-xs text-slate-700 mt-1">
                {data.timeline && (
                  <>
                    <span className="font-semibold text-slate-900">Timeline:</span> {data.timeline}
                  </>
                )}
                {data.timeline && data.budget && ' · '}
                {data.budget && (
                  <>
                    <span className="font-semibold text-slate-900">Budget:</span> {data.budget}
                  </>
                )}
              </p>
            )}
          </div>
          <div className={`shrink-0 rounded-md border-2 px-4 py-2 text-center ${zoneStyle}`}>
            <div className="text-lg font-bold tabular-nums leading-none">
              {Math.round(data.readinessScore)}/100
            </div>
            <div className="text-[10px] font-bold tracking-wider mt-1">
              {data.readinessZone}
            </div>
          </div>
        </div>
      </div>

      {/* Blocking Foundational Gaps */}
      {data.blockingItems.length > 0 && (
        <section className="print-avoid-break mb-4 rounded-md border border-rose-300 bg-rose-50 px-4 py-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-rose-800 mb-1.5">
            Blocking Foundational Gaps ({data.blockingItems.length})
          </h3>
          <ul className="list-disc list-inside space-y-0.5 text-xs text-rose-900">
            {data.blockingItems.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </section>
      )}

      {/* PII-Redacted Source Quote & Offsets */}
      <section className="print-avoid-break mb-5">
        <h3 className="text-sm font-bold text-slate-900 border-l-4 border-[#2563EB] pl-2.5 pb-1 border-b border-slate-200 mb-2">
          1. PII-Redacted Source Quote & Evidence Lock Offsets
        </h3>
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 whitespace-pre-wrap break-words">
          {data.redactedQuote || '(No quote provided)'}
        </div>
        {data.evidenceSpans.length > 0 && (
          <div className="mt-2 space-y-1">
            {data.evidenceSpans.map((sp, idx) => (
              <div key={idx} className="text-[11px] text-slate-700">
                <span className="font-mono font-semibold text-[#2563EB]">
                  [{sp.char_start}:{sp.char_end}]
                </span>{' '}
                <span className="font-semibold text-slate-900">{sp.label}:</span>{' '}
                <span>&ldquo;{sp.quote}&rdquo;</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Confirmed / Unclear / Missing Summary */}
      <section className="mb-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 border-l-4 border-[#2563EB] pl-2.5 pb-1 border-b border-slate-200">
          2. Confirmed / Unclear / Missing Summary
        </h3>
        <div className="grid grid-cols-1 gap-3">
          <div className="print-avoid-break">
            <h4 className="text-xs font-bold text-emerald-700 mb-1">
              Confirmed Requirements ({data.confirmedItems.length})
            </h4>
            {data.confirmedItems.length === 0 ? (
              <p className="text-xs italic text-slate-500">None recorded.</p>
            ) : (
              <ul className="list-disc list-inside text-xs text-slate-800 space-y-0.5">
                {data.confirmedItems.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="print-avoid-break">
            <h4 className="text-xs font-bold text-amber-700 mb-1">
              Unclear / Needs Clarification ({data.unclearItems.length})
            </h4>
            {data.unclearItems.length === 0 ? (
              <p className="text-xs italic text-slate-500">None recorded.</p>
            ) : (
              <ul className="list-disc list-inside text-xs text-slate-800 space-y-0.5">
                {data.unclearItems.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="print-avoid-break">
            <h4 className="text-xs font-bold text-rose-700 mb-1">
              Missing Decisions (To be confirmed) ({data.missingItems.length})
            </h4>
            {data.missingItems.length === 0 ? (
              <p className="text-xs italic text-slate-500">None recorded.</p>
            ) : (
              <ul className="list-disc list-inside text-xs text-slate-800 space-y-0.5">
                {data.missingItems.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* EARS Deliverables Checklist (Core Scope) */}
      <section className="mb-5">
        <h3 className="text-sm font-bold text-slate-900 border-l-4 border-[#2563EB] pl-2.5 pb-1 border-b border-slate-200 mb-2">
          3. Deliverables Checklist (Core Scope)
        </h3>
        {data.deliverables.filter((d) => d.scopeTag !== 'Later').length === 0 ? (
          <p className="text-xs italic text-slate-500">No core deliverable statements added yet.</p>
        ) : (
          <table className="w-full border-collapse text-xs border border-slate-300">
            <thead>
              <tr className="bg-[#0F1D3D] text-white text-left text-[11px]">
                <th className="py-1.5 px-2 w-20">Pattern</th>
                <th className="py-1.5 px-2 w-20">Priority</th>
                <th className="py-1.5 px-2 w-16">Scope</th>
                <th className="py-1.5 px-2">Deliverable Statement</th>
                <th className="py-1.5 px-2 w-20">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.deliverables
                .filter((d) => d.scopeTag !== 'Later')
                .map((d, idx) => (
                  <tr
                    key={idx}
                    className={`print-avoid-break border-t border-slate-200 ${
                      idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'
                    }`}
                  >
                    <td className="py-1.5 px-2 font-semibold text-[#2563EB] align-top">
                      {d.ears_type}
                    </td>
                    <td className="py-1.5 px-2 text-slate-700 align-top">{d.priority}</td>
                    <td className="py-1.5 px-2 font-semibold text-emerald-700 align-top">Core</td>
                    <td className="py-1.5 px-2 text-slate-900 align-top">{d.statement}</td>
                    <td className="py-1.5 px-2 text-slate-600 align-top">{d.status || 'pending'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Requested Later - Not Yet Approved */}
      {data.laterRequests && data.laterRequests.length > 0 && (
        <section className="print-avoid-break mb-5">
          <h3 className="text-sm font-bold text-slate-900 border-l-4 border-amber-500 pl-2.5 pb-1 border-b border-slate-200 mb-2">
            Requested later - not yet approved
          </h3>
          <ul className="list-disc list-inside space-y-1 text-xs text-slate-800">
            {data.laterRequests.map((item, idx) => (
              <li key={idx}>
                <span className="font-semibold text-amber-800">[{item.priority}]</span>{' '}
                {item.statement} —{' '}
                <span className="italic text-amber-700">{item.status || 'Not yet approved'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Open Clarification Questions */}
      {data.pendingQuestions.length > 0 && (
        <section className="print-avoid-break mb-5">
          <h3 className="text-sm font-bold text-slate-900 border-l-4 border-[#2563EB] pl-2.5 pb-1 border-b border-slate-200 mb-2">
            4. Open Clarification Questions
          </h3>
          <ol className="list-decimal list-inside space-y-1 text-xs text-slate-800">
            {data.pendingQuestions.map((q, idx) => (
              <li key={idx}>
                <span className="font-semibold text-slate-900">[{q.priority}]</span> {q.question}
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* SHA-256 Sign-Off Seal */}
      {data.sha256Seal && (
        <section className="print-avoid-break rounded-md border-2 border-emerald-600 bg-emerald-50 p-3.5 mt-4">
          <div className="text-xs font-bold text-emerald-800">
            SHA-256 Immutable Sign-Off Seal
            {data.clientSignoffName ? ` — Approved by ${data.clientSignoffName}` : ''}
          </div>
          <div className="font-mono text-[11px] text-emerald-900 break-all mt-1">
            {data.sha256Seal}
          </div>
          {data.clientSignoffTimestamp && (
            <div className="text-[10px] text-emerald-700 mt-1">
              Locked At: {data.clientSignoffTimestamp}
            </div>
          )}
        </section>
      )}

      <footer className="mt-6 pt-2 border-t border-slate-200 text-center text-[10px] text-slate-500">
        Veronica — Evidence-Locked Requirements Verifier · Team Six Spartans · Clarify. Align. Build.
      </footer>
    </div>
  );
};
