export interface ChangelogEntry {
  version: string;
  build?: number;
  type?: 'build' | 'ota';
  date: string; // YYYY-MM-DD
  time?: string; // e.g. "09:23 AM"
  highlights: string[];
}

/** Newest first. Add a new entry here with every release that changes user-visible behaviour. */
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.61.3',
    build: 234,
    type: 'ota',
    date: '2026-12-18',
    time: '11:51 AM',
    highlights: [
      'Ship dropdown shows only MV and HSC passenger ships',
    ],
  },
  {
    version: '1.61.2',
    build: 233,
    type: 'ota',
    date: '2026-12-18',
    time: '11:45 AM',
    highlights: [
      'Ticket requests: notifications 1 day, 1 hour and 30 minutes before booking opens',
    ],
  },
  {
    version: '1.61.1',
    build: 232,
    type: 'ota',
    date: '2026-12-18',
    time: '11:40 AM',
    highlights: [
      'Ticket requests: choose the ship from a list, and save when booking opens (date and time)',
    ],
  },
  {
    version: '1.61.0',
    build: 231,
    type: 'ota',
    date: '2026-12-18',
    time: '11:31 AM',
    highlights: [
      'Ticket requests: save who asked you to book a ticket, which day and from where to where, and share the list when booking',
    ],
  },
  {
    version: '1.60.9',
    build: 230,
    type: 'ota',
    date: '2026-12-17',
    time: '01:52 PM',
    highlights: [
      'Health visits: a suggested medicine now fills its usual strength and the times, days and food timing from the paper',
    ],
  },
  {
    version: '1.60.8',
    build: 229,
    type: 'ota',
    date: '2026-12-17',
    time: '01:20 PM',
    highlights: [
      'Health visits: medicine form set to Tablet from T., a note on what each written medicine is usually for, and optional suggestions for the complaint',
    ],
  },
  {
    version: '1.60.7',
    build: 228,
    type: 'ota',
    date: '2026-12-17',
    time: '01:12 PM',
    highlights: [
      'Health visits: Check the prescription with AI on a saved visit\'s Medicines tab',
    ],
  },
  {
    version: '1.60.6',
    build: 227,
    type: 'ota',
    date: '2026-12-17',
    time: '01:05 PM',
    highlights: [
      'Health visits: medicines are filled from the OP ticket, a Fetch medicines button on saved visits, and the message pop-up looks right again',
    ],
  },
  {
    version: '1.60.5',
    build: 226,
    type: 'ota',
    date: '2026-12-17',
    time: '12:48 PM',
    highlights: [
      'Health visits: handwritten OP tickets can be read with AI (optional, one photo, only when you tap), and Add photo now opens the crop screen reliably',
    ],
  },
  {
    version: '1.60.4',
    build: 225,
    type: 'ota',
    date: '2026-12-17',
    time: '12:12 PM',
    highlights: [
      'Health visits: Save button stays above the keyboard, every photo can be cropped freely, OP ticket details fill in more reliably',
    ],
  },
  {
    version: '1.60.3',
    build: 224,
    type: 'ota',
    date: '2026-12-14',
    time: '08:03 AM',
    highlights: [
      'Ticket reminders: stricter ship-name matching, and no midnight \'booking opens\' alert when a notice gives no hour',
    ],
  },
  {
    version: '1.60.2',
    build: 223,
    type: 'ota',
    date: '2026-12-14',
    time: '06:41 AM',
    highlights: [
      'Ticket reminders understand the Lakshadweep ticket-booking notices: your ship\'s line, when booking opens, and a reminder 5 minutes before',
    ],
  },
  {
    version: '1.60.1',
    build: 222,
    type: 'ota',
    date: '2026-12-14',
    time: '06:12 AM',
    highlights: [
      'Ticket reminders: websites checked every 15 minutes even with the app closed; Check now button',
    ],
  },
  {
    version: '1.60.0',
    build: 221,
    type: 'ota',
    date: '2026-12-14',
    time: '05:09 AM',
    highlights: [
      'Ticket reminders: pick a ship (and day, places) and get a notification when tickets are released on Telegram or a tracked website',
    ],
  },
  {
    version: '1.59.1',
    build: 220,
    type: 'ota',
    date: '2026-12-13',
    time: '12:23 PM',
    highlights: [
      'Money tab: upcoming bills only open when a bill is due within 5 days; otherwise folded',
    ],
  },
  {
    version: '1.59.0',
    build: 219,
    type: 'ota',
    date: '2026-12-13',
    time: '10:46 AM',
    highlights: [
      'Ship tracker opens instantly: each post is read once as it arrives. Fix a wrong ship name with \'Same ship as…\' or \'Not a ship\'',
    ],
  },
  {
    version: '1.58.5',
    build: 218,
    type: 'ota',
    date: '2026-12-13',
    time: '10:33 AM',
    highlights: [
      'Ship tracker: correct names from 5 years of posts, opens instantly',
    ],
  },
  {
    version: '1.58.4',
    build: 217,
    type: 'ota',
    date: '2026-12-13',
    time: '10:13 AM',
    highlights: [
      'Ship tracker: ships grouped as Ships, Vessels, MSV and Others',
    ],
  },
  {
    version: '1.58.3',
    build: 216,
    type: 'ota',
    date: '2026-12-13',
    time: '10:08 AM',
    highlights: [
      'Ship tracker: fix wrong ship names and spellings',
    ],
  },
  {
    version: '1.58.2',
    build: 215,
    type: 'ota',
    date: '2026-12-13',
    time: '09:52 AM',
    highlights: [
      'Ship tracker: one entry per ship, no more Revised/Departure duplicates',
    ],
  },
  {
    version: '1.58.1',
    build: 214,
    type: 'ota',
    date: '2026-12-13',
    time: '09:40 AM',
    highlights: [
      'Ship tracker no longer freezes; reads the last 60 days',
    ],
  },
  {
    version: '1.58.0',
    build: 213,
    type: 'ota',
    date: '2026-12-13',
    time: '09:24 AM',
    highlights: [
      'Ship tracker: pick a ship to see where it is now, where it goes next and where it has been',
    ],
  },
  {
    version: '1.57.0',
    build: 212,
    type: 'ota',
    date: '2026-12-13',
    time: '08:08 AM',
    highlights: [
      'Bill and premium reminders: 10, 5, 3, 2, 1 days before and on the day',
    ],
  },
  {
    version: '1.56.0',
    build: 211,
    type: 'ota',
    date: '2026-12-13',
    time: '08:01 AM',
    highlights: [
      'Transfer money between your own accounts',
    ],
  },
  {
    version: '1.55.0',
    build: 210,
    type: 'ota',
    date: '2026-12-13',
    time: '07:55 AM',
    highlights: [
      'Recurring bills: repeat every few months or yearly, change the schedule later',
    ],
  },
  {
    version: '1.54.0',
    build: 209,
    type: 'ota',
    date: '2026-12-06',
    time: '02:17 PM',
    highlights: [
      'Keywords button and on/off switch on the CareVault build; startup safety; Telegram alerts fixes',
    ],
  },
  {
    version: '1.53.0',
    build: 208,
    type: 'ota',
    date: '2026-12-06',
    time: '12:18 PM',
    highlights: [
      'Keywords: on/off switch, Keywords button on Record tab, startup safety',
    ],
  },
  {
    version: '1.52.2',
    build: 207,
    type: 'ota',
    date: '2026-12-05',
    time: '03:33 AM',
    highlights: [
      'Telegram: phone alerts for photo/PDF matches; Check now button reports what it found',
    ],
  },
  {
    version: '1.52.1',
    build: 206,
    type: 'ota',
    date: '2026-12-02',
    time: '12:51 AM',
    highlights: [
      'Telegram: check keywords right after new posts; recover from stuck sync; phone alerts if server has not',
    ],
  },
  {
    version: '1.52.0',
    build: 205,
    type: 'build',
    date: '2026-12-01',
    time: '01:22 PM',
    highlights: [
      'Fix: include the Firebase file so server push can register',
    ],
  },
  {
    version: '1.51.0',
    build: 204,
    type: 'build',
    date: '2026-12-01',
    time: '12:46 PM',
    highlights: [
      'Instant Telegram keyword alerts from the server (push notifications)',
    ],
  },
  {
    version: '1.50.1',
    build: 203,
    type: 'ota',
    date: '2026-12-01',
    time: '12:06 PM',
    highlights: [
      'SIP form simplified: name, amount, date, profit, bank',
    ],
  },
  {
    version: '1.50.0',
    build: 202,
    type: 'ota',
    date: '2026-12-01',
    time: '11:47 AM',
    highlights: [
      'SIP on the stock itself; recurring income and bills in one tabbed screen',
    ],
  },
  {
    version: '1.49.0',
    build: 201,
    type: 'ota',
    date: '2026-12-01',
    time: '11:37 AM',
    highlights: [
      'Shop rules: note text sets the shop automatically',
    ],
  },
  {
    version: '1.48.0',
    build: 200,
    type: 'ota',
    date: '2026-12-01',
    time: '11:31 AM',
    highlights: [
      'Automatic monthly salary, SIP and bank for recurring bills',
    ],
  },
  {
    version: '1.47.0',
    build: 199,
    type: 'ota',
    date: '2026-12-01',
    time: '08:38 AM',
    highlights: [
      'Custom Telegram sync interval; background checks on the new APK',
    ],
  },
  {
    version: '1.46.0',
    build: 198,
    type: 'build',
    date: '2026-12-01',
    time: '08:37 AM',
    highlights: [
      'Background Telegram keyword checks with the app closed, custom sync interval',
    ],
  },
  {
    version: '1.45.0',
    build: 197,
    type: 'ota',
    date: '2026-12-01',
    time: '07:23 AM',
    highlights: [
      'Telegram alerts: open the matched post in full from the notification',
    ],
  },
  {
    version: '1.44.0',
    build: 196,
    type: 'ota',
    date: '2026-12-01',
    time: '07:17 AM',
    highlights: [
      'Telegram alerts: from now on or between dates for each keyword',
    ],
  },
  {
    version: '1.43.0',
    build: 195,
    type: 'ota',
    date: '2026-12-01',
    time: '06:52 AM',
    highlights: [
      'Telegram keyword alerts with notifications',
    ],
  },
  {
    version: '1.42.2',
    build: 194,
    type: 'ota',
    date: '2026-11-26',
    time: '03:51 PM',
    highlights: [
      'More > Set shop by note: give old expenses a shop name in one step',
    ],
  },
  {
    version: '1.42.1',
    build: 193,
    type: 'ota',
    date: '2026-11-26',
    time: '03:44 PM',
    highlights: [
      'Removed the Load sample data and Remove sample data options',
    ],
  },
  {
    version: '1.42.0',
    build: 192,
    type: 'ota',
    date: '2026-11-26',
    time: '03:16 PM',
    highlights: [
      'Expenses: new Shop name field; shops you\'ve used before show in a dropdown',
    ],
  },
  {
    version: '1.41.2',
    build: 191,
    type: 'ota',
    date: '2026-11-25',
    time: '05:08 PM',
    highlights: [
      'expenses now back up to the main PERAI project; existing expenses upload once on first sync',
    ],
  },
  {
    version: '1.41.1',
    build: 190,
    type: 'ota',
    date: '2026-11-03',
    time: '12:10 PM',
    highlights: [
      'Borrow and lend: show all saved people',
    ],
  },
  {
    version: '1.41.0',
    build: 189,
    type: 'ota',
    date: '2026-11-02',
    time: '03:52 PM',
    highlights: [
      'Record: choose date and priority before saving',
    ],
  },
  {
    version: '1.40.1',
    build: 188,
    type: 'ota',
    date: '2026-11-02',
    time: '03:43 PM',
    highlights: [
      'Date and priority now on the add screen',
    ],
  },
  {
    version: '1.40.0',
    build: 187,
    type: 'ota',
    date: '2026-11-02',
    time: '03:35 AM',
    highlights: [
      'Loans: enter the amount actually returned or paid back',
    ],
  },
  {
    version: '1.39.1',
    build: 186,
    type: 'ota',
    date: '2026-11-01',
    time: '11:53 AM',
    highlights: [
      'Notes: add many dates to one note (e.g. every haircut)',
    ],
  },
  {
    version: '1.39.0',
    build: 185,
    type: 'ota',
    date: '2026-11-01',
    time: '11:47 AM',
    highlights: [
      'Notes: date, optional description, AI category from title',
    ],
  },
  {
    version: '1.38.1',
    build: 184,
    type: 'ota',
    date: '2026-11-01',
    time: '11:43 AM',
    highlights: [
      'Split into items: keep the grand total fixed option',
    ],
  },
  {
    version: '1.38.0',
    build: 183,
    type: 'ota',
    date: '2026-11-01',
    time: '11:39 AM',
    highlights: [
      'Notes: keep plain notes with your own categories',
    ],
  },
  {
    version: '1.37.0',
    build: 182,
    type: 'ota',
    date: '2026-10-30',
    time: '12:01 AM',
    highlights: [
      'ATM withdrawal: take cash out of a bank into your wallet',
    ],
  },
  {
    version: '1.36.1',
    build: 181,
    type: 'ota',
    date: '2026-10-29',
    time: '10:00 AM',
    highlights: [
      'Fix cloud backup stuck on sample bills (invalid uuid error)',
    ],
  },
  {
    version: '1.36.0',
    build: 180,
    type: 'ota',
    date: '2026-10-29',
    time: '06:09 AM',
    highlights: [
      'Loans: pay with Cash/UPI/Card/Bank, pick the bank, balances move',
    ],
  },
  {
    version: '1.35.0',
    build: 179,
    type: 'ota',
    date: '2026-10-29',
    time: '05:47 AM',
    highlights: [
      'Split into items under the amount, weight per item; sample data removal also removes places and people, deletes for real',
    ],
  },
  {
    version: '1.34.0',
    build: 178,
    type: 'ota',
    date: '2026-10-28',
    time: '09:32 PM',
    highlights: [
      'New look: comparison charts, calendar heatmap, money waterfall, budget pace ring, swipe rows with Undo, entry sheet, smarter Ask loading, long-press tab shortcuts',
    ],
  },
  {
    version: '1.33.6',
    build: 177,
    type: 'ota',
    date: '2026-10-28',
    time: '08:54 PM',
    highlights: [
      'Remove sample data: More > Remove sample data finds and removes only the sample rows. Loading sample data now asks first.',
    ],
  },
  {
    version: '1.33.5',
    build: 176,
    type: 'ota',
    date: '2026-10-28',
    time: '08:34 PM',
    highlights: [
      'Answers now laid out as a table: dates in a gutter, amounts in a column, each place under its own heading, with totals broken down into their parts',
    ],
  },
  {
    version: '1.33.4',
    build: 175,
    type: 'ota',
    date: '2026-10-28',
    time: '07:57 PM',
    highlights: [
      'Ask answers now come from your records, not from prompt examples: correct net totals, right documents cited, accurate dates',
    ],
  },
  {
    version: '1.33.3',
    build: 174,
    type: 'ota',
    date: '2026-10-28',
    time: '01:23 PM',
    highlights: [
      'allow payback amount greater than expense',
    ],
  },
  {
    version: '1.33.2',
    build: 173,
    type: 'ota',
    date: '2026-10-28',
    time: '11:39 AM',
    highlights: [
      'Fix calculation edge cases, bank linkages, trip paybacks, and insights',
    ],
  },
  {
    version: '1.33.1',
    build: 172,
    type: 'ota',
    date: '2026-10-28',
    time: '10:14 AM',
    highlights: [
      'Add running balance to bank passbook, fix refund alert banner, remove morning briefing',
    ],
  },
  {
    version: '1.33.0',
    build: 171,
    type: 'ota',
    date: '2026-10-28',
    time: '09:55 AM',
    highlights: [
      'Payback reduces spend, day expense totals, bank statements and net worth passbook',
    ],
  },
  {
    version: '1.32.0',
    build: 170,
    type: 'build',
    date: '2026-10-27',
    time: '09:26 PM',
    highlights: [
      'Fix Kotlin lifecycle in expo-text-extractor and build APK',
    ],
  },
  {
    version: '1.31.0',
    build: 169,
    type: 'build',
    date: '2026-10-27',
    time: '08:19 PM',
    highlights: [
      'Add on-device Google ML Kit offline OCR for payment screenshots',
    ],
  },
  {
    version: '1.30.65',
    build: 168,
    type: 'ota',
    date: '2026-10-27',
    time: '07:56 PM',
    highlights: [
      'Deploy offline models and UPI parser enhancements',
    ],
  },
  {
    version: '1.30.64',
    build: 167,
    type: 'ota',
    date: '2026-10-27',
    time: '07:53 PM',
    highlights: [
      'Support seamless offline models for record filing and UPI payments',
    ],
  },
  {
    version: '1.30.63',
    build: 166,
    type: 'ota',
    date: '2026-10-27',
    time: '06:53 PM',
    highlights: [
      'Revert to stable FIN-OS release',
    ],
  },
  {
    version: '1.30.62',
    build: 165,
    type: 'ota',
    date: '2026-10-27',
    time: '08:24 AM',
    highlights: [
      'Remove Auto-Import Ticket PDF and streamline refund alert, spend health, and smart insights into compact cards',
    ],
  },
  {
    version: '1.30.61',
    build: 164,
    type: 'ota',
    date: '2026-10-26',
    time: '11:26 PM',
    highlights: [
      'Remove trip pack modal and sea weather banner',
    ],
  },
  {
    version: '1.30.60',
    build: 163,
    type: 'ota',
    date: '2026-10-26',
    time: '11:03 PM',
    highlights: [
      'Sea state alerts, trip pack generator, island hop circuit, and smart financial insights',
    ],
  },
  {
    version: '1.30.59',
    build: 162,
    type: 'ota',
    date: '2026-10-26',
    time: '10:29 PM',
    highlights: [
      'Fix log expense button width, future milestone reminder scheduling, and circuit timeline display',
    ],
  },
  {
    version: '1.30.58',
    build: 161,
    type: 'ota',
    date: '2026-10-26',
    time: '09:59 PM',
    highlights: [
      'Fix false MV Kavaratti ship detection and render timeline card for voyage schedules',
    ],
  },
  {
    version: '1.30.57',
    build: 160,
    type: 'ota',
    date: '2026-10-26',
    time: '09:21 PM',
    highlights: [
      'Fix header overlap, OCR text cleanup, timeline parsing, and expense navigation',
    ],
  },
  {
    version: '1.30.56',
    build: 159,
    type: 'ota',
    date: '2026-10-26',
    time: '08:53 PM',
    highlights: [
      'Island travel copilot, timetable timeline cards, financial health & refund watchdog',
    ],
  },
  {
    version: '1.30.55',
    build: 158,
    type: 'ota',
    date: '2026-10-26',
    time: '10:41 AM',
    highlights: [
      'Fix Telegram public channel sync and add live bridge channel verification',
    ],
  },
  {
    version: '1.30.54',
    build: 157,
    type: 'ota',
    date: '2026-10-26',
    time: '10:24 AM',
    highlights: [
      'Telegram live bridge message sync and media extractor',
    ],
  },
  {
    version: '1.30.53',
    build: 156,
    type: 'ota',
    date: '2026-10-26',
    time: '10:04 AM',
    highlights: [
      'Add bridge fallback, fix channel sync, and recover missing messages',
    ],
  },
  {
    version: '1.30.52',
    build: 155,
    type: 'ota',
    date: '2026-10-26',
    time: '09:33 AM',
    highlights: [
      'Fix Telegram sync channel ID mismatch and recover all new posts',
    ],
  },
  {
    version: '1.30.51',
    build: 154,
    type: 'ota',
    date: '2026-10-25',
    time: '09:45 PM',
    highlights: [
      'Support Telegram Media Bridge on base runtime',
    ],
  },
  {
    version: '1.30.50',
    build: 153,
    type: 'ota',
    date: '2026-10-25',
    time: '09:38 PM',
    highlights: [
      'Add Telegram Media Bridge PDF automatic table extraction',
    ],
  },
  {
    version: '1.30.49',
    build: 152,
    type: 'ota',
    date: '2026-10-25',
    time: '08:51 PM',
    highlights: [
      'Fix voyage start date lay up parsing and add document detail guidance',
    ],
  },
  {
    version: '1.30.48',
    build: 151,
    type: 'ota',
    date: '2026-10-25',
    time: '08:48 PM',
    highlights: [
      'Fix voyage start date for #### idle days and document attachment answers',
    ],
  },
  {
    version: '1.30.47',
    build: 150,
    type: 'ota',
    date: '2026-10-25',
    time: '08:08 PM',
    highlights: [
      'Telegram media extraction & direct document attachments with PDF link',
    ],
  },
  {
    version: '1.30.46',
    build: 149,
    type: 'ota',
    date: '2026-10-25',
    time: '08:06 PM',
    highlights: [
      'Extract full photo OCR and document abstracts with Telegram PDF links',
    ],
  },
  {
    version: '1.30.45',
    build: 148,
    type: 'ota',
    date: '2026-10-25',
    time: '07:50 PM',
    highlights: [
      'Show extracted photo OCR text and on-demand AI scan',
    ],
  },
  {
    version: '1.30.44',
    build: 147,
    type: 'ota',
    date: '2026-10-25',
    time: '07:39 PM',
    highlights: [
      'Fix Telegram channel deletion sync with Supabase',
    ],
  },
  {
    version: '1.30.43',
    build: 146,
    type: 'ota',
    date: '2026-10-25',
    time: '07:32 PM',
    highlights: [
      'Telegram media counts and extracted photo OCR & document viewer',
    ],
  },
  {
    version: '1.30.42',
    build: 145,
    type: 'ota',
    date: '2026-10-25',
    time: '06:27 PM',
    highlights: [
      'Support automated Telegram document & photo downloading with Gemini cargo extraction',
    ],
  },
  {
    version: '1.30.41',
    build: 144,
    type: 'ota',
    date: '2026-10-25',
    time: '04:24 PM',
    highlights: [
      'Fix RegExp parenthesis error, number voyages per entry, and fix current ship location reasoning',
    ],
  },
  {
    version: '1.30.40',
    build: 143,
    type: 'ota',
    date: '2026-10-25',
    time: '03:11 PM',
    highlights: [
      'Support per-vessel extracted timelines, direct & indirect voyages, and complete Kochi-to-Kochi circuits',
    ],
  },
  {
    version: '1.30.39',
    build: 142,
    type: 'ota',
    date: '2026-10-25',
    time: '02:01 PM',
    highlights: [
      'Fix ship schedule voyage tracing, return legs, lay up dates, and duration calculations',
    ],
  },
  {
    version: '1.30.38',
    build: 141,
    type: 'ota',
    date: '2026-10-25',
    time: '09:34 AM',
    highlights: [
      'Show all scraped pages with URLs and per-page data view for websites',
    ],
  },
  {
    version: '1.30.37',
    build: 140,
    type: 'ota',
    date: '2026-10-25',
    time: '09:25 AM',
    highlights: [
      'Display release date and time for each build and update in What\'s new',
    ],
  },
  {
    version: '1.30.36',
    build: 139,
    type: 'ota',
    date: '2026-10-25',
    time: '09:23 AM',
    highlights: [
      'Permanently clear and delete documents in cloud and local',
    ],
  },
  {
    version: '1.30.35',
    build: 138,
    type: 'ota',
    date: '2026-10-25',
    time: '09:16 AM',
    highlights: [
      'Fix document deletion touch handling and remove indexed chunks',
    ],
  },
  {
    version: '1.30.34',
    build: 137,
    type: 'ota',
    date: '2026-10-25',
    time: '09:05 AM',
    highlights: [
      'Display build numbers and release types (OTA Update vs New Build) in What\'s new screen',
    ],
  },
  {
    version: '1.30.33',
    build: 136,
    type: 'ota',
    date: '2026-10-25',
    time: '08:50 AM',
    highlights: [
      'Telegram auto-update: automatically checks for updates in background every 5 minutes (customizable to 5m, 15m, 30m, 1h, or Off in Data Sources)',
      'Incremental Telegram sync: only checks and downloads brand-new messages since your last sync, taking ~0.2s when up to date and saving battery and mobile data',
    ],
  },
  {
    version: '1.30.32',
    build: 135,
    type: 'ota',
    date: '2026-10-25',
    highlights: [
      'Deep multi-page website crawler: automatically crawls and extracts all subpages under a website instead of just the landing page',
      'Intelligent subpage retrieval: feeds up to 8,000 characters of relevant subpage content and tables directly into Ask RAG prompts',
      'Live crawling progress indicator showing page count during scraping in Data Sources',
    ],
  },
  {
    version: '1.30.31',
    build: 134,
    type: 'ota',
    date: '2026-10-25',
    highlights: [
      'Draft message while generating: text field remains active so you can type your next question in advance while an answer is generating',
      'Response time badge: displays precise duration (⚡ e.g. 1.2s) on completed answers in Ask tab',
      'Hallucination tag: automatically detects ungrounded or fabricated details and flags them with an inline ⚠️ Unverified tag',
    ],
  },
  {
    version: '1.30.30',
    build: 133,
    type: 'ota',
    date: '2026-10-25',
    highlights: [
      'Cohesive document chunk stitching: ensures markdown schedules and voyage tables across page breaks stay intact',
      'Model grounding improvements to eliminate date hallucinations in travel schedules',
    ],
  },
  {
    version: '1.30.28',
    build: 131,
    type: 'ota',
    date: '2026-10-25',
    highlights: [
      'Groq multi-model support: switch between GPT OSS 120B, Qwen 3.8 27B, and Gemini Flash Lite in Settings',
      'Faster RAG generation with top open-source reasoning models',
    ],
  },
  {
    version: '1.30.0',
    build: 100,
    type: 'build',
    date: '2026-10-24',
    highlights: [
      'Multi-Source Data Hub: search across uploaded Documents (PDF, Word, TXT, Images), Websites, and Telegram channels',
      'Gemini Vision OCR: automatic OCR extraction for posters, timetables, and schedules in English & Malayalam',
      'Unified search in Ask tab with source citations and evidence badges',
    ],
  },
  {
    version: '1.18.0',
    date: '2026-10-19',
    highlights: [
      'Fixed: a finished or struck-through entry showing in Recently Added or Coming Up on Home now shows struck through there too, instead of looking like it\'s still open',
      'If the person an expense was tagged "for" pays you back, say so — same amount or a different one — and pick which bank it landed in; it\'s recorded and that bank\'s balance goes up to match',
      'Ask can now answer anything about an expense, not just the basics — who it was for, which bank, and whether (and how much) was refunded or paid back',
      'Fixed: History, Analytics and Insights no longer show the category name twice on an entry with no title',
      'Added a Ticket type field too — Flight, Ship, Cinema, Train, Bus, Event, or one you add yourself',
      'Added a Ticket category: track cancellations and refunds, splitting the refund by however many of the people on it got their money back',
      'Paying by UPI now asks which bank it came from, and that bank\'s balance drops to match — the same for income (credits the bank) and for paying back or being repaid on a borrow/loan',
      'A group\'s box now takes instructions as well as tasks: "push buy sunscreen to friday", "make the cab high priority", "gym kazhinju" — shown as before → after and applied only once you confirm',
      'An instruction typed in a group can only ever reach that group\'s own entries',
      'What you just added is shown back as a card — like Record does — with UNDO, and EDIT when it is a single entry',
      'A change made from a group offers Undo too, saying what it touched',
    ],
  },
  {
    version: '1.17.0',
    date: '2026-10-16',
    highlights: [
      'Make a group on its own: name it first and fill it later, from the Groups page or straight from Record (＋ NEW GROUP)',
      'Add several tasks at once inside a group — "book tickets, pack bags, get cash" becomes three, instantly, with no waiting',
      'Typed tasks read their own dates: "table parcel by tomorrow 9am" is saved as Table parcel, due tomorrow at 9 — tonight, friday, 5 November, in 3 days and nale all work too',
      'Or say them: spoken tasks are understood first, so "book tickets tomorrow and pack bags on Friday" lands two tasks on two days',
      'The ✨ button beside ADD reads typed text the way the Record tab does — several events at once, amounts, people and places, and a purchase still lands in Expense',
      'Rename a group by editing its heading — every entry in it moves with it',
      'Delete a group, choosing whether to keep its entries or delete them too',
      'Hold any task in a group to edit or delete it; tap still ticks it off',
      'Record now has a Groups button beside Lists and Timeline',
      'Fixed: a task added during the day no longer reads as overdue the moment you write it — with no time said, it lands later today rather than at nine this morning',
      'Fixed: editing a task title or a group name and then leaving the screen now keeps the change, and a SAVE button shows while one is unsaved',
      'Popups are the app\'s own now, not Android\'s — holding a task, deleting a group, settling a loan, scanning a bill all ask in the app\'s own type and colours',
      'A group\'s add box now has CLEAR while typing and CANCEL while listening, the same as Record',
      'Malayalam typed into a group is read properly rather than stored as typed, so it is written down in whichever language Settings says',
    ],
  },
  {
    version: '1.15.0',
    date: '2026-10-16',
    highlights: [
      'Groups: keep the tasks of one job together — a trip, a move, a week at work — with a finish line. More → Groups lists them, overdue first',
      'Say it in one breath: "for the Kozhikode trip: book tickets, pack bags, get cash" files all three under that group. The review screen shows the group and lets you change it for every entry at once',
      'Inside a group you can type tasks straight in, one line each, with no waiting; tick them off, tick off everything left, or ungroup without deleting any of the work',
      'Any entry can be put into a group, or taken out, from its own screen',
      'Ask now hears instructions it used to answer as questions: "make the electricity bill high priority", "the dinner at Paragon was actually 1450", "rename it to…", "cancel the gym reminder"',
      'Ask fixes: an instruction that adds and changes now does both, a delete no longer removes Undo from the other changes beside it, "move it to Fitness" works on entries, and spending from the last year can be corrected rather than only the last four months',
    ],
  },
  {
    version: '1.14.0',
    date: '2026-10-15',
    highlights: [
      'Manglish, spoken or typed: say "nale rahul-ne kaanaan undu" or "innale 500 roopa petrol adichu" and it is understood, with amounts like "randu ayiram" and "anjuru" read as numbers',
      'Settings → Voice language: keep your phone\'s own, or pick English (India), Malayalam, or Mixed; Settings → Save titles in chooses English or the language you spoke',
      'Asking in Malayalam works without a translation step — "innale entha chelavaayathu" is answered straight from your record, and the answer comes back in the language you asked in',
      'Ask can now reschedule, tick off, reopen, re-prioritise, correct an amount, change a category, add a new entry or delete — each shown as before → after before anything happens',
      'Manglish instructions too: "dentist nale maattu", "gym kazhinju", "aa entry delete cheyyu"',
      'Nothing is applied silently: unknown entries, dates already gone and batches over 20 are refused, an unclear instruction is asked about, and anything reversible offers Undo',
    ],
  },
  {
    version: '1.13.0',
    date: '2026-10-15',
    highlights: [
      'Trip Spending: Link expenses directly to trip memories, auto-suggest expenses during trip dates, and view multi-currency totals & category breakdowns',
      'Ask Trip Costs: Ask "how much did I spend on my Kozhikode trip" or "what did the Goa trip cost" in Ask for instant totals',
      'Category Budgets: Set monthly budget limits per category, see spending progress bars, and receive 80% and 100% threshold alerts',
    ],
  },
  {
    version: '1.12.0',
    date: '2026-10-15',
    highlights: [
      'Net Worth & Wealth Hub: Track money across Bank accounts, Stocks, Cash, Crypto, and custom assets',
      'Flexible Total Wealth Filters: Instantly view your total amount with or without Money Lent, Stocks, and liabilities',
      'Borrow & Lend tracking: Record money borrowed or lent with transaction dates, repayment tracking, and status chips',
      'Ask can now do things, not just answer: say "mark the bank call done", "push everything to tomorrow", "delete last week\'s coffee expenses" or "set my budget to 20k"',
      'Every change is shown for confirmation first, with the exact entries it would touch — and anything reversible gets an Undo afterwards',
      'Asking questions costs exactly what it did before: an instruction is recognised on the phone, so only a real command spends an extra call',
      'Insights now splits into two tabs, Expense and PERAI, so each half reads on its own',
      'Added "What do these mean?" to Insights, explaining Captured, Spent, Net, Overdue, Day streak and the rest in plain words',
    ],
  },
  {
    version: '1.11.0',
    date: '2026-10-15',
    highlights: [
      'New Insights tab: one review of both halves of the app — what you spent, what you captured, what is still open, with charts and a comparison against the period before',
      'One app, one navigation: the mode switch is gone and every screen now lives in a single tab bar',
      'Expense is now the second tab, Calendar the third',
      'Calendar decluttered: no more duplicate summary bars, and a day with nothing on it stays quiet',
      'Quick Note and Brain Dump merged into a single capture box — it always picks apart everything you say',
      'Upcoming Bills only appears once you actually have a recurring bill',
      'Fixed receipt scanning, which had stopped working after Gemini retired the model it used',
    ],
  },
  {
    version: '1.0.14',
    date: '2026-10-14',
    highlights: [
      'AI Expense Title Generation: one-tap "AI Title" button generates a clean title from your split items, category, and notes',
      'Moved AI button to Expense Title for quick title suggestions',
      'Cleaner split items workflow without unwanted item naming popups',
    ],
  },
  {
    version: '1.0.13',
    date: '2026-10-14',
    highlights: [
      'Split items strictly take their names from the expense title',
      'No random or hallucinated item names',
      'Splitting into items immediately seeds with the expense title',
    ],
  },
  {
    version: '1.0.12',
    date: '2026-10-14',
    highlights: [
      'AI item naming for split items: automatically generates and names items from your expense title',
      'Replaces existing or placeholder item names with clean AI names',
      'One-tap "AI name items" button in the split items section',
    ],
  },
  {
    version: '1.0.11',
    date: '2026-10-14',
    highlights: [
      'Tag person / For user: tag who a purchase was for with one tap',
      'Saved people: remembered automatically so you never have to re-type',
      'Search expenses by tagged person in History',
      'AI Diagnostics & live log viewer in Settings',
    ],
  },
  {
    version: '1.0.10',
    date: '2026-10-14',
    highlights: [
      'Added this "What\'s New" screen (Settings → What\'s New)',
    ],
  },
  {
    version: '1.0.9',
    date: '2026-10-14',
    highlights: [
      'Category always resolves to a real one now — falls back to "Other" instead of leaving a stale or unrelated category selected',
    ],
  },
  {
    version: '1.0.8',
    date: '2026-10-14',
    highlights: [
      'Swipe left to delete, right to edit, on any expense or income row',
      'AI can invent a brand-new category instead of forcing everything into "Other"',
      '"Add expense" is now the primary button on Home; "Add income" is a smaller secondary link',
      'Fixed category auto-pick not updating when editing an existing expense\'s title',
    ],
  },
  {
    version: '1.0.7',
    date: '2026-10-14',
    highlights: [
      'AI suggests a category when typing a title the keyword list doesn\'t recognise, with a loading indicator',
    ],
  },
  {
    version: '1.0.6',
    date: '2026-10-14',
    highlights: [
      'Optional backup to your account (Settings → Backup) — syncs automatically after every add, edit, or delete',
      'Home now shows spend vs. last month',
    ],
  },
  {
    version: '1.0.5',
    date: '2026-10-14',
    highlights: [
      'Switched every entry to a unique ID, laying the groundwork for backup and multi-device sync',
    ],
  },
  {
    version: '1.0.4',
    date: '2026-10-14',
    highlights: [
      'In-app confirmation dialog replaces the native delete pop-up',
      'Delete button added directly in view mode, not just long-press',
    ],
  },
  {
    version: '1.0.3',
    date: '2026-10-14',
    highlights: [
      'Income tracking: new Add Income screen, income/net stats on Home, merged History feed',
      'Tapping an entry now opens it to view first; edit and long-press-delete are separate actions',
    ],
  },
  {
    version: '1.0.1',
    date: '2026-10-13',
    highlights: [
      'Added a separate Notes field alongside Title',
      'CSV export updated to match',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-10-13',
    highlights: [
      'Spendly is born — expense tracking with categories, recurring expenses, and a chat assistant',
    ],
  },
];
