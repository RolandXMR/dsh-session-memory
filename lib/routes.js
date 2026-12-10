/**
 * JSON routes for the Memory side card, mounted on the Host web server under
 * `/api/session-memory/*`, behind the host's own `/api` access check.
 *
 * Each route takes a POST with a JSON body and answers
 * `{ ok: true, value }` or `{ ok: false, error: { message } }`.
 *
 * @module dsh-session-memory/routes
 */

export const API_PREFIX = '/api/session-memory'

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Register the routes once the web server's `connection` service exists. A
 * Host without it (a terminal-only profile) keeps the tools and skips the card.
 * @param {any} ctx - plugin context.
 * @param {Record<string, (body: any) => Promise<unknown> | unknown>} routes - name → handler.
 */
export function registerRoutes(ctx, routes) {
  if (typeof ctx.inject !== 'function') return
  ctx.inject(['connection'], scoped => {
    const fetchRoutes = scoped.connection?.fetch
    if (typeof fetchRoutes?.register !== 'function') {
      scoped.logger?.warn?.('session-memory: this host cannot serve plugin routes; the Memory side card is unavailable')
      return
    }
    for (const [name, handler] of Object.entries(routes)) {
      scoped.effect(() => fetchRoutes.register({
        path: `${API_PREFIX}/${name}`,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: async request => {
          let body
          try {
            const text = await request.text()
            body = text.trim() === '' ? {} : JSON.parse(text)
          } catch {
            return json({ ok: false, error: { message: 'Request body is not JSON.' } }, 400)
          }
          try {
            return json({ ok: true, value: await handler(body ?? {}) })
          } catch (error) {
            return json({ ok: false, error: { message: errorText(error) } })
          }
        },
      }), `session-memory: route ${name}`)
    }
  })
}
