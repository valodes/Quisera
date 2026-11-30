import { randomUUID } from 'node:crypto'
import { asc, eq, inArray, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { LRUCache } from 'lru-cache'
import { z } from 'zod'
import { type ApiHonoEnvironment, requireSession } from '../app.js'
import type { AuthInstance } from '../auth.js'
import type { DatabaseClient } from '../db/connection.js'
import { fridgeItem, recipe, recipeFavorite, recipeIngredient } from '../db/schema.js'
import { type ExternalCatalogItem, searchExternalCatalog } from '../recipes/catalog-search.js'
import {
  buildWebSearchCombinations,
  foldFrench,
  matchRecipesWithFridge,
  normalizeIngredientForMatch,
  parseFridgeQuickInput,
} from './matcher.js'

const fridgeZoneSchema = z.enum(['fridge', 'pantry', 'freezer'])
const civilDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (AAAA-MM-JJ).')

const createFridgeItemSchema = z
  .object({
    input: z.string().trim().min(1).max(160).optional(),
    inputs: z.array(z.string().trim().min(1).max(160)).min(1).max(20).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    quantity: z.string().trim().max(32).nullable().optional(),
    unit: z.string().trim().max(32).nullable().optional(),
    zone: fridgeZoneSchema.default('fridge'),
    expiresOn: civilDateSchema.nullable().optional(),
  })
  .refine((data) => Boolean(data.input || data.name || (data.inputs && data.inputs.length > 0)), {
    message: 'Un ingrédient est requis.',
  })

const updateFridgeItemSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  quantity: z.string().trim().max(32).nullable().optional(),
  unit: z.string().trim().max(32).nullable().optional(),
  zone: fridgeZoneSchema.optional(),
  expiresOn: civilDateSchema.nullable().optional(),
})

export type OffBarcodeProduct = {
  name: string
  quantity: string | null
  unit: string | null
  zone: 'fridge' | 'pantry' | 'freezer'
  imageUrl: string | null
}

export type FridgeRoutesDependencies = {
  fetchOffSuggestions?: (query: string) => Promise<string[]>
  fetchOffBarcode?: (code: string) => Promise<OffBarcodeProduct | null>
  searchCatalog?: (query: string) => Promise<{ items: ExternalCatalogItem[] }>
  now?: () => Date
}

const offSuggestionsCache = new LRUCache<string, string[]>({
  max: 200,
  ttl: 10 * 60 * 1000,
})

const offBarcodeCache = new LRUCache<string, { product: OffBarcodeProduct | null }>({
  max: 300,
  ttl: 60 * 60 * 1000,
})

function inferZoneFromOffCategories(tags: readonly string[]): 'fridge' | 'pantry' | 'freezer' {
  const joined = tags.join(' ').toLowerCase()
  if (
    joined.includes('frozen') ||
    joined.includes('surgel') ||
    joined.includes('ice-cream') ||
    joined.includes('glace')
  ) {
    return 'freezer'
  }
  if (
    joined.includes('pasta') ||
    joined.includes('pates') ||
    joined.includes('canned') ||
    joined.includes('conserve') ||
    joined.includes('cereal') ||
    joined.includes('biscuit') ||
    joined.includes('spread') ||
    joined.includes('sauce') ||
    joined.includes('condiment') ||
    joined.includes('spice') ||
    joined.includes('epice') ||
    joined.includes('flour') ||
    joined.includes('farine') ||
    joined.includes('rice') ||
    joined.includes('riz') ||
    joined.includes('snack') ||
    joined.includes('chocolate') ||
    joined.includes('coffee') ||
    joined.includes('tea') ||
    joined.includes('oil') ||
    joined.includes('huile') ||
    joined.includes('vinegar') ||
    joined.includes('dry') ||
    joined.includes('sec')
  ) {
    return 'pantry'
  }
  return 'fridge'
}

