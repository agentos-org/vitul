// The builder selects the adapter through the package's #platform import.
// Never probe for wx or window here. AgentOS tools run without a DOM and
// WeChat preview provides its own wx implementation in a browser.
import { platform as target, canSaveFile } from '#platform'
import type { Platform } from './shared/api'

export type {
  Host,
  ToolRequest,
  ToolHandler,
  FileSelection,
  HttpOptions,
  Platform
} from './shared/api'
export { OpenToolError } from './shared/api'
export type * from './shared/modelkit'
export {
  ModelTask,
  modelkit,
  callOpenTool,
  defineTool,
  getLanguage,
  setRecentStatus,
  host,
  storage,
  fs,
  file,
  http
} from '#platform'

export const platform: Platform = target
/** Platform support only. Users still have to grant the declared permissions. */
export const capabilities: Readonly<{ fileSave: boolean; fileWrite: boolean }> =
  {
    get fileSave() {
      return canSaveFile()
    },
    fileWrite: target === 'mp-agentos'
  }
