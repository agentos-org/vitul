import { createRequire } from 'node:module'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  lstat,
  mkdir,
  mkdtemp,
  realpath,
  rename,
  rm,
  writeFile
} from 'node:fs/promises'
import { build } from 'esbuild'
import helper from '@tarojs/helper'
import weapp from '@tarojs/plugin-platform-weapp'

const require = createRequire(import.meta.url)
const here = dirname(fileURLToPath(import.meta.url))
const sdk = resolve(here, '../src')
const page = 'pages/index/index'
const json = (value) => JSON.stringify(value, null, 2) + '\n'

// Keep the Taro runtime, component IDs, WXML and WXS helpers on the same
// version. Taro's Weapp plugin provides both the template and its metadata.
function templates() {
  const platform = new weapp.Weapp({ helper }, {}, {})
  platform.modifyTemplate({})
  const { template } = platform
  const base = template.buildTemplate({
    includes: new Set([
      'view',
      'static-view',
      'pure-view',
      'click-view',
      'catch-view',
      'text',
      'static-text',
      'input',
      'button'
    ]),
    exclude: new Set(),
    thirdPartyComponents: new Map(),
    scopedIncludes: new Map(),
    includeAll: false
  })
  return {
    'base.wxml': base,
    'utils.wxs': template.buildXScript(),
    'comp.wxml': template.buildBaseComponentTemplate('.wxml'),
    'comp.json': json({
      component: true,
      styleIsolation: 'apply-shared',
      usingComponents: { comp: './comp' }
    }),
    'comp.js': "require('./runtime.js').component()\n",
    [page + '.wxml']: template.buildPageTemplate('../../base.wxml', {
      content: {},
      path: page
    }),
    [page + '.json']: json({ usingComponents: { comp: '../../comp' } }),
    [page + '.js']: "require('../../runtime.js').page()\n"
  }
}

function appEntry(app) {
  return `
 import React from 'react'
 import ReactDOM from '@tarojs/react'
 import {createReactApp} from '@tarojs/plugin-framework-react/dist/runtime'
 import {createPageConfig,createRecursiveComponentConfig,window} from '@tarojs/runtime'
 const config=window.__taroAppConfig=${JSON.stringify(app)}
 class Root extends React.Component {render(){return this.props.children}}
 export function launch(){ App(createReactApp(Root, React, ReactDOM, config)) }
 export function page(){ Page(createPageConfig(Screen, '${page}', {root:{cn:[]}}, {})) }
 export function component(){ Component(createRecursiveComponentConfig(undefined,false)) }
 `
}

const browserEntry = `
 import {createRoot} from 'react-dom/client'
 createRoot(document.getElementById('app')).render(<Screen/>)
`

export async function compile(root, options, browser = false) {
  const { config, productName } = options
  const app = {
    pages: [page],
    window: {
      navigationBarTitleText: productName,
      navigationBarBackgroundColor: '#fffef9',
      navigationBarTextStyle: 'black'
    }
  }
  const entry = JSON.stringify(resolve(root, config.frontend.entry))
  const tool = config.opentool
    ? 'import ' + JSON.stringify(resolve(root, config.opentool.entry)) + ';'
    : ''
  const contents = [
    browser
      ? "import './mock.ts'"
      : "import '@tarojs/plugin-platform-weapp/dist/runtime'",
    tool,
    'import Screen from ' + entry,
    browser ? browserEntry : appEntry(app)
  ].join('\n')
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
    banner: browser
      ? {}
      : {
          js: "var __vitulGlobal = typeof globalThis === 'object' ? globalThis : (typeof global === 'object' ? global : {});"
        },
    mainFields: ['main:mini', 'module', 'main'],
    format: browser ? 'iife' : 'cjs',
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
        name: 'vitul-mp-wechat',
        setup(b) {
          // Pin the renderer and every consumer of hooks to the SDK's React.
          b.onResolve(
            { filter: /^react(?:\/jsx(?:-dev)?-runtime)?$/ },
            ({ path }) => ({ path: require.resolve(path) })
          )
          b.onResolve(
            { filter: /^@litevar\/vitul-mp-wechat(?:\/.*)?$/ },
            ({ path }) => {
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
              || !/[.](?:[cm]?[jt]sx?|json|css)$/.test(path)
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
  const files = Object.keys(result.metafile.inputs).map((p) => resolve(root, p))
  if (browser) return { js, css, files }
  return {
    files,
    project: {
      ...templates(),
      'runtime.js': js,
      'app.wxss': css,
      'app.json': json(app),
      'app.js': "require('./runtime.js').launch()\n"
    },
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
  const info = await lstat(path).catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (info && !info.isDirectory())
    throw Error('Unsafe mp-wechat output path: ' + path)
  if (!info) await mkdir(path)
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
    for (const [name, data] of assets) {
      const output = join(stage, name)
      await mkdir(dirname(output), { recursive: true })
      await writeFile(output, data)
    }
    for (const dir of [
      '',
      'miniprogram',
      'miniprogram/pages',
      'miniprogram/pages/index'
    ])
      await safeDirectory(join(destination, dir))
    for (const [name] of assets) {
      const info = await lstat(join(destination, name)).catch((e) => {
        if (e.code !== 'ENOENT') throw e
      })
      if (info && !info.isFile())
        throw Error('Unsafe mp-wechat output file: ' + name)
    }
    for (const [name] of assets)
      await rename(join(stage, name), join(destination, name))
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
  console.log('WeChat project  ' + destination)
}
