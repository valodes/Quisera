<script setup lang="ts">
defineOptions({ name: 'RecipeImportView' })

import {
  ArrowLeft,
  Check,
  Download,
  ExternalLink,
  Globe,
  Link2,
  Search,
  SlidersHorizontal,
} from '@lucide/vue'
import { scaleIngredientsForServings } from '@quisera/shared/servings'
import { useQueryClient } from '@tanstack/vue-query'
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { computed, onMounted, ref, shallowRef } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import RecipeCard from '@/components/recipes/RecipeCard.vue'
import RecipeDraftContent from '@/components/recipes/RecipeDraftContent.vue'
import Button from '@/components/ui/Button.vue'
import ModalDialog from '@/components/ui/ModalDialog.vue'
import TextInput from '@/components/ui/TextInput.vue'
import { useToast } from '@/components/ui/toast'
import { queryKeys } from '@/lib/query'
import { useHouseholdDefaultServings } from '@/recipes/useRecipeServings'
import '@/styles/recipes.css'
import {
  importRecipeUrl,
  previewRecipeUrl,
  searchExternalCatalog,
  type CatalogSourceId,
  type CatalogSourceStatus,
  type ExternalCatalogItem,
  type ImportedRecipeDraft,
} from '@/recipes/api'

defineProps<{
  embedded?: boolean
}>()

const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()
const toast = useToast()
const filtersOpen = ref(false)
const defaultServings = useHouseholdDefaultServings()
const keepOriginalServings = ref(false)

function applyHouseholdServings(source: ImportedRecipeDraft | null): ImportedRecipeDraft | null {
  if (!source) return null
  if (keepOriginalServings.value) return source
  const target = defaultServings.value
  if (!source.servings || source.servings === target) {
    return { ...source, servings: source.servings ?? target }
  }
  return {
    ...source,
    servings: target,
    ingredients: scaleIngredientsForServings(source.ingredients, source.servings, target),
  }
}

const activeTab = ref<'url' | 'catalog'>('catalog')

// URL import state
const urlInput = ref('')
const previewLoading = ref(false)
const savingDraft = ref(false)
const urlError = ref('')
const draft = shallowRef<ImportedRecipeDraft | null>(null)

// Catalog search state
const SOURCES: ReadonlyArray<{ id: CatalogSourceId; label: string }> = [
  { id: 'all', label: 'Tous les sites' },
  { id: 'jow', label: 'Jow' },
  { id: 'marmiton', label: 'Marmiton' },
  { id: '750g', label: '750g' },
  { id: 'cuisineaz', label: 'CuisineAZ' },
  { id: 'hervecuisine', label: 'Hervé Cuisine' },
  { id: 'journaldesfemmes', label: 'Journal des Femmes' },
  { id: 'ricardo', label: 'Ricardo' },
  { id: 'regal', label: 'Régal' },
  { id: 'odelices', label: 'Ôdélices' },
  { id: 'ptitchef', label: 'Ptitchef' },
  { id: 'lesfoodies', label: 'Les Foodies' },
  { id: 'chefsimon', label: 'Chef Simon' },
]

type MealTypeFilter = 'all' | 'main' | 'starter' | 'soup_salad' | 'apero' | 'dessert'

const MEAL_TYPE_OPTIONS: ReadonlyArray<{ id: MealTypeFilter; label: string }> = [
  { id: 'all', label: 'Tous les plats' },
  { id: 'main', label: 'Plat' },
  { id: 'starter', label: 'Entrée' },
  { id: 'soup_salad', label: 'Soupe & Salade' },
  { id: 'apero', label: 'Apéro' },
  { id: 'dessert', label: 'Dessert' },
]

const NON_VEG_REGEX =
  /\b(poulet|volaille|dinde|canard|caille|boeuf|bœuf|veau|porc|jambon|lardon|bacon|saucisse|chorizo|merguez|agneau|mouton|viande|steak|saumon|thon|cabillaud|colin|bar|dorade|truite|sardine|maquereau|crevette|gambas|moule|saint-jacques|calamar|poulpe|poisson|chair a saucisse|magret)\b/i

