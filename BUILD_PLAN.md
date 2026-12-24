# EMI Reminder App: build plan

How to build what `REQUIREMENTS.md` describes. IDs such as R1 and M5 point to that file.

## 1. How the app is put together

```
Office PC
┌──────────────────────────────────────────────────────────────┐
│ Window (React)     This month, Customers, Import, Settings   │
│        │ typed calls only                                    │
│ Main process (Node), keeps running in the tray               │
│   Excel or typed in ─► database ─► reminder engine ─► queue  │
│                          ▲              ▲               │    │
│                   "Received" tick    daily timer        │    │
└─────────────────────────────────────────────────────────┼────┘
                                                          ▼
                           sender interface: simulate │ WhatsApp │ SMS
```

- The window only shows things and asks for actions. It never touches the database, files or internet.
- The reminder engine decides who gets what. It has no database or internet code, so it is easy to test.
- The timer runs the engine and the queue. It works with the window closed.
- The queue is the only part that sends. Every safety check runs there again just before sending.

## 2. Tools

| Part | Choice | Why |
|---|---|---|
| App shell | Electron with `electron-vite`, React, TypeScript | One language throughout, can run in the tray and start with Windows |
| Database | SQLite through Node's built-in `node:sqlite` | One file on the PC, nothing extra to compile on Windows |
| Excel | SheetJS 0.20.3 from its own site | Reads old `.xls` files as well as `.xlsx` |
| Input checks | Zod | Same checks for forms, import and calls between window and main |
| Tests | Vitest, plus Playwright for one full run | Quick to run after each phase |
| Installer | `electron-builder` (NSIS) | Makes one `.exe` setup file |
| Keys | Electron `safeStorage` | Uses Windows' own encryption |

Notes for setup:

- `node:sqlite` was checked with Node 22.24 and Electron 45.8, on Linux. The same code ran in both. Node 22 prints an "experimental" warning, which is harmless. Check it on Windows in Phase 0.
- Install SheetJS with `npm i https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. The `xlsx` package on npm is stuck at 0.18.5 and `npm audit` reports known security issues in it. ExcelJS cannot open `.xls`.
- Start from the current `electron-vite` React and TypeScript template and keep the versions it picks. Commit the lockfile.
- The installer is unsigned for now, so Windows will show a warning. A signing certificate can come later.

## 3. Folder layout

```
src/
  main/            app start, window, tray, IPC handlers
    db/            connection, migrations, one file of queries per table
    services/      import, payments, scheduler, queue, backup, export
    senders/       types.ts, simulate.ts, whatsapp.ts, sms.ts, fast2sms-client.ts
  core/            pure logic: schedule, status, reminders, templates, mobile
  preload/         the typed bridge
  renderer/        React screens
  shared/          Zod schemas and types
tests/
  core/  db/  senders/  e2e/
  fixtures/        fake sample sheets only
