import React from 'react'
import { createPageConfig } from '@tarojs/runtime'
import { PageContext, PageState } from '../../src/wechat/page'

// WeChat reuses the registration object across pushes of the same route.
// Taro's mount/unmount closures and our hook subscriptions belong to the
// instance. Keep them off page.data so they are never sent to the view layer.
export function register(path, Screen) {
  const instances = new WeakMap()
  const config = createPageConfig(Screen, path, { root: { cn: [] } }, {})
  config.onLoad = function (query = {}, done) {
    const params = { ...query }
    for (const key of Object.keys(params)) {
      try {
        params[key] = decodeURIComponent(params[key])
      } catch {
        // Preserve literal '%' and malformed external launch parameters.
      }
    }
    const page = new PageState({ path: '/' + path, params })
    const render = () =>
      React.createElement(
        PageContext.Provider,
        { value: page },
        React.createElement(Screen)
      )
    const instance = createPageConfig(render, path, undefined, {})
    instances.set(this, { page, instance })
    instance.onLoad.call(this, query, done)
  }
  for (const name of ['onReady', 'onShow', 'onHide', 'onUnload']) {
    config[name] = function (...args) {
      const { page, instance } = instances.get(this)
      if (name !== 'onReady') page.show(name === 'onShow')
      instance[name].apply(this, args)
      if (name === 'onReady') page.markReady()
      if (name === 'onUnload') instances.delete(this)
    }
  }
  Page(config)
}
