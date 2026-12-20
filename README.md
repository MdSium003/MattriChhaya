# মাতৃছায়া · Mattrichaya

**Every pregnancy followed. Every danger sign heard.**

MattriChhaya is a Bangla voice and SMS follow-up prototype for private maternity clinics in Bangladesh. The proposed service includes weekly check-ins, missed-call callbacks and family SMS.

> This repository is a working showcase: the landing site, the clinic dashboard and the mother's portal, all backed by Supabase. Calls and SMS go through a stand-in gateway that records what it would have sent in the clinic's outbox; live delivery needs a licensed provider. Use only synthetic data.

## Why

The maternal death review figures illustrate a gap in follow-up after the first check-up. In the national maternal death reviews, 93% of the mothers who died had at least one check-up, but only 34% had completed four. High blood pressure, headaches and swelling build up over weeks, and nobody at the clinic hears about it.

71% of women in Bangladesh own a mobile phone, but only 26% use mobile internet. So Mattrichaya runs on voice calls and SMS, not a smartphone app.

<sub>Sources: UN MMEIG 2025; DGHS National MPDSR Report 2024; GSMA Mobile Gender Gap 2026.</sub>

## How it works

The proposed phone service has three contact paths:

| Path | Who | What happens |
| --- | --- | --- |
| 1. Weekly call | Mother | A recorded Bangla call asks about danger signs. She presses 1 for yes or 2 for no. |
| 2. Missed call | Mother | If something feels wrong, she gives a missed call at any hour and the clinic calls her back. |
| 3. Family SMS | Family | When a danger sign is reported, the family gets an SMS saying what happened and where to go. |

A message that matches a rule creates a dashboard alert with the rule that fired, and a red alert texts the doctor and the family through the gateway. **The doctor always decides.**

## What's in the app

| Route | For | What it does |
| --- | --- | --- |
| `/` | Clinics and the public | Landing page in Bangla and English, with an interactive phone demo of the weekly call and a pilot application form |
| `/clinic` | Doctors and front desk | Open alerts, the aspirin window, weekly call reach, a call list sorted by dropout risk with a weekly call round, mother profiles with BP charts, visits, referrals to EmONC facilities and birth outcomes, enrolment, messages, the pilot report and the gateway outbox |
| `/patient` | Mothers | Sign-in by SMS code; pregnancy progress, blood pressure history, next check-up, danger signs, and text or voice messages to the clinic |

Some details:

- **Bangla first.** Every screen switches between Bangla and English, including numerals and dates.
- **Risk scoring.** Uses obstetric history, age and blood pressure to produce a heuristic demo score. Every score lists its reasons. The prototype requires clinician validation before use with patients. See [`web/src/clinic/model.ts`](web/src/clinic/model.ts).
- **Voice messages.** Mothers who cannot type can record a voice message. The local AI build transcribes recordings with Whisper-BN. The standalone showcase uses browser speech recognition where available.
- **Bangla danger-sign check.** Every message from a mother, typed or spoken, is read for the twelve danger signs, in Bangla, Banglish or English, and run through the same triage rules as the weekly call. See below.
- **Staff-only data.** Patient tables are protected by Supabase row level security. Only accounts marked `clinic_staff` can read them. Mothers reach only their own record, through database functions that check a session created by an SMS code.
- **Aspirin window.** A high-risk mother under 16 weeks is flagged until the doctor records a decision (prescribed, not indicated, declined), per ASPRE and NICE NG133.
- **Running the clinic.** A Today view (visits due, missed visits, calls left, the gateway queue), Settings, a Team page with admin, doctor and front-desk roles and email invitations (`/clinic/signup`), an audit log, billing from enrolment records, consent withdrawal, data download and erasure, CSV exports and a printable report, and live red-alert notifications.
- **Many clinics.** Each clinic sees only its own mothers, staff and settings (`clinics`, row level security on `clinic_id`).
- **Pilot report.** ANC4+ among delivered mothers, high risk flagged before 16 weeks, red alert to action time, and births kept at the clinic, each against its target.
- **Stand-ins until the real services run.** [`web/src/lib/ai.ts`](web/src/lib/ai.ts) answers like the local AI service when `VITE_LOCAL_AI` is off, and labels its output as a test model. [`web/src/lib/gateway.ts`](web/src/lib/gateway.ts) plays the SMS/IVR provider while `clinic_settings.gateway_mode` is `mock`; every message is still written to `public.outbox`.