function foldFilterText(value: string): string {
  return value
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function classifyMealType(item: ExternalCatalogItem): Exclude<MealTypeFilter, 'all'> {
  const hay = foldFilterText(`${item.title} ${item.description ?? ''}`)
  if (
    /\b(gateau|tartelette|mousse au chocolat|tiramisu|creme brulee|fondant|moelleux|biscuit|cookie|brownie|clafoutis aux|compote|crumble|flan patissier|panna cotta|dessert|brioche|crepe sucree|pancake|muffin|sorbet|glace|chocolat dubai|confiture)\b/.test(
      hay,
    )
  ) {
    return 'dessert'
  }
  if (
    /\b(apero|aperitif|verrine|bruschetta|tartinade|dip|houmous|guacamole|roules? feuilletes?|brochettes? aperitives?|amuse-bouche|chips|tapas|toasts?)\b/.test(
      hay,
    )
  ) {
    return 'apero'
  }
  if (/\b(soupe|veloute|potage|gaspacho|bouillon|salade|taboule|coleslaw|bowl)\b/.test(hay)) {
    return 'soup_salad'
  }
  if (
    /\b(entree|carpaccio|tartare|terrine|rillettes|oeufs? cocotte|oeufs? mimosas?|feuillete)\b/.test(
      hay,
    )
  ) {
    return 'starter'
  }
  return 'main'
}

const catalogQuery = ref('')
const catalogSource = ref<CatalogSourceId>('all')
const catalogMealType = ref<MealTypeFilter>('all')
const catalogMaxMinutes = ref<number | null>(null)
const catalogVegetarianOnly = ref(false)
const catalogLightOnly = ref(false)
const catalogWithImageOnly = ref(false)
const catalogExcludeInput = ref('')
const catalogSort = ref<'relevance' | 'time' | 'calories' | 'title'>('relevance')
const visibleLimit = ref(24)
const lastFetchedSource = ref<CatalogSourceId | null>(null)
const catalogLoading = ref(false)
const catalogError = ref('')
const catalogItems = shallowRef<ExternalCatalogItem[]>([])
const catalogStatuses = shallowRef<CatalogSourceStatus[]>([])
const hasSearched = ref(false)
const importingUrl = ref<string | null>(null)

const statusBySource = computed(() => new Map(catalogStatuses.value.map((st) => [st.source, st])))

const activeFilterCount = computed(() => {
  let count = 0
  if (catalogMealType.value !== 'all') count++
  if (catalogMaxMinutes.value !== null) count++
  if (catalogVegetarianOnly.value) count++
  if (catalogLightOnly.value) count++
  if (catalogWithImageOnly.value) count++
  if (catalogExcludeInput.value.trim().length > 0) count++
  if (catalogSort.value !== 'relevance') count++
  return count
})

function resetCatalogFilters() {
  catalogMealType.value = 'all'
  catalogMaxMinutes.value = null
  catalogVegetarianOnly.value = false
  catalogLightOnly.value = false
  catalogWithImageOnly.value = false
  catalogExcludeInput.value = ''
  catalogSort.value = 'relevance'
  visibleLimit.value = 24
}

function selectSourcePill(sourceId: CatalogSourceId) {
  catalogSource.value = sourceId
  visibleLimit.value = 24
  // If user already ran an "all" search, clicking any site filters instantly without re-fetching.
  // If user ran a single-site search and picks another site, re-run automatically.
  if (
    hasSearched.value &&
    catalogQuery.value.trim().length >= 2 &&
    lastFetchedSource.value !== 'all' &&
    lastFetchedSource.value !== sourceId
  ) {
    void runCatalogSearch()
  }
}

const filteredCatalogItems = computed(() => {
  let list = catalogItems.value
  if (catalogSource.value !== 'all') {
    list = list.filter((item) => item.source === catalogSource.value)
  }
  if (catalogMealType.value !== 'all') {
    list = list.filter((item) => classifyMealType(item) === catalogMealType.value)
  }
  if (catalogWithImageOnly.value) {
    list = list.filter((item) => Boolean(item.imageUrl))
  }
  if (catalogMaxMinutes.value !== null) {
    list = list.filter(
      (item) =>
        typeof item.totalMinutes === 'number' && item.totalMinutes <= catalogMaxMinutes.value!,
    )
  }
  if (catalogVegetarianOnly.value) {
    list = list.filter(
      (item) => !NON_VEG_REGEX.test(foldFilterText(`${item.title} ${item.description ?? ''}`)),
    )
  }
  if (catalogLightOnly.value) {
    list = list.filter((item) => typeof item.caloriesKcal === 'number' && item.caloriesKcal <= 500)
  }
  const excludedTokens = catalogExcludeInput.value
    .split(/[,;\s]+/)
    .map((token) => foldFilterText(token).trim())
    .filter((token) => token.length >= 2)
  if (excludedTokens.length > 0) {
    list = list.filter((item) => {
      const hay = foldFilterText(`${item.title} ${item.description ?? ''}`)
      return !excludedTokens.some((token) => hay.includes(token))
    })
  }
  if (catalogSort.value === 'title') {
    return list.toSorted((a, b) => a.title.localeCompare(b.title, 'fr'))
  }
  if (catalogSort.value === 'time') {
    return list.toSorted((a, b) => {
      const aTime = a.totalMinutes ?? Number.POSITIVE_INFINITY
      const bTime = b.totalMinutes ?? Number.POSITIVE_INFINITY
      if (aTime !== bTime) return aTime - bTime
      return a.title.localeCompare(b.title, 'fr')
    })
  }
  if (catalogSort.value === 'calories') {
    return list.toSorted((a, b) => {
      const aCal = a.caloriesKcal ?? Number.POSITIVE_INFINITY
      const bCal = b.caloriesKcal ?? Number.POSITIVE_INFINITY
      if (aCal !== bCal) return aCal - bCal
      return a.title.localeCompare(b.title, 'fr')
    })
  }
  return list
})

const visibleCatalogItems = computed(() => filteredCatalogItems.value.slice(0, visibleLimit.value))

// Preview modal state
const modalOpen = ref(false)
const modalItem = shallowRef<ExternalCatalogItem | null>(null)
const modalLoading = ref(false)
const modalError = ref('')
const modalDraft = shallowRef<ImportedRecipeDraft | null>(null)
const modalSaving = ref(false)

const displayedDraft = computed(() => applyHouseholdServings(draft.value))
const displayedModalDraft = computed(() => applyHouseholdServings(modalDraft.value))

onMounted(() => {
  const initialUrl = typeof route.query['url'] === 'string' ? route.query['url'].trim() : ''
  if (initialUrl) {
    activeTab.value = 'url'
    urlInput.value = initialUrl
    void analyzeUrl()
  } else if (route.query['mode'] === 'url') {
    activeTab.value = 'url'
  }
})

async function analyzeUrl() {
  urlError.value = ''
  draft.value = null
  const trimmed = urlInput.value.trim()
  if (!trimmed) {
    urlError.value = 'Collez l’adresse d’une recette (ex. Jow, Marmiton, 750g, CuisineAZ…).'
    return
  }

  previewLoading.value = true
  try {
    const result = await previewRecipeUrl(trimmed)
    draft.value = result.draft
  } catch (cause) {
    urlError.value = cause instanceof Error ? cause.message : 'Impossible d’analyser cette adresse.'
  } finally {
    previewLoading.value = false
  }
}

async function saveAnalyzedDraft() {
  if (!draft.value) return
  savingDraft.value = true
  urlError.value = ''
  try {
    const saved = await importRecipeUrl(draft.value.sourceUrl, {
      keepOriginalServings: keepOriginalServings.value,
    })
    await queryClient.invalidateQueries({ queryKey: queryKeys.recipesAll })
    toast.success(`« ${saved.title} » ajoutée à votre bibliothèque.`)
    await router.push(`/recettes/${saved.id}`)
  } catch (cause) {
    urlError.value =
      cause instanceof Error ? cause.message : 'Impossible d’enregistrer cette recette.'
  } finally {
    savingDraft.value = false
  }
}

async function runCatalogSearch() {
  catalogError.value = ''
  const trimmed = catalogQuery.value.trim()
  if (trimmed.length < 2) {
    catalogError.value = 'Saisissez au moins 2 caractères pour lancer la recherche.'
    return
  }

  catalogLoading.value = true
  hasSearched.value = true
  visibleLimit.value = 24
  try {
    const result = await searchExternalCatalog(trimmed, catalogSource.value)
    lastFetchedSource.value = catalogSource.value
    catalogItems.value = result.items
    catalogStatuses.value = result.sourceStatuses
  } catch (cause) {
    catalogError.value =
      cause instanceof Error ? cause.message : 'La recherche dans les catalogues a échoué.'
    catalogItems.value = []
    catalogStatuses.value = []
  } finally {
    catalogLoading.value = false
  }
}

async function openCatalogPreview(item: ExternalCatalogItem) {
  modalItem.value = item
  modalDraft.value = null
  modalError.value = ''
  modalOpen.value = true
  modalLoading.value = true
  try {
    const result = await previewRecipeUrl(item.url)
    modalDraft.value = result.draft
  } catch (cause) {
    modalError.value =
      cause instanceof Error
        ? cause.message
        : `Impossible de charger l’aperçu de « ${item.title} ».`
  } finally {
    modalLoading.value = false
  }
}

async function importFromModal() {
  const targetUrl = modalDraft.value?.sourceUrl ?? modalItem.value?.url
  if (!targetUrl) return
  modalSaving.value = true
  modalError.value = ''
  try {
    const saved = await importRecipeUrl(targetUrl, {
      keepOriginalServings: keepOriginalServings.value,
    })
    await queryClient.invalidateQueries({ queryKey: queryKeys.recipesAll })
    modalOpen.value = false
    toast.success(`« ${saved.title} » ajoutée à votre bibliothèque.`)
    await router.push(`/recettes/${saved.id}`)
  } catch (cause) {
    modalError.value =
      cause instanceof Error ? cause.message : 'Impossible d’importer cette recette.'
  } finally {
    modalSaving.value = false
  }
}

async function importFromCatalog(item: ExternalCatalogItem) {
  importingUrl.value = item.url
  catalogError.value = ''
  try {
    const saved = await importRecipeUrl(item.url)
    await queryClient.invalidateQueries({ queryKey: queryKeys.recipesAll })
    toast.success(`« ${saved.title} » importée depuis ${item.sourceLabel}.`)
    await router.push(`/recettes/${saved.id}`)
  } catch (cause) {
    catalogError.value =
      cause instanceof Error
        ? cause.message
        : `Impossible d’importer « ${item.title} ». Essayez une autre fiche.`
  } finally {
    importingUrl.value = null
  }
}
</script>

<template>
  <div class="recipe-import">
    <div v-if="!embedded" class="recipe-import__top">
      <RouterLink class="recipe-back" to="/recettes">
        <ArrowLeft :size="18" aria-hidden="true" />
        Retour aux recettes
      </RouterLink>
      <div class="recipe-import__heading">
        <h2>Importer ou explorer des recettes</h2>
        <p>
          Fouillez 12 sites culinaires francophones (Jow, Marmiton, 750g, CuisineAZ, Hervé Cuisine,
          Journal des Femmes, Ricardo, Régal, Ôdélices, Ptitchef, Les Foodies, Chef Simon) ou collez
          n’importe quel lien.
        </p>
      </div>
    </div>

    <TabsRoot v-model="activeTab" class="import-tabs">
      <TabsList v-if="!embedded" class="import-tabs__list" aria-label="Mode d’importation">
        <TabsTrigger
          value="catalog"
          class="import-tabs__trigger"
          :class="{ 'is-active': activeTab === 'catalog' }"
        >
          <Globe :size="17" aria-hidden="true" />
          Explorer les catalogues
        </TabsTrigger>
        <TabsTrigger
          value="url"
          class="import-tabs__trigger"
          :class="{ 'is-active': activeTab === 'url' }"
        >
          <Link2 :size="17" aria-hidden="true" />
          Importer depuis un lien
        </TabsTrigger>
      </TabsList>

      <TabsContent value="catalog" class="import-panel">
        <form class="catalog-search-bar" @submit.prevent="runCatalogSearch">
          <label class="catalog-search-input">
            <Search :size="18" aria-hidden="true" />
            <span class="sr-only">Rechercher dans les catalogues</span>
            <input
              v-model="catalogQuery"
              type="search"
              placeholder="ex. poulet curry, lasagnes, quiche lorraine…"
              :disabled="catalogLoading"
            />
          </label>
          <button
            type="button"
            class="catalog-filters-toggle"
            :class="{
              'is-active': filtersOpen || activeFilterCount > 0 || catalogSource !== 'all',
            }"
            :aria-expanded="filtersOpen"
            @click="filtersOpen = !filtersOpen"
          >
            <SlidersHorizontal :size="16" aria-hidden="true" />
            <span>
              Filtres{{
                activeFilterCount + (catalogSource !== 'all' ? 1 : 0) > 0
                  ? ` (${activeFilterCount + (catalogSource !== 'all' ? 1 : 0)})`
                  : ''
              }}
            </span>
          </button>
          <Button type="submit" :loading="catalogLoading">
            {{ catalogLoading ? 'Recherche…' : 'Chercher' }}
          </Button>
        </form>

        <div
          v-if="filtersOpen"
          class="catalog-sources"
          role="group"
          aria-label="Filtrer par site de recettes"
        >
          <button
            v-for="src in SOURCES"
            :key="src.id"
            type="button"
            class="catalog-source-pill"
            :class="{
              'is-active': catalogSource === src.id,
              'is-failed': src.id !== 'all' && statusBySource.get(src.id)?.ok === false,
            }"
            :aria-pressed="catalogSource === src.id"
            @click="selectSourcePill(src.id)"
          >
            <span>{{ src.label }}</span>
            <span v-if="src.id === 'all' && hasSearched" class="catalog-source-pill__badge">
              {{ catalogItems.length }}
            </span>
            <span
              v-else-if="src.id !== 'all' && statusBySource.has(src.id)"
              class="catalog-source-pill__badge"
            >
              {{ statusBySource.get(src.id)?.ok ? statusBySource.get(src.id)?.count : '!' }}
            </span>
          </button>
        </div>

        <p v-if="catalogError" class="import-error" role="alert">Erreur : {{ catalogError }}</p>

        <div
          v-if="filtersOpen && hasSearched && catalogItems.length > 0"
          class="catalog-filters-panel"
          role="group"
          aria-label="Filtres culinaires"
        >
          <div class="catalog-filters-row">
            <div class="catalog-meal-chips" role="group" aria-label="Type de plat">
              <button
                v-for="opt in MEAL_TYPE_OPTIONS"
                :key="opt.id"
                type="button"
                class="catalog-filter-chip"
                :class="{ 'is-active': catalogMealType === opt.id }"
                :aria-pressed="catalogMealType === opt.id"
                @click="catalogMealType = opt.id"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>

          <div class="catalog-filters-row">
            <button
              type="button"
              class="catalog-filter-chip"
              :class="{ 'is-active': catalogVegetarianOnly }"
              :aria-pressed="catalogVegetarianOnly"
              @click="catalogVegetarianOnly = !catalogVegetarianOnly"
            >
              Végétarien
            </button>
            <button
              type="button"
              class="catalog-filter-chip"
              :class="{ 'is-active': catalogMaxMinutes === 25 }"
              :aria-pressed="catalogMaxMinutes === 25"
              @click="catalogMaxMinutes = catalogMaxMinutes === 25 ? null : 25"
            >
              Express ≤ 25 min
            </button>
            <button
              type="button"
              class="catalog-filter-chip"
              :class="{ 'is-active': catalogLightOnly }"
              :aria-pressed="catalogLightOnly"
              @click="catalogLightOnly = !catalogLightOnly"
            >
              Léger ≤ 500 kcal
            </button>
            <button
              type="button"
              class="catalog-filter-chip"
              :class="{ 'is-active': catalogWithImageOnly }"
              :aria-pressed="catalogWithImageOnly"
              @click="catalogWithImageOnly = !catalogWithImageOnly"
            >
              Avec photo
            </button>
          </div>

          <div class="catalog-filters-row catalog-filters-row--controls">
            <div class="catalog-filters-bar__group">
              <label for="catalog-max-minutes">Durée max</label>
              <select id="catalog-max-minutes" v-model="catalogMaxMinutes">
                <option :value="null">Toutes</option>
                <option :value="15">≤ 15 min</option>
                <option :value="25">≤ 25 min</option>
                <option :value="30">≤ 30 min</option>
                <option :value="45">≤ 45 min</option>
                <option :value="60">≤ 1 h</option>
              </select>
            </div>

            <div class="catalog-filters-bar__group">
              <label for="catalog-exclude">Sans</label>
              <input
                id="catalog-exclude"
                v-model="catalogExcludeInput"
                type="search"
                class="catalog-exclude-input"
                placeholder="ex. porc, coriandre…"
              />
            </div>

            <div class="catalog-filters-bar__group">
              <label for="catalog-sort">Tri</label>
              <select id="catalog-sort" v-model="catalogSort">
                <option value="relevance">Pertinence</option>
                <option value="time">Plus rapides</option>
                <option value="calories">Moins caloriques</option>
                <option value="title">Nom A–Z</option>
              </select>
            </div>

            <button
              v-if="activeFilterCount > 0"
              type="button"
              class="catalog-reset-btn"
              @click="resetCatalogFilters"
            >
              Réinitialiser ({{ activeFilterCount }})
            </button>

            <span class="catalog-filters-bar__count">
              {{ filteredCatalogItems.length }} / {{ catalogItems.length }} recette(s)
            </span>
          </div>
        </div>

        <div v-if="catalogLoading" class="import-empty" role="status">
          Recherche en cours sur les catalogues sélectionnés…
        </div>

        <div v-else-if="hasSearched && filteredCatalogItems.length === 0" class="import-empty">
          <template v-if="catalogItems.length > 0">
            Aucun résultat ne correspond à vos filtres. Élargissez vos critères ou réinitialisez.
          </template>
          <template v-else>
            Aucune recette trouvée pour « {{ catalogQuery }} ». Essayez un autre mot-clé ou importez
            directement un lien.
          </template>
        </div>

        <template v-else-if="visibleCatalogItems.length">
          <div class="catalog-grid">
            <RecipeCard
              v-for="item in visibleCatalogItems"
              :key="item.url"
              :title="item.title"
              :source-label="item.sourceLabel"
              :image-url="item.imageUrl"
              :description="item.description ?? null"
              :total-minutes="item.totalMinutes ?? null"
              :calories-kcal="item.caloriesKcal ?? null"
              @open="openCatalogPreview(item)"
            >
              <template #overlay>
                <a
                  class="catalog-ext-link"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  :aria-label="`Ouvrir ${item.title} sur ${item.sourceLabel}`"
                >
                  <ExternalLink :size="16" aria-hidden="true" />
                </a>
              </template>
              <template #footer>
                <Button
                  type="button"
                  variant="secondary"
                  class="catalog-import-btn"
                  :loading="importingUrl === item.url"
                  :disabled="importingUrl !== null && importingUrl !== item.url"
                  @click="importFromCatalog(item)"
                >
                  <Download :size="16" aria-hidden="true" />
                  Importer la recette
                </Button>
              </template>
            </RecipeCard>
          </div>
          <div v-if="filteredCatalogItems.length > visibleLimit" class="catalog-load-more">
            <Button type="button" variant="secondary" @click="visibleLimit += 24">
              Afficher plus de recettes ({{ filteredCatalogItems.length - visibleLimit }} restantes)
            </Button>
          </div>
        </template>
      </TabsContent>

      <TabsContent value="url" class="import-panel">
        <form class="import-url-form" novalidate @submit.prevent="analyzeUrl">
          <TextInput
            v-model="urlInput"
            label="Lien de la recette"
            type="url"
            help-text="Compatible Jow, Marmiton, 750g, CuisineAZ, Ricardo, Journal des Femmes, Hervé Cuisine et tout site exposant le schéma Google Recipe."
            :error-message="urlError"
            :disabled="previewLoading || savingDraft"
          />
          <div class="import-url-form__actions">
            <Button type="submit" :loading="previewLoading">
              {{ previewLoading ? 'Analyse en cours…' : 'Analyser le lien' }}
            </Button>
          </div>
        </form>

        <article v-if="draft" class="import-preview-card">
          <header class="import-preview-card__head">
            <div>
              <p class="import-preview-card__source">
                {{ draft.sourceHost }} ·
                {{
                  draft.strategy === 'site-adapter' ? 'Adaptateur dédié' : 'Schéma Google Recipe'
                }}
              </p>
              <h3>{{ draft.title }}</h3>
            </div>
            <div class="import-preview-card__actions">
              <Button type="button" :loading="savingDraft" @click="saveAnalyzedDraft">
                <Check :size="16" aria-hidden="true" />
                {{ savingDraft ? 'Enregistrement…' : 'Ajouter à ma bibliothèque' }}
              </Button>
              <a
                class="import-external-link"
                :href="draft.sourceUrl"
                target="_blank"
                rel="noopener noreferrer"
              >
                Voir la source
                <ExternalLink :size="15" aria-hidden="true" />
              </a>
            </div>
          </header>

          <div
            v-if="draft.servings && draft.servings !== defaultServings"
            class="import-servings-banner"
          >
            <span>
              {{
                keepOriginalServings
                  ? `Quantités d’origine conservées (${draft.servings} pers.)`
                  : `Quantités adaptées automatiquement de ${draft.servings} à ${defaultServings} pers. (foyer)`
              }}
            </span>
            <button
              type="button"
              class="import-servings-banner__btn"
              @click="keepOriginalServings = !keepOriginalServings"
            >
              {{
                keepOriginalServings
                  ? `Adapter pour ${defaultServings} pers.`
                  : `Garder ${draft.servings} pers.`
              }}
            </button>
          </div>

          <RecipeDraftContent v-if="displayedDraft" :draft="displayedDraft" />
        </article>
      </TabsContent>
    </TabsRoot>

    <ModalDialog
      v-model:open="modalOpen"
      :title="modalDraft?.title ?? modalItem?.title ?? 'Aperçu de la recette'"
      :badge="modalItem?.sourceLabel ?? null"
      close-label="Fermer l’aperçu"
    >
      <div v-if="modalLoading" class="import-modal-loading" role="status">
        Récupération de la fiche complète (ingrédients et étapes)…
      </div>
      <div v-else-if="modalError" class="import-error" role="alert">Erreur : {{ modalError }}</div>
      <template v-else-if="modalDraft && displayedModalDraft">
        <div
          v-if="modalDraft.servings && modalDraft.servings !== defaultServings"
          class="import-servings-banner"
        >
          <span>
            {{
              keepOriginalServings
                ? `Quantités d’origine conservées (${modalDraft.servings} pers.)`
                : `Quantités adaptées de ${modalDraft.servings} à ${defaultServings} pers. (foyer)`
            }}
          </span>
          <button
            type="button"
            class="import-servings-banner__btn"
            @click="keepOriginalServings = !keepOriginalServings"
          >
            {{
              keepOriginalServings
                ? `Adapter pour ${defaultServings} pers.`
                : `Garder ${modalDraft.servings} pers.`
            }}
          </button>
        </div>
        <RecipeDraftContent :draft="displayedModalDraft" />
      </template>

      <template #footer>
        <a
          v-if="modalItem"
          class="import-external-link"
          :href="modalItem.url"
          target="_blank"
          rel="noopener noreferrer"
        >
          Ouvrir sur {{ modalItem.sourceLabel }}
          <ExternalLink :size="15" aria-hidden="true" />
        </a>
        <div class="import-modal-actions">
          <Button type="button" variant="secondary" @click="modalOpen = false">Fermer</Button>
          <Button v-if="modalDraft" type="button" :loading="modalSaving" @click="importFromModal">
            <Download :size="15" aria-hidden="true" />
            {{ modalSaving ? 'Importation…' : 'Importer dans ma bibliothèque' }}
          </Button>
        </div>
      </template>
    </ModalDialog>
  </div>
