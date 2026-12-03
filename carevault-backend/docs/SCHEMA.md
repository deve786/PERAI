# Database schema

SQLite (SQLCipher-encrypted), managed with Drizzle. Source of truth: `src/db/schema.ts`.

## Conventions

| Rule                                                                                          | Why                                           |
| --------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `id` is a UUID v4 string                                                                      | safe to create offline and merge later (sync) |
| `created_at`, `updated_at` are ISO-8601 instants; `deleted_at` is null unless soft-deleted    | sync + Undo                                   |
| Money is integer **paise** (`amount`, `fee`, `op_fee`) — never floats                         | exact arithmetic                              |
| Calendar dates (`visit_date`, `follow_up_date`, `paid_on`, `dob`) are `yyyy-MM-dd` local days | no time-zone drift                            |
| File paths are **relative** to `<documentDirectory>/files/`                                   | backups restore on another phone              |
| Every query filters `deleted_at IS NULL` and (where it makes sense) `profile_id`              | multi-profile                                 |

## Tables

### profiles

`name`*, `relation` (self · spouse · father · mother · son · daughter · other), `dob`, `gender`, `blood_group` (A+ … O−), `allergies`, `chronic_conditions`, `phone`, `photo_path`, `color` (hex), `is_default`.
Exactly one default ("self") profile; it cannot be removed.

### hospitals

`name`*, `place`, `phone`, `op_timings`, `op_fee` (paise), `notes`.

### doctors

`name`*, `department`, `hospital_id` → hospitals, `phone`, `consult_days`, `fee` (paise), `notes`.

### visits

`profile_id`* → profiles, `hospital_id`, `doctor_id`, `op_number`, `visit_date`*, `department`,
`visit_type` (op · follow_up · emergency · admission · lab_only · other), `reason`, `diagnosis`, `notes`,
`follow_up_date`, `follow_up_source` (manual · suggested), `ai_summary`, `follow_up_notification_ids` (JSON array of notification ids), `parent_visit_id`
(set on a follow-up created by "Mark follow-up done").
Indexes: `(profile_id, visit_date)`, `(op_number)`, `(hospital_id)`, `(doctor_id)`.

### documents

`visit_id`* , `profile_id`_, `type` (op_ticket · prescription · lab_report · bill · scan_report · discharge_summary · other),
`file_path`_, `thumbnail_path`, `mime_type`, `file_size`, `width`, `height`, `page_order`, `ocr_text`, `title`.
Index: `(visit_id, page_order)`.

### expenses

`visit_id`_, `profile_id`_, `category` (consultation · medicine · lab · scan · admission · procedure · other),
`amount` (paise)_, `paid_on`_, `note`. Index: `(profile_id, paid_on)`.

### tags / visit_tags

`tags(name, color)`; `visit_tags(visit_id, tag_id)` with composite primary key and its own timestamps/soft delete.

### settings

Key/value text: `auto_lock_seconds`, `follow_up_reminder_time`, `onboarding_done`, `theme`, `block_screenshots`,
`biometrics_enabled`, `ai_enabled`, `ai_send_images`, `ai_offer_seen`, `slot_time_morning|afternoon|evening|night`, `missed_dose_after_minutes`, `last_backup_at`, `last_cleanup_at`, `recent_searches`.
Not synced; device preferences.

### Phase 2 tables

- **ai_jobs** — `document_id`*, `status` (pending · processing · done · failed · cancelled), `attempts`, `last_error`, `result_json` (validated parse result), `model`, `finished_at`.
- **ai_extractions** — `document_id`*, `doc_type`, `raw_result_json` (what the AI said), `confirmed_json` (what the user saved), `fields_changed_count`, `confirmed_at`.
- **medicines** — `profile_id`_, `visit_id`, `document_id` (source prescription), `name`_ (as written), `generic_name`, `strength`, `form` (tablet · capsule · syrup · injection · drops · ointment · inhaler · sachet · other), `dose_amount`, `frequency_pattern` ("1-0-1"), `times_per_day`, `slots` (JSON: morning/afternoon/evening/night or "HH:mm"), `food_timing`, `start_date`, `end_date`, `duration_days`, `is_sos`, `is_ongoing`, `instructions`, `stock_count` (real, null = not tracked), `refill_alert_days` (default 3), `status` (active · paused · completed · stopped), `reminders_enabled`. Index `(profile_id, status)`.
- **dose_logs** — `medicine_id`_, `profile_id`_, `scheduled_at` (ISO datetime)*, `slot`, `status` (pending · taken · skipped · missed · snoozed), `action_at`, `notification_id`. **Unique** `(medicine_id, scheduled_at)`.
- **lab_values** — `profile_id`_, `document_id`, `visit_id`, `test_code` (catalog code, null if unknown), `test_name_raw`_, `value_numeric`, `value_text`, `unit`, `ref_low`, `ref_high`, `ref_text`, `flag` (low · normal · high · abnormal · unknown), `tested_on`*, `lab_name`. Index `(profile_id, test_code, tested_on)`.

