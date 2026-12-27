// Loopback-only cross-repository test fixture. One ticket per test process.
import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import qr from 'qrcode'
import { join } from 'node:path'
process.chdir(
  fileURLToPath(new URL('../../../examples/mp-agentos/', import.meta.url))
)
const { run } = await import('@litevar/vitul-mp/agentos/tooling')
const { mpAgentos: config } = JSON.parse(await readFile('vitul.conf.json'))
const manifest = {
  manifestVersion: 1,
  platform: 'mp-agentos',
  appType: 'miniapp',
  architecture: 'any',
  bundleId: 'com.example.test',
  version: '1.0.0',
  name: 'Test',
  icon: 'icon.png',
  frontend: { entry: 'web/index.html' },
  permissions: ['storage'],
  opentool: { runtime: 'quickjs', entry: 'opentool/opentool.js' }
}
if (process.argv.includes('--phone')) {
  config.opentool.entry = 'test/device.ts'
  manifest.permissions.push('file.user-selected', 'fs.app')
}
const out = await mkdtemp(join(tmpdir(), 'vite-device-'))
const vite = await run({
  mode: 'dev',
  out,
  host: '127.0.0.1',
  config,
  manifest,
  qr: true
})
const code = vite.pairing.code
if (process.argv.includes('--phone')) {
  const agt = await readFile('dist-mp-agentos/vitul-notes-1.0.0-mp-agentos.agt')
  createServer(async (request, response) => {
    if (request.url === '/notes') return response.end(agt)
    if (request.url === '/android')
      return response.end(
        await qr.toBuffer(
          (await vite.pairing.refresh()).replace('127.0.0.1', '10.0.2.2'),
          { scale: 10 }
        )
      )
    if (request.url === '/ios')
      return response.end(await vite.pairing.refresh())
    response.writeHead(404).end()
  }).listen(16432, '127.0.0.1', () => console.log('Vitul test fixture ready'))
} else console.log(code)
for (const sig of ['SIGINT', 'SIGTERM'])
  process.once(sig, async () => {
    await vite.close()
    await rm(out, { recursive: true, force: true })
    process.exit(0)
  })
