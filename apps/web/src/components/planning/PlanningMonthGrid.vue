<script setup lang="ts">
defineOptions({ name: 'PlanningMonthGrid' })

import { Moon, Package, Sun } from '@lucide/vue'
import type { PlanningRange } from '@quisera/shared'
import { computed } from 'vue'

type SlotMeal = NonNullable<PlanningRange['days'][number]['lunch']['meal']>

const props = defineProps<{
  monthDates: readonly string[]
  selectedDate: string
  todayDate: string
  daysByDate: ReadonlyMap<string, PlanningRange['days'][number]>
  labelDate: (date: string) => string
}>()

const emit = defineEmits<{
  selectDate: [date: string]
}>()

const weekdays = [
  { label: 'Lun.', isWeekend: false },
  { label: 'Mar.', isWeekend: false },
  { label: 'Mer.', isWeekend: false },
  { label: 'Jeu.', isWeekend: false },
  { label: 'Ven.', isWeekend: false },
  { label: 'Sam.', isWeekend: true },
  { label: 'Dim.', isWeekend: true },
] as const

const cells = computed(() =>
  props.monthDates.map((date, index) => {
    const day = props.daysByDate.get(date)
    const dayOfWeek = index % 7
    const isWeekend = dayOfWeek === 5 || dayOfWeek === 6
    const lunch: SlotMeal | null = day?.lunch.meal ?? null
    const dinner: SlotMeal | null = day?.dinner.meal ?? null
    return {
      date,
      dayNumber: Number(date.slice(-2)),
      isToday: date === props.todayDate,
      isWeekend,
      isOutside: date.slice(0, 7) !== props.selectedDate.slice(0, 7),
      isSelected: date === props.selectedDate,
      isDelivery: Boolean(day?.isDeliveryDay),
      lunch,
      dinner,
      ariaLabel: `Voir ${props.labelDate(date)}`,
    }
  }),
)
</script>

<template>
  <section class="month-cal" aria-label="Calendrier mensuel">
    <div class="month-cal__weekdays">
      <span
        v-for="day in weekdays"
        :key="day.label"
        class="month-cal__weekday"
        :class="{ 'is-weekend': day.isWeekend }"
      >
        {{ day.label }}
      </span>
    </div>

    <div class="month-cal__grid">
      <button
        v-for="cell in cells"
        :key="cell.date"
        type="button"
        class="month-cell"
        :aria-label="cell.ariaLabel"
        :aria-current="cell.isToday ? 'date' : undefined"
        :class="{
          'is-today': cell.isToday,
          'is-weekend': cell.isWeekend,
          'is-outside': cell.isOutside,
          'is-selected': cell.isSelected,
          'is-delivery': cell.isDelivery,
        }"
        @click="emit('selectDate', cell.date)"
      >
        <div class="month-cell__head">
          <strong class="month-cell__num">{{ cell.dayNumber }}</strong>
          <span v-if="cell.isToday" class="month-cell__today-tag">Aujourd’hui</span>
          <span
            v-else-if="cell.isDelivery"
            class="month-cell__delivery-tag"
            title="Jour de livraison Quitoque"
          >
            <Package :size="11" aria-hidden="true" />
            <span>Box</span>
          </span>
        </div>

        <div class="month-cell__meals">
          <div
            v-if="cell.lunch"
            class="month-mini-card"
            :class="`month-mini-card--${cell.lunch.category}`"
            :title="`Déjeuner : ${cell.lunch.title}`"
          >
            <span class="month-mini-card__period">
              <Sun :size="11" aria-hidden="true" />
              Midi
            </span>
            <span class="month-mini-card__title">{{ cell.lunch.title }}</span>
          </div>

          <div
            v-if="cell.dinner"
            class="month-mini-card"
            :class="`month-mini-card--${cell.dinner.category}`"
            :title="`Dîner : ${cell.dinner.title}`"
          >
            <span class="month-mini-card__period">
              <Moon :size="11" aria-hidden="true" />
              Soir
            </span>
            <span class="month-mini-card__title">{{ cell.dinner.title }}</span>
          </div>
        </div>
      </button>
    </div>
  </section>
