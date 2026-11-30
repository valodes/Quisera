<script setup lang="ts">
defineOptions({ name: 'FrigoView' })

import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Ellipsis,
  GripVertical,
  Minus,
  Plus,
  Refrigerator,
  ScanBarcode,
  Search,
  Snowflake,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import Button from '@/components/ui/Button.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import { useToast } from '@/components/ui/toast'
import {
  addFridgeItem,
  addFridgeItemsBatch,
  deleteFridgeItem,
  getFridgeRecipeMatches,
  listFridgeItems,
  suggestFridgeIngredients,
  updateFridgeItem,
  type FridgeItem,
} from '@/fridge/api'
import {
  addDaysToCivilDate,
  adjustFridgeQuantity,
  expiryUrgency,
  formatExpiryLabel,
  FRIDGE_ZONES,
  groupFridgeItemsByZone,
  todayCivilDate,
  type FridgeZone,
} from '@/fridge/helpers'
import { queryKeys } from '@/lib/query'

const FridgeBarcodeModal = defineAsyncComponent(
  () => import('@/components/fridge/FridgeBarcodeModal.vue'),
)

const EXPRESS_PRESETS: ReadonlyArray<{ label: string; input: string; zone: FridgeZone }> = [
  { label: 'Œufs (6)', input: '6 œufs', zone: 'fridge' },
  { label: 'Tomates', input: '3 tomates', zone: 'fridge' },
  { label: 'Crème fraîche', input: '1 pot de crème fraîche', zone: 'fridge' },
  { label: 'Lait', input: '1 L de lait', zone: 'fridge' },
  { label: 'Beurre', input: '250g de beurre', zone: 'fridge' },
  { label: 'Poulet', input: '300g de poulet', zone: 'fridge' },
  { label: 'Oignons', input: '3 oignons', zone: 'pantry' },
  { label: 'Carottes', input: '4 carottes', zone: 'fridge' },
  { label: 'Citron', input: '2 citrons', zone: 'fridge' },
  { label: 'Fromage râpé', input: '1 sachet de fromage râpé', zone: 'fridge' },
]

const queryClient = useQueryClient()
const toast = useToast()

const quickInput = ref('')
const filterQuery = ref('')
const selectedZone = ref<FridgeZone>('fridge')
const adding = ref(false)
const showSuggestions = ref(false)
const scannerModalOpen = ref(false)
const showExpress = ref(false)
const expandedItemId = ref<string | null>(null)
const draggingItemId = ref<string | null>(null)
const dragOverZone = ref<FridgeZone | null>(null)

const {
  data: itemsData,
  isPending: loading,
  error: queryError,
} = useQuery({
  queryKey: queryKeys.fridgeItems,
  queryFn: ({ signal }) => listFridgeItems(signal),
})

const items = computed(() => itemsData.value ?? [])

const filteredItems = computed(() => {
  const q = filterQuery.value.trim().toLowerCase()
  if (!q) return items.value
  return items.value.filter((item) => item.name.toLowerCase().includes(q))
})

const { data: matchesData } = useQuery({
  queryKey: computed(() => queryKeys.fridgeMatches(false)),
  queryFn: ({ signal }) => getFridgeRecipeMatches({ includeStaples: false, signal }),
  enabled: computed(() => items.value.length > 0),
})

const readyCount = computed(
  () => (matchesData.value?.matches ?? []).filter((m) => m.bucket === 'ready').length,
)
const totalMatchCount = computed(() => matchesData.value?.matches.length ?? 0)
const today = computed(() => todayCivilDate())

const urgentItems = computed(() =>
  items.value.filter((item) => {
    const urgency = expiryUrgency(item.expiresOn, today.value)
    return urgency === 'expired' || urgency === 'urgent'
  }),
)

const groupedByZone = computed(() => groupFridgeItemsByZone(filteredItems.value))

const parsedBatchTokens = computed(() =>
  quickInput.value
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0),
)

