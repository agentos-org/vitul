import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { runInNewContext } from 'node:vm'
import { fileURLToPath } from 'node:url'
import { execute, mockHost } from '../tooling/agentos/quickjs.mjs'

const example = fileURLToPath(new URL('../../../examples/mp/', import.meta.url))

async function runtime(permissions = [], domains = [], tool = '') {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: example,
      contents: `export * from '@litevar/vitul-mp'
        export { wx as native } from '@litevar/vitul-mp/wechat'
        ${tool}`
    },
    conditions: ['mp-wechat'],
    bundle: true,
    platform: 'neutral',
    format: 'cjs',
    write: false,
    define: { __VITUL_WECHAT__: JSON.stringify({ permissions, domains }) }
  })
  const values = new Map(),
    files = new Map([['wxfile://pick/1', 'text']]),
    requests = []
  const wx = {
    env: { USER_DATA_PATH: 'wxfile://app' },
    getStorage({ key, success, fail }) {
      if (values.has(key)) success({ data: values.get(key) })
      else fail({ errMsg: 'getStorage:fail data not found' })
    },
    setStorage({ key, data, success }) {
      values.set(key, data)
      success({})
    },
    removeStorage({ key, success }) {
      values.delete(key)
      success({})
    },
    getFileSystemManager: () => ({
      mkdir({ success }) {
        success({})
      },
      readFile({ filePath, success, fail }) {
        if (files.has(filePath)) success({ data: files.get(filePath) })
        else fail({ errMsg: 'missing' })
      },
      writeFile({ filePath, data, success }) {
        files.set(filePath, data)
        success({})
      },
      unlink({ filePath, success }) {
        files.delete(filePath)
        success({})
      }
    }),
    chooseMessageFile({ success }) {
      success({
        tempFiles: [{ path: 'wxfile://pick/1', name: 'note.md', size: 4 }]
      })
    },
    request({ url, method, data, success }) {
      requests.push({ url, method, data })
      success({ statusCode: 201, data: 'created' })
    }
  }
  assert.doesNotMatch(
    outputFiles[0].text,
    /__vitulHost|agentos\.web\.bridge|modelkit\.request/
  )
  const module = { exports: {} }
  runInNewContext(outputFiles[0].text, { wx, module })
  assert.equal(module.exports.native, wx)
  return { ...module.exports, values, files, requests, wx }
}

test('permissions default to none and deny calls before invoking WeChat', async () => {
  const { host, values, requests, files } = await runtime()
  for (const action of [
    () => host.storage.set('key', 'v'),
    () => host.fs.writeText('hello.txt', 'v'),
    () => host.file.pick(),
    () => host.file.save('note.md', 'a'),
    () => host.http.request('https://api.example.org/')
  ])
    await assert.rejects(action(), /permission_denied/)
  assert.equal(values.size, 0)
  assert.equal(requests.length, 0)
  assert.equal(files.size, 1)
})

test('WeChat does not expose native model registration', async () => {
  const { modelkit, host, ModelTask } = await runtime()
  assert.equal(ModelTask.chat, 'chat')
  assert.equal(host.modelkit, modelkit)
  assert.throws(() => modelkit.onChatCompletion(async () => 'ok'), {
    code: 'unsupported'
  })
  const request = {
    name: 'demo',
    task: ModelTask.chat,
    modelEndpoints: ['/v1/messages']
  }
  const modelId = 'demo'
  for (const call of [
    () => modelkit.listAppModels(),
    () => modelkit.registerAppModel({ request }),
    () => modelkit.updateAppModel({ modelId, request }),
    () => modelkit.toggleAppModel({ modelId }),
    () => modelkit.unregisterAppModel({ modelId })
  ])
    await assert.rejects(call(), { code: 'unsupported' })
})