function parseOffQuantity(raw: string | undefined): {
  quantity: string | null
  unit: string | null
} {
  if (!raw) return { quantity: null, unit: null }
  const match = /(\d+(?:[.,]\d+)?)\s*(kg|g|gr|mg|ml|cl|dl|l)\b/i.exec(raw.trim())
  if (!match) return { quantity: null, unit: null }
  return {
    quantity: match[1]!.replace('.', ','),
    unit: match[2]!.toLowerCase() === 'l' ? 'L' : match[2]!.toLowerCase(),
  }
}

async function defaultFetchOffBarcode(code: string): Promise<OffBarcodeProduct | null> {
  const cached = offBarcodeCache.get(code)
  if (cached) {
    return cached.product
  }
  const url = `https://fr.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=product_name,product_name_fr,generic_name_fr,quantity,categories_tags,image_small_url`
  const response = await fetch(url, {
    signal: AbortSignal.timeout(3000),
    headers: {
      accept: 'application/json',
      'user-agent': 'Quisera/1.0 (private household app)',
    },
  })
  if (!response.ok) return null
  const body = (await response.json().catch(() => null)) as {
    status?: number
    product?: {
      product_name_fr?: string
      product_name?: string
      generic_name_fr?: string
      quantity?: string
      categories_tags?: string[]
      image_small_url?: string
    }
  } | null
  if (!body || body.status !== 1 || !body.product) {
    offBarcodeCache.set(code, { product: null })
    return null
  }
  const rawName = (
    body.product.product_name_fr ||
    body.product.product_name ||
    body.product.generic_name_fr ||
    ''
  ).trim()
  if (!rawName) {
    offBarcodeCache.set(code, { product: null })
    return null
  }
  const { quantity, unit } = parseOffQuantity(body.product.quantity)
  const product: OffBarcodeProduct = {
    name: capitalizeSuggestion(rawName),
    quantity,
    unit,
    zone: inferZoneFromOffCategories(body.product.categories_tags ?? []),
    imageUrl: body.product.image_small_url ?? null,
  }
  offBarcodeCache.set(code, { product })
  return product
}

async function defaultFetchOffSuggestions(query: string): Promise<string[]> {
  const key = foldFrench(query)
  if (key.length < 2) return []

  const cached = offSuggestionsCache.get(key)
  if (cached) return cached

  const url = `https://fr.openfoodfacts.org/cgi/suggest.pl?tagtype=ingredients&lc=fr&string=${encodeURIComponent(query)}`
  const response = await fetch(url, {
    signal: AbortSignal.timeout(1500),
    headers: {
      accept: 'application/json',
      'user-agent': 'Quisera/1.0 (private household app)',
    },
  })
  if (!response.ok) return []

  const data = (await response.json()) as unknown
  if (!Array.isArray(data)) return []
  const cleaned = data
    .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
    .slice(0, 12)
  offSuggestionsCache.set(key, cleaned)
  return cleaned
}

function capitalizeSuggestion(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
}

