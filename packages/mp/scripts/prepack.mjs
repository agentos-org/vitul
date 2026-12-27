import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import templates from './wechat-templates.mjs'

const require = createRequire(import.meta.url)
const output = new URL('../tooling/wechat/prebuilt/', import.meta.url)
await mkdir(output, { recursive: true })
// Only the two ESM runtime entries are needed when compiling a user app.
// Preserve Taro's license in the shipped modules and the final esbuild bundle.
for (const [name, plugin] of [
  ['platform', '@tarojs/plugin-platform-weapp'],
  ['react', '@tarojs/plugin-framework-react']
]) {
  const license = await readFile(require.resolve(plugin + '/LICENSE'), 'utf8')
  const runtime = await readFile(
    require.resolve(plugin + '/dist/runtime.js'),
    'utf8'
  )
  await writeFile(
    new URL(name + '.js', output),
    '/*!\n'
      + license
      + '\n*/\n'
      + runtime.replace(/^\/\/# sourceMappingURL=.*$/m, '')
  )
}
await writeFile(new URL('templates.json', output), JSON.stringify(templates))
