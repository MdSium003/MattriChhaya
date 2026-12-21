// Copies a pilot application to the team's Google Sheet.
//
// The sheet's Apps Script URL (scripts/google-sheet-pilot.gs) stays on the
// server as PILOT_SHEET_URL, with no VITE_ prefix, so it never reaches the
// browser. The application itself is saved in Supabase by the page.

const VOLUMES = new Set(['under-30', '30-80', 'over-80'])
const text = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max

async function pilot(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const origin = request.headers.get('Origin')
  if (origin && origin !== url.origin) return new Response(null, { status: 403 })
  const sheet = process.env.PILOT_SHEET_URL
  if (!sheet) return Response.json({ error: 'Sheet not configured' }, { status: 503 })
  if (Number(request.headers.get('Content-Length')) > 4096) return new Response(null, { status: 413 })

  let row: Record<string, unknown>
  try {
    row = await request.json()
  } catch {
    return Response.json({ error: 'Invalid application' }, { status: 400 })
  }
  const phone = typeof row.phone === 'string' ? row.phone : ''
  if (!text(row.clinic_name, 200) || !text(row.contact_name, 120) || !text(row.district, 80)
    || !/^(\+?88)?01[3-9]\d{8}$/.test(phone) || !VOLUMES.has(String(row.monthly_volume)) || !['bn', 'en'].includes(String(row.lang))) {
    return Response.json({ error: 'Invalid application' }, { status: 400 })
  }

  try {
    const target = new URL(sheet)
    if (target.protocol !== 'https:' || target.hostname !== 'script.google.com') throw new Error('Unexpected sheet URL')
    const r = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        clinic_name: row.clinic_name, contact_name: row.contact_name, phone, district: row.district,
        monthly_volume: row.monthly_volume, lang: row.lang, submitted_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(15_000),
    })
    return r.ok ? new Response(null, { status: 204 }) : Response.json({ error: 'Sheet unavailable' }, { status: 502 })
  } catch {
    return Response.json({ error: 'Sheet unavailable' }, { status: 502 })
  }
}

export { pilot as POST }
