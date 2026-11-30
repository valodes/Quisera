<script setup lang="ts">
defineOptions({ name: 'PlanningDayView' })

import {
  BookOpen,
  CalendarDays,
  ChefHat,
  Clock3,
  Flame,
  Moon,
  Package,
  Pencil,
  Plus,
  Sun,
  Trash2,
  Users,
  Utensils,
  X,
} from '@lucide/vue'
import type { PlanningRange } from '@quisera/shared'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import Button from '@/components/ui/Button.vue'
import ScoreBadge from '@/components/ui/ScoreBadge.vue'

type DayData = PlanningRange['days'][number]
type SlotMeal = NonNullable<DayData['lunch']['meal']>
type Period = 'lunch' | 'dinner'

type SlotFormState = {
  category: 'home' | 'quitoque' | 'restaurant'
  recipeId: string
  selectionId: string
  restaurantName: string
  notes: string
}

type HomeRecipeOption = {
  id: string
  title: string
  sourceLabel: string
  totalMinutes: number | null
  caloriesKcal: number | null
  nutriScore: string | null
  carbonScore: string | null
}

type SelectionOption = {
  id: string
  title: string
  isAvailable: boolean
  totalMinutes: number | null
  nutriScore: string | null
  carbonScore: string | null
  nutrition: { caloriesKcal: number | null } | null
}

const props = defineProps<{
  date: string
  todayDate: string
  day: DayData | undefined
  dateLabel: string
  busy: boolean
  homeRecipes: readonly HomeRecipeOption[]
  availableSelections: readonly SelectionOption[]
  cycleIdForDate: (date: string) => string | null
  canUseQuitoque: (date: string, period: Period) => boolean
  formFor: (date: string, period: Period) => SlotFormState
}>()

const emit = defineEmits<{
  saveSlot: [date: string, period: Period]
  clearSlot: [date: string, period: Period]
  openMeal: [date: string, period: Period, meal: SlotMeal]
  openWeek: []
  openMonth: []
  goToday: []
}>()

const editingPeriod = ref<Period | null>(null)

const isToday = computed(() => props.date === props.todayDate)
const isWeekend = computed(() => {
  const dayIndex = new Date(`${props.date}T12:00:00Z`).getUTCDay()
  return dayIndex === 0 || dayIndex === 6
})

const periods = computed(() => {
  const list: Array<{
    id: Period
    label: string
    meal: SlotMeal | null
  }> = [
    { id: 'lunch', label: 'Déjeuner', meal: props.day?.lunch.meal ?? null },
    { id: 'dinner', label: 'Dîner', meal: props.day?.dinner.meal ?? null },
  ]
  return list
})

const plannedCount = computed(() => periods.value.filter((p) => p.meal !== null).length)

const totalMinutes = computed(() => {
  let sum = 0
  let hasAny = false
  for (const period of periods.value) {
    if (period.meal?.totalMinutes) {
      sum += period.meal.totalMinutes
      hasAny = true
    }
  }
  return hasAny ? sum : null
})

const totalCalories = computed(() => {
  let sum = 0
  let hasAny = false
  for (const period of periods.value) {
    if (period.meal?.caloriesKcal) {
      sum += period.meal.caloriesKcal
      hasAny = true
    }
  }
  return hasAny ? sum : null
})

function categoryLabel(category: SlotMeal['category']) {
  if (category === 'quitoque') return 'Quitoque'
  if (category === 'home') return 'Recette maison'
  return 'Restaurant'
}

function toggleEditor(period: Period) {
  editingPeriod.value = editingPeriod.value === period ? null : period
}

function handleSave(period: Period) {
  emit('saveSlot', props.date, period)
  editingPeriod.value = null
}

function cookingLinkFor(meal: SlotMeal) {
  const servingsQuery = meal.servings ? { servings: String(meal.servings) } : {}
  if (meal.category === 'home' && meal.recipeId) {
    return { name: 'cooking', query: { recipe: meal.recipeId, ...servingsQuery } }
  }
  if (meal.category === 'quitoque' && meal.selectionId) {
    const cId = props.cycleIdForDate(props.date)
    if (cId) {
      return {
        name: 'cooking',
        query: { cycle: cId, selection: meal.selectionId, ...servingsQuery },
      }
    }
  }
  return null
}
</script>

