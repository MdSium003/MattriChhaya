import { bdPhone, type CallScript } from './gateway.ts'

export type Sent = { ref: string }
export interface Provider {
  sendSms(to: string, text: string, outboxId: number): Promise<Sent>
  startCall(to: string, script: CallScript): Promise<Sent>
}

export function createProvider(base: string, key: string, send: typeof fetch = fetch): Provider {
  const endpoint = new URL(base.endsWith('/') ? base : base + '/')
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || !key) {
    throw new Error('Configure an HTTPS gateway bridge and its bearer token')
  }

  async function request(route: string, to: string, outboxId: number, payload: Record<string, unknown>): Promise<Sent> {
    const phone = bdPhone(to)
    if (!phone) throw new Error('Invalid Bangladeshi recipient')
    const result = await send(new URL(route, endpoint), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'Idempotency-Key': `mattrichhaya-outbox-${outboxId}` },
      body: JSON.stringify({ ...payload, to: '+88' + phone, outbox_id: outboxId }),
    })
    if (!result.ok) throw new Error(`Gateway bridge returned HTTP ${result.status}`)
    const body = await result.json()
    if (typeof body.ref !== 'string' || !body.ref.trim() || body.ref.length > 200) throw new Error('Missing or invalid gateway reference')
    return { ref: body.ref }
  }

  return {
    sendSms: (to, text, id) => request('sms', to, id, { text }),
    startCall: (to, script) => request('calls', to, script.outbox_id, { script }),
  }
}