</template>

<style scoped>
.month-cal {
  border: 1.5px solid var(--q-forest);
  border-radius: var(--q-radius-card);
  overflow: hidden;
  background: var(--q-forest);
}

.month-cal__weekdays,
.month-cal__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

.month-cal__weekdays {
  background: var(--q-forest);
  border-bottom: 1.5px solid var(--q-forest);
}

.month-cal__weekday {
  padding: 0.65rem 0.25rem;
  text-align: center;
  color: var(--q-peach);
  font-family: var(--q-font-display);
  font-size: var(--q-type-label);
  font-weight: 800;
  letter-spacing: 0.02em;
}

.month-cal__weekday.is-weekend {
  color: var(--q-shoot);
}

.month-cal__grid {
  gap: 1px;
  background: var(--q-leaf);
}

.month-cell {
  min-height: 7.75rem;
  border: 0;
  padding: 0.45rem;
  text-align: left;
  background: var(--q-sage);
  color: var(--q-forest);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  transition: background-color var(--q-duration-fast) var(--q-ease-standard);
}

.month-cell:hover {
  background: var(--q-shoot);
}

.month-cell:focus-visible {
  outline: 3px solid var(--q-focus);
  outline-offset: -3px;
  z-index: 2;
}

.month-cell.is-weekend {
  background: var(--q-peach);
}

.month-cell.is-outside {
  color: var(--q-leaf);
  background: var(--q-sage);
}

.month-cell.is-today {
  background: var(--q-shoot);
  box-shadow: inset 0 0 0 2.5px var(--q-forest);
}

.month-cell.is-selected {
  box-shadow: inset 0 0 0 3px var(--q-terracotta);
}

.month-cell__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.25rem;
}

.month-cell__num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.65rem;
  height: 1.65rem;
  padding-inline: 0.25rem;
  border-radius: var(--q-radius-control);
  font-family: var(--q-font-display);
  font-size: var(--q-type-body-small);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--q-forest);
}

.month-cell.is-today .month-cell__num {
  background: var(--q-forest);
  color: var(--q-peach);
}

.month-cell__today-tag {
  padding: 0.1rem 0.4rem;
  border-radius: var(--q-radius-control);
  background: var(--q-terracotta);
  color: var(--q-peach);
  font-size: var(--q-type-metadata);
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.month-cell__delivery-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.1rem 0.35rem;
  border-radius: var(--q-radius-control);
  background: var(--q-forest);
  color: var(--q-shoot);
  font-size: var(--q-type-metadata);
  font-weight: 800;
}

.month-cell__meals {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.month-mini-card {
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
  padding: 0.25rem 0.35rem;
  border-radius: var(--q-radius-control);
  border: 1px solid var(--q-leaf);
  background: var(--q-peach);
  color: var(--q-forest);
  min-width: 0;
}

.month-cell.is-weekend .month-mini-card {
  background: var(--q-sage);
}

.month-mini-card--quitoque {
  background: var(--q-shoot);
  border-color: var(--q-forest);
}

.month-cell.is-weekend .month-mini-card--quitoque {
  background: var(--q-shoot);
}

.month-mini-card--restaurant {
  background: var(--q-coral);
  border-color: var(--q-forest);
  color: var(--q-forest);
}

.month-cell.is-weekend .month-mini-card--restaurant {
  background: var(--q-coral);
}

.month-mini-card__period {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  font-size: var(--q-type-metadata);
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--q-forest);
}

.month-mini-card__title {
  font-size: var(--q-type-metadata);
  font-weight: 700;
  line-height: 1.2;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}

@media (max-width: 56rem) {
  .month-cell {
    min-height: 5.5rem;
    padding: 0.3rem;
  }

  .month-cell__today-tag {
    display: none;
  }

  .month-mini-card__period {
    display: none;
  }

  .month-mini-card__title {
    -webkit-line-clamp: 1;
    font-size: var(--q-type-metadata);
  }
}

@media (max-width: 28rem) {
  .month-cell {
    min-height: 4.25rem;
    padding: 0.2rem;
  }

  .month-cell__delivery-tag span {
    display: none;
  }
}
</style>
