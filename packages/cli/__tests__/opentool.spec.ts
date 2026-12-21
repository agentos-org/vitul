// Copyright 2019-2024 Tauri Programme within The Commons Conservancy
// SPDX-License-Identifier: Apache-2.0
// SPDX-License-Identifier: MIT

import { afterEach, expect, it, vi } from 'vitest'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@tauri-apps/api/core', () => ({
  Channel: class {},
  isTauri: () => true,
  invoke
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
  invoke.mockReset()
})

it('sends JSON-RPC 2.0 and rejects the old 2.0.0 response version', async () => {
  vi.stubGlobal('window', {})
  invoke
    .mockResolvedValueOnce('ipc')
    .mockImplementation((_command, { request }) => {
      expect(request.jsonrpc).toBe('2.0')
      return { jsonrpc: '2.0.0', id: request.id, result: { message: 'Hello!' } }
    })
  const { callOpenTool } =
    await import('../../../crates/vitul-cli/templates/opentool')
  await expect(callOpenTool('greet', {})).rejects.toThrow(
    'unsupported JSON-RPC version'
  )
})

it('rejects uppercase stream events', async () => {
  vi.stubGlobal('window', {
    agentos: { host: {} },
    location: new URL('https://app.example/')
  })
  vi.stubGlobal('fetch', async () => new Response('event:DONE\ndata:{}\n\n'))
  const { streamCallOpenTool } =
    await import('../../../crates/vitul-cli/templates/opentool')
  const onEvent = vi.fn()
  await expect(streamCallOpenTool('greet', {}, onEvent)).rejects.toThrow(
    'Unsupported OpenTool stream event: DONE'
  )
  expect(onEvent).not.toHaveBeenCalled()
})

it('uses JSON-RPC 2.0 and rejects truncated HTTP streams', async () => {
  vi.stubGlobal('window', {
    agentos: { host: {} },
    location: new URL('https://app.example/')
  })
  vi.stubGlobal('fetch', async (_url: URL, { body }: RequestInit) => {
    const request = JSON.parse(String(body))
    expect(request.jsonrpc).toBe('2.0')
    return new Response('event:start\ndata:{"start":"greet"}\n\n')
  })
  const { streamCallOpenTool } =
    await import('../../../crates/vitul-cli/templates/opentool')
  const onEvent = vi.fn()
  await expect(streamCallOpenTool('greet', {}, onEvent)).rejects.toThrow(
    'before a terminal event'
  )
  expect(onEvent).toHaveBeenCalledExactlyOnceWith({
    event: 'start',
    data: { start: 'greet' }
  })
})

it('finishes mobile calls on lowercase done or error without a second event', async () => {
  vi.stubGlobal('window', {})
  invoke.mockResolvedValueOnce('ipc').mockImplementation((_command, args) => {
    const { request, onEvent } = args
    const response = { id: request.id, jsonrpc: '2.0', result: {} }
    // The native command may return before the channel delivers its frames.
    setTimeout(() => {
      if (request.method === 'missing') {
        onEvent.onmessage({
          event: 'error',
          data: { ...response, error: { code: 405, message: 'missing' } }
        })
        return
      }
      onEvent.onmessage({ event: 'data', data: response })
      onEvent.onmessage({ event: 'done', data: { done: request.method } })
    }, 0)
  })
  const { streamCallOpenTool } =
    await import('../../../crates/vitul-cli/templates/opentool')
  const onEvent = vi.fn()
  await streamCallOpenTool('greet', {}, onEvent)
  expect(onEvent.mock.calls).toEqual([
    [{ event: 'data', data: {} }],
    [{ event: 'done', data: { done: 'greet' } }]
  ])
  onEvent.mockClear()
  await expect(
    streamCallOpenTool('missing', {}, onEvent)
  ).rejects.toMatchObject({
    name: 'OpenToolError',
    code: 405,
    message: 'missing'
  })
  expect(onEvent).not.toHaveBeenCalled()
})
