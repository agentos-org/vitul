import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import {
  mkdtemp,
  mkdir,
  cp,
  writeFile,
  readFile,
  rm,
  readdir,
  symlink
} from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createContext, runInContext } from 'node:vm'
import { setTimeout as delay } from 'node:timers/promises'
import { preview } from '../tooling/wechat/preview.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const example = join(root, 'examples/mp')
const cli = join(root, 'packages/cli/vitul.js')
const text = (file) => readFile(file, 'utf8')
const json = async (file) => JSON.parse(await text(file))

async function fixture(t) {
  const dir = await mkdtemp(join(example, 'test-wechat-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const name of [
    'package.json',
    'vitul.conf.json',
    'src',
    'icon.png',
    'tsconfig.json'
  ])
    await cp(join(example, name), join(dir, name), { recursive: true })
  return dir
}
function build(cwd, ...args) {
  return spawnSync(process.execPath, [cli, 'build', ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 30000
  })
}
function ok(out) {
  assert.equal(out.status, 0, out.stderr || out.error?.message)
}
async function until(ready) {
  for (let i = 0; i < 200; i++) {
    if (await ready()) return
    await delay(20)
  }
  assert.fail('Timed out waiting for the mini program')
}

// Execute the actual generated entry files in a logic-layer context without
// a DOM, dynamic code generation or a real WeChat login.
async function openPage(dir, store) {
  let app, page, component
  const context = createContext(
    {
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      App: (value) => {
        app = value
      },
      Page: (value) => {
        page = value
      },
      Component: (value) => {
        component = value
      },
      getApp: () => app,
      getCurrentPages: () => [page],
      wx: {
        getAppBaseInfo: () => ({ language: 'zh-CN' }),
        getStorage({ key, success, fail }) {
          if (store.has(key)) success({ data: structuredClone(store.get(key)) })
          else fail({ errMsg: 'getStorage:fail data not found' })
        },
        setStorage({ key, data, success }) {
          store.set(key, structuredClone(data))
          success({})
        }
      }
    },
    { codeGeneration: { strings: false, wasm: false } }
  )
  const modules = new Map()
  for (const name of [
    'runtime.js',
    'app.js',
    'comp.js',
    'pages/index/index.js'
  ]) {
    const source = await text(join(dir, name))
    const module = { exports: {} }
    const load = (id) => {
      const path = resolve(dir, name, '..', id)
      assert(modules.has(path), id)
      return modules.get(path)
    }
    runInContext('(function(require,module){' + source + '\n})', context, {
      filename: name
    })(load, module)
    modules.set(resolve(dir, name), module.exports)
    if (name === 'app.js')
      app.onLaunch({ path: 'pages/index/index', query: {} })
  }
  assert(component.methods.eh)
  const data = {}
  page.route = 'pages/index/index'
  page.setData = (patch, done) => {
    for (const [key, value] of Object.entries(patch)) {
      const parts = key.split(/[.\[\]]/).filter(Boolean)
      const property = parts.pop()
      let target = data
      for (const part of parts) target = target[part] ??= {}
      target[property] = structuredClone(value)
    }
    done?.()
  }
  page.onLoad({})
  page.onShow()
  const find = (cls, node = data.root) =>
    node?.cl === cls
      ? node
      : node?.cn?.map((child) => find(cls, child)).find(Boolean)
  function event(cls, type, detail = {}) {
    const { sid } = find(cls)
    const target = { id: sid, dataset: { sid } }
    page.eh({
      type,
      detail,
      target,
      currentTarget: target,
      timeStamp: Date.now()
    })
  }
  await until(() => find('draft') && find('draft').p8 === false)
  return { find, event, close: () => page.onUnload() }
}

