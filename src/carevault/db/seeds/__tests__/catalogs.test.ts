import { findLabTest, LAB_TESTS } from '../labTests';
import { findMedicine, MEDICINE_CATALOG, searchMedicines } from '../medicineCatalog';

describe('lab test catalog', () => {
  it('has at least 40 tests with unique codes', () => {
    expect(LAB_TESTS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(LAB_TESTS.map((t) => t.code)).size).toBe(LAB_TESTS.length);
  });

  it.each([
    ['Glycated Hb', 'HBA1C'],
    ['HbA1c', 'HBA1C'],
    ['S. Creatinine', 'CREAT'],
    ['Total Leucocyte Count', 'WBC'],
    ['sgpt (alt)', 'SGPT'],
    ['Vitamin B12', 'B12'],
  ])('maps "%s" to %s', (raw, code) => {
    expect(findLabTest(raw)?.code).toBe(code);
  });

  it('returns null for unknown tests', () => {
    expect(findLabTest('Quantum flux')).toBeNull();
  });
});

describe('medicine catalog', () => {
  it('has several hundred entries and valid forms', () => {
    expect(MEDICINE_CATALOG.length).toBeGreaterThanOrEqual(400);
    expect(MEDICINE_CATALOG.every((m) => m.brand && m.generic)).toBe(true);
  });

  it('finds common brands', () => {
    expect(findMedicine('Dolo 650')).toMatchObject({ generic: 'Paracetamol', strength: '650 mg' });
    expect(findMedicine('dolo-650')?.generic).toBe('Paracetamol');
    expect(findMedicine('Pan 40')?.generic).toBe('Pantoprazole');
    expect(findMedicine('not a medicine')).toBeNull();
  });

  it('autocompletes by brand prefix and generic name', () => {
    expect(searchMedicines('dolo').map((m) => m.brand)).toContain('Dolo 650');
    expect(searchMedicines('metformin').length).toBeGreaterThan(3);
    expect(searchMedicines('d')).toEqual([]);
  });
});