</template>

<style scoped>
.recipe-import {
  display: grid;
  gap: var(--q-space-6);
  min-width: 0;
}
.recipe-import__top {
  display: grid;
  gap: var(--q-space-3);
}
.recipe-import__heading h2 {
  margin: 0;
  font-family: var(--q-font-display);
  font-size: var(--q-type-h2);
  font-weight: 800;
  line-height: var(--q-line-heading);
}
.recipe-import__heading p {
  margin: var(--q-space-2) 0 0;
  max-width: 68ch;
  color: var(--q-forest);
}

.import-tabs {
  display: grid;
  gap: var(--q-space-6);
}
.import-tabs__list {
  display: inline-flex;
  flex-wrap: wrap;
  width: fit-content;
  gap: var(--q-space-1);
  padding: 4px;
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-card);
  background: var(--q-peach);
}
.import-tabs__trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-4);
  border: 0;
  border-radius: var(--q-radius-control);
  background: transparent;
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-label);
  font-weight: 700;
}
.import-tabs__trigger:hover:not(.is-active) {
  background: var(--q-shoot);
}
.import-tabs__trigger.is-active {
  background: var(--q-forest);
  color: var(--q-peach);
}

.import-panel {
  display: grid;
  gap: var(--q-space-6);
}

.import-url-form {
  display: grid;
  gap: var(--q-space-4);
  max-width: 48rem;
  padding: var(--q-space-6);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-card);
  background: var(--q-peach);
}
.import-url-form__actions {
  display: flex;
  justify-content: flex-start;
}

