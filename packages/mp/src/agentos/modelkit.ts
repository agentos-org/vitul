import {
  AgentOSMobileError,
  type AgentOSMobileSDK
} from 'agentos-mobile-sdk-ts'
import { OpenToolError } from '../shared/api'
import type { ModelKit } from '../shared/modelkit'

// Keep Vitul's page error contract for both OpenTool and ModelKit.
export async function pageResult<T>(request: Promise<T>): Promise<T> {
  try {
    return await request
  } catch (error) {
    if (error instanceof AgentOSMobileError)
      throw new OpenToolError(error.code, error.message)
    throw error
  }
}

export function pageModelKit({ modelkit }: AgentOSMobileSDK): ModelKit {
  return {
    registerAppModel: (options) =>
      pageResult(modelkit.registerAppModel(options)),
    listAppModels: () => pageResult(modelkit.listAppModels()),
    updateAppModel: (options) => pageResult(modelkit.updateAppModel(options)),
    toggleAppModel: (options) => pageResult(modelkit.toggleAppModel(options)),
    unregisterAppModel: (options) =>
      pageResult(modelkit.unregisterAppModel(options)),
    onChatCompletion() {
      throw new OpenToolError(
        'unsupported',
        'Chat handlers require AgentOS QuickJS'
      )
    }
  }
}
