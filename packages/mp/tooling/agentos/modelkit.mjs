import { randomUUID } from 'node:crypto'

// Browser preview only. No provider calls, native dialogs or stored keys.
export function mockModelKit(manifest) {
  const models = new Map()
  const root = '/modelkit/app-models'
  return ({ method, path, body, stream }) => {
    if (!manifest.permissions.includes('modelkit'))
      throw Error('permission_denied')
    if (stream) throw Error('unsupported')
    if (method === 'GET' && path === root) return [...models.values()]
    const register = method === 'POST' && path === root
    const previous = [...models.values()].find((m) => {
      if (register) return m.name === body?.name
      const target = root + '/' + encodeURIComponent(m.id)
      return path === (method === 'POST' ? target + '/toggle' : target)
    })
    if (!register) {
      if (!previous) throw Error('model_not_found')
      if (method === 'DELETE') {
        models.delete(previous.id)
        return { success: true }
      }
      if (method === 'POST') {
        previous.isDisabled = !previous.isDisabled
        return { success: true }
      }
      if (method !== 'PUT') throw Error('unsupported')
    }
    if (
      !body
      || typeof body !== 'object'
      || Array.isArray(body)
      || Object.keys(body).some(
        (key) =>
          ![
            'name',
            'task',
            'modelEndpoints',
            'alias',
            'description',
            'input',
            'output',
            'capabilities',
            'contextWindowSize',
            'maxOutputTokens'
          ].includes(key)
      )
      || Object.values(body).includes(null)
    )
      throw Error('invalid_arguments')
    if (!previous && models.size >= 32) throw Error('quota_exceeded')
    const old = register ? undefined : previous
    const input = { ...old, ...body }
    if ((input.task ?? 'chat') !== 'chat') throw Error('unsupported_task')
    if (typeof input.name !== 'string' || !input.name.trim())
      throw Error('invalid_arguments')
    input.name = input.name.trim()
    const endpoints = input.modelEndpoints
    if (
      !Array.isArray(endpoints)
      || !endpoints.length
      || endpoints.some(
        (p) =>
          typeof p !== 'string'
          || ![
            '/v1/chat/completions',
            '/v1/responses',
            '/v1/messages'
          ].includes(p.trim())
      )
    )
      throw Error('unsupported_endpoint')
    const modelEndpoints = [...new Set(endpoints.map((p) => p.trim()))]
    if (
      (input.input !== undefined
        && (!Array.isArray(input.input)
          || !input.input.includes('text')
          || input.input.some((item) => !['text', 'image'].includes(item))))
      || (input.output !== undefined
        && (!Array.isArray(input.output)
          || input.output.length !== 1
          || input.output[0] !== 'text'))
    )
      throw Error('unsupported_modality')
    if (
      input.capabilities?.tool_call
      || Object.entries(input.capabilities ?? {}).some(
        ([key, v]) =>
          !['stream', 'reasoning', 'tool_call'].includes(key)
          || typeof v !== 'boolean'
      )
    )
      throw Error('unsupported_capability')
    const id = previous?.id ?? 'custom:app:' + randomUUID()
    if (
      (!previous && models.has(id))
      || [...models.values()].some((m) => m.id !== id && m.name === input.name)
    )
      throw Error('conflict')
    const contextWindowSize = input.contextWindowSize ?? 4096
    const maxOutputTokens =
      input.maxOutputTokens ?? Math.min(contextWindowSize, 4096)
    if (
      !Number.isInteger(contextWindowSize)
      || !Number.isInteger(maxOutputTokens)
      || maxOutputTokens <= 0
      || maxOutputTokens > contextWindowSize
    )
      throw Error('invalid_arguments')
    models.set(id, {
      id,
      source: 'app',
      isAppModel: true,
      appBundleId: manifest.bundleId,
      appName: manifest.name,
      name: input.name,
      alias: input.alias ?? '',
      description: input.description ?? '',
      task: 'chat',
      modelEndpoints,
      input: input.input ?? ['text'],
      output: ['text'],
      capabilities: {
        stream: body.capabilities?.stream ?? old?.capabilities.stream ?? true,
        reasoning:
          body.capabilities?.reasoning ?? old?.capabilities.reasoning ?? false,
        tool_call: false
      },
      contextWindowSize,
      maxOutputTokens,
      isDisabled: previous?.isDisabled ?? false
    })
    return register
      ? { success: true, id, updated: !!previous }
      : { success: true }
  }
}
