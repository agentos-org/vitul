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
  const stack = []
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
      getCurrentPages: () => stack,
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
  async function loadModule(name) {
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
  for (const name of [
    'runtime.js',
    'app.js',
    'comp.js',
    'pages/index/index.js'
  ])
    await loadModule(name)
  assert(component.methods.eh)
  function mount(page, route, params) {
    const data = {}
    page.route = route
    stack.push(page)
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
    page.onLoad(params)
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
    return {
      find,
      event,
      close: () => {
        page.onHide()
        page.onUnload()
        stack.pop()
        stack.at(-1)?.onShow()
      }
    }
  }
  const home = mount(page, 'pages/index/index', {})
  await until(() => home.find('draft') && home.find('draft').p8 === false)
  home.editor = async (params) => {
    stack.at(-1).onHide()
    await loadModule('editor/__vitul.js')
    await loadModule('editor/text/index.js')
    return mount(page, 'editor/text/index', params)
  }
  return home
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
    'pages/index/index',
    'pages/files/index'
  ])
  assert.match(await text(join(app, 'pages/index/index.wxml')), /base\.wxml/)
  assert.match(await text(join(app, 'base.wxml')), /bindinput="eh"/)
  assert.match(await text(join(app, 'app.wxss')), /\.notebook/)
  const manifest = await json(join(app, 'app.json'))
  assert.deepEqual(
    manifest.tabBar.list.map((tab) => tab.pagePath),
    manifest.pages
  )
  assert.deepEqual(manifest.subPackages, [
    { root: 'editor', pages: ['text/index'] }
  ])
  assert.equal(
    (await json(join(app, 'editor/text/index.json'))).usingComponents.comp,
    '../../comp'
  )
  assert.match(
    await text(join(app, 'editor/text/index.wxml')),
    /\.\.\/\.\.\/base\.wxml/
  )
  assert.match(
    await text(join(app, 'editor/text/index.wxss')),
    /\.\.\/__vitul\.wxss/
  )
  assert.match(await text(join(app, 'editor/__vitul.wxss')), /\.editor-text/)
  assert.doesNotMatch(await text(join(app, 'app.wxss')), /\.editor-text/)
  assert.match(await text(join(app, 'editor/__vitul.js')), /VITUL \/ EDITOR/)
  const base = await text(join(app, 'base.wxml'))
  for (const name of [
    'image',
    'textarea',
    'switch',
    'scroll-view',
    'checkbox',
    'checkbox-group',
    'radio',
    'radio-group',
    'picker',
    'slider',
    'progress',
    'swiper',
    'swiper-item',
    'navigator'
  ])
    assert.ok(base.includes('<' + name + ' '), name)
  const names = await readdir(output, { recursive: true })
  assert(
    !names.some((n) => /node_modules|\.tsx?$|\.html|\.agt$|\.env|\.map/.test(n))
  )
  const script = await text(join(app, 'runtime.js'))
  assert.doesNotMatch(
    script,
    /VITUL \/ EDITOR|should-never-ship|__vitulHost|agentos\.web\.bridge|preview\.html|VitulChannel|@vite\/client|EventSource\('/
  )
  const store = new Map()
  const first = await openPage(app, store)
  first.event('draft', 'input', { value: '  it works  ' })
  await until(() => first.find('add').p2 === false)
  first.event('add', 'tap')
  await until(() => first.find('note'))
  assert.deepEqual(store.get('vitul:notes'), ['it works'])
  assert.equal(first.find('note-link').p10, '/editor/text/index?note=0')
  const editor = await first.editor({ note: '0' })
  await until(() => editor.find('editor-text')?.p20 === 'it works')
  editor.event('editor-text', 'input', { value: 'edited copy' })
  await until(() => editor.find('editor-text')?.p20 === 'edited copy')
  editor.close()
  assert.equal(first.find('note').cn[0].v, 'it works')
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
  const editor = await page.editor({ note: '0' })
  await until(() => editor.find('editor-text')?.p20 === 'packed')
  editor.close()
})
async function simulator(t, dir, config) {
  const { chromium } = await import('@playwright/test')
  const dev = await preview(dir, { config, productName: 'Vitul Notes' })
  t.after(() => dev.close())
  const browser = await chromium.launch({
    channel: process.env.PW_CHANNEL || undefined
  })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 1024, height: 1060 }
  })
  page.setDefaultTimeout(5000)
  const errors = [],
    requests = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (req) => requests.push(new URL(req.url()).pathname))
  await page.goto(dev.url)
  return { page, frame: page.frameLocator('iframe'), errors, requests }
}