function parseSimpleQuantity(value: string | null): number | null {
  if (!value) return null
  const normalized = value.trim().replace(',', '.')
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function formatMergedQuantity(value: number): string {
  if (Number.isInteger(value)) return String(value)
  return String(Number(value.toFixed(2))).replace('.', ',')
}

function toCivilToday(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function createFridgeRoutes(
  database: DatabaseClient,
  auth: AuthInstance,
  deps: FridgeRoutesDependencies = {},
) {
  const routes = new Hono<ApiHonoEnvironment>()
  const fetchOffSuggestions = deps.fetchOffSuggestions ?? defaultFetchOffSuggestions
  const fetchOffBarcode = deps.fetchOffBarcode ?? defaultFetchOffBarcode
  const searchCatalog =
    deps.searchCatalog ?? ((query: string) => searchExternalCatalog('all', query, 4))
  const getNow = deps.now ?? (() => new Date())

  routes.use('*', requireSession(auth))

  function upsertOneFridgeItem(entry: {
    name: string
    quantity: string | null
    unit: string | null
    zone: 'fridge' | 'pantry' | 'freezer'
    expiresOn: string | null
  }) {
    const normalizedName = normalizeIngredientForMatch(entry.name) || foldFrench(entry.name)
    const now = getNow()

    const candidates = database
      .select()
      .from(fridgeItem)
      .where(eq(fridgeItem.normalizedName, normalizedName))
      .all()

    const normalizedUnit = foldFrench(entry.unit ?? '')
    const mergeTarget = candidates.find(
      (candidate) =>
        candidate.zone === entry.zone &&
        (candidate.expiresOn ?? null) === entry.expiresOn &&
        foldFrench(candidate.unit ?? '') === normalizedUnit,
    )

    if (mergeTarget) {
      const existingQty = parseSimpleQuantity(mergeTarget.quantity)
      const incomingQty = parseSimpleQuantity(entry.quantity)
      const mergedQuantity =
        existingQty !== null && incomingQty !== null
          ? formatMergedQuantity(existingQty + incomingQty)
          : (entry.quantity ?? mergeTarget.quantity)

      database
        .update(fridgeItem)
        .set({
          quantity: mergedQuantity,
          updatedAt: now,
        })
        .where(eq(fridgeItem.id, mergeTarget.id))
        .run()

      const updated = database
        .select()
        .from(fridgeItem)
        .where(eq(fridgeItem.id, mergeTarget.id))
        .get()!

      return { item: updated, merged: true }
    }

    const id = randomUUID()
    database
      .insert(fridgeItem)
      .values({
        id,
        name: entry.name,
        normalizedName,
        quantity: entry.quantity,
        unit: entry.unit,
        zone: entry.zone,
        expiresOn: entry.expiresOn,
        createdAt: now,
        updatedAt: now,
      })
      .run()

    const created = database.select().from(fridgeItem).where(eq(fridgeItem.id, id)).get()!
    return { item: created, merged: false }
  }

  routes.get('/', (context) => {
    const items = database
      .select()
      .from(fridgeItem)
      .orderBy(
        sql`CASE WHEN ${fridgeItem.expiresOn} IS NULL THEN 1 ELSE 0 END`,
        asc(fridgeItem.expiresOn),
        asc(fridgeItem.name),
      )
      .all()

    return context.json({ items })
  })

  routes.post('/', async (context) => {
    const parsedBody = createFridgeItemSchema.safeParse(await context.req.json().catch(() => null))
    if (!parsedBody.success) {
      return context.json(
        { error: parsedBody.error.issues[0]?.message ?? 'Ingrédient invalide.' },
        400,
      )
    }

    const data = parsedBody.data
    if (data.inputs && data.inputs.length > 0) {
      const results = data.inputs
        .map((raw) => parseFridgeQuickInput(raw))
        .filter((parsed) => parsed.name.length > 0)
        .map((parsed) =>
          upsertOneFridgeItem({
            name: parsed.name,
            quantity: parsed.quantity,
            unit: parsed.unit,
            zone: data.zone,
            expiresOn: data.expiresOn ?? null,
          }),
        )

      if (results.length === 0) {
        return context.json({ error: 'Aucun ingrédient valide trouvé.' }, 400)
      }

      return context.json(
        {
          items: results.map((r) => r.item),
          mergedCount: results.filter((r) => r.merged).length,
        },
        201,
      )
    }

    const parsedInput = data.input ? parseFridgeQuickInput(data.input) : null
    const name = (data.name ?? parsedInput?.name ?? '').trim()
    if (!name) {
      return context.json({ error: 'Le nom de l’ingrédient est requis.' }, 400)
    }

    const quantity =
      data.quantity !== undefined ? data.quantity || null : (parsedInput?.quantity ?? null)
    const unit = data.unit !== undefined ? data.unit || null : (parsedInput?.unit ?? null)
    const result = upsertOneFridgeItem({
      name,
      quantity,
      unit,
      zone: data.zone,
      expiresOn: data.expiresOn ?? null,
    })

    return context.json(result, result.merged ? 200 : 201)
  })

  routes.get('/barcode/:code', async (context) => {
    const code = context.req.param('code').trim()
    if (!/^\d{8,14}$/.test(code)) {
      return context.json({ error: 'Code-barres invalide (8 à 14 chiffres attendus).' }, 400)
    }
    try {
      const product = await fetchOffBarcode(code)
      if (!product) {
        return context.json({ error: 'Produit introuvable sur Open Food Facts.' }, 404)
      }
      return context.json({ product: { barcode: code, ...product } })
    } catch {
      return context.json({ error: 'Open Food Facts est temporairement indisponible.' }, 502)
    }
  })

  routes.patch('/:id', async (context) => {
    const id = context.req.param('id')
    const existing = database.select().from(fridgeItem).where(eq(fridgeItem.id, id)).get()
    if (!existing) {
      return context.json({ error: 'Ingrédient introuvable.' }, 404)
    }

    const parsedBody = updateFridgeItemSchema.safeParse(await context.req.json().catch(() => null))
    if (!parsedBody.success) {
      return context.json(
        { error: parsedBody.error.issues[0]?.message ?? 'Mise à jour invalide.' },
        400,
      )
    }

    const data = parsedBody.data
    const nextName = data.name ?? existing.name
    const nextNormalized =
      data.name !== undefined
        ? normalizeIngredientForMatch(nextName) || foldFrench(nextName)
        : existing.normalizedName

    database
      .update(fridgeItem)
      .set({
        name: nextName,
        normalizedName: nextNormalized,
        quantity: data.quantity !== undefined ? data.quantity || null : existing.quantity,
        unit: data.unit !== undefined ? data.unit || null : existing.unit,
        zone: data.zone ?? existing.zone,
        expiresOn: data.expiresOn !== undefined ? data.expiresOn : existing.expiresOn,
        updatedAt: getNow(),
      })
      .where(eq(fridgeItem.id, id))
      .run()

    const updated = database.select().from(fridgeItem).where(eq(fridgeItem.id, id)).get()
    return context.json({ item: updated })
  })

  routes.delete('/:id', (context) => {
    const id = context.req.param('id')
    const existing = database.select().from(fridgeItem).where(eq(fridgeItem.id, id)).get()
    if (!existing) {
      return context.json({ error: 'Ingrédient introuvable.' }, 404)
    }
    database.delete(fridgeItem).where(eq(fridgeItem.id, id)).run()
    return context.body(null, 204)
  })

  routes.get('/suggest', async (context) => {
    const query = (context.req.query('q') ?? '').trim()
    const foldedQuery = foldFrench(query)
    if (foldedQuery.length < 2) {
      return context.json({ suggestions: [] })
    }

    const localRows = database
      .selectDistinct({ name: recipeIngredient.name })
      .from(recipeIngredient)
      .where(sql`fold_fr(${recipeIngredient.name}) LIKE ${`%${foldedQuery}%`}`)
      .limit(8)
      .all()

    let offResults: string[] = []
    try {
      offResults = await fetchOffSuggestions(query)
    } catch {
      // Progressive enhancement: silently degrade to local recipe ingredients
      offResults = []
    }

    const seen = new Set<string>()
    const suggestions: string[] = []

    for (const raw of [...localRows.map((row) => row.name), ...offResults]) {
      const display = capitalizeSuggestion(raw)
      const key = foldFrench(display)
      if (!key || seen.has(key)) continue
      seen.add(key)
      suggestions.push(display)
      if (suggestions.length >= 10) break
    }

    return context.json({ suggestions })
  })

  routes.get('/matches', (context) => {
    const includeStaples = context.req.query('includeStaples') === 'true'
    const itemIdsParam = (context.req.query('itemIds') ?? '').trim()
    const selectedIds = itemIdsParam
      ? itemIdsParam
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean)
      : null

    const items = selectedIds?.length
      ? database.select().from(fridgeItem).where(inArray(fridgeItem.id, selectedIds)).all()
      : database.select().from(fridgeItem).all()

    if (items.length === 0) {
      return context.json({ matches: [], fridgeItemCount: 0 })
    }

    // House recipes + Quitoque recipes favorited by any household member
    const householdFavIds = new Set(
      database
        .selectDistinct({ recipeId: recipeFavorite.recipeId })
        .from(recipeFavorite)
        .all()
        .map((row) => row.recipeId),
    )

    const allRecipes = database.select({ id: recipe.id, source: recipe.source }).from(recipe).all()

    const eligibleRecipeIds = allRecipes
      .filter((row) => row.source === 'house' || householdFavIds.has(row.id))
      .map((row) => row.id)

    if (eligibleRecipeIds.length === 0) {
      return context.json({ matches: [], fridgeItemCount: items.length })
    }

    const ingredientRows = database
      .select({ recipeId: recipeIngredient.recipeId, name: recipeIngredient.name })
      .from(recipeIngredient)
      .where(inArray(recipeIngredient.recipeId, eligibleRecipeIds))
      .all()

    const ingredientsByRecipe = new Map<string, string[]>()
    for (const row of ingredientRows) {
      const list = ingredientsByRecipe.get(row.recipeId) ?? []
      list.push(row.name)
      ingredientsByRecipe.set(row.recipeId, list)
    }

    const recipesForMatching = eligibleRecipeIds.map((id) => ({
      id,
      ingredients: ingredientsByRecipe.get(id) ?? [],
    }))

    const matches = matchRecipesWithFridge(items, recipesForMatching, {
      today: toCivilToday(getNow()),
      includeStaples,
    })

    return context.json({ matches, fridgeItemCount: items.length })
  })

  routes.get('/discover', async (context) => {
    const itemIdsParam = (context.req.query('itemIds') ?? '').trim()
    const rawIds = itemIdsParam
      ? itemIdsParam
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean)
          .slice(0, 3)
      : []

    const selectedItems = rawIds.length
      ? (() => {
          const rows = database
            .select()
            .from(fridgeItem)
            .where(inArray(fridgeItem.id, rawIds))
            .all()
          const byId = new Map(rows.map((row) => [row.id, row]))
          return rawIds
            .map((id) => byId.get(id))
            .filter((row): row is NonNullable<typeof row> => Boolean(row))
        })()
      : database
          .select()
          .from(fridgeItem)
          .orderBy(
            sql`CASE WHEN ${fridgeItem.expiresOn} IS NULL THEN 1 ELSE 0 END`,
            asc(fridgeItem.expiresOn),
          )
          .limit(3)
          .all()

    if (selectedItems.length === 0) {
      return context.json({ items: [], queriesRun: 0, selectedIngredients: [] })
    }

    const ingredientNames = selectedItems.map((item) => item.name)
    const combinations = buildWebSearchCombinations(ingredientNames)

    const settled = await Promise.allSettled(
      combinations.map(async (combo) => {
        const query = combo.map((name) => normalizeIngredientForMatch(name) || name).join(' ')
        const result = await searchCatalog(query)
        return { combo, items: result.items }
      }),
    )

    const byUrl = new Map<string, ExternalCatalogItem & { matchedIngredients: string[] }>()

    for (const outcome of settled) {
      if (outcome.status !== 'fulfilled') continue
      const { combo, items } = outcome.value
      for (const item of items) {
        const existing = byUrl.get(item.url)
        if (!existing || combo.length > existing.matchedIngredients.length) {
          byUrl.set(item.url, {
            ...item,
            matchedIngredients: combo,
          })
        }
      }
    }

    const deduped = [...byUrl.values()].toSorted((a, b) => {
      if (b.matchedIngredients.length !== a.matchedIngredients.length) {
        return b.matchedIngredients.length - a.matchedIngredients.length
      }
      return a.title.localeCompare(b.title, 'fr')
    })

    return context.json({
      items: deduped.slice(0, 30),
      queriesRun: combinations.length,
      selectedIngredients: ingredientNames,
    })
  })

  return routes
}
