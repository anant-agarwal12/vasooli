# Vasooli: guide for office staff

Vasooli sends EMI reminders by itself, every day, while the PC is on. You only need to do two things: keep customers up to date, and tick EMIs when the money comes.

## Every day

1. Open **This month**. Everyone with an EMI this month, or an older unpaid one, is listed.
2. When a customer pays, press **Received** next to that EMI. Their reminders stop at once. On a customer's page, **Other day** lets you pick the date it came in.
3. Ticked the wrong one? Press **Undo**, and write why.

That is all. Reminders go out by themselves every day at the time set in **Settings → Reminders** (10:00 am at first). Customers imported or added after that time get theirs at once. Nothing real is ever sent before 8 am or after 7 pm.

**Send now.** To send today's reminders without waiting for the set time, press **Send now** at the top of any page, or **Send today's reminders now** on **Messages**. Real messages still go only between 8 am and 7 pm. In Simulate mode nothing really goes out, so Send now works at any hour.

**Language.** In **Settings → Reminders → Message wording**, choose **English** or **हिंदी Hindi**. All five messages change to the standard wording in that language. Any changes you made to the wording, and the approved template IDs, are cleared, because each wording needs its own approval.

## Adding customers

- One customer: **Customers → Add customer**, then **Add agreement**.
- Many customers: **Import** and choose your own Excel sheet as it is. The app finds the tab with the data and the columns it needs (name, mobile, monthly EMI, and a start date or first EMI date). Check anything marked **Found by its values**, press **Next**, check the preview, then save. Columns the app does not use are listed and left out. Importing the same sheet again adds nothing twice.
- **A sheet laid out your own way.** The first time you import a layout the app has not seen, press **Match with AI**. The AI matches the columns once; check the ones marked **Matched by AI**, then save. That layout is now saved: next month the same sheet is matched at once, with no AI. If you change the sheet's columns, it counts as a new layout and you press **Match with AI** again. Saved layouts are listed in **Settings, Excel layouts**. Only the column headings and the shape of a few values go to the AI, never names, mobiles or amounts.
- Old agreements from a sheet without paid EMIs are marked **Paid before the app**. If someone is really behind, use **Check old dues** on the Import page.

## Messages

**Messages** shows every message: who, when, how, the words, and the result.

- **Needs checking**: the app is not sure the message went. Check with the customer. Press **It went out** or **Send again**.
- **Failed**: the provider refused it. Press **Send again** after fixing the reason shown.
- Entries can never be edited or deleted.
- **Export to Excel** saves the list as an Excel file.

## Leave it running

Closing the window does not stop Vasooli. It stays in the tray, near the clock. To really stop it, right-click the tray icon and choose **Quit**. The app starts by itself when Windows starts.

## The coloured badge at the top

- **Simulate**: nothing is really sent. The log shows "Simulated".
- **Test numbers only**: real messages, but only to the test phones in Settings.
- **Live sending**: real messages to customers.

Only the owner changes this, in **Settings → Sending mode**.

## Backup

A copy of everything is made every day, and the last 14 are kept. To go back to one, use **Settings → Backup → Restore**. The app restarts and sending stays paused until you check today's messages.

---

# For the owner: starting it as a website

In the project folder, run `npm install` once, then `npm run web`. Your browser opens `http://127.0.0.1:5199/`. Keep the black command window open: closing it stops reminders. The page works only on this PC.

# For the owner: the AI key for Excel layouts

1. Open Google AI Studio (aistudio.google.com), sign in and press **Get API key**. The free key is enough.
2. In **Settings, Excel layouts**, paste it in **AI key (Gemini API key)** and press **Save key**.

A match happens once per layout. On Google's free plan, what is sent may be used to improve Google's products; only headings and masked value shapes are sent. A Claude API key (platform.claude.com) can be saved instead; if both are saved, Gemini is used. Claude Opus 5.6 needs the Console account's normal 30-day data retention.

For a fuller demo, `node scripts/make-demo.mjs <your mobiles> --big` writes a 60-customer register and a 15-loan sheet in another layout (`--rows 100` for more). Your mobiles go first; the rest are fake.

For a demo video with your own phones, `node scripts/make-demo.mjs <up to 3 mobiles> --video` writes two sheets to `Documents\Vasooli demo`: one layout with a customer per mobile (due in 3 days, due today, overdue), and a second layout with a new loan for the first mobile, due today.

To try it with made-up customers, run `node scripts/make-demo.mjs` followed by your own mobile numbers, for example `node scripts/make-demo.mjs 98xxxxxxxx 97xxxxxxxx`. Three sheets appear in `Documents\Vasooli demo`: a first layout, the same layout a month later, and a changed layout. Their dates are set from today, so one EMI is due in 3 days, one is due today, and one customer is two EMIs behind.

# For the owner: setting up sending

All of this is in **Settings**. Keys are saved with Windows' own encryption and are never shown again.

## SMS on your own phone (Test numbers mode)

1. Make a Fast2SMS account and add balance. Copy the API key from its **Dev API** page.
2. **Settings → Who sends**: paste the key and press **Save key**.
3. **Settings → Test numbers**: add your phone.
4. **Settings → Sending mode**: choose **Test numbers only**.
5. Press **Test SMS** next to your number. It arrives within a minute, between 8 am and 7 pm.

This uses the Fast2SMS test route. It is locked to Test numbers mode and never reaches customers.

## WhatsApp on your own phone (Meta's free test number)

1. At developers.facebook.com, make an app with **WhatsApp** added.
2. Under **WhatsApp → API Setup**: note the test number's **Phone number ID**, add your phone as a recipient and verify it, then generate an access token. For a token that lasts, make a system user token in Business Settings.
3. **Settings → Who sends → WhatsApp**: choose **Meta's free test number**, paste the token, enter the phone number ID, and save.
4. **Settings → Reminders → Message wording**: put `hello_world` as the template ID for the two WhatsApp messages, and save. Meta's ready-made template has no blanks to fill.
5. Press **Test WhatsApp** next to your number.

To get the real reminder words on WhatsApp, create templates in WhatsApp Manager with the same wording. Use `{{1}}`, `{{2}}`… in the same order as the `{words}` in the app. Once approved, enter each template's name instead of `hello_world`. Meta does not report delivery without a web server, so these messages stay at "Sent".

## Real customers (Live)

- **SMS**: DLT registration, an approved sender name and an approved template for each SMS. Enter the sender name under **Who sends** and each DLT template ID under **Message wording**.
- **WhatsApp**: a business number connected in Fast2SMS, and approved templates. Choose **Fast2SMS** under **Who sends**, enter the phone number ID, and each Fast2SMS template ID under **Message wording**.
- Then **Sending mode → Live**, and type LIVE.

Messages that cannot go yet wait in the queue, with a yellow note at the top of the screen saying why.
