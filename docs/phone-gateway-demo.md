# Demo gateway: your own phone's SIM

Until a BTRC-approved provider is connected, an Android phone with a normal SIM can be the gateway for **team phones only**. Your SIM's normal SMS rates apply.

| What | How it works with a phone |
| --- | --- |
| SMS (sign-in code, doctor and family alerts, reminders, replies) | Sent from the SIM by the **SMS Gateway for Android** app, with delivery receipts |
| Weekly call and missed-call call-back | A phone can't run a keypad call, so they go out as an **SMS questionnaire**: “নম্বর লিখে উত্তর দিন… ১ রক্তপাত, ২ খিঁচুনি…”. Her numbered reply counts as the keypad answers; a reply in words goes to the clinic inbox and is read for danger signs |
| Missed call to the clinic number | The free **MacroDroid** app reports it, and a call-back questionnaire follows |
| Recording after the call | Not possible with a phone. Voice notes still work from the mother's web page |

Already done: the `phone-bridge` function is deployed, and `PROVIDER_BRIDGE_URL` and `PROVIDER_BRIDGE_KEY` are set on Supabase. The bridge key is also in `web/.env.local`.

## 1. The gateway phone
1. Install **SMS Gateway for Android** from Google Play or [sms-gate.app](https://sms-gate.app) on the phone with the SIM.
2. Turn on **Cloud server** and start the app. Note the **username** and **password** on its Home tab.
3. Under **Settings → Webhooks**, copy the **Signing key**.
4. Under Android's settings, turn off battery optimisation for the app (and for MacroDroid), so Android doesn't stop them.

## 2. Give Supabase the app's credentials (from `web/`)
```powershell
npx supabase secrets set SMSGATE_USER=<username> SMSGATE_PASSWORD=<password> SMSGATE_SIGNING_KEY=<signing key>
```
Answer **Yes** when it asks.

## 3. Send the app's events to the bridge
Run once. It asks for the app's username and password, and registers four webhooks:
```powershell
$u = Read-Host 'SMS Gateway username'; $p = Read-Host 'SMS Gateway password'; $auth = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${u}:${p}")); foreach ($e in 'sms:received','sms:sent','sms:delivered','sms:failed') { Invoke-RestMethod -Method Post -Uri 'https://api.sms-gate.app/3rdparty/v1/webhooks' -Headers @{ Authorization = $auth } -ContentType 'application/json' -Body (@{ url = 'https://zmhkmtupenpvakthaedm.supabase.co/functions/v1/phone-bridge/incoming'; event = $e } | ConvertTo-Json) }
```

## 4. Missed calls (MacroDroid, on the gateway phone)
Create one macro:
- **Trigger:** Call Missed (any number).
- **Action:** HTTP Request
  - **POST** `https://zmhkmtupenpvakthaedm.supabase.co/functions/v1/phone-bridge/missed-call`
  - Header `x-bridge-key`: the `PROVIDER_BRIDGE_KEY` value from `web/.env.local`
  - Content type `application/json`, body `{"from":"<caller number>"}`. Insert the caller's number with MacroDroid's magic text for the missed-call number.

## 5. The dispatcher timer (SQL Editor)
1. Store the gateway secret in Vault. Paste the `GATEWAY_WEBHOOK_SECRET` you set earlier:
   ```sql
   select vault.create_secret('<GATEWAY_WEBHOOK_SECRET>', 'gateway_webhook_secret');
   ```
2. Run `web/supabase/step10-dispatch-timer.sql`. It runs `gateway-dispatch` every minute, and sends nothing while every clinic is in Test mode.

## 6. A test clinic with team phones only
From `web/`, with four different team phones:
```powershell
node --env-file=.env.local scripts/create-test-clinic.mjs --sim <gateway SIM> --mother <team phone> --doctor <team phone> --family <team phone>
```
This creates *MattriChhaya live test clinic* in Test mode, with one fictional mother. Its staff login is saved in `web/.env.local` (`TEST_STAFF_EMAIL`, `TEST_STAFF_PASSWORD`).

## 7. Go live and test (test clinic only)
1. Sign in at `/clinic/login` with the test staff login. Go to **Settings → SMS and call gateway → Live** and save. Never switch the showcase clinic to Live: its sample numbers belong to strangers.
2. **Sign-in code:** `/patient/login` with the mother phone's number. The SMS arrives within a minute.
3. **Weekly questionnaire:** **Call list → Run this week's calls**. The mother phone gets the questionnaire; reply `১`. A red alert appears, and the doctor and family phones get SMS.
4. **Missed call:** ring the gateway phone from the mother phone and hang up. A call-back questionnaire arrives.
5. **Family reply:** from the family phone, reply `রক্তপাত হচ্ছে`. A family check-in and an alert appear.
6. Check **Outbox**: each row moves to *Sent*, then *Delivered*, with the app's message reference.

Switch the test clinic back to **Test** when you're done.
