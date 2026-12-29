import { platform as wx, invoke } from './platform'
import {
  OpenToolError,
  type Data,
  type ToolRequest,
  type ToolHandler,
  type Host,
  type HttpOptions
} from '../shared/api'

let tool: ToolHandler | undefined
let queue: Promise<unknown> = Promise.resolve()
export function defineTool(handler: ToolHandler) {
  if (tool) throw Error('duplicate_tool')
  tool = handler
}

// One shared JS context on WeChat. Serialize read-modify-write calls and
// copy boundary values so a UI update cannot mutate an in-flight request.
export function callOpenTool<T = Data>(
  method: string,
  params: Data = {}
): Promise<T> {
  const request: ToolRequest = JSON.parse(
    JSON.stringify({ method, params, snapshot: {} })
  )
  const result = queue.then(async () => {
    if (!tool) throw Error('tool_unavailable')
    const reply = await tool(request)
    if (!reply || typeof reply !== 'object' || Array.isArray(reply))
      throw Error('invalid_result')
    if (reply.error) throw Error(String(reply.error))
    return JSON.parse(JSON.stringify(reply)) as T
  })
  queue = result.catch(() => {})
  return result.catch((error) => {
    if (error instanceof OpenToolError) throw error
    const message = error instanceof Error ? error.message : 'tool_failed'
    throw new OpenToolError(message, message)
  })
}

declare const __VITUL_WECHAT__: { permissions: string[]; domains: string[] }
function requirePermission(permission: string) {
  if (!__VITUL_WECHAT__.permissions.includes(permission))
    throw Error('permission_denied: ' + permission)
}
function storageKey(key: string) {
  requirePermission('storage')
  if (!key || key.length > 256) throw Error('invalid_key')
  return 'vitul:' + key
}
function filePath(path: string) {
  requirePermission('fs.app')
  if (
    !path
    || path.length > 512
    || /[\\:\x00-\x1f]/.test(path)
    || path.split('/').some((part) => !part || part === '.' || part === '..')
  )
    throw Error('invalid_path')
  return wx.env.USER_DATA_PATH + '/vitul/' + path
}
async function read(filePath: string) {
  const fs = wx.getFileSystemManager()
  const { data } = await invoke(fs.readFile.bind(fs), {
    filePath,
    encoding: 'utf8'
  })
  if (typeof data !== 'string') throw Error('invalid_text')
  return data
}
const selections = new Map<string, string>()
let seq = 0
export const storage: Host['storage'] = {
  async get<T = unknown>(key: string): Promise<T | null> {
    const id = storageKey(key)
    try {
      const { data } = await invoke(wx.getStorage.bind(wx), { key: id })
      return (data ?? null) as T | null
    } catch (e) {
      if (e instanceof Error && /data not found|no such key/i.test(e.message))
        return null
      throw e
    }
  },
  async set(key: string, value: unknown) {
    await invoke(wx.setStorage.bind(wx), {
      key: storageKey(key),
      data: JSON.parse(JSON.stringify(value))
    })
  },
  async remove(key: string) {
    await invoke(wx.removeStorage.bind(wx), { key: storageKey(key) })
  }
}

export const fs: Host['fs'] = {
  async readText(path: string) {
    return read(filePath(path))
  },
  async writeText(path: string, text: string) {
    const file = filePath(path)
    const fs = wx.getFileSystemManager()
    try {
      await invoke(fs.mkdir.bind(fs), {
        dirPath: file.slice(0, file.lastIndexOf('/')),
        recursive: true
      })
    } catch (e) {
      if (
        !(e instanceof Error && /already exists|file exists/i.test(e.message))
      )
        throw e
    }
    await invoke(fs.writeFile.bind(fs), {
      filePath: file,
      data: text,
      encoding: 'utf8'
    })
  },
  async remove(path: string) {
    const file = filePath(path)
    const fs = wx.getFileSystemManager()
    await invoke(fs.unlink.bind(fs), { filePath: file })
  }
}

export const file: Host['file'] = {
  async pick() {
    requirePermission('file.user-selected')
    try {
      const { tempFiles } = await invoke(wx.chooseMessageFile.bind(wx), {
        count: 1,
        type: 'file',
        extension: ['txt', 'md', 'csv', 'json']
      })
      const file = tempFiles?.[0]
      if (!file) return null
      if (file.size > 512 * 1024 || !/\.(txt|md|csv|json)$/i.test(file.name))
        throw Error('invalid_file')
      const handle = 'selected-' + ++seq
      selections.set(handle, file.path)
      return { handle, name: file.name }
    } catch (e) {
      if (e instanceof Error && /cancel/i.test(e.message)) return null
      throw e
    }
  },
  async readText(handle: string) {
    requirePermission('file.user-selected')
    const file = selections.get(handle)
    if (!file) throw Error('invalid_handle')
    return read(file)
  },
  async save(_name: string, _text: string): Promise<{ name: string } | null> {
    requirePermission('file.user-selected')
    throw new OpenToolError(
      'unsupported',
      'file.save is unavailable on mp-wechat'
    )
  },
  async writeText(_handle: string, _text: string): Promise<void> {
    requirePermission('file.user-selected')
    throw new OpenToolError(
      'selected_file_read_only',
      'selected_file_read_only'
    )
  }
}

export const http: Host['http'] = {
  async request(url: string, options: HttpOptions = {}) {
    requirePermission('network')
    const method = options.method ?? 'GET'
    // URL is not a standard global in the WeChat logic layer.
    const match = /^https:\/\/([a-z0-9.-]+)(?::443)?(?:[/?]|$)/.exec(url)
    if (
      !match
      || /[\\\s\x00-\x1f]/.test(url)
      || !__VITUL_WECHAT__.domains.includes(match[1])
    )
      throw Error('domain_not_allowed')
    if (method !== 'GET' && method !== 'POST') throw Error('invalid_method')
    if (
      options.body !== undefined
      && (method !== 'POST' || typeof options.body !== 'string')
    )
      throw Error('invalid_body')
    const res = await invoke(wx.request.bind(wx), {
      url,
      method,
      data: options.body,
      dataType: 'text',
      responseType: 'text',
      timeout: 12000,
      header: { 'content-type': 'application/json' }
    })
    return { status: Number(res.statusCode), body: String(res.data ?? '') }
  }
}

// WeChat has no AgentOS Recently opened card.
export function setRecentStatus(_text: string | null): boolean {
  return false
}

export const host: Host = {
  storage,
  fs,
  file,
  http,
  setRecentStatus: async (text) => setRecentStatus(text)
}
