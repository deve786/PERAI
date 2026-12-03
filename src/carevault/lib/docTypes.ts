import {
  ClipboardList,
  FileText,
  FlaskConical,
  Pill,
  Receipt,
  ScanLine,
  Ticket,
  type LucideIcon,
} from 'lucide-react-native';

import type { DocumentType, VisitType } from '@cv/db/schema';

export const DOC_TYPE_META: Record<
  DocumentType,
  { label: string; plural: string; icon: LucideIcon }
> = {
  op_ticket: { label: 'OP ticket', plural: 'OP tickets', icon: Ticket },
  prescription: { label: 'Prescription', plural: 'Prescriptions', icon: Pill },
  lab_report: { label: 'Lab report', plural: 'Lab reports', icon: FlaskConical },
  bill: { label: 'Bill', plural: 'Bills', icon: Receipt },
  scan_report: { label: 'Scan report', plural: 'Scan reports', icon: ScanLine },
  discharge_summary: {
    label: 'Discharge summary',
    plural: 'Discharge summaries',
    icon: ClipboardList,
  },
  other: { label: 'Other', plural: 'Other', icon: FileText },
};

export const VISIT_TYPE_LABEL: Record<VisitType, string> = {
  op: 'OP',
  follow_up: 'Follow-up',
  emergency: 'Emergency',
  admission: 'Admission',
  lab_only: 'Lab only',
  other: 'Other',
};

export { EXPENSE_CATEGORY_LABEL } from '@cv/features/expenses/labels';

export const DEPARTMENTS = [
  'General Medicine',
  'Orthopaedics',
  'ENT',
  'Gynaecology',
  'Paediatrics',
  'Dermatology',
  'Cardiology',
  'Dental',
  'Ophthalmology',
  'Neurology',
  'Pulmonology',
  'Psychiatry',
  'Surgery',
] as const;
