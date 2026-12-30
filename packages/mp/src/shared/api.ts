import type { ModelKit } from './modelkit'

export type Data = Record<string, unknown>
export type ToolRequest = { method: string; params: Data; snapshot: Data }
export type ToolHandler = (request: ToolRequest) => Promise<Data>
export type Platform = 'mp-agentos' | 'mp-wechat'
export type FileSelection = { handle: string; name: string }
export type HttpOptions = { method?: 'GET' | 'POST'; body?: string }
export type Host = {
  /** AgentOS QuickJS. Model management requires a foreground page. */
  modelkit: ModelKit
  /** Update the calling app's Recent card from a tool, including after minimize. */
  setRecentStatus(text: string | null): Promise<boolean>
  storage: {
    get<T = unknown>(key: string): Promise<T | null>
    set(key: string, value: unknown): Promise<void>
    remove(key: string): Promise<void>
  }
  fs: {
    readText(path: string): Promise<string>
    writeText(path: string, text: string): Promise<void>
    remove(path: string): Promise<void>
  }
  file: {
    pick(): Promise<FileSelection | null>
    readText(handle: string): Promise<string>
    writeText(handle: string, text: string): Promise<void>
    save(name: string, text: string): Promise<{ name: string } | null>
  }
  http: {
    /** Streaming UTF-8 response, only in an AgentOS chat handler. */
    stream(
      url: string,
      options?: HttpOptions
    ): Promise<{ status: number; body: AsyncIterable<string> }>
    request(
      url: string,
      options?: HttpOptions
    ): Promise<{ status: number; body: string }>
  }
}

export class OpenToolError extends Error {
  constructor(
    readonly code: string | number,
    message: string
  ) {
    super(message)
  }
}