const suggestQueryRaw = computed(() => {
  const lastSegment =
    quickInput.value
      .split(/[,;\n]+/)
      .at(-1)
      ?.trim() ?? ''
  const namePart = lastSegment.replace(
    /^\d+(?:[.,]\d+)?\s*(?:[a-zA-ZÀ-ÿ]+\s+)?(?:de\s+|du\s+|des\s+|d['’]\s*)?/i,
    '',
  )
  return namePart.length >= 2 ? namePart : lastSegment
})
const debouncedSuggestQuery = refDebounced(suggestQueryRaw, 150)

const { data: suggestionsData } = useQuery({
  queryKey: computed(() => queryKeys.fridgeSuggest(debouncedSuggestQuery.value)),
  queryFn: ({ signal }) => suggestFridgeIngredients(debouncedSuggestQuery.value, signal),
  enabled: computed(() => debouncedSuggestQuery.value.length >= 2),
  staleTime: 5 * 60_000,
})

const suggestions = computed(() => suggestionsData.value ?? [])

watch(suggestions, (list) => {
  showSuggestions.value = list.length > 0 && quickInput.value.trim().length >= 2
})

function applySuggestion(suggestion: string) {
  const parts = quickInput.value.split(/[,;\n]+/)
  const lastRaw = parts.pop()?.trim() ?? ''
  const prefixMatch =
    /^(\d+(?:[.,]\d+)?\s*(?:[a-zA-ZÀ-ÿ]+\s+)?(?:de\s+|du\s+|des\s+|d['’]\s*)?)/i.exec(lastRaw)
  const completed = prefixMatch ? `${prefixMatch[1]}${suggestion.toLowerCase()}` : suggestion
  parts.push(completed)
  quickInput.value = parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(', ')
  showSuggestions.value = false
  if (parsedBatchTokens.value.length === 1) {
    void submitQuickAdd()
  }
}

async function invalidateFridge() {
  await queryClient.invalidateQueries({ queryKey: queryKeys.fridgeAll })
}

const optimisticUpdateMutation = useMutation({
  mutationFn: async (vars: {
    kind: 'update' | 'delete'
    id: string
    payload?: { quantity?: string | null; zone?: FridgeZone; expiresOn?: string | null }
  }) => {
    if (vars.kind === 'delete') {
      await deleteFridgeItem(vars.id)
    } else if (vars.payload) {
      await updateFridgeItem(vars.id, vars.payload)
    }
  },
  onMutate: async (vars) => {
    await queryClient.cancelQueries({ queryKey: queryKeys.fridgeItems })
    const previous = queryClient.getQueryData<FridgeItem[]>(queryKeys.fridgeItems) ?? []
    const next =
      vars.kind === 'delete'
        ? previous.filter((entry) => entry.id !== vars.id)
        : previous.map((entry) => (entry.id === vars.id ? { ...entry, ...vars.payload } : entry))
    queryClient.setQueryData<FridgeItem[]>(queryKeys.fridgeItems, next)
    return { previous }
  },
  onError: (cause, _vars, context) => {
    if (context?.previous) {
      queryClient.setQueryData(queryKeys.fridgeItems, context.previous)
    }
    toast.error(cause instanceof Error ? cause.message : 'Mise à jour impossible.')
  },
  onSettled: () => {
    void invalidateFridge()
  },
})

async function submitQuickAdd() {
  const tokens = parsedBatchTokens.value
  if (tokens.length === 0 || adding.value) return
  adding.value = true
  showSuggestions.value = false
  const rawBackup = quickInput.value
  quickInput.value = ''

  try {
    if (tokens.length > 1) {
      const res = await addFridgeItemsBatch(tokens, selectedZone.value)
      await invalidateFridge()
      toast.success(`${res.items.length} ingrédients ajoutés au stock.`)
    } else {
      const res = await addFridgeItem({ input: tokens[0]!, zone: selectedZone.value })
      await invalidateFridge()
      if (res.merged) {
        toast.success(
          `« ${res.item.name} » mis à jour (${res.item.quantity ?? ''}${res.item.unit ? ` ${res.item.unit}` : ''}).`,
        )
      }
    }
  } catch (cause) {
    quickInput.value = rawBackup
    toast.error(cause instanceof Error ? cause.message : 'Impossible d’ajouter cet ingrédient.')
  } finally {
    adding.value = false
  }
}

async function quickAddPreset(preset: { label: string; input: string; zone: FridgeZone }) {
  try {
    const res = await addFridgeItem({ input: preset.input, zone: preset.zone })
    await invalidateFridge()
    toast.success(`« ${res.item.name} » ajouté.`)
  } catch (cause) {
    toast.error(cause instanceof Error ? cause.message : 'Ajout impossible.')
  }
}

function stepQuantity(item: FridgeItem, delta: 1 | -1) {
  const nextQty = adjustFridgeQuantity(item.quantity, delta, item.unit)
  const shouldDelete = nextQty === null && delta < 0 && item.quantity !== null
  if (shouldDelete) {
    removeItem(item)
  } else {
    optimisticUpdateMutation.mutate({ kind: 'update', id: item.id, payload: { quantity: nextQty } })
  }
}

function setExpiry(item: FridgeItem, expiresOn: string | null) {
  expandedItemId.value = null
  optimisticUpdateMutation.mutate({ kind: 'update', id: item.id, payload: { expiresOn } })
}

function moveZone(item: FridgeItem, zone: FridgeZone) {
  if (item.zone === zone) return
  optimisticUpdateMutation.mutate({ kind: 'update', id: item.id, payload: { zone } })
}

function removeItem(item: FridgeItem) {
  const snapshot = { ...item }
  optimisticUpdateMutation.mutate({ kind: 'delete', id: item.id })
  toast.success(`« ${snapshot.name} » retiré.`, {
    label: 'Annuler',
    onClick: async () => {
      try {
        await addFridgeItem({
          name: snapshot.name,
          quantity: snapshot.quantity,
          unit: snapshot.unit,
          zone: snapshot.zone,
          expiresOn: snapshot.expiresOn,
        })
        await invalidateFridge()
      } catch {
        toast.error('Impossible de restaurer cet ingrédient.')
      }
    },
  })
}

function onDragStart(item: FridgeItem, event: DragEvent) {
  draggingItemId.value = item.id
  event.dataTransfer?.setData('text/plain', item.id)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
  }
}

function onDragOverZone(zone: FridgeZone, event: DragEvent) {
  event.preventDefault()
  dragOverZone.value = zone
}

function onDropOnZone(zone: FridgeZone, event: DragEvent) {
  event.preventDefault()
  const id = event.dataTransfer?.getData('text/plain') || draggingItemId.value
  draggingItemId.value = null
  dragOverZone.value = null
  if (!id) return
  const item = items.value.find((entry) => entry.id === id)
  if (item && item.zone !== zone) {
    void moveZone(item, zone)
  }
}

function onDragEnd() {
  draggingItemId.value = null
  dragOverZone.value = null
}
</script>

<template>
  <section class="frigo-page">
    <header class="frigo-hero">
      <div class="frigo-hero__text">
        <h1>Frigo &amp; placard</h1>
        <p class="frigo-hero__lead">
          Saisissez un ou plusieurs produits séparés par des virgules, scannez un code-barres ou
          glissez vos aliments d’une zone à l’autre.
        </p>
      </div>
      <div class="frigo-hero__actions">
        <RouterLink
          v-if="items.length > 0"
          class="frigo-cta-recipes"
          :to="{ path: '/recettes', query: { frigo: '1' } }"
        >
          <span>
            {{
              readyCount > 0
                ? `${readyCount} prête${readyCount > 1 ? 's' : ''} (${totalMatchCount} au total)`
                : totalMatchCount > 0
                  ? `Voir les ${totalMatchCount} recettes possibles`
                  : 'Voir le catalogue avec mon frigo'
            }}
          </span>
          <ArrowRight :size="16" aria-hidden="true" />
        </RouterLink>
      </div>
    </header>

    <form class="frigo-command" @submit.prevent="submitQuickAdd">
      <div class="frigo-command__top">
        <div class="frigo-command__zones" role="radiogroup" aria-label="Zone de rangement">
          <button
            v-for="zone in FRIDGE_ZONES"
            :key="zone.id"
            type="button"
            class="frigo-zone-pill"
            :class="{ 'is-active': selectedZone === zone.id }"
            :aria-pressed="selectedZone === zone.id"
            @click="selectedZone = zone.id"
          >
            <Refrigerator v-if="zone.id === 'fridge'" :size="15" aria-hidden="true" />
            <UtensilsCrossed v-else-if="zone.id === 'pantry'" :size="15" aria-hidden="true" />
            <Snowflake v-else :size="15" aria-hidden="true" />
            {{ zone.label }}
          </button>
        </div>

        <div class="frigo-command__top-actions">
          <button
            v-if="items.length > 0"
            type="button"
            class="frigo-express-toggle"
            :class="{ 'is-active': showExpress }"
            :aria-expanded="showExpress"
            @click="showExpress = !showExpress"
          >
            <Sparkles :size="15" aria-hidden="true" />
            Ajouts rapides
          </button>
          <button type="button" class="frigo-scan-btn" @click="scannerModalOpen = true">
            <ScanBarcode :size="17" aria-hidden="true" />
            Scanner
          </button>
        </div>
      </div>

      <div class="frigo-command__bar">
        <div class="frigo-command__input-wrap">
          <input
            v-model="quickInput"
            type="text"
            class="frigo-command__input"
            placeholder="Ex. 3 tomates, 6 œufs, 250g de poulet…"
            aria-label="Ajouter un ou plusieurs ingrédients au stock"
            autocomplete="off"
            @focus="showSuggestions = suggestions.length > 0"
          />
          <ul v-if="showSuggestions && suggestions.length" class="frigo-suggestions" role="listbox">
            <li v-for="suggestion in suggestions" :key="suggestion">
              <button
                type="button"
                class="frigo-suggestions__btn"
                @mousedown.prevent="applySuggestion(suggestion)"
              >
                <Plus :size="14" aria-hidden="true" />
                {{ suggestion }}
              </button>
            </li>
          </ul>
        </div>
        <Button type="submit" :loading="adding" :disabled="parsedBatchTokens.length === 0">
          <Plus :size="17" aria-hidden="true" />
          {{ parsedBatchTokens.length > 1 ? `Ajouter (${parsedBatchTokens.length})` : 'Ajouter' }}
        </Button>
      </div>

      <div v-if="parsedBatchTokens.length > 1" class="frigo-batch-preview" aria-live="polite">
        <span class="frigo-batch-preview__label">Ajout en rafale :</span>
        <span v-for="token in parsedBatchTokens" :key="token" class="frigo-batch-chip">
          {{ token }}
        </span>
      </div>

      <div
        v-if="items.length === 0 || showExpress"
        class="frigo-express"
        aria-label="Ajouts express en un clic"
      >
        <span class="frigo-express__label">Express :</span>
        <button
          v-for="preset in EXPRESS_PRESETS"
          :key="preset.label"
          type="button"
          class="frigo-express__chip"
          @click="quickAddPreset(preset)"
        >
          <Plus :size="12" aria-hidden="true" />
          {{ preset.label }}
        </button>
      </div>
    </form>

    <p v-if="queryError" class="frigo-alert" role="alert">
      {{ queryError instanceof Error ? queryError.message : 'Impossible de charger le frigo.' }}
    </p>
    <div
      v-else-if="loading"
      class="frigo-zones-grid"
      role="status"
      aria-label="Chargement du stock"
    >
      <SkeletonBlock height="12rem" />
      <SkeletonBlock height="12rem" />
      <SkeletonBlock height="12rem" />
    </div>

    <template v-else>
      <section v-if="urgentItems.length" class="frigo-urgent" aria-label="À consommer vite">
        <header class="frigo-urgent__head">
          <AlertTriangle :size="18" aria-hidden="true" />
          <h2>À consommer vite ({{ urgentItems.length }})</h2>
        </header>
        <div class="frigo-urgent__chips">
          <span
            v-for="item in urgentItems"
            :key="`urgent-${item.id}`"
            class="frigo-urgent__chip"
            :class="`is-${expiryUrgency(item.expiresOn, today)}`"
          >
            <strong>{{ item.name }}</strong>
            <span>{{ formatExpiryLabel(item.expiresOn, today) }}</span>
          </span>
        </div>
      </section>

      <div v-if="items.length > 6" class="frigo-filter">
        <Search :size="16" aria-hidden="true" />
        <input
          v-model="filterQuery"
          type="search"
          placeholder="Filtrer dans mon stock…"
          aria-label="Filtrer les produits du stock"
        />
      </div>

      <div v-if="items.length === 0" class="frigo-empty">
        <Refrigerator :size="36" aria-hidden="true" />
        <h2>Votre frigo est encore vide</h2>
        <p>
          Tapez plusieurs ingrédients d’un coup (<em>« 3 tomates, 6 œufs, crème fraîche »</em>),
          cliquez sur un raccourci express ou scannez un produit.
        </p>
      </div>

      <div v-else class="frigo-zones-grid">
        <section
          v-for="zone in FRIDGE_ZONES"
          :key="zone.id"
          class="frigo-zone-card"
          :class="{ 'is-drop-target': dragOverZone === zone.id }"
          :aria-label="zone.label"
          @dragover="onDragOverZone(zone.id, $event)"
          @dragleave="dragOverZone = dragOverZone === zone.id ? null : dragOverZone"
          @drop="onDropOnZone(zone.id, $event)"
        >
          <header class="frigo-zone-card__head">
            <h2>
              <Refrigerator v-if="zone.id === 'fridge'" :size="18" aria-hidden="true" />
              <UtensilsCrossed v-else-if="zone.id === 'pantry'" :size="18" aria-hidden="true" />
              <Snowflake v-else :size="18" aria-hidden="true" />
              {{ zone.label }}
            </h2>
            <span class="frigo-zone-card__count">{{ groupedByZone[zone.id].length }}</span>
          </header>

          <p v-if="groupedByZone[zone.id].length === 0" class="frigo-zone-card__empty">
            {{
              dragOverZone === zone.id
                ? `Déposer ici (${zone.label})`
                : `Aucun produit dans ${zone.label.toLowerCase()}.`
            }}
          </p>

          <TransitionGroup v-else name="frigo-list" tag="ul" class="frigo-list">
            <li
              v-for="item in groupedByZone[zone.id]"
              :key="item.id"
              class="frigo-item"
              :class="{
                'is-dragging': draggingItemId === item.id,
                [`is-dlc-${expiryUrgency(item.expiresOn, today)}`]: Boolean(item.expiresOn),
              }"
              draggable="true"
              @dragstart="onDragStart(item, $event)"
              @dragend="onDragEnd"
            >
              <div class="frigo-item__main">
                <div class="frigo-item__title">
                  <GripVertical :size="14" class="frigo-item__grip" aria-hidden="true" />
                  <strong>{{ item.name }}</strong>
                  <span
                    v-if="item.expiresOn"
                    class="frigo-dlc-badge"
                    :class="`is-${expiryUrgency(item.expiresOn, today)}`"
                  >
                    {{ formatExpiryLabel(item.expiresOn, today) }}
                  </span>
                </div>
                <div class="frigo-item__qty">
                  <button
                    type="button"
                    class="frigo-icon-btn"
                    :aria-label="`Diminuer la quantité de ${item.name}`"
                    @click="stepQuantity(item, -1)"
                  >
                    <Minus :size="13" aria-hidden="true" />
                  </button>
                  <span class="frigo-item__qty-val">
                    {{
                      item.quantity
                        ? `${item.quantity}${item.unit ? ` ${item.unit}` : ''}`
                        : 'En stock'
                    }}
                  </span>
                  <button
                    type="button"
                    class="frigo-icon-btn"
                    :aria-label="`Augmenter la quantité de ${item.name}`"
                    @click="stepQuantity(item, 1)"
                  >
                    <Plus :size="13" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="frigo-icon-btn"
                    :aria-expanded="expandedItemId === item.id"
                    :aria-label="`Options pour ${item.name}`"
                    @click="expandedItemId = expandedItemId === item.id ? null : item.id"
                  >
                    <Ellipsis :size="14" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div v-if="expandedItemId === item.id" class="frigo-item__drawer">
                <div class="frigo-item__controls">
                  <select
                    class="frigo-zone-select"
                    :value="item.zone"
                    :aria-label="`Zone de ${item.name}`"
                    @change="
                      moveZone(item, ($event.target as HTMLSelectElement).value as FridgeZone)
                    "
                  >
                    <option v-for="z in FRIDGE_ZONES" :key="z.id" :value="z.id">
                      {{ z.label }}
                    </option>
                  </select>
                  <button
                    type="button"
                    class="frigo-icon-btn frigo-icon-btn--danger"
                    :aria-label="`Retirer ${item.name}`"
                    @click="removeItem(item)"
                  >
                    <Trash2 :size="14" aria-hidden="true" />
                  </button>
                </div>
                <div class="frigo-dlc-editor">
                  <CalendarClock :size="13" aria-hidden="true" />
                  <button
                    type="button"
                    class="frigo-dlc-chip"
                    @click="setExpiry(item, addDaysToCivilDate(today, 3))"
                  >
                    +3 j
                  </button>
                  <button
                    type="button"
                    class="frigo-dlc-chip"
                    @click="setExpiry(item, addDaysToCivilDate(today, 7))"
                  >
                    +7 j
                  </button>
                  <input
                    type="date"
                    class="frigo-dlc-input"
                    :value="item.expiresOn ?? ''"
                    :aria-label="`Date limite de consommation pour ${item.name}`"
                    @change="setExpiry(item, ($event.target as HTMLInputElement).value || null)"
                  />
                  <button
                    v-if="item.expiresOn"
                    type="button"
                    class="frigo-dlc-chip frigo-dlc-chip--clear"
                    @click="setExpiry(item, null)"
                  >
                    Retirer
                  </button>
                </div>
              </div>
            </li>
          </TransitionGroup>
        </section>
      </div>
    </template>

    <FridgeBarcodeModal
      v-if="scannerModalOpen"
      v-model:open="scannerModalOpen"
      @added="invalidateFridge"
    />
  </section>
</template>

<style scoped>
.frigo-page {
  display: flex;
  flex-direction: column;
  gap: var(--q-space-6);
}

.frigo-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--q-space-4);
}

.frigo-hero h1 {
  margin: 0;
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-h2);
  line-height: 1.08;
}

