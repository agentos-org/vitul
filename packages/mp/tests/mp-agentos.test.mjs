import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdtemp,
  writeFile,
  readFile,
  mkdir,
  cp,
  rm,
  readdir
} from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { execute, mockHost } from '../tooling/agentos/quickjs.mjs'
const root = fileURLToPath(new URL('../../../', import.meta.url))
const example = resolve(root, 'examples/mp')
const cli = resolve(root, 'packages/cli/vitul.js')
const fixture = async (t) => {
  const dir = await mkdtemp(join(example, 'test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const name of [
    'src',
    'package.json',
    'vitul.conf.json',
    'icon.png',
    'tsconfig.json'
  ]) {
    await cp(join(example, name), join(dir, name), { recursive: true })
  }
  return dir
}
function build(cwd, ...options) {
  return spawnSync(process.execPath, [cli, 'build', ...options], {
    cwd,
    encoding: 'utf8'
  })
}
function tar(cwd, opts, entry) {
  const result = spawnSync(
    'tar',
    [
      opts,
      'dist-mp-agentos/vitul-notes-1.0.0-mp-agentos.agt',
      ...(entry ? [entry] : [])
    ],
    { cwd, encoding: 'utf8' }
  )
  assert.equal(result.status, 0, result.stderr)
  return result.stdout
}

test('one SDK serves both CLI targets and both Notes entry points', async () => {
  const sdk = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url))
  )
  const notes = JSON.parse(await readFile(join(example, 'package.json')))
  assert.equal(sdk.name, '@litevar/vitul-mp')
  assert.equal(notes.dependencies[sdk.name], 'workspace:*')
  assert.deepEqual(
    Object.keys(notes.dependencies).filter((n) => n.startsWith('@litevar/')),
    [sdk.name]
  )
  const config = JSON.parse(await readFile(join(example, 'vitul.conf.json')))
  assert.equal(config.mpAgentos.opentool.entry, 'src/opentool.ts')
  assert.equal(config.mpWechat.opentool.entry, config.mpAgentos.opentool.entry)
  const paths = [
    '',
    '/agentos',
    '/agentos/react',
    '/agentos/style.css',
    '/agentos/tooling',
    '/wechat',
    '/wechat/react',
    '/wechat/tooling'
  ]
  assert.deepEqual(
    Object.keys(sdk.exports).sort(),
    paths.map((p) => '.' + p).sort()
  )
  for (const entry of paths) {
    const resolved = import.meta.resolve(sdk.name + entry)
    assert.equal(
      resolved,
      new URL('../' + sdk.exports['.' + entry], import.meta.url).href
    )
  }
})

