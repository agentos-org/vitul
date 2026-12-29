import { getQuickJS } from 'quickjs-emscripten'

// Fresh context per request, like the native runner. The browser preview keeps
// only explicitly persisted mock data between requests.
export async function execute(source, request, host) {
  const vm = (await getQuickJS()).newContext()
  const deadline = Date.now() + 2000
  vm.runtime.setMemoryLimit(48 * 1024 * 1024)
  vm.runtime.setMaxStackSize(384 * 1024)
  vm.runtime.setInterruptHandler(() => Date.now() > deadline)
  const evaluate = (code) => vm.unwrapResult(vm.evalCode(code))
  let promise
  try {
    if (host) {
      let count = 0
      const fn = vm.newFunction('__vitulHost', (name, args) => {
        let reply
        try {
          if (++count > 64) throw new Error('too_many_requests')
          reply = {
            value: host(vm.getString(name), JSON.parse(vm.getString(args)))
          }
        } catch (error) {
          reply = { error: error.message }
        }
        return vm.newString(JSON.stringify(reply))
      })
      vm.setProp(vm.global, '__vitulHost', fn)
      fn.dispose()
      evaluate(
        'globalThis.__vitulHost = (f => async (m,a) => f(m,a))(__vitulHost)'
      ).dispose()
    }
    evaluate(source).dispose()
    evaluate(
      "if(typeof globalThis.callTool!=='function') throw Error('Missing globalThis.callTool')"
    ).dispose()
    if (!request) return
    promise = evaluate(
      `globalThis.callTool(JSON.parse(${JSON.stringify(JSON.stringify(request))}))`
    )
    while (vm.runtime.hasPendingJob()) {
      if (Date.now() > deadline) throw new Error('tool_timeout')
      vm.unwrapResult(vm.runtime.executePendingJobs(64))
    }
    const state = vm.getPromiseState(promise)
    if (state.notAPromise) throw new Error('callTool must return a Promise')
    const result = vm.unwrapResult(state)
    try {
      const value = vm.dump(result)
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new Error('invalid_result')
      return JSON.parse(JSON.stringify(value))
    } finally {
      result.dispose()
    }
  } finally {
    promise?.dispose()
    vm.dispose()
  }
}

export function mockHost(manifest) {
  const store = new Map()
  return (method, args, setRecentStatus) => {
    if (method === 'recent.setStatus') {
      const text = args?.text
      if (
        !setRecentStatus
        || (text !== null && (typeof text !== 'string' || text.length > 128))
        || Object.keys(args).length !== 1
      )
        return false
      setRecentStatus(text)
      return true
    }
    const [api, op] = method.split('.')
    const permission = {
      storage: 'storage',
      fs: 'fs.app',
      http: 'network',
      file: 'file.user-selected'
    }[api]
    if (!manifest.permissions.includes(permission))
      throw new Error('permission_denied')
    if (api === 'http') {
      const url = new URL(args.url)
      if (
        url.protocol !== 'https:'
        || url.port
        || url.username
        || url.password
        || !manifest.network.allowedDomains.includes(url.hostname)
      )
        throw new Error('domain_denied')
      if (
        method !== 'http.request'
        || !['GET', 'POST'].includes(args.method ?? 'GET')
      )
        throw new Error('invalid_method')
      return { status: 200, body: '{"mock":true}' }
    }
    if (method === 'file.pick') return { name: 'Sample.txt', handle: 'sample' }
    if (method === 'file.save') {
      const { name, text } = args
      if (
        typeof name !== 'string'
        || name.startsWith('.')
        || /[/\\\x00-\x1f\x7f]/.test(name)
        || !/\.(txt|md|csv|json)$/i.test(name)
        || typeof text !== 'string'
        || text.includes('\0')
        || Buffer.byteLength(text, 'utf8') > 512 * 1024
      )
        throw new Error('invalid_arguments')
      // Simulate accepting the suggested name without writing to disk.
      return { name }
    }
    if (api === 'file' && args.handle !== 'sample')
      throw new Error('invalid_handle')
    if (
      api === 'fs'
      && (typeof args.path !== 'string'
        || /[\\:]/.test(args.path)
        || args.path
          .split('/')
          .some((part) => !part || part === '.' || part === '..'))
    )
      throw new Error('invalid_path')
    const key = api + ':' + (args.key ?? args.path ?? args.handle)
    switch (op) {
      case 'readText':
        if (api === 'fs' && !store.has(key)) throw new Error('not_found')
        return store.get(key) ?? 'Sample'
      case 'get':
        return store.get(key) ?? null
      case 'remove':
        store.delete(key)
        break
      case 'writeText':
        store.set(key, args.text)
        break
      case 'set':
        store.set(key, args.value)
        break
      default:
        throw new Error('unsupported')
    }
  }
}