.frigo-hero__lead {
  margin: var(--q-space-2) 0 0;
  max-width: 44rem;
  color: var(--q-leaf);
  font-size: var(--q-type-body-small);
}

.frigo-hero__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-2);
}

.frigo-cta-recipes {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-4);
  border-radius: var(--q-radius-control);
  background: var(--q-forest);
  color: var(--q-peach);
  font-family: var(--q-font-display);
  font-size: var(--q-type-button);
  font-weight: 700;
  text-decoration: none;
}

.frigo-cta-recipes:hover {
  background: var(--q-leaf);
}

.frigo-command {
  display: grid;
  gap: var(--q-space-3);
  padding: var(--q-space-4);
  border-radius: var(--q-radius-card);
  background: var(--q-peach);
  border: 1.5px solid var(--q-forest);
}

.frigo-command__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--q-space-2);
}

.frigo-command__zones {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-2);
}

.frigo-zone-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border-radius: var(--q-radius-control);
  border: 1px solid var(--q-leaf);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-weight: 700;
  cursor: pointer;
}

.frigo-zone-pill.is-active {
  background: var(--q-forest);
  color: var(--q-peach);
  border-color: var(--q-forest);
}

.frigo-command__top-actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--q-space-2);
}

.frigo-express-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 700;
  cursor: pointer;
}

