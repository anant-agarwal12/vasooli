# EMI Reminder App: requirements

Working name, change it any time. First client: Roopal Investment. Based on the meeting of 22 December 2026 and Anant's description of 24 December 2026, which wins wherever the two differ.

Read this with `BUILD_PLAN.md` (how to build it, phase by phase) and `CLAUDE.md` (rules for Claude Code).

## 1. What we are building

A Windows desktop app for someone who finances assets, such as vehicles, and collects the money back in monthly EMIs.

The app does three things:

1. **Holds the customers.** Staff type them in or import an Excel sheet.
2. **Sends EMI reminders automatically** by WhatsApp, with SMS alongside, on the days and at the time the owner chooses.
3. **Tracks payments.** When a customer pays, staff tick "Received" for that month, and the reminders for it stop.

It is a sister app to the finance software the client already uses, not a replacement. It runs on an ordinary office PC with internet, and customer data is stored on that PC.

## 2. What is confirmed

| Decision | Source |
|---|---|
| Customers come from manual entry or an Excel sheet | Anant, 24 Dec |
| Reminders go out automatically, without staff approving each one | Anant, 24 Dec |
| The owner chooses when they go: once some days before, or every day from some days before | Anant, 24 Dec |
| WhatsApp API sending is a must in the MVP. SMS is the second channel | Anant, 24 Dec |
| The due date comes from the sheet if it is there. Otherwise it is worked out from the start and end dates | Anant, 24 Dec |
| Reminders continue after the due date, and this can be switched off in Settings | Anant, 24 Dec |
| Paid EMIs come from the Excel sheet. If the sheet does not show them, earlier EMIs are treated as paid | Anant, 24 Dec |
| The sending number can be the company's or a staff member's, and can be changed later | Anant, 24 Dec |
| Payments are ticked by hand on the customer. Nothing about payments is automatic | Anant, 24 Dec |
| AI calls and legal notices come later | Anant, 24 Dec |
| Sister software on a desktop. Working offline is not a focus | Meeting and Anant |

The meeting promised something running "within a week", so the target is 29 December 2026.

## 3. What we are assuming

Each of these is cheap to change before building starts.

- **A1.** The first EMI is due in the month after the agreement starts, unless the end date shows it was due in the starting month. See S2.
- **A2.** Tenure is in months.
- **A3.** The monthly EMI amount is entered. The app does not calculate it from the principal or work out interest. The loan principal is an optional field.
- **A4.** Reminders after the due date go on 3 and 7 days after by default. The owner can change the days.
- **A5.** One Windows PC, one person using the app at a time, one finance company.
- **A6.** An EMI is either received in full or not. Part payments and late fees come later.
- **A7.** Messages are in English for the MVP.
- **A8.** Reminder settings apply to all customers. Settings for one customer come later, but any customer can be paused.

## 4. Scope

**In the MVP**

- Customers and agreements, typed in or imported from Excel
- The EMI schedule for each agreement
- Reminder settings: days, once or daily, time, WhatsApp or SMS
- WhatsApp API and SMS sending through one provider, with delivery results
- Automatic sending while the PC is on
- A sender that can be changed in Settings
- "Received" tick for each month's EMI
- Message log, Excel export, automatic backup and a Windows installer

**After the MVP**

1. Guarantor reminders, payment confirmation messages, part payments, more than one company, settings per customer
2. Legal notices
3. AI reminder calls
4. Bulk campaigns and richer reports

**Not planned**

- Replacing the client's loan or accounting software
- Interest, penalty or foreclosure calculations
- Collecting money inside the app
- Unofficial WhatsApp automation, because it can get the number banned

## 5. How it is used

**Once, at the start**

1. Enter the company name and phone number.
2. Import the Excel sheet or type customers in.
3. Go through the "Check old dues" list and mark anyone who is behind on payments.
4. Choose the reminder days, the time and WhatsApp or SMS.
5. Set the sender, send a test message, then switch sending to Live.

**Every day**

1. The app starts with Windows and stays in the tray near the clock.
2. At the chosen time it works out who is due a reminder and sends it. Nobody has to press anything.
3. When a customer pays, staff find the name and tick "Received" for that month.

## 6. MVP requirements

Each requirement has an ID so that tests and commits can point to it.

### Company and customers

