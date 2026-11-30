<script setup lang="ts">
defineOptions({ name: 'QuiseraModalDialog' })

import { X } from '@lucide/vue'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'

withDefaults(
  defineProps<{
    title: string
    description?: string | null | undefined
    badge?: string | null | undefined
    size?: 'md' | 'lg'
    closeLabel?: string
  }>(),
  {
    description: null,
    badge: null,
    size: 'lg',
    closeLabel: 'Fermer la fenêtre',
  },
)

const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="q-modal-overlay" />
      <DialogContent
        class="q-modal"
        :class="`q-modal--${size}`"
        :aria-describedby="description ? undefined : undefined"
      >
        <header class="q-modal__head">
          <div class="q-modal__head-text">
            <span v-if="badge" class="q-modal__badge">{{ badge }}</span>
            <DialogTitle class="q-modal__title">{{ title }}</DialogTitle>
            <DialogDescription v-if="description" class="q-modal__description">
              {{ description }}
            </DialogDescription>
          </div>
          <DialogClose class="q-modal__close" :aria-label="closeLabel">
            <X :size="20" aria-hidden="true" />
          </DialogClose>
        </header>

        <div class="q-modal__body">
          <slot />
        </div>

        <footer v-if="$slots['footer']" class="q-modal__foot">
          <slot name="footer" />
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
.q-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: calc(var(--q-z-toast) + 5);
  background: color-mix(in srgb, var(--q-forest) 55%, transparent);
}

.q-modal {
  position: fixed;
  top: 50%;
  left: 50%;
  z-index: calc(var(--q-z-toast) + 10);
  display: grid;
  grid-template-rows: auto 1fr auto;
  width: min(54rem, 100vw - 2rem);
  max-height: calc(100vh - 3rem);
  max-height: calc(100dvh - 3rem);
  transform: translate(-50%, -50%);
  overflow: hidden;
  border: 2px solid var(--q-forest);
  border-radius: var(--q-radius-card);
  background: var(--q-peach);
  color: var(--q-forest);
}
.q-modal--md {
  width: min(44rem, 100vw - 2rem);
}
.q-modal__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--q-space-4);
  padding: var(--q-space-4) var(--q-space-6);
  border-bottom: 1px solid var(--q-leaf);
  background: var(--q-sage);
}
.q-modal__head-text {
  min-width: 0;
}
.q-modal__badge {
  display: inline-block;
  margin-bottom: var(--q-space-1);
  padding: 0.15rem 0.5rem;
  border-radius: var(--q-radius-control);
  background: var(--q-forest);
  color: var(--q-peach);
  font-family: var(--q-font-display);
  font-size: var(--q-type-metadata);
  font-weight: 800;
}
.q-modal__title {
  margin: 0;
  font-family: var(--q-font-display);
  font-size: var(--q-type-h3);
  font-weight: 800;
  line-height: var(--q-line-heading);
  text-wrap: balance;
}
.q-modal__description {
  margin: var(--q-space-1) 0 0;
  color: var(--q-leaf);
  font-size: var(--q-type-body-small);
}
.q-modal__close {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--q-touch-target);
  height: var(--q-touch-target);
  border: 0;
  border-radius: var(--q-radius-control);
  background: transparent;
  color: var(--q-forest);
}
.q-modal__close:hover {
  background: var(--q-shoot);
}
.q-modal__close:focus-visible {
  outline: 3px solid var(--q-focus);
  outline-offset: 2px;
}
.q-modal__body {
  display: flex;
  flex-direction: column;
  gap: var(--q-space-4);
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--q-space-6);
}
.q-modal__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--q-space-3);
  padding: var(--q-space-4) var(--q-space-6);
  border-top: 1px solid var(--q-leaf);
  background: var(--q-sage);
}
</style>
