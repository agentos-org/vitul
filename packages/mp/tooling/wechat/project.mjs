import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { dirname, join, resolve, sep, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  lstat,
  mkdir,
  mkdtemp,
  realpath,
  readFile,
  rename,
  rm,
  writeFile
} from 'node:fs/promises'
import { routes } from './routes.mjs'
import { build } from 'esbuild'
import { existsSync } from 'node:fs'

const require = createRequire(import.meta.url)
const here = dirname(fileURLToPath(import.meta.url))
const sdk = resolve(here, '../../src')
const json = (value) => JSON.stringify(value, null, 2) + '\n'

// Source checkouts use the pinned Taro plugins. npm packages contain their
// fixed templates and runtime modules, without the Taro build service.
const source = existsSync(join(here, '../../scripts/wechat-templates.mjs'))
const { page, files: templates } = source
  ? (await import('../../scripts/wechat-templates.mjs')).default
  : require('./prebuilt/templates.json')
const framework = source
  ? '@tarojs/plugin-framework-react/dist/runtime'
  : './prebuilt/react.js'
const platform = source
  ? '@tarojs/plugin-platform-weapp/dist/runtime'
  : './prebuilt/platform.js'

function relative(from, to) {
  const name = posix.relative(posix.dirname(from), to)
  return name.startsWith('.') ? name : './' + name
}

const shared = [
  'react',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  '@litevar/vitul-mp',
  '@litevar/vitul-mp/wechat',
  '@litevar/vitul-mp/wechat/react'
]
function mainEntry(app, groups, browser) {
  const common =
    groups.length === 1
      ? ''
      : 'export const shared = {'
        + shared.map((name) => `${json(name)}:require(${json(name)})`).join(',')
        + '}'
  if (browser) {
    const pages = groups.flatMap((group) =>
      group.pages.map(({ full, title }) => ({
        path: full,
        title: title ?? app.window.navigationBarTitleText,
        root: group.root
      }))
    )
    return `
      import { start } from './simulator.tsx'
      ${common}
      start(${json(pages)},screens,${json(app.tabBar ?? null)})
    `
  }
  return `
 import React from 'react'
 import ReactDOM from '@tarojs/react'
 import {createReactApp} from ${JSON.stringify(framework)}
 import {createRecursiveComponentConfig,window} from '@tarojs/runtime'
 import {register} from './native.mjs'
 ${common}
 const config=window.__taroAppConfig=${JSON.stringify(app)}
 class Root extends React.Component {render(){return this.props.children}}
 export function launch(){ App(createReactApp(Root, React, ReactDOM, config)) }
 export function page(path, Screen = screens[path]){ register(path,Screen) }
 export function component(){ Component(createRecursiveComponentConfig(undefined,false)) }
 `
}

