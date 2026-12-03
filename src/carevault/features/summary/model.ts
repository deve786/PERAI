/** Doctor summary: data shape, HTML builder and QR text. Pure functions (tested). */

export interface SummaryOptions {
  personal: boolean;
  allergies: boolean;
  medicines: boolean;
  visits: boolean;
  visitCount: 5 | 10;
  abnormalLabs: boolean;
  labTrends: boolean;
  /** Lab test keys (catalog code or raw key) to chart. */
  trendKeys: string[];
  vitals: boolean;
  notes: boolean;
  questions: boolean;
  /** Off by default: phone and address are left out. */
  includeContact: boolean;
}

export const DEFAULT_SUMMARY_OPTIONS: SummaryOptions = {
  personal: true,
  allergies: true,
  medicines: true,
  visits: true,
  visitCount: 5,
  abnormalLabs: true,
  labTrends: true,
  trendKeys: [],
  vitals: true,
  notes: true,
  questions: true,
  includeContact: false,
};

export interface SummaryData {
  generatedOn: string;
  profile: {
    name: string;
    age: number | null;
    sex: string | null;
    bloodGroup: string | null;
    allergies: string | null;
    conditions: string | null;
    phone: string | null;
  };
  medicines: {
    name: string;
    strength: string | null;
    pattern: string | null;
    food: string | null;
    since: string | null;
    sos: boolean;
  }[];
  visits: {
    date: string;
    hospital: string | null;
    doctor: string | null;
    department: string | null;
    diagnosis: string | null;
  }[];
  abnormalLabs: { date: string; test: string; value: string; range: string | null; flag: string }[];
  trends: { name: string; unit: string | null; points: { date: string; value: number }[] }[];
  vitals: { label: string; latest: string; average: string | null }[];
  notes: string;
  questions: string[];
}

const esc = (s: string | number | null | undefined): string =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );

/** Small inline SVG trend line (renders in the PDF without images). */
export function sparklineSvg(values: number[], w = 120, h = 28): string {
  if (values.length < 2) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values
    .map(
      (v, i) =>
        `${((i / (values.length - 1)) * (w - 4) + 2).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`,
    )
    .join(' ');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><polyline points="${pts}" fill="none" stroke="#000" stroke-width="1.5"/></svg>`;
}

function section(title: string, body: string): string {
  return `<h2>${esc(title)}</h2>${body}`;
}

function table(head: string[], rows: string[][]): string {
  if (rows.length === 0) return '<p class="muted">None recorded.</p>';
  return `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
}