test('npm CLI stages only release files, exposes only declared functions and preserves both distributions', async (t) => {
  const dir = await fixture(t)
  await mkdir(join(dir, 'dist'))
  await mkdir(join(dir, 'public'))
  await writeFile(join(dir, 'public', '.env'), 'secret=never-bundle-me')
  await writeFile(join(dir, 'dist', 'desktop.agt'), 'desktop')
  await writeFile(join(dir, 'dist', 'index.html'), 'desktop')
  const obsolete = build(dir, '--target=agentos-mobile')
  assert.notEqual(obsolete.status, 0)
  assert.match(obsolete.stderr, /unsupported Vitul target/)
  const result = build(dir, '--target=mp-agentos')
  assert.equal(result.status, 0, result.stdout + result.stderr)
  const archive = join(
    dir,
    'dist-mp-agentos',
    'vitul-notes-1.0.0-mp-agentos.agt'
  )
  const bytes = await readFile(archive)
  assert.equal(bytes.readUInt16BE(0), 0x1f8b)
  assert.ok(
    result.stdout.includes(createHash('sha256').update(bytes).digest('hex'))
  )
  assert.deepEqual(await readdir(join(dir, 'dist')), [
    'desktop.agt',
    'index.html'
  ])
  assert.equal(await readFile(join(dir, 'dist/index.html'), 'utf8'), 'desktop')
  assert.equal(await readFile(join(dir, 'dist/desktop.agt'), 'utf8'), 'desktop')
  const entries = tar(dir, '-tzf')
    .trim()
    .split('\n')
    .filter((s) => !s.endsWith('/'))
  assert.equal(entries[0], './app.json')
  for (const path of entries) {
    assert.match(
      path,
      /^\.\/(app\.json|icon\.png|web\/index\.html|web\/assets\/[\w-]+\.(css|js)|opentool\/opentool\.(js|json))$/
    )
    if (path !== './icon.png')
      assert.doesNotMatch(
        tar(dir, '-xOzf', path),
        /Mock Bridge|temporary-preview|__mp-agentos|CoryChannel|ToneyChannel|(?:localhost|127\.0\.0\.1):\d+|@vite\/client|never-bundle-me|VitulChannel/
      )
  }
  const manifest = JSON.parse(tar(dir, '-xOzf', './app.json'))
  assert.equal(manifest.architecture, 'any')
  assert.equal(manifest.bundleId, 'com.litevar.vitul.notes')
  assert.equal(manifest.platform, 'mp-agentos')
  assert.equal(manifest.frontend.entry, 'web/index.html')
  const spec = JSON.parse(tar(dir, '-xOzf', './' + manifest.opentool.schema))
  assert.deepEqual(
    spec.functions.map((f) => f.name),
    ['notes_list', 'notes_add']
  )
  const js = tar(dir, '-xOzf', './' + manifest.opentool.entry)
  assert.doesNotMatch(
    js,
    /chooseMessageFile|agentos\.web\.bridge|__VITUL_WECHAT__/
  )
  const ui = entries.find(
    (name) => name.endsWith('.js') && name.includes('/web/')
  )
  assert.ok(ui)
  assert.doesNotMatch(
    tar(dir, '-xOzf', ui),
    /__vitulHost|chooseMessageFile|file\.save/
  )
  const host = mockHost(manifest)
  const call = (method, params = {}) =>
    execute(js, { method, params, snapshot: {} }, host)
  assert.deepEqual(await call('notes_add', { text: 'hello' }), {
    notes: ['hello']
  })
  assert.deepEqual(await call('notes_list'), { notes: ['hello'] })
  assert.deepEqual(await call('notes_remove', { text: 'hello' }), { notes: [] })
  await writeFile(
    join(dir, 'src/opentool.ts'),
    'import fs from "node:fs"; console.log(fs)'
  )
  assert.notEqual(build(dir, '-t', 'mp-agentos').status, 0)
  assert.deepEqual(await readFile(archive), bytes)
})

test('pure HTML without a Rust manifest or tool module', async (t) => {
  const dir = await fixture(t)
  const config = JSON.parse(await readFile(join(dir, 'vitul.conf.json')))
  config.mpAgentos = { icon: 'icon.png', frontend: { entry: 'index.html' } }
  await writeFile(join(dir, 'vitul.conf.json'), JSON.stringify(config))
  await writeFile(
    join(dir, 'index.html'),
    '<html><head></head><body>Just web</body></html>'
  )
  const result = build(dir, '--target', 'mp-agentos')
  assert.equal(result.status, 0, result.stderr)
  assert.match(
    tar(dir, '-xOzf', './web/index.html'),
    /viewport-fit=cover.*Just web/s
  )
  assert.doesNotMatch(tar(dir, '-tzf'), /opentool/)
  assert.equal(JSON.parse(tar(dir, '-xOzf', './app.json')).opentool, undefined)
})

test('invalid, missing and synchronous QuickJS interfaces fail', async () => {
  for (const src of [
    'globalThis.callTool=()=>({})',
    'globalThis.callTool=async()=>[]',
    'globalThis.callTool=async()=>1',
    'void 0'
  ]) {
    await assert.rejects(execute(src, {}))
  }
})