async function bundle(root, config, group, startup, browser) {
  const sub = group.root
  const contents = [
    !sub
      && (browser
        ? "import './mock.ts'"
        : 'import ' + JSON.stringify(platform)),
    !sub
      && config.opentool
      && 'import ' + JSON.stringify(resolve(root, config.opentool.entry)),
    ...group.pages.map(
      ({ entry }, i) =>
        `import Page${i} from ${JSON.stringify(resolve(root, entry))}`
    ),
    `const screens = {${group.pages.map(({ full }, i) => `[${JSON.stringify(full)}]:Page${i}`).join(',')}}`,
    sub ? 'export {screens}' : startup
  ]
    .filter(Boolean)
    .join('\n')
  const result = await build({
    absWorkingDir: root,
    stdin: {
      contents,
      resolveDir: here,
      loader: 'tsx',
      sourcefile: 'vitul-wechat.tsx'
    },
    outfile: 'runtime.js',
    write: false,
    metafile: true,
    bundle: true,
    minify: true,
    platform: 'neutral',
    conditions: ['mp-wechat', 'module'],
    banner: browser
      ? {}
      : {
          js: "var __vitulGlobal = typeof globalThis === 'object' ? globalThis : (typeof global === 'object' ? global : {});"
        },
    mainFields: ['main:mini', 'module', 'main'],
    format: browser ? 'esm' : 'cjs',
    loader: {
      '.png': 'dataurl',
      '.jpg': 'dataurl',
      '.jpeg': 'dataurl',
      '.gif': 'dataurl',
      '.webp': 'dataurl'
    },
    target: 'es2018',
    jsx: 'automatic',
    tsconfigRaw: { compilerOptions: { jsx: 'react-jsx' } },
    charset: 'utf8',
    logLevel: 'silent',
    legalComments: 'inline',
    define: {
      ...(!browser && { global: '__vitulGlobal' }),
      __VITUL_WECHAT__: JSON.stringify({
        permissions: config.permissions ?? [],
        domains: config.network?.allowedDomains ?? []
      }),
      'process.env.NODE_ENV': '"production"',
      'process.env.TARO_ENV': '"weapp"',
      'process.env.TARO_PLATFORM': '"mini"',
      'process.env.FRAMEWORK': '"react"',
      'process.env.TARO_VERSION': '"4.3.3"',
      'process.env.SUPPORT_TARO_POLYFILL': '"disabled"',
      ENABLE_INNER_HTML: 'false',
      ENABLE_ADJACENT_HTML: 'false',
      ENABLE_SIZE_APIS: 'false',
      ENABLE_TEMPLATE_CONTENT: 'false',
      ENABLE_CLONE_NODE: 'false',
      ENABLE_CONTAINS: 'false',
      ENABLE_MUTATION_OBSERVER: 'false'
    },
    plugins: [
      {
        name: 'vitul-mp:wechat',
        setup(b) {
          // Subpackages own their pages and private dependencies. React,
          // contexts, SDK storage handles and OpenTool stay singletons.
          if (sub) {
            const host = browser
              ? '/screen.js'
              : relative(sub + '/__vitul.js', 'runtime.js')
            b.onResolve(
              { filter: /^(?:react|@litevar\/vitul-mp)(?:\/|$)/ },
              ({ path }) =>
                shared.includes(path)
                  ? { path, namespace: 'vitul-shared' }
                  : undefined
            )
            b.onLoad(
              { filter: /.*/, namespace: 'vitul-shared' },
              ({ path }) => ({
                contents: browser
                  ? `import {shared} from 'vitul:main'; module.exports = shared[${json(path)}]`
                  : `module.exports = require('vitul:main').shared[${json(path)}]`
              })
            )
            b.onResolve(
              { filter: /^vitul:main$/, namespace: 'vitul-shared' },
              () => ({ path: host, external: true })
            )
          }

          // Pin the renderer and every consumer of hooks to the SDK's React.
          b.onResolve(
            { filter: /^react(?:\/jsx(?:-dev)?-runtime)?$/ },
            ({ path }) => ({ path: require.resolve(path) })
          )
          b.onResolve(
            { filter: /^agentos-mobile-sdk-ts(?:\/|$)/ },
            ({ path }) => {
              throw Error('Unsupported mp-wechat import: ' + path)
            }
          )
          b.onResolve(
            { filter: /^@litevar\/vitul-mp(?:\/.*)?$/ },
            ({ path }) => {
              if (
                path !== '@litevar/vitul-mp'
                && !/^@litevar\/vitul-mp\/wechat(?:\/react)?$/.test(path)
              )
                throw Error('Unsupported mp-wechat import: ' + path)
              if (browser && path.endsWith('/react'))
                return { path: join(here, 'components.tsx') }
              return { path: require.resolve(path) }
            }
          )
          b.onResolve({ filter: /^(https?:|\/\/)/ }, () => {
            throw Error('Remote assets are unsupported in mp-wechat')
          })
          b.onLoad({ filter: /.*/ }, async ({ path }) => {
            if (
              path.startsWith(sdk + sep)
              || path.startsWith(here + sep)
              || path.includes(sep + 'node_modules' + sep)
            )
              return
            if (
              !path.startsWith(root + sep)
              || (await realpath(path)) !== path
              || !/[.](?:[cm]?[jt]sx?|json|css|png|jpg|jpeg|gif|webp)$/.test(
                path
              )
              || path.split(sep).some((p) => p.startsWith('.env'))
              || path === join(root, 'vitul.conf.json')
            )
              throw Error('Invalid mp-wechat import: ' + path)
          })
        }
      }
    ]
  })
  const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text
  const css =
    result.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? ''
  const files = Object.keys(result.metafile.inputs)
    .filter((p) => !p.startsWith('vitul-shared:') && p !== 'vitul-wechat.tsx')
    .map((p) => resolve(root, p))
  return { js, css, files }
}

