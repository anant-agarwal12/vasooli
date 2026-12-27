---
name: Vasooli
description: The business's own bahi-khata for EMI collection, in crimson cloth, white pages and two inks.
colors:
  binding: '#8e1b22'
  binding-2: '#74141a'
  binding-3: '#a32a31'
  turmeric: '#e3a21a'
  desk: '#e4ddd0'
  paper: '#ffffff'
  paper-2: '#fbf6ec'
  text: '#1a120c'
  muted: '#554536'
  rail-text: '#f1d6c4'
  rail-ink: '#fbeee0'
  rule: '#e2d9c8'
  rule-2: '#c9bda6'
  rule-hover: '#b9a175'
  rule-red: '#efcac4'
  good: '#16723c'
  good-soft: '#e3f3e8'
  warn: '#855600'
  warn-soft: '#fbedc9'
  bad: '#c0141c'
  bad-soft: '#fde6e4'
typography:
  display:
    fontFamily: 'Tiro Devanagari Hindi, Sitka Heading, Georgia, serif'
    fontSize: '38px'
    fontWeight: 400
    lineHeight: 1.1
  headline:
    fontFamily: 'Tiro Devanagari Hindi, Sitka Heading, Georgia, serif'
    fontSize: '22px'
    fontWeight: 400
    lineHeight: 1.2
  figure:
    fontFamily: 'Tiro Devanagari Hindi, Sitka Heading, Georgia, serif'
    fontSize: '32px'
    fontWeight: 400
    lineHeight: 1.15
    fontFeature: 'tnum'
  title:
    fontFamily: 'Segoe UI Variable Text, Segoe UI, system-ui, sans-serif'
    fontSize: '15px'
    fontWeight: 600
    lineHeight: 1.45
  body:
    fontFamily: 'Segoe UI Variable Text, Segoe UI, system-ui, sans-serif'
    fontSize: '15px'
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: 'Segoe UI Variable Text, Segoe UI, system-ui, sans-serif'
    fontSize: '13px'
    fontWeight: 600
    lineHeight: 1.45
rounded:
  sm: '4px'
  dialog: '6px'
spacing:
  xs: '4px'
  sm: '10px'
  md: '16px'
  lg: '24px'
  xl: '40px'
components:
  button-primary:
    backgroundColor: '{colors.binding}'
    textColor: '#ffffff'
    rounded: '{rounded.sm}'
    padding: '8px 16px'
  button-primary-hover:
    backgroundColor: '{colors.binding-2}'
  button-secondary:
    backgroundColor: '{colors.paper-2}'
    textColor: '{colors.text}'
    rounded: '{rounded.sm}'
    padding: '8px 16px'
  button-received:
    backgroundColor: '{colors.paper-2}'
    textColor: '{colors.good}'
    rounded: '{rounded.sm}'
    padding: '8px 16px'
  button-received-hover:
    backgroundColor: '{colors.good-soft}'
  button-danger:
    backgroundColor: '{colors.bad}'
    textColor: '#ffffff'
    rounded: '{rounded.sm}'
    padding: '8px 16px'
  input:
    backgroundColor: '{colors.paper-2}'
    textColor: '{colors.text}'
    rounded: '{rounded.sm}'
    padding: '8px 11px'
  ledger-sheet:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.text}'
    rounded: '{rounded.sm}'
    padding: '24px 28px'
  nav-item:
    backgroundColor: '{colors.binding}'
    textColor: '{colors.rail-text}'
    rounded: '{rounded.sm}'
    padding: '11px 14px'
  nav-item-active:
    backgroundColor: '{colors.desk}'
    textColor: '{colors.binding}'
  total-tab:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.text}'
    typography: '{typography.figure}'
    padding: '18px 24px 16px'
  total-tab-active:
    backgroundColor: '{colors.paper-2}'
---

# Design System: Vasooli

## Overview

**Creative North Star: "The Business's Own Bahi-Khata"**

