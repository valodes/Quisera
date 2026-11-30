<script setup lang="ts">
defineOptions({ name: 'PlanningDatePicker' })

import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from '@lucide/vue'
import { addCivilDays, addCivilMonths, monthGridDates } from '@quisera/shared/dates'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, ref, watch } from 'vue'

type ViewMode = 'week' | 'month' | 'day'

const props = defineProps<{
  view: ViewMode
  selectedDate: string
  todayDate: string
  activeRangeStart: string
  activeRangeEnd: string
  deliveryDates: readonly string[]
}>()

const emit = defineEmits<{
  shift: [amount: number]
  pickDate: [date: string]
  goToday: []
}>()

const open = ref(false)
const cursorMonthDate = ref(props.selectedDate)
const hoveredRowIndex = ref<number | null>(null)

watch(open, (isOpen) => {
  if (isOpen) {
    cursorMonthDate.value = props.selectedDate
    hoveredRowIndex.value = null
  }
})

const deliverySet = computed(() => new Set(props.deliveryDates))

const weekdays = ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'] as const
const monthShortNames = [
  'Jan.',
  'Fév.',
  'Mar.',
  'Avr.',
  'Mai',
  'Juin',
  'Juil.',
  'Août',
  'Sep.',
  'Oct.',
  'Nov.',
  'Déc.',
] as const

function formatShort(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('fr-FR', {
    ...options,
    timeZone: 'Europe/Paris',
  }).format(new Date(`${date}T12:00:00`))
}

