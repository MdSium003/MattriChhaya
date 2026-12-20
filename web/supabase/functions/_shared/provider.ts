import type { CallScript } from './gateway.ts'

/* ------------------------------------------------------------------ *
 *  The one file a provider integration changes.
 *
 *  Implement these two functions with the provider's API (an approved
 *  Bangladeshi SMS aggregator and IVR service). Return the provider's
 *  own id for the message or call; its delivery reports and keypad
 *  answers then come back to gateway-webhook as GatewayEvents, carrying
 *  that id or the outbox_id passed in the call script.
 * ------------------------------------------------------------------ */

export type Sent = { ref: string }

export interface Provider {
  sendSms(to: string, text: string, outboxId: number): Promise<Sent>
  startCall(to: string, script: CallScript): Promise<Sent>
}

const notConnected = (what: string) =>
  new Error(`No ${what} provider is connected. Implement it in supabase/functions/_shared/provider.ts.`)

export const provider: Provider = {
  sendSms() {
    return Promise.reject(notConnected('SMS'))
  },
  startCall() {
    return Promise.reject(notConnected('voice'))
  },
}
