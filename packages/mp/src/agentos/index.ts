import { AgentOSMobileSDK } from 'agentos-mobile-sdk-ts'
import { OpenToolError, type Data as Params } from '../shared/api'
import { pageModelKit, pageResult } from './modelkit'
import { host } from './runtime'

declare const __VITUL_QUICKJS__: boolean

export { OpenToolError, host }
export { ModelTask } from 'agentos-mobile-sdk-ts'
export type * from '../shared/modelkit'
export { defineTool, storage, fs, file, http } from './runtime'
export const platform = 'mp-agentos'
export const canSaveFile = () => true

const sdk = /* @__PURE__ */ new AgentOSMobileSDK()

export const modelkit =
  typeof __VITUL_QUICKJS__ !== 'undefined' && __VITUL_QUICKJS__
    ? host.modelkit
    : /* @__PURE__ */ pageModelKit(sdk)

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

export function callOpenTool<T = Params>(
  method: string,
  params: Params = {}
): Promise<T> {
  return pageResult(sdk.opentool.call<T>(method, params))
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
