import { createContext, useContext, useLayoutEffect, useRef } from 'react'

export type Route = { path: string; params: Readonly<Record<string, string>> }

// Each page instance has its own subscription list, including repeated pushes
// of the same route. Hidden tabs remain mounted until reLaunch.
export class PageState {
  visible = false
  ready = false
  readyListeners = new Set<() => void>()
  markReady() {
    if (this.ready) return
    this.ready = true
    for (const listener of this.readyListeners) listener()
    this.readyListeners.clear()
  }
  listeners = new Set<(visible: boolean) => void>()
  constructor(readonly route: Route) {}
  show(visible: boolean) {
    if (this.visible === visible) return
    this.visible = visible
    for (const listener of this.listeners) listener(visible)
  }
}
export const PageContext = createContext<PageState | null>(null)

function usePage() {
  const page = useContext(PageContext)
  if (!page) throw Error('missing_wechat_page')
  return page
}

export function useRoute(): Route {
  return usePage().route
}

function useLifecycle(
  event: 'load' | 'ready' | 'show' | 'hide' | 'unload',
  fn: (route: Route) => void
) {
  const page = usePage()
  const latest = useRef(fn)
  latest.current = fn
  useLayoutEffect(() => {
    const run = () => latest.current(page.route)
    if (event === 'load') {
      run()
      return
    }
    if (event === 'ready') {
      if (page.ready) run()
      else page.readyListeners.add(run)
      return () => {
        page.readyListeners.delete(run)
      }
    }
    if (event === 'unload')
      return () => {
        run()
      }
    const notify = (visible: boolean) => {
      if (visible === (event === 'show')) run()
    }
    page.listeners.add(notify)
    if (page.visible) notify(true)
    return () => {
      page.listeners.delete(notify)
    }
  }, [page, event])
}
type Listener = (route: Route) => void
export function usePageLoad(fn: Listener) {
  useLifecycle('load', fn)
}
export function usePageReady(fn: Listener) {
  useLifecycle('ready', fn)
}
export function usePageShow(fn: Listener) {
  useLifecycle('show', fn)
}
export function usePageHide(fn: Listener) {
  useLifecycle('hide', fn)
}
export function usePageUnload(fn: Listener) {
  useLifecycle('unload', fn)
}
