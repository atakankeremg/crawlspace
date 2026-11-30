# Crawlspace

**Field reports that work where the signal doesn't.**

Crawlspace is an offline-first web app for small field service businesses: heating engineers, plumbers, electricians and HVAC crews. It covers the whole job, from the site note to the paid invoice. The technician speaks or types a rough site note. Crawlspace turns it into a complete, structured work report on the device with Gemini Nano. A deterministic safety guard runs before the model, and customer identity is removed before any model sees the note. Cloud Gemini is used only where it adds something the device cannot, such as writing the customer's summary in their own language.

- **Live app:** https://crawlspace-ai.web.app
- **Source:** https://github.com/atakankeremg/crawlspace
- **Demo video:** https://youtu.be/Y-yAGUgtuNU
- Built for the Google **#BuildHybridAI** hackathon with **Firebase AI Logic** hybrid inference.

> Try it in Chrome on a desktop or laptop that supports Gemini Nano. Choose **Try it as a guest**, then open one of the three sample jobs, or load the fictional **sample company** (Today, or Settings → Sample company) to see six months of jobs, invoices, expenses and reports. On a device without Gemini Nano the same flow runs on cloud Gemini automatically, and the app shows you which one did the work.

---

## The problem

Technicians lose signal in exactly the places they work: basements, crawlspaces, plant rooms, lofts and rural sites. So reports get written hours later, from memory, at the kitchen table. Details are lost, readings go missing, and safety observations are softened or forgotten.

Cloud-only AI assistants don't help here. They need a connection, and they send the customer's name, address and home to a server. A small on-device model on its own is not enough either. In our own testing, Gemini Nano marked a job containing "smell of gas near meter" as **resolved**.

## What Crawlspace does