The lab-test catalog (`src/db/seeds/labTests.ts`) and the brand → generic medicine catalog
(`src/db/seeds/medicineCatalog.ts`) are bundled code, not tables, so they can be updated over the air.
The catalog is only used for autocomplete and spelling hints; the app never suggests doses.

### Phase 3 tables

- **chat_threads** — `profile_id`*, `title`, `pinned`, `last_message_at`.
- **chat_messages** — `thread_id`*, `role` (user · assistant · tool · system_notice), `content`, `tool_name`, `tool_args_json`, `tool_result_json` (phone only), `citations_json` ([{type, id, label}]), `feedback` (up · down), `model`, `tokens_in`, `tokens_out`, `error`.
- **vitals** — `profile_id`_, `type` (bp · sugar · weight · spo2 · temperature · pulse · height), `value_1`_ (systolic for BP), `value_2` (diastolic), `unit` (canonical: mmHg, mg/dL, kg, %, °F, bpm, cm), `context` (fasting · post_meal · random · bedtime · resting · after_activity), `measured_at`*, `note`, `source` (manual · device · lab). Index `(profile_id, type, measured_at)`.
- **voice_notes** — `visit_id`, `profile_id`_, `file_path`_ (m4a under `files/voice/`), `duration_sec`, `transcript`, `transcript_status` (none · pending · done · failed — `pending` is the transcription queue), `transcript_error`, `language`, `title`.
- **symptom_entries** — `profile_id`_, `symptom`_, `severity` (1–5), `started_on`, `note`, `logged_at`*, `linked_visit_id`.
- **visit_prep** — `visit_id`* (unique), `questions_json` ([{text, asked, answerNote}]), `reports_to_carry_json` (document ids), `checklist_json` ([{text, done}]), `status` (draft · ready · done), `notification_id`.
- **doctor_summaries** — `profile_id`*, `file_path` (PDF under `files/summaries/`), `options_json`. Not part of the visit timeline.

Settings added: `assistant_enabled`, `voice_transcription_enabled`, `weight_unit`, `temperature_unit`, `sugar_unit`,
`height_cm`, `include_chats_in_backup`, `voice_recording_notice_seen`, `explain_cache`, `vital_reminder_bp|sugar|weight`.

### search_index (FTS5 virtual table)

`visit_id` (unindexed), `content`. One row per live visit holding: OP number, hospital name & place, doctor,
department, reason, diagnosis, notes, tags, medicine and lab test names, voice-note transcripts, linked symptoms and all OCR text. Tokenizer `unicode61 remove_diacritics 2`, prefix
indexes for 2 and 3 characters. Rebuilt per visit by `reindexVisit` (inside the same transaction as the write) and
wholesale by `reindexAllVisits`.

## Secrets (not in the database)

The SQLCipher key and the PIN hash are in `expo-secure-store`. Backups embed the DB key **inside the encrypted archive**.

## Migrations

`0000_init` (all tables) and `0001_search_index` (FTS5). See README for how to add one.

## How future phases plug in

| Phase                     | Additions                                                                                                                                                                                                                                                                                                                | Touches                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| **Medicines & reminders** | `medicines(visit_id, profile_id, name, dose, frequency, start, end)` and `medicine_schedules`; reminders reuse `features/reminders`                                                                                                                                                                                      | new tables only; `visits` unchanged                    |
| **Lab values & charts**   | `lab_results(document_id, profile_id, test_name, value, unit, ref_low, ref_high, taken_on)`; values come from OCR text or manual entry                                                                                                                                                                                   | link to `documents`; chart screen reads by `test_name` |
| **AI parsing**            | `documents.ocr_text` already stores raw text; add `documents.parsed_json` + `parsed_at`, and `extraction_runs` for provenance. The pure `extractOpTicketFields` stays as the offline fallback                                                                                                                            | one nullable column + one table                        |
| **Cloud sync**            | UUID ids, `updated_at`, `deleted_at` tombstones exist on every table. Add `sync_state(table, last_pulled_at)` and an outbox `changes(table, row_id, op, at)` fed from the query layer; resolve conflicts by `updated_at` (last-writer-wins per row). Files sync by relative path + content hash (add `documents.sha256`) | no schema rewrite; add accounts outside this DB        |
| **Sharing links**         | `shares(visit_id, token_hash, expires_at, scope)`; documents re-encrypted per share                                                                                                                                                                                                                                      | new table                                              |
| **ABHA integration**      | `profiles.abha_number` / `abha_address` (encrypted at rest by SQLCipher) and `consent_artifacts`                                                                                                                                                                                                                         | profile columns + new table                            |
| **More languages**        | all copy is in `src/lib/strings.ts`; add a locale map and a `locale` setting                                                                                                                                                                                                                                             | no schema change                                       |

Guidance for any new table: include the base columns (`id`, `created_at`, `updated_at`, `deleted_at`), keep money as paise,
filter by `profile_id`, add its text to `search_index` via `contentSelect` in `src/features/search/indexer.ts` if it should be searchable, and cover it in the backup
(it is automatic: the whole database file is bundled).
