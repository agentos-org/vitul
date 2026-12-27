import { compile, publish } from './project.mjs'

export async function run(options) {
  const root = process.cwd()
  if (options.mode === 'dev') {
    const { preview } = await import('./preview.mjs')
    return preview(root, options)
  }
  if (options.mode !== 'build') throw Error('Expected mp-wechat dev or build')
  const build = await compile(root, options)
  await publish(root, build)
}
