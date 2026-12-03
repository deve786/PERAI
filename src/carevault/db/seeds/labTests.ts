import type { LabFlag } from '../schema';

export const LAB_CATEGORIES = [
  'diabetes',
  'lipid',
  'thyroid',
  'kidney',
  'liver',
  'blood_count',
  'vitamin',
  'other',
] as const;
export type LabCategory = (typeof LAB_CATEGORIES)[number];

export interface LabTestDef {
  code: string;
  name: string;
  /** Other names seen on reports (matched case-insensitively, punctuation ignored). */
  aliases: string[];
  category: LabCategory;
  unit: string;
  /**
   * Typical adult reference range, used ONLY when a report prints none.
   * The range printed on the report always wins.
   */
  refLow: number | null;
  refHigh: number | null;
}

/** Bundled catalog of common lab tests (not stored in the database). */
export const LAB_TESTS: LabTestDef[] = [
  {
    code: 'FBS',
    name: 'Fasting blood sugar',
    aliases: [
      'FBS',
      'fasting glucose',
      'glucose fasting',
      'FBG',
      'blood sugar fasting',
      'fasting plasma glucose',
    ],
    category: 'diabetes',
    unit: 'mg/dL',
    refLow: 70,
    refHigh: 100,
  },
  {
    code: 'PPBS',
    name: 'Post-meal blood sugar',
    aliases: [
      'PPBS',
      'PPBG',
      'post prandial blood sugar',
      'postprandial glucose',
      'glucose pp',
      'blood sugar pp',
      '2 hr pp',
    ],
    category: 'diabetes',
    unit: 'mg/dL',
    refLow: 70,
    refHigh: 140,
  },
  {
    code: 'RBS',
    name: 'Random blood sugar',
    aliases: ['RBS', 'random glucose', 'random blood glucose', 'blood sugar random'],
    category: 'diabetes',
    unit: 'mg/dL',
    refLow: 70,
    refHigh: 140,
  },
  {
    code: 'HBA1C',
    name: 'HbA1c',
    aliases: [
      'HbA1c',
      'glycated hemoglobin',
      'glycosylated hemoglobin',
      'glycated Hb',
      'A1C',
      'HB A1C',
    ],
    category: 'diabetes',
    unit: '%',
    refLow: 4,
    refHigh: 5.6,
  },
  {
    code: 'CHOL',
    name: 'Total cholesterol',
    aliases: ['total cholesterol', 'cholesterol', 'serum cholesterol', 'cholesterol total'],
    category: 'lipid',
    unit: 'mg/dL',
    refLow: null,
    refHigh: 200,
  },
  {
    code: 'HDL',
    name: 'HDL cholesterol',
    aliases: ['HDL', 'HDL cholesterol', 'HDL-C', 'good cholesterol'],
    category: 'lipid',
    unit: 'mg/dL',
    refLow: 40,
    refHigh: null,
  },
  {
    code: 'LDL',
    name: 'LDL cholesterol',
    aliases: ['LDL', 'LDL cholesterol', 'LDL-C', 'bad cholesterol'],
    category: 'lipid',
    unit: 'mg/dL',
    refLow: null,
    refHigh: 100,
  },
  {
    code: 'VLDL',
    name: 'VLDL cholesterol',
    aliases: ['VLDL', 'VLDL cholesterol'],
    category: 'lipid',
    unit: 'mg/dL',
    refLow: null,
    refHigh: 30,
  },
  {
    code: 'TG',
    name: 'Triglycerides',
    aliases: ['triglycerides', 'TG', 'serum triglycerides', 'TGL'],
    category: 'lipid',
    unit: 'mg/dL',
    refLow: null,
    refHigh: 150,
  },
  {
    code: 'TSH',
    name: 'TSH',
    aliases: ['TSH', 'thyroid stimulating hormone', 'thyrotropin'],
    category: 'thyroid',
    unit: 'µIU/mL',
    refLow: 0.4,
    refHigh: 4.0,
  },
  {
    code: 'T3',
    name: 'T3 (total)',
    aliases: ['T3', 'total T3', 'triiodothyronine'],
    category: 'thyroid',
    unit: 'ng/dL',
    refLow: 80,
    refHigh: 200,
  },
  {
    code: 'T4',
    name: 'T4 (total)',
    aliases: ['T4', 'total T4', 'thyroxine'],
    category: 'thyroid',
    unit: 'µg/dL',
    refLow: 5.1,
    refHigh: 14.1,
  },
  {
    code: 'FT4',
    name: 'Free T4',
    aliases: ['FT4', 'free T4', 'free thyroxine'],
    category: 'thyroid',
    unit: 'ng/dL',
    refLow: 0.8,
    refHigh: 1.8,
  },
  {
    code: 'HB',
    name: 'Hemoglobin',
    aliases: ['hemoglobin', 'haemoglobin', 'Hb', 'HGB'],
    category: 'blood_count',
    unit: 'g/dL',
    refLow: 12,
    refHigh: 16,
  },
  {
    code: 'WBC',
    name: 'WBC count',
    aliases: [
      'WBC',
      'total leucocyte count',
      'TLC',
      'total WBC count',
      'white blood cells',
      'leukocyte count',
    ],
    category: 'blood_count',
    unit: 'cells/µL',
    refLow: 4000,
    refHigh: 11000,
  },
  {
    code: 'RBC',
    name: 'RBC count',
    aliases: ['RBC', 'red blood cell count', 'total RBC count'],
    category: 'blood_count',
    unit: 'million/µL',
    refLow: 4.2,
    refHigh: 5.9,
  },
  {
    code: 'PLT',
    name: 'Platelet count',
    aliases: ['platelets', 'platelet count', 'PLT', 'thrombocytes'],
    category: 'blood_count',
    unit: 'lakh/µL',
    refLow: 1.5,
    refHigh: 4.5,
  },
  {
    code: 'HCT',
    name: 'Hematocrit (PCV)',
    aliases: ['PCV', 'hematocrit', 'haematocrit', 'HCT', 'packed cell volume'],
    category: 'blood_count',
    unit: '%',
    refLow: 36,
    refHigh: 48,
  },
  {
    code: 'MCV',
    name: 'MCV',
    aliases: ['MCV', 'mean corpuscular volume'],
    category: 'blood_count',
    unit: 'fL',
    refLow: 80,
    refHigh: 100,
  },
  {
    code: 'ESR',
    name: 'ESR',
    aliases: ['ESR', 'erythrocyte sedimentation rate'],
    category: 'blood_count',
    unit: 'mm/hr',
    refLow: 0,
    refHigh: 20,
  },
  {
    code: 'CREAT',
    name: 'Creatinine',
    aliases: ['creatinine', 'serum creatinine', 'S. creatinine'],
    category: 'kidney',
    unit: 'mg/dL',
    refLow: 0.6,
    refHigh: 1.2,
  },
  {
    code: 'UREA',
    name: 'Urea',
    aliases: ['urea', 'blood urea', 'serum urea'],
    category: 'kidney',
    unit: 'mg/dL',
    refLow: 15,
    refHigh: 40,
  },
  {
    code: 'BUN',
    name: 'Blood urea nitrogen',
    aliases: ['BUN', 'blood urea nitrogen'],
    category: 'kidney',
    unit: 'mg/dL',
    refLow: 7,
    refHigh: 20,
  },
  {
    code: 'URIC',
    name: 'Uric acid',
    aliases: ['uric acid', 'serum uric acid', 'S. uric acid'],
    category: 'kidney',
    unit: 'mg/dL',
    refLow: 3.5,
    refHigh: 7.2,
  },
  {
    code: 'EGFR',
    name: 'eGFR',
    aliases: ['eGFR', 'estimated GFR', 'GFR'],
    category: 'kidney',
    unit: 'mL/min/1.73m²',
    refLow: 90,
    refHigh: null,
  },
  {
    code: 'NA',
    name: 'Sodium',
    aliases: ['sodium', 'serum sodium', 'Na+', 'Na'],
    category: 'kidney',
    unit: 'mmol/L',
    refLow: 135,
    refHigh: 145,
  },
  {
    code: 'K',
    name: 'Potassium',
    aliases: ['potassium', 'serum potassium', 'K+'],
    category: 'kidney',
    unit: 'mmol/L',
    refLow: 3.5,
    refHigh: 5.1,
  },
  {
    code: 'CL',
    name: 'Chloride',
    aliases: ['chloride', 'serum chloride', 'Cl-'],
    category: 'kidney',
    unit: 'mmol/L',
    refLow: 98,
    refHigh: 107,
  },
  {
    code: 'CA',
    name: 'Calcium',
    aliases: ['calcium', 'serum calcium', 'total calcium'],
    category: 'other',
    unit: 'mg/dL',
    refLow: 8.5,
    refHigh: 10.5,
  },
  {
    code: 'SGOT',
    name: 'SGOT (AST)',
    aliases: ['SGOT', 'AST', 'aspartate aminotransferase', 'aspartate transaminase'],
    category: 'liver',
    unit: 'U/L',
    refLow: 5,
    refHigh: 40,
  },
  {
    code: 'SGPT',
    name: 'SGPT (ALT)',
    aliases: ['SGPT', 'ALT', 'alanine aminotransferase', 'alanine transaminase'],
    category: 'liver',
    unit: 'U/L',
    refLow: 5,
    refHigh: 40,
  },
  {
    code: 'ALP',
    name: 'Alkaline phosphatase',
    aliases: ['ALP', 'alkaline phosphatase', 'alk phos'],
    category: 'liver',
    unit: 'U/L',
    refLow: 44,
    refHigh: 147,
  },
  {
    code: 'GGT',
    name: 'GGT',
    aliases: ['GGT', 'gamma GT', 'gamma glutamyl transferase'],
    category: 'liver',
    unit: 'U/L',
    refLow: 9,
    refHigh: 48,
  },
  {
    code: 'BILT',
    name: 'Total bilirubin',
    aliases: ['total bilirubin', 'bilirubin total', 'serum bilirubin', 'bilirubin'],
    category: 'liver',
    unit: 'mg/dL',
    refLow: 0.2,
    refHigh: 1.2,
  },
  {
    code: 'BILD',
    name: 'Direct bilirubin',
    aliases: ['direct bilirubin', 'bilirubin direct', 'conjugated bilirubin'],
    category: 'liver',
    unit: 'mg/dL',
    refLow: 0,
    refHigh: 0.3,
  },
  {
    code: 'ALB',
    name: 'Albumin',
    aliases: ['albumin', 'serum albumin'],
    category: 'liver',
    unit: 'g/dL',
    refLow: 3.5,
    refHigh: 5.0,
  },
  {
    code: 'TP',
    name: 'Total protein',
    aliases: ['total protein', 'serum total protein'],
    category: 'liver',
    unit: 'g/dL',
    refLow: 6.0,
    refHigh: 8.3,
  },
  {
    code: 'VITD',
    name: 'Vitamin D (25-OH)',
    aliases: ['vitamin D', '25 OH vitamin D', '25-hydroxy vitamin D', 'vit D', 'vitamin D3'],
    category: 'vitamin',
    unit: 'ng/mL',
    refLow: 30,
    refHigh: 100,
  },
  {
    code: 'B12',
    name: 'Vitamin B12',
    aliases: ['vitamin B12', 'B12', 'cyanocobalamin', 'cobalamin', 'vit B12'],
    category: 'vitamin',
    unit: 'pg/mL',
    refLow: 200,
    refHigh: 900,
  },
  {
    code: 'FOLATE',
    name: 'Folate',
    aliases: ['folate', 'folic acid', 'serum folate'],
    category: 'vitamin',
    unit: 'ng/mL',
    refLow: 3,
    refHigh: 17,
  },
  {
    code: 'IRON',
    name: 'Serum iron',
    aliases: ['serum iron', 'iron'],
    category: 'vitamin',
    unit: 'µg/dL',
    refLow: 60,
    refHigh: 170,
  },
  {
    code: 'FERR',
    name: 'Ferritin',
    aliases: ['ferritin', 'serum ferritin'],
    category: 'vitamin',
    unit: 'ng/mL',
    refLow: 20,
    refHigh: 250,
  },
  {
    code: 'CRP',
    name: 'CRP',
    aliases: ['CRP', 'C reactive protein', 'C-reactive protein'],
    category: 'other',
    unit: 'mg/L',
    refLow: null,
    refHigh: 5,
  },
  {
    code: 'PSA',
    name: 'PSA (total)',
    aliases: ['PSA', 'prostate specific antigen', 'total PSA'],
    category: 'other',
    unit: 'ng/mL',
    refLow: null,
    refHigh: 4,
  },
  {
    code: 'INR',
    name: 'INR',
    aliases: ['INR', 'international normalized ratio', 'PT INR'],
    category: 'blood_count',
    unit: '',
    refLow: 0.8,
    refHigh: 1.2,
  },
];

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const INDEX: Map<string, LabTestDef> = (() => {
  const m = new Map<string, LabTestDef>();
  for (const t of LAB_TESTS) {
    for (const n of [t.name, t.code, ...t.aliases]) if (!m.has(norm(n))) m.set(norm(n), t);
  }
  return m;
})();

/** Maps the test name printed on a report to a catalog entry, or null when unknown. */
export function findLabTest(rawName: string): LabTestDef | null {
  return INDEX.get(norm(rawName)) ?? null;
}

export const FLAG_ORDER: readonly LabFlag[] = ['low', 'normal', 'high', 'abnormal', 'unknown'];

/** Autocomplete over test names and aliases. */
export function searchLabTests(query: string, limit = 6): LabTestDef[] {
  const q = norm(query);
  if (q.length < 2) return [];
  return LAB_TESTS.filter((t) =>
    [t.name, t.code, ...t.aliases].some((n) => norm(n).includes(q)),
  ).slice(0, limit);
}
