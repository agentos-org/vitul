import { AgentOSMobileToolSDK } from 'agentos-mobile-sdk-ts/quickjs'
import type { Host } from '../shared/api'

export { defineTool } from 'agentos-mobile-sdk-ts/quickjs'

function createHost(): Host {
  const sdk = new AgentOSMobileToolSDK()
  return {
    modelkit: sdk.modelkit,
    storage: sdk.storage,
    fs: sdk.fs,
    file: sdk.file,
    http: sdk.http,
    setRecentStatus: sdk.recent.setStatus
  }
}

export const host = /* @__PURE__ */ createHost()
export const { storage, fs, file, http } = host