.frigo-express-toggle.is-active {
  background: var(--q-forest);
  color: var(--q-peach);
}

.frigo-item__drawer {
  display: grid;
  gap: var(--q-space-2);
  padding-top: var(--q-space-2);
  border-top: 1px dashed var(--q-leaf);
}

.frigo-scan-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border: 1.5px solid var(--q-forest);
  border-radius: var(--q-radius-control);
  background: var(--q-shoot);
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-body-small);
  font-weight: 800;
  cursor: pointer;
  transition: background-color var(--q-duration-fast) var(--q-ease-standard);
}

.frigo-scan-btn:hover {
  background: var(--q-forest);
  color: var(--q-shoot);
}

.frigo-command__bar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-2);
}

.frigo-command__input-wrap {
  position: relative;
  flex: 1;
  min-width: 15rem;
}

.frigo-command__input {
  width: 100%;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border-radius: var(--q-radius-control);
  border: 1.5px solid var(--q-leaf);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-body);
  font-weight: 500;
}

.frigo-command__input::placeholder {
  color: var(--q-leaf);
}

.frigo-suggestions {
  position: absolute;
  top: calc(100% + 0.3rem);
  left: 0;
  right: 0;
  z-index: 20;
  margin: 0;
  padding: 0.3rem;
  list-style: none;
  border-radius: var(--q-radius-control);
  border: 1.5px solid var(--q-forest);
  background: var(--q-peach);
  box-shadow: 0 12px 26px color-mix(in srgb, var(--q-forest) 22%, transparent);
}