| ID | Requirement | Done when |
|---|---|---|
| C1 | Store the company's name, phone, address and grievance officer's details | They appear in message previews |
| C2 | Store provider keys using Windows' own encryption | No key appears in the database, logs or exports |
| C3 | Customer: name and mobile are required. Second mobile, address and notes are optional | Can be added, edited and searched by name, mobile or vehicle number |
| C4 | Agreement: asset type, monthly EMI, start date, and either tenure or end date are required. Due date, agreement number and loan principal are optional | One customer can have several agreements |
| C5 | Vehicle number is asked for only when the asset type is a vehicle | It is hidden for other asset types. The list of asset types can be edited |
| C6 | Mobile numbers are checked and stored as `91` plus 10 digits starting with 6 to 9 | `98765 43210`, `+91-9876543210` and `09876543210` all save as `919876543210`. A 9-digit number is refused with a clear message |
| C7 | Reminders can be paused for one customer | No reminder goes to them until they are unpaused |

### EMI schedule

| ID | Requirement | Done when |
|---|---|---|
| S1 | Use the due date if it is given. A full date or just a day number both work, and only the day of the month is used | "10", "10 Jan 2027" and "10 Mar 2027" all mean the 10th of each month |
| S2 | If there is no due date, use the start date's day. The end date then decides whether the first EMI is in the starting month or the month after | See the examples below |
| S3 | Handle month ends without drifting | Start 31 Jan 2027 gives 28 Feb, 31 Mar, 30 Apr. Start 31 Jan 2028 gives 29 Feb |
| S4 | Work out the tenure from the dates, or the end date from the tenure, if one is missing. If they do not fit together, ask staff | That agreement is marked "needs checking" and gets no reminders until fixed |
| S5 | Each EMI is upcoming, due today, overdue or received | The status is worked out from dates and ticks, never typed in |

| Start | End | Tenure | Due date | First EMI | Last EMI |
|---|---|---|---|---|---|
| 5 Jan 2027 | 5 Jan 2028 | 12 | Not given | 5 Feb 2027 | 5 Jan 2028 |
| 5 Jan 2027 | 5 Dec 2027 | 12 | Not given | 5 Jan 2027 | 5 Dec 2027 |
| 1 Jan 2027 | 31 Dec 2027 | 12 | Not given | 1 Feb 2027 | 1 Jan 2028 |
| 5 Jan 2027 | Not given | 12 | 10 | 10 Feb 2027 | 10 Jan 2028 |
| 5 Jan 2027 | 5 Jun 2028 | 12 | Not given | Needs checking | |

₹5,000 × 12 is always 12 EMIs and ₹60,000 in total.

### Excel import

| ID | Requirement | Done when |
|---|---|---|
| I1 | Read `.xlsx`, `.xls` and `.csv` | All three open correctly, including mobile numbers stored as numbers and Excel dates |
| I2 | Match the sheet's columns to the app's fields, and remember the match | A second import of the same layout needs no matching |
| I3 | Preview before saving: new, updated, unchanged and rejected rows with reasons, the first and last EMI date of each agreement, and how many reminders would go out today because of it | Nothing is saved until staff confirm |
| I4 | Read paid EMIs from the sheet when it shows them, as a number of EMIs paid, a "paid up to" date, or an overdue amount | 12 EMIs with 8 due and "EMIs paid" = 6 gives 6 received and 2 overdue. An overdue amount of ₹10,000 on a ₹5,000 EMI gives the same |
| I5 | If the sheet does not show paid EMIs, mark every EMI due before today as "Assumed paid" | No overdue message goes out for them. See "Old dues" below |
| I6 | Show a "Check old dues" list of agreements with assumed payments, most recent due date first | Staff enter how many EMIs a customer is behind. The latest ones become unpaid, and the rest stay assumed paid |
| I7 | Assumed payments are made only when an agreement is first added | Importing next month's sheet never marks this month's unpaid EMI as paid |
| I8 | Recognise an agreement that is already in the app | Match by agreement number. Without one, use vehicle number plus start date. Without a vehicle, use mobile, asset type and start date. If several match, ask staff |
| I9 | Importing the same file twice changes nothing | Second run shows 0 new and 0 updated |
| I10 | An import never removes a "Received" tick made in the app | Differences are listed for staff to decide |
| I11 | One bad row does not stop the rest | 99 good rows save, 1 bad row is listed and can be exported |
| I12 | Offer a blank Excel sheet with the right columns | A sheet filled from it imports with no matching |

Columns in the blank sheet: Name, Mobile, Asset type, Vehicle number, Monthly EMI, Tenure (months), Start date, End date, Due date, EMIs paid, Agreement number, Principal, Address.

**Old dues, and why they are assumed paid.** When the sheet says nothing, either guess can be wrong. Assuming "paid" can miss someone who is behind. Assuming "unpaid" tells good customers that they owe months of money. The first mistake is quiet and staff can fix it from the list. The second one reaches the customer. So the app assumes paid, labels it clearly, and asks staff to mark the few who are behind. Nobody has to finish the list before reminders for coming EMIs can start.

