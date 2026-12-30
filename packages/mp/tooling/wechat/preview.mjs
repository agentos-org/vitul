import { watch } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, sep } from 'node:path'
import { compile, publish } from './project.mjs'

async function listen(server, preferred) {
  let port = Number(preferred ?? 1523)
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('Invalid --port')
  for (;;) {
    try {
      await new Promise((resolve, reject) => {
        const onError = (error) => {
          server.off('listening', onListen)
          reject(error)
        }
        const onListen = () => {
          server.off('error', onError)
          resolve()
        }
        server
          .once('error', onError)
          .once('listening', onListen)
          .listen(port, '127.0.0.1')
      })
      return port
    } catch (error) {
      if (preferred != null || error.code !== 'EADDRINUSE' || port === 65535)
        throw error
      port++
    }
  }
}

export async function preview(root, options) {
  const html = (
    await readFile(new URL('./preview.html', import.meta.url), 'utf8')
  ).replace('__VITUL_TITLE__', () =>
    JSON.stringify(options.productName).replaceAll('<', '\\u003c')
  )
  const clients = new Set()
  let bundle
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"
    )
    if (req.method !== 'GET' || req.headers.host !== '127.0.0.1:' + port)
      return res.writeHead(403).end()
    const send = (type, body) => {
      res.setHeader('Content-Type', type + '; charset=utf-8')
      res.end(body)
    }
    const asset = bundle.assets.get(req.url)
    if (asset !== undefined)
      return send(
        req.url.endsWith('.css') ? 'text/css' : 'text/javascript',
        asset
      )
    switch (req.url) {
      case '/':
        return send('text/html', html)
      case '/screen/en':
      case '/screen/zh-CN':
        return send(
          'text/html',
          `<!doctype html><html lang="${req.url.slice(8)}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font-family:system-ui}button{cursor:pointer}button:disabled{cursor:default}</style><link rel="stylesheet" href="/screen.css"><body><div id="app"></div><script type="module" src="/screen.js"></script></body></html>`
        )
      case '/events':
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          Connection: 'keep-alive'
        })
        res.write(': connected\n\n')
        clients.add(res)
        res.on('close', () => clients.delete(res))
        return
      default:
        res.writeHead(404).end()
    }
  })
  const watchers = new Map()
  const send = (data) => {
    for (const client of clients)
      client.write('data: ' + JSON.stringify(data) + '\n\n')
  }
  let timer,
    active = Promise.resolve(),
    closed = false
  function schedule(_, name) {
    if (
      closed
      || !name
      || !/[.](?:[cm]?[jt]sx?|css|json|png|jpe?g|gif|webp)$/.test(name)
    )
      return
    if (name === 'vitul.conf.json') {
      send({ error: 'Configuration changed. Restart vitul dev.' })
      return
    }
    clearTimeout(timer)
    timer = setTimeout(() => {
      active = active.then(async () => {
        if (closed) return
        try {
          await rebuild()
          send({ reload: true })
        } catch (e) {
          console.error(e.message)
          send({ error: e.message })
        }
      })
    }, 100)
  }
  async function rebuild() {
    const [native, web] = await Promise.all([
      compile(root, options),
      compile(root, options, true)
    ])
    if (closed) return
    await publish(root, native)
    bundle = web
    const dirs = new Set([root])
    for (const file of [...native.files, ...web.files]) {
      if (
        file.startsWith(root + sep)
        && !file.includes(sep + 'node_modules' + sep)
      )
        dirs.add(dirname(file))
    }
    if (closed) return
    for (const dir of dirs)
      if (!watchers.has(dir)) watchers.set(dir, watch(dir, schedule))
    for (const [dir, w] of watchers)
      if (!dirs.has(dir)) {
        w.close()
        watchers.delete(dir)
      }
  }
  async function close() {
    closed = true
    clearTimeout(timer)
    for (const watcher of watchers.values()) watcher.close()
    for (const client of clients) client.end()
    if (server.listening)
      await new Promise((resolve) => {
        server.close(resolve)
        server.closeAllConnections()
      })
    await active
  }
  let port
  try {
    await rebuild()
    port = await listen(server, options.port)
  } catch (e) {
    await close()
    throw e
  }
  const url = 'http://127.0.0.1:' + port + '/'
  console.log('Vitul mp-wechat browser preview  ' + url)
  console.log(
    'Local simulation only. Import dist-mp-wechat in WeChat DevTools for platform testing.'
  )
  return { url, close }
}