test('isolated browser preview handles safe areas, 320px, rotation, theme and real QuickJS calls', async (t) => {
  const { chromium } = await import('@playwright/test')
  const dir = await fixture(t)
  const old = process.cwd()
  process.chdir(dir)
  t.after(() => process.chdir(old))
  const { run } = await import('@litevar/vitul-mp/agentos/tooling')
  const out = await mkdtemp(join(tmpdir(), 'vitul-preview-'))
  const config = JSON.parse(await readFile('vitul.conf.json')).mpAgentos
  await assert.rejects(
    run({ config, mode: 'dev', out, manifest: { platform: 'mp-unknown' } }),
    /Expected manifest platform mp-agentos/
  )
  const vite = await run({
    config,
    mode: 'dev',
    qr: false,
    out,
    manifest: { platform: 'mp-agentos', permissions: ['storage'] }
  })
  t.after(async () => {
    await vite.close()
    await rm(out, { recursive: true, force: true })
  })
  const browser = await chromium.launch({
    channel: process.env.PW_CHANNEL || undefined
  })
  t.after(() => browser.close())
  const page = await browser.newPage()
  const url = 'http://127.0.0.1:' + vite.httpServer.address().port
  for (const endpoint of ['app', 'mock', 'call']) {
    const response = await fetch(url + '/__mobile/' + endpoint)
    assert.equal(response.status, 404)
    await response.body?.cancel()
  }
  await page.goto(url)
  assert.equal(
    await page.locator('iframe').getAttribute('src'),
    '/__mp-agentos/mock'
  )
  const frame = page.frameLocator('iframe')
  const input = frame.locator('input')
  await input.waitFor()
  for (const device of ['0', '1', '2']) {
    await page.selectOption('#device', { index: Number(device) })
    for (let i = 0; i < 2; i++) {
      await page.waitForTimeout(110)
      const dims = await input.evaluate((el) => {
        const root = document.documentElement
        const safe = (edge) =>
          parseFloat(root.style.getPropertyValue('--agentos-safe-' + edge))
        const title = document
          .querySelector('.vm-header strong')
          .getBoundingClientRect()
        const button = document
          .querySelector('form button')
          .getBoundingClientRect()
        return [
          innerWidth,
          root.scrollWidth,
          title.top - safe('top'),
          innerWidth - safe('right') - title.right,
          innerHeight - safe('bottom') - button.bottom,
          el.getBoundingClientRect().left - safe('left')
        ]
      })
      assert.equal(dims[0], dims[1])
      assert.ok(
        dims[2] >= 0 && dims[3] >= 112 && dims[4] >= 0 && dims[5] >= 0,
        JSON.stringify(dims)
      )
      await page.click('#rotate')
    }
  }
  await page.click('#lang')
  await page.click('#theme')
  await frame.getByText('My notes').waitFor()
  await frame.locator('html[data-theme="dark"]').waitFor()
  const status = page.locator('#recent-status')
  assert.equal(await status.isVisible(), false)
  await input.fill('New idea')
  await frame.getByText('Add', { exact: true }).click()
  await frame.getByText('New idea').waitFor({ timeout: 4500 })
  await page.getByText('1 note', { exact: true }).waitFor({ timeout: 4500 })
  await frame.getByRole('button', { name: 'Delete' }).click()
  await frame.getByText('New idea').waitFor({ state: 'detached' })
  await status.waitFor({ state: 'hidden', timeout: 4500 })
  await input.fill('preserve draft')
  await writeFile(
    'src/style.css',
    (await readFile('src/style.css', 'utf8'))
      + '\n.vm-content { --hmr-ok: 42; }\n'
  )
  await page
    .frames()[1]
    .waitForFunction(
      () =>
        getComputedStyle(document.querySelector('.vm-content'))
          .getPropertyValue('--hmr-ok')
          .trim() === '42'
    )
  assert.equal(await input.inputValue(), 'preserve draft')
})