```

## 4. Decisions that must not drift

### Dates

Every function in `core/` that depends on the date takes `today` as an input. Nothing in `core/` reads the clock. The time zone is always `Asia/Kolkata`.

Work out each due date from the first one and the due day, not from the previous due date. Otherwise 31 Jan becomes 28 Feb and then stays on the 28th.

### First EMI date

1. Due day = the day from the due date column, otherwise the day of the start date.
2. If the end date is within one day of start date plus tenure, the first EMI is in the month after the start.
3. Otherwise count the calendar months from start to end. If that equals the tenure, the first EMI is in the month after the start. If it is one less, the first EMI is in the starting month.
4. Anything else, or a first EMI before the start date, sets `needs_check`.
5. With no end date, the first EMI is in the month after the start. With no tenure, use the months from start to end.

The table in REQUIREMENTS section 6 has the test cases.

### Paid EMIs on import

Try these in order and stop at the first one the sheet has: number of EMIs paid, paid-up-to date, overdue amount divided by the EMI. An overdue amount that is not a whole number of EMIs goes to "needs checking".

If none is there, create a payment with source `assumed` for each EMI due before today. Do this only for agreements that are new to the app. When staff say a customer is N behind, undo the latest N assumed payments with the reason "marked as behind", and set `dues_checked`.

### Reminder engine

`planReminders(today, agreements, settings, marks)` returns the messages to create. For each EMI that is not received, with `d` as days since the due date:

1. **Upcoming**, when `d` is from `-before_days` to `-1`. In "once" mode, skip if already sent. In "daily" mode, skip if already sent today.
2. **Due today**, when `d` is 0.
3. **Overdue**, when `d` is above 0. Take the latest chosen day that has passed. Skip if already sent.
4. Merge all overdue EMIs of an agreement into one message with the total.
5. Keep one message for each agreement and channel each day. Overdue wins, then due today, then upcoming.
6. Leave out paused customers and agreements marked `needs_check`.
7. Overdue always uses SMS, whatever channel is chosen.

Worked example for an EMI due 5 Feb 2027, not received, with overdue days 3 and 7:

| App is on | "5 days, once" | "5 days, every day" |
|---|---|---|
| 30 Jan | Nothing | Nothing |
| 31 Jan | Upcoming | Upcoming |
| 1 to 4 Feb | Nothing | Upcoming, each day |
| 5 Feb | Due today | Due today |
| 6 and 7 Feb | Nothing | Nothing |
| 8 Feb | Overdue, day 3 | Overdue, day 3 |
| 12 Feb | Overdue, day 7 | Overdue, day 7 |

If the PC was off from 30 Jan and comes back on 3 Feb, both modes send one upcoming reminder that day. If it comes back on 14 Feb, both send only the day 7 overdue reminder.

### No duplicates

Create the message and its `reminder_marks` in one database transaction. The unique index is the real protection. An overdue message creates a mark for every EMI it covers, including earlier days it replaces. Use Electron's single-instance lock so two copies can never run.

### Timer

- Check once a minute.
- Run when the chosen time has passed, it is before 7:00 pm, and today's run is not finished.
- At 7:00 pm, cancel whatever is still queued. The engine decides fresh the next day.
- After an import, a settings change or a new customer, plan again for today.
- Closing the window hides it. "Quit" in the tray asks first, because reminders stop.

### Queue

One message at a time:

```
queued → sending → sent → delivered → read
                 ↘       ↘ failed (staff can retry, WhatsApp can fall back to SMS)