The same applies when staff add an old agreement by hand: the form shows how many EMIs should be paid by now, and staff can lower the number.

### Reminder settings

| ID | Requirement | Done when |
|---|---|---|
| R1 | Before the due date: choose how many days before (1 to 15), and once or every day | "5 days, every day" for an EMI due 5 Feb sends on 31 Jan and 1, 2, 3 and 4 Feb |
| R2 | On the due date: on or off | Sends once on that day only |
| R3 | After the due date: on by default, with a tick box to switch it off and a choice of days | "3, 7" sends on those days while the EMI is not received. Switched off, nothing goes after the due date |
| R4 | Choose the time of day, between 8:00 am and 6:30 pm | Reminders start going out at that time |
| R5 | Choose WhatsApp, SMS or both for upcoming and due-today reminders | Overdue reminders always go by SMS, see section 9 |
| R6 | Show a preview of the next 7 days whenever settings change | Staff see who would get what before saving |

Defaults: 5 days before, once. On the due date. 3 and 7 days after. 10:00 am. WhatsApp for upcoming and due today, SMS for overdue.

"5 days, every day" plus the due date is 6 messages for each customer each month, so 100 customers means 600 messages. The settings screen should show this number.

### Automatic sending

| ID | Requirement | Done when |
|---|---|---|
| M1 | Send automatically at the chosen time, with no approval step | With the app in the tray, reminders go out on time |
| M2 | Start with Windows and keep running when the window is closed | The tray icon shows the status and has "Open" and "Pause sending" |
| M3 | If the PC was off at that time, send later the same day, before 7:00 pm | Turning the PC on at 2:00 pm sends that day's reminders |
| M4 | If whole days were missed, send only what still makes sense today | Missed daily reminders are dropped. "Due today" is never sent late. Only the latest overdue reminder goes |
| M5 | The same reminder never goes twice | Restarting the app or the PC sends nothing extra. Two copies of the app cannot run together |
| M6 | One reminder a day at most for each agreement on each channel. Overdue comes first, then due today, then upcoming | Checked with an agreement that has an overdue EMI and an upcoming one |
| M7 | Several unpaid EMIs on one agreement make one overdue message with the total | 5 missed EMIs of ₹5,000 give one message for ₹25,000 |
| M8 | Nothing is sent before 8:00 am or after 7:00 pm India time | Checked at the moment of sending |
| M9 | Just before sending, check again that the EMI is not received and the customer is not paused | A tick made while messages are going out stops that customer's message |
| M10 | If the app closes in the middle of a send, that message is marked "check needed" | It is never resent by itself |
| M11 | Failed messages show the reason and can be retried | A wrong key or empty balance pauses all sending and shows a warning, instead of failing every message |
| M12 | Three modes: Simulate, Test numbers only, Live. New installs start in Simulate | The mode is always visible. Going Live shows how many people will be messaged today and needs a typed confirmation |

### Sender

| ID | Requirement | Done when |
|---|---|---|
| N1 | Set the sender for each channel in Settings: SMS sender name, WhatsApp number | Changing it needs no code change and applies from the next message |
| N2 | "Send test message" button for each channel | It goes only to a number on the test list |
| N3 | WhatsApp and SMS both sit behind one common interface | A new provider or AI calls can be added without touching the reminder code |
| N4 | Show the result of each message: sent, delivered, read or failed | The app asks the provider for results after sending. No web server is needed |
| N5 | Respect WhatsApp's daily limit, set to 250 people to start with | If today's list is longer, due-today reminders go first and the rest are shown with a warning |
| N6 | If WhatsApp clearly reports a failure, such as a number without WhatsApp, send that reminder by SMS | Works only when SMS is set up. It never happens for an unclear result |

### Payments

| ID | Requirement | Done when |
|---|---|---|
| P1 | Tick "Received" on the customer's row for this month's EMI | One click. It saves the full EMI amount and today's date. The date can be changed |
| P2 | Older unpaid months are shown with their own tick | Staff can see which months are pending and tick the right one |
| P3 | A tick stops every waiting reminder for that EMI at once | Nothing more is sent for it |
| P4 | A wrong tick can be undone with a reason | Reminders start again, and both actions stay in the history |
| P5 | The app never marks an EMI as received by itself | "Assumed paid" looks different from "Received" everywhere and is not counted as money received |

### Log, export and safety

