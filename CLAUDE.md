# PERAI - Multi-Source Data Integration Project

## Project Overview

PERAI is a Personal AI Memory and Expense Tracking application built with React Native (Expo). The app combines intelligent note-taking with financial management, using Google Gemini AI for extraction and natural language processing.

## Core Technology Stack

- **Framework**: React Native 0.86.3 with Expo SDK ~57.0.23
- **Database**: SQLite (expo-sqlite) with WAL mode
- **AI**: Google Gemini API (gemini-3.5-flash-lite)
- **Backend Sync**: Supabase
- **Language**: TypeScript

## Recent Enhancement: Multi-Source Data Integration

### What Was Built

A comprehensive multi-source data integration system that enhances the existing Ask tab with the ability to query across:

1. **Personal Memories** (existing) - notes, tasks, reminders captured by user
2. **Expense Data** (existing) - spending and income records
3. **Documents** (NEW) - uploaded PDFs, DOCX, TXT files, and images
4. **Websites** (NEW) - scraped web content from tracked URLs
5. **Telegram** (NEW) - messages from connected Telegram channels

### New Files Created

#### Core Infrastructure
- `src/sources/schema.ts` - Database schema for documents, websites, and Telegram
- `src/sources/client.ts` - Database client initialization for sources DB
- `src/sources/types.ts` - TypeScript interfaces for all source types

#### Data Source Handlers
- `src/sources/documents.ts` - Document upload, chunking, and retrieval
- `src/sources/websites.ts` - Website scraping and content extraction
- `src/sources/telegram.ts` - Telegram channel integration via Bot API
- `src/sources/extractors.ts` - Text extraction from various file formats (NEEDED)

#### Enhanced AI & Retrieval
- `src/sources/multiSourceRetrieval.ts` - Unified retrieval across all sources
- `src/ai/askEnhanced.ts` - Enhanced Ask with multi-source support

#### UI
- `app/data-sources.tsx` - Management screen for documents, websites, and Telegram

### Architecture

**Two SQLite Databases:**
1. `perai.db` - Original database (memories, expenses, settings)
2. `perai_sources.db` - New database for multi-source data

**Document Processing:**
- Upload → Store → Extract text → Chunk into ~1000 char pieces with 200 char overlap → Index
- Chunks enable better retrieval for long documents

**Website Scraping:**
- Fetch HTML → Extract text content → Store
- Auto-refresh capability based on configured intervals

**Telegram Integration:**
- Bot API based (requires bot token and channel admin access)
- Incremental sync (fetches only new messages since last sync)
- Stores message text and metadata

**Enhanced Ask Flow:**
1. User asks question
2. System searches all 5 sources in parallel
3. AI synthesizes answer with evidence from all relevant sources
4. UI shows answer + evidence cards from each source type

### Key Features

- **Unified Search**: Single query searches across memories, expenses, documents, websites, and Telegram
- **Evidence Attribution**: AI cites which sources were used (M0, D1, W2, T3 format)
- **Chunk-based Retrieval**: Long documents are searchable via overlapping chunks
- **Auto-refresh**: Websites can automatically re-scrape on configured intervals
- **Telegram Sync**: Incremental message fetching with channel tracking

## Implementation Phases

### ✅ PHASE 1: Core Infrastructure (COMPLETED)
- [x] Database schema for documents, websites, Telegram
- [x] Database client and initialization
- [x] TypeScript types and interfaces
- [x] UUID generation utility

### ✅ PHASE 2: Document System (COMPLETED)
- [x] Document picker integration
- [x] File storage in app directory
- [x] Text chunking algorithm (1000 chars, 200 overlap)
- [x] Document metadata storage
- [x] Chunk storage and indexing
- [x] Document search functionality

### ✅ PHASE 3: Website Scraping (COMPLETED)
- [x] HTML fetching with proper headers
- [x] Text extraction from HTML (no external deps)
- [x] Title extraction (from <title> or <h1>)
- [x] Website metadata storage
- [x] Search functionality for website content
- [x] Refresh capability
- [x] Auto-refresh for stale websites