const triggerLabel = computed(() => {
  if (props.view === 'month') {
    const raw = formatShort(props.selectedDate, { month: 'long', year: 'numeric' })
    return raw.charAt(0).toUpperCase() + raw.slice(1)
  }
  if (props.view === 'day') {
    const raw = formatShort(props.selectedDate, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
    return raw.charAt(0).toUpperCase() + raw.slice(1)
  }
  const sameMonth = props.activeRangeStart.slice(0, 7) === props.activeRangeEnd.slice(0, 7)
  const startPart = sameMonth
    ? String(Number(props.activeRangeStart.slice(-2)))
    : formatShort(props.activeRangeStart, { day: 'numeric', month: 'short' })
  const endPart = formatShort(props.activeRangeEnd, { day: 'numeric', month: 'short' })
  return `${startPart} – ${endPart}`
})

const isOnTodayPeriod = computed(() => {
  if (props.view === 'month') {
    return props.selectedDate.slice(0, 7) === props.todayDate.slice(0, 7)
  }
  if (props.view === 'day') {
    return props.selectedDate === props.todayDate
  }
  return props.todayDate >= props.activeRangeStart && props.todayDate <= props.activeRangeEnd
})

const popoverMonthTitle = computed(() => {
  const raw = formatShort(cursorMonthDate.value, { month: 'long', year: 'numeric' })
  return raw.charAt(0).toUpperCase() + raw.slice(1)
})

const popoverYear = computed(() => Number(cursorMonthDate.value.slice(0, 4)))

function isoWeekNumber(date: string): number {
  const d = new Date(`${date}T12:00:00Z`)
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
}

const calendarWeeks = computed(() => {
  const allDates = monthGridDates(cursorMonthDate.value)
  const rows: Array<{
    weekNumber: number
    startDate: string
    isActiveWeek: boolean
    days: Array<{
      date: string
      dayNumber: number
      isOutside: boolean
      isToday: boolean
      isWeekend: boolean
      isSelected: boolean
      isInActiveRange: boolean
      isRangeStart: boolean
      isRangeEnd: boolean
      isDelivery: boolean
    }>
  }> = []

  for (let i = 0; i < allDates.length; i += 7) {
    const slice = allDates.slice(i, i + 7)
    const first = slice[0]!
    const days = slice.map((date, idx) => ({
      date,
      dayNumber: Number(date.slice(-2)),
      isOutside: date.slice(0, 7) !== cursorMonthDate.value.slice(0, 7),
      isToday: date === props.todayDate,
      isWeekend: idx === 5 || idx === 6,
      isSelected: date === props.selectedDate,
      isInActiveRange: date >= props.activeRangeStart && date <= props.activeRangeEnd,
      isRangeStart: date === props.activeRangeStart,
      isRangeEnd: date === props.activeRangeEnd,
      isDelivery: deliverySet.value.has(date),
    }))
    rows.push({
      weekNumber: isoWeekNumber(first),
      startDate: first,
      isActiveWeek: false,
      days,
    })
  }
  return rows
})

function shiftPopover(delta: number) {
  if (props.view === 'month') {
    const nextYear = popoverYear.value + delta
    cursorMonthDate.value = `${nextYear}-${cursorMonthDate.value.slice(5, 7)}-01`
    return
  }
  cursorMonthDate.value = addCivilMonths(cursorMonthDate.value, delta)
}

function handlePickDate(date: string) {
  emit('pickDate', date)
  open.value = false
}

function handlePickMonth(monthIndex: number) {
  const month = String(monthIndex + 1).padStart(2, '0')
  emit('pickDate', `${popoverYear.value}-${month}-01`)
  open.value = false
}

function handleGoToday() {
  emit('goToday')
  open.value = false
}

function shiftQuickWeek(offsetWeeks: number) {
  const target = addCivilDays(props.todayDate, offsetWeeks * 7)
  emit('pickDate', target)
  open.value = false
}
</script>

<template>
  <div class="pdp">
    <button
      type="button"
      class="pdp__step"
      aria-label="Période précédente"
      @click="emit('shift', -1)"
    >
      <ChevronLeft :size="17" aria-hidden="true" />
    </button>

    <PopoverRoot v-model:open="open">
      <PopoverTrigger as-child>
        <button
          type="button"
          class="pdp__trigger"
          :aria-expanded="open"
          aria-label="Choisir une période dans le calendrier"
        >
          <Calendar :size="15" aria-hidden="true" />
          <span class="pdp__label">{{ triggerLabel }}</span>
          <ChevronDown :size="15" aria-hidden="true" class="pdp__chevron" />
        </button>
      </PopoverTrigger>

      <PopoverPortal>
        <PopoverContent class="pdp-popover" align="start" :side-offset="8" :collision-padding="12">
          <header class="pdp-popover__head">
            <button
              type="button"
              class="pdp-popover__nav"
              :aria-label="view === 'month' ? 'Année précédente' : 'Mois précédent'"
              @click="shiftPopover(-1)"
            >
              <ChevronLeft :size="16" aria-hidden="true" />
            </button>
            <strong class="pdp-popover__title">
              {{ view === 'month' ? popoverYear : popoverMonthTitle }}
            </strong>
            <button
              type="button"
              class="pdp-popover__nav"
              :aria-label="view === 'month' ? 'Année suivante' : 'Mois suivant'"
              @click="shiftPopover(1)"
            >
              <ChevronRight :size="16" aria-hidden="true" />
            </button>
          </header>

          <!-- Month picker mode -->
          <div v-if="view === 'month'" class="pdp-months">
            <button
              v-for="(label, idx) in monthShortNames"
              :key="label"
              type="button"
              class="pdp-month-btn"
              :class="{
                'is-active':
                  popoverYear === Number(selectedDate.slice(0, 4)) &&
                  idx + 1 === Number(selectedDate.slice(5, 7)),
                'is-today':
                  popoverYear === Number(todayDate.slice(0, 4)) &&
                  idx + 1 === Number(todayDate.slice(5, 7)),
              }"
              @click="handlePickMonth(idx)"
            >
              {{ label }}
            </button>
          </div>

          <!-- Week / Day calendar grid -->
          <div v-else class="pdp-cal" @mouseleave="hoveredRowIndex = null">
            <div class="pdp-cal__weekdays">
              <span class="pdp-cal__wk-head" aria-hidden="true">S</span>
              <span
                v-for="(wd, idx) in weekdays"
                :key="wd"
                class="pdp-cal__wd"
                :class="{ 'is-weekend': idx >= 5 }"
              >
                {{ wd }}
              </span>
            </div>

            <div
              v-for="(row, rowIdx) in calendarWeeks"
              :key="row.startDate"
              class="pdp-cal__row"
              :class="{
                'is-week-mode': view === 'week',
                'is-hovered-week': view === 'week' && hoveredRowIndex === rowIdx,
              }"
              @mouseenter="hoveredRowIndex = rowIdx"
            >
              <span class="pdp-cal__wk-num" aria-hidden="true">{{ row.weekNumber }}</span>
              <button
                v-for="cell in row.days"
                :key="cell.date"
                type="button"
                class="pdp-cal__day"
                :class="{
                  'is-outside': cell.isOutside,
                  'is-weekend': cell.isWeekend,
                  'is-today': cell.isToday,
                  'is-in-range': view === 'week' && cell.isInActiveRange,
                  'is-range-start': view === 'week' && cell.isRangeStart,
                  'is-range-end': view === 'week' && cell.isRangeEnd,
                  'is-selected': view === 'day' && cell.isSelected,
                  'is-delivery': cell.isDelivery,
                }"
                :aria-label="cell.date"
                @click="handlePickDate(cell.date)"
              >
                <span>{{ cell.dayNumber }}</span>
                <i v-if="cell.isDelivery" class="pdp-cal__dot" aria-hidden="true" />
              </button>
            </div>
          </div>

          <footer class="pdp-popover__foot">
            <button type="button" class="pdp-quick-btn" @click="handleGoToday">Aujourd’hui</button>
            <button
              v-if="view === 'week'"
              type="button"
              class="pdp-quick-btn"
              @click="shiftQuickWeek(1)"
            >
              Sem. prochaine
            </button>
            <button
              v-if="view === 'week'"
              type="button"
              class="pdp-quick-btn"
              @click="shiftQuickWeek(2)"
            >
              Dans 2 sem.
            </button>
          </footer>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>

    <button type="button" class="pdp__step" aria-label="Période suivante" @click="emit('shift', 1)">
      <ChevronRight :size="17" aria-hidden="true" />
    </button>

    <button v-if="!isOnTodayPeriod" type="button" class="pdp__today" @click="emit('goToday')">
      Aujourd’hui
    </button>
  </div>
