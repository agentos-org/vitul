import { platform as wx } from './platform'
export { wx }
export * from './navigation'
export {
  callOpenTool,
  defineTool,
  pickFiles,
  shareFile,
  canSaveFile,
  setRecentStatus,
  modelkit,
  host,
  storage,
  fs,
  file,
  http
} from './runtime'
export const platform = 'mp-wechat'
// Shared task name without importing the AgentOS runtime.
export const ModelTask = { chat: 'chat' } as const

export function getLanguage(): string {
  return (
    wx.getAppBaseInfo?.().language
    || wx.getSystemInfoSync?.().language
    || 'zh-CN'
  )
}