<template>
  <section class="day-view" aria-label="Topo de la journée">
    <header class="day-hero">
      <div class="day-hero__identity">
        <div class="day-hero__badges">
          <span v-if="isToday" class="day-badge day-badge--today">Aujourd’hui</span>
          <span v-if="isWeekend" class="day-badge day-badge--weekend">Week-end</span>
          <span v-if="day?.isDeliveryDay" class="day-badge day-badge--delivery">
            <Package :size="13" aria-hidden="true" />
            Livraison Quitoque
          </span>
        </div>
        <h2>{{ dateLabel }}</h2>
      </div>

      <div class="day-hero__actions">
        <button v-if="!isToday" type="button" class="day-nav-btn" @click="emit('goToday')">
          Aujourd’hui
        </button>
        <button type="button" class="day-nav-btn" @click="emit('openWeek')">
          <CalendarDays :size="15" aria-hidden="true" />
          Semaine
        </button>
        <button type="button" class="day-nav-btn" @click="emit('openMonth')">Mois</button>
      </div>
    </header>

    <div class="day-topo" role="region" aria-label="Résumé de la journée">
      <div class="day-topo__stat">
        <Utensils :size="16" aria-hidden="true" />
        <span>
          <strong>{{ plannedCount }} / 2</strong>
          {{ plannedCount > 1 ? 'repas planifiés' : 'repas planifié' }}
        </span>
      </div>
      <div v-if="totalMinutes !== null" class="day-topo__stat">
        <Clock3 :size="16" aria-hidden="true" />
        <span><strong>{{ totalMinutes }} min</strong> en cuisine</span>
      </div>
      <div v-if="totalCalories !== null" class="day-topo__stat">
        <Flame :size="16" aria-hidden="true" />
        <span><strong>{{ totalCalories }} kcal</strong> estimées</span>
      </div>
    </div>

    <div class="day-grid">
      <article
        v-for="slot in periods"
        :key="slot.id"
        class="day-card"
        :class="{
          'day-card--filled': slot.meal !== null,
          'day-card--empty': slot.meal === null,
        }"
      >
        <header class="day-card__head">
          <div class="day-card__period">
            <Sun v-if="slot.id === 'lunch'" :size="18" aria-hidden="true" />
            <Moon v-else :size="18" aria-hidden="true" />
            <h3>{{ slot.label }}</h3>
          </div>
          <span
            v-if="slot.meal"
            class="day-card__source"
            :class="`day-card__source--${slot.meal.category}`"
          >
            {{ categoryLabel(slot.meal.category) }}
          </span>
        </header>

        <template v-if="slot.meal">
          <div v-if="slot.meal.imageUrl ?? slot.meal.thumbnailUrl" class="day-card__media">
            <img
              :src="(slot.meal.imageUrl ?? slot.meal.thumbnailUrl)!"
              :alt="slot.meal.title"
              loading="lazy"
            />
          </div>

          <div class="day-card__body">
            <button
              type="button"
              class="day-card__title-btn"
              @click="emit('openMeal', date, slot.id, slot.meal)"
            >
              {{ slot.meal.title }}
            </button>

            <p v-if="slot.meal.notes" class="day-card__notes">{{ slot.meal.notes }}</p>

            <div
              v-if="
                slot.meal.servings ||
                slot.meal.totalMinutes ||
                slot.meal.caloriesKcal ||
                slot.meal.nutriScore ||
                slot.meal.carbonScore
              "
              class="day-card__metrics"
            >
              <span v-if="slot.meal.servings" class="day-card__metric">
                <Users :size="14" aria-hidden="true" />
                {{ slot.meal.servings }} pers.
              </span>
              <span v-if="slot.meal.totalMinutes" class="day-card__metric">
                <Clock3 :size="14" aria-hidden="true" />
                {{ slot.meal.totalMinutes }} min
              </span>
              <span v-if="slot.meal.caloriesKcal" class="day-card__metric">
                <Flame :size="14" aria-hidden="true" />
                {{ slot.meal.caloriesKcal }} kcal
              </span>
              <ScoreBadge
                v-if="slot.meal.nutriScore"
                kind="nutri"
                :grade="slot.meal.nutriScore"
                compact
              />
              <ScoreBadge
                v-if="slot.meal.carbonScore"
                kind="eco"
                :grade="slot.meal.carbonScore"
                compact
              />
            </div>
          </div>

          <div class="day-card__actions">
            <RouterLink
              v-if="cookingLinkFor(slot.meal)"
              class="day-action-primary"
              :to="cookingLinkFor(slot.meal)!"
            >
              <ChefHat :size="15" aria-hidden="true" />
              Cuisiner
            </RouterLink>
            <button
              type="button"
              class="day-action-btn"
              @click="emit('openMeal', date, slot.id, slot.meal)"
            >
              <BookOpen :size="15" aria-hidden="true" />
              Fiche
            </button>
            <button
              type="button"
              class="day-action-btn"
              :aria-expanded="editingPeriod === slot.id"
              @click="toggleEditor(slot.id)"
            >
              <Pencil :size="15" aria-hidden="true" />
              Modifier
            </button>
            <button
              type="button"
              class="day-action-btn day-action-btn--danger"
              :disabled="busy"
              :aria-label="`Vider le ${slot.label.toLowerCase()}`"
              @click="emit('clearSlot', date, slot.id)"
            >
              <Trash2 :size="15" aria-hidden="true" />
            </button>
          </div>
        </template>

        <div v-else class="day-card__empty">
          <p>Aucun repas prévu pour le {{ slot.label.toLowerCase() }}.</p>
          <Button type="button" variant="secondary" @click="toggleEditor(slot.id)">
            <Plus :size="16" aria-hidden="true" />
            Planifier ce repas
          </Button>
        </div>

        <form
          v-if="editingPeriod === slot.id"
          class="day-editor"
          @submit.prevent="handleSave(slot.id)"
        >
          <div class="day-editor__head">
            <strong>{{ slot.meal ? 'Remplacer le repas' : 'Choisir un repas' }}</strong>
            <button
              type="button"
              class="day-editor__close"
              aria-label="Fermer l’éditeur"
              @click="editingPeriod = null"
            >
              <X :size="15" aria-hidden="true" />
            </button>
          </div>

          <div class="day-editor__fields">
            <select v-model="formFor(date, slot.id).category" aria-label="Type de repas">
              <option value="home">Recette maison</option>
              <option value="quitoque" :disabled="!canUseQuitoque(date, slot.id)">Quitoque</option>
              <option value="restaurant">Restaurant</option>
            </select>

            <select
              v-if="formFor(date, slot.id).category === 'home'"
              v-model="formFor(date, slot.id).recipeId"
              aria-label="Recette maison"
            >
              <option value="">Choisir une recette…</option>
              <option v-for="item in homeRecipes" :key="item.id" :value="item.id">
                {{ item.title }}
              </option>
            </select>

            <select
              v-else-if="formFor(date, slot.id).category === 'quitoque'"
              v-model="formFor(date, slot.id).selectionId"
              aria-label="Recette Quitoque"
            >
              <option value="">Choisir une sélection Quitoque…</option>
              <option v-for="item in availableSelections" :key="item.id" :value="item.id">
                {{ item.title }}
              </option>
            </select>

            <input
              v-else
              v-model="formFor(date, slot.id).restaurantName"
              type="text"
              placeholder="Nom du restaurant ou sortie"
              aria-label="Nom du restaurant"
            />

            <input
              v-model="formFor(date, slot.id).notes"
              type="text"
              placeholder="Note facultative (ex. invités, restes…)"
              aria-label="Note facultative"
            />
          </div>

          <div class="day-editor__actions">
            <Button type="submit" :loading="busy">Enregistrer</Button>
          </div>
        </form>
      </article>
    </div>
  </section>
