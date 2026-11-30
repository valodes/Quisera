import { readonly, ref } from 'vue'

export type ToastVariant = 'success' | 'error'

export type ToastAction = {
  label: string
  onClick: () => void | Promise<void>
}

export type ToastItem = {
  id: number
  variant: ToastVariant
  message: string
  action?: ToastAction
}

const items = ref<ToastItem[]>([])
let nextId = 1
const timers = new Map<number, number>()

export function dismissToast(id: number) {
  const timer = timers.get(id)
  if (timer !== undefined) {
    window.clearTimeout(timer)
    timers.delete(id)
  }
  items.value = items.value.filter((item) => item.id !== id)
}

export function pushToast(
  message: string,
  variant: ToastVariant = 'success',
  durationMs = variant === 'error' ? 6000 : 3500,
  action?: ToastAction,
) {
  const id = nextId
  nextId += 1
  const nextItem: ToastItem = action ? { id, variant, message, action } : { id, variant, message }
  items.value = [...items.value.slice(-3), nextItem]
  const effectiveDuration = action ? Math.max(durationMs, 6000) : durationMs
  if (typeof window !== 'undefined' && effectiveDuration > 0) {
    const timer = window.setTimeout(() => dismissToast(id), effectiveDuration)
    timers.set(id, timer)
  }
  return id
}

export function useToast() {
  return {
    items: readonly(items),
    success: (message: string, action?: ToastAction) => pushToast(message, 'success', 3500, action),
    error: (message: string, action?: ToastAction) => pushToast(message, 'error', 6000, action),
    dismiss: dismissToast,
  }
}
