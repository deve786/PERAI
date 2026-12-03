import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/** Enum value lists are exported so zod schemas and UI pickers share one source of truth. */
export const RELATIONS = [
  'self',
  'spouse',
  'father',
  'mother',
  'son',
  'daughter',
  'other',
] as const;
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export const VISIT_TYPES = [
  'op',
  'follow_up',
  'emergency',
  'admission',
  'lab_only',
  'other',
] as const;
export const DOCUMENT_TYPES = [
  'op_ticket',
  'prescription',
  'lab_report',
  'bill',
  'scan_report',
  'discharge_summary',
  'other',
] as const;
export const EXPENSE_CATEGORIES = [
  'consultation',
  'medicine',
  'lab',
  'scan',
  'admission',
  'procedure',
  'other',
] as const;

export const AI_JOB_STATUSES = ['pending', 'processing', 'done', 'failed', 'cancelled'] as const;
export const MEDICINE_FORMS = [
  'tablet',
  'capsule',
  'syrup',
  'injection',
  'drops',
  'ointment',
  'inhaler',
  'sachet',
  'other',
] as const;
export const DOSE_SLOTS = ['morning', 'afternoon', 'evening', 'night'] as const;
export const FOOD_TIMINGS = [
  'before_food',
  'after_food',
  'with_food',
  'empty_stomach',
  'any',
] as const;
export const MEDICINE_STATUSES = ['active', 'paused', 'completed', 'stopped'] as const;
export const DOSE_STATUSES = ['pending', 'taken', 'skipped', 'missed', 'snoozed'] as const;
export const LAB_FLAGS = ['low', 'normal', 'high', 'abnormal', 'unknown'] as const;
export const FOLLOW_UP_SOURCES = ['manual', 'suggested'] as const;
export const CHAT_ROLES = ['user', 'assistant', 'tool', 'system_notice'] as const;
export const VITAL_TYPES = [
  'bp',
  'sugar',
  'weight',
  'spo2',
  'temperature',
  'pulse',
  'height',
] as const;
export const VITAL_CONTEXTS = [
  'fasting',
  'post_meal',
  'random',
  'bedtime',
  'resting',
  'after_activity',
] as const;
export const VITAL_SOURCES = ['manual', 'device', 'lab'] as const;
export const TRANSCRIPT_STATUSES = ['none', 'pending', 'done', 'failed'] as const;
export const PREP_STATUSES = ['draft', 'ready', 'done'] as const;

export type Relation = (typeof RELATIONS)[number];
export type BloodGroup = (typeof BLOOD_GROUPS)[number];
export type VisitType = (typeof VISIT_TYPES)[number];
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type AiJobStatus = (typeof AI_JOB_STATUSES)[number];
export type MedicineForm = (typeof MEDICINE_FORMS)[number];
export type DoseSlot = (typeof DOSE_SLOTS)[number];
export type FoodTiming = (typeof FOOD_TIMINGS)[number];
export type MedicineStatus = (typeof MEDICINE_STATUSES)[number];
export type DoseStatus = (typeof DOSE_STATUSES)[number];
export type LabFlag = (typeof LAB_FLAGS)[number];
export type FollowUpSource = (typeof FOLLOW_UP_SOURCES)[number];
export type ChatRole = (typeof CHAT_ROLES)[number];
export type VitalType = (typeof VITAL_TYPES)[number];
export type VitalContext = (typeof VITAL_CONTEXTS)[number];
export type VitalSource = (typeof VITAL_SOURCES)[number];
export type TranscriptStatus = (typeof TRANSCRIPT_STATUSES)[number];
export type PrepStatus = (typeof PREP_STATUSES)[number];