| ID | Requirement | Done when |
|---|---|---|
| X1 | The message log shows who, when, channel, sender, wording and result | Can be filtered by date, status and customer. Entries cannot be edited or deleted |
| X2 | Export this month's list and the message log to Excel | Files open in Excel with real dates and numbers |
| X3 | Back up daily and keep the last 14 copies | A backup can be restored from Settings |
| X4 | Customer data stays on the PC | Only the mobile number and message details go to the messaging provider |
| X5 | The app stays quick with 5,000 agreements | The main screen opens in under 2 seconds on an ordinary office PC |

## 7. Draft messages

The client approves the wording first, then the provider does. What is sent must match the approved text exactly.

| Kind | Draft | SMS | WhatsApp |
|---|---|---|---|
| Upcoming | Dear {customer_name}, your EMI of Rs {emi_amount} for {asset} is due on {due_date}. Please ignore this if already paid. {company_name} {company_phone} | Yes | Yes |
| Due today | Dear {customer_name}, your EMI of Rs {emi_amount} for {asset} is due today, {due_date}. Please ignore this if already paid. {company_name} {company_phone} | Yes | Yes |
| Overdue | Dear {customer_name}, Rs {overdue_amount} for {asset} has not been received as per our records. Please pay or call us on {company_phone}. {company_name} {grievance_contact} | Yes | No |

- `{asset}` is the vehicle number if there is one, otherwise the asset type.
- `{grievance_contact}` holds the grievance officer's name, phone, email and address. It makes the message long enough to be charged as more than one SMS. Leave it empty if the client is not an NBFC.

## 8. Data the app stores

Money is stored in paise as whole numbers. Dates are stored as `YYYY-MM-DD`. Times are stored in UTC and shown in India time.

| Table | Main fields |
|---|---|
| `companies` | name, phone, address, grievance_name, grievance_phone, grievance_email, grievance_address. One row in the MVP |
| `customers` | company_id, name, mobile, alt_mobile, address, notes, paused |
| `agreements` | company_id, customer_id, agreement_no, asset_type, vehicle_no, principal_paise, emi_paise, tenure_months, start_date, end_date, due_day, first_due_date, needs_check, dues_checked, status, source |
| `installments` | agreement_id, seq, due_date, amount_paise |
| `payments` | installment_id, amount_paise, received_on, source (staff, import or assumed), created_at, undone_at, undo_reason |
| `reminder_settings` | company_id, before_days, before_repeat (once or daily), on_due_date, after_days, send_time, channels |
| `senders` | company_id, channel, provider, display_name, sender_id, active |
| `templates` | company_id, kind, channel, body, variable_order, provider_template_id, approved |
| `messages` | agreement_id, kind, channel, sender_id, recipient_name, mobile, body, variables, status, for_date, sent_at, provider_message_id, error, attempts |
| `reminder_marks` | installment_id, kind, occurrence, channel, message_id. Unique on the first four, which is what stops duplicates |
| `test_numbers` | name, mobile |
| `import_batches`, `import_mappings` | import history and remembered column matches |
| `settings`, `audit_log` | app settings, and a record of important actions |

`occurrence` is `once` for a single upcoming reminder, the date for a daily one, `due` for the due date, and `d3` or `d7` for overdue days.

Message statuses: `queued`, `sending`, `sent`, `delivered`, `read`, `failed`, `cancelled`, `simulated`, `check_needed`.

## 9. Rules from outside that shape the app

This is a summary for building, not legal advice. The client's compliance person must confirm what applies to them.

