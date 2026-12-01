import { ref } from 'vue'

export type ToastVariant = 'success' | 'error' | 'info'

export interface ToastItem {
  id: number
  message: string
  variant: ToastVariant
}

const toasts = ref<ToastItem[]>([])
let nextToastId = 1

export function useToast() {
  function dismiss(id: number): void {
    toasts.value = toasts.value.filter((item) => item.id !== id)
  }

  function show(message: string, variant: ToastVariant = 'info', durationMs = 4200): number {
    const id = nextToastId++
    toasts.value.push({ id, message, variant })
    if (durationMs > 0 && typeof window !== 'undefined') {
      window.setTimeout(() => {
        dismiss(id)
      }, durationMs)
    }
    return id
  }

  return {
    toasts,
    show,
    success: (message: string, durationMs?: number) => show(message, 'success', durationMs),
    error: (message: string, durationMs?: number) => show(message, 'error', durationMs),
    info: (message: string, durationMs?: number) => show(message, 'info', durationMs),
    dismiss,
  }
}