.frigo-suggestions__btn {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  padding: 0.5rem 0.65rem;
  border: 0;
  border-radius: var(--q-radius-control);
  background: transparent;
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.frigo-suggestions__btn:hover {
  background: var(--q-shoot);
}

.frigo-batch-preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--q-space-2);
  padding: var(--q-space-2) var(--q-space-3);
  border-radius: var(--q-radius-control);
  background: var(--q-shoot);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 700;
}

.frigo-batch-chip {
  padding: 0.15rem 0.5rem;
  border-radius: var(--q-radius-control);
  background: var(--q-forest);
  color: var(--q-peach);
}

.frigo-express {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--q-space-1);
  padding-top: var(--q-space-2);
  border-top: 1px solid var(--q-sage);
}

.frigo-express__label {
  color: var(--q-leaf);
  font-size: var(--q-type-metadata);
  font-weight: 800;
  margin-right: var(--q-space-1);
}

.frigo-express__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.25rem 0.55rem;
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 700;
  cursor: pointer;
  transition: background-color var(--q-duration-fast) var(--q-ease-standard);
}

.frigo-express__chip:hover {
  background: var(--q-shoot);
}

.frigo-filter {
  display: flex;
  align-items: center;
  gap: var(--q-space-2);
  max-width: 24rem;
  padding: 0 var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
  color: var(--q-forest);
}

