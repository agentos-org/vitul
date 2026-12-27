import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { runInNewContext } from 'node:vm'
import { fileURLToPath } from 'node:url'

async function runtime(permissions = [], domains = []) {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../src/runtime.ts', import.meta.url))],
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
  const module = { exports: {} }
  runInNewContext(outputFiles[0].text, { wx, module })
  return { ...module.exports, values, files, requests, wx }
}

test('permissions default to none and deny calls before invoking WeChat', async () => {
  const { host, values, requests, files } = await runtime()
  for (const action of [
    () => host.storage.set('key', 'v'),
    () => host.fs.writeText('hello.txt', 'v'),
    () => host.file.pick(),
    () => host.http.request('https://api.example.org/')
  ])
    await assert.rejects(action(), /permission_denied/)
  assert.equal(values.size, 0)
  assert.equal(requests.length, 0)
  assert.equal(files.size, 1)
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
  await assert.rejects(callOpenTool('bad'), /bad_input/)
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
  await assert.rejects(host.file.writeText(handle, 'x'), /read_only/)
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
