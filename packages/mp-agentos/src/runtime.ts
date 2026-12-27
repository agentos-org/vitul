// QuickJS only. Values cross the host boundary as JSON, never as code.
type ObjectMap = Record<string, unknown>
export type ToolRequest = {
  method: string
  params: ObjectMap
  snapshot: ObjectMap
}
type Runtime = typeof globalThis & {
  callTool?: (req: ToolRequest) => Promise<ObjectMap>
  __vitulHost?: (method: string, args: string) => Promise<string>
}
async function invoke<T>(method: string, args: ObjectMap): Promise<T> {
  const fn = (globalThis as Runtime).__vitulHost
  if (!fn) throw new Error('host_unavailable')
  const reply = JSON.parse(await fn(method, JSON.stringify(args)))
  if (reply.error) throw new Error(reply.error)
  return reply.value
}
export const host = {
  storage: {
    get: <T = unknown>(key: string) => invoke<T | null>('storage.get', { key }),
    set: (key: string, value: unknown) =>
      invoke<void>('storage.set', { key, value }),
    remove: (key: string) => invoke<void>('storage.remove', { key })
  },
  fs: {
    readText: (path: string) => invoke<string>('fs.readText', { path }),
    writeText: (path: string, text: string) =>
      invoke<void>('fs.writeText', { path, text }),
    remove: (path: string) => invoke<void>('fs.remove', { path })
  },
  file: {
    pick: () =>
      invoke<{ handle: string; name: string } | null>('file.pick', {}),
    /** Save a new text file. Returns the chosen name, or null on cancellation. */
    save: (name: string, text: string) =>
      invoke<{ name: string } | null>('file.save', { name, text }),
    readText: (handle: string) => invoke<string>('file.readText', { handle }),
    writeText: (handle: string, text: string) =>
      invoke<void>('file.writeText', { handle, text })
  },
  http: {
    request: (
      url: string,
      options: { method?: 'GET' | 'POST'; body?: string } = {}
    ) =>
      invoke<{ status: number; body: string }>('http.request', {
        ...options,
        url
      })
  }
}
export function defineTool(fn: (request: ToolRequest) => Promise<ObjectMap>) {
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
