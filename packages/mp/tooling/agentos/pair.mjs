import { networkInterfaces } from 'node:os'
import { createServer } from 'node:https'
import { request } from 'node:http'
import { X509Certificate, randomBytes } from 'node:crypto'
import { generate } from 'selfsigned'
import qr from 'qrcode'

const token = () => randomBytes(24).toString('hex')
const privateIPv4 = (ip) =>
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)

// Only authenticated TLS requests reach the loopback Vite server. The app
// pins this ephemeral certificate before presenting its single-use ticket.
export async function pair(vite, { host, manifest }, tool) {
  const ips = Object.values(networkInterfaces())
    .flat()
    .filter((x) => x.family === 'IPv4' && !x.internal && privateIPv4(x.address))
    .map((x) => x.address)
  const address = host ?? ips[0]
  if (!address)
    return console.warn('No LAN IPv4 address. Browser preview only.')
  if (!ips.includes(address) && address !== '127.0.0.1')
    throw Error('Use a local private IPv4 address for --host')
  const cert = await generate(
    [{ name: 'commonName', value: 'Vitul preview' }],
    { algorithm: 'sha256', keyType: 'ec' }
  )
  const fingerprint = new X509Certificate(cert.cert).fingerprint256
    .replaceAll(':', '')
    .toLowerCase()
  const base = vite.config.base
  const port = vite.httpServer.address().port
  const sessions = new Map()
  let ticket, expires
  function disconnect(key) {
    const session = sessions.get(key)
    if (!session) return
    sessions.delete(key)
    clearTimeout(session.timer)
    for (const socket of session.sockets) socket.destroy()
  }
  const allowed = (req) => sessions.has(req.headers.authorization)
  const server = createServer(
    { key: cert.private, cert: cert.cert },
    async (req, res) => {
      res.setHeader('cache-control', 'no-store')
      res.setHeader('content-type', 'application/json')
      try {
        if (
          req.method === 'POST'
          && req.url === '/pair'
          && ticket
          && Date.now() < expires
          && req.headers.authorization === 'Bearer ' + ticket
        ) {
          ticket = undefined
          const session = token()
          const key = 'Bearer ' + session
          sessions.set(key, {
            timer: setTimeout(() => disconnect(key), 2 * 3600_000).unref(),
            sockets: new Set()
          })
          res.end(JSON.stringify({ session, manifest, base }))
          console.log('Device paired. Press q + Enter for a new pairing code.')
          return
        }
        if (!allowed(req)) return res.writeHead(403).end()
        if (req.url === '/disconnect') {
          disconnect(req.headers.authorization)
          return res.end('{}')
        }
        if (req.url === '/tool')
          return res.end(JSON.stringify({ source: await tool() }))
        if (req.url === '/log' && req.method === 'POST') {
          let body = ''
          for await (const chunk of req) {
            body += chunk
            if (body.length > 4096) return res.writeHead(413).end()
          }
          console.log('[device]', JSON.stringify(body))
          return res.end('{}')
        }
        if (
          req.method !== 'GET'
          || (req.url !== '/__mp-agentos/app' && !req.url.startsWith(base))
        )
          return res.writeHead(404).end()
        const upstream = request(
          { hostname: '127.0.0.1', port, path: req.url },
          (reply) => {
            res.writeHead(reply.statusCode, {
              'content-type': reply.headers['content-type'] ?? 'text/plain'
            })
            reply.pipe(res)
          }
        )
        upstream.on('error', () => res.destroy())
        upstream.end()
      } catch (error) {
        console.error(error.message)
        res.writeHead(500).end()
      }
    }
  )
  server.on('upgrade', (req, socket, head) => {
    if (
      !allowed(req)
      || req.headers['sec-websocket-protocol'] !== 'vite-hmr'
      || !req.url.startsWith(base + '?')
    )
      return socket.destroy()
    const { sockets } = sessions.get(req.headers.authorization)
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    const upstream = request({
      hostname: '127.0.0.1',
      port,
      path: req.url,
      headers: {
        upgrade: 'websocket',
        connection: 'Upgrade',
        'sec-websocket-key': req.headers['sec-websocket-key'],
        'sec-websocket-version': '13',
        'sec-websocket-protocol': 'vite-hmr'
      }
    })
    upstream.on('upgrade', (reply, ws, rest) => {
      if (socket.destroyed || !allowed(req)) return ws.destroy()
      socket.write(
        `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${reply.headers['sec-websocket-accept']}\r\nSec-WebSocket-Protocol: vite-hmr\r\n\r\n`
      )
      socket.write(rest)
      ws.write(head)
      ws.pipe(socket).pipe(ws)
      const close = () => {
        socket.destroy()
        ws.destroy()
      }
      socket.on('error', close).on('close', close)
      ws.on('error', close).on('close', close)
    })
    upstream
      .on('error', () => socket.destroy())
      .on('response', () => socket.destroy())
    upstream.end()
  })
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(0, address, resolve)
  )
  const show = async () => {
    ticket = token()
    expires = Date.now() + 300_000
    const value = `vitul://dev/${address}/${server.address().port}/${fingerprint}/${ticket}`
    console.log('Scan with AgentOS Mobile · 5 min · ' + address)
    console.log(await qr.toString(value, { type: 'terminal', small: true }))
    return value
  }
  const code = await show()
  const onKey = (data) => {
    if (data.toString().trim() === 'q') void show()
  }
  if (process.stdin.isTTY) process.stdin.on('data', onKey)
  vite.httpServer.once('close', () => {
    process.stdin.off('data', onKey)
    for (const key of sessions.keys()) disconnect(key)
    server.closeAllConnections()
    server.close()
  })
  return { code, server, refresh: show }
}