test('AgentOS bridge validates both response IDs and never falls back to HTTP', async (t) => {
  const { build } = await import('esbuild')
  const { outputFiles } = await build({
    absWorkingDir: root,
    entryPoints: [
      fileURLToPath(import.meta.resolve('@litevar/vitul-mp/agentos'))
    ],
    platform: 'neutral',
    format: 'esm',
    bundle: true,
    write: false
  })
  const { callOpenTool, streamCallOpenTool, setRecentStatus, OpenToolError } =
    await import(
      'data:text/javascript;base64,'
        + Buffer.from(outputFiles[0].contents).toString('base64')
    )
  const original = globalThis.fetch
  t.after(() => {
    delete globalThis.window
    globalThis.fetch = original
  })
  globalThis.fetch = () => assert.fail('Attempted HTTP fallback')
  globalThis.window = {}
  assert.equal(setRecentStatus('draft'), false)
  await assert.rejects(
    callOpenTool('ping'),
    (error) =>
      error instanceof OpenToolError && error.code === 'bridge_unavailable'
  )
  const request = async (message) => {
    const { id, body } = message
    assert.equal(body.id, id)
    assert.equal(message.path, '/opentool/call')
    return {
      id,
      ok: true,
      status: 200,
      body: { id, jsonrpc: '2.0', result: { echo: body.params } }
    }
  }
  window.agentosMobile = { bridge: { request } }
  assert.equal(setRecentStatus('draft'), false)
  const updates = []
  window.agentosMobile.setRecentStatus = (text) => {
    updates.push(text)
    return true
  }
  assert.equal(setRecentStatus('draft'), true)
  assert.equal(setRecentStatus(null), true)
  assert.deepEqual(updates, ['draft', null])
  assert.deepEqual(await callOpenTool('ping', { n: 5 }), { echo: { n: 5 } })
  window.agentos = {
    bridge: { request: async (q) => ({ ...(await request(q)), id: 'wrong' }) }
  }
  await assert.rejects(callOpenTool('ping'), { code: 'invalid_response' })
  window.agentos.bridge.request = async (q) => ({
    ...(await request(q)),
    body: { id: 'other', jsonrpc: '2.0', result: {} }
  })
  await assert.rejects(callOpenTool('ping'), { code: 'invalid_response' })
  window.agentos.bridge.request = async (q) => ({
    ...(await request(q)),
    body: { id: q.id, jsonrpc: '2.0', result: { error: 'permission_denied' } }
  })
  await assert.rejects(callOpenTool('ping'), { code: 'permission_denied' })
  assert.throws(streamCallOpenTool, { code: 'unsupported' })
})

test('UI rejects external CSS resources and imported files outside the project', async (t) => {
  const dir = await fixture(t)
  await writeFile(
    join(dir, 'src/style.css'),
    'body{background-image:url(https://example.org/banner.png)}'
  )
  const css = build(dir, '-t', 'mp-agentos')
  assert.notEqual(css.status, 0)
  assert.match(css.stderr, /Invalid mp-agentos asset/)
  await writeFile(
    join(dir, 'src/main.tsx'),
    "import text from '../../README.md?raw';document.body.textContent=text"
  )
  const outside = build(dir, '-t', 'mp-agentos')
  assert.notEqual(outside.status, 0)
  assert.match(outside.stderr, /Invalid mp-agentos project import/)
})

test('a shared UI selects the mp-agentos transport without changing the desktop project', async (t) => {
  const dir = await fixture(t)
  const config = JSON.parse(await readFile(join(dir, 'vitul.conf.json')))
  config.agentos = { targets: ['agentos/arm64', 'agentos/x64'] }
  config.backend = { type: 'opentool' }
  config.mpAgentos.opentool.entry = 'src/tools.ts'
  await writeFile(join(dir, 'vitul.conf.json'), JSON.stringify(config))
  await mkdir(join(dir, 'backend'))
  await writeFile(join(dir, 'backend/Cargo.toml'), 'invalid unless ignored')
  await writeFile(
    join(dir, 'vite.config.ts'),
    "throw Error('desktop-only plugin')"
  )
  await cp(join(dir, 'src/opentool.ts'), join(dir, 'src/tools.ts'))
  const desktop =
    "export const callOpenTool=()=>fetch('http://127.0.0.1:2345/desktop-only')"
  await writeFile(join(dir, 'src/opentool.ts'), desktop)
  await writeFile(
    join(dir, 'src/main.tsx'),
    "import {callOpenTool} from './opentool'; void callOpenTool('notes_list', {})"
  )
  const result = build(dir, '--target', 'mp-agentos')
  assert.equal(result.status, 0, result.stderr)
  const webScript = tar(dir, '-tzf')
    .trim()
    .split('\n')
    .find((p) => p.startsWith('./web/assets/') && p.endsWith('.js'))
  const ui = tar(dir, '-xOzf', webScript)
  assert.match(ui, /agentos.web.bridge/)
  assert.doesNotMatch(ui, /desktop-only/)
  assert.equal(await readFile(join(dir, 'src/opentool.ts'), 'utf8'), desktop)
  assert.deepEqual(
    JSON.parse(await readFile(join(dir, 'vitul.conf.json'))),
    config
  )
})

