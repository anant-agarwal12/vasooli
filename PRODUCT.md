# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Small Indian businesses that finance assets (vehicles, equipment) and collect monthly EMIs. Usually one person runs Vasooli for the business, most likely the owner or one trusted office person. Who uses it versus who buys it is not confirmed yet. Assume someone who is not technical, who uses it on the office PC during working hours, and who has had no training.

## Product Purpose

Vasooli brings in EMI payments without phone calls. It imports the business's customer list from their own Excel sheet. It sends reminders by WhatsApp and SMS before the due date, on it and after it, without anyone pressing a button. Staff tick an EMI as received and its reminders stop. Success means more EMIs paid on time, less chasing, and an owner who can see at a glance what is due, pending, overdue and received this month.

## Positioning

It is sold as a product to many businesses (SaaS), so it must take each business's own Excel layout as it is, rather than forcing a template on them. It is a sister app to the client's existing accounting software, not a replacement for it.

## Operating Context

- Runs on a Windows office PC, as a desktop app or a local website.
- Daily routine: open This month, tick what came in, glance at the messages.
- Monthly or occasional work: import or re-import the sheet, and add a customer by hand.
- Messages go through Fast2SMS (SMS) and the WhatsApp Business API, and follow Indian rules: DLT templates, and sending only between 8 am and 7 pm.
- Money is shown in ₹ in the Indian style, and dates like "5 Dec 2026".

## Capabilities and Constraints

- Pages: This month, Customers, Customer page, Import (choose file, match columns, check, done), Messages, and Settings (Sending, Reminders, Company, Asset types, Backup).
- Sending modes: Simulate, Test numbers only, and Live. Pausing and resuming sending is always within reach.
- Labels use plain words for office staff. The visible labels are relied on by automated checks.
- Still one company on one PC. Logins, multiple businesses and hosting are not built.

## Brand Commitments

- The name Vasooli, with the Devanagari वसूली shown with it, stays (confirmed).

## Evidence on Hand

- No real customer data may appear in designs, screenshots or the repository. Use fake names only, such as "Kavita Demo" and "Ramesh Test".
- There are no testimonials, client logos or pricing. Do not invent them.

## Product Principles

1. A new person can do the daily job without being taught.
2. Money and status are visible at a glance, and the next action sits next to the thing it acts on.
3. Nothing is sent by surprise: the mode, any pause, and what will go out are always visible.
4. Take the business's data as it is, and adapt to it.

## Accessibility & Inclusion

Users may not be technical and may be older. Use readable sizes, strong contrast, labels on every control, and full keyboard use.