## Bangla danger-sign check

Mothers write the way they speak: “সকাল থেকে মাথা খুব ব্যথা করছে”, “rokto jacche”, “বাচ্চা নড়ছে না”. [`web/src/triage/bangla.ts`](web/src/triage/bangla.ts) reads each message in six steps:

1. Normalises the text: Unicode forms of য়, ড়, ঢ়, Bangla digits, hidden characters.
2. Splits it into clauses, so “জ্বর ছিল, এখন নেই” is two thoughts.
3. Matches phrases for the twelve danger signs, allowing one or two letters to differ in longer words (“মাথাবেথা” still means headache).
4. Drops a sign she negates (“জ্বর নেই”, “রক্ত যাচ্ছে না”, “no bleeding”), but keeps “নড়ছে না”, where the না is the sign.
5. Reads a blood pressure such as “১৫২/১০১”.
6. Runs the signs, the pressure and her week through `triage()` in `clinic/model.ts`.

What happens next:

- **Clinic inbox.** Each flagged message shows the level, the rule and the exact words that triggered it. Conversations with unanswered red or amber messages move to the top. A mother's report that matches a rule opens a dashboard alert automatically.
- **Mother's page.** If what she sends reads as a red sign, she is told straight away to call the clinic or go to hospital, without waiting for a reply.

It sorts the inbox and never decides care; the doctor does. Tests: `npm test` (Node 22.18 or later).

## Tech stack