app closed while "sending" → check_needed (staff decide)
```

Save `sending` before calling the provider. On start-up, turn any leftover `sending` into `check_needed`. A timeout also becomes `check_needed`, because the provider may have accepted the message.

**Checks just before each send:** mode allows it, number is on the test list if in Test numbers mode, time is between 8:00 am and 7:00 pm, EMI is still not received, customer is not paused, template is allowed on this channel.

### Sender interface

```ts
interface Sender {
  channel: 'sms' | 'whatsapp' | 'call'
  send(m: OutgoingMessage): Promise<
    | { ok: true; providerMessageId: string }
    | { ok: false; reason: string; kind: 'bad_number' | 'auth' | 'balance' | 'network' | 'rejected' | 'unknown' }
  >
  fetchStatus?(providerMessageId: string): Promise<'sent' | 'delivered' | 'read' | 'failed'>
}
```

`auth` and `balance` pause all sending. `network` before the request leaves puts the message back to `queued`. `unknown` becomes `check_needed`.

## 5. What Anant has to arrange

Claude Code cannot do these. Start the first two today.

- [ ] A sample Excel export from the client, with fake names, due dates and paid EMIs if their software has them (Phase 2)
- [ ] A Fast2SMS account, with a WhatsApp Business app number connected to it. This needs a Facebook account and a working website with the brand name (Phase 5)
- [ ] The two WhatsApp templates sent for approval as soon as the number is connected, in the "utility" category. Approval time is not in our hands
- [ ] The client's DLT registration, if they do not have one (needed before any real customer gets an SMS)
- [ ] Two or three test phones whose owners agreed to get messages

For testing, connect our own spare WhatsApp Business number first. Switch to the client's number later in Settings.

## 6. MVP phases

Each phase is one Claude Code session. Run the check, commit, then start the next phase in a fresh session.

### Phase 0: Project setup
**Session:** Sonnet

- Create the app from the template, with the folder layout above. The template tool wants an empty folder, so create it in a subfolder and move it up, keeping the three `.md` files
- Add the database connection, a migration runner and a `settings` table
- Add scripts: `dev`, `test`, `typecheck`, `lint`, `build:win`
- Add `.gitignore` for databases, backups, `.env` and any spreadsheet outside `tests/fixtures`

**Check:** the app opens on Windows, a setting survives a restart, a database test passes, and `build:win` makes an installer that runs.
**Commit:** `phase-0: project setup, database and installer`

### Phase 1: Customers and EMI schedule
**Session:** Opus, because the date logic sits here

- All tables from REQUIREMENTS section 8, as migrations
- `core/`: mobile numbers, schedule, EMI status
- Screens: company details, customers, agreements, customer page
- Covers C1, C3 to C7, S1 to S5

**Check:** tests for C6, S1, S3 and every row of the first EMI table. Add a customer by hand and see the correct 12 EMI dates.
**Commit:** `phase-1: customers and EMI schedule`

### Phase 2: Excel import
**Session:** Sonnet

- Read, match columns, preview, confirm, remember the match, blank sheet to download
- Paid EMIs from the sheet, assumed payments, and the "Check old dues" list
- Fixtures: a clean sheet, a messy one, an `.xls`, a `.csv` and a 5,000-row sheet
- Covers I1 to I12

**Check:** tests for each fixture. Importing twice gives 0 changes. An agreement that started 8 months ago with no paid information has no overdue EMIs. Marking it 2 behind gives exactly 2. Importing next month's sheet does not mark an unpaid EMI as paid.
**Commit:** `phase-2: excel import`

If the client's sample has not arrived, build with our own blank sheet. Column matching means only the match changes later.

### Phase 3: Received tick and reminder engine
**Session:** Opus, because this decides who gets messaged

- "This month" screen with the tick, undo and history
- Reminder settings, message wording, and the 7-day preview
- `planReminders` with marks. Nothing is sent in this phase
- Covers P1 to P5, R1 to R6, M4, M6, M7

**Check:** tests for the whole worked example in both modes, including the "PC was off" cases. Tick a customer and see them leave the 7-day preview.
**Commit:** `phase-3: received tick and reminder engine`

### Phase 4: Automatic sending, simulated
**Session:** Opus

- Timer, queue, tray icon, start with Windows, single copy, the three modes
- Simulate sender and the message log
- Covers M1 to M3, M5, M8 to M12, N3, X1

**Check:** tests for M3, M5, M8, M9 and M10 with a fake clock. By hand: set a time two minutes ahead, close the window, and see simulated messages in the log. Kill the app during a send and see `check_needed`.
**Commit:** `phase-4: automatic sending in simulate mode`

### Review before anything real is sent
**Session:** a fresh Opus session that did not write the code

Ask it to look only for ways to message the wrong person, message twice, message outside hours, message someone who has paid, or leak customer data or keys. Fix what it finds.
**Commit:** `review-1: fixes before live sending`

### Phase 5: WhatsApp API
**Session:** Sonnet

- Store the provider key with `safeStorage`, sender settings, test number list, "Send test message"
- WhatsApp sender with the phone number ID and template IDs from Settings
- Ask for results after 1 minute, 10 minutes and 1 hour, then once the next morning
- Daily limit setting, starting at 250 people
- Only the upcoming and due-today messages. Block overdue in the sender as well as in the engine
- Covers C2, N1, N2, N4, N5

| Need | Call |
|---|---|
| Send | `GET https://www.fast2sms.com/dev/whatsapp` with the key in the `Authorization` header |
| Parameters | `message_id` (template), `phone_number_id`, `numbers` (10 digits), `variables_values` joined with `\|` |
| Success | `{ "status": true, "request_id": "..." }`. Save the `request_id` |
| Result of one message | `GET https://www.fast2sms.com/dev/whatsapp/{request_id}` |
| Results by date | `GET https://www.fast2sms.com/dev/whatsapp_logs?from=YYYY-MM-DD&to=YYYY-MM-DD`, for the last 3 days |

