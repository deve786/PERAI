# Smart reading (AI): privacy

Smart reading is **off by default**. Nothing leaves the phone until the user turns it on in
Settings → Smart reading (AI). The app works fully offline without it.

## What is sent

For each document the user chooses to read (or that is queued after saving, when smart reading is on):

| Item                                                                 | Sent?                                                                      |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Text read from the paper by on-device OCR, **after redaction**       | Yes                                                                        |
| Document type hint (OP ticket, prescription, lab report, bill)       | Yes                                                                        |
| Today's date and locale (`en-IN`)                                    | Yes                                                                        |
| Names of the user's saved hospitals and doctors (to match spelling)  | Yes                                                                        |
| The photo of the paper                                               | **No**, unless "Send images (better for handwriting)" is on (≤ 2 MB, JPEG) |
| Profile details (name, date of birth, allergies, blood group, phone) | No                                                                         |
| Visit history, other documents, expenses, medicines already saved    | No                                                                         |

## What is redacted before sending

Done on the phone by `redactForAI` (`src/features/ai/redact.ts`, unit-tested):

- the profile's name and each word of it → `[PATIENT]`
- Indian mobile numbers (with or without +91 / 0) and the profile's own phone → `[PHONE]`
- e-mail addresses → `[EMAIL]`
- 12-digit Aadhaar-like and 14-digit ABHA-like numbers → `[ID]`
- address lines (an "Address:" label, or a PIN code on a line that reads like an address) → `[ADDRESS]`

Doctor and hospital names, OP numbers, dates, doses and lab values are kept because they are needed to read the paper.
Redaction is best-effort pattern matching: it cannot catch a private detail written in an unusual way, and
**it does not apply to the optional photo**, which shows the paper exactly as it is.

## Who receives it

Requests go to our own backend (a Supabase Edge Function, `supabase/functions/parse-document`), which forwards the
text to the Anthropic Claude API. The app never holds an API key. The user is identified only by an anonymous
Supabase session (no account, no e-mail), stored in the phone's secure keychain.

## What the server stores, and for how long

- **Not stored:** OCR text, images and results exist in memory for the duration of one request (≤ 25 s) and are discarded.
- **Never logged:** the function logs only metadata — anonymous user id, document type, token counts, latency, error code.
- **Stored:** a counter per anonymous user per day and per minute (`usage`, `usage_minute`) to enforce the limits of
  50 reads a day and 10 a minute. Minute rows are deleted after an hour.
- The model provider processes the request under its own terms; review them before enabling the feature for others.

## What is stored on the phone

- `ai_jobs.result_json`: what the AI read, until the user reviews it (kept after, as an audit trail).
- `ai_extractions`: what the AI said vs what the user confirmed, for accuracy tracking. Never uploaded.
- Everything is inside the encrypted database and the encrypted backup.

## The user stays in control

- Nothing the AI reads is saved, and no reminder is created, until the user confirms it on the review screen.
- The app never suggests doses, diagnoses or changes to medicines; it only records what the document says.
- Turning smart reading off stops all sending immediately. Queued jobs are kept but not processed.

## Phase 3: health assistant, voice notes, suggested questions

### Assistant (chat)

The assistant uses a **tool loop that runs on the phone**. The database is never uploaded.

1. The phone sends your question (and the last few questions and answers) to the `assistant` Edge Function.
2. The model replies with a request such as "list visits to Taluk Hospital" (a _tool call_).
3. The phone runs that query on its own encrypted database, **redacts** the matching rows with `redactForAI`
   (name, phone, e-mail, ID numbers, address lines) and sends only those rows back.
4. Steps 2–3 repeat at most 5 times; then the model must answer. Every fact it states cites a record ref
   (`[[visit:…]]`); refs that did not come from a tool result are removed on the phone.

Each tool is scoped to the profile you are viewing. `get_profile_summary` returns age, sex, blood group, allergies and
conditions — never the name or phone. Tool results are capped at about 4,000 tokens each.

**Emergencies** (chest pain, trouble breathing, stroke signs, heavy bleeding, fainting, poisoning, suicidal thoughts;
English and common Malayalam words) are detected on the phone and **never sent**: the app shows the 108 card instead.

"Explain this" sends the question plus the record you are looking at (redacted). Explanations of general terms
(e.g. what TSH measures) are cached on the phone so repeat taps send nothing.

"Suggest questions" (pre-visit prep) sends a short, redacted summary of what changed since the last visit.

### Voice notes

Recording works offline and the audio stays on the phone. Only when **Transcribe voice notes** is on, the audio file
is sent to the `transcribe` Edge Function, passed to the speech-to-text model (Gemini), and dropped from memory as soon
as the transcript returns. It is never written to storage or logs. Audio cannot be redacted: names spoken aloud are
in the recording. "Summarise" and "Find medicines/follow-up" send the (redacted) transcript text.

### What the server keeps

Counters only: questions per day (`assistant_usage`), seconds of audio per day (`transcribe_usage`), and per-model
reads/tokens (`usage_model`). Errors are logged as metadata (status code, model) in `ai_error_log`, pruned after 7 days.
No message text, tool results, answers, transcripts or audio are stored or logged.

### On the phone

Chats (questions, answers, the tool results used, citations, feedback) are stored in the encrypted database. They are
included in backups unless **Include assistant chats in backup** is turned off.

### Provider terms

The assistant and transcription use Google Gemini. On Google's free tier, prompts may be used to improve Google's
products; paid (billing-enabled) use has different terms. Check the current Gemini API terms before relying on the
free tier for real health records.

## Cloud backup

Optional, with an **email and password** account (Supabase Auth). Everything is encrypted **on the phone** before it
is uploaded, so the server stores only ciphertext.

- The phone derives two independent keys from your password (PBKDF2-SHA256, 100,000 rounds, different salts): one is
  sent to the server as the account password (so the server never sees your real password), the other wraps a random
  **data key**. The data key encrypts the database snapshot, a manifest and every document, thumbnail and voice note
  (AES-256-GCM); file names are keyed hashes. The wrapped data key (`key.enc`) is stored next to them, and the SQLCipher
  database key sits inside the encrypted manifest.
- Backups run about a minute after any add, change or delete, on Wi-Fi only by default. Documents are uploaded once;
  the database snapshot is re-uploaded each time. Limit 400 MB. Each account has its own private folder.
- **There is no password reset for the backup.** The server cannot decrypt it, so a forgotten password means the backup
  cannot be opened. Changing the password (while signed in) re-wraps the data key without re-uploading documents.
- Whether email addresses are verified depends on the project's Supabase Auth settings (a mail server is needed for
  confirmation emails). Use an address you control and remember it.
- "Delete my cloud backup" removes every object. The data key is also kept in the phone's secure keychain.
- Bookkeeping (what was uploaded) is kept in a file outside the database so it never triggers a backup itself.
