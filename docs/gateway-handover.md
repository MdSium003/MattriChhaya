# Gateway provider handover

## Provider approval

Bulk SMS Dhaka documents SMS delivery status and outbound IVR broadcasts. Its public documentation does not establish programmable per-question DTMF, recorded answers, a missed-call number or inbound SMS callbacks. Confirm all four before selecting and paying a vendor. MiMSMS is another SMS option with a public API. Confirm BTRC authorization, hosting location, sender-ID approval, test number, Unicode message price, voice price and webhook signature format with the approved vendor.

- [Bulk SMS Dhaka API](https://bulksmsdhaka.com/api/documentation)
- [MiMSMS API](https://apidoc.mimsms.com/)

## Bridge contract

Set these server-side Supabase secrets after obtaining a provider sandbox.

| Variable | Purpose |
| --- | --- |
| `PROVIDER_BRIDGE_URL`, `PROVIDER_BRIDGE_KEY` | HTTPS URL and bearer token for the vendor-facing bridge |
| `GATEWAY_WEBHOOK_SECRET` | Secret shared by the bridge, webhook and dispatcher timer |
| `PROVIDER_AUDIO_HOSTS` | Exact vendor HTTPS recording hostnames, comma separated |
| `AI_SERVER_URL`, `AI_SERVER_KEY` | Laptop's stable HTTPS tunnel and the inference key |

The dispatcher POSTs to `sms` and `calls` below the bridge base URL. Both requests have the normalized recipient in `to` and numeric `outbox_id`. SMS includes `text`. Calls include `script`, which contains the greeting, question codes and Bangla prompts, and recording instruction. Return `{"ref":"vendor-reference"}` only after accepting the request. Honor the `Idempotency-Key` header so a timed-out request can safely be retried.

Verify the vendor's own webhook signature in the bridge, then translate its documented payload into the [GatewayEvent schema](../web/supabase/functions/_shared/gateway.ts). POST the event to `gateway-webhook` with `x-gateway-secret`. Return the same `outbox_id` on call results and include it on delivery reports whenever possible. Keep the recording host within the configured allowlist. Use one synthetic clinic and team test numbers until routing and callback retries have been verified.

## Bangla recording prompts

Record the greeting, each of the 12 prompts in [the call script](../web/supabase/functions/_shared/gateway.ts) together with its keypad instruction, and the following closing prompt. A speaker can record one file per question using its symptom code as the filename. Record the clinic name as requested by the vendor or use the provider's text-to-speech for the dynamic greeting. Confirm the provider's required audio format before recording and uploading.

- Greeting: “আসসালামু আলাইকুম। মাতৃছায়া থেকে আপনার সাপ্তাহিক খোঁজ নিচ্ছি।”
- Keypad: “হ্যাঁ হলে ১, না হলে ২ চাপুন।”
- Recording: “বিপ শব্দের পরে অন্য কোনো লক্ষণ থাকলে বলুন।”

A native voice recording and a provider account are still needed for the live test. Keep the clinic in Test mode until the weekly call, missed call, family reply, OTP, recording and delivery receipt have each been observed on team devices.