.frigo-filter input {
  width: 100%;
  min-height: var(--q-touch-target);
  border: 0;
  background: transparent;
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
}

.frigo-urgent {
  display: flex;
  flex-direction: column;
  gap: var(--q-space-2);
  padding: var(--q-space-3) var(--q-space-4);
  border-radius: var(--q-radius-card);
  background: var(--q-shoot);
  border: 1.5px solid var(--q-terracotta);
}

.frigo-urgent__head {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--q-forest);
}

.frigo-urgent__head h2 {
  margin: 0;
  font-size: var(--q-type-body);
  font-weight: 800;
}

.frigo-urgent__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-2);
}

.frigo-urgent__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.25rem 0.65rem;
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
  border: 1px solid var(--q-terracotta);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
}

.frigo-urgent__chip.is-expired {
  background: var(--q-tomato);
  color: var(--q-peach);
  border-color: var(--q-tomato);
}

.frigo-zones-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18.5rem, 1fr));
  gap: var(--q-space-4);
}

.frigo-zone-card {
  display: flex;
  flex-direction: column;
  gap: var(--q-space-3);
  padding: var(--q-space-4);
  border-radius: var(--q-radius-card);
  background: var(--q-peach);
  border: 1px solid var(--q-leaf);
  transition:
    background-color var(--q-duration-fast) var(--q-ease-standard),
    border-color var(--q-duration-fast) var(--q-ease-standard);
}