.import-preview-card {
  display: grid;
  gap: var(--q-space-4);
  padding: var(--q-space-6);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-card);
  background: var(--q-peach);
  color: var(--q-forest);
}
.import-preview-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--q-space-4);
}
.import-preview-card__head h3 {
  margin: var(--q-space-1) 0 0;
  font-family: var(--q-font-display);
  font-size: var(--q-type-h3);
  font-weight: 800;
}
.import-preview-card__source {
  margin: 0;
  font-size: var(--q-type-metadata);
  font-weight: 700;
  color: var(--q-leaf);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.import-preview-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--q-space-3);
}

.import-external-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: var(--q-touch-target);
  padding-inline: var(--q-space-2);
  border-radius: var(--q-radius-control);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-weight: 700;
  text-decoration: underline;
  text-decoration-color: var(--q-terracotta);
  text-underline-offset: 0.2em;
}

.import-servings-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--q-space-2);
  padding: var(--q-space-2) var(--q-space-3);
  border-radius: var(--q-radius-control);
  background: var(--q-shoot);
  border: 1px solid var(--q-leaf);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-weight: 600;
}

.import-servings-banner__btn {
  padding: 0.25rem 0.65rem;
  border-radius: var(--q-radius-control);
  border: 1px solid var(--q-forest);
  background: var(--q-peach);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 700;
  cursor: pointer;
}