| Rule | What it means for the app |
|---|---|
| **WhatsApp bans debt collection.** Its [business policy](https://whatsappbusiness.com/policy/) lists debt collection among prohibited uses, and requires people to opt in | WhatsApp carries only upcoming and due-today reminders, worded as a service message. Overdue reminders go by SMS until the client gets a clear yes from the WhatsApp provider in writing |
| **Business SMS must be registered (DLT).** The company, sender name and every template need approval. [One guide](https://www.enablex.io/insights/?p=2129) gives 2 to 7 business days for the company ID alone | Live SMS to real customers waits for this. The client may already be registered through their current software |
| **Ordinary mobile numbers are not for business SMS.** [TRAI](https://www.trai.gov.in/hi/node/10412) treats business senders on 10-digit numbers as unregistered, and operators must act on complaints | SMS goes under a registered sender name, never from a staff member's SIM |
| **RBI's new recovery rules start on 1 January 2027** for NBFCs. [The directions](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13672&Mode=0) allow contact from 8 am to 7 pm and require the grievance officer's details in recovery communications | M8, X1 and the overdue message cover this |
| **Privacy.** Customer data is personal data under India's DPDP Act, 2023 | Keep data local, collect only what is needed, never put real customer data in the code repository |

## 10. Which number can send

| Channel | Company number | Staff member's number |
|---|---|---|
| WhatsApp | Yes, if it is on the WhatsApp Business app | Yes, if it is on the WhatsApp Business app. The number can [stay in that app and send through the API](https://www.fast2sms.com/help/?p=16316) at the same time |
| SMS | Shows a registered sender name, not a phone number | No, see section 9 |
| AI calls, later | A proper calling number arranged with a provider | No |

## 11. How messages are sent

One provider, Fast2SMS, handles both channels with one account, one key and one wallet. The app talks to it through the common interface (N3), so it can be replaced later.

| | WhatsApp | SMS |
|---|---|---|
| Used for | Upcoming and due today | Overdue, and as the backup |
| Price listed | [₹0.25 per message](https://www.fast2sms.com/help/?p=16316), no setup or monthly fee | Depends on the plan. [₹5 on the test route](https://www.fast2sms.com/help/?p=16895) |
| Needs before real customers | A WhatsApp Business app number, a Facebook account, a working website with the brand name, and two approved templates | DLT registration, a sender name and an approved template |
| Daily limit | Often 250 people for a new business, 2,000 once Meta verifies it | None that affects us |
| Result shown | Sent, delivered, read, failed | Sent, delivered, failed |

**Plan for the demo on 29 December:** automatic WhatsApp reminders to our own phones, plus SMS on the test route. Real customers follow once the approvals arrive, as a change in Settings.

The SMS test route skips DLT, so it must never be used for real customers.

## 12. Screens

1. **This month (main screen):** every customer with an EMI this month or older unpaid ones, the status, and the "Received" tick. Filters: all, pending, overdue, received. The top shows the sending mode, the last run and today's count.
2. **Customers:** search, add, edit, pause, and a page for each customer with agreements, schedule, ticks and messages.
3. **Import:** choose file, match columns, preview, confirm.
4. **Messages:** today's reminders and the full log, with retry and export.
5. **Settings:** company, reminder days and time, sender, message wording, test numbers, mode, backup.

Buttons and labels use plain words, because office staff will use this.

## 13. After the MVP

**Guarantors, confirmations and part payments.** These came up in the meeting. Guarantors get overdue reminders. Customers get a "payment received" message. Part payments keep the balance pending.

**Legal notices.** Fills the client's own notice wording with the customer's name, address, vehicle and overdue amount, then exports PDF and Word. The wording must come from the client's lawyer.

**AI reminder calls.** Sarvam Voice Agents can [start a single call through an API](https://docs.sarvam.ai/voice-agents/api/instant-outbound/create.md) with customer details as variables. Call results come back to a web address, so this needs a small online service. It also needs call recording with notice, and the right calling number.

**Campaigns and reports.** One message to a filtered group, with delivery reports.

## 14. Questions for the client

The first three affect the MVP.

1. **Can you send a sample Excel export from your current software?** 10 rows with fake names are enough. Please make sure it shows the EMI due date and which EMIs are paid, if the software has them.
2. **Which WhatsApp number should send the reminders?** Is it on the WhatsApp Business app? Do you have a Facebook account and a website for the business?
3. **Are you already registered for business SMS (DLT)?** If yes, send the entity ID, sender name and approved templates.
4. Should reminders after the due date go on days 3 and 7, or on other days?
5. Is Roopal Investment a registered NBFC, an agent for one, or something else? This decides which RBI rules apply.
6. Did customers agree to be contacted by SMS and WhatsApp? Where is that recorded?
7. How many customers, PCs and staff will use this? Is the PC on every day at the reminder time?
8. Which languages do customers need?
9. Who approves the message wording?

## 15. MVP acceptance test

The MVP is finished when all of this works on a clean Windows PC:

1. Install the app and enter the company details.
2. Add one customer by hand. The EMI dates match the examples in section 6.
3. Import a sheet of 10 sample customers, some with old agreements and no paid EMIs shown. The preview shows 10 new rows, old EMIs become "Assumed paid", and no overdue message is planned.
4. Import the same sheet again. It shows 0 new and 0 updated.
5. Set "5 days before, every day" and a time two minutes from now. The 7-day preview is correct.
6. In Test numbers mode, close the window and wait. The WhatsApp message arrives on our phone without anyone pressing anything, and the log changes to delivered.
7. Reminders for numbers not on the test list are not sent.
8. Restart the PC. The app starts by itself and nothing goes twice.
9. Tick "Received" for one customer. That customer drops out of the coming reminders.
10. Undo the tick with a reason. The reminders come back.
11. In "Check old dues", mark one customer as 2 EMIs behind. One overdue SMS with the total arrives on our phone.
12. Export the message log and open it in Excel.
