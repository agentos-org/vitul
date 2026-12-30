import {
  Children,
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps
} from 'react'
import type * as Native from '../../src/wechat/react'
import {
  navigateTo,
  redirectTo,
  switchTab,
  reLaunch,
  navigateBack
} from '../../src/wechat/navigation'
export {
  useRoute,
  usePageLoad,
  usePageReady,
  usePageShow,
  usePageHide,
  usePageUnload
} from '../../src/wechat/page'

type Props<K extends Exclude<keyof typeof Native, `use${string}`>> =
  ComponentProps<(typeof Native)[K]>
const change = <T,>(value: T) => ({ detail: { value } })

export function View(props: Props<'View'>) {
  return <div {...props} />
}
export function Text(props: Props<'Text'>) {
  return <span {...props} />
}
export function Button(props: Props<'Button'>) {
  return <button type="button" {...props} />
}
export function Input({
  maxlength,
  onInput,
  onConfirm,
  confirmType,
  ...props
}: Props<'Input'>) {
  return (
    <input
      {...props}
      enterKeyHint={confirmType}
      maxLength={maxlength === -1 ? undefined : maxlength}
      onChange={(e) => onInput?.(change(e.currentTarget.value))}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing)
          onConfirm?.(change(e.currentTarget.value))
      }}
    />
  )
}
export function Textarea({
  maxlength,
  onInput,
  onConfirm,
  autoHeight,
  confirmType,
  ...props
}: Props<'Textarea'>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  function resize() {
    if (!autoHeight || !ref.current) return
    ref.current.style.height = 'auto'
    ref.current.style.height = ref.current.scrollHeight + 'px'
  }
  useEffect(resize, [autoHeight, props.value])
  return (
    <textarea
      {...props}
      ref={ref}
      enterKeyHint={confirmType}
      maxLength={maxlength === -1 ? undefined : maxlength}
      onChange={(e) => {
        resize()
        onInput?.(change(e.currentTarget.value))
      }}
      onKeyDown={(e) => {
        if (
          e.key === 'Enter'
          && !e.nativeEvent.isComposing
          && (confirmType || e.metaKey || e.ctrlKey)
          && onConfirm
        ) {
          e.preventDefault()
          onConfirm(change(e.currentTarget.value))
        }
      }}
    />
  )
}
export function Image({
  mode,
  onLoad,
  onError,
  lazyLoad,
  ...props
}: Props<'Image'>) {
  const objectFit =
    mode === 'aspectFit'
      ? 'contain'
      : mode === 'aspectFill'
        ? 'cover'
        : mode === 'center'
          ? 'none'
          : 'fill'
  return (
    <img
      alt=""
      {...props}
      style={{
        objectFit,
        width: mode === 'heightFix' ? 'auto' : undefined,
        height: mode === 'widthFix' ? 'auto' : undefined
      }}
      loading={lazyLoad ? 'lazy' : 'eager'}
      onLoad={(e) =>
        onLoad?.({
          detail: {
            width: e.currentTarget.naturalWidth,
            height: e.currentTarget.naturalHeight
          }
        })
      }
      onError={() => onError?.({ detail: { errMsg: 'image_load_failed' } })}
    />
  )
}
export function ScrollView({
  scrollX,
  scrollY,
  scrollTop,
  scrollLeft,
  onScroll,
  onScrollToUpper,
  onScrollToLower,
  upperThreshold = 50,
  lowerThreshold = 50,
  ...props
}: Props<'ScrollView'>) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (ref.current && scrollTop !== undefined)
      ref.current.scrollTop = scrollTop
  }, [scrollTop])
  useEffect(() => {
    if (ref.current && scrollLeft !== undefined)
      ref.current.scrollLeft = scrollLeft
  }, [scrollLeft])
  return (
    <div
      ref={ref}
      {...props}
      style={{
        overflowX: scrollX ? 'auto' : 'hidden',
        overflowY: scrollY ? 'auto' : 'hidden'
      }}
      onScroll={(e) => {
        const {
          scrollTop,
          scrollLeft,
          scrollWidth,
          scrollHeight,
          clientHeight,
          clientWidth
        } = e.currentTarget
        onScroll?.({
          detail: { scrollTop, scrollLeft, scrollWidth, scrollHeight }
        })
        if (
          (scrollY && scrollTop <= upperThreshold)
          || (scrollX && scrollLeft <= upperThreshold)
        )
          onScrollToUpper?.()
        if (
          (scrollY && scrollHeight - clientHeight - scrollTop <= lowerThreshold)
          || (scrollX
            && scrollWidth - clientWidth - scrollLeft <= lowerThreshold)
        )
          onScrollToLower?.()
      }}
    />
  )
}
export function Switch({ onChange, ...props }: Props<'Switch'>) {
  return (
    <input
      type="checkbox"
      role="switch"
      {...props}
      onChange={(e) => onChange?.(change(e.target.checked))}
    />
  )
}
const RadioName = createContext<string | undefined>(undefined)
export function CheckboxGroup({ onChange, ...props }: Props<'CheckboxGroup'>) {
  return (
    <div
      {...props}
      role="group"
      onChange={(e) => {
        const inputs = e.currentTarget.querySelectorAll<HTMLInputElement>(
          'input[type=checkbox]:checked'
        )
        onChange?.(change(Array.from(inputs, (c) => c.value)))
      }}
    />
  )
}
export function RadioGroup({ onChange, ...props }: Props<'RadioGroup'>) {
  const name = useId()
  return (
    <RadioName.Provider value={name}>
      <div
        {...props}
        role="radiogroup"
        onChange={(e) =>
          onChange?.(change((e.target as HTMLInputElement).value))
        }
      />
    </RadioName.Provider>
  )
}
export function Checkbox({ children, ...props }: Props<'Checkbox'>) {
  return (
    <label>
      <input {...props} type="checkbox" onChange={() => {}} />
      {children}
    </label>
  )
}
export function Radio({ children, ...props }: Props<'Radio'>) {
  return (
    <label>
      <input
        {...props}
        name={useContext(RadioName)}
        type="radio"
        onChange={() => {}}
      />
      {children}
    </label>
  )
}
export function Picker({
  range,
  mode: _,
  children,
  onChange,
  onCancel,
  ...props
}: Props<'Picker'>) {
  const select = (
    <select
      {...props}
      aria-label={typeof children === 'string' ? children : undefined}
      style={
        children
          ? {
              position: 'absolute',
              inset: 0,
              opacity: 0,
              width: '100%',
              cursor: 'pointer'
            }
          : undefined
      }
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel?.()
      }}
      onChange={(e) => onChange?.(change(Number(e.target.value)))}
    >
      {range.map((item, i) => (
        <option key={i} value={i}>
          {item}
        </option>
      ))}
    </select>
  )
  return children ? (
    <div style={{ position: 'relative' }}>
      {children}
      {select}
    </div>
  ) : (
    select
  )
}
export function Slider({
  showValue,
  value,
  min = 0,
  onChange,
  onChanging,
  ...props
}: Props<'Slider'>) {
  const ref = useRef<HTMLInputElement>(null)
  const [current, set] = useState(value ?? min)
  useEffect(() => set(value ?? min), [value, min])
  useEffect(() => {
    const el = ref.current!
    const commit = () => onChange?.(change(el.valueAsNumber))
    el.addEventListener('change', commit)
    return () => el.removeEventListener('change', commit)
  }, [onChange])
  return (
    <>
      <input
        {...props}
        ref={ref}
        type="range"
        min={min}
        value={current}
        onChange={(e) => {
          set(e.target.valueAsNumber)
          onChanging?.(change(e.target.valueAsNumber))
        }}
      />
      {showValue && <output>{current}</output>}
    </>
  )
}
export function Progress({
  percent,
  showInfo,
  strokeWidth = 6,
  activeColor = '#15604b',
  backgroundColor = '#ebebeb',
  ...props
}: Props<'Progress'>) {
  const n = Math.max(0, Math.min(100, percent))
  return (
    <div
      {...props}
      role="progressbar"
      aria-valuenow={n}
      style={{ display: 'flex', alignItems: 'center', gap: 6 }}
    >
      <div style={{ flex: 1, backgroundColor }}>
        <div
          style={{
            width: n + '%',
            height: strokeWidth,
            backgroundColor: activeColor
          }}
        />
      </div>
      {showInfo && n + '%'}
    </div>
  )
}
export function Swiper({
  children,
  current = 0,
  autoplay,
  interval = 5000,
  circular,
  indicatorDots,
  onChange,
  ...props
}: Props<'Swiper'>) {
  const slides = Children.toArray(children)
  const count = slides.length
  const [index, set] = useState(current)
  const start = useRef<number | null>(null)
  const el = useRef<HTMLDivElement>(null)
  useEffect(
    () => set(Math.max(0, Math.min(current, count - 1))),
    [current, count]
  )
  const move = (n: number, source = 'touch') => {
    if (!count) return
    const next = circular
      ? (n + count) % count
      : Math.max(0, Math.min(n, count - 1))
    if (next === index) return
    set(next)
    onChange?.({ detail: { current: next, source } })
  }
  useEffect(() => {
    if (!autoplay || count < 2) return
    const id = setInterval(
      () => {
        if (!el.current?.closest('[hidden]'))
          move((index + 1) % count, 'autoplay')
      },
      Math.max(100, interval)
    )
    return () => clearInterval(id)
  }, [autoplay, interval, index, count, onChange])
  return (
    <div
      {...props}
      ref={el}
      style={{ overflow: 'hidden', position: 'relative', touchAction: 'pan-y' }}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') move(index + 1)
        if (e.key === 'ArrowLeft') move(index - 1)
      }}
      onPointerDown={(e) => {
        start.current = e.clientX
      }}
      onPointerUp={(e) => {
        if (start.current !== null && Math.abs(e.clientX - start.current) > 30)
          move(index + (e.clientX < start.current ? 1 : -1))
        start.current = null
      }}
    >
      {slides.map((slide, i) => (
        <div key={i} hidden={index !== i}>
          {slide}
        </div>
      ))}
      {indicatorDots && (
        <div
          style={{
            position: 'absolute',
            bottom: 4,
            width: '100%',
            textAlign: 'center'
          }}
        >
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={String(i + 1)}
              aria-pressed={index === i}
              style={{ background: 'transparent', border: 0 }}
              onClick={() => move(i)}
            >
              {i === index ? '●' : '○'}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export function SwiperItem(props: Props<'SwiperItem'>) {
  return <div {...props} />
}
export function Navigator({
  openType = 'navigate',
  url = '',
  delta,
  onClick,
  onSuccess,
  onFail,
  ...props
}: Props<'Navigator'>) {
  const go = () => {
    onClick?.()
    const task =
      openType === 'navigateBack'
        ? navigateBack(delta)
        : { navigate: navigateTo, redirect: redirectTo, switchTab, reLaunch }[
            openType
          ](url)
    task.then(onSuccess, (error) =>
      onFail?.({ detail: { errMsg: error.message } })
    )
  }
  return (
    <div
      {...props}
      role="link"
      tabIndex={0}
      style={{ cursor: 'pointer' }}
      onClick={go}
      onKeyDown={(e) => {
        if (e.key === 'Enter') go()
      }}
    />
  )
}