.catalog-filters-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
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

.catalog-filters-toggle:hover {
  background: var(--q-shoot);
}

.catalog-filters-toggle.is-active {
  background: var(--q-forest);
  border-color: var(--q-forest);
  color: var(--q-peach);
}

.catalog-source-pill__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.35rem;
  padding: 0 0.3rem;
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.catalog-source-pill.is-active .catalog-source-pill__badge {
  background: var(--q-shoot);
  color: var(--q-forest);
}

.catalog-source-pill.is-failed {
  border-color: var(--q-tomato);
}

.catalog-filters-panel {
  display: grid;
  gap: var(--q-space-3);
  padding: var(--q-space-4);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-card);
  background: var(--q-peach);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
}

.catalog-filters-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--q-space-2);
}

.catalog-filters-row--controls {
  padding-top: var(--q-space-2);
  border-top: 1px solid var(--q-sage);
  gap: var(--q-space-3);
}

.catalog-meal-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-2);
}

.catalog-filter-chip {
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-metadata);
  font-weight: 700;
  cursor: pointer;
  transition: background-color var(--q-duration-fast) var(--q-ease-standard);
}

.catalog-filter-chip:hover {
  background: var(--q-shoot);
}

.catalog-filter-chip.is-active {
  background: var(--q-forest);
  border-color: var(--q-forest);
  color: var(--q-peach);
}

