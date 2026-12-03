import { REF_RE, RECORD_TYPES, type RecordType } from '@shared/assistant-tools';

import { formatDisplayDate } from '@cv/lib/dates';

export interface Citation {
  type: RecordType;
  id: string;
  label: string;
}

const REF_KEY = /(?:^|_)ref$/;
const REF_VALUE = new RegExp(`^(${RECORD_TYPES.join('|')}):([A-Za-z0-9_-]{1,64})$`);

const nice = (d: unknown): string | null =>
  typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d) ? formatDisplayDate(d.slice(0, 10)) : null;

/** Label for a chip, from the row that carried the ref. */
function labelFor(type: RecordType, row: Record<string, unknown>): string {
  const date = nice(
    row.date ?? row.at ?? row.start ?? row.from_visit_date ?? row.last_visit ?? row.follow_up_date,
  );
  switch (type) {
    case 'visit':
      return ['Visit', date, row.hospital ?? row.title ?? null].filter(Boolean).join(' · ');
    case 'medicine':
      return ['Medicine', row.name ?? row.medicine ?? row.title ?? null]
        .filter(Boolean)
        .join(' · ');
    case 'lab_value':
      return ['Lab', row.test ?? row.title ?? null, date].filter(Boolean).join(' · ');
    case 'vital':
      return ['Reading', date].filter(Boolean).join(' · ');
    case 'expense':
      return ['Expense', row.category ?? null, row.amount ?? null].filter(Boolean).join(' · ');
    case 'document':
      return ['Document', row.type ?? null].filter(Boolean).join(' · ');
  }
}

/** Every ref that appears in tool results, with a chip label. Only these may be cited. */
export function collectRefs(results: unknown[]): Map<string, Citation> {
  const out = new Map<string, Citation>();
  const walk = (node: unknown, parent: Record<string, unknown> | null) => {
    if (Array.isArray(node)) return node.forEach((n) => walk(n, parent));
    if (!node || typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      if (REF_KEY.test(k) && typeof v === 'string') {
        const m = REF_VALUE.exec(v);
        if (m && !out.has(v)) {
          const type = m[1] as RecordType;
          // A visit ref nested in another row (e.g. visit_ref) is labelled from that row's date.
          out.set(v, {
            type,
            id: m[2],
            label: labelFor(type, k === 'ref' ? obj : { ...obj, ...(parent ?? {}) }),
          });
        }
      } else if (v && typeof v === 'object') {
        walk(v, obj);
      }
    }
  };
  results.forEach((r) => walk(r, null));
  return out;
}

export interface CitedAnswer {
  /** Text with valid refs kept as [[type:id]] and invented ones removed. */
  text: string;
  citations: Citation[];
  /** True when the model cited something that was not in the tool results. */
  hadInvalid: boolean;
}

export function validateCitations(text: string, known: Map<string, Citation>): CitedAnswer {
  const citations: Citation[] = [];
  let hadInvalid = false;
  const cleaned = text.replace(REF_RE, (whole, type: string, id: string) => {
    const key = `${type}:${id}`;
    const c = known.get(key);
    if (!c) {
      hadInvalid = true;
      return '';
    }
    if (!citations.some((x) => x.type === c.type && x.id === c.id)) citations.push(c);
    return whole;
  });
  return {
    text: cleaned
      .replace(/[ \t]+([.,;:])/g, '$1')
      .replace(/[ \t]{2,}/g, ' ')
      .trim(),
    citations,
    hadInvalid,
  };
}

/** Text for display: refs become "[1]" style markers matching the chip order. */
export function displayText(text: string, citations: Citation[]): string {
  return text
    .replace(REF_RE, (_w, type: string, id: string) => {
      const i = citations.findIndex((c) => c.type === type && c.id === id);
      return i >= 0 ? `[${i + 1}]` : '';
    })
    .replace(/\s+\[(\d+)\]/g, ' [$1]');
}
