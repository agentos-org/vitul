import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { preview } from '../tooling/agentos/preview.mjs'

test('preview starts at 1522 and only auto-selects a free port without --port', async () => {
  const root = await mkdtemp(join(tmpdir(), 'vitul-ports-'))
  const servers = []
  const start = async (port) => {
    const server = await preview(
      {
        root,
        configFile: false,
        plugins: [],
        optimizeDeps: { noDiscovery: true }
      },
      {
        port,
        config: {},
        manifest: { platform: 'mp-agentos', permissions: [] },
        qr: false
      },
      () => '<head></head>'
    )
    servers.push(server)
    return server
  }
  try {
    const first = await start()
    assert.equal(first.config.server.port, 1522)
    assert.equal(first.config.server.strictPort, false)
    const occupied = first.httpServer.address().port
    assert.ok(occupied >= 1522)
    const second = await start()
    assert.notEqual(second.httpServer.address().port, occupied)
    await assert.rejects(start(String(occupied)), /already in use/)
    await first.close()
    const fixed = await start(String(occupied))
    assert.equal(fixed.config.server.strictPort, true)
    assert.equal(fixed.httpServer.address().port, occupied)
  } finally {
    await Promise.all(servers.map((server) => server.close()))
    await rm(root, { recursive: true, force: true })
  }
})