test('one Notes project builds isolated AgentOS and WeChat artifacts and runs its real Taro page', async (t) => {
  const dir = await fixture(t)
  const config = await text(join(dir, 'vitul.conf.json'))
  await writeFile(
    join(dir, 'vite.config.ts'),
    "throw Error('Do not start desktop Vite')"
  )
  await writeFile(join(dir, '.env'), 'WECHAT_PRIVATE_KEY=should-never-ship')
  ok(build(dir, '--target=mp-agentos'))
  const agt = join(dir, 'dist-mp-agentos/vitul-notes-1.0.0-mp-agentos.agt')
  const previous = await readFile(agt)
  ok(build(dir, '--target', 'mp-wechat'))
  assert.deepEqual(await readFile(agt), previous)
  assert.equal(await text(join(dir, 'vitul.conf.json')), config)
  const output = join(dir, 'dist-mp-wechat')
  const meta = await json(join(output, 'project.config.json'))
  assert.equal(meta.compileType, 'miniprogram')
  assert.equal(meta.appid, 'touristappid')
  assert.equal(meta.setting.urlCheck, true)
  const app = join(output, meta.miniprogramRoot)
  assert.deepEqual((await json(join(app, 'app.json'))).pages, [
    'pages/index/index'
  ])
  assert.match(await text(join(app, 'pages/index/index.wxml')), /base\.wxml/)
  assert.match(await text(join(app, 'base.wxml')), /bindinput="eh"/)
  assert.match(await text(join(app, 'app.wxss')), /\.notebook/)
  const names = await readdir(output, { recursive: true })
  assert(
    !names.some((n) => /node_modules|\.tsx?$|\.html|\.agt$|\.env|\.map/.test(n))
  )
  const script = await text(join(app, 'runtime.js'))
  assert.doesNotMatch(
    script,
    /should-never-ship|__vitulHost|agentos\.web\.bridge|preview\.html|VitulChannel|@vite\/client|EventSource\('/
  )
  const store = new Map()
  const first = await openPage(app, store)
  first.event('draft', 'input', { value: '  it works  ' })
  await until(() => first.find('add').p2 === false)
  first.event('add', 'tap')
  await until(() => first.find('note'))
  assert.deepEqual(store.get('vitul:notes'), ['it works'])
  first.close()
  const second = await openPage(app, store)
  assert.equal(second.find('note').cn[0].v, 'it works')
  second.event('remove', 'tap')
  await until(() => !second.find('note'))
  assert.deepEqual(store.get('vitul:notes'), [])
  second.close()
})

test('a page without tools builds with an optional AppID and ignores AgentOS settings', async (t) => {
  const dir = await fixture(t)
  const config = await json(join(dir, 'vitul.conf.json'))
  config.mpAgentos = 'invalid and ignored'
  config.mpWechat = {
    appId: 'wx0123456789abcdef',
    frontend: { entry: 'page.tsx' }
  }
  await writeFile(join(dir, 'vitul.conf.json'), JSON.stringify(config))
  await writeFile(
    join(dir, 'page.tsx'),
    "import {Text} from '@litevar/vitul-mp/wechat/react';export default function Page(){return <Text>Local</Text>}"
  )
  ok(build(dir, '-t', 'mp-wechat'))
  const dest = join(dir, 'dist-mp-wechat')
  assert.equal(
    (await json(join(dest, 'project.config.json'))).appid,
    config.mpWechat.appId
  )
  const output = join(dest, 'miniprogram/runtime.js')
  const last = await text(output)
  assert.doesNotMatch(last, /notes_add/)
  await writeFile(join(dest, 'project.private.config.json'), 'local settings')
  await writeFile(
    join(dir, 'page.tsx'),
    "import fs from 'node:fs'; export default ()=>fs.readFileSync('secret')"
  )
  assert.notEqual(build(dir, '-t', 'mp-wechat').status, 0)
  assert.equal(await text(output), last)
  assert.equal(
    await text(join(dest, 'project.private.config.json')),
    'local settings'
  )
})

test(
  'refuses output symlinks and imports outside the project',
  { skip: process.platform === 'win32' },
  async (t) => {
    const dir = await fixture(t)
    const path = join(dir, 'src/wechat/index.tsx')
    const original = await text(path)
    await writeFile(
      path,
      "import other from '../../../vitul.conf.json';export default ()=>other"
    )
    assert.match(
      build(dir, '-t', 'mp-wechat').stderr,
      /Invalid mp-wechat import/
    )
    await writeFile(path, original)
    await symlink(dir, join(dir, 'dist-mp-wechat'), 'dir')
    assert.match(
      build(dir, '-t', 'mp-wechat').stderr,
      /Unsafe mp-wechat output/
    )
    assert(!(await readdir(dir)).includes('miniprogram'))
  }
)

test('local browser preview edits Notes, reloads on changes and updates native files', async (t) => {
  const { chromium } = await import('@playwright/test')
  const dir = await fixture(t)
  const { mpWechat: config, productName } = await json(
    join(dir, 'vitul.conf.json')
  )
  const dev = await preview(dir, { config, productName })
  t.after(() => dev.close())
  assert.equal((await fetch(dev.url + 'vitul.conf.json')).status, 404)
  assert.equal((await fetch(dev.url + '__mp-agentos/mock')).status, 404)
  const browser = await chromium.launch({
    channel: process.env.PW_CHANNEL || undefined
  })
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(dev.url)
  const frame = page.frameLocator('iframe')
  const input = frame.locator('input')
  await input.fill('shared logic')
  await input.press('Enter')
  await frame.getByText('shared logic').waitFor()
  await frame.getByText('删除').click()
  await frame.getByText('shared logic').waitFor({ state: 'detached' })
  await page.selectOption('#device', { index: 0 })
  assert(
    await input.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  )
  await page.click('#rotate')
  await page.click('#locale')
  await frame.getByText('My notes').waitFor()
  const source = join(dir, 'src/wechat/index.tsx')
  await writeFile(
    source,
    (await text(source)).replace('My notes', 'Fresh headline')
  )
  await frame.getByText('Fresh headline').waitFor()
  const runtime = join(dir, 'dist-mp-wechat/miniprogram/runtime.js')
  assert.match(await text(runtime), /Fresh headline/)
  assert.deepEqual(errors, [])
})

test('target-specific SDK imports cannot cross build targets', async (t) => {
  const dir = await fixture(t)
  await writeFile(
    join(dir, 'src/wechat/index.tsx'),
    "import {host} from '@litevar/vitul-mp/agentos'; export default () => host"
  )
  const wx = build(dir, '--target=mp-wechat')
  assert.notEqual(wx.status, 0)
  assert.match(wx.stderr, /Unsupported mp-wechat import/)
  await writeFile(
    join(dir, 'src/wechat/index.tsx'),
    "import 'agentos-mobile-sdk-ts/quickjs'; export default () => null"
  )
  assert.match(
    build(dir, '--target=mp-wechat').stderr,
    /Unsupported mp-wechat import: agentos-mobile-sdk-ts/
  )
  await writeFile(
    join(dir, 'src/opentool.ts'),
    "import {wx} from '@litevar/vitul-mp/wechat'; console.log(wx)"
  )
  const agent = build(dir, '--target=mp-agentos')
  assert.notEqual(agent.status, 0)
  assert.match(agent.stderr, /WeChat imports are unavailable/)
})

test('the packed SDK builds both targets without the Taro compiler plugins', async (t) => {
  const dir = await fixture(t)
  const sdk = join(dir, 'node_modules/@litevar/vitul-mp')
  const source = join(root, 'packages/mp')
  // pnpm can be a native executable or a Node script.
  const runner = process.env.npm_execpath ?? 'pnpm'
  const script = /\.[cm]?js$/.test(runner)
  const args = ['pack', '--pack-destination', dir]
  ok(
    spawnSync(
      script ? process.execPath : runner,
      script ? [runner, ...args] : args,
      {
        cwd: source,
        encoding: 'utf8',
        timeout: 30000
      }
    )
  )
  const tarball = (await readdir(dir)).find((file) => file.endsWith('.tgz'))
  assert.ok(tarball)
  await mkdir(sdk, { recursive: true })
  ok(
    spawnSync(
      'tar',
      ['-xzf', join(dir, tarball), '--strip-components', '1', '-C', sdk],
      {
        encoding: 'utf8'
      }
    )
  )
  const manifest = await json(join(sdk, 'package.json'))
  assert.equal(manifest.name, '@litevar/vitul-mp')
  assert.match(
    manifest.dependencies['agentos-mobile-sdk-ts'],
    /^\^\d+\.\d+\.\d+$/
  )
  assert.equal((await readdir(sdk)).includes('scripts'), false)
  // Link only declared production dependencies. This also exercises the
  // package at its installed node_modules path without a network install.
  for (const name of Object.keys(manifest.dependencies)) {
    assert.doesNotMatch(name, /^@tarojs\/(helper|service|plugin-)/)
    const dest = join(sdk, 'node_modules', name)
    await mkdir(join(dest, '..'), { recursive: true })
    await symlink(join(source, 'node_modules', name), dest, 'junction')
  }
  ok(build(dir, '--target=mp-agentos'))
  ok(build(dir, '--target=mp-wechat'))
  const wechat = join(dir, 'dist-mp-wechat/miniprogram')
  assert.match(
    await text(join(wechat, 'runtime.js')),
    /Copyright \(c\) 2018 O2Team/
  )
  const store = new Map()
  const page = await openPage(wechat, store)
  t.after(() => page.close())
  page.event('draft', 'input', { value: 'packed' })
  await until(() => page.find('add').p2 === false)
  page.event('add', 'tap')
  await until(() => page.find('note'))
  assert.deepEqual(store.get('vitul:notes'), ['packed'])
})
