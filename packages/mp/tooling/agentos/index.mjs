import { build as bundle } from 'esbuild'
import { build, normalizePath } from 'vite'
import react from '@vitejs/plugin-react'
import {
  readFile,
  mkdir,
  writeFile,
  realpath,
  readdir,
  stat
} from 'node:fs/promises'
import { dirname, resolve, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, serialize } from 'parse5'
import { transform } from 'lightningcss'
import { execute } from './quickjs.mjs'

const root = process.cwd()
const htmlFile = normalizePath(resolve('index.html'))
const sdk = fileURLToPath(new URL('../../src/', import.meta.url))
const bridge = resolve(sdk, 'agentos/index.ts')
function inside(base, file) {
  const path = relative(base, file)
  return !path.startsWith('..') && !isAbsolute(path)
}
function walk(node, fn) {
  fn(node)
  for (const child of node.childNodes ?? []) walk(child, fn)
}
const viewport = 'width=device-width,initial-scale=1,viewport-fit=cover'
async function html(entry) {
  const custom = entry.endsWith('.html')
  const doc = parse(
    custom
      ? await readFile(entry, 'utf8')
      : `<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/${encodeURI(entry)}"></script></body></html>`
  )
  let hasViewport = false
  walk(doc, (node) => {
    if (node.tagName === 'head') node.attrs = []
    if (node.tagName === 'base')
      throw Error('mp-agentos HTML cannot change the resource base')
    if (
      node.tagName === 'meta'
      && node.attrs.some(
        (a) => a.name === 'name' && a.value.toLowerCase() === 'viewport'
      )
    ) {
      node.attrs = [
        { name: 'name', value: 'viewport' },
        { name: 'content', value: viewport }
      ]
      hasViewport = true
    }
    if (custom)
      for (const attr of node.attrs ?? []) {
        if (
          !['src', 'href', 'poster'].includes(attr.name)
          || attr.value.startsWith('#')
          || attr.value.startsWith('data:')
        )
          continue
        if (/^(\w+:|\/\/)/.test(attr.value))
          throw Error('External mp-agentos asset: ' + attr.value)
        if (!attr.value.startsWith('/')) {
          const file = resolve(dirname(entry), attr.value)
          if (!inside(root, file))
            throw Error('Asset outside project: ' + attr.value)
          attr.value = '/' + normalizePath(relative(root, file))
        }
      }
  })
  return serialize(doc).replace(
    '<head>',
    `<head><meta charset="utf-8">${hasViewport ? '' : '<meta name="viewport" content="' + viewport + '">'}`
  )
}