test('a tool can update only its own AgentOS card without file or storage grants', async () => {
  const source = `
    import { defineTool, host } from '@litevar/vitul-mp'
    defineTool(async ({ params }) => ({
      sent: await host.setRecentStatus(params.text)
    }))
  `
  const { outputFiles } = await build({
    stdin: { resolveDir: example, contents: source },
    platform: 'neutral',
    bundle: true,
    write: false
  })
  const host = mockHost({ permissions: [] })
  const updates = []
  const publish = (text) => updates.push(text)
  const call = (text) =>
    execute(
      outputFiles[0].text,
      { method: 'update', params: { text }, snapshot: {} },
      (method, args) => host(method, args, publish)
    )
  assert.deepEqual(await call('Saved'), { sent: true })
  assert.deepEqual(await call('x'.repeat(129)), { sent: false })
  assert.deepEqual(await call(null), { sent: true })
  const olderHost = await execute(
    outputFiles[0].text,
    { method: 'update', params: { text: 'Saved' }, snapshot: {} },
    () => {
      throw new Error('permission_denied')
    }
  )
  assert.deepEqual(olderHost, { sent: false })
  assert.equal(
    host('recent.setStatus', { text: 'bad', id: 'other' }, publish),
    false
  )
  assert.deepEqual(updates, ['Saved', null])
  const wechat = await runtime([], [], source)
  assert.equal(wechat.setRecentStatus('Saved'), false)
  assert.equal(
    (await wechat.callOpenTool('update', { text: 'Saved' })).sent,
    false
  )
})

test('OpenTool serializes storage updates, snapshots parameters and recovers from errors', async () => {
  const { host, callOpenTool, defineTool, wx } = await runtime(['storage'])
  await assert.rejects(callOpenTool('missing'), /tool_unavailable/)
  defineTool(async ({ method, params }) => {
    if (method === 'bad') return { error: 'bad_input' }
    const next = ((await host.storage.get('count')) ?? 0) + params.n
    await host.storage.set('count', next)
    return { next }
  })
  const params = { n: 2 }
  const first = callOpenTool('increment', params)
  params.n = 99
  const second = callOpenTool('increment', { n: 3 })
  assert.equal((await first).next, 2)
  assert.equal((await second).next, 5)
  await assert.rejects(callOpenTool('bad'), { code: 'bad_input' })
  assert.equal((await callOpenTool('increment', { n: 1 })).next, 6)
  await host.storage.remove('count')
  assert.equal(await host.storage.get('count'), null)
  wx.getStorage = ({ fail }) => fail({ errMsg: 'quota error' })
  await assert.rejects(host.storage.get('count'), /quota error/)
})

test('private file paths cannot escape the app and picker handles are read only', async () => {
  const { host, files, wx } = await runtime(['fs.app', 'file.user-selected'])
  for (const path of [
    '../a',
    '/root',
    'a//b',
    'a/./b',
    'wxfile://pick/1',
    'a\\b',
    'a/../b'
  ])
    await assert.rejects(host.fs.writeText(path, 'x'), /invalid_path/)
  await host.fs.writeText('notes/draft.md', 'ok')
  assert.equal(files.get('wxfile://app/vitul/notes/draft.md'), 'ok')
  assert.equal(await host.fs.readText('notes/draft.md'), 'ok')
  await host.fs.remove('notes/draft.md')
  await assert.rejects(host.fs.readText('notes/draft.md'), /missing/)
  const { handle, name } = await host.file.pick()
  assert.equal(name, 'note.md')
  assert.equal(await host.file.readText(handle), 'text')
  await assert.rejects(host.file.readText('wxfile://pick/1'), /invalid_handle/)
  await assert.rejects(host.file.writeText(handle, 'x'), {
    code: 'selected_file_read_only'
  })
  await assert.rejects(host.file.save('note.md', 'x'), { code: 'unsupported' })
  wx.chooseMessageFile = ({ fail }) =>
    fail({ errMsg: 'chooseMessageFile:fail cancel' })
  assert.equal(await host.file.pick(), null)
})

