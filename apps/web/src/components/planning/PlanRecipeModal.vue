<script setup lang="ts">
defineOptions({ name: 'PlanRecipeModal' })

import { CalendarPlus, Check, Minus, Moon, Plus, Sun, Users } from '@lucide/vue'
import { addCivilDays, parisCivilDate } from '@quisera/shared/dates'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import Button from '@/components/ui/Button.vue'
import ModalDialog from '@/components/ui/ModalDialog.vue'
import { useToast } from '@/components/ui/toast'
import { queryKeys } from '@/lib/query'
import { savePlanningSlot } from '@/planning/api'
import { useHouseholdDefaultServings } from '@/recipes/useRecipeServings'

const open = defineModel<boolean>('open', { required: true })

const props = defineProps<{
  recipeId: string
  recipeTitle: string
}>()

const queryClient = useQueryClient()
const toast = useToast()
const defaultServings = useHouseholdDefaultServings()

const today = parisCivilDate(new Date())
const selectedDate = ref(today)
const selectedPeriod = ref<'lunch' | 'dinner'>('dinner')
const servings = ref(defaultServings.value)
const notes = ref('')

watch(open, (isOpen) => {
  if (isOpen) {
    selectedDate.value = today
    selectedPeriod.value = 'dinner'
    servings.value = defaultServings.value
    notes.value = ''
  }
})

function stepServings(delta: 1 | -1) {
  servings.value = Math.max(1, Math.min(24, servings.value + delta))
}

const quickDays = computed(() =>
  Array.from({ length: 7 }, (_, offset) => {
    const date = addCivilDays(today, offset)
    const label =
      offset === 0
        ? 'Aujourd’hui'
        : offset === 1
          ? 'Demain'
          : new Intl.DateTimeFormat('fr-FR', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              timeZone: 'Europe/Paris',
            }).format(new Date(`${date}T12:00:00`))
    return { date, label }
  }),
)

const planMutation = useMutation({
  mutationFn: () =>
    savePlanningSlot({
      date: selectedDate.value,
      period: selectedPeriod.value,
      category: 'home',
      recipeId: props.recipeId,
      servings: servings.value,
      notes: notes.value.trim() || null,
    }),
  onSuccess: async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.planningAll })
    const dayLabel = new Intl.DateTimeFormat('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Europe/Paris',
    }).format(new Date(`${selectedDate.value}T12:00:00`))
    const periodLabel = selectedPeriod.value === 'lunch' ? 'déjeuner' : 'dîner'
    toast.success(
      `« ${props.recipeTitle} » planifiée (${dayLabel}, ${periodLabel}, ${servings.value} pers.).`,
    )
    open.value = false
  },
  onError: (cause) => {
    toast.error(cause instanceof Error ? cause.message : 'Impossible de planifier cette recette.')
  },
})
</script>