</template>

<style scoped>
.pdp {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.pdp__step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--q-touch-target);
  height: var(--q-touch-target);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  cursor: pointer;
  transition: background-color var(--q-duration-fast) var(--q-ease-standard);
}

.pdp__step:hover {
  background: var(--q-shoot);
}

.pdp__step:focus-visible,
.pdp__trigger:focus-visible,
.pdp__today:focus-visible {
  outline: 3px solid var(--q-focus);
  outline-offset: 2px;
}

.pdp__trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border: 1.5px solid var(--q-forest);
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-body-small);
  font-weight: 800;
  cursor: pointer;
  transition: background-color var(--q-duration-fast) var(--q-ease-standard);
}

.pdp__trigger:hover {
  background: var(--q-shoot);
}

.pdp__label {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.pdp__chevron {
  opacity: 0.75;
}

.pdp__today {
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-shoot);
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-metadata);
  font-weight: 800;
  cursor: pointer;
}

.pdp__today:hover {
  background: var(--q-forest);
  color: var(--q-peach);
}
</style>

<style>
.pdp-popover {
  z-index: var(--q-z-popover, 30);
  width: min(22.5rem, calc(100vw - 1rem));
  padding: var(--q-space-3);
  border: 1.5px solid var(--q-forest);
  border-radius: var(--q-radius-card);
  background: var(--q-peach);
  color: var(--q-forest);
  box-shadow: 0 14px 32px color-mix(in srgb, var(--q-forest) 24%, transparent);
}

.pdp-popover__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--q-space-2);
  margin-bottom: var(--q-space-3);
}

