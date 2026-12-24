# EMI Reminder App

Windows desktop app for someone who finances assets and collects monthly EMIs. It imports customers, sends reminders automatically by WhatsApp and SMS, and lets staff tick EMIs as received. Sister app to the client's existing software.

- What to build: `REQUIREMENTS.md`
- How and in what order: `BUILD_PLAN.md`

## How to work

- Do one phase at a time. Do not start the next one without being asked.
- Finish a phase by running its check and showing the results. Then commit with the message given in the plan.
- If a check fails, say so and fix it before committing.
- Ask before guessing when a requirement is unclear, when two parts disagree, or before adding a dependency or changing the database design.
- Keep explanations short. Build first, explain after if asked.
- Stay inside the phase. Note other ideas instead of building them.

## Rules that must always hold

- Reminders send automatically in the running app. Never send a real message from tests or scripts.
- New installs start in Simulate mode. Only a person can switch to Live, by typing the confirmation.
- The Fast2SMS test route `q` works only in Test numbers mode. Live mode uses `dlt` with an approved template.
- Overdue reminders never go through WhatsApp.
- Nothing is sent before 8:00 am or after 7:00 pm India time. Check at the moment of sending.
- Check that the EMI is still not received just before each send.
- Create a message and its `reminder_marks` in one transaction.
- Never resend a message automatically if the provider may already have accepted it.
- Only staff mark an EMI as received. "Assumed paid" is separate, and is created only when an agreement is first added.
- Importing an old agreement must never cause an overdue message unless the sheet or staff say the EMI is unpaid.
- Fall back from WhatsApp to SMS only on a clear failure, never on an unclear result.
- Never delete payments or message log entries. Undo them with a reason.

## Data

- Use fake customers only. Real customer data never goes into the repository, tests, logs or prompts.
- Never commit databases, backups, `.env` files, API keys or spreadsheets outside `tests/fixtures`.
- Hide the middle digits of mobile numbers in logs, and never log full provider web addresses.
- API keys live only in `safeStorage`.

## Code

- TypeScript strict mode. No `any` without a comment saying why.
- Money is whole paise. Never use decimals for money.
- Dates are `YYYY-MM-DD` strings. Functions in `core/` take `today` as an input and never read the clock.
- `core/` has no database, file, internet or Electron imports.
- The window talks to the main process only through the typed bridge. Keep `contextIsolation` on and `nodeIntegration` off.
- Check all input from forms, Excel and the bridge with Zod.
- Use prepared statements for all SQL. Change the database only through migrations.
- Labels and error messages use plain words for office staff.

## Commands

- `npm run dev` starts the app
- `npm run web` starts it as a local website at http://127.0.0.1:5199/
- `npm test` runs tests
- `npm run typecheck` and `npm run lint` must pass before every commit
- `npm run build:win` makes the installer