- [React 19](https://react.dev) + TypeScript, built with [Vite](https://vite.dev)
- [React Router](https://reactrouter.com) for the three apps
- [Supabase](https://supabase.com) for Postgres, auth and row level security
- The browser's Web Speech API (`bn-BD`) for Bangla voice notes, where available
- Plain CSS with no UI framework, and hand-drawn SVG charts
- [oxlint](https://oxc.rs) for linting

## Full AI demo

From a fresh clone, run `bash setup-ai-demo.sh`. The launcher downloads the public models, quantizes Whisper-BN, trains XGBoost, installs dependencies and starts the three localhost services. It generates its own local service key. See [prerequisites and demo instructions](ai/README.md).

## Getting started

You need Node.js 22.18 or later for the app, tests and seed script.

```bash
git clone https://github.com/MdSium003/MattriChhaya.git
cd MattriChhaya/web
npm ci
npm run dev
```

Open http://localhost:5173.

**Supabase is required.** Every record the app shows, from patients to messages, lives in the database; the app generates no data of its own.

### Connecting Supabase

1. Create a Supabase project.
2. In the SQL Editor, run `web/supabase/setup.sql`, `step2-login.sql`, `step6-live-workspace.sql` (includes steps 3 to 5) and `step8-platform.sql`, in that order. Every file is safe to run again. `step8` schedules the weekly calls, family SMS and reminders with pg_cron; see [`web/supabase/README.md`](web/supabase/README.md), which also covers connecting a real SMS/voice provider.
3. Copy `web/.env.example` to `web/.env.local`, then fill in the values from **Project Settings → API**:

   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-public-key
   # only for the scripts below, never prefixed with VITE_
   SUPABASE_SECRET_KEY=your-service-role-key
   ```

4. Load the demo clinic and create a staff login:

   ```bash
   npm run seed
   npm run staff -- doctor@example.com "a-strong-password" "Dr. Farhana Ahmed" "Gazipur clinic" Doctor
   ```

5. Sign in at `/clinic/login`.

> `SUPABASE_SECRET_KEY` bypasses row level security. Keep it on your own machine and never give it a `VITE_` prefix, because that would ship it to the browser.

## Scripts

Run these from `web/`:

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Type-check and build for production into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | Lint with oxlint |
| `npm test` | Run the danger-sign tests (Node 22.18+) |
| `npm run seed` | Replace the synthetic clinic in Supabase: patients, readings, calls, alerts, messages, outcomes, facilities, settings |
| `npm run staff` | Create or update a clinic staff login |
| `npm run fit:dropout` | Fit the dropout model to the clinic's call history and rescore every mother |
| `npm run sync:functions` | Copy the triage rules into the Supabase Edge Functions before deploying them |

## Project structure

```
web/
├── src/
│   ├── App.tsx            landing page
│   ├── content.ts         landing copy (bn / en)
│   ├── components/        phone demo, pilot form, clinic preview
│   ├── clinic/            clinic dashboard, patient pages, call list, enrolment
│   ├── patient/           the mother's portal
│   ├── messages.ts        message helpers
│   └── lib/               Supabase client, AI service, SMS/voice gateway
├── scripts/demo-data.ts   the synthetic clinic the seed script loads
├── supabase/              SQL setup and migrations
└── scripts/               seed data and staff accounts
presentation/              slide deck
```

## Demo walkthrough

Run `npm run dev` in `web/` with Supabase connected and seeded.

1. Sign in at `/clinic/login` with a staff account. The dashboard shows open alerts and the high-risk mothers still inside the aspirin window.
2. Open a mother's profile. Record the aspirin decision, a visit with today's BP and the next appointment, or mark an alert called, referred (choose the EmONC facility) or resolved.
3. Choose **Her page** to open the mother's portal as she sees it, or go to `/patient/login`, enter an enrolled number and tap the test SMS to fill in the code.
4. As the mother, send `রক্তপাত হচ্ছে`. She is told to call or go to hospital at once; the clinic gets a red alert, and the outbox shows the SMS to the doctor and the family.
5. In **Call list**, run this week's calls: the test gateway places the IVR calls and logs each answer. **Pilot report** updates from the same records.

The [local AI build](ai/README.md) runs Whisper-BN, schema-constrained Qwen symptom extraction and XGBoost with exact TreeSHAP. Model output cannot override the independent alert rules. Live telephony and SMS remain simulated. Use fictional data.

The browser test uploaded synthetic Bangla speech and verified that a positive bleeding report created one red dashboard alert. The negated recording created no bleeding alert, and the silent recording went to manual review. The staff profile displayed the XGBoost score and TreeSHAP contributions. The voice test used the locally quantized Mozilla checkpoint. See the [AI setup and validation details](ai/README.md).

## Status and roadmap

**Done:** landing site, clinic dashboard, mother's portal, risk scoring, Supabase auth and row level security, bilingual interface.

**Next:**

- [ ] Connect the weekly call, missed-call callback and family SMS to a telephony provider
- [ ] Store messages in Supabase instead of the browser
- [ ] Sign mothers in with a one-time SMS code
- [ ] Pilot with a private maternity clinic

Want to run a pilot at your clinic? Apply on the landing page.

## Open-source tools, outside services and AI use

Listed here as the Aethermind 2026 rules ask (section 7.2).

**Libraries and services**

| Tool | Used for |
| --- | --- |
| [React](https://react.dev), [React Router](https://reactrouter.com), [Vite](https://vite.dev), TypeScript | The web app and its build |
| [Supabase](https://supabase.com) (`@supabase/supabase-js`) | Postgres database, staff sign-in and row level security |
| Web Speech API (built into Chrome and Edge, which send the audio to their speech service) | Writing a mother's Bangla voice note down as text |
| [Google Fonts](https://fonts.google.com): Anek Bangla, Tiro Bangla, Instrument Sans, Instrument Serif | Type |
| Glimmer Vale by Originkit (`web/src/GlimmerVale.tsx`) | The WebGL night-meadow scene behind the landing hero, recoloured for this site |
| [oxlint](https://oxc.rs) | Linting |

**AI tools used while building**

- **OpenAI Codex** assisted with the demo workflow, local AI integration, fixes and verification.
- **Claude Code** (Anthropic) helped write and review code, including the 404 page, the alert actions and the Bangla danger-sign triage.
- The [AI setup and model attribution](ai/README.md) lists the inference services and training data.

If you used another AI tool for code, data, images, audio or the slide deck, add it to this list. Any image or video made fully by AI must also carry a visible label.

## Licence

[MIT](LICENSE).

## Contributing

Issues and pull requests are welcome. Before you open a PR, make sure `npm run lint` and `npm run build` pass, and keep all user-facing text in both Bangla and English.

---

<sub>Built for SDG 3.1: reduce maternal mortality.</sub>