/** A4, black-and-white friendly HTML for expo-print. */
export function buildSummaryHtml(d: SummaryData, o: SummaryOptions): string {
  const p = d.profile;
  const parts: string[] = [];
  const meta = [
    p.age !== null ? `${p.age} y` : null,
    p.sex,
    p.bloodGroup ? `Blood group ${p.bloodGroup}` : null,
    o.includeContact && p.phone ? `Phone ${p.phone}` : null,
  ].filter(Boolean);

  parts.push(
    `<header><h1>${esc(o.personal ? p.name : 'Patient summary')}</h1><div>${esc(meta.join(' · '))}</div><div class="muted">Generated ${esc(d.generatedOn)}</div></header>`,
  );

  if (o.allergies) {
    parts.push(
      section(
        'Allergies & conditions',
        `<p><b>Allergies:</b> ${esc(p.allergies || 'None recorded')}</p><p><b>Conditions:</b> ${esc(p.conditions || 'None recorded')}</p>`,
      ),
    );
  }
  if (o.medicines) {
    parts.push(
      section(
        'Current medicines',
        table(
          ['Medicine', 'Strength', 'How taken', 'Since'],
          d.medicines.map((m) => [
            esc(m.name),
            esc(m.strength ?? ''),
            esc([m.sos ? 'As needed' : m.pattern, m.food].filter(Boolean).join(', ')),
            esc(m.since ?? ''),
          ]),
        ),
      ),
    );
  }
  if (o.visits) {
    parts.push(
      section(
        `Recent visits (last ${o.visitCount})`,
        table(
          ['Date', 'Hospital', 'Doctor / dept', 'Diagnosis'],
          d.visits
            .slice(0, o.visitCount)
            .map((v) => [
              esc(v.date),
              esc(v.hospital ?? ''),
              esc([v.doctor, v.department].filter(Boolean).join(' · ')),
              esc(v.diagnosis ?? ''),
            ]),
        ),
      ),
    );
  }
  if (o.abnormalLabs) {
    parts.push(
      section(
        'Lab values outside the report range (last 12 months)',
        table(
          ['Date', 'Test', 'Value', 'Report range', ''],
          d.abnormalLabs.map((l) => [
            esc(l.date),
            esc(l.test),
            esc(l.value),
            esc(l.range ?? ''),
            esc(l.flag),
          ]),
        ),
      ),
    );
  }
  if (o.labTrends && d.trends.length) {
    parts.push(
      section(
        'Lab trends',
        table(
          ['Test', 'Values (oldest → newest)', 'Trend'],
          d.trends.map((t) => [
            esc(t.name),
            esc(
              t.points.map((x) => `${x.value}${t.unit ? ` ${t.unit}` : ''} (${x.date})`).join(', '),
            ),
            sparklineSvg(t.points.map((x) => x.value)),
          ]),
        ),
      ),
    );
  }
  if (o.vitals && d.vitals.length) {
    parts.push(
      section(
        'Vitals (last 30 days)',
        table(
          ['', 'Latest', '30-day average'],
          d.vitals.map((v) => [esc(v.label), esc(v.latest), esc(v.average ?? '')]),
        ),
      ),
    );
  }
  if (o.notes && d.notes.trim())
    parts.push(section('Notes for the doctor', `<p>${esc(d.notes).replace(/\n/g, '<br/>')}</p>`));
  if (o.questions && d.questions.length) {
    parts.push(
      section('Questions', `<ol>${d.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ol>`),
    );
  }

  return `<!doctype html><html><head><meta charset="utf-8"/><style>
@page { size: A4; margin: 14mm; }
body { font-family: -apple-system, Roboto, Arial, sans-serif; font-size: 11pt; color: #000; }
h1 { font-size: 18pt; margin: 0 0 2mm; } h2 { font-size: 12pt; margin: 5mm 0 2mm; border-bottom: 1px solid #000; }
table { width: 100%; border-collapse: collapse; font-size: 10pt; } th, td { border: 1px solid #999; padding: 1.5mm; text-align: left; vertical-align: top; }
th { background: #eee; } .muted { color: #555; font-size: 9pt; } header { margin-bottom: 3mm; }
footer { margin-top: 6mm; font-size: 8.5pt; color: #444; border-top: 1px solid #999; padding-top: 2mm; }
</style></head><body>${parts.join('')}<footer>Generated by CareVault from the patient's own records. Verify with original documents.</footer></body></html>`;
}

/** Compact text for the offline QR code (≤ 1,000 characters). */
export function buildQrText(d: SummaryData, max = 1000): string {
  const p = d.profile;
  const head = [
    `CareVault summary ${d.generatedOn}`,
    `${p.name}${p.age !== null ? `, ${p.age}y` : ''}${p.sex ? `, ${p.sex}` : ''}`,
    p.bloodGroup ? `Blood: ${p.bloodGroup}` : null,
    `Allergies: ${p.allergies || 'none recorded'}`,
    p.conditions ? `Conditions: ${p.conditions}` : null,
    'Medicines:',
  ].filter((x): x is string => !!x);
  let text = head.join('\n');
  for (const m of d.medicines) {
    const line =
      `- ${m.name}${m.strength ? ` ${m.strength}` : ''} ${m.sos ? 'as needed' : (m.pattern ?? '')}`.trimEnd();
    if (text.length + line.length + 1 > max - 20) {
      text += '\n(more in app)';
      break;
    }
    text += `\n${line}`;
  }
  if (d.medicines.length === 0) text += '\n- none recorded';
  return text.slice(0, max);
}

export function ageFrom(dob: string | null, today: Date = new Date()): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}/.test(dob)) return null;
  const [y, m, d] = dob.split('-').map(Number);
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return age >= 0 ? age : null;
}