</template>

<style scoped>
.day-view {
  display: grid;
  gap: var(--q-space-4);
}

.day-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--q-space-3);
  padding: var(--q-space-4) var(--q-space-6);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-card);
  background: var(--q-peach);
}

.day-hero__identity {
  display: grid;
  gap: var(--q-space-2);
}

.day-hero__identity h2 {
  margin: 0;
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-h3);
  font-weight: 800;
  text-transform: capitalize;
  line-height: 1.1;
}

.day-hero__badges {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-2);
}

.day-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.55rem;
  border-radius: var(--q-radius-control);
  font-size: var(--q-type-metadata);
  font-weight: 800;
}

.day-badge--today {
  background: var(--q-forest);
  color: var(--q-peach);
}

.day-badge--weekend {
  background: var(--q-shoot);
  color: var(--q-forest);
}

.day-badge--delivery {
  background: var(--q-terracotta);
  color: var(--q-peach);
}

.day-hero__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-2);
}

.day-nav-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-body-small);
  font-weight: 700;
  cursor: pointer;
}

.day-nav-btn:hover {
  background: var(--q-shoot);
}

.day-topo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--q-space-4);
  padding: var(--q-space-3) var(--q-space-4);
  border-radius: var(--q-radius-control);
  background: var(--q-shoot);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
}

