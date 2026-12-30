import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import type { ComponentType } from 'react'
import { PageContext, PageState } from '../../src/wechat/page'
import { installRouter } from './mock'
import { navigateBack, switchTab } from '../../src/wechat/navigation'

type Page = { path: string; root: string; title: string }
type Tabs = { list: { pagePath: string; text: string }[] }
type Screens = Record<string, ComponentType>
type Frame = { key: number; path: string; state: PageState; scroll: number }
type Action =
  | 'navigateTo'
  | 'navigateBack'
  | 'redirectTo'
  | 'switchTab'
  | 'reLaunch'

export function start(pages: Page[], screens: Screens, tabs: Tabs | null) {
  const root = createRoot(document.getElementById('app')!)
  const stack: Frame[] = []
  const cached = new Map<string, Frame>()
  const styles = new Map<string, HTMLLinkElement>()
  const isTab = (path: string) => tabs?.list.some((t) => t.pagePath === path)
  let seq = 0
  const current = () => stack[stack.length - 1]
  function render() {
    const top = current()
    const info = pages.find((p) => p.path === top.path)!
    for (const [pkg, link] of styles)
      link.media = pkg === info.root ? 'all' : 'not all'
    const items = new Set([...cached.values(), ...stack])
    flushSync(() =>
      root.render(
        Array.from(items, ({ state, path, key }) => {
          const Screen = screens[path]
          return (
            <div key={key} hidden={top.key !== key} data-page={path}>
              <PageContext.Provider value={state}>
                <Screen />
              </PageContext.Provider>
            </div>
          )
        })
      )
    )
    window.scrollTo(0, top.scroll)
    top.state.show(true)
    top.state.markReady()
    parent.postMessage(
      {
        kind: 'vitul-page',
        title: info.title,
        back: stack.length > 1,
        tabs: isTab(top.path) ? tabs : null,
        path: top.path
      },
      location.origin
    )
  }

  async function load(page: Page) {
    if (!page.root || Object.hasOwn(screens, page.path)) return
    const base = '/packages/' + page.root + '/__vitul'
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.media = 'not all'
    link.href = base + '.css'
    const styled = new Promise<void>((resolve, reject) => {
      link.onload = () => resolve()
      link.onerror = () => reject(Error('subpackage_style_failed'))
      document.head.append(link)
    })
    try {
      const [chunk] = await Promise.all([import(base + '.js'), styled])
      styles.set(page.root, link)
      Object.assign(screens, chunk.screens)
    } catch (error) {
      link.remove()
      throw error
    }
  }

  function hide() {
    const top = current()
    if (!top) return
    top.scroll = window.scrollY
    top.state.show(false)
  }

  async function move(action: Action, url: string, delta: number) {
    if (action === 'navigateBack') {
      if (!Number.isSafeInteger(delta) || delta < 1 || stack.length < 2)
        throw Error('cannot_navigate_back')
      hide()
      stack.splice(Math.max(1, stack.length - delta))
      render()
      return
    }
    if (!url || /^([a-z]+:|\/\/)/i.test(url)) throw Error('invalid_route')
    const dest = new URL(url, location.origin + '/' + (current()?.path ?? ''))
    const path = dest.pathname.slice(1)
    const page = pages.find((p) => p.path === path)
    if (dest.origin !== location.origin || dest.hash || !page)
      throw Error('page_not_found')
    if (
      action === 'switchTab'
        ? !isTab(path) || dest.search
        : action !== 'reLaunch' && isTab(path)
    )
      throw Error('invalid_tab_route')
    if (action === 'navigateTo' && stack.length >= 10)
      throw Error('page_stack_limit')
    if (action === 'switchTab' && current()?.path === path) return
    await load(page)
    hide()
    if (action === 'reLaunch') cached.clear()
    if (action === 'reLaunch' || action === 'switchTab') stack.length = 0
    if (action === 'redirectTo') {
      const previous = stack.pop()
      if (previous) cached.delete(previous.path)
    }
    const next = cached.get(path) ?? {
      key: ++seq,
      path,
      scroll: 0,
      state: new PageState({
        path: '/' + path,
        params: Object.fromEntries(dest.searchParams)
      })
    }
    if (isTab(path)) cached.set(path, next)
    stack.push(next)
    render()
  }
  let pending = move('reLaunch', '/' + pages[0].path, 1)
  installRouter((action, url, delta) => {
    const run = pending.then(() => move(action, url, delta))
    pending = run.catch(() => {})
    return run
  })
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== parent) return
    if (e.data?.kind === 'vitul-back') void navigateBack().catch(() => {})
    if (e.data?.kind === 'vitul-tab') void switchTab('/' + e.data.path)
  })
  document.addEventListener('visibilitychange', () =>
    current()?.state.show(!document.hidden)
  )
}
