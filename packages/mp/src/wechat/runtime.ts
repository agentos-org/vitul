import { platform as wx, invoke } from './platform'
import {
  OpenToolError,
  type Data,
  type ToolRequest,
  type ToolHandler,
  type Host,
  type FileSelection,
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

const maxBytes = 512 * 1024
const extension = /\.(txt|md|csv|json)$/i
function cancelled(error: unknown) {
  return error instanceof Error && /cancel/i.test(error.message)
}
export async function pickFiles(count = 9): Promise<FileSelection[]> {
  requirePermission('file.user-selected')
  if (!Number.isInteger(count) || count < 1 || count > 100)
    throw Error('invalid_count')
  try {
    const { tempFiles = [] } = await invoke(wx.chooseMessageFile.bind(wx), {
      count,
      type: 'file',
      extension: ['txt', 'md', 'csv', 'json']
    })
    if (
      tempFiles.length > count
      || tempFiles.some(
        (f) =>
          !f.path
          || !Number.isSafeInteger(f.size)
          || f.size < 0
          || f.size > maxBytes
          || !extension.test(f.name)
      )
    )
      throw Error('invalid_file')
    return tempFiles.map(({ path, name }) => {
      const handle = 'selected-' + ++seq
      selections.set(handle, path)
      return { handle, name }
    })
  } catch (error) {
    if (cancelled(error)) return []
    throw error
  }
}

export function canSaveFile() {
  if (!wx.saveFileToDisk || wx.canIUse?.('saveFileToDisk') === false)
    return false
  const platform =
    wx.getDeviceInfo?.().platform ?? wx.getSystemInfoSync?.().platform
  return (
    platform === 'windows'
    || platform === 'mac'
    || platform === 'devtools'
    || platform === 'browser'
  )
}

// The logic layer may not have TextEncoder. Count bytes without allocating
// a second copy of a potentially large string.
function checkText(text: string) {
  if (typeof text !== 'string') throw Error('invalid_text')
  let size = 0
  for (const char of text) {
    const code = char.codePointAt(0)!
    size += code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4
    if (size > maxBytes) throw Error('invalid_file')
  }
  return text
}

// Exports are transient, separate from fs.app and from selected read-only
// files. Never silently share a file when the system save dialog is absent.
async function exportText(name: string, text: string, share: boolean) {
  requirePermission('file.user-selected')
  const fn = share ? wx.shareFileMessage : canSaveFile() && wx.saveFileToDisk
  if (!fn) throw new OpenToolError('unsupported', 'File export unavailable')
  if (
    typeof name !== 'string'
    || name.length > 128
    || name.trim() !== name
    || /^[.]/.test(name)
    || /[\\/:*?"<>|\x00-\x1f]/.test(name)
    || !extension.test(name)
  )
    throw Error('invalid_filename')
  checkText(text)
  const manager = wx.getFileSystemManager()
  const dirPath =
    wx.env.USER_DATA_PATH + '/vitul-export-' + Date.now() + '-' + ++seq
  const filePath = dirPath + '/' + name
  await invoke(manager.mkdir.bind(manager), { dirPath })
  try {
    await invoke(manager.writeFile.bind(manager), {
      filePath,
      data: text,
      encoding: 'utf8'
    })
    await invoke(
      fn.bind(wx),
      share ? { filePath, fileName: name } : { filePath }
    )
    return { name }
  } catch (error) {
    if (cancelled(error)) return null
    throw error
  } finally {
    await invoke(manager.unlink.bind(manager), { filePath }).catch(() => {})
    if (manager.rmdir)
      await invoke(manager.rmdir.bind(manager), { dirPath }).catch(() => {})
  }
}

export function shareFile(name: string, text: string) {
  return exportText(name, text, true)
}

export const file: Host['file'] = {
  async pick() {
    return (await pickFiles(1))[0] ?? null
  },
  async readText(handle: string) {
    requirePermission('file.user-selected')
    const file = selections.get(handle)
    if (!file) throw Error('invalid_handle')
    return checkText(await read(file))
  },
  save(name, text) {
    return exportText(name, text, false)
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
  async stream() {
    throw new OpenToolError(
      'unsupported',
      'Streaming HTTP requires AgentOS QuickJS chat'
    )
  },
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

function unsupportedModelKit(): never {
  throw new OpenToolError('unsupported', 'ModelKit requires AgentOS Mobile')
}

const unsupportedModelCall = async () => unsupportedModelKit()

export const modelkit: Host['modelkit'] = {
  registerAppModel: unsupportedModelCall,
  listAppModels: unsupportedModelCall,
  updateAppModel: unsupportedModelCall,
  toggleAppModel: unsupportedModelCall,
  unregisterAppModel: unsupportedModelCall,
  onChatCompletion: unsupportedModelKit
}

export const host: Host = {
  modelkit,
  storage,
  fs,
  file,
  http,
  setRecentStatus: async (text) => setRecentStatus(text)
}