Vasooli looks like the red cloth-bound ledger an Indian finance office already keeps. A crimson binding runs down the left side as the navigation rail, with a darker spine at its fold. Every working surface is a white ledger page lying on a darker warm desk, so each sheet stands out, ruled in thin lines, with red column rules in tables. Money is written in two inks: red for what is owed, green for what came in. Totals are closed with a double rule, the way a munim closes a page.

The density is office-calm, not dashboard-busy. One page per screen, a serif title and a one-line status above it, then the sheet. The serif (Tiro Devanagari Hindi) is kept for the wordmark, page titles and money figures; everything people read or press is in Segoe UI, the face the office PC already speaks. The system is built to be read by someone with no training: plain words, large figures, one clear action per row.

The world was chosen to replace a grey card dashboard with an indigo accent. That look is the confirmed anti-reference.

**Key Characteristics:**

- Crimson cloth rail (240px) with a faint cross-hatch weave and an 8px darker spine.
- White ledger sheets on a darker warm desk, with a stacked-pages shadow.
- Red and green ink for money and status; turmeric only for marks and "due".
- Double-ruled totals under money figures.
- Square-ish 4px corners everywhere.
- Serif for name, titles and figures; Segoe UI for all working text.

## Colors

A warm, paper-and-cloth palette: one deep crimson, white pages on warm neutrals, and three ink colors that carry meaning.

### Primary

- **Binding Crimson** (binding): the cloth cover. The side rail, primary buttons, links, table header text, focus rings and the double rule under totals.
- **Spine Crimson** (binding-2): the fold of the cover and the hover state of primary buttons.
- **Worn Crimson** (binding-3): hover on rail navigation items.

### Secondary

- **Turmeric** (turmeric): marks only. The वसूली line under the wordmark, the "due" and "paused" status dots, the test-mode dot, guessed import fields, focus rings on the crimson rail, and text selection tint. Never as text on a page.

### Tertiary (the inks)

- **Received Green** (good) with **Green Wash** (good-soft): money that came in, received status, the Received button, the done step in the import stepper, the "Saved" flash.
- **Owed Red** (bad) with **Red Wash** (bad-soft): overdue amounts and status, failed messages, errors, the danger button.
- **Due Amber** (warn) with **Amber Wash** (warn-soft): warnings, banners and due-today text. Amber is the text color; turmeric is the dot beside it.

### Neutral

- **Desk** (desk): the app background behind the sheets, and the active nav tab that reaches into it.
- **Ledger Page** (paper): every card, ledger and table sheet.
- **Bright Page** (paper-2): inputs, secondary buttons, the selected total column and notes.
- **Brown-Black Ink** (text): all body text.
- **Faded Ink** (muted): secondary text, inactive tabs, captions (5.9:1 on the page).
- **Rail Text** (rail-text) and **Rail Ink** (rail-ink): text on the crimson cover.
- **Ruled Line** (rule): row lines and dividers inside a sheet.
- **Page Edge** (rule-2): sheet borders, input and button borders, tab strip line.
- **Edge Hover** (rule-hover): border of an input or plain button under the pointer.
- **Red Column Rule** (rule-red): the vertical rules between table columns and the line under table headers.

### Named Rules

**The Two Inks Rule.** An amount is in red ink when it is owed and green ink when it came in. An assumed-paid amount stays in faded ink at normal weight. No other colors go on money.

**The Turmeric Is a Mark Rule.** Turmeric appears as dots, small fills, and the Devanagari line on the crimson cover. It never carries text on a page.

**The One Crimson Rule.** Crimson is the binding and the action color. Do not add a second accent hue.

## Typography

**Display Font:** Tiro Devanagari Hindi (with Sitka Heading, Georgia, serif), self-hosted, weight 400 only.
**Body Font:** Segoe UI Variable Text (with Segoe UI, system-ui, sans-serif).

**Character:** A bookish Indian serif with Devanagari and Latin from one hand, set against the Windows system face. The serif writes the ledger's headings and sums; Segoe does the clerical work.

### Hierarchy

