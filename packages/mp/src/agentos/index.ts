import { OpenToolError, type Data as Params } from '../shared/api'

export { OpenToolError }
export { defineTool, host, storage, fs, file, http } from './runtime'
export const platform = 'mp-agentos'

export function getLanguage(): string {
  return (
    (typeof document !== 'undefined' && document.documentElement.lang)
    || (typeof navigator !== 'undefined' && navigator.language)
    || 'zh-CN'
  )
}

type Reply = {
  id: string
  ok: boolean
  status: number
  error?: { code: string; message: string }
  body?: {
    id: string
    jsonrpc: string
    result?: Params
    error?: { code: number; message: string }
  }
}
type Bridge = { request: (value: Params) => Promise<Reply> }
type Environment = {
  bridge?: Bridge
  setRecentStatus?: (text: string | null) => boolean
  context?: { locale?: string; theme?: string }
}
type AgentOSWindow = Window & {
  agentos?: Environment
  agentosMobile?: Environment
}
let sequence = 0

/** Publish one line on this page's Recently opened card. Null clears it. */
export function setRecentStatus(text: string | null): boolean {
  if (typeof window === 'undefined') return false
  const scope = window as AgentOSWindow
  const app = scope.agentos ?? scope.agentosMobile
  return app?.setRecentStatus?.(text) ?? false
}

export async function callOpenTool<T = Params>(
  method: string,
  params: Params = {}
): Promise<T> {
  const scope = (typeof window === 'undefined' ? {} : window) as AgentOSWindow
  const bridge = scope.agentos?.bridge ?? scope.agentosMobile?.bridge
  if (!bridge?.request)
    throw new OpenToolError(
      'bridge_unavailable',
      'AgentOS Mobile bridge unavailable'
    )
  const id = 'm' + Date.now().toString(36) + '-' + ++sequence
  const request = {
    id,
    protocol: 'agentos.web.bridge',
    protocolVersion: '1.0',
    method: 'POST',
    path: '/opentool/call',
    body: { jsonrpc: '2.0', id, method, params }
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const reply = await Promise.race([
      bridge.request(request),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new OpenToolError('timeout', method)),
          32000
        )
      })
    ])
    if (reply?.id !== id)
      throw new OpenToolError('invalid_response', 'Bridge ID mismatch')
    if (!reply.ok || reply.status !== 200)
      throw new OpenToolError(
        reply.error?.code ?? reply.status,
        reply.error?.message ?? 'Bridge error'
      )
    const body = reply.body
    if (!body || body.jsonrpc !== '2.0' || body.id !== id)
      throw new OpenToolError('invalid_response', 'Invalid JSON-RPC response')
    if (body.error) throw new OpenToolError(body.error.code, body.error.message)
    const result = body.result
    if (!result || typeof result !== 'object' || Array.isArray(result))
      throw new OpenToolError('invalid_response', 'Expected an object')
    if (result.error)
      throw new OpenToolError(String(result.error), String(result.error))
    return result as T
  } finally {
    clearTimeout(timer)
  }
}
export function unsupported(): never {
  throw new OpenToolError(
    'unsupported',
    'mp-agentos supports non-streaming OpenTool calls only'
  )
}
export {
  unsupported as streamCallOpenTool,
  unsupported as loadOpenTool,
  unsupported as getOpenToolVersion
}
