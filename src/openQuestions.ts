import type { ProjectIntelligenceResult } from './projectIntelligence';
import type { TriageSnapshot } from './triage';
import type { EditableDeliverable } from './step3';
import type { TripwireLogEntry } from './workspaceStore';

export interface UnifiedOpenQuestion {
  id: string;
  question: string;
  priority: string;
  whyItMatters?: string;
  options?: string[];
}

function normalizeQuestionKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019\u201C\u201D"'`.,?!:;()[\]{}\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function priorityRank(priority: string): number {
  const p = priority.toLowerCase();
  if (p.includes('critical') || p.includes('blocker') || p.includes('foundational')) return 0;
  if (p.includes('high') || p.includes('add-on') || p.includes('addon') || p.includes('flexible')) return 1;
  return 2;
}

/**
 * Single source of truth for open (unresolved) clarification questions shared across
 * Builder Email, PDF export, Print View, and Client Sign-Off.
 * Deduplicates normalized question text and excludes answered items.
 */
export function buildUnifiedOpenQuestions(params: {
  intelligence: ProjectIntelligenceResult | null;
  triage: TriageSnapshot | null;
  answers: Record<string, string>;
}): UnifiedOpenQuestion[] {
  const { intelligence, triage, answers } = params;
  const rawList: UnifiedOpenQuestion[] = [];

  if (intelligence && intelligence.questions.length > 0) {
    for (const q of intelligence.questions) {
      if (q.answer_status === 'answered' && q.user_answer?.trim()) continue;
      rawList.push({
        id: q.id,
        question: q.question_text.trim(),
        priority:
          q.priority === 'critical_blocker'
            ? 'Critical'
            : q.priority === 'addon_enhancement'
            ? 'Add-on'
            : 'Optional',
        whyItMatters: q.reason,
        options: q.options || [],
      });
    }
  } else if (triage) {
    for (const q of triage.questions) {
      if (answers[q.id]?.trim() || q.resolvedAnswer?.trim()) continue;
      rawList.push({
        id: q.id,
        question: q.question.trim(),
        priority: q.priority,
        whyItMatters: q.whyItMatters,
        options: q.quickOptions || [],
      });
    }
  }

  const seen = new Set<string>();
  const deduped: UnifiedOpenQuestion[] = [];
  for (const item of rawList) {
    if (!item.question) continue;
    const key = normalizeQuestionKey(item.question);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  deduped.sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority));
  return deduped;
}

/**
 * Separates original client-brief deliverables ("Core") from later unapproved
 * requests added via Tripwire or custom edits ("Requested later - not yet approved").
 */
export function splitDeliverablesCoreVsLater(
  deliverables: EditableDeliverable[],
  tripwireLogs: TripwireLogEntry[] = []
): {
  coreDeliverables: EditableDeliverable[];
  laterRequests: Array<{ statement: string; priority: string; status: string; origin: string }>;
} {
  const coreDeliverables: EditableDeliverable[] = [];
  const laterRequests: Array<{ statement: string; priority: string; status: string; origin: string }> = [];
  const seenLater = new Set<string>();

  for (const d of deliverables) {
    const isLater =
      d.id.startsWith('del-addon-') ||
      d.id.startsWith('del-custom-') ||
      (d.char_start === null &&
        /follow-up quote|user-added/i.test(d.evidence_quote || ''));
    if (isLater) {
      const key = d.statement.trim().toLowerCase();
      if (!seenLater.has(key)) {
        seenLater.add(key);
        laterRequests.push({
          statement: d.statement,
          priority: d.priority,
          status: 'Not yet approved',
          origin: d.evidence_quote || 'Follow-up request',
        });
      }
    } else {
      coreDeliverables.push(d);
    }
  }

  for (const log of tripwireLogs) {
    if (log.category === 'Clarification') continue;
    const key = log.clause.trim().toLowerCase();
    const alreadyPresent = laterRequests.some((l) =>
      l.statement.toLowerCase().includes(key) || l.origin.toLowerCase().includes(key)
    );
    if (!alreadyPresent && !seenLater.has(key)) {
      seenLater.add(key);
      laterRequests.push({
        statement: `${log.clause} (${log.category})`,
        priority: log.category === 'Contradiction' ? 'Conflict' : 'Add-on',
        status: 'Not yet approved',
        origin: `Follow-up (${log.category})`,
      });
    }
  }

  return { coreDeliverables, laterRequests };
}