/** Columns shared by every synced table (UUID v4 ids, ISO timestamps, soft delete). */
const baseColumns = {
  id: text('id').primaryKey(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
};

export const profiles = sqliteTable('profiles', {
  ...baseColumns,
  name: text('name').notNull(),
  relation: text('relation', { enum: RELATIONS }).notNull().default('self'),
  dob: text('dob'),
  gender: text('gender'),
  bloodGroup: text('blood_group', { enum: BLOOD_GROUPS }),
  allergies: text('allergies'),
  chronicConditions: text('chronic_conditions'),
  phone: text('phone'),
  photoPath: text('photo_path'),
  color: text('color').notNull().default('#3E7A5A'),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
});

export const hospitals = sqliteTable('hospitals', {
  ...baseColumns,
  name: text('name').notNull(),
  place: text('place'),
  phone: text('phone'),
  opTimings: text('op_timings'),
  /** paise */
  opFee: integer('op_fee'),
  notes: text('notes'),
});

export const doctors = sqliteTable('doctors', {
  ...baseColumns,
  name: text('name').notNull(),
  department: text('department'),
  hospitalId: text('hospital_id').references(() => hospitals.id),
  phone: text('phone'),
  consultDays: text('consult_days'),
  /** paise */
  fee: integer('fee'),
  notes: text('notes'),
});

export const visits = sqliteTable(
  'visits',
  {
    ...baseColumns,
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id),
    hospitalId: text('hospital_id').references(() => hospitals.id),
    doctorId: text('doctor_id').references(() => doctors.id),
    opNumber: text('op_number'),
    /** ISO date (yyyy-MM-dd) */
    visitDate: text('visit_date').notNull(),
    department: text('department'),
    visitType: text('visit_type', { enum: VISIT_TYPES }).notNull().default('op'),
    reason: text('reason'),
    diagnosis: text('diagnosis'),
    notes: text('notes'),
    /** ISO date (yyyy-MM-dd) */
    followUpDate: text('follow_up_date'),
    /** JSON array of expo-notifications identifiers */
    followUpNotificationIds: text('follow_up_notification_ids'),
    /** Set when created from "Mark follow-up done" on another visit. */
    parentVisitId: text('parent_visit_id'),
    /** 'suggested' when the follow-up date was accepted from a prescription suggestion. */
    followUpSource: text('follow_up_source', { enum: FOLLOW_UP_SOURCES })
      .notNull()
      .default('manual'),
    /** Short summary of the visit read from its documents (Phase 2). */
    aiSummary: text('ai_summary'),
  },
  (t) => [
    index('visits_profile_date_idx').on(t.profileId, t.visitDate),
    index('visits_op_number_idx').on(t.opNumber),
    index('visits_hospital_idx').on(t.hospitalId),
    index('visits_doctor_idx').on(t.doctorId),
  ],
);

export const documents = sqliteTable(
  'documents',
  {
    ...baseColumns,
    visitId: text('visit_id')
      .notNull()
      .references(() => visits.id),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id),
    type: text('type', { enum: DOCUMENT_TYPES }).notNull().default('other'),
    /** Relative to the private document directory. */
    filePath: text('file_path').notNull(),
    thumbnailPath: text('thumbnail_path'),
    mimeType: text('mime_type').notNull(),
    fileSize: integer('file_size').notNull().default(0),
    width: integer('width'),
    height: integer('height'),
    pageOrder: integer('page_order').notNull().default(0),
    ocrText: text('ocr_text'),
    title: text('title'),
  },
  (t) => [index('documents_visit_idx').on(t.visitId, t.pageOrder)],
);

export const expenses = sqliteTable(
  'expenses',
  {
    ...baseColumns,
    visitId: text('visit_id')
      .notNull()
      .references(() => visits.id),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id),
    category: text('category', { enum: EXPENSE_CATEGORIES }).notNull().default('other'),
    /** paise — never floats */
    amount: integer('amount').notNull(),
    paidOn: text('paid_on').notNull(),
    note: text('note'),
  },
  (t) => [index('expenses_profile_paid_idx').on(t.profileId, t.paidOn)],
);

export const tags = sqliteTable('tags', {
  ...baseColumns,
  name: text('name').notNull(),
  color: text('color'),
});

export const visitTags = sqliteTable(
  'visit_tags',
  {
    visitId: text('visit_id')
      .notNull()
      .references(() => visits.id),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (t) => [primaryKey({ columns: [t.visitId, t.tagId] }), index('visit_tags_tag_idx').on(t.tagId)],
);

// ------------------------------------------------------------------ Phase 2

/** Queue of "read this document with AI" jobs; processed while the app is open and online. */
export const aiJobs = sqliteTable(
  'ai_jobs',
  {
    ...baseColumns,
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id),
    status: text('status', { enum: AI_JOB_STATUSES }).notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    /** Validated parse result (JSON). */
    resultJson: text('result_json'),
    model: text('model'),
    finishedAt: text('finished_at'),
  },
  (t) => [index('ai_jobs_status_idx').on(t.status), index('ai_jobs_document_idx').on(t.documentId)],
);

/** What the AI said vs what the user confirmed — kept for accuracy tracking. */
export const aiExtractions = sqliteTable(
  'ai_extractions',
  {
    ...baseColumns,
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id),
    docType: text('doc_type').notNull(),
    rawResultJson: text('raw_result_json').notNull(),
    confirmedJson: text('confirmed_json').notNull(),
    fieldsChangedCount: integer('fields_changed_count').notNull().default(0),
    confirmedAt: text('confirmed_at').notNull(),
  },
  (t) => [index('ai_extractions_document_idx').on(t.documentId)],
);

