const LIMIT = 3 * 1024 * 1024
const ROUTES = new Map([
  ['/api/ai/health', 'GET'],
  ['/api/ai/transcribe', 'POST'],
  ['/api/ai/extract', 'POST'],
  ['/api/ai/risk', 'POST'],
])

async function proxy(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const expectedMethod = ROUTES.get(url.pathname)
  if (!expectedMethod) return Response.json({ error: 'Not found' }, { status: 404 })
  if (request.method !== expectedMethod) return new Response(null, { status: 405, headers: { Allow: expectedMethod } })
  const origin = request.headers.get('Origin')
  if (origin && origin !== url.origin) return new Response(null, { status: 403 })
  const key = process.env.AI_SERVER_KEY
  const backend = process.env.AI_SERVER_URL
  if (!key || !backend) return Response.json({ error: 'AI unavailable' }, { status: 503 })

  try {
    const target = new URL(url.pathname, backend)
    if (target.protocol !== 'https:') throw new Error('HTTPS backend required')
    const headers = new Headers({ 'X-Mattri-Demo': '1', 'X-Mattri-Key': key })
    let body: Uint8Array<ArrayBuffer> | undefined
    if (request.body) {
      const limit = url.pathname.endsWith('/transcribe') ? LIMIT : 16 * 1024
      if (Number(request.headers.get('Content-Length')) > limit) return new Response(null, { status: 413 })
      const reader = request.body.getReader()
      const chunks: Uint8Array[] = []
      let size = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.length
        if (size > limit) {
          await reader.cancel()
          return new Response(null, { status: 413 })
        }
        chunks.push(value)
      }
      body = new Uint8Array(size)
      let offset = 0
      for (const chunk of chunks) {
        body.set(chunk, offset)
        offset += chunk.length
      }
      headers.set('Content-Type', request.headers.get('Content-Type') ?? 'application/octet-stream')
    }
    const upstream = await fetch(target, {
      method: expectedMethod, headers, body, redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(175_000)]),
    })
    if (upstream.status >= 500) return Response.json({ error: 'AI unavailable' }, { status: 502 })
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { 'Content-Type': upstream.headers.get('Content-Type') ?? 'application/json', 'Cache-Control': 'no-store' },
    })
  } catch {
    return Response.json({ error: 'AI unavailable' }, { status: 502 })
  }
}

export { proxy as GET, proxy as POST }