<template>
  <ModalDialog
    v-model:open="open"
    title="Ajouter au planning"
    :badge="recipeTitle"
    close-label="Fermer la planification"
  >
    <form class="plan-modal" @submit.prevent="planMutation.mutate()">
      <div class="plan-modal__section">
        <span class="plan-modal__label">Quel jour ?</span>
        <div class="plan-modal__days" role="group" aria-label="Choisir un jour rapide">
          <button
            v-for="day in quickDays"
            :key="day.date"
            type="button"
            class="plan-modal__day-chip"
            :class="{ 'is-active': selectedDate === day.date }"
            :aria-pressed="selectedDate === day.date"
            @click="selectedDate = day.date"
          >
            {{ day.label }}
          </button>
        </div>
        <label class="plan-modal__date-field" for="plan-recipe-date">
          <span>Ou choisir une autre date</span>
          <input id="plan-recipe-date" v-model="selectedDate" type="date" required />
        </label>
      </div>

      <div class="plan-modal__section">
        <span class="plan-modal__label">Quel repas ?</span>
        <div class="plan-modal__periods" role="group" aria-label="Choisir le créneau">
          <button
            type="button"
            class="plan-modal__period-btn"
            :class="{ 'is-active': selectedPeriod === 'lunch' }"
            :aria-pressed="selectedPeriod === 'lunch'"
            @click="selectedPeriod = 'lunch'"
          >
            <Sun :size="16" aria-hidden="true" />
            Déjeuner
          </button>
          <button
            type="button"
            class="plan-modal__period-btn"
            :class="{ 'is-active': selectedPeriod === 'dinner' }"
            :aria-pressed="selectedPeriod === 'dinner'"
            @click="selectedPeriod = 'dinner'"
          >
            <Moon :size="16" aria-hidden="true" />
            Dîner
          </button>
        </div>
      </div>

      <div class="plan-modal__section plan-modal__servings-row">
        <span class="plan-modal__label">
          <Users :size="15" aria-hidden="true" />
          Combien de personnes ?
        </span>
        <div class="plan-modal__stepper" role="group" aria-label="Nombre de personnes">
          <button
            type="button"
            class="plan-modal__step-btn"
            :disabled="servings <= 1"
            aria-label="Retirer une personne"
            @click="stepServings(-1)"
          >
            <Minus :size="14" aria-hidden="true" />
          </button>
          <span class="plan-modal__step-val">{{ servings }} pers.</span>
          <button
            type="button"
            class="plan-modal__step-btn"
            :disabled="servings >= 24"
            aria-label="Ajouter une personne"
            @click="stepServings(1)"
          >
            <Plus :size="14" aria-hidden="true" />
          </button>
        </div>
      </div>

      <label class="plan-modal__section" for="plan-recipe-notes">
        <span class="plan-modal__label">Note facultative</span>
        <input
          id="plan-recipe-notes"
          v-model="notes"
          type="text"
          class="plan-modal__input"
          placeholder="Ex. invités samedi, préparer la veille…"
        />
      </label>

      <div class="plan-modal__actions">
        <Button type="button" variant="ghost" @click="open = false">Annuler</Button>
        <Button type="submit" :loading="planMutation.isPending.value">
          <Check v-if="!planMutation.isPending.value" :size="16" aria-hidden="true" />
          <CalendarPlus v-else :size="16" aria-hidden="true" />
          Enregistrer dans le planning
        </Button>
      </div>
    </form>
  </ModalDialog>
</template>

<style scoped>
.plan-modal {
  display: grid;
  gap: var(--q-space-4);
}

.plan-modal__section {
  display: grid;
  gap: var(--q-space-2);
}

.plan-modal__label {
  color: var(--q-forest);
  font-size: var(--q-type-label);
  font-weight: 700;
}

.plan-modal__days {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-2);
}

.plan-modal__day-chip {
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-weight: 700;
  text-transform: capitalize;
  cursor: pointer;
}

.plan-modal__day-chip:hover {
  background: var(--q-shoot);
}

.plan-modal__day-chip.is-active {
  background: var(--q-forest);
  border-color: var(--q-forest);
  color: var(--q-peach);
}

.plan-modal__date-field {
  display: grid;
  gap: var(--q-space-1);
  color: var(--q-leaf);
  font-size: var(--q-type-metadata);
  font-weight: 700;
}

.plan-modal__date-field input,
.plan-modal__input {
  width: 100%;
  min-height: var(--q-touch-target);
  padding: var(--q-space-2) var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
}

.plan-modal__periods {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--q-space-2);
}

.plan-modal__period-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: var(--q-touch-target);
  border: 1.5px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-body-small);
  font-weight: 800;
  cursor: pointer;
}

.plan-modal__period-btn.is-active {
  background: var(--q-shoot);
  border-color: var(--q-forest);
}

.plan-modal__servings-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--q-space-2);
}

.plan-modal__servings-row .plan-modal__label {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.plan-modal__stepper {
  display: inline-flex;
  align-items: center;
  gap: var(--q-space-2);
  padding: var(--q-space-1);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
}

.plan-modal__step-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--q-touch-target);
  height: var(--q-touch-target);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
  color: var(--q-forest);
  cursor: pointer;
}

.plan-modal__step-btn:hover:not(:disabled) {
  background: var(--q-shoot);
}

.plan-modal__step-btn:disabled {
  border-style: dashed;
  color: var(--q-leaf);
  cursor: not-allowed;
}

.plan-modal__step-val {
  min-width: 4rem;
  text-align: center;
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-body-small);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.plan-modal__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--q-space-2);
  padding-top: var(--q-space-2);
  border-top: 1px solid var(--q-sage);
}
</style>
