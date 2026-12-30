import type { ComponentType, ReactNode } from 'react'
export {
  useRoute,
  usePageLoad,
  usePageReady,
  usePageShow,
  usePageHide,
  usePageUnload,
  type Route
} from './page'

// The Taro renderer accepts platform tags. The browser build substitutes
// DOM components implementing the same props and event.detail shape.
type Props = {
  id?: string
  className?: string
  children?: ReactNode
  onClick?: () => void
}
type Event<T> = (e: { detail: T }) => void
type Change<T> = Event<{ value: T }>
type Control = { disabled?: boolean }
type Edit = Control & {
  value?: string
  maxlength?: number
  placeholder?: string
  confirmType?: 'done' | 'send' | 'search' | 'next' | 'go'
  onInput?: Change<string>
  onConfirm?: Change<string>
}
type Choice = Control & { value: string; checked?: boolean }
type Scroll = {
  scrollTop: number
  scrollLeft: number
  scrollWidth: number
  scrollHeight: number
}
function tag<T = {}, Base = Props>(name: string) {
  return name as unknown as ComponentType<Base & T>
}
function leaf<T>(name: string) {
  return tag<T, Omit<Props, 'children'>>(name)
}
export const View = tag('view')
export const Text = tag('text')
export const Button = tag<Control>('button')
export const Input = leaf<Edit>('input')
export const Textarea = leaf<Edit & { autoHeight?: boolean }>('textarea')
export const Image = leaf<{
  src: string
  mode?:
    | 'scaleToFill'
    | 'aspectFit'
    | 'aspectFill'
    | 'widthFix'
    | 'heightFix'
    | 'center'
  lazyLoad?: boolean
  onLoad?: Event<{ width: number; height: number }>
  onError?: Event<{ errMsg: string }>
}>('image')
export const ScrollView = tag<{
  scrollX?: boolean
  scrollY?: boolean
  scrollTop?: number
  scrollLeft?: number
  upperThreshold?: number
  lowerThreshold?: number
  onScroll?: Event<Scroll>
  onScrollToUpper?: () => void
  onScrollToLower?: () => void
}>('scroll-view')
export const Switch = leaf<
  Control & { checked?: boolean; onChange?: Change<boolean> }
>('switch')
export const Checkbox = tag<Choice>('checkbox')
export const CheckboxGroup = tag<{ onChange?: Change<string[]> }>(
  'checkbox-group'
)
export const Radio = tag<Choice>('radio')
export const RadioGroup = tag<{ onChange?: Change<string> }>('radio-group')
export const Picker = tag<
  Control & {
    mode?: 'selector'
    range: string[]
    value?: number
    onChange?: Change<number>
    onCancel?: () => void
  }
>('picker')
export const Slider = leaf<
  Control & {
    min?: number
    max?: number
    step?: number
    value?: number
    showValue?: boolean
    onChange?: Change<number>
    onChanging?: Change<number>
  }
>('slider')
export const Progress = leaf<{
  percent: number
  showInfo?: boolean
  strokeWidth?: number
  activeColor?: string
  backgroundColor?: string
}>('progress')
export const Swiper = tag<{
  current?: number
  autoplay?: boolean
  interval?: number
  circular?: boolean
  indicatorDots?: boolean
  onChange?: Event<{ current: number; source: string }>
}>('swiper')
export const SwiperItem = tag('swiper-item')
export const Navigator = tag<{
  url?: string
  openType?: 'navigate' | 'redirect' | 'switchTab' | 'reLaunch' | 'navigateBack'
  delta?: number
  onSuccess?: () => void
  onFail?: Event<{ errMsg: string }>
}>('navigator')