.frigo-zone-card.is-drop-target {
  background: var(--q-shoot);
  border-color: var(--q-forest);
}

.frigo-zone-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--q-space-2);
}

.frigo-zone-card__head h2 {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-h4);
}

.frigo-zone-card__count {
  padding: 0.15rem 0.55rem;
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.frigo-zone-card__empty {
  margin: 0;
  color: var(--q-leaf);
  font-size: var(--q-type-body-small);
}

.frigo-list {
  display: flex;
  flex-direction: column;
  gap: var(--q-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.frigo-item {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: var(--q-space-3);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  border: 1px solid var(--q-leaf);
  cursor: grab;
}

.frigo-item.is-dragging {
  opacity: 0.45;
}

.frigo-item.is-dlc-expired {
  border-color: var(--q-tomato);
}

.frigo-item.is-dlc-urgent {
  border-color: var(--q-terracotta);
}

.frigo-item__grip {
  color: var(--q-leaf);
  flex-shrink: 0;
}

@media (pointer: coarse) {
  .frigo-item__grip {
    display: none;
  }
}

.frigo-item__main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--q-space-2);
}

.frigo-item__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  color: var(--q-forest);
  font-size: var(--q-type-body);
}

.frigo-dlc-badge {
  padding: 0.1rem 0.45rem;
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 700;
}

