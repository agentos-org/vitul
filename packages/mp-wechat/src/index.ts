import { platform } from './platform'
export { callOpenTool } from './runtime'

export function getLanguage(): string {
  return (
    platform.getAppBaseInfo?.().language
    || platform.getSystemInfoSync?.().language
    || 'zh-CN'
  )
}