test('preview lazy-loads the editor, preserves tabs and saves edited copies without replacing imported text', async (t) => {
  const dir = await fixture(t)
  const { mpWechat } = await json(join(dir, 'vitul.conf.json'))
  const { page, frame, errors, requests } = await simulator(t, dir, mpWechat)
  const input = frame.locator('.draft:visible')
  await input.fill('quick note')
  await input.press('Enter')
  await frame.getByText('quick note').waitFor()
  await input.fill('not submitted')
  assert.ok(!requests.some((path) => path.startsWith('/packages/')))
  await frame.getByText('quick note').click()
  const editor = frame.locator('textarea')
  await editor.waitFor()
  await until(async () => (await editor.inputValue()) === 'quick note')
  assert.equal(await page.locator('#title').textContent(), 'Vitul Editor')
  assert.equal(await page.locator('#tabs button').count(), 0)
  assert.ok(requests.includes('/packages/editor/__vitul.js'))
  assert.ok(requests.includes('/packages/editor/__vitul.css'))
  await page.locator('#back').click()
  await editor.waitFor({ state: 'detached' })
  assert.equal(await input.inputValue(), 'not submitted')
  await page.getByRole('button', { name: '文件', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await frame.getByText('选择文件').click()
  const dialog = await chooser
  assert.ok(dialog.isMultiple())
  await dialog.setFiles(
    ['hello.md', '记录 + & 1.txt'].map((name, i) => ({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from('original ' + i)
    }))
  )
  await frame.getByText('hello.md').waitFor()
  const imported = frame.getByText('记录 + & 1.txt', { exact: true })
  await imported.click()
  await editor.waitFor()
  await until(async () => (await editor.inputValue()) === 'original 1')
  assert.equal(await input.inputValue(), '记录 + & 1')
  await input.fill('saved')
  await editor.fill('新内容')
  await frame.locator('select').selectOption('1')
  await frame.getByText('保存副本').click()
  await frame.getByText('已保存到「文件」').waitFor()
  const download = page.waitForEvent('download')
  await frame.getByText('下载文件').click()
  const file = await download
  assert.equal(file.suggestedFilename(), 'saved.md')
  assert.equal(await text(await file.path()), '新内容')
  const cancel = page.waitForEvent('dialog')
  await Promise.all([
    frame.getByText('转发到聊天').click(),
    cancel.then((d) => d.dismiss())
  ])
  await page.locator('#back').click()
  await frame.getByText('saved.md').click()
  await until(async () => (await editor.inputValue()) === '新内容')
  await page.locator('#back').click()
  await imported.click()
  await until(async () => (await editor.inputValue()) === 'original 1')
  await page.locator('#back').click()
  await page.getByRole('button', { name: '笔记', exact: true }).click()
  assert.equal(await input.inputValue(), 'not submitted')
  assert.equal(
    requests.filter((path) => path === '/packages/editor/__vitul.js').length,
    1
  )
  assert.deepEqual(errors, [])
})

test('simulator mirrors page lifecycle, params, redirect, multi-back, reLaunch and tab constraints', async (t) => {
  const dir = await fixture(t)
  const paths = ['home', 'files', 'next', 'last']
  await writeFile(
    join(dir, 'entry.tsx'),
    `
    import { usePageReady,usePageLoad,usePageShow,usePageHide,usePageUnload,useRoute,View,Text,Button } from '@litevar/vitul-mp/wechat/react'
    import {navigateTo,navigateBack,redirectTo,reLaunch,switchTab} from '@litevar/vitul-mp/wechat'
    import { useState } from 'react'
    const log=[]
    export default function Screen(){
      const {path,params}=useRoute()
      const [msg,set]=useState('')
      usePageLoad(()=>{log.push('load'+path)})
      usePageShow(()=>{log.push('show'+path);set(log.join(','))})
      usePageReady(()=>{log.push('ready'+path)})
      usePageHide(()=>{log.push('hide'+path)})
      usePageUnload(()=>{log.push('unload'+path)})
      const run = p=>p.catch(e=>set(e.message))
      return <View><Text className="location">{path+' '+(params.id||'')}</Text>
        <Text className="log">{msg}</Text>
        <Button onClick={()=>run(navigateTo({url:'/next?id=abc%20d'}))}>push</Button>
        <Button onClick={()=>run(redirectTo('/last'))}>redirect</Button>
        <Button onClick={()=>run(navigateBack({delta:2}))}>back</Button>
        <Button onClick={()=>run(reLaunch('/home'))}>reset</Button>
        <Button onClick={()=>run(switchTab('/files'))}>switch</Button>
        <Button onClick={()=>run(navigateTo('/files'))}>invalid</Button>
        <Button onClick={()=>run(switchTab('/files?a=b'))}>query</Button>
        <Button onClick={()=>run(navigateTo('/missing'))}>missing</Button>
      </View>
    }
  `
  )
  const { frame, errors } = await simulator(t, dir, {
    frontend: {
      pages: paths.map((path) => ({ path, entry: 'entry.tsx' })),
      tabBar: {
        list: paths
          .slice(0, 2)
          .map((pagePath) => ({ pagePath, text: pagePath }))
      }
    }
  })
  const click = (label) =>
    frame.getByRole('button', { name: label, exact: true }).click()
  const log = () => frame.locator('.log:visible').textContent()
  const expectLog = async (end) =>
    until(async () => (await log()).endsWith(end))
  await click('invalid')
  await expectLog('invalid_tab_route')
  await click('missing')
  await expectLog('page_not_found')
  await click('query')
  await expectLog('invalid_tab_route')
  await click('push')
  await expectLog('hide/home,load/next,show/next')
  assert.equal(
    await frame.locator('.location:visible').textContent(),
    '/next abc d'
  )
  await click('redirect')
  await expectLog('ready/next,hide/next,unload/next,load/last,show/last')
  await click('push')
  await expectLog('hide/last,load/next,show/next')
  await click('back')
  await expectLog('show/home')
  assert.equal(await frame.locator('.location').count(), 1)
  await click('switch')
  await expectLog('hide/home,load/files,show/files')
  await click('reset')
  await expectLog('load/home,show/home')
  assert.equal(await frame.locator('.location').count(), 1)
  assert.deepEqual(errors, [])
})
test('legacy entry supports the new controls, local image assets and WeChat event detail in the browser', async (t) => {
  const dir = await fixture(t)
  await writeFile(
    join(dir, 'controls.tsx'),
    `
    import {useState} from 'react'
    import {ScrollView, View, Text, Image,Switch, Checkbox,CheckboxGroup,
      Radio, RadioGroup, Slider, Progress, Swiper, SwiperItem} from '@litevar/vitul-mp/wechat/react'
    import icon from './icon.png'
    import './controls.css'
    export default function Controls(){
      const [value,set]=useState(0)
      const [check,select]=useState([])
      const [radio,choose]=useState('')
      const [checked,toggle]=useState(false)
      const [item,slide]=useState(0)
      const [edge,reach]=useState(false)
      return <View>
        <Image className="asset" src={icon} mode="aspectFit"/>
        <Switch checked={checked} onChange={e=>toggle(e.detail.value)}/>
        <CheckboxGroup onChange={e=>select(e.detail.value)}>
          <Checkbox value="a" checked={check.includes("a")}>A</Checkbox>
          <Checkbox value="b" checked={check.includes("b")}>B</Checkbox>
        </CheckboxGroup>
        <RadioGroup onChange={e=>choose(e.detail.value)}>
          <Radio value="red" checked={radio==='red'}>Red</Radio>
          <Radio value="blue" checked={radio==='blue'}>Blue</Radio>
        </RadioGroup>
        <Slider value={value} onChange={e=>set(e.detail.value)} step={5}/>
        <Progress percent={value} showInfo/>
        <Swiper indicatorDots current={item} onChange={e=>slide(e.detail.current)}>
          <SwiperItem>first</SwiperItem><SwiperItem>second</SwiperItem>
        </Swiper>
        <ScrollView className="short" scrollY onScrollToLower={()=>reach(true)}><View className="tall"/></ScrollView>
        <Text className="result">{[checked,check.join(''),radio,value,item,edge].join('/')}</Text>
      </View>
    }
  `
  )
  await writeFile(
    join(dir, 'controls.css'),
    '.short{height:80px}.tall{height:300px}.asset{width:32px;height:32px}'
  )
  const { frame, errors } = await simulator(t, dir, {
    frontend: { entry: 'controls.tsx' }
  })
  assert.deepEqual(
    (await json(join(dir, 'dist-mp-wechat/miniprogram/app.json'))).pages,
    ['pages/index/index']
  )
  await frame.getByRole('switch').check()
  await frame.getByLabel('A', { exact: true }).check()
  await frame.getByLabel('B', { exact: true }).check()
  await frame.getByLabel('Blue').check()
  await frame.getByRole('slider').press('ArrowRight')
  await frame.getByRole('button', { name: '2' }).click()
  await frame.getByText('second').waitFor()
  await frame.locator('.short').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await until(
    async () =>
      (await frame.locator('.result').textContent()) === 'true/ab/blue/5/1/true'
  )
  assert.equal(
    await frame.getByRole('progressbar').getAttribute('aria-valuenow'),
    '5'
  )
  assert.ok(await frame.locator('.asset').evaluate((el) => el.naturalWidth > 0))
  assert.deepEqual(errors, [])
})

test('rebuilding a dynamic page graph removes only untouched generated assets and preserves the last working package on failure', async (t) => {
  const dir = await fixture(t)
  const out = join(dir, 'dist-mp-wechat')
  const file = join(dir, 'vitul.conf.json')
  const config = await json(file)
  const { frontend } = config.mpWechat
  frontend.subPackages.push({
    root: 'nested/help',
    pages: [{ path: 'overview', entry: 'help.tsx' }]
  })
  await writeFile(
    join(dir, 'help.tsx'),
    "import {Text} from '@litevar/vitul-mp/wechat/react'; export default ()=> <Text>only-in-help</Text>"
  )
  await writeFile(file, JSON.stringify(config))
  ok(build(dir, '-t', 'mp-wechat'))
  const app = join(out, 'miniprogram')
  const runtime = join(app, 'runtime.js')
  const chunk = join(app, 'nested/help/__vitul.js')
  const before = await text(chunk)
  assert.match(before, /only-in-help/)
  assert.match(before, /\.\.\/\.\.\/runtime\.js/)
  assert.doesNotMatch(await text(runtime), /only-in-help/)
  assert.match(
    await text(join(app, 'nested/help/overview.js')),
    /\.\/__vitul\.js/
  )
  await writeFile(join(dir, 'help.tsx'), 'broken !!!')
  assert.notEqual(build(dir, '-t', 'mp-wechat').status, 0)
  assert.equal(await text(chunk), before)
  const privateFile = join(out, 'project.private.config.json')
  await writeFile(privateFile, 'local')
  const manual = join(app, 'editor/text/index.json')
  await writeFile(manual, 'custom')
  config.mpWechat.frontend = { entry: 'src/wechat/index.tsx' }
  await writeFile(file, JSON.stringify(config))
  ok(build(dir, '-t', 'mp-wechat'))
  await assert.rejects(text(chunk), { code: 'ENOENT' })
  await assert.rejects(text(join(app, 'editor/__vitul.js')), { code: 'ENOENT' })
  await assert.rejects(text(join(app, 'pages/files/index.js')), {
    code: 'ENOENT'
  })
  assert.equal(await text(manual), 'custom')
  assert.equal(await text(privateFile), 'local')
})

test(
  'nested generated directories cannot be symlinks',
  { skip: process.platform === 'win32' },
  async (t) => {
    const dir = await fixture(t)
    const out = join(dir, 'dist-mp-wechat/miniprogram')
    await mkdir(out, { recursive: true })
    await symlink(dir, join(out, 'editor'), 'dir')
    assert.match(
      build(dir, '-t', 'mp-wechat').stderr,
      /Unsafe mp-wechat output/
    )
    assert.ok(!(await readdir(dir)).includes('__vitul.js'))
  }
)
