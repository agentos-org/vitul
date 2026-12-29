import { AgentOSMobileError, AgentOSMobileSDK } from 'agentos-mobile-sdk-ts'
import { OpenToolError, type Data as Params } from '../shared/api'

export { OpenToolError }
export { defineTool, host, storage, fs, file, http } from './runtime'
export const platform = 'mp-agentos'

const sdk = /* @__PURE__ */ new AgentOSMobileSDK()

export function getLanguage(): string {
  return sdk.system.getLanguage()
}

export function getLayout() {
  return sdk.system.getLayout()
}

/** Publish one line on this page's Recently opened card. Null clears it. */
export function setRecentStatus(text: string | null): boolean {
  return sdk.recent.setStatus(text)
}

export async function callOpenTool<T = Params>(
  method: string,
  params: Params = {}
): Promise<T> {
  try {
    return await sdk.opentool.call<T>(method, params)
  } catch (error) {
    // Keep the same error type for callers on both mini program targets.
    if (error instanceof AgentOSMobileError)
      throw new OpenToolError(error.code, error.message)
    throw error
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
