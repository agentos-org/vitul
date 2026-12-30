import { randomBytes } from 'node:crypto'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'
import { toolBundle } from './index.mjs'
import { mockHost, execute } from './quickjs.mjs'
import { pair } from './pair.mjs'

export async function preview(vite, options, getHtml) {
  const { config, manifest } = options
  const host = mockHost(manifest)
  let source
  const tool = () =>
    !config.opentool
      ? null
      : (source ??= toolBundle(config.opentool.entry, manifest))
  const queue = { tail: Promise.resolve() }
  const port = Number(options.port ?? 1522)
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('Invalid --port')
  const server = await createServer({
    ...vite,
    base: '/_app_' + randomBytes(16).toString('hex') + '/',
    server: {
      host: '127.0.0.1',
      port,
      strictPort: options.port != null,
      cors: false
    },
    appType: 'custom',
    plugins: [
      ...vite.plugins,
      {
        name: 'vitul-preview',
        configureServer(server) {
          server.watcher.on('all', (_event, file) => {
            if (/\.[cm]?[jt]sx?$/.test(file)) source = undefined
          })
          server.middlewares.use(async (req, res, next) => {
            try {
              const path = req.url.split('?')[0]
              if (path === '/') {
                res.setHeader('content-type', 'text/html;charset=utf-8')
                return res.end(
                  await readFile(new URL('preview.html', import.meta.url))
                )
              }
              if (
                path === '/__mp-agentos/mock'
                || path === '/__mp-agentos/app'
              ) {
                const html = await server.transformIndexHtml(
                  '/index.html',
                  await getHtml()
                )
                const mock = path.endsWith('/mock')
                  ? '<script>'
                    + (await readFile(
                      new URL('mock.js', import.meta.url),
                      'utf8'
                    ))
                    + '</script>'
                  : ''
                res.setHeader('content-type', 'text/html;charset=utf-8')
                return res.end(html.replace('<head>', '<head>' + mock))
              }
              if (path !== '/__mp-agentos/call') return next()
              if (
                req.method !== 'POST'
                || req.headers.origin !== 'http://' + req.headers.host
                || req.headers['content-type'] !== 'application/json'
              )
                return res.writeHead(403).end()
              let data = ''
              for await (const chunk of req) {
                data += chunk
                if (data.length > 1048576) return res.writeHead(413).end()
              }
              const message = JSON.parse(data)
              const {
                id,
                protocol,
                protocolVersion,
                method,
                path: route,
                body
              } = message
              if (
                typeof id === 'string'
                && protocol === 'agentos.web.bridge'
                && protocolVersion === '1.0'
                && typeof route === 'string'
                && (route === '/modelkit/app-models'
                  || route.startsWith('/modelkit/app-models/'))
              ) {
                try {
                  const result = host('modelkit.request', message)
                  return res.end(
                    JSON.stringify({ id, ok: true, status: 200, body: result })
                  )
                } catch (e) {
                  const code = e.message
                  return res.end(
                    JSON.stringify({
                      id,
                      ok: false,
                      status: 400,
                      error: { code, message: code }
                    })
                  )
                }
              }
              if (
                !config.opentool
                || typeof id !== 'string'
                || typeof body?.method !== 'string'
                || !body?.params
                || Array.isArray(body.params)
                || typeof body.params !== 'object'
                || protocol !== 'agentos.web.bridge'
                || protocolVersion !== '1.0'
                || method !== 'POST'
                || route !== '/opentool/call'
                || body?.id !== id
                || body?.jsonrpc !== '2.0'
              )
                return res.writeHead(400).end()
              let recentStatus
              const task = queue.tail.then(async () =>
                execute(
                  await tool(),
                  { method: body.method, params: body.params, snapshot: {} },
                  (name, args) =>
                    host(name, args, (text) => {
                      recentStatus = text
                    })
                )
              )
              queue.tail = task.catch(() => {})
              const result = await task
              res.end(
                JSON.stringify({
                  id,
                  ok: true,
                  status: 200,
                  recentStatus,
                  body: { id, jsonrpc: '2.0', result }
                })
              )
            } catch (e) {
              console.error(e)
              res.writeHead(500).end(String(e.message))
            }
          })
        }
      }
    ]
  })
  try {
    await server.listen()
    console.log(
      '  Vitul browser preview  http://127.0.0.1:'
        + server.httpServer.address().port
        + '/'
    )
    if (options.qr) server.pairing = await pair(server, options, tool)
    return server
  } catch (error) {
    await server.close()
    throw error
  }
}