The docs show `accepted` and `delivered` as results and do not list the rest or any error replies. Send a few test messages, including one to a number without WhatsApp, save the real replies with numbers removed, and build the handling and tests from those. Treat any result you have not seen before as unclear, not as failed.

These calls put customer details in the web address, so never write the full address to a log.

Docs: [send](https://docs.fast2sms.com/reference/sendwhatsappmessage), [one result](https://docs.fast2sms.com/reference/fetch-reports-manually), [logs](https://docs.fast2sms.com/reference/whatsapp-logs), [connecting a number](https://www.fast2sms.com/help/?p=16316).

**Check:** an automatic WhatsApp reminder arrives on a test phone and the log changes to delivered. A number not on the test list is refused. A wrong key pauses sending. Changing the sender number needs no code change. Automated tests never call the real provider.
**Commit:** `phase-5: automatic WhatsApp`

If the number or templates are not ready in time, use [Meta's own test number](https://developers.facebook.com/docs/whatsapp/cloud-api/get-started/), which sends to up to 5 verified phones. It needs a second small sender behind the same interface, so ask Anant first.

### Phase 6: SMS
**Session:** Sonnet

- SMS sender with two routes: `q` for testing and `dlt` for production
- Lock route `q` to Test numbers mode in code. Live mode must use `dlt` and an approved template
- Overdue reminders by SMS, and the SMS backup when WhatsApp clearly fails
- Covers N6

| Need | Call |
|---|---|
| Send | `https://www.fast2sms.com/dev/bulkV2` with the same key |
| Test route | `route=q`, `message` is the text, `numbers` |
| DLT route | `route=dlt`, `sender_id`, `message` is the approved message ID, `variables_values` joined with `\|`, `numbers` |
| Result | `GET https://www.fast2sms.com/dev/dlr/{request_id}` |

The provider's help page says POST works for SMS. Confirm that and use it.

Docs: [Quick SMS](https://docs.fast2sms.com/reference/quick-sms), [DLT SMS](https://docs.fast2sms.com/reference/dlt-sms), [result](https://docs.fast2sms.com/reference/fetch-delivery-reports).

**Check:** an overdue reminder arrives by SMS on a test phone. A failed WhatsApp message is followed by one SMS, and an unclear one is not.
**Commit:** `phase-6: automatic SMS`

### Phase 7: Export, backup and handover
**Session:** Sonnet

- Excel export, daily backup and restore
- Installer, first-run setup, one-page guide for office staff
- Speed test with 5,000 agreements, and one Playwright run of the whole flow in Simulate mode
- Covers X2 to X5

**Check:** all 12 steps of the acceptance test in REQUIREMENTS section 15, on a Windows PC that has never had the project on it.
**Commit:** `phase-7: MVP ready`, tagged `v0.1.0`

### If time runs short

WhatsApp stays in. Do Phase 7 before Phase 6 and demo with WhatsApp only. Overdue customers then show on the main screen but get no message until SMS is added. After that, cut in this order:

1. The SMS backup for failed WhatsApp messages (N6)
2. Restore from backup (keep the backup itself)
3. Export of this month's list (keep the log export)
4. The blank Excel sheet (I12)

Never cut the review, the three modes, the duplicate protection, the time window or the "Assumed paid" rule.

## 7. After the MVP

Each gets its own short plan before building.

| Phase | Work | Must be ready first |
|---|---|---|
| 8 | Guarantors, payment confirmations, part payments, more companies, settings per customer | Client's wishes on each |
| 9 | Legal notices: Word template filled with customer details, PDF export, notice register | Notice wording from the client's lawyer |
| 10 | AI reminder calls with Sarvam: short script, outcome and promised date saved | A small online service for call results, the right calling number, recording notice, client sign-off on the script |
| 11 | Campaigns and reports | Client's list of reports |

Write the calling code in Phase 10 fresh for this project. Do not reuse code from any other company's work.

## 8. First message for Claude Code

Put the three files in an empty folder, open Claude Code there and send:

> Read CLAUDE.md, REQUIREMENTS.md and BUILD_PLAN.md. List anything unclear or contradictory before writing code. Then do Phase 0 only, run its check, show me the results and commit.
