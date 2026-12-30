import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'

const source = ['harmonyos', 'opentool', 'host']
  .map((name) => {
    const ts = readFileSync(
      new URL(`../templates/${name}.ts`, import.meta.url),
      'utf8'
    )
    return stripTypeScriptTypes(ts)
      .replace(/^import .*$/gm, '')
      .replaceAll('export ', '')
  })
  .join('\n')

function boot(origin = 'https://vitul.invalid') {
  const events = {}
  const window = {
    addEventListener: (type, listener) => {
      events[type] = listener
    }
  }
  window.top = window
  const sandbox = vm.createContext({
    window,
    location: { origin },
    crypto: globalThis.crypto,
    setTimeout,
    clearTimeout,
    isTauri: async () => false
  })
  const api = vm.runInContext(
    source
      + '\n;({createHostProvider, getOpenToolVersion, loadOpenTool, callOpenTool, streamCallOpenTool})',
    sandbox
  )
  const messages = []
  const port = {
    postMessage: (data) => messages.push(JSON.parse(data)),
    close() {
      this.closed = true
    }
  }
  const reply = ({ id }, response) =>
    port.onmessage({ data: JSON.stringify({ id, response }) })
  const connect = (source = null) =>
    events.message({ data: 'vitul:harmonyos', ports: [port], source })
  return { api, port, connect, messages, reply, events }
}

const tick = () => new Promise((resolve) => setImmediate(resolve))

test('only the app origin accepts a host port and calls survive late delivery', async () => {
  const browser = boot('https://example.org')
  assert.equal(browser.events.message, undefined)
  assert.equal((await browser.api.createHostProvider()).platform, 'browser')
  const { api, port, connect, messages, reply } = boot()
  const host = await api.createHostProvider()
  assert.equal(host.platform, 'harmonyos')
  const minimize = host.window.minimize()
  connect({ foreign: true })
  assert.equal(port.onmessage, undefined)
  connect()
  const [version, spec] = [api.getOpenToolVersion(), api.loadOpenTool()]
  await tick()
  assert.deepEqual(
    messages.map((item) => item.payload.operation ?? item.method),
    ['window.minimize', 'version', 'load']
  )
  reply(messages[2], { value: { name: 'greet' } })
  reply(messages[0], { value: null })
  reply(messages[1], { value: { version: '1.0' } })
  assert.equal((await version).version, '1.0')
  assert.equal((await spec).name, 'greet')
  await minimize
  await assert.rejects(host.sidecar.spawn('tool'), /unavailable/)
})

test('OpenTool verifies request IDs, delivers stream frames in order and propagates errors', async () => {
  const { api, connect, messages, reply, events, port } = boot()
  connect()
  const bad = api.callOpenTool('greet', {})
  await tick()
  reply(messages[0], { value: { jsonrpc: '2.0', id: 'wrong', result: null } })
  await assert.rejects(bad, /ID does not match/)
  const seen = []
  const stream = api.streamCallOpenTool('greet', { name: '测试' }, (e) =>
    seen.push(e.event)
  )
  await tick()
  const req = messages[1]
  const rpc = { jsonrpc: '2.0', id: req.payload.request.id }
  assert.equal(req.payload.operation, 'streamCall')
  for (const event of ['start', 'data', 'done', 'done']) {
    reply(req, { frame: { event, data: { ...rpc, result: 'ok' } } })
  }
  await stream
  assert.deepEqual(seen, ['start', 'data', 'done'])
  const failed = api.streamCallOpenTool('missing', {}, () => {})
  await tick()
  const failure = messages[2]
  reply(failure, {
    frame: {
      event: 'error',
      data: {
        jsonrpc: '2.0',
        id: failure.payload.request.id,
        error: { code: -32601, message: 'missing' }
      }
    }
  })
  await assert.rejects(failed, { code: -32601 })
  const closing = api.callOpenTool('greet', {})
  await tick()
  events.pagehide()
  assert.ok(port.closed)
  await assert.rejects(closing, /closed/)
  await assert.rejects(api.getOpenToolVersion(), /closed/)
})
