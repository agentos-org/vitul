// Type-only imports keep the Mobile runtime out of WeChat bundles.
import type { ToolModelKitModule } from 'agentos-mobile-sdk-ts/quickjs'

export type {
  AppModel,
  AppModelRegistration,
  AppModelUpdate,
  AppModelWriteResult,
  ChatEndpoint,
  ChatCompletionsRequest,
  ResponsesRequest,
  MessagesRequest,
  ChatRequest,
  ChatChunk,
  ChatHandler,
  ChatStream
} from 'agentos-mobile-sdk-ts/quickjs'

// Pick the public methods, including both onChatCompletion overloads, so
// adapters can implement the same API without subclassing the native client.
export type ModelKit = Pick<ToolModelKitModule, keyof ToolModelKitModule>