.frigo-dlc-badge.is-urgent {
  background: var(--q-shoot);
  color: var(--q-forest);
}

.frigo-dlc-badge.is-expired {
  background: var(--q-tomato);
  color: var(--q-peach);
}

.frigo-item__qty {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex-shrink: 0;
}

.frigo-item__qty-val {
  min-width: 3.2rem;
  text-align: center;
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.frigo-item__controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
}

.frigo-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--q-touch-target);
  height: var(--q-touch-target);
  border-radius: var(--q-radius-control);
  border: 1px solid var(--q-leaf);
  background: var(--q-peach);
  color: var(--q-forest);
  cursor: pointer;
}

.frigo-icon-btn:hover {
  background: var(--q-shoot);
}

.frigo-icon-btn--danger {
  border-color: var(--q-tomato);
  color: var(--q-forest);
}

.frigo-mini-btn,
.frigo-zone-select {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem 0.5rem;
  border-radius: var(--q-radius-control);
  border: 1px solid var(--q-leaf);
  background: var(--q-peach);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 700;
  cursor: pointer;
}

.frigo-dlc-editor {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  padding-top: 0.35rem;
  border-top: 1px dashed var(--q-leaf);
}

.frigo-dlc-chip {
  padding: 0.25rem 0.55rem;
  border-radius: var(--q-radius-control);
  border: 1px solid var(--q-forest);
  background: var(--q-shoot);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 700;
  cursor: pointer;
}

.frigo-dlc-chip--clear {
  background: var(--q-peach);
  border-color: var(--q-terracotta);
  color: var(--q-forest);
}

.frigo-dlc-input {
  padding: 0.2rem 0.45rem;
  border-radius: var(--q-radius-control);
  border: 1px solid var(--q-leaf);
  background: var(--q-peach);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
}

.frigo-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--q-space-2);
  padding: var(--q-space-8) var(--q-space-4);
  border-radius: var(--q-radius-card);
  border: 1px dashed var(--q-leaf);
  background: var(--q-peach);
  color: var(--q-forest);
  text-align: center;
}

.frigo-empty h2,
.frigo-empty p {
  margin: 0;
}

.frigo-state {
  color: var(--q-leaf);
  font-weight: 600;
}

.frigo-alert {
  padding: var(--q-space-3);
  border-radius: var(--q-radius-control);
  border: 1px solid var(--q-tomato);
  background: var(--q-peach);
  color: var(--q-forest);
  font-weight: 700;
}

.frigo-list-move,
.frigo-list-enter-active,
.frigo-list-leave-active {
  transition:
    transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1),
    opacity 180ms ease;
}

.frigo-list-enter-from,
.frigo-list-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (prefers-reduced-motion: reduce) {
  .frigo-list-move,
  .frigo-list-enter-active,
  .frigo-list-leave-active {
    transition: none;
  }
}
</style>
