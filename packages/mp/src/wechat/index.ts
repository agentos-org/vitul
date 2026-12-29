import { platform as wx } from './platform'
export { wx }
export {
  callOpenTool,
  defineTool,
  setRecentStatus,
  host,
  storage,
  fs,
  file,
  http
} from './runtime'
export const platform = 'mp-wechat'

export function getLanguage(): string {
  return (
    wx.getAppBaseInfo?.().language
    || wx.getSystemInfoSync?.().language
    || 'zh-CN'
  )
}
