import type { ComponentType, ReactNode } from 'react'

// Taro's React renderer accepts the platform tags. The browser build maps
// this same import to DOM components with equivalent event detail.
type Props = { className?: string; children?: ReactNode; onClick?: () => void }
type Edit = { detail: { value: string } }
export const View = 'view' as unknown as ComponentType<Props>
export const Text = 'text' as unknown as ComponentType<Props>
export const Button = 'button' as unknown as ComponentType<
  Props & { disabled?: boolean }
>
export const Input = 'input' as unknown as ComponentType<
  Omit<Props, 'children'> & {
    value?: string
    maxlength?: number
    disabled?: boolean
    placeholder?: string
    confirmType?: 'done' | 'send' | 'search' | 'next' | 'go'
    onInput?: (e: Edit) => void
    onConfirm?: (e: Edit) => void
  }
>
