<script setup lang="ts">
defineOptions({ name: 'SkeletonBlock' })

withDefaults(
  defineProps<{
    height?: string
    width?: string
    radius?: 'control' | 'card'
  }>(),
  {
    height: '4rem',
    width: '100%',
    radius: 'card',
  },
)
</script>

<template>
  <div
    class="q-skeleton"
    :class="`q-skeleton--${radius}`"
    :style="{ height, width }"
    aria-hidden="true"
  />
</template>

<style scoped>
.q-skeleton {
  background: linear-gradient(90deg, var(--q-peach) 0%, var(--q-sage) 50%, var(--q-peach) 100%);
  background-size: 200% 100%;
  border: 1px solid var(--q-leaf);
  animation: q-skeleton-shimmer 1.6s ease-in-out infinite;
}

.q-skeleton--control {
  border-radius: var(--q-radius-control);
}

.q-skeleton--card {
  border-radius: var(--q-radius-card);
}

@keyframes q-skeleton-shimmer {
  0% {
    background-position: 100% 0;
  }
  100% {
    background-position: -100% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .q-skeleton {
    animation: none;
    background: var(--q-peach);
  }
}
</style>