async function validateWeb(dir) {
  const check = async (value, base = dir) => {
    if (!value || /^(data:|#)/i.test(value)) return
    if (/^(\/|[a-z]+:)|\\|%2[ef]/i.test(value))
      throw Error('Invalid mp-agentos asset: ' + value)
    const path = resolve(base, decodeURIComponent(value.split(/[?#]/)[0]))
    if (!inside(dir, path) || !(await stat(path)).isFile())
      throw Error('Missing mp-agentos asset: ' + value)
  }
  const tasks = []
  // Vite leaves unresolved URLs in CSS unchanged (including remote font
  // sources). Check the final output relative to each stylesheet.
  const checkStyle = (code, filename) => {
    const result = transform({ filename, code, analyzeDependencies: true })
    for (const dep of result.dependencies)
      tasks.push(check(dep.url, dirname(filename)))
  }
  const index = resolve(dir, 'index.html')
  const raw = await readFile(index, 'utf8')
  for (const file of await readdir(dir, { recursive: true })) {
    if (file.endsWith('.css')) {
      const path = resolve(dir, file)
      checkStyle(await readFile(path), path)
    }
  }
  walk(parse(raw), (node) => {
    if (node.tagName === 'style')
      checkStyle(
        Buffer.from(node.childNodes.map((n) => n.value).join('')),
        index
      )
    for (const a of node.attrs ?? []) {
      if (['src', 'poster', 'href'].includes(a.name)) tasks.push(check(a.value))
      if (a.name === 'style')
        checkStyle(Buffer.from('a{' + a.value + '}'), index)
      if (a.name === 'srcset') {
        // A data URL can itself contain commas.
        let rest = a.value.trim()
        while (rest) {
          const [url] = rest.match(/^\S+/)
          tasks.push(check(url.replace(/,+$/, '')))
          rest = rest.slice(url.length).trimStart()
          if (!url.endsWith(','))
            rest = rest.replace(/^[^,]*(?:,|$)/, '').trimStart()
        }
      }
    }
  })
  await Promise.all(tasks)
}

export async function toolBundle(entry, manifest) {
  const { outputFiles } = await bundle({
    entryPoints: [entry],
    platform: 'neutral',
    define: { __VITUL_QUICKJS__: 'true' },
    mainFields: ['module', 'main'],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    write: false,
    minify: true,
    legalComments: 'inline',
    charset: 'utf8',
    logLevel: 'silent',
    plugins: [
      {
        name: 'mp-agentos-sources',
        setup(builder) {
          builder.onResolve(
            { filter: /^@litevar\/vitul-mp\/wechat(?:\/|$)/ },
            () => {
              throw Error('WeChat imports are unavailable on mp-agentos')
            }
          )
          builder.onLoad({ filter: /.*/ }, async ({ path }) => {
            if (
              normalizePath(path).includes('/node_modules/')
              || inside(sdk, path)
            )
              return
            if (!inside(root, path) || (await realpath(path)) !== path)
              throw Error('Invalid tool import: ' + path)
          })
        }
      }
    ]
  })
  if (outputFiles.length !== 1) throw Error('Expected a single OpenTool IIFE')
  const js = outputFiles[0].text
  const chat = manifest?.permissions.includes('modelkit') ?? false
  await execute(js, undefined, undefined, {
    chat,
    tool: !chat || !!manifest.opentool.schema
  })
  return js
}

export async function run(options) {
  if (options.manifest?.platform !== 'mp-agentos') {
    throw Error('Expected manifest platform mp-agentos')
  }
  const { config, mode, out } = options
  const dev = mode === 'dev'
  const entry = config.frontend.entry
  const getHtml = () => html(entry)
  const vite = {
    root,
    configFile: false,
    define: { __VITUL_QUICKJS__: 'false' },
    envDir: false,
    envPrefix: [],
    publicDir: false,
    base: dev ? '/' : './',
    clearScreen: false,
    cacheDir: resolve(out, 'cache'),
    resolve: { dedupe: ['react', 'react-dom'] },
    plugins: [
      {
        name: 'vitul-mp:agentos',
        enforce: 'pre',
        resolveId(source, importer) {
          if (source === htmlFile) return htmlFile
          if (/^@litevar\/vitul-mp\/wechat(?:\/|$)/.test(source))
            throw Error('WeChat imports are unavailable on mp-agentos')
          // Only the conventional Vitul transport module is substituted.
          if (
            importer
            && source.startsWith('.')
            && resolve(dirname(importer), source).replace(/\.ts$/, '')
              === resolve('src/opentool')
          )
            return bridge
        },
        async load(id) {
          if (id === htmlFile) return getHtml()
          const file = id.split('?')[0]
          if (
            !isAbsolute(file)
            || normalizePath(file).includes('/node_modules/')
            || inside(sdk, file)
            || inside(out, file)
          )
            return
          const canonical = await realpath(file).catch(() => null)
          // Vite also resolves virtual modules such as /@react-refresh.
          if (!canonical) return
          if (
            !inside(root, canonical)
            || normalizePath(canonical) !== normalizePath(file)
          )
            throw Error('Invalid mp-agentos project import: ' + file)
          if (
            file === resolve(config.opentool?.entry ?? '')
            || /(?:^|\/)\.env(?:\.|$)|\.(?:pem|key|p12|pfx|exe|dylib|dll|so|node|sh)$/i.test(
              normalizePath(file)
            )
          )
            throw Error('Private file imported into UI: ' + file)
        }
      },
      react()
    ],
    build: {
      outDir: resolve(out, 'web'),
      emptyOutDir: false,
      sourcemap: false,
      copyPublicDir: false,
      target: ['safari15', 'chrome96'],
      rolldownOptions: { input: htmlFile }
    }
  }
  if (dev) {
    const { preview } = await import('./preview.mjs')
    return preview(vite, options, getHtml)
  }
  await build(vite)
  await validateWeb(vite.build.outDir)
  if (config.opentool) {
    const js = await toolBundle(config.opentool.entry, options.manifest)
    await mkdir(resolve(out, 'opentool'))
    await writeFile(resolve(out, 'opentool/opentool.js'), js)
  }
}
