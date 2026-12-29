// QuickJS only. Values cross the host boundary as JSON, never as code.
import type {
  Data,
  ToolHandler,
  Host,
  HttpOptions,
  FileSelection
} from '../shared/api'

type Runtime = typeof globalThis & {
  callTool?: ToolHandler
  __vitulHost?: (method: string, args: string) => Promise<string>
}
async function invoke<T>(method: string, args: Data): Promise<T> {
  const fn = (globalThis as Runtime).__vitulHost
  if (!fn) throw new Error('host_unavailable')
  const reply = JSON.parse(await fn(method, JSON.stringify(args)))
  if (reply.error) throw new Error(reply.error)
  return reply.value
}
export const storage: Host['storage'] = {
  get: <T = unknown>(key: string) => invoke<T | null>('storage.get', { key }),
  set: (key: string, value: unknown) =>
    invoke<void>('storage.set', { key, value }),
  remove: (key: string) => invoke<void>('storage.remove', { key })
}

export const fs: Host['fs'] = {
  readText: (path: string) => invoke<string>('fs.readText', { path }),
  writeText: (path: string, text: string) =>
    invoke<void>('fs.writeText', { path, text }),
  remove: (path: string) => invoke<void>('fs.remove', { path })
}

export const file: Host['file'] = {
  pick: () => invoke<FileSelection | null>('file.pick', {}),
  /** Save a new text file. Returns the chosen name, or null on cancellation. */
  save: (name: string, text: string) =>
    invoke<{ name: string } | null>('file.save', { name, text }),
  readText: (handle: string) => invoke<string>('file.readText', { handle }),
  writeText: (handle: string, text: string) =>
    invoke<void>('file.writeText', { handle, text })
}

export const http: Host['http'] = {
  request: (url: string, options: HttpOptions = {}) =>
    invoke<{ status: number; body: string }>('http.request', {
      ...options,
      url
    })
}

export const host: Host = {
  storage,
  fs,
  file,
  http,
  async setRecentStatus(text) {
    try {
      return await invoke<boolean>('recent.setStatus', { text })
    } catch (error) {
      // Older hosts reject unknown APIs before dispatch. An optional label
      // should not turn a successful operation into a failed tool call.
      if (
        error instanceof Error
        && ['permission_denied', 'unsupported'].includes(error.message)
      )
        return false
      throw error
    }
  }
}

export function defineTool(fn: ToolHandler) {
  ;(globalThis as Runtime).callTool = async (request) => {
    try {
      const result = await fn(request)
      if (!result || typeof result !== 'object' || Array.isArray(result))
        throw new Error('invalid_result')
      return result
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'tool_failed' }
    }
  }
}