.pdp-popover__title {
  font-family: var(--q-font-display);
  font-size: var(--q-type-body);
  font-weight: 800;
  color: var(--q-forest);
}

.pdp-popover__nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--q-touch-target);
  height: var(--q-touch-target);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  cursor: pointer;
}

.pdp-popover__nav:hover {
  background: var(--q-shoot);
}

.pdp-cal {
  display: grid;
  gap: 0.15rem;
}

.pdp-cal__weekdays,
.pdp-cal__row {
  display: grid;
  grid-template-columns: 1.6rem repeat(7, minmax(0, 1fr));
  align-items: center;
}

.pdp-cal__wk-head,
.pdp-cal__wd {
  text-align: center;
  padding-bottom: 0.35rem;
  font-size: var(--q-type-metadata);
  font-weight: 800;
  color: var(--q-leaf);
}

.pdp-cal__wd.is-weekend {
  color: var(--q-forest);
  font-weight: 800;
}

.pdp-cal__row {
  border-radius: var(--q-radius-control);
  transition: background-color var(--q-duration-fast) var(--q-ease-standard);
}

.pdp-cal__row.is-hovered-week {
  background: var(--q-shoot);
}

.pdp-cal__row.is-active-week {
  background: var(--q-forest);
  color: var(--q-peach);
}

.pdp-cal__row.is-active-week .pdp-cal__wk-num,
.pdp-cal__row.is-active-week .pdp-cal__day {
  color: var(--q-peach);
}

.pdp-cal__wk-num {
  text-align: center;
  font-size: var(--q-type-metadata);
  font-weight: 700;
  color: var(--q-leaf);
  font-variant-numeric: tabular-nums;
}

.pdp-cal__day {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--q-touch-target);
  border: 0;
  border-radius: var(--q-radius-control);
  background: transparent;
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.pdp-cal__row:not(.is-week-mode) .pdp-cal__day:hover {
  background: var(--q-shoot);
}

.pdp-cal__day.is-outside {
  color: var(--q-leaf);
}

.pdp-cal__day.is-today {
  box-shadow: inset 0 0 0 2px var(--q-terracotta);
}

.pdp-cal__day.is-in-range {
  border-radius: 0;
  background: var(--q-forest);
  color: var(--q-peach);
}

.pdp-cal__day.is-range-start {
  border-top-left-radius: var(--q-radius-control);
  border-bottom-left-radius: var(--q-radius-control);
}

.pdp-cal__day.is-range-end {
  border-top-right-radius: var(--q-radius-control);
  border-bottom-right-radius: var(--q-radius-control);
}

.pdp-cal__day.is-in-range .pdp-cal__dot {
  background: var(--q-shoot);
}

.pdp-cal__day.is-selected {
  background: var(--q-forest);
  color: var(--q-peach);
}

.pdp-cal__dot {
  position: absolute;
  bottom: 3px;
  width: 4px;
  height: 4px;
  border-radius: var(--q-radius-control);
  background: var(--q-terracotta);
}

.pdp-cal__row.is-active-week .pdp-cal__dot {
  background: var(--q-shoot);
}

.pdp-months {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--q-space-2);
}

.pdp-month-btn {
  min-height: var(--q-touch-target);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-body-small);
  font-weight: 700;
  cursor: pointer;
}

.pdp-month-btn:hover {
  background: var(--q-shoot);
}

.pdp-month-btn.is-today {
  border-color: var(--q-terracotta);
}

.pdp-month-btn.is-active {
  background: var(--q-forest);
  border-color: var(--q-forest);
  color: var(--q-peach);
}

.pdp-popover__foot {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-2);
  margin-top: var(--q-space-3);
  padding-top: var(--q-space-3);
  border-top: 1px solid var(--q-sage);
}

.pdp-quick-btn {
  flex: 1;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-2);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 800;
  cursor: pointer;
}

.pdp-quick-btn:hover {
  background: var(--q-shoot);
}
</style>
