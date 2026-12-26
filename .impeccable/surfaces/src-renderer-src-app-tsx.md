---
version: 1
slug: "src-renderer-src-app-tsx"
primary_target: "src/renderer/src/App.tsx"
related_targets: ["src/renderer/src/assets/main.css"]
---

# Vasooli app shell (all pages)

Scope: every screen of the app (This month, Customers, Customer page, Import, Messages, Settings, welcome). Mode: Operate.
Audience: one non-technical person in a small finance business, on the office PC. Job: see what is due, tick what came in, import the sheet, trust what is being sent.
Constraints: keep every label, flow and control (automated checks use them). React + one main.css. Fake data only.

## Direction contract

THESIS: Vasooli is the business's own bahi-khata. Refuses the grey SaaS card dashboard with an indigo accent.
OWN-WORLD: crimson cloth binding (#8e1b22) as the side rail, with a darker spine edge. A cream ledger page (#f8f2e3) on a warm desk ground (#efe6d2). Brown-black ink (#2a1d14). Turmeric (#e3a21a) only for marks and "due". Red ink for what is owed, green ink for what came in. Thin red column rules, and double-ruled totals. Tiro Devanagari Hindi for the wordmark, page titles and money totals, with Segoe UI for everything else. Square-ish 4px corners. Pages are ledger sheets, not floating cards.
STORY: Open This month and read four totals across the top of the ledger page. Find a name. Press Received, and the row turns to green ink. Import a sheet in four clear steps. Settings read as the ledger's front pages.
FIRST VIEWPORT: a 240px crimson rail with the Vasooli/वसूली wordmark, nav, mode box at the foot. Main: serif title and a one-line status. Then one ledger sheet: four total columns closed by a double rule, a search and export bar, and the ruled table with Received buttons on the right.
FORM: Bahi-khata ledger, impeccable's pick (my list #1), seed:7c454e8345fca2c2.
Signature move: the double-ruled total line under money figures (totals strip, customer summary, import check counts), and red or green ink for status amounts.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
