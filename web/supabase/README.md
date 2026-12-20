# Database and server functions

## SQL, in order

Run each file once in the Supabase SQL Editor (all are safe to run again):

1. `setup.sql`, then `step2-login.sql`
2. `step6-live-workspace.sql` (includes steps 3 to 5)
3. `step8-platform.sql` (clinics, roles, audit log, consent, the schedule; it also replaces `step7`)

`step8` schedules `public.cron_tick()` every 15 minutes with **pg_cron**. If it prints a notice that pg_cron is missing, enable it under **Database → Extensions** and run `step8` again. The tick:

- queues the weekly call on each clinic's call day and hour, the family's danger-sign SMS every `family_sms_days`, visit reminders `reminder_hours` ahead, and the owner's report on Sunday morning;
- in test mode (`clinics.gateway_mode = 'mock'`) marks them simulated and records whether each call was answered;
- recalculates every mother's dropout score at 2 am, Dhaka time.

Then, from `web/`: `npm run seed` for the synthetic clinic, and `npm run fit:dropout` to fit the dropout model to its call history.

## Connecting a real SMS/voice provider

Everything provider-specific lives in **`functions/_shared/provider.ts`**: implement `sendSms` and `startCall` with the provider's API. The rest is ready:

| Piece | What it does |
| --- | --- |
| `public.outbox` | The queue. Rows with `status = 'queued'` and `provider = 'provider'` are waiting to go out. |
| `functions/gateway-dispatch` | Sends queued rows for clinics in `live` mode; retries three times, five minutes apart. |
| `functions/gateway-webhook` | Receives the provider's reports as `GatewayEvent`s (see `functions/_shared/gateway.ts`): delivery reports, missed calls, keypad answers, unanswered calls, incoming SMS and voice recordings. It writes check-ins, messages and alerts, and records when the doctor's alert SMS was delivered. |
| `functions/_shared/gateway.ts` | The event contract, the 12 call questions and their Bangla prompts. Tested in `web/tests/gateway.test.ts`. |

The provider's adapter turns its own callbacks into `GatewayEvent`s and POSTs them to the webhook with the header `x-gateway-secret`. A weekly call passes `outbox_id` in its script; send it back with the keypad answers (`{ "type": "keypad", "outbox_id": 42, "answers": { "bleeding": 1, "fever": 2 } }`).

Deploy (Supabase CLI, from `web/`):

```sh
npm run sync:functions          # copies the danger-sign reader and triage rules
supabase functions deploy gateway-webhook --no-verify-jwt
supabase functions deploy gateway-dispatch --no-verify-jwt
supabase secrets set GATEWAY_WEBHOOK_SECRET=<long random> AI_SERVER_URL=<https://your-ai-server> AI_SERVER_KEY=<shared key>
```

Run the dispatcher every two minutes (needs the `pg_net` extension):

```sql
select cron.schedule('mattrichhaya-dispatch', '*/2 * * * *', $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/gateway-dispatch',
    headers := jsonb_build_object('x-gateway-secret', '<the same secret>')
  )
$$);
```

Then switch the clinic to **Live** in the app's Settings.

Voice recordings go to the local AI server's `/api/ai/transcribe` with the headers `X-Mattri-Demo: 1` and `X-Mattri-Key: <AI_SERVER_KEY>`; the server should check that key before exposing itself beyond localhost.

## Data residency

The PDPO 2025 calls for personal data to stay in Bangladesh. Supabase has no Bangladesh region, so before real patients are enrolled, move the database to a Bangladesh-hosted PostgreSQL (the SQL here is plain PostgreSQL plus `auth.users`), or keep Supabase only for synthetic demos.