### ✅ PHASE 4: Telegram Integration (COMPLETED)
- [x] Bot API integration
- [x] Channel configuration storage
- [x] Message fetching and parsing
- [x] Incremental sync logic
- [x] Message search functionality
- [x] Message count tracking

### ✅ PHASE 5: Multi-Source Retrieval (COMPLETED)
- [x] Parallel retrieval from all sources
- [x] Unified context building
- [x] Evidence formatting for UI
- [x] Source type tracking

### ✅ PHASE 6: Enhanced Ask Integration (COMPLETED)
- [x] Enhanced ask function with multi-source support
- [x] Source ID citation (M0, D1, W2, T3)
- [x] Evidence filtering (only cited sources)
- [x] Conversation history preservation
- [x] JSON schema for structured responses

### ✅ PHASE 7: UI Implementation (COMPLETED)
- [x] Data sources management screen
- [x] Tab navigation (Documents/Websites/Telegram)
- [x] Document upload UI
- [x] Website add/refresh UI
- [x] Telegram channel add/sync UI
- [x] List views for all source types
- [x] Delete/refresh actions

### ✅ PHASE 8: Text Extraction (COMPLETED)
- [x] `src/sources/extractors.ts` implements `extractText(fileUri, fileType)`
- [x] TXT read directly, PDF/DOCX via the text extractor, images via Gemini OCR

### ✅ PHASE 9: Integration (COMPLETED)
- [x] Sources DB initialised in app startup (`app/_layout.tsx`)
- [x] Data Sources screen reachable from More
- [x] `askAIEnhanced` wired into the Ask tab

### 🔲 PHASE 10: Polish & Optimization (PENDING)
- [ ] Loading states for long operations
- [ ] Better error messages
- [ ] Retry logic for failed scrapes
- [ ] Background refresh for websites
- [ ] Background sync for Telegram
- [ ] Performance optimization for large document sets
- [ ] File size limits
- [ ] Chunk size tuning

## Current Branch

`master`

## Answer Accuracy — rules to keep

The Ask tab answers from records, so the ways it can be wrong are specific.
These were each the cause of a real wrong answer; do not undo them.

1. **Never put worked examples with concrete data in a prompt.** The enhanced
   prompt once carried sample voyages with real-looking dates. The model
   recited one of them — "01/11/2026, MV Arabian Sea" — as a fact about a
   schedule that said no such thing. Rules in prompts, never facts.
2. **The model must not do arithmetic over a list if the app can do it first.**
   Totals per month, per category and per place are worked out in
   `buildChatContext` so an answer is a lookup. Asked to add rows up itself it
   used the pre-refund column and dropped entries, and gave a different total
   each time the same question was asked.
3. **`spent` is net of refunds and paybacks; `billedAmount` is not a total.**
   A ticket bought for someone who paid it back is ₹0 of spending.
4. **Memories are rendered by `renderMemory`,** which includes whether an entry
   is still to do or done. A short rendering that drops it makes every
   "what's still left" question wrong.
5. **Retrieval must rank.** Document, website and Telegram search score by how
   many distinct search terms match, and drop sources well below the best
   match. An unranked OR over every word matched "the" in every document.
6. **An answer is only `found` when it is traceable** to a cited source or to
   the expense block. Something merely being retrieved is not evidence.

## Shared UI pieces — reuse, don't rebuild

Everything below ships over the air: no gesture or animation library, only
React Native's own `Animated`, `PanResponder`, `Modal` and `react-native-svg`.
A new native dependency would need a full APK build, not an OTA.

- **Charts** live in `src/components/charts/` on the root theme
  (`@/ThemeContext`): `TrendBars` (previous-period ghost bars, touch to
  inspect), `CalendarHeatmap`, `Waterfall`, `Sparkline`, `StatTile`,
  `ProgressRing`, `CountUp`, `RankedCategories`. Their arithmetic is in
  `src/charts/chartLogic.ts`, which is pure and tested in `test-logic.ts`.
- **The heatmap's colour steps were validated** with the dataviz skill's
  validator in `--ordinal` mode in both themes. Don't change `HEAT_ALPHAS`
  without re-running it — the palest step must clear 2:1 against the card.