.catalog-filters-bar__group {
  display: inline-flex;
  align-items: center;
  gap: var(--q-space-2);
  font-weight: 700;
}

.catalog-filters-bar__group select,
.catalog-exclude-input {
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-2);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-body-small);
  font-weight: 600;
}

.catalog-exclude-input {
  width: 11.5rem;
}

.catalog-reset-btn {
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border: 1px solid var(--q-terracotta);
  border-radius: var(--q-radius-control);
  background: var(--q-sage);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 800;
  cursor: pointer;
}

.catalog-reset-btn:hover {
  background: var(--q-shoot);
}

.catalog-filters-bar__count {
  margin-left: auto;
  color: var(--q-leaf);
  font-size: var(--q-type-metadata);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.catalog-load-more {
  display: flex;
  justify-content: center;
  padding-top: var(--q-space-2);
}
.import-external-link:hover {
  color: var(--q-leaf);
}

.catalog-search-bar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-3);
  max-width: 48rem;
}

.catalog-search-input {
  display: grid;
  flex: 1 1 18rem;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: var(--q-space-2);
  min-height: var(--q-touch-target);
  padding-inline: var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
}
.catalog-search-input:focus-within {
  outline: 3px solid var(--q-focus);
  outline-offset: 2px;
}
.catalog-search-input input {
  width: 100%;
  min-height: var(--q-touch-target);
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--q-forest);
}