- **Display** (400, 38px, 1.1): page titles ("This month", "Customers"). The wordmark is the same face at 34px on the rail and 60px on the welcome cover.
- **Headline** (400, 22px, 1.2): section headings inside sheets and dialog titles. Empty-state headings go to 26px.
- **Figure** (400, 32px, 1.15, tabular numerals): the money totals across the top of the ledger.
- **Title** (600, 15px): card subheads, customer names, field groups.
- **Body** (400, 15px, 1.45): all working text, table cells, buttons and inputs.
- **Label** (600, 13px): form field labels and table headers (headers in crimson). Captions use 13px at 400 in faded ink.

### Named Rules

**The Serif Writes the Book Rule.** The serif is used only for the wordmark, page and section titles, and money totals. Buttons, labels, tables and forms stay in Segoe UI.

**The Tabular Money Rule.** Every table and total uses tabular numerals, and amounts are right-aligned in their column.

## Layout

A two-column shell: a fixed 240px crimson rail and a main column (max 1200px, padding 40px 40px 80px). The rail is sticky and full height; the cover color is painted the full height of the page, however long it runs. The welcome screen widens the cover to 380px and centers a large wordmark with a short lead line.

Content stacks top to bottom: title, one-line status, then sheets 24px apart. Forms cap at 860px and use an auto-fill grid of 240px-minimum columns (gap 14px by 18px). Toolbars (search, export) are a wrapping flex row with 10px gaps. Rhythm comes from 4, 10, 16, 24 and 40px steps.

Below 820px the cover becomes a top bar: the wordmark and Devanagari sit on one line, nav wraps into a row of top-rounded tabs, the mode box moves to the right, the company name and lead line hide, the four totals become two by two, and wide tables scroll sideways.

## Elevation & Depth

Depth is paper, not light. Sheets sit on the desk with a stacked-pages shadow: two hard 1px edges offset under the sheet, a white layer between them, and one soft warm shadow below. This is the only resting shadow. The confirm dialog is the only floating layer, with a deeper warm shadow and a brown backdrop at 45%.

### Shadow Vocabulary

- **Sheet stack** (`box-shadow: 0 1px 0 #c9bda6, 0 3px 0 -1px #ffffff, 0 4px 0 -1px #c9bda6, 0 14px 28px -18px rgb(74 40 20 / 0.35)`): every card, ledger and table sheet. The hard edges read as the pages beneath.
- **Dialog lift** (`box-shadow: 0 28px 60px -16px rgb(60 25 10 / 0.45)`): the confirm dialog only.
- **Tab join** (`box-shadow: 0 1px 0 #ffffff`): the active divider tab covers the rule under it so tab and page read as one sheet.
- **Selected column** (`box-shadow: inset 0 -3px 0 #8e1b22`): the active total column on the ledger.

### Named Rules

**The Pages Not Cards Rule.** A panel is a ledger page: white, edged, with the stack shadow. No floating white cards, no blur-only drop shadows at rest.

## Shapes

Square-ish 4px corners on everything: sheets, buttons, inputs, notes, banners. The dialog alone goes to 6px. Nav items are rounded only on the left so the active one reads as a tab pushed through the spine into the desk; divider tabs are rounded only on top. Status marks are 7px circles; "assumed paid" and "upcoming" use a hollow ring. Disclosure arrows are drawn as a rotated crimson corner, not a glyph. The import stepper uses 26px numbered circles joined by 32px rules.

## Components

### Buttons

Plain and solid, like stamps on a ledger.

- **Shape:** 4px corners, 1px border, padding 8px 16px, press scales to 0.97 over 160ms on a strong ease-out.
- **Primary:** crimson fill, white 600 text; hover darkens to the spine crimson. One per view, for the main action.
- **Secondary:** bright page fill, page-edge border, ink text; hover goes white with the edge-hover border.
- **Received (tick):** green border and green 600 text with a check icon; hover adds the green wash. Sits at the right end of a ledger row.
- **Danger:** red fill, white text, for undo or delete confirmations only.
- **Link:** no border, crimson text, underline on hover. A "quiet" variant is 13px faded ink; a "back" variant carries an arrow icon.
- **Focus:** 2px crimson outline, 2px offset. On the crimson rail the outline is turmeric.
- **Disabled:** 45% opacity, no hover change.