- **Undo, not "are you sure?"**: `showSnackbar()` (`src/snackbarStore.ts`).
  Work that's hard to reverse (expense delete) goes in `onCommit` and only
  runs once the Undo window has passed.
- **`BottomSheet` / `SheetAction`** for quick looks and menus; **`SwipeRow`**
  for row actions (it also exposes them to screen readers).
- **The Ask pill** shows only on screens that register what they're about with
  `useProvideAskContext()`. Without context it would only cover a row's figure.

## What's Not Done

1. **Testing** - `scripts/test-ai.ts` covers the single-source `askAI` only;
   the multi-source path cannot be imported under plain Node, so it is checked
   by hand against the live API.
2. **Error Handling** - thin in places outside the Ask flow.

## CareVault (merged in)

CareVault, the health-records locker, is a module inside this app. Don't mix it with PERAI's own code.

- Code: `src/carevault` (import as `@cv/...`, shared AI protocol as `@shared/...`) and `app/carevault` (routes live under `/carevault`). Entry: More > Health. Settings: one PERAI Settings (`app/settings.tsx`) with a Health section that opens the health-only page (`app/carevault/(tabs)/settings.tsx`, drawn with PERAI components). Backup: one screen, `app/account.tsx` (notes, money and health together); `/expense/account` redirects there.
- Data: its own SQLCipher database `myhealth.db` (Drizzle migrations, key in secure store). It never touches `perai.db`, `spendly.db` or `perai_sources.db`. Its PIN lock re-engages when you leave the section.
- Styling: NativeWind/`className` is used **only** in `src/carevault` and `app/carevault`. PERAI screens use `StyleSheet` and `@/ThemeContext`.
- Backend: its own Supabase project. Set `EXPO_PUBLIC_CAREVAULT_SUPABASE_URL` and `EXPO_PUBLIC_CAREVAULT_SUPABASE_ANON_KEY` (not the PERAI ones). Edge functions and migrations are kept in `carevault-backend/`.
- Native: `expo-sqlite` is built with SQLCipher + FTS for the whole app. This needs a full APK build, not OTA. The "no new native dependency" rule above no longer holds for this release.
- Tests: `npm test` is PERAI's own; `npm run test:carevault` is CareVault's jest suite. `jest-environment-node` is pinned to 29.7.0: with 30.x, jest tears down by reading Expo's lazy `structuredClone`/`fetch` globals and the DB suites fail to start. CareVault's live-API eval (`eval/`) is not carried over.

### CareVault: things that already bit us — do not undo

- **Android zip adds a folder's *contents*, not the folder.** A backup made from `[manifest, db/, files/]` holds `myhealth.db` and `documents/…` at the archive's top level. Restore (`restoreBackup` in `src/carevault/features/backup/service.ts`) finds the manifest and database anywhere and gathers loose entries into `files/`. Don't go back to looking only for `db/` and `files/`.
- **`File.move()` / `Directory.move()` change the object's `uri`.** Never reuse an object after moving it; build a new one from the path (see `swapInData`). Moving a folder onto an existing folder puts it *inside* it.
- **After a restore the orphan-file cleanup is paused** (`pauseOrphanCleanup`) so files are not deleted before the database that refers to them is open.
- **One backup account.** Health cloud backup uses PERAI's own Supabase session (`src/sync/healthBackup.ts`); the password only opens the health data key. The `cloud-backup` edge function and `cloud-backups` bucket live in PERAI's Supabase project (`supabase/functions/cloud-backup`, `supabase/cloud_backup.sql`). AI features (smart reading, assistant, voice) stay off until `EXPO_PUBLIC_CAREVAULT_SUPABASE_*` point at a project that has those functions.
- **Ask reads health records** (`src/sources/health.ts`, ranking in `healthLogic.ts`, cited as `H0…`), controlled by the `ask_include_health` setting. The prompt tells the model never to diagnose or advise on medicines.
- OTA updates published to the `preview` channel share one `runtimeVersion` with the SDK 57 builds; bump it with the next native build.