test('QuickJS file.save sends the suggested name and text and preserves the host result', async () => {
  const { build: bundle } = await import('esbuild')
  const { outputFiles } = await bundle({
    stdin: {
      resolveDir: example,
      contents: `
        import { defineTool, host } from '@litevar/vitul-mp'
        defineTool(async ({ params }) => ({
          saved: await host.file.save(params.name, params.text)
        }))
      `
    },
    bundle: true,
    platform: 'neutral',
    write: false
  })
  const params = { name: 'Note.md', text: '明天见\n第二行' }
  const call = (host) =>
    execute(
      outputFiles[0].text,
      { method: 'export', params, snapshot: {} },
      host
    )
  const saved = await call((method, args) => {
    assert.equal(method, 'file.save')
    assert.deepEqual(args, params)
    return { name: '随手记.md' }
  })
  assert.deepEqual(saved, { saved: { name: '随手记.md' } })
  assert.deepEqual(await call(() => null), { saved: null })
  assert.deepEqual(await call(mockHost({ permissions: [] })), {
    error: 'permission_denied'
  })
})

test('browser file.save checks filenames and the UTF-8 limit without granting a handle', () => {
  const api = mockHost({ permissions: ['file.user-selected'] })
  const save = (name, text) => api('file.save', { name, text })
  for (const name of ['笔记.md', 'Draft.TXT', 'table.csv', 'data.json']) {
    assert.deepEqual(save(name, ''), { name })
  }
  for (const name of [
    '../file.txt',
    'sub\\file.md',
    '.secret.txt',
    'page.html',
    null
  ]) {
    assert.throws(() => save(name, 'abc'), /invalid_arguments/)
  }
  const limit = 'é'.repeat(256 * 1024)
  assert.deepEqual(save('note.md', limit), { name: 'note.md' })
  for (const text of [limit + '!', 'a\0b', null]) {
    assert.throws(() => save('note.md', text), /invalid_arguments/)
  }
  assert.throws(
    () => api('file.readText', { handle: 'note.md' }),
    /invalid_handle/
  )
})

test('browser permissions cover user files, private paths and exact HTTPS hosts', () => {
  const api = mockHost({
    permissions: ['network', 'fs.app', 'file.user-selected'],
    network: { allowedDomains: ['api.example.org'] }
  })
  assert.throws(
    () => api('storage.get', { key: 'missing' }),
    /permission_denied/
  )
  assert.throws(() => api('fs.readText', { path: '../source' }), /invalid_path/)
  assert.throws(() => api('fs.readText', { path: 'missing' }), /not_found/)
  const { handle } = api('file.pick', {})
  api('file.writeText', { handle, text: 'sample' })
  assert.equal(api('file.readText', { handle }), 'sample')
  const url = 'https://api.example.org/path'
  assert.equal(api('http.request', { url }).status, 200)
  assert.throws(
    () => api('http.request', { url, method: 'DELETE' }),
    /invalid_method/
  )
  for (const url of [
    'https://user@api.example.org',
    'https://api.example.org.evil.test',
    'http://api.example.org',
    'https://api.example.org:8080'
  ]) {
    assert.throws(() => api('http.request', { url }), /domain_denied/)
  }
})