test('wx.request receives only the exact allowed HTTPS origin and GET or POST', async () => {
  const { host, requests } = await runtime(['network'], ['api.example.org'])
  for (const url of [
    'http://api.example.org',
    'https://user@api.example.org',
    'https://api.example.org:8443/',
    'https://api.example.org.evil.test',
    'https://api.example.org@other.org',
    'https://sub.api.example.org',
    'https://api.example.org\\@other.org',
    'https://127.0.0.1/'
  ])
    await assert.rejects(host.http.request(url), /domain_not_allowed/)
  const url = 'https://api.example.org:443/v1'
  await assert.rejects(
    host.http.request(url, { method: 'DELETE' }),
    /invalid_method/
  )
  await assert.rejects(host.http.request(url, { body: '{}' }), /invalid_body/)
  const reply = await host.http.request(url, { method: 'POST', body: '{}' })
  assert.equal(reply.status, 201)
  assert.equal(reply.body, 'created')
  assert.deepEqual(requests, [{ url, method: 'POST', data: '{}' }])
})

test('one public API runs the same tool in QuickJS and WeChat with no other adapter loaded', async () => {
  const source = `
    import { platform, capabilities, defineTool, host, file, fs, storage, http } from '@litevar/vitul-mp'
    defineTool(async ({params}) => {
      await storage.set('key', params.text)
      const text = await storage.get('key')
      await storage.remove('key')
      await fs.writeText('draft.md', text)
      const draft = await fs.readText('draft.md')
      await fs.remove('draft.md')
      const selected = await file.pick()
      const content = await file.readText(selected.handle)
      const response = await http.request('https://api.example.org/')
      return {
        platform, capabilities, draft, content, status: response.status,
        removed: (await storage.get('key')) === null,
        shared: host.storage === storage && host.fs === fs && host.file === file && host.http === http
      }
    })
  `
  const permissions = ['storage', 'fs.app', 'file.user-selected', 'network']
  const domains = ['api.example.org']
  const params = { text: '共用笔记' }
  const { outputFiles } = await build({
    stdin: { resolveDir: example, contents: source },
    platform: 'neutral',
    bundle: true,
    write: false
  })
  const js = outputFiles[0].text
  assert.doesNotMatch(js, /chooseMessageFile|__VITUL_WECHAT__/)
  const agentos = await execute(
    js,
    { method: 'check', params, snapshot: {} },
    mockHost({ permissions, network: { allowedDomains: domains } })
  )
  assert.deepEqual(agentos, {
    platform: 'mp-agentos',
    capabilities: { fileSave: true, fileWrite: true },
    draft: params.text,
    content: 'Sample',
    status: 200,
    removed: true,
    shared: true
  })
  const wechat = await runtime(permissions, domains, source)
  const reply = await wechat.callOpenTool('check', params)
  assert.deepEqual(structuredClone(reply), {
    platform: 'mp-wechat',
    capabilities: { fileSave: false, fileWrite: false },
    draft: params.text,
    content: 'text',
    status: 201,
    removed: true,
    shared: true
  })
})
test('multi-select is atomic, honors permissions, cancels and keeps original handles read-only', async () => {
  const extra = "export {pickFiles,shareFile} from '@litevar/vitul-mp/wechat'"
  const none = await runtime([], [], extra)
  await assert.rejects(none.pickFiles(), /permission_denied/)
  await assert.rejects(none.shareFile('test.txt', ''), /permission_denied/)
  const { pickFiles, wx, files, file } = await runtime(
    ['file.user-selected'],
    [],
    extra
  )
  const tempFiles = [
    { name: 'file.md', path: 'wxfile://pick/1', size: 4 },
    { name: '2.csv', path: 'wxfile://pick/2', size: 3 }
  ]
  files.set(tempFiles[1].path, 'a,b')
  wx.chooseMessageFile = ({ count, success }) => {
    assert.equal(count, 2)
    success({ tempFiles })
  }
  await assert.rejects(pickFiles(101), /invalid_count/)
  await assert.rejects(pickFiles(0), /invalid_count/)
  const selected = await pickFiles(2)
  assert.equal(selected.length, 2)
  assert.equal(await file.readText(selected[1].handle), 'a,b')
  assert.equal(await file.readText(selected[0].handle), 'text')
  await assert.rejects(file.writeText(selected[0].handle, 'new'), {
    code: 'selected_file_read_only'
  })
  tempFiles[0].size = 512 * 1024 + 1
  await assert.rejects(pickFiles(2), /invalid_file/)
  tempFiles[0].size = 0
  tempFiles[1].name = 'app.js'
  await assert.rejects(pickFiles(2), /invalid_file/)
  wx.chooseMessageFile = ({ fail }) => fail({ errMsg: 'cancel' })
  assert.equal((await pickFiles()).length, 0)
})

