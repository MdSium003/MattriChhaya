# Plan: local AI server and SMS/call gateway

Two jobs connect MattriChhaya to the real world. The app already uses stand-ins for both, and runs end to end without them. Each job swaps a stand-in for the real thing. No screens need changing.

| Job | Stand-in today | The real thing |
| --- | --- | --- |
| AI server | `web/src/lib/ai.ts` answers like the server (model name starts with `mock`) | `ai/service.py`: Whisper-BN, Qwen limited to the 12 signs, XGBoost + SHAP |
| SMS/call gateway | `clinics.gateway_mode = 'mock'`: nothing leaves, the outbox marks rows *Test* | An approved Bangladeshi SMS + IVR provider, behind `web/supabase/functions/` |

Read first: `ai/README.md`, `web/supabase/README.md`, `web/supabase/functions/_shared/gateway.ts`.

---

## Part A: AI server (about 1–2 days)

### A1. Run it locally
- Use WSL2 (Ubuntu): `bash setup-ai-demo.sh --setup-only`, then `bash setup-ai-demo.sh`.
- On a 4 GB GPU, keep the quantized whisper.cpp model (the default from the script).
- **Done when:** the README's voice demo works on `localhost`: a bleeding clip gives a red alert, a "no bleeding" clip gives none, a silent clip goes to review.

### A2. Require a shared key
- `ai/service.py` only checks `X-Mattri-Demo: 1`. Also require `X-Mattri-Key` to equal an environment variable `MATRI_AI_KEY`, compared in constant time (`hmac.compare_digest`).
- **Done when:** a request without the key gets 403.

### A3. Make the laptop reachable
- Install `cloudflared`. For testing: `cloudflared tunnel --url http://localhost:8010`. For the demo: a named tunnel on a domain, so the address doesn't change.
- **Done when:** `https://<tunnel>/api/ai/health` answers from outside.

### A4. Connect the Vercel site
- Add `web/api/ai/[...path].ts`, a Vercel function that forwards `/api/ai/*` to `AI_SERVER_URL` and adds `X-Mattri-Demo: 1` and `X-Mattri-Key`.
- Keep request bodies under 4 MB, and set the function's `maxDuration`, because the first transcription is slow.
- Vercel env: `AI_SERVER_URL`, `AI_SERVER_KEY`, `VITE_LOCAL_AI=1`. Redeploy.
- **Done when:** on the Vercel site, a mother's voice note gets a Whisper transcript, and the patient page's model card shows the XGBoost model instead of "Test model".

### A5. Measure it (for the deck)
- Write 40–60 synthetic Bangla/Banglish messages labelled with their signs, including negated, hypothetical and other-person cases. Record 10–15 of them as audio.
- Report precision and recall for three readers: rules alone, LLM alone, both agreeing. Also report Whisper's word error rate on the recordings.
- **Done when:** one table of your own numbers replaces the model-card figures in the deck.

---

## Part B: SMS and call gateway (about 3–5 days, plus provider paperwork)

### B1. Choose a provider (start now; approvals take weeks)
- You need **bulk SMS with a sender ID**, **outbound IVR with keypad (DTMF) input and call recording**, a **missed-call (long code) number**, and **webhooks** for delivery reports, key presses, missed calls and incoming SMS.
- Ask for a sandbox, per-SMS and per-minute prices, and where data is stored.
- Register the sender ID in the clinic's name.

### B2. Record the call audio
- Record the 12 questions and their keypad instruction in `QUESTIONS` / `KEYS` (`_shared/gateway.ts`), plus a greeting and a "say anything else after the tone" prompt.
- Use a real Bangla voice; upload to the provider if it plays files instead of text-to-speech.

### B3. Implement the one provider file
- `web/supabase/functions/_shared/provider.ts`:
  - `sendSms(to, text, outboxId)` → `{ ref }`
  - `startCall(to, script)` → `{ ref }`. The script carries `outbox_id`, the greeting and 12 prompts, and `record_after`.
- Pass `outbox_id` to the provider as call or message metadata, so it comes back in the callbacks.

### B4. Translate the provider's callbacks
- Write a small adapter (another edge function, or the provider's own webhook settings) that turns each provider callback into a `GatewayEvent` and POSTs it to `gateway-webhook` with header `x-gateway-secret`:

| Provider says | Send |
| --- | --- |
| SMS/call sent, delivered, failed | `{ type: 'delivery', outbox_id or provider_ref, status }` |
| Missed call on the clinic number | `{ type: 'missed_call', from }` |
| Keypad answers at the end of a call | `{ type: 'keypad', outbox_id, answers: { bleeding: 1, fever: 2, … } }` |
| Call not answered | `{ type: 'no_answer', outbox_id }` |
| Incoming SMS | `{ type: 'sms_in', from, text }` |
| Voice recording | `{ type: 'recording', from, audio_url, secs, outbox_id }` |

### B5. Deploy
From `web/`:
```sh
npm run sync:functions
supabase functions deploy gateway-webhook --no-verify-jwt
supabase functions deploy gateway-dispatch --no-verify-jwt
supabase secrets set GATEWAY_WEBHOOK_SECRET=<long random> AI_SERVER_URL=<tunnel> AI_SERVER_KEY=<same as A2>
```
Then add the dispatcher timer from `web/supabase/README.md` (needs `pg_net`).

### B6. Fix before going live
- `public.request_login_code` (in `step8-platform.sql`) inserts the sign-in SMS without `provider = 'provider'`, so the dispatcher would skip it in Live mode. Add `provider` to that insert, as `queue_contacts` does, and re-run the function.

### B7. Go live, one phone at a time
- In the app: **Settings → SMS and call gateway → Live**.
- Test on a team member's button phone, with the enrolled number set to that phone:
  1. **Weekly call:** Call list → "Run this week's calls" → the phone rings → press 1 for bleeding → a red alert appears in the clinic, and the doctor's and family's phones get the SMS.
  2. **Missed call:** ring the clinic number and hang up → a call-back within a few minutes.
  3. **Family reply:** reply to the family SMS with "রক্তপাত" → a Path 3 check-in and an alert.
  4. **Sign-in code:** `/patient/login` → a real SMS arrives with the code.
  5. **Recording:** say "মাথা খুব ব্যথা করছে" after the tone → a voice message with a transcript in the inbox.
- **Done when:** all five work and the Outbox shows *Sent* or *Delivered* instead of *Test*. The Pilot report's "Alert reaches the doctor" then measures real delivery times.

---

## Order and handover
1. B1 first (paperwork is slow), then all of Part A while waiting, then B2 → B7.
2. A2 and B5 share the AI key: set the same value on the AI server, in Supabase secrets and in Vercel.
3. Never put `SUPABASE_SECRET_KEY` or the gateway secret in Vercel's `VITE_` variables.
4. Use only synthetic data until hosting moves to Bangladesh (see `web/supabase/README.md`).

## Implementation and remaining verification

- The laptop uses the same Whisper-BN, Qwen and XGBoost models. Inference now requires a shared key. The Vite and Vercel proxies attach it on the server.
- A temporary Cloudflare tunnel returned the public health response and 403 for a keyless inference request. A stable hostname and deployed Vercel environment still need project access.
- [Benchmark results for the pitch deck](ai-evaluation.md) report 48 text cases and 12 synthetic clips.
- [Gateway handover](gateway-handover.md) records provider selection criteria, bridge and callback contracts, and the native recording prompts. SQL step 9 routes live OTP and alert SMS and atomically leases outbox rows. An approved provider account, sandbox credentials and vendor webhook specification are still needed before live delivery can be verified.
