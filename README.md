# Vasooli · वसूली

EMI reminders for small finance businesses. Vasooli imports customers from the business's own Excel sheet, sends WhatsApp and SMS reminders automatically before, on and after each due date, and lets staff tick an EMI as received so its reminders stop.

Windows desktop app (Electron), which can also run as a local website.

All names and numbers in these screenshots are made up.

## Screenshots

**This month.** Totals across the top; tick what came in.

![This month](docs/screenshots/this-month.png)

**Customer page.** One line per loan, with only the EMIs that need action.

![Customer page](docs/screenshots/customer.png)

**Import, step 2: match columns.** Any Excel layout; the app finds the columns it needs.

![Import: match columns](docs/screenshots/import-match.png)

**Import, step 3: check before saving.**

![Import: check](docs/screenshots/import-preview.png)

**Settings → Reminders.** When reminders go, a preview of the next 7 days, and the message wording.

![Settings: reminders](docs/screenshots/settings-reminders.png)

**First run.**

![Welcome](docs/screenshots/welcome.png)

**Asks before anything that cannot be undone.**

![Confirm dialog](docs/screenshots/confirm-dialog.png)

**Small windows.**

![Small window](docs/screenshots/small-window.png)

## Run it

```bash
npm install
npm run web    # local website at http://127.0.0.1:5199/
npm run dev    # desktop app
```

New installs start in **Simulate** mode, so nothing is really sent until a person switches modes in Settings.

## Checks

```bash
npm test
npm run typecheck
npm run lint
```

## Docs

- [GUIDE.md](GUIDE.md): how to use the app
- [REQUIREMENTS.md](REQUIREMENTS.md): what it does
- [BUILD_PLAN.md](BUILD_PLAN.md): how it was built
- [DESIGN.md](DESIGN.md): the look (bahi-khata ledger)
