import type { DocumentType, Visit } from '@cv/db/schema';

export type DocCounts = Partial<Record<DocumentType, number>>;

/** A visit row as shown in lists: joined names and per-type document counts. */
export interface VisitListItem extends Visit {
  hospitalName: string | null;
  doctorName: string | null;
  docCounts: DocCounts;
}

export interface VisitFilters {
  profileId?: string | null;
  hospitalId?: string | null;
  doctorId?: string | null;
  tagId?: string | null;
  /** Only visits that have at least one document of this type. */
  docType?: DocumentType | null;
  /** Inclusive ISO dates. */
  dateFrom?: string | null;
  dateTo?: string | null;
  /** Inclusive ISO bounds on follow_up_date (upcoming follow-ups). */
  /** Restrict to these visit ids (search results). */
  ids?: string[];
  followUpFrom?: string | null;
  followUpTo?: string | null;
  limit?: number;
}

/** Form fields that were pre-filled by OCR and should be highlighted "Detected — please check". */
export type DetectedFields = Partial<
  Record<
    | 'opNumber'
    | 'visitDate'
    | 'hospitalId'
    | 'doctorId'
    | 'department'
    | 'reason'
    | 'diagnosis'
    | 'notes',
    boolean
  >
>;