export const medicines = sqliteTable(
  'medicines',
  {
    ...baseColumns,
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id),
    visitId: text('visit_id').references(() => visits.id),
    /** Source prescription. */
    documentId: text('document_id').references(() => documents.id),
    /** Brand as written on the prescription. */
    name: text('name').notNull(),
    genericName: text('generic_name'),
    /** e.g. "650 mg" */
    strength: text('strength'),
    form: text('form', { enum: MEDICINE_FORMS }).notNull().default('tablet'),
    /** e.g. "1", "½", "5 ml" */
    doseAmount: text('dose_amount'),
    /** Indian notation: "1-0-1", "1-1-1", "0-0-1" */
    frequencyPattern: text('frequency_pattern'),
    timesPerDay: integer('times_per_day').notNull().default(1),
    /** JSON array of slot names or custom "HH:mm" times */
    slots: text('slots').notNull().default('[]'),
    foodTiming: text('food_timing', { enum: FOOD_TIMINGS }).notNull().default('any'),
    /** ISO dates (yyyy-MM-dd) */
    startDate: text('start_date'),
    endDate: text('end_date'),
    durationDays: integer('duration_days'),
    /** "As needed": never gets reminders. */
    isSos: integer('is_sos', { mode: 'boolean' }).notNull().default(false),
    isOngoing: integer('is_ongoing', { mode: 'boolean' }).notNull().default(false),
    instructions: text('instructions'),
    /** Units left (tablets, ml …); null = not tracked. */
    stockCount: real('stock_count'),
    refillAlertDays: integer('refill_alert_days').notNull().default(3),
    status: text('status', { enum: MEDICINE_STATUSES }).notNull().default('active'),
    remindersEnabled: integer('reminders_enabled', { mode: 'boolean' }).notNull().default(true),
  },
  (t) => [
    index('medicines_profile_status_idx').on(t.profileId, t.status),
    index('medicines_visit_idx').on(t.visitId),
  ],
);

export const doseLogs = sqliteTable(
  'dose_logs',
  {
    ...baseColumns,
    medicineId: text('medicine_id')
      .notNull()
      .references(() => medicines.id),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id),
    /** ISO datetime of the scheduled dose */
    scheduledAt: text('scheduled_at').notNull(),
    slot: text('slot'),
    status: text('status', { enum: DOSE_STATUSES }).notNull().default('pending'),
    actionAt: text('action_at'),
    notificationId: text('notification_id'),
  },
  (t) => [
    uniqueIndex('dose_logs_medicine_time_uq').on(t.medicineId, t.scheduledAt),
    index('dose_logs_profile_time_idx').on(t.profileId, t.scheduledAt),
  ],
);

export const labValues = sqliteTable(
  'lab_values',
  {
    ...baseColumns,
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id),
    documentId: text('document_id').references(() => documents.id),
    visitId: text('visit_id').references(() => visits.id),
    /** Code from the bundled lab-test catalog (e.g. HBA1C); null for tests we do not know. */
    testCode: text('test_code'),
    testNameRaw: text('test_name_raw').notNull(),
    valueNumeric: real('value_numeric'),
    /** For results such as "Positive" or "Nil". */
    valueText: text('value_text'),
    unit: text('unit'),
    refLow: real('ref_low'),
    refHigh: real('ref_high'),
    refText: text('ref_text'),
    flag: text('flag', { enum: LAB_FLAGS }).notNull().default('unknown'),
    /** ISO date (yyyy-MM-dd) */
    testedOn: text('tested_on').notNull(),
    labName: text('lab_name'),
  },
  (t) => [
    index('lab_values_profile_test_idx').on(t.profileId, t.testCode, t.testedOn),
    index('lab_values_visit_idx').on(t.visitId),
  ],
);

// ------------------------------------------------------------------ Phase 3

export const chatThreads = sqliteTable(
  'chat_threads',
  {
    ...baseColumns,
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id),
    title: text('title').notNull().default('New chat'),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    lastMessageAt: text('last_message_at'),
  },
  (t) => [index('chat_threads_profile_idx').on(t.profileId, t.lastMessageAt)],
);

export const chatMessages = sqliteTable(
  'chat_messages',
  {
    ...baseColumns,
    threadId: text('thread_id')
      .notNull()
      .references(() => chatThreads.id),
    role: text('role', { enum: CHAT_ROLES }).notNull(),
    content: text('content').notNull().default(''),
    toolName: text('tool_name'),
    toolArgsJson: text('tool_args_json'),
    /** Stored on the phone only. */
    toolResultJson: text('tool_result_json'),
    /** JSON array of { type, id, label } */
    citationsJson: text('citations_json'),
    feedback: text('feedback', { enum: ['up', 'down'] }),
    model: text('model'),
    tokensIn: integer('tokens_in'),
    tokensOut: integer('tokens_out'),
    error: text('error'),
  },
  (t) => [index('chat_messages_thread_idx').on(t.threadId, t.createdAt)],
);

