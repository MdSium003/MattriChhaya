# মাতৃছায়া · Mattrichaya

**Every pregnancy followed. Every danger sign caught.**

A Bangla voice and SMS early-warning system for private maternity clinics in Bangladesh. Each mother gets a weekly check-in call on any phone, including a button phone, at no cost to her. A missed call reaches the clinic at any hour, and her family gets an SMS when a danger sign shows up. The clinic sees all of it on one dashboard.

> This repository is a working showcase: the landing site, the clinic dashboard and the mother's portal. The weekly calls and SMS are simulated in the browser and are not yet connected to a telephony provider. All patient data is generated demo data.

## Why

Mothers in Bangladesh rarely die for lack of a first check-up. They die between check-ups. In the national maternal death reviews, 93% of the mothers who died had at least one check-up, but only 34% had completed four. High blood pressure, headaches and swelling build up over weeks, and nobody at the clinic hears about it.

71% of women in Bangladesh own a mobile phone, but only 26% use mobile internet. So Mattrichaya runs on voice calls and SMS, not a smartphone app.

<sub>Sources: UN MMEIG 2025; DGHS National MPDSR Report 2024; GSMA Mobile Gender Gap 2026.</sub>

## How it works

The system reaches a mother in three ways:

| Path | Who | What happens |
| --- | --- | --- |
| 1. Weekly call | Mother | A recorded Bangla call asks about danger signs. She presses 1 for yes or 2 for no. |
| 2. Missed call | Mother | If something feels wrong, she gives a missed call at any hour and the clinic calls her back. |
| 3. Family SMS | Family | When a danger sign is reported, the family gets an SMS saying what happened and where to go. |

Every red or amber alert lands on the clinic dashboard with the reason it was raised. **The doctor always decides.**

## What's in the app

| Route | For | What it does |
| --- | --- | --- |
| `/` | Clinics and the public | Landing page in Bangla and English, with an interactive phone demo of the weekly call and a pilot application form |
| `/clinic` | Doctors and front desk | Open alerts, weekly call reach, a 12-week trend, a call list sorted by dropout risk, mother profiles with BP charts, enrolment and messages |
| `/patient` | Mothers | Pregnancy progress, blood pressure history, next check-up, danger signs, and text or voice messages to the clinic |

Some details:

- **Bangla first.** Every screen switches between Bangla and English, including numerals and dates.
- **Risk scoring.** Uses obstetric history, age and blood pressure (≥ 140/90, or a rise of 15 or more). Every score lists its reasons. See [`web/src/clinic/model.ts`](web/src/clinic/model.ts).
- **Voice messages.** Mothers who cannot type can record a voice message.
- **Staff-only data.** Patient tables are protected by Supabase row level security. Only accounts marked `clinic_staff` can read them.

## Tech stack

- [React 19](https://react.dev) + TypeScript, built with [Vite](https://vite.dev)
- [React Router](https://reactrouter.com) for the three apps
- [Supabase](https://supabase.com) for Postgres, auth and row level security
- Plain CSS with no UI framework, and hand-drawn SVG charts
- [oxlint](https://oxc.rs) for linting

## Getting started

You need Node.js 20.19+ or 22.12+.

```bash
git clone https://github.com/MdSium003/MattriChhaya.git
cd MattriChhaya/web
npm install
npm run dev
```

Open http://localhost:5173.

**Supabase is optional.** Without it, the clinic dashboard generates the same demo data in the browser, so you can try everything locally. The mother's portal at `/patient/login` accepts any phone number.

### Connecting Supabase

1. Create a Supabase project.
2. Run the SQL in `web/supabase/setup.sql`, then `web/supabase/step2-login.sql`, then `web/supabase/step3-alert-actions.sql`, in the SQL Editor. All three are safe to run again. The same SQL is split into files in [`web/supabase/migrations`](web/supabase/migrations).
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
| `npm run seed` | Replace the demo rows in Supabase |
| `npm run staff` | Create or update a clinic staff login |

## Project structure

```
web/
├── src/
│   ├── App.tsx            landing page
│   ├── content.ts         landing copy (bn / en)
│   ├── components/        phone demo, pilot form, clinic preview
│   ├── clinic/            clinic dashboard, patient pages, call list, enrolment
│   ├── patient/           the mother's portal
│   ├── messages.ts        mother–clinic conversations
│   └── lib/supabase.ts    Supabase client
├── supabase/              SQL setup and migrations
└── scripts/               seed data and staff accounts
presentation/              slide deck
```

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
| [Google Fonts](https://fonts.google.com): Anek Bangla, Tiro Bangla, Instrument Sans, Instrument Serif | Type |
| Glimmer Vale by Originkit (`web/src/GlimmerVale.tsx`) | The WebGL night-meadow scene behind the landing hero, recoloured for this site |
| [oxlint](https://oxc.rs) | Linting |

**AI tools used while building**

- **Claude Code** (Anthropic) helped write and review code, including the 404 page, the alert actions and the Bangla danger-sign triage.

If you used another AI tool for code, data, images, audio or the slide deck, add it to this list. Any image or video made fully by AI must also carry a visible label.

## Licence

[MIT](LICENSE).

## Contributing

Issues and pull requests are welcome. Before you open a PR, make sure `npm run lint` and `npm run build` pass, and keep all user-facing text in both Bangla and English.

---

<sub>Built for SDG 3.1: reduce maternal mortality.</sub>
