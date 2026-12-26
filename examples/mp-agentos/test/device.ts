// Test fixture for the paired Flutter integration test only.
import '../src/opentool'
import {
  defineTool,
  host,
  type ToolRequest
} from '@litevar/vitul-mp-agentos/runtime'

const original = (
  globalThis as typeof globalThis & {
    callTool: (request: ToolRequest) => Promise<Record<string, unknown>>
  }
).callTool

defineTool(async (request) => {
  if (request.method !== 'test_edit') return original(request)
  const file = await host.file.pick()
  if (!file) return { error: 'cancelled' }
  const text = await host.file.readText(file.handle)
  await host.fs.writeText('draft.txt', text + ' ✓')
  await host.file.writeText(file.handle, await host.fs.readText('draft.txt'))
  return { saved: true }
})
