import helper from '@tarojs/helper'
import weapp from '@tarojs/plugin-platform-weapp'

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

export default { page, files: templates() }
