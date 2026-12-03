# Changelog

## Step 1 — Project setup

- Expo SDK 58 + React Native 0.88, TypeScript strict, Expo Router (file-based) entry.
- NativeWind v4 (Tailwind 3.4) with teal accent `#0F9D8A`, light/dark via system.
- ESLint (flat config, `no-explicit-any` error) + Prettier; Jest via `jest-expo`.
- `expo-dev-client` and `eas.json` with development / preview (APK) / production profiles.
- Verified: `tsc --noEmit`, `eslint .`, `expo-doctor` (20/20) and an Android bundle export all pass.

## Step 2 — Encrypted DB, schema, migrations, seed

- `expo-sqlite` with SQLCipher (`useSQLCipher`, `enableFTS` config plugin); 256-bit key generated on first run and kept in `expo-secure-store` (`src/features/security/dbKey.ts`). Android auto-backup disabled so the key and DB never travel separately.
- `src/db/client.ts`: opens + keys the DB, verifies the key, enables WAL and foreign keys, runs Drizzle migrations. `DbProvider` gates the app until the DB is ready.
- `src/db/schema.ts`: all tables with UUID ids, ISO timestamps and soft delete; money in paise; required indexes. Added `parent_visit_id`, `thumbnail_path` for later steps.
- Migrations: `0000_init` (drizzle-kit) and `0001_search_index` (FTS5 virtual table with prefix indexes, hand-written).
- `src/features/search/indexer.ts`: `reindexVisit` rebuilds a visit's FTS row (OP no., hospital, doctor, department, text fields, tags, OCR text).
- `src/db/seed.ts`: `loadSampleData` (1 profile, 3 Kerala hospitals, 4 doctors, 12 visits, expenses, 2 upcoming follow-ups, placeholder images) and `clearAllData`.
- Settings key/value helpers with defaults. `@/` path alias.
- Tests: migrations apply, indexes exist, foreign keys enforced, FTS5 prefix search (Node's built-in SQLite).
- Not yet verified on a device: SQLCipher keying and Drizzle migrate need a new native build.

## Step 3 — UI kit

- `src/components/ui`: Button (4 variants, loading), Input (label/error/hint/"Detected — please check"), Card, Chip, Sheet (bottom sheet), EmptyState, DatePicker (native Android dialog, iOS sheet), AmountInput (emits integer paise), Toast + `ToastHost` (zustand store, undo action support).
- `src/lib/money.ts` (Indian grouping, paise parsing) and `src/lib/dates.ts` (dd MMM yyyy, follow-up presets, month bounds, days-left), `src/lib/strings.ts` (i18n-ready string table).
- All controls have 48dp targets and accessibility labels; light/dark via NativeWind.
- Dev-only gallery at `/ui-kit`.
- Tests: money formatting/parsing and date helpers (25 tests total passing).

## Step 4 — Onboarding, PIN/biometric lock, privacy overlay

- Onboarding flow (welcome → self profile → PIN create/confirm → biometrics + notification permission screens) gated with `Stack.Protected`; completion writes profile, PIN and `onboarding_done`.
- PIN stored as salted PBKDF2-SHA256 in secure store (`@noble/hashes`); 5 wrong PINs → 30 s cooldown persisted across restarts.
- Lock screen with PIN pad and auto biometric prompt; app locks on cold start and after `auto_lock_seconds` in the background.
- Opaque overlay whenever the app is inactive/background (recent-apps switcher shows no data).
- `useScreenSecurity` (FLAG_SECURE via expo-screen-capture) for the viewer and visit detail screens.
- Tabs shell (Home, Search, center +, Directory, Settings) with placeholders; shared `ProfileForm` (react-hook-form + zod).
- Tests: PIN hashing and lockout transitions (30 total).

## Step 5 — Hospitals & doctors (Directory tab)

- Directory tab: Hospitals | Doctors segments, search box, FlashList cards, add button with empty states.
- Hospital cards show phone (tap to call), OP timings, fee, **your latest OP number there**, last visit and visit count (stats via SQL window query, per current profile).
- Doctor cards: department, hospital, consulting days, fee, last visit.
- Detail screens list all visits (shared `VisitRow`), edit in a bottom sheet, delete blocked while visits exist (with a prompt to merge), and **merge duplicates** (moves visits + doctors, soft-deletes the source, re-indexes search).
- Reusable `HospitalFormSheet` / `DoctorFormSheet` (with `compact` mode for the add-visit flow), `PickerSheet`, `SegmentedControl`, `useDbQuery` (change-listener-driven reads), `listVisits` with filters.
- Dark/light navigation theme; every pushed screen is declared inside the lock-protected route group.

## Step 6 — Add visit form + file storage

- Single scrollable form: profile, documents-first (scan / photo / PDF thumbnails with per-document type chip, reorder, remove), searchable hospital & doctor pickers with inline "Add new" and recently-used-first order, OP number, date, department suggestions, visit type, reason/diagnosis/notes, follow-up quick chips, expense rows with total, create-on-type tags.
- `saveVisit`: copies files into private storage, then writes visit + documents + expenses + tags + FTS row in **one transaction** (files are removed again if it fails). Also `softDeleteVisit`/`restoreVisit` (undo) and `getVisitFormValues` for editing.
- File storage: images resized to max 1600 px / JPEG 0.8 with ~300 px thumbnails under `files/` in the app's private directory; PDFs copied as-is; DB stores relative paths.
- Unsaved-changes warning on back; zod validation (only profile + date required).
- Scan button uses the system camera for now (replaced by the in-app scanner in Step 9). Minimal visit detail placeholder until Step 8.

## Step 7 — Home timeline

- Header with greeting, profile switcher (avatar chip in the profile's color) and search shortcut.
- "Upcoming follow-ups" card (next 30 days: date, hospital, doctor, days left → opens the visit) and "Spent this month vs last month" card.
- FlashList timeline grouped by month (newest first); rows show date, hospital, doctor/department, monospace OP number, document-type icons with counts and a follow-up badge.
- Filter chips (All / OP tickets / Prescriptions / Lab reports / Bills) plus a filter sheet (hospital, doctor, date range, tag) with an active-count badge; pull to refresh; empty states.
- Temporary Settings stub with sample-data and clear-data buttons (replaced in Step 14); spending screen placeholder.

## Step 8 — Visit detail & document viewer

- Visit detail: hospital/doctor/department/date/type badge, **large monospace OP number card** with Copy and full-screen mode (screen kept awake only while open), documents grid grouped by type, reason/diagnosis/notes, follow-up (with "Mark follow-up done"), expenses with total, tags, and previous visits to the same hospital/doctor.
- Actions: Edit (same form, existing files/expenses/tags preserved), Add documents (camera / photos / PDF), Delete as soft delete with confirm and **Undo** toast.
- "Mark follow-up done" opens a pre-filled linked follow-up visit (same hospital, doctor, OP number); saving it clears the earlier visit's follow-up and its reminders.
- Document viewer: swipe between a visit's documents, pinch-zoom / pan / double-tap (swiping pauses while zoomed), PDF rendering, rotate (rewrites file + thumbnail), change type, extracted-text sheet with copy, share with a "leaving the secure app" confirm, delete.
- Screenshot blocking (FLAG_SECURE) on both screens, controlled by the setting (default on).

## Step 9 — Scanner, crop & on-device OCR

- `/scan`: full-screen camera with a document guide frame, flash toggle, capture button and gallery shortcut; EXIF orientation is baked in before cropping.
- Manual crop with four draggable corner handles plus 90° rotate, then "Use photo" hands the image back to the visit form.
- ML Kit on-device OCR (`@react-native-ml-kit/text-recognition`, needs a dev/EAS build) runs in the background on every new image; raw text is stored on the document and indexed for search.
- `extractOpTicketFields(text, knownHospitals)` — pure heuristics (no AI): OP No / O.P. No / UHID / Reg No / MRD No, dates (dd/mm/yyyy, dd-mm-yyyy, dd.mm.yy, dd MMM yyyy; ignores DOB), fuzzy match against saved hospitals (tolerates one-letter OCR typos) or an ALL-CAPS HOSPITAL/CLINIC line suggestion, department aliases, and Rs/₹/INR/Amount/Fee amounts. **35 unit tests.**
- Detected values only fill fields that are still empty (the date only if you haven't picked one), are highlighted "Detected — please check", and an unmatched hospital is offered as an "Add …" chip; a detected fee becomes a consultation expense.
- Note: the 7-of-10 real-ticket accuracy target can only be measured with real photos on a device; the unit tests use representative OCR text.

## Step 10 — Full-text search

- Search tab backed by the FTS5 `search_index` (OP number, hospital, doctor, department, reason, diagnosis, notes, tags and all OCR text), with prefix matching as you type (150 ms debounce) and results in relevance order.
- Each result is the visit row plus a highlighted snippet of the matching text.
- Safe query builder: user input becomes quoted prefix terms, so FTS operators/punctuation can never break a search.
- Quick filters: current profile / all profiles, document type, year (years taken from your data). Recent searches (last 8, clearable).
- Tests: query builder, snippet highlighting, and an index-performance test over 1,000 visits (< 300 ms per query, exact OP-number lookup).

## Step 11 — Follow-up reminders

- Setting a follow-up date schedules **two local notifications**: the evening before at the reminder time (default 7:00 PM) and 7:00 AM on the day. Text: "Follow-up tomorrow: Dr. {doctor} at {hospital}. OP No: {op_number}" (missing parts are skipped, no doubled "Dr.").
- Notification ids are stored on the visit; changing the date, clearing it, deleting or restoring a visit cancels/reschedules automatically (`syncVisitReminders`, called from every save/delete/undo path).
- **Reconcile on app start** re-schedules any future follow-up whose notifications are missing (reinstall, restored backup, cleared data); `rescheduleAllReminders` is ready for the Settings reminder-time change.
- Tapping a reminder opens the visit; if the app is locked the visit is parked and opened right after unlock, so the lock cannot be bypassed.
- Android channel "Follow-up reminders" (high importance); alerts also show while the app is open. Notifications are scheduled with the OS alarm service, so they fire offline and survive restarts.
- Tests: planning, 7 AM/evening times, month rollover, past-time dropping, message wording, id bookkeeping and reconcile decisions (12 tests).

## Step 12 — Spending screen & CSV export

- Spending screen (tap the home "Spent this month" card): last-12-months bars, year picker, year total, spend by category and by hospital, all as lightweight bars in Indian ₹ format (₹1,23,456).
- **Export a year as CSV** via the share sheet (confirmation first because it leaves the app). Amounts are exact decimals from integer paise, cells are RFC-4180 escaped, text starting with `= + - @` is defused against spreadsheet formula injection, and the temp file is deleted after sharing.
- Tests: CSV building/escaping, paise formatting, month ranges and zero-filling (98 tests total).

## Step 13 — Encrypted backup & restore

- **Create backup**: checkpoints the DB, bundles the encrypted database, every stored file and a manifest into a zip, then encrypts it into a single `.mhl` file → share sheet (Drive / Files / WhatsApp). Password min 8 characters, with a clear "no reset" warning.
- **Crypto** (`@noble`, pure JS): key = PBKDF2-HMAC-SHA256 (100,000 iterations, 16-byte random salt, stored in the header); data = chunked AES-256-GCM (1 MiB chunks, unique nonce per chunk, final-chunk flag authenticated) so large backups don't need to fit in memory and truncation/reordering/tampering is detected.
- **Restore**: pick a `.mhl`, enter password, confirm the replace-all warning. The current database and files are set aside and **rolled back automatically if anything fails**. The bundled database key is adopted into the secure store, the DB is reopened, and reminders are reconciled again so follow-ups fire on the new phone.
- A restored phone has no PIN, so the app shows a "choose a PIN" screen before any data is reachable.
- Home screen nudge when there is data and the last backup is missing or > 30 days old; "Last backup: X days ago" on the backup screen.
- Fixed: file writes now use synchronous handles (the async `File.write` was not being awaited in earlier steps).
- Tests: round trips across chunk boundaries (0…1000 bytes), wrong password, non-backup files, bit flips, truncation, chunk reordering, fresh salt/nonce, nudge rules (112 tests total).
- Not yet exercised on a device: zip/unzip of the real directory layout and the file swap. Please test one backup → restore cycle on a build.

## Step 14 — Settings, profiles, polish & performance

- **Settings tab**: profiles (view/edit self, add family members with relation, color, blood group, allergies; remove a non-default profile only when it has no visits), security (change PIN with cooldown-aware verification, biometrics toggle that confirms with a real prompt, auto-lock: immediately / 30 s / 1 / 2 / 5 min, screenshot blocking), reminder time (re-plans all upcoming follow-ups), appearance (System / Light / Dark, applied at startup), Spending, Backup & restore, About + privacy statement.
- **Developer section** (dev builds, and EAS preview/development builds via `EXPO_PUBLIC_DEV_TOOLS=1`): load sample data, **load 1,000 sample visits** (bulk generator with documents, expenses and search index) and **Clear all data** with double confirmation (also wipes the PIN and returns to onboarding).
- **Orphan file cleanup** once a day on open: unreferenced files older than a day, and files of documents deleted more than 14 days ago, are removed; Undo keeps working.
- `reindexAllVisits` for rebuilding the search index in one statement.
- Accessibility pass: every pressable has a role and label, 48 dp minimum targets, state announced for toggles/segments/chips, header roles on sections.
- Performance: FlashList everywhere lists can grow, thumbnails cached at ~300 px, counts fetched in batched queries, FTS prefix index. Measured in Node: < 300 ms for 1,000-visit searches (tests).
- Known limitation: React Native cannot cap system font scaling globally without wrapping every `Text`; layouts use min-heights and wrapping, so they tolerate larger text, but the 130 % cap is not enforced.
- Tests: orphan-cleanup planning (118 tests total).

## Step 15 — Docs, OTA policy & internal APK

- `README.md` (setup, dev build, APK build, structure, migrations, security notes, testing) and `docs/SCHEMA.md` (every table + how medicines, lab values, AI, sync, sharing and ABHA plug in).
- OTA updates stay available but **opt-in**: `checkAutomatically: "NEVER"` keeps the app free of network calls; Settings → "Check for app updates" contacts the update server only when tapped.
- EAS `preview` profile builds the internal APK (with developer tools enabled); `development` builds the dev client.

## Phase 2 — Smart extraction & medicine care

### Step 1 — Schema, migration and seeds

- Migration `0002_phase2_medicines_labs_ai`: tables `ai_jobs`, `ai_extractions`, `medicines`, `dose_logs` (unique per medicine + scheduled time), `lab_values`; `visits.follow_up_source` and `visits.ai_summary`.
- New settings keys (all off / defaulted): `ai_enabled`, `ai_send_images`, `ai_offer_seen`, four slot times, `missed_dose_after_minutes`.
- Bundled catalogs (code, not tables): 42 lab tests with aliases and typical ranges, and ~800 Indian brand → generic medicines with `findMedicine` / `searchMedicines`. The medicine catalog was written from general knowledge and should be reviewed by a pharmacist before release; it is used for autocomplete and spelling hints only.
- Tests: migration shape and dose-log uniqueness; catalog lookups.
- Not done yet: FTS index (medicine / lab names) and backup/restore for the new tables — Step 12.

### Steps 2–3 — Shared schemas, shorthand rules, backend

- `shared/schemas.ts` (zod; used by the app and the Edge Function): OP ticket, prescription, lab report and bill results, request and response envelopes, `safeParseResponse`.
- `shared/prompt.ts` (system prompt + user message builder) and `shared/parseWithRepair.ts` (validate, one repair retry).
- `src/features/medicines/shorthand.ts`: `1-0-1`, `1-1-1-1`, `½-0-½`, OD/BD/TDS/QID/HS/SOS, `x 5 days`, `5/7`, `1/52`, `1/12`, food timing (AC/PC), form words (Tab/Cap/Syp/Inj) — 55 tests.
- `supabase/`: `parse-document` Edge Function (auth, size limits, rate limit via `consume_quota`, 25 s timeout, provider interface, metadata-only logging), SQL migration for `usage`, `config.toml`, deploy steps. **Written but not deployed or run here** (no Deno / Supabase project available).

### Steps 4–5 — App client, redaction, queue

- `redactForAI` (21 tests), `apiClient` (20 s timeout, one retry, typed errors), NetInfo helper, anonymous Supabase session in secure store (chunked).
- Settings → Smart reading (AI): explanation, enable / send-images toggles, reads left today, "Read my old documents". One-time offer card after the first scan. Never enabled silently.
- `ai_jobs` queue: enqueue after save, backoff 30 s / 2 min, 3 attempts, runner on start / reconnect / foreground, status chips, Home "Ready to review (n)" banner, review queue.

### Steps 6–11 — Review, medicines, doses, refills, labs, follow-up

- Review screen for prescriptions, lab reports, OP tickets and bills with per-field confidence colours; confirm writes everything in one transaction and records `ai_extractions` (raw vs confirmed, fields changed).
- Medicines tab (Today / Current / Past), manual add/edit with catalog autocomplete, adherence (week, month, 7-day dots), "Took it now" for as-needed medicines.
- Dose notifications: one grouped notification per profile and time; Taken / Snooze 15 min / Skip actions; rolling 3-day schedule (`rescheduleDoseNotifications`, idempotent) topped up on start, foreground and medicine changes; missed doses; expired courses completed.
- Stock decrements on Taken; refill alert when stock covers ≤ N days; Home "Refills needed" card.
- Lab values with flags, units conversion for charts, Lab trends grid and per-test chart (reference lines, tap a point to open its report), manual add.
- Smart follow-up: from the prescription, with a regex fallback (`review after 2 weeks`, `1/52`, `1/12`, explicit dates). OP-ticket fee and bill items become expenses (mismatch warning over ₹1).

### Steps 12–13 — Integration and polish

- Visit detail: AI status chips, "Read with AI", medicines and lab results sections. Search index includes medicine and lab test names.
- Backup/restore: the database file is copied whole, so medicines, dose history and lab values round-trip (test added).
- Battery-optimisation / exact-alarm guide (Settings → Medicines → Reliable reminders). Search moved from the tab bar to a Home header screen to make room for Medicines.
- `docs/AI_PRIVACY.md`; README backend section; version 0.2.0.

### Known gaps (need a phone and/or your accounts)

- Edge Function not deployed; no real prescriptions parsed, so the "8 of 10 correct" target is unmeasured.
- Notification actions with the app fully closed, 7 straight days of reminders, and exact-alarm behaviour on Android 13+ need testing on a real phone. When the app is closed, a pressed action is applied the next time the app starts.
- Chart "shaded band" is drawn as two dashed reference lines.
- `rescheduleDoseNotifications` is covered through its pure planner tests; the notification/DB glue has no automated test.

### Multiple providers, model picker and usage

- Edge Function supports Anthropic and Gemini (`provider.ts`, pure helpers in `shared/providers.ts`); the server accepts only models in `shared/models.ts`.
- Settings → Smart reading → Model: choose provider + model; providers without a server key are shown as not set up.
- Usage per provider and model (reads and tokens, today and 30 days) from the server (`usage_model`, `my_usage()`), with an on-phone fallback when offline.
- Needs: SQL migration `20261118000100_usage_by_model.sql`, redeploy, and `GEMINI_API_KEY` for Gemini. Gemini model ids were not verified against Google's current list.

### Gemini only

- Claude models removed from the picker; the catalog is now Gemini 3.8 Flash (default) and Gemini 3.5 Flash Lite. Retired ids (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-3.1-pro-preview`) and any saved Claude choice fall back to Gemini 3.8 Flash.
- The Anthropic provider code stays in the function, so Claude can be re-added by listing models in `shared/models.ts`.

## Phase 3 — Assistant and insights (version 0.3.0)

- **Step 1:** migration `0003` (chat_threads, chat_messages, vitals, voice_notes, symptom_entries, visit_prep, doctor_summaries); new settings; search index includes voice transcripts and linked symptoms.
- **Step 2 – Vitals:** quick-add sheet with validation and "Are you sure?" for unusual values, a calm notice for readings far outside the usual range (never a diagnosis), unit conversion (kg/lb, °F/°C, mg/dL/mmol/L), charts (BP two lines; lab glucose shown on the sugar chart), daily reminders.
- **Step 3 – Dashboard:** next up, visits, spending vs last year, adherence with a 30-day dot calendar, key lab tiles, vitals, data health. Numbers computed locally and tested.
- **Step 4 – Doctor summary:** A4 PDF from an HTML template (expo-print), sections on/off, phone excluded by default, inline SVG trend lines, history list; offline QR (≤ 1,000 characters) with brightness boost.
- **Step 5 – Pre-visit prep:** since-last-visit summary (local), symptoms log, questions checklist with answer notes, reports to carry with an at-hospital viewer, checklist (fasting hint), notification 2 days before, "How did it go?" after the date.
- **Steps 6–9 – Assistant:** 11 local tools with zod-validated arguments, profile scoping, truncation and refs; `assistant` Edge Function (Gemini function calling, SSE streaming, 30 questions/day, thought signatures echoed); tool loop on the phone (≤ 5 rounds, redaction of every result, citation validation); local emergency detector (English + Malayalam); chat screens with streaming, citation chips, inline charts, suggested questions from real data, feedback, copy, ask again, quota.
- **Step 10 – Explain this:** on lab tests, visit lab results, documents' text and prescription review cards; general-term explanations cached on the phone.
- **Step 11 – Voice notes:** 16 kHz mono m4a recording (offline, 10 minutes max, keep-awake, level meter, pause/resume), player (seek, ±10 s, 1×/1.5×), `transcribe` Edge Function (audio never stored, 30 min/day), transcription queue, transcript editing, summarise, "Find medicines/follow-up" → review → confirm.
- **Step 12:** "Suggest questions" (AI) on the prep screen.
- **Step 13:** backups include voice audio and the new tables; option to leave chats out; vital and prep reminders re-created after restore; `docs/AI_PRIVACY.md` updated; 25-question eval set and `npm run eval:assistant`.

### Deviations from the brief

- Assistant and transcription use **Gemini 3.8 Flash** (Anthropic was removed in Phase 2); the provider interface is kept.
- The transcription queue is `voice_notes.transcript_status = 'pending'` instead of `ai_jobs` (whose rows require a document).
- Vitals are not in the per-visit search index (they belong to no visit); the assistant reads them with `get_vitals`.
- Doctor summaries are stored in `doctor_summaries`, not as documents (documents must belong to a visit).
- Recording from the Add-visit form is not offered (the visit does not exist yet); record from the visit or from Home.
- The Android home-screen widget (stretch) was not built.

### Not verified here

- No run against the deployed functions (this environment cannot reach the Supabase project): the eval, streaming on a
  phone, Gemini function calling with the real schema, transcription, PDF rendering and QR scanning are untested.
- Recording, playback, notifications and brightness need a device build.

### Ask tab, PIN removal, cloud backup

- **Ask** is now a bottom tab, always available. The first time, a one-time card explains what is sent and turns smart reading on; it no longer needs a Settings switch.
- **Remove PIN lock** (Settings → Security): asks for the current PIN, then opens the app without one. "Turn PIN lock on" brings it back. The database stays encrypted at rest.
- **Cloud backup** (Settings → Cloud backup): automatic, client-side-encrypted, incremental backup after any change (debounced, Wi-Fi only by default), recovery key, back up now, restore (also on the first-run screen of a new phone), delete cloud copy. New `cloud-backup` Edge Function, private `cloud-backups` bucket.
- **Cloud backup now uses an email and password account** instead of a recovery key. Keys are derived from the password on the phone (one for login, one to wrap a random data key), so the server never sees the password or can read the backup. Change password re-wraps the key. Restore on a new phone: first screen → "Restore from cloud backup". Sign-up needs the project's email-confirmation setting handled (see README).
