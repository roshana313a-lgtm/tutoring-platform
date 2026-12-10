<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { CheckCircle2, Info, X, AlertCircle } from 'lucide-vue-next'
import { useToast } from './useToast'

const { t } = useI18n()
const { toasts, dismiss } = useToast()
</script>

<template>
  <Teleport to="body">
    <div v-if="toasts.length > 0" class="toast-stack" aria-live="polite" data-test="toast-stack">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="toast-item"
        :class="`is-${toast.variant}`"
        role="status"
        data-test="toast-item"
      >
        <CheckCircle2 v-if="toast.variant === 'success'" :size="18" class="toast-icon" />
        <AlertCircle v-else-if="toast.variant === 'error'" :size="18" class="toast-icon" />
        <Info v-else :size="18" class="toast-icon" />
        <span class="toast-message">{{ toast.message }}</span>
        <button
          type="button"
          class="toast-close"
          :aria-label="t('common.close')"
          @click="dismiss(toast.id)"
        >
          <X :size="15" />
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  bottom: 24px;
  inset-inline-end: 24px;
  z-index: 90;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: min(380px, calc(100vw - 32px));
}

.toast-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-radius: var(--radius);
  background: var(--card-bg);
  border: 1px solid var(--border);
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.14);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--text);
  animation: toast-in 0.22s ease-out;
}

.toast-item.is-success {
  border-color: rgba(22, 163, 74, 0.45);
  background: #f0fdf4;
  color: #166534;
}

.toast-item.is-error {
  border-color: rgba(185, 28, 28, 0.45);
  background: #fef2f2;
  color: #991b1b;
}

.toast-item.is-info {
  border-color: rgba(31, 111, 92, 0.35);
  background: var(--primary-light);
  color: var(--primary);
}

.toast-icon {
  flex: none;
}

.toast-message {
  flex: 1;
  line-height: 1.5;
}

.toast-close {
  display: grid;
  place-items: center;
  flex: none;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  opacity: 0.7;
  cursor: pointer;
}

.toast-close:hover {
  opacity: 1;
  background: rgba(0, 0, 0, 0.06);
}

@keyframes toast-in {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
