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

### Any Excel layout, matched once by AI

A new layout is matched by the AI (Gemini, or Claude) once; after import it is saved, and the same layout is matched next time with no AI call. Only headings and masked value shapes are sent.

![Columns matched by AI](docs/screenshots/import-ai-match.png)
![Saved Excel layouts](docs/screenshots/settings-excel-layouts.png)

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
node scripts/check-web.mjs   # after npm run build: drives the app in Edge
node scripts/check-ai.mjs    # AI layout matching end to end, against a fake Gemini server
node scripts/check-video.mjs # the demo-video flow, in Simulate mode
```

Demo sheets for the AI matching: `node scripts/make-demo.mjs [your mobiles]` writes three layouts to `Documents/Vasooli demo`. The AI key goes in **Settings, Excel layouts** (a free Gemini key from Google AI Studio, aistudio.google.com, or a Claude API key).

## Docs

- [GUIDE.md](GUIDE.md): how to use the app
- [REQUIREMENTS.md](REQUIREMENTS.md): what it does
- [BUILD_PLAN.md](BUILD_PLAN.md): how it was built
- [DESIGN.md](DESIGN.md): the look (bahi-khata ledger)