| | |
|---|---|
| **Speak instead of type** | Voice notes use Chrome's on-device speech recognition, so dictation works with gloves on and no signal. |
| **Report on the spot** | Gemini Nano turns the note into a structured report: fault, work done, parts, readings, next steps. |
| **Reads the nameplate** | A photo of the rating plate is read on-device into manufacturer, model, serial number and year. |
| **A safety check the AI can't overrule** | Rules run before the model and catch common wording for gas smells, CO alarms, exposed wiring, damaged flues and more. Any open hazard forces the job to **Unsafe** and locks sign-off until the technician records what they did. It is an aid for the report, not a hazard detector (see *Limits*). |
| **Customer identity is masked before AI** | Names, addresses, emails and phone numbers become placeholders before any model, local or cloud, sees the text, and are filled back in on the device. (The job itself, customer details included, is stored in the user's own Firestore space.) |
| **Customer update in their language** | Cloud Gemini writes a short, plain summary for the customer from the redacted report. Offline, the request is queued and sent automatically later. |
| **Proof, not promises** | Every job has a *Where your data went* ledger: what ran on the device, what went to the cloud, how long it took, and the exact text that was sent. |

### The business side

| | |
|---|---|
| **Customers and suppliers** | Records with validated contact and tax details. Jobs link to customers; a customer, supplier or job that the books point to cannot be deleted. |
| **Invoices** | Drafted from a signed-off job in two taps: call-out, labour at your rate, and the parts from the report priced from your earlier invoices. Gemini (on the device first) writes customer-facing line descriptions from the masked report and estimates time on site; it never sets prices. Send by email, record payments, track overdue invoices; paid invoices print as receipts. |
| **Expenses** | Photograph a receipt and Gemini reads the supplier, lines and tax. Costs booked to a job feed job profitability. |
| **Reports** | Profit and loss, tax collected and paid, revenue and costs by month, job profitability, money owed by age, CSV export, and an AI summary of the period written from totals only, never names. |
| **Documents** | A4 invoice, receipt and service report with signatures, printed or saved as PDF, or shared. |
| **Data entry that holds up** | Input masks and validation on every form, inline messages, undo for the latest change, and a clear reason when something cannot be done. |

Around that is a complete product: a dashboard, job search and filters, follow-up tracking, equipment history with service reminders, Google sign-in or guest mode, light and dark themes, and settings that sync across devices.

## Hybrid AI design

Every step runs where it makes the most sense. This is a deliberate choice for each step, not a fallback chain bolted on at the end.

| Step | Where it runs | Why |
|---|---|---|
| Safety guard | On device, rules | Life-safety signals are never left to a model alone. Zero latency, works offline, can't be talked out of a hazard. |
| Identity redaction | On device, rules | Placeholders replace customer identity before any model sees the note. |
| Voice dictation | On device, Chrome speech | Works with no signal and keeps the recording off servers. Cloud transcription is opt-in for devices without on-device speech. |
| Structured report | **Gemini Nano** (`PREFER_ON_DEVICE`) | Runs where the work happens, with no network, at no cost per call. Falls back to cloud Gemini when the device has no model. |
| Nameplate photo | **Gemini Nano** (`PREFER_ON_DEVICE`) | Photos stay on the device when Gemini Nano can read images; otherwise the photo goes to cloud Gemini and is listed in the ledger. |
| Customer update | **Cloud Gemini** (`PREFER_IN_CLOUD`) | A larger model writes in the customer's language. It only receives the redacted report. Queued while offline. |
| Invoice lines | **Gemini Nano** (`PREFER_ON_DEVICE`) | Short, structured rewrite of report facts after redaction. Prices always come from the technician's rates and price history. |
| Receipt reading | **Gemini Nano** (`PREFER_ON_DEVICE`) | The receipt photo stays on the device when Gemini Nano can read images. |
| Period summary | **Gemini Nano** (`PREFER_ON_DEVICE`) | Receives only aggregate figures (totals and category names). |

The technician can change the policy in **Settings → AI & privacy**. The three options map directly to Firebase AI Logic inference modes:

- **Hybrid:** on-device first. Right after a cold start Chrome can leave the model check (`LanguageModel.availability()`) unanswered, and the SDK would wait for it indefinitely; if there is no answer within 8 seconds, that step runs on cloud Gemini and the ledger shows it.
- **On-device only:** nothing ever goes to a cloud model.
- **Cloud only:** for devices without Gemini Nano.

```mermaid
flowchart LR
  A[Voice or typed note] --> B[Safety guard<br/>rules, on device]
  B --> C[Redaction<br/>rules, on device]
  C --> D{Firebase AI Logic<br/>hybrid}
  D -->|PREFER_ON_DEVICE| E[Gemini Nano<br/>structured report + nameplate]
  D -.->|no local model| F[Cloud Gemini]
  E --> G[Hazards merged<br/>model can add, never remove]
  F --> G
  G --> H[Sign-off locked<br/>until hazards handled]
  G --> I[Customer update<br/>cloud Gemini, redacted input]
  I --> J[Names restored<br/>on device]
```

## How Firebase is used

| Product | Use |
|---|---|
| **Firebase AI Logic** | `getGenerativeModel` with `InferenceMode.PREFER_ON_DEVICE`, `PREFER_IN_CLOUD`, `ONLY_ON_DEVICE` and `ONLY_IN_CLOUD`. JSON schemas are shared between on-device `responseConstraint` and cloud `responseJsonSchema`. Streaming output, `inferenceSource` recorded per step, multimodal image input on-device. See [`src/ai/engine.ts`](src/ai/engine.ts). |
| **App Check** | reCAPTCHA Enterprise in production; a registered debug token for local development only. Enforced for AI Logic. |
| **Cloud Firestore** | Jobs, customers, suppliers, invoices, expenses and settings per user, with the persistent local cache so every write works offline and syncs later. Security rules in [`firestore.rules`](firestore.rules). |
| **Authentication** | Guest (anonymous) or Google. A guest account is upgraded in place with `linkWithPopup`, so no work is lost. |
| **Remote Config** | The cloud model name and extra hazard patterns can be changed without a release. Template in [`remoteconfig.template.json`](remoteconfig.template.json). |
| **Hosting** | Static hosting with security headers; the app is a PWA and its shell is precached by a service worker. |

## Safety guard

[`src/lib/safety.ts`](src/lib/safety.ts) is a small, tested lexicon of hazard patterns per category (gas, carbon monoxide, electrical, fire, water near electrics, asbestos, structural, refrigerant, flue). It has these properties:

- It runs on the raw note before the model.
- It ignores explicit negations ("no smell of gas"), but only directly before the match.
- It never lets a model remove a hazard; the model can only add hazards.
- An open hazard leads the report summary on screen, so a model-written summary cannot leave it out.
- Its status rule is simple: any open hazard means **Unsafe**. Handled hazards still downgrade "resolved" to "needs follow-up" unless every one was a false alarm.

## Privacy

- **Redaction:** [`src/lib/redact.ts`](src/lib/redact.ts) replaces the customer's name parts, address, email and phone, plus any other email addresses and phone numbers in the text, with placeholders before inference. The same happens to the finished report before it is sent for the customer update.
- **Ledger:** every cloud call stores the exact payload, so it can be audited from the job page or from **Privacy & AI**.
- **Data:** jobs live only in the user's own Firestore space (`users/{uid}`), behind type- and size-checked security rules. Settings can export all jobs as JSON or delete them.
- **On-device only means it:** the Firebase SDK would run an `ONLY_ON_DEVICE` request in the cloud on a browser with no Prompt API, so Crawlspace checks first and refuses instead.

**Limits, stated plainly**

- **Redaction uses patterns, not understanding.** It catches:
  - the customer fields in many spellings (accents, case, possessives, partial addresses);
  - other emails and phone numbers;
  - UK and five-digit postcodes and street addresses;
  - names that follow a title or a verb ("Mrs Lopez", "told Maria").

  It cannot recognise nicknames, or a name written with no context.
- **Photos and voice recordings cannot be redacted.** They leave the device only when the on-device model can't handle them, and every such call is listed in the ledger.
- **The hosted demo runs on Firebase's no-cost plan.** Cloud requests therefore use the Gemini Developer API unpaid tier, whose terms allow Google to use prompts to improve its products. A production deployment should use a paid plan.

## Running it locally

Requirements: Node 24, a Firebase project, and Chrome (a version with the Prompt API for on-device inference).

```bash
npm install
cp .env.example .env.local   # fill in your Firebase web config
npm run dev
```

In your Firebase project:

1. Enable **Firebase AI Logic** with the Gemini Developer API.
2. Create a **Firestore** database and deploy the rules: `npx firebase-tools deploy --only firestore:rules`.
3. Enable **Anonymous** and **Google** sign-in in Authentication.
4. Create a reCAPTCHA Enterprise key (score based, your hosting domains) and register it in **App Check**. For localhost, add a debug token in App Check and put the same value in `VITE_APPCHECK_DEBUG`.
5. Optionally deploy the Remote Config template: `npx firebase-tools deploy --only remoteconfig`.

To get Gemini Nano in Chrome, follow Chrome's [built-in AI setup](https://developer.chrome.com/docs/ai/get-started). Crawlspace shows the model status in the sidebar and can start the download for you.

## Tests and checks

```bash
npm test        # unit tests: safety guard, redaction, derived views (node:test)
npx tsc -b      # type check
npm run lint    # oxlint
npm run build   # production build with service worker
npm run qa:a11y # axe-core WCAG 2.2 AA + overflow + console errors, every page, both themes, desktop and phone
npm run qa:e2e  # a full business scenario in Chrome: customers, invoices, payments, expenses, undo, delete rules
```

## Project structure

```
src/
  ai/          Firebase AI Logic models, prompts, JSON schemas, output normalisation
  lib/         safety guard, redaction, pipeline, Firestore stores, session, settings,
               speech, router, money and finance reports, billing, documents, validation,
               integrity rules, sample company, derived views
  components/  app shell, quick note, voice control, report, hazards, ledger
  pages/       Today, Jobs, Job, Follow-ups, Invoices, Expenses, Suppliers, Reports,
               Customers, Equipment, Privacy & AI, Settings, Welcome
  ui/          dialogs, toasts, badges and other primitives
tests/         node:test unit tests
```

## Built during the hackathon

The code in this repository was written during the #BuildHybridAI submission period (November 2026), with two exceptions adapted from the author's own earlier, unpublished projects:

- `src/components/Charts.tsx`: the donut and bar charts, adapted from a dashboard in a previous project.
- `scripts/a11y-audit.mjs`: the accessibility audit, adapted from the author's website QA script.

The sample jobs, the sample company (`src/lib/demo-data.ts`), all names, addresses, phone numbers (Ofcom drama ranges), emails (`example.com`) and the nameplate image in `public/samples` are fictional. Fonts: Manrope and Plus Jakarta Sans (SIL Open Font License), self-hosted via Fontsource.

## License

[Apache License 2.0](LICENSE)
