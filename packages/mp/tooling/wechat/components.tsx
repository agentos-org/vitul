import type { ComponentProps } from 'react'
import type * as Native from '../../src/wechat/react'

export function View(props: ComponentProps<typeof Native.View>) {
  return <div {...props} />
}
export function Text(props: ComponentProps<typeof Native.Text>) {
  return <span {...props} />
}
export function Button(props: ComponentProps<typeof Native.Button>) {
  return <button type="button" {...props} />
}
export function Input({
  maxlength,
  onInput,
  onConfirm,
  confirmType: _,
  ...props
}: ComponentProps<typeof Native.Input>) {
  return (
    <input
      {...props}
      maxLength={maxlength}
      onChange={(e) => onInput?.({ detail: { value: e.currentTarget.value } })}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing)
          onConfirm?.({ detail: { value: e.currentTarget.value } })
      }}
    />
  )
}
