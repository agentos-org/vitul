import { useEffect, useState, type HTMLAttributes } from 'react'
import { getLayout as layout } from './index'

type Props = HTMLAttributes<HTMLElement>
function part(tag: 'div' | 'header' | 'main' | 'footer', name: string) {
  const Element = tag
  return function Part({ className = '', ...props }: Props) {
    return <Element {...props} className={name + ' ' + className} />
  }
}
export const MiniAppLayout = part('div', 'vm-layout')
export const SafeArea = part('div', 'vm-safe')
export const MiniAppContent = part('main', 'vm-content')
export const MiniAppBottomBar = part('footer', 'vm-bottom')
export function MiniAppHeader({
  title,
  className = '',
  children,
  ...props
}: Props) {
  return (
    <header {...props} className={'vm-header ' + className}>
      {title && <strong>{title}</strong>}
      {children}
    </header>
  )
}

export function useMiniAppLayout() {
  const [state, set] = useState(layout)
  useEffect(() => {
    const update = () => set(layout())
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, { attributes: true })
    const insets = document.getElementById('agentos-insets')
    if (insets) observer.observe(insets, { childList: true })
    window.addEventListener('resize', update)
    update()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])
  return state
}