.day-topo__stat {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.day-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--q-space-4);
}

.day-card {
  display: flex;
  flex-direction: column;
  gap: var(--q-space-4);
  padding: var(--q-space-6);
  border: 1.5px solid var(--q-leaf);
  border-radius: var(--q-radius-card);
  background: var(--q-peach);
  color: var(--q-forest);
}

.day-card--empty {
  border-style: dashed;
}

.day-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--q-space-2);
}

.day-card__period {
  display: inline-flex;
  align-items: center;
  gap: var(--q-space-2);
  color: var(--q-forest);
}

.day-card__period h3 {
  margin: 0;
  font-family: var(--q-font-display);
  font-size: var(--q-type-h4);
  font-weight: 800;
}

.day-card__source {
  padding: 0.2rem 0.6rem;
  border-radius: var(--q-radius-control);
  font-size: var(--q-type-metadata);
  font-weight: 800;
}

.day-card__source--quitoque {
  background: var(--q-shoot);
  color: var(--q-forest);
}

.day-card__source--home {
  background: var(--q-sage);
  color: var(--q-forest);
}

.day-card__source--restaurant {
  background: var(--q-coral);
  color: var(--q-forest);
}

.day-card__media {
  aspect-ratio: 16 / 9;
  border-radius: var(--q-radius-control);
  overflow: hidden;
  background: var(--q-sage);
}

.day-card__media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.day-card__body {
  display: grid;
  gap: var(--q-space-2);
  flex: 1;
}

.day-card__title-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-h4);
  font-weight: 800;
  line-height: 1.2;
  text-align: left;
  cursor: pointer;
}

.day-card__title-btn:hover {
  text-decoration: underline;
  text-decoration-color: var(--q-terracotta);
  text-underline-offset: 0.2em;
}

.day-card__notes {
  margin: 0;
  color: var(--q-leaf);
  font-size: var(--q-type-body-small);
}

.day-card__metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--q-space-2);
}

.day-card__metric {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.15rem 0.5rem;
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 700;
}

.day-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--q-space-2);
  padding-top: var(--q-space-3);
  border-top: 1px solid var(--q-sage);
}

.day-action-primary {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-4);
  border-radius: var(--q-radius-control);
  background: var(--q-forest);
  color: var(--q-peach);
  font-family: var(--q-font-display);
  font-size: var(--q-type-body-small);
  font-weight: 700;
  text-decoration: none;
}

.day-action-primary:hover {
  background: var(--q-leaf);
}

.day-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-weight: 700;
  cursor: pointer;
}

.day-action-btn:hover {
  background: var(--q-shoot);
}

.day-action-btn--danger {
  margin-left: auto;
  border-color: var(--q-tomato);
  color: var(--q-forest);
}

.day-card__empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--q-space-3);
  padding: var(--q-space-4) 0;
  color: var(--q-leaf);
  font-size: var(--q-type-body-small);
}

.day-card__empty p {
  margin: 0;
}

.day-editor {
  display: grid;
  gap: var(--q-space-3);
  padding: var(--q-space-4);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
}

.day-editor__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
}

.day-editor__close {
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

.day-editor__fields {
  display: grid;
  gap: var(--q-space-2);
}

.day-editor__fields select,
.day-editor__fields input {
  width: 100%;
  min-height: var(--q-touch-target);
  padding: var(--q-space-2) var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
}

.day-editor__actions {
  display: flex;
  justify-content: flex-end;
}

@media (max-width: 56rem) {
  .day-hero {
    padding: var(--q-space-4);
  }

  .day-grid {
    grid-template-columns: 1fr;
  }

  .day-card {
    padding: var(--q-space-4);
  }
}
</style>