### Status marks (pills)

- **Style:** no background. A 7px dot in front of a 14px 600 word. Overdue and failed in red, received and sent in green, due today, paused and queued in amber text with a turmeric dot, assumed paid in faded ink at 400 with a hollow ring.

### Ledger sheets

- **Corner Style:** 4px.
- **Background:** ledger page cream, 1px page-edge border.
- **Shadow Strategy:** sheet stack (see Elevation).
- **Internal Padding:** 24px 28px for forms; ledgers run full-bleed with 24px inner gutters.

### Ledger (This month)

The signature surface. Four total columns across the top (All, Pending, Overdue, Received), each a tab with a 13px label over a 32px serif figure; overdue in red ink, received in green. The strip is closed by a 3px double crimson rule. The selected column lifts to the bright page with a 3px crimson underline. Below: a search and export bar, then the ruled table.

### Tables

- Header cells 13px 600 crimson on no fill, red rule below. Cells padded 12px 16px with ruled lines between rows and red vertical rules between columns. Amounts right-aligned, 600, in the two inks. Rows lighten to 50% white on hover.

### Inputs / Fields

- **Style:** bright page fill, 1px page-edge border, 4px corners, padding 8px 11px. Placeholder in #7a6651 (5:1). Labels above in 13px 600.
- **Hover:** edge-hover border. **Focus:** 2px crimson outline, 2px offset.
- **Guessed (import):** turmeric border on amber wash, to ask for a look. **Required and missing:** red-tinted border.
- **Disabled:** desk fill, faded ink.

### Navigation

- **Rail:** wordmark at top (Vasooli, with वसूली below in the serif), then items with an 18px line icon and 15px label in rail text, gap 12px. Hover fills worn crimson. The active item fills with the desk color, crimson 600 text, rounded only on the left, so it joins the page.
- **Mode box:** at the foot of the rail, a bordered 13px box with an 8px status dot: pale for Simulate, turmeric for Test numbers, mint green border and dot for Live.

### Divider tabs

- Tabs stand on a page-edge rule; inactive are faded ink on no fill, active is the ledger page with an edge border on three sides and crimson 600 text, covering the rule beneath it. A count variant closes the strip with the double crimson rule.

### Notes, warnings and banners

- 10px 14px padding, 4px corners, a border of the text color at 25%. Errors on red wash, warnings on amber wash, notes on bright page. Banners add a right-aligned action button.

### Double-ruled summary

- The agreement summary line on the customer page ends with a 3px double rule in crimson at 55%. Figures in it are ink and tabular.

### Confirm dialog

- 460px max, ledger page fill, 6px corners, dialog lift shadow, rises 8px and scales from 0.98 over 200ms. Primary action on the right.

## Do's and Don'ts

### Do:

- **Do** put every panel on a ledger page (paper, 1px rule-2 border, sheet stack shadow, 4px corners).
- **Do** write owed money in red ink (#c0141c) and received money in green ink (#16723c), right-aligned with tabular numerals.
- **Do** close a row of totals with a 3px double crimson rule.
- **Do** keep the serif to the wordmark, titles and money figures, at weight 400.
- **Do** keep Vasooli and वसूली together in the wordmark.
- **Do** use one crimson primary button per view; everything else is a secondary or link button.
- **Do** keep transitions short (120 to 200ms) on the ease-out curve, and drop them under reduced motion.

### Don't:

- **Don't** return to the grey card dashboard with an indigo accent.
- **Don't** use turmeric for text on cream; it is for marks only.
- **Don't** add a second accent hue beside crimson.
- **Don't** set buttons, labels, tables or form text in the serif.
- **Don't** round corners past 4px on sheets and controls.
- **Don't** float white cards with soft blur-only shadows; sheets sit on the desk.