.catalog-sources {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-2);
}

.catalog-source-pill {
  min-height: var(--q-touch-target);
  padding: 0 var(--q-space-3);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
  color: var(--q-forest);
  font-family: var(--q-font-display);
  font-size: var(--q-type-label);
  font-weight: 700;
}
.catalog-source-pill.is-active {
  background: var(--q-forest);
  border-color: var(--q-forest);
  color: var(--q-peach);
}

.catalog-statuses {
  display: flex;
  flex-wrap: wrap;
  gap: var(--q-space-2);
}

.catalog-status-chip {
  padding: 0.25rem 0.65rem;
  border-radius: var(--q-radius-control);
  background: var(--q-shoot);
  color: var(--q-forest);
  font-size: var(--q-type-metadata);
  font-weight: 700;
}
.catalog-status-chip.is-failed {
  background: var(--q-peach);
  border: 1px solid var(--q-tomato);
}

.import-error {
  margin: 0;
  padding: var(--q-space-3) var(--q-space-4);
  border: 2px solid var(--q-tomato);
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
  color: var(--q-forest);
  font-weight: 700;
}

.import-empty,
.import-modal-loading {
  padding: var(--q-space-6);
  border-radius: var(--q-radius-card);
  background: var(--q-shoot);
  color: var(--q-forest);
  font-weight: 600;
}

.catalog-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
  gap: var(--q-space-4);
}

.catalog-import-btn {
  width: 100%;
  flex: 1;
}

.import-modal-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--q-space-2);
}

.catalog-ext-link {
  display: grid;
  place-items: center;
  width: var(--q-touch-target);
  height: var(--q-touch-target);
  border: 1px solid var(--q-leaf);
  border-radius: var(--q-radius-control);
  background: var(--q-peach);
  color: var(--q-forest);
}
.catalog-ext-link:hover {
  background: var(--q-shoot);
}
</style>