test('file.save uses desktop only, shareFile requires explicit action and transient files are cleaned on all exits', async () => {
  const sdk = await runtime(
    ['file.user-selected'],
    [],
    "export {shareFile} from '@litevar/vitul-mp/wechat'"
  )
  const { file, shareFile, files, wx, capabilities } = sdk
  const sent = []
  wx.shareFileMessage = ({ filePath, fileName, success }) => {
    assert.match(filePath, /^wxfile:\/\/app\/vitul-export-/)
    sent.push([fileName, files.get(filePath)])
    success({})
  }
  wx.saveFileToDisk = ({ filePath, success }) => {
    assert.equal(files.get(filePath), 'content')
    success({})
  }
  wx.getDeviceInfo = () => ({ platform: 'ios' })
  assert.equal(capabilities.fileSave, false)
  await assert.rejects(file.save('a.txt', 'a'), { code: 'unsupported' })
  assert.deepEqual(sent, [])
  assert.equal((await shareFile('中文.txt', '😀')).name, '中文.txt')
  assert.deepEqual(sent, [['中文.txt', '😀']])
  assert.equal(files.size, 1)
  wx.getDeviceInfo = () => ({ platform: 'windows' })
  assert.equal(capabilities.fileSave, true)
  assert.equal((await file.save('note.md', 'content')).name, 'note.md')
  for (const name of [
    '../private.txt',
    'a/b.txt',
    'a.js',
    'file:1.md',
    '.env.txt',
    ''
  ]) {
    await assert.rejects(file.save(name, 'a'), /invalid_filename/)
  }
  await assert.rejects(
    shareFile('note.csv', '😀'.repeat(131073)),
    /invalid_file/
  )
  wx.saveFileToDisk = ({ fail }) => fail({ errMsg: 'user cancel' })
  assert.equal(await file.save('note.md', 'text'), null)
  wx.shareFileMessage = ({ fail }) => fail({ errMsg: 'not allowed' })
  await assert.rejects(shareFile('note.csv', 'text'), /not allowed/)
  assert.equal(files.size, 1)
  assert.equal(files.get('wxfile://pick/1'), 'text')
  assert.equal(capabilities.fileWrite, false)
})

test('navigation forwards all operations and failures to wx', async () => {
  const sdk = await runtime([], [], "export * from '@litevar/vitul-mp/wechat'")
  for (const op of [
    'navigateTo',
    'redirectTo',
    'reLaunch',
    'switchTab',
    'navigateBack'
  ]) {
    const expected = op === 'navigateBack' ? 2 : '/pages/a?id=23'
    let actual
    sdk.wx[op] = ({ url, delta, success }) => {
      actual = url ?? delta
      success({})
    }
    await sdk[op](expected)
    assert.equal(actual, expected)
    sdk.wx[op] = ({ fail }) => fail({ errMsg: 'denied' })
    await assert.rejects(sdk[op](expected), /denied/)
  }
  await assert.rejects(sdk.navigateBack(0), /invalid_delta/)
})