export async function compile(root, options, browser = false) {
  const { config, productName } = options
  const groups = routes(config.frontend)
  const app = {
    pages: groups[0].pages.map((p) => p.path),
    window: {
      navigationBarTitleText: productName,
      navigationBarBackgroundColor: '#fffef9',
      navigationBarTextStyle: 'black'
    }
  }
  if (groups.length > 1)
    app.subPackages = groups
      .slice(1)
      .map(({ root, pages }) => ({ root, pages: pages.map((p) => p.path) }))
  if (config.frontend.tabBar) app.tabBar = config.frontend.tabBar
  const main = mainEntry(app, groups, browser)
  const bundles = await Promise.all(
    groups.map((group) => bundle(root, config, group, main, browser))
  )
  const files = [...new Set(bundles.flatMap((b) => b.files))]
  if (browser) {
    const assets = new Map()
    groups.forEach(({ root }, i) => {
      const base = root ? '/packages/' + root + '/__vitul' : '/screen'
      assets.set(base + '.js', bundles[i].js)
      assets.set(base + '.css', bundles[i].css)
    })
    return { ...bundles[0], files, assets }
  }
  const project = {
    ...templates,
    'runtime.js': bundles[0].js,
    'app.wxss': bundles[0].css,
    'app.json': json(app),
    'app.js': "require('./runtime.js').launch()\n"
  }
  groups.forEach(({ root: pkg, pages }, i) => {
    const base = pkg + '/__vitul'
    if (pkg) {
      project[base + '.js'] = bundles[i].js
      if (bundles[i].css) project[base + '.wxss'] = bundles[i].css
    }
    for (const { full, title } of pages) {
      const screen = pkg
        ? `,require('${relative(full, base + '.js')}').screens['${full}']`
        : ''
      project[full + '.js'] =
        `require('${relative(full, 'runtime.js')}').page('${full}'${screen})\n`
      project[full + '.json'] = json({
        usingComponents: { comp: relative(full, 'comp') },
        navigationBarTitleText: title
      })
      project[full + '.wxml'] = page.replace(
        '__VITUL_BASE__',
        relative(full, 'base.wxml')
      )
      if (pkg && bundles[i].css)
        project[full + '.wxss'] =
          `@import "${relative(full, base + '.wxss')}";\n`
    }
  })
  return {
    files,
    project,
    settings: json({
      compileType: 'miniprogram',
      projectname: productName,
      miniprogramRoot: 'miniprogram/',
      appid: config.appId ?? 'touristappid',
      setting: { urlCheck: true, es6: true, minified: true }
    })
  }
}

async function safeDirectory(path) {
  const info = await existing(path)
  if (info && !info.isDirectory())
    throw Error('Unsafe mp-wechat output path: ' + path)
  if (!info) await mkdir(path)
}

const inventory = '.vitul-files.json'
const digest = (data) => createHash('sha256').update(data).digest('hex')
async function existing(path) {
  return lstat(path).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
}

// A removed page can otherwise ship in the next build. Only retire files
// recorded by the previous build that still match their generated contents.
async function outdated(destination, project) {
  const file = join(destination, inventory)
  if (!(await existing(file))?.isFile()) return []
  const previous = JSON.parse(await readFile(file, 'utf8'))
  const current = new Set(
    Object.keys(project).map((name) => name.toLowerCase())
  )
  const stale = []
  for (const [name, hash] of Object.entries(previous)) {
    if (
      current.has(name.toLowerCase())
      || !/^(?:[\w-]+\/)*[\w-]+\.(?:js|wxss|wxml|json|wxs)$/.test(name)
    )
      continue
    let path = join(destination, 'miniprogram')
    const parts = name.split('/')
    const leaf = parts.pop()
    for (const dir of parts) {
      path = join(path, dir)
      const info = await existing(path)
      if (info && !info.isDirectory())
        throw Error('Unsafe mp-wechat output path: ' + path)
    }
    path = join(path, leaf)
    if (
      (await existing(path))?.isFile()
      && digest(await readFile(path)) === hash
    )
      stale.push(path)
  }
  return stale
}

// Stage the complete build before replacing files. Never empty the user's
// directory or touch project.private.config.json created by DevTools.
export async function publish(root, build) {
  const destination = join(root, 'dist-mp-wechat')
  const stage = await mkdtemp(join(root, '.vitul-mp-wechat-'))
  try {
    const assets = Object.entries(build.project).map(([name, data]) => [
      'miniprogram/' + name,
      data
    ])
    assets.push(['project.config.json', build.settings])
    const hashes = Object.entries(build.project).map(([name, data]) => [
      name,
      digest(data)
    ])
    assets.push([inventory, json(Object.fromEntries(hashes))])
    for (const [name, data] of assets) {
      const output = join(stage, name)
      await mkdir(dirname(output), { recursive: true })
      await writeFile(output, data)
    }
    const dirs = new Set([''])
    for (const [name] of assets) {
      const parts = name.split('/').slice(0, -1)
      for (let i = 1; i <= parts.length; i++)
        dirs.add(parts.slice(0, i).join('/'))
    }
    for (const dir of dirs) await safeDirectory(join(destination, dir))
    for (const [name] of assets) {
      const info = await existing(join(destination, name))
      if (info && !info.isFile())
        throw Error('Unsafe mp-wechat output file: ' + name)
    }
    const stale = await outdated(destination, build.project)
    for (const [name] of assets)
      await rename(join(stage, name), join(destination, name))
    for (const path of stale) await rm(path)
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
  console.log('WeChat project  ' + destination)
}