export const vitals = sqliteTable(
  'vitals',
  {
    ...baseColumns,
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id),
    type: text('type', { enum: VITAL_TYPES }).notNull(),
    /** Canonical units: mmHg, mg/dL, kg, %, °F, bpm, cm. Systolic for BP. */
    value1: real('value_1').notNull(),
    /** Diastolic for BP. */
    value2: real('value_2'),
    unit: text('unit').notNull(),
    context: text('context', { enum: VITAL_CONTEXTS }),
    /** ISO datetime */
    measuredAt: text('measured_at').notNull(),
    note: text('note'),
    source: text('source', { enum: VITAL_SOURCES }).notNull().default('manual'),
  },
  (t) => [index('vitals_profile_type_time_idx').on(t.profileId, t.type, t.measuredAt)],
);

export const voiceNotes = sqliteTable(
  'voice_notes',
  {
    ...baseColumns,
    visitId: text('visit_id').references(() => visits.id),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id),
    /** Relative to the private files directory. */
    filePath: text('file_path').notNull(),
    durationSec: integer('duration_sec').notNull().default(0),
    transcript: text('transcript'),
    /** 'pending' doubles as the transcription queue. */
    transcriptStatus: text('transcript_status', { enum: TRANSCRIPT_STATUSES })
      .notNull()
      .default('none'),
    transcriptError: text('transcript_error'),
    language: text('language').notNull().default('en-IN'),
    title: text('title'),
  },
  (t) => [
    index('voice_notes_visit_idx').on(t.visitId),
    index('voice_notes_status_idx').on(t.transcriptStatus),
  ],
);

export const symptomEntries = sqliteTable(
  'symptom_entries',
  {
    ...baseColumns,
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id),
    symptom: text('symptom').notNull(),
    severity: integer('severity').notNull().default(3),
    startedOn: text('started_on'),
    note: text('note'),
    loggedAt: text('logged_at').notNull(),
    linkedVisitId: text('linked_visit_id').references(() => visits.id),
  },
  (t) => [index('symptoms_profile_idx').on(t.profileId, t.loggedAt)],
);

export const visitPrep = sqliteTable(
  'visit_prep',
  {
    ...baseColumns,
    /** The visit whose follow-up this prepares for (or a planned visit). */
    visitId: text('visit_id')
      .notNull()
      .references(() => visits.id),
    questionsJson: text('questions_json').notNull().default('[]'),
    reportsToCarryJson: text('reports_to_carry_json').notNull().default('[]'),
    checklistJson: text('checklist_json').notNull().default('[]'),
    status: text('status', { enum: PREP_STATUSES }).notNull().default('draft'),
    notificationId: text('notification_id'),
  },
  (t) => [uniqueIndex('visit_prep_visit_uq').on(t.visitId)],
);

/** History of generated doctor-summary PDFs (not part of the visit timeline). */
export const doctorSummaries = sqliteTable(
  'doctor_summaries',
  {
    ...baseColumns,
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id),
    filePath: text('file_path').notNull(),
    optionsJson: text('options_json').notNull().default('{}'),
  },
  (t) => [index('doctor_summaries_profile_idx').on(t.profileId, t.createdAt)],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export type Profile = typeof profiles.$inferSelect;
export type NewProfile = typeof profiles.$inferInsert;
export type Hospital = typeof hospitals.$inferSelect;
export type NewHospital = typeof hospitals.$inferInsert;
export type Doctor = typeof doctors.$inferSelect;
export type NewDoctor = typeof doctors.$inferInsert;
export type Visit = typeof visits.$inferSelect;
export type NewVisit = typeof visits.$inferInsert;
export type DocumentRow = typeof documents.$inferSelect;
export type NewDocument = typeof documents.$inferInsert;
export type Expense = typeof expenses.$inferSelect;
export type NewExpense = typeof expenses.$inferInsert;
export type Tag = typeof tags.$inferSelect;
export type NewTag = typeof tags.$inferInsert;
export type AiJob = typeof aiJobs.$inferSelect;
export type NewAiJob = typeof aiJobs.$inferInsert;
export type AiExtraction = typeof aiExtractions.$inferSelect;
export type Medicine = typeof medicines.$inferSelect;
export type NewMedicine = typeof medicines.$inferInsert;
export type DoseLog = typeof doseLogs.$inferSelect;
export type NewDoseLog = typeof doseLogs.$inferInsert;
export type LabValue = typeof labValues.$inferSelect;
export type NewLabValue = typeof labValues.$inferInsert;
export type ChatThread = typeof chatThreads.$inferSelect;
export type ChatMessage = typeof chatMessages.$inferSelect;
export type Vital = typeof vitals.$inferSelect;
export type NewVital = typeof vitals.$inferInsert;
export type VoiceNote = typeof voiceNotes.$inferSelect;
export type SymptomEntry = typeof symptomEntries.$inferSelect;
export type VisitPrep = typeof visitPrep.$inferSelect;
export type DoctorSummary = typeof doctorSummaries.$inferSelect;
