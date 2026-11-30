import * as cheerio from 'cheerio'
import { XMLParser } from 'fast-xml-parser'
import { LRUCache } from 'lru-cache'
import MiniSearch from 'minisearch'
import { decodeHtmlEntities, importRecipeFromUrl } from './importer.js'

export type CatalogSourceId =
  | 'jow'
  | 'marmiton'
  | '750g'
  | 'cuisineaz'
  | 'hervecuisine'
  | 'journaldesfemmes'
  | 'ricardo'
  | 'regal'
  | 'odelices'
  | 'ptitchef'
  | 'lesfoodies'
  | 'chefsimon'

export type CatalogSearchSort = 'relevance' | 'time' | 'title'

export type CatalogSearchOptions = {
  maxMinutes?: number | null | undefined
  withImageOnly?: boolean | undefined
  sort?: CatalogSearchSort | undefined
}

export type ExternalCatalogItem = {
  source: CatalogSourceId
  sourceLabel: string
  title: string
  url: string
  imageUrl: string | null
  description?: string | null
  totalMinutes?: number | null
  caloriesKcal?: number | null
}

export type CatalogSourceStatus = {
  source: CatalogSourceId
  label: string
  ok: boolean
  count: number
}

const DEFAULT_HEADERS = {
  'user-agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'accept-language': 'fr-FR,fr;q=0.9,en;q=0.5',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
}

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function titleFromSlug(url: string): string {
  try {
    const pathname = new URL(url).pathname
    const last = pathname.split('/').filter(Boolean).at(-1) ?? ''
    const cleaned = last
      .replace(/^recette[_-]/i, '')
      .replace(/(?:[_-]\d+|[_-]r\d+)?\.(?:aspx|htm|html)$/i, '')
      .replace(/-[a-z0-9]{15,}$/i, '')
      .replace(/-\d+$/, '')
      .replace(/[-_]+/g, ' ')
      .trim()
    if (!cleaned) return 'Recette'
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
  } catch {
    return 'Recette'
  }
}

function resolveImgUrl(raw: string | undefined, baseUrl: string): string | null {
  if (!raw || raw.startsWith('data:')) return null
  try {
    const url = new URL(raw.trim(), baseUrl)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null
  } catch {
    return null
  }
}

function extractCardMinutes(textSnippet: string): number | null {
  const hourMinMatch = /(\d{1,2})\s*h\s*(\d{1,2})?(?:\s*min)?\b/i.exec(textSnippet)
  if (hourMinMatch?.[1]) {
    const hours = Number.parseInt(hourMinMatch[1], 10)
    const mins = hourMinMatch[2] ? Number.parseInt(hourMinMatch[2], 10) : 0
    const total = hours * 60 + mins
    if (total > 0 && total <= 720) return total
  }
  const minMatch = /\b(\d{1,3})\s*min(?:utes?)?\b/i.exec(textSnippet)
  if (minMatch?.[1]) {
    const mins = Number.parseInt(minMatch[1], 10)
    if (mins > 0 && mins <= 720) return mins
  }
  return null
}

// --- Jow (XMLParser + MiniSearch + LRUCache) ---
export type JowIndexEntry = ExternalCatalogItem & { normalizedSearch: string }

const xmlParser = new XMLParser({
  ignoreAttributes: true,
  trimValues: true,
  parseTagValue: false,
  isArray: (name) => name === 'url' || name === 'video:video' || name === 'image:image',
})

function firstXmlString(node: unknown): string | undefined {
  if (typeof node === 'string') return node.trim() || undefined
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = firstXmlString(item)
      if (found) return found
    }
  }
  return undefined
}

export function parseJowSitemapXml(xml: string): JowIndexEntry[] {
  const entries: JowIndexEntry[] = []
  const seen = new Set<string>()

  let parsed: Record<string, unknown>
  try {
    parsed = xmlParser.parse(xml) as Record<string, unknown>
  } catch {
    return entries
  }

  const urlset = parsed['urlset']
  if (!urlset || typeof urlset !== 'object') return entries
  const urls = (urlset as Record<string, unknown>)['url']
  if (!Array.isArray(urls)) return entries

  for (const item of urls) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const url = firstXmlString(record['loc'])
    if (!url || !url.includes('/recipes/') || seen.has(url)) continue
    seen.add(url)

    const videoNode = Array.isArray(record['video:video'])
      ? (record['video:video'][0] as Record<string, unknown> | undefined)
      : undefined
    const imageNode = Array.isArray(record['image:image'])
      ? (record['image:image'][0] as Record<string, unknown> | undefined)
      : undefined

    const rawTitle =
      firstXmlString(videoNode?.['video:title']) ??
      firstXmlString(imageNode?.['image:title']) ??
      firstXmlString(record['video:title']) ??
      firstXmlString(record['image:title'])
    const rawImg =
      firstXmlString(imageNode?.['image:loc']) ??
      firstXmlString(videoNode?.['video:thumbnail_loc']) ??
      firstXmlString(record['image:loc']) ??
      firstXmlString(record['video:thumbnail_loc'])
    const rawDesc =
      firstXmlString(videoNode?.['video:description']) ??
      firstXmlString(imageNode?.['image:caption']) ??
      firstXmlString(record['video:description']) ??
      firstXmlString(record['image:caption'])

    const title = rawTitle ? decodeHtmlEntities(rawTitle).slice(0, 120) : titleFromSlug(url)
    const description = rawDesc ? decodeHtmlEntities(rawDesc).slice(0, 180) : null
    const imageUrl = resolveImgUrl(rawImg, 'https://jow.fr')

    entries.push({
      source: 'jow',
      sourceLabel: 'Jow',
      title,
      url,
      imageUrl,
      description,
      normalizedSearch: normalizeSearchText(`${title} ${description ?? ''}`),
    })
  }

  return entries
}

type JowIndexedCatalog = {
  byUrl: Map<string, JowIndexEntry>
  index: MiniSearch<{ url: string; title: string; description: string }>
}

function buildJowSearchIndex(entries: JowIndexEntry[]): JowIndexedCatalog {
  const index = new MiniSearch<{ url: string; title: string; description: string }>({
    idField: 'url',
    fields: ['title', 'description'],
    processTerm: (term) => {
      const normalized = normalizeSearchText(term)
      return normalized.length >= 2 ? normalized : null
    },
    searchOptions: {
      boost: { title: 2 },
      prefix: true,
      fuzzy: 0.2,
      combineWith: 'AND',
    },
  })

  const byUrl = new Map<string, JowIndexEntry>()
  for (const entry of entries) {
    byUrl.set(entry.url, entry)
  }
  index.addAll(
    entries.map((entry) => ({
      url: entry.url,
      title: entry.title,
      description: entry.description ?? '',
    })),
  )

  return { byUrl, index }
}

const jowCatalogCache = new LRUCache<string, JowIndexedCatalog>({
  max: 1,
  ttl: 6 * 60 * 60 * 1000,
})

async function loadJowCatalog(fetchImplementation: typeof fetch): Promise<JowIndexedCatalog> {
  if (fetchImplementation === fetch) {
    const cached = jowCatalogCache.get('jow')
    if (cached) return cached
  }
  const res = await fetchImplementation('https://jow.fr/sitemap.xml', {
    headers: DEFAULT_HEADERS,
    redirect: 'follow',
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`Jow sitemap ${res.status}`)
  const built = buildJowSearchIndex(parseJowSitemapXml(await res.text()))
  if (fetchImplementation === fetch) {
    jowCatalogCache.set('jow', built)
  }
  return built
}

async function searchJowCatalog(
  query: string,
  limit: number,
  fetchImplementation: typeof fetch,
): Promise<ExternalCatalogItem[]> {
  const catalog = await loadJowCatalog(fetchImplementation)
  const hits = catalog.index.search(query)
  const results: ExternalCatalogItem[] = []

  for (const hit of hits) {
    const entry = catalog.byUrl.get(String(hit.id))
    if (!entry) continue
    results.push({
      source: entry.source,
      sourceLabel: entry.sourceLabel,
      title: entry.title,
      url: entry.url,
      imageUrl: entry.imageUrl,
      description: entry.description ?? null,
    })
    if (results.length >= limit) break
  }

  return results
}

function pickElementImage($el: ReturnType<cheerio.CheerioAPI>, baseUrl: string): string | null {
  const img = $el.find('img').first()
  if (img.length > 0) {
    const candidate = img.attr('data-src') ?? img.attr('src')
    const resolved = resolveImgUrl(candidate, baseUrl)
    if (resolved) return resolved
  }
  const source = $el
    .find('source[srcset]')
    .first()
    .attr('srcset')
    ?.split(/[\s,]+/)[0]
  return resolveImgUrl(source, baseUrl)
}

function extractAnchorCards(
  $: cheerio.CheerioAPI,
  baseUrl: string,
  urlPattern: RegExp,
  source: CatalogSourceId,
  sourceLabel: string,
  limit: number,
): ExternalCatalogItem[] {
  const items: ExternalCatalogItem[] = []
  const seen = new Set<string>()

  for (const element of $('a[href]').toArray()) {
    if (items.length >= limit) break
    const $a = $(element)
    const rawHref = $a.attr('href')?.trim()
    if (!rawHref) continue

    let resolved: string
    try {
      const parsed = new URL(rawHref, baseUrl)
      parsed.hash = ''
      resolved = parsed.toString()
    } catch {
      continue
    }
    if (!urlPattern.test(resolved) || seen.has(resolved)) continue

    const imageUrl = pickElementImage($a, baseUrl)
    const altText = $a.find('img[alt]').first().attr('alt')
    const textContent = decodeHtmlEntities($a.text())
    const title =
      (textContent.length >= 4 && textContent.length <= 120 ? textContent : null) ??
      (altText ? decodeHtmlEntities(altText) : null) ??
      titleFromSlug(resolved)

    seen.add(resolved)
    items.push({
      source,
      sourceLabel,
      title: title.slice(0, 120),
      url: resolved,
      imageUrl,
    })
  }

  return items
}

// --- Marmiton ---
export function parseMarmitonSearchHtml(html: string, limit: number): ExternalCatalogItem[] {
  const $ = cheerio.load(html)
  const items: ExternalCatalogItem[] = []
  const seen = new Set<string>()

  for (const element of $('script[type*="ld+json" i]').toArray()) {
    if (items.length >= limit) break
    try {
      const parsed: unknown = JSON.parse($(element).html() ?? '')
      const rawNodes = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as Record<string, unknown>)['@graph'])
          ? ((parsed as Record<string, unknown>)['@graph'] as unknown[])
          : [parsed]
      for (const node of rawNodes) {
        if (
          node &&
          typeof node !== 'string' &&
          typeof node === 'object' &&
          (node as Record<string, unknown>)['@type'] === 'ItemList'
        ) {
          const list = (node as Record<string, unknown>)['itemListElement']
          if (!Array.isArray(list)) continue
          for (const entry of list) {
            if (!entry || typeof entry !== 'object') continue
            const record = entry as Record<string, unknown>
            const rawUrl = record['url']
            if (typeof rawUrl !== 'string' || seen.has(rawUrl)) continue
            seen.add(rawUrl)
            const rawName = record['name']
            const rawImage = record['image']
            const imageUrl =
              typeof rawImage === 'string'
                ? resolveImgUrl(rawImage, 'https://www.marmiton.org')
                : Array.isArray(rawImage) && typeof rawImage[0] === 'string'
                  ? resolveImgUrl(rawImage[0], 'https://www.marmiton.org')
                  : null
            items.push({
              source: 'marmiton',
              sourceLabel: 'Marmiton',
              title:
                typeof rawName === 'string' && rawName.trim()
                  ? decodeHtmlEntities(rawName).slice(0, 120)
                  : titleFromSlug(rawUrl),
              url: rawUrl,
              imageUrl,
            })
            if (items.length >= limit) break
          }
        }
      }
    } catch {
      // Fallback to HTML cards below
    }
  }

  if (items.length > 0) return items.slice(0, limit)

  return extractAnchorCards(
    $,
    'https://www.marmiton.org',
    /^https:\/\/www\.marmiton\.org\/recettes\/recette_[^?#]+\.aspx$/i,
    'marmiton',
    'Marmiton',
    limit,
  )
}

// --- 750g ---
export function parse750gSearchHtml(html: string, limit: number): ExternalCatalogItem[] {
  const $ = cheerio.load(html)
  const items: ExternalCatalogItem[] = []
  const seen = new Set<string>()
  const urlPattern = /^https:\/\/www\.750g\.com\/[^"'?#]+-r\d+\.htm$/i

  for (const element of $('a[href]').toArray()) {
    if (items.length >= limit) break
    const $a = $(element)
    const rawHref = $a.attr('href')?.trim()
    if (!rawHref) continue

    let url: string
    try {
      url = new URL(rawHref, 'https://www.750g.com').toString()
    } catch {
      continue
    }
    if (!urlPattern.test(url) || seen.has(url)) continue
    seen.add(url)

    const $card = $a.closest('article, li, .card, .c-recipe-row')
    const $scope = $card.length > 0 ? $card : $a.parent().prevAll().addBack()
    let rawImg: string | undefined
    for (const imgEl of $scope.find('img').toArray()) {
      const src = $(imgEl).attr('data-src') ?? $(imgEl).attr('src')
      if (src?.startsWith('https://static.750g.com/images/')) {
        rawImg = src
      }
    }
    const imageUrl = rawImg
      ? resolveImgUrl(
          rawImg.replace('/images/145-110/', '/images/640-420/'),
          'https://www.750g.com',
        )
      : null

    const rawText = decodeHtmlEntities($a.text())
    const title = rawText.length >= 3 ? rawText.slice(0, 120) : titleFromSlug(url)
    const totalMinutes = extractCardMinutes($scope.text())

    items.push({
      source: '750g',
      sourceLabel: '750g',
      title,
      url,
      imageUrl,
      ...(totalMinutes !== null ? { totalMinutes } : {}),
    })
  }

  return items
}

// --- CuisineAZ ---
export function parseCuisineAzSearchHtml(html: string, limit: number): ExternalCatalogItem[] {
  const $ = cheerio.load(html)
  const items: ExternalCatalogItem[] = []
  const seen = new Set<string>()
  const linkPattern = /^(?:https:\/\/www\.cuisineaz\.com)?\/recettes\/[^"'?#]+-\d+\.aspx$/i

  for (const articleEl of $('article.searchResult').toArray()) {
    if (items.length >= limit) break
    const $card = $(articleEl)
    let matchedLink: ReturnType<cheerio.CheerioAPI> | null = null
    let resolvedUrl = ''

    for (const linkEl of $card.find('a[href]').toArray()) {
      const href = $(linkEl).attr('href')?.trim() ?? ''
      if (!linkPattern.test(href)) continue
      try {
        resolvedUrl = new URL(href, 'https://www.cuisineaz.com').toString()
        matchedLink = $(linkEl)
        break
      } catch {
        continue
      }
    }

    if (!matchedLink || !resolvedUrl || seen.has(resolvedUrl)) continue
    seen.add(resolvedUrl)

    const imageUrl = pickElementImage($card, 'https://www.cuisineaz.com')
    const rawTitle = decodeHtmlEntities(matchedLink.text())
      .replace(/^Recette\s*:\s*/i, '')
      .trim()
    const totalMinutes = extractCardMinutes($card.text())

    items.push({
      source: 'cuisineaz',
      sourceLabel: 'CuisineAZ',
      title: (rawTitle || titleFromSlug(resolvedUrl)).slice(0, 120),
      url: resolvedUrl,
      imageUrl,
      ...(totalMinutes !== null ? { totalMinutes } : {}),
    })
  }

  if (items.length === 0) {
    return extractAnchorCards(
      $,
      'https://www.cuisineaz.com',
      /^https:\/\/www\.cuisineaz\.com\/recettes\/[^/?#]+-\d+\.aspx$/i,
      'cuisineaz',
      'CuisineAZ',
      limit,
    )
  }

  return items
}

// --- Hervé Cuisine ---
export function parseHerveCuisineSearchHtml(html: string, limit: number): ExternalCatalogItem[] {
  const $ = cheerio.load(html)
  return extractAnchorCards(
    $,
    'https://www.hervecuisine.com',
    /^https:\/\/www\.hervecuisine\.com\/recette\/[^/?#]+\/?$/i,
    'hervecuisine',
    'Hervé Cuisine',
    limit,
  )
}

// --- Journal des Femmes Cuisine ---
export function parseJournalDesFemmesSearchHtml(
  html: string,
  limit: number,
): ExternalCatalogItem[] {
  const $ = cheerio.load(html)
  return extractAnchorCards(
    $,
    'https://cuisine.journaldesfemmes.fr',
    /^https:\/\/cuisine\.journaldesfemmes\.fr\/recette\/\d+-[^/?#]+\/?$/i,
    'journaldesfemmes',
    'Journal des Femmes',
    limit,
  )
}

// --- Ricardo Cuisine (JSON API) ---
export function parseRicardoSearchJson(payload: unknown, limit: number): ExternalCatalogItem[] {
  const rows = (
    payload as {
      content?: {
        results?: {
          rows?: Array<{
            title?: string
            description?: string
            url?: string
            thumbnail?: string
            image?: string
            timeTotal?: string | number
          }>
        }
      }
    } | null
  )?.content?.results?.rows

  if (!Array.isArray(rows)) return []
  const items: ExternalCatalogItem[] = []
  const seen = new Set<string>()

  for (const row of rows) {
    if (items.length >= limit) break
    const rawUrl = String(row.url ?? '')
      .replace(/\\\//g, '/')
      .replace(/^\/+/, '')
      .trim()
    // Real Ricardo recipes have numeric-id slugs like "5795-tofu-au-cari" (or "recettes/5795-...")
    const recipeSlug = rawUrl.replace(/^recettes\//i, '')
    if (!/^\d+-[a-z0-9-]+$/i.test(recipeSlug)) continue

    const resolvedUrl = `https://www.ricardocuisine.com/recettes/${recipeSlug}`
    if (seen.has(resolvedUrl)) continue
    seen.add(resolvedUrl)

    const title = decodeHtmlEntities(row.title ?? '').trim()
    if (!title) continue
    const rawImg = (row.thumbnail ?? row.image ?? '').replace(/\\\//g, '/')
    const imageUrl =
      rawImg && !rawImg.includes('{width}')
        ? resolveImgUrl(rawImg, 'https://www.ricardocuisine.com')
        : null
    const totalMinutes =
      typeof row.timeTotal === 'number' && row.timeTotal > 0
        ? row.timeTotal
        : typeof row.timeTotal === 'string'
          ? extractCardMinutes(row.timeTotal)
          : null
    const description = row.description ? decodeHtmlEntities(row.description).trim() : null

    items.push({
      source: 'ricardo',
      sourceLabel: 'Ricardo',
      title: title.slice(0, 120),
      url: resolvedUrl,
      imageUrl,
      ...(description ? { description } : {}),
      ...(totalMinutes !== null ? { totalMinutes } : {}),
    })
  }

  return items
}

// --- Régal ---
export function parseRegalSearchHtml(html: string, limit: number): ExternalCatalogItem[] {
  const $ = cheerio.load(html)
  const items: ExternalCatalogItem[] = []
  const seen = new Set<string>()
  const linkPattern = /^(?:https:\/\/www\.regal\.fr)?\/recettes\/[^?#]+-\d+\/?$/i

  const hasTrackedRecipes = $('a[data-tracking-contenttype="recipe"]').length > 0
  const candidates = hasTrackedRecipes
    ? $('a[data-tracking-contenttype="recipe"][href]').toArray()
    : $('a[href]').toArray()

  for (const el of candidates) {
    if (items.length >= limit) break
    const $a = $(el)
    const href = $a.attr('href')?.trim() ?? ''
    if (!linkPattern.test(href)) continue

    let resolvedUrl: string
    try {
      resolvedUrl = new URL(href, 'https://www.regal.fr').toString()
    } catch {
      continue
    }
    if (seen.has(resolvedUrl)) continue

    const rawTitle = decodeHtmlEntities($a.text()).replace(/\s+/g, ' ').trim()
    if (rawTitle.length < 4) continue
    seen.add(resolvedUrl)

    // Climb to the card container where sibling <img> with srcset lives
    const $card = $a.closest('article, li').length
      ? $a.closest('article, li')
      : $a.parent().parent().parent()
    const imgEl = $card.find('img').first()
    const rawSrcset = imgEl.attr('srcset') || imgEl.attr('data-srcset') || ''
    const firstSrcsetUrl = rawSrcset.split(',')[0]?.trim().split(/\s+/)[0]
    const imageUrl =
      resolveImgUrl(firstSrcsetUrl, 'https://www.regal.fr') ??
      pickElementImage($card, 'https://www.regal.fr')

    items.push({
      source: 'regal',
      sourceLabel: 'Régal',
      title: rawTitle.slice(0, 120),
      url: resolvedUrl,
      imageUrl,
    })
  }

  return items
}

// --- Ôdélices (Ouest-France) ---
export function parseOdelicesSearchHtml(html: string, limit: number): ExternalCatalogItem[] {
  const $ = cheerio.load(html)
  return extractAnchorCards(
    $,
    'https://odelices.ouest-france.fr',
    /^https:\/\/odelices\.ouest-france\.fr\/recette\/[^/?#]+-r\d+\/?$/i,
    'odelices',
    'Ôdélices',
    limit,
  )
}

// --- Ptitchef ---
export function parsePtitchefSearchHtml(html: string, limit: number): ExternalCatalogItem[] {
  const $ = cheerio.load(html)
  return extractAnchorCards(
    $,
    'https://www.ptitchef.com',
    /^https:\/\/www\.ptitchef\.com\/recettes\/[^?#]+-fid-\d+\/?$/i,
    'ptitchef',
    'Ptitchef',
    limit,
  )
}

// --- Les Foodies ---
export function parseLesFoodiesSearchHtml(html: string, limit: number): ExternalCatalogItem[] {
  const $ = cheerio.load(html)
  return extractAnchorCards(
    $,
    'https://www.lesfoodies.com',
    /^https:\/\/www\.lesfoodies\.com\/[^/?#]+\/recette\/[^/?#]+\/?$/i,
    'lesfoodies',
    'Les Foodies',
    limit,
  )
}

// --- Chef Simon ---
export function parseChefSimonSearchHtml(html: string, limit: number): ExternalCatalogItem[] {
  const $ = cheerio.load(html)
  return extractAnchorCards(
    $,
    'https://chefsimon.com',
    /^https:\/\/chefsimon\.com\/gourmets\/[^/?#]+\/recettes\/[^/?#]+\/?$/i,
    'chefsimon',
    'Chef Simon',
    limit,
  )
}

function toSlugSegment(query: string): string {
  return normalizeSearchText(query)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const CATALOG_ADAPTERS: ReadonlyArray<{
  source: CatalogSourceId
  label: string
  search: (query: string, limit: number, fetchImpl: typeof fetch) => Promise<ExternalCatalogItem[]>
}> = [
  {
    source: 'jow',
    label: 'Jow',
    search: searchJowCatalog,
  },
  {
    source: 'marmiton',
    label: 'Marmiton',
    search: async (query, limit, fetchImpl) => {
      const res = await fetchImpl(
        `https://www.marmiton.org/recettes/recherche.aspx?aqt=${encodeURIComponent(query)}`,
        { headers: DEFAULT_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(8_000) },
      )
      if (!res.ok) throw new Error(`Marmiton ${res.status}`)
      return parseMarmitonSearchHtml(await res.text(), limit)
    },
  },
  {
    source: '750g',
    label: '750g',
    search: async (query, limit, fetchImpl) => {
      const res = await fetchImpl(
        `https://www.750g.com/recherche/?q=${encodeURIComponent(query)}`,
        { headers: DEFAULT_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(8_000) },
      )
      if (!res.ok) throw new Error(`750g ${res.status}`)
      return parse750gSearchHtml(await res.text(), limit)
    },
  },
  {
    source: 'cuisineaz',
    label: 'CuisineAZ',
    search: async (query, limit, fetchImpl) => {
      const res = await fetchImpl(
        `https://www.cuisineaz.com/recettes/recherche_terme.aspx?recherche=${encodeURIComponent(query)}`,
        { headers: DEFAULT_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(8_000) },
      )
      if (!res.ok) throw new Error(`CuisineAZ ${res.status}`)
      return parseCuisineAzSearchHtml(await res.text(), limit)
    },
  },
  {
    source: 'hervecuisine',
    label: 'Hervé Cuisine',
    search: async (query, limit, fetchImpl) => {
      const res = await fetchImpl(`https://www.hervecuisine.com/?s=${encodeURIComponent(query)}`, {
        headers: DEFAULT_HEADERS,
        redirect: 'follow',
        signal: AbortSignal.timeout(8_000),
      })
      if (!res.ok) throw new Error(`Hervé Cuisine ${res.status}`)
      return parseHerveCuisineSearchHtml(await res.text(), limit)
    },
  },
  {
    source: 'journaldesfemmes',
    label: 'Journal des Femmes',
    search: async (query, limit, fetchImpl) => {
      const slug = toSlugSegment(query)
      const firstToken = slug.split('-')[0] || slug
      const urls = [
        `https://cuisine.journaldesfemmes.fr/recette-${encodeURIComponent(slug)}`,
        ...(firstToken !== slug
          ? [`https://cuisine.journaldesfemmes.fr/recette-${encodeURIComponent(firstToken)}`]
          : []),
      ]
      for (const targetUrl of urls) {
        const res = await fetchImpl(targetUrl, {
          headers: DEFAULT_HEADERS,
          redirect: 'follow',
          signal: AbortSignal.timeout(8_000),
        })
        if (!res.ok) continue
        const parsed = parseJournalDesFemmesSearchHtml(await res.text(), limit)
        if (parsed.length > 0) return parsed
      }
      return []
    },
  },
  {
    source: 'ricardo',
    label: 'Ricardo',
    search: async (query, limit, fetchImpl) => {
      // Quebec French uses "cari" for "curry"
      const quebecQuery = query.replace(/\bcurrys?\b/gi, 'cari')
      const res = await fetchImpl(
        `https://www.ricardocuisine.com/api/search/?searchValue=${encodeURIComponent(quebecQuery)}&contentType=recipe`,
        {
          headers: { ...DEFAULT_HEADERS, accept: 'application/json' },
          redirect: 'follow',
          signal: AbortSignal.timeout(8_000),
        },
      )
      if (!res.ok) throw new Error(`Ricardo ${res.status}`)
      return parseRicardoSearchJson(await res.json(), limit)
    },
  },
  {
    source: 'regal',
    label: 'Régal',
    search: async (query, limit, fetchImpl) => {
      const res = await fetchImpl(`https://www.regal.fr/recherche?q=${encodeURIComponent(query)}`, {
        headers: DEFAULT_HEADERS,
        redirect: 'follow',
        signal: AbortSignal.timeout(8_000),
      })
      if (!res.ok) throw new Error(`Régal ${res.status}`)
      return parseRegalSearchHtml(await res.text(), limit)
    },
  },
  {
    source: 'odelices',
    label: 'Ôdélices',
    search: async (query, limit, fetchImpl) => {
      const res = await fetchImpl(
        `https://odelices.ouest-france.fr/recherche/${encodeURIComponent(query)}`,
        { headers: DEFAULT_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(8_000) },
      )
      if (!res.ok) throw new Error(`Ôdélices ${res.status}`)
      return parseOdelicesSearchHtml(await res.text(), limit)
    },
  },
  {
    source: 'ptitchef',
    label: 'Ptitchef',
    search: async (query, limit, fetchImpl) => {
      const res = await fetchImpl(
        `https://www.ptitchef.com/recettes/r/${encodeURIComponent(query)}`,
        { headers: DEFAULT_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(8_000) },
      )
      if (!res.ok) throw new Error(`Ptitchef ${res.status}`)
      return parsePtitchefSearchHtml(await res.text(), limit)
    },
  },
  {
    source: 'lesfoodies',
    label: 'Les Foodies',
    search: async (query, limit, fetchImpl) => {
      const res = await fetchImpl(
        `https://www.lesfoodies.com/recettes/${encodeURIComponent(query)}`,
        { headers: DEFAULT_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(8_000) },
      )
      if (!res.ok) throw new Error(`Les Foodies ${res.status}`)
      return parseLesFoodiesSearchHtml(await res.text(), limit)
    },
  },
  {
    source: 'chefsimon',
    label: 'Chef Simon',
    search: async (query, limit, fetchImpl) => {
      const res = await fetchImpl(
        `https://chefsimon.com/recettes/search?search_string=${encodeURIComponent(query)}`,
        { headers: DEFAULT_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(8_000) },
      )
      if (!res.ok) throw new Error(`Chef Simon ${res.status}`)
      return parseChefSimonSearchHtml(await res.text(), limit)
    },
  },
]

type EnrichedMeta = {
  imageUrl: string | null
  description: string | null
  totalMinutes: number | null
  caloriesKcal: number | null
}

const fastEnrichFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: AbortSignal.timeout(3_500) })

const enrichCache = new LRUCache<string, EnrichedMeta>({
  max: 500,
  ttl: 6 * 60 * 60 * 1000,
  fetchMethod: async (url) => {
    const draft = await importRecipeFromUrl(url, fastEnrichFetch)
    return {
      imageUrl: draft.imageUrl,
      description: draft.description,
      totalMinutes: draft.totalMinutes,
      caloriesKcal: draft.nutrition?.caloriesKcal ?? null,
    }
  },
})

async function enrichCatalogItem(item: ExternalCatalogItem): Promise<ExternalCatalogItem> {
  try {
    const meta = await enrichCache.fetch(item.url)
    if (!meta) return item
    return {
      ...item,
      imageUrl: item.imageUrl ?? meta.imageUrl,
      description: item.description ?? meta.description,
      totalMinutes: item.totalMinutes ?? meta.totalMinutes,
      caloriesKcal: item.caloriesKcal ?? meta.caloriesKcal,
    }
  } catch {
    return item
  }
}

function richnessScore(item: ExternalCatalogItem): number {
  let score = 0
  if (item.imageUrl) score += 3
  if (typeof item.totalMinutes === 'number' && item.totalMinutes > 0) score += 2
  if (typeof item.caloriesKcal === 'number' && item.caloriesKcal > 0) score += 1
  if (item.description && item.description.trim().length > 10) score += 1
  return score
}

function mergeCatalogDuplicates(
  existing: ExternalCatalogItem,
  incoming: ExternalCatalogItem,
): ExternalCatalogItem {
  const preferred = richnessScore(incoming) > richnessScore(existing) ? incoming : existing
  const other = preferred === incoming ? existing : incoming
  return {
    ...preferred,
    imageUrl: preferred.imageUrl ?? other.imageUrl,
    description: preferred.description ?? other.description ?? null,
    totalMinutes: preferred.totalMinutes ?? other.totalMinutes ?? null,
    caloriesKcal: preferred.caloriesKcal ?? other.caloriesKcal ?? null,
  }
}

export function rankAndDedupeCatalogItems(
  rawItems: readonly ExternalCatalogItem[],
  query: string,
  options: CatalogSearchOptions = {},
): ExternalCatalogItem[] {
  // 1. Deduplicate by normalized URL, keeping richest metadata
  const byUrl = new Map<string, ExternalCatalogItem>()
  for (const item of rawItems) {
    const key = item.url.replace(/\/+$/, '').toLowerCase()
    const existing = byUrl.get(key)
    byUrl.set(key, existing ? mergeCatalogDuplicates(existing, item) : item)
  }

  let items = [...byUrl.values()]

  // 2. Apply optional filters
  if (options.withImageOnly) {
    items = items.filter((item) => Boolean(item.imageUrl))
  }
  if (typeof options.maxMinutes === 'number' && options.maxMinutes > 0) {
    items = items.filter(
      (item) => typeof item.totalMinutes === 'number' && item.totalMinutes <= options.maxMinutes!,
    )
  }

  if (items.length <= 1) return items

  const sort = options.sort ?? 'relevance'
  if (sort === 'title') {
    return items.toSorted((a, b) => a.title.localeCompare(b.title, 'fr'))
  }
  if (sort === 'time') {
    return items.toSorted((a, b) => {
      const aTime = a.totalMinutes ?? Number.POSITIVE_INFINITY
      const bTime = b.totalMinutes ?? Number.POSITIVE_INFINITY
      if (aTime !== bTime) return aTime - bTime
      return a.title.localeCompare(b.title, 'fr')
    })
  }

  // 3. MiniSearch French relevance scoring + richness bonus
  const normalizedQuery = normalizeSearchText(query).trim()
  const scoreByIndex = new Map<number, number>()
  if (normalizedQuery) {
    const index = new MiniSearch<{ id: number; title: string; description: string }>({
      fields: ['title', 'description'],
      storeFields: ['id'],
      processTerm: (term) => normalizeSearchText(term),
      searchOptions: {
        boost: { title: 3, description: 1 },
        prefix: true,
        fuzzy: 0.2,
        combineWith: 'OR',
      },
    })
    index.addAll(
      items.map((item, id) => ({
        id,
        title: item.title,
        description: item.description ?? '',
      })),
    )
    for (const hit of index.search(normalizedQuery)) {
      scoreByIndex.set(Number(hit.id), hit.score)
    }
  }

  return items
    .map((item, idx) => ({
      item,
      score: (scoreByIndex.get(idx) ?? 0) * 10 + richnessScore(item),
    }))
    .toSorted((a, b) => b.score - a.score)
    .map((entry) => entry.item)
}

const searchCache = new LRUCache<
  string,
  { items: ExternalCatalogItem[]; sourceStatuses: CatalogSourceStatus[] }
>({
  max: 250,
  ttl: 10 * 60 * 1000,
})

export async function searchExternalCatalog(
  source: CatalogSourceId | 'all',
  rawQuery: string,
  limitPerSource = 8,
  fetchImplementation: typeof fetch = fetch,
  options: CatalogSearchOptions = {},
): Promise<{
  items: ExternalCatalogItem[]
  sourceStatuses: CatalogSourceStatus[]
}> {
  const query = rawQuery.trim()
  if (!query) return { items: [], sourceStatuses: [] }

  const cacheKey = `${source}:${normalizeSearchText(query)}:${limitPerSource}`
  let baseResult = fetchImplementation === fetch ? searchCache.get(cacheKey) : undefined

  if (!baseResult) {
    const targets =
      source === 'all'
        ? CATALOG_ADAPTERS
        : CATALOG_ADAPTERS.filter((adapter) => adapter.source === source)

    const settled = await Promise.all(
      targets.map(async (adapter) => {
        try {
          const items = await adapter.search(query, limitPerSource, fetchImplementation)
          return {
            status: { source: adapter.source, label: adapter.label, ok: true, count: items.length },
            items,
          }
        } catch {
          return {
            status: { source: adapter.source, label: adapter.label, ok: false, count: 0 },
            items: [] as ExternalCatalogItem[],
          }
        }
      }),
    )

    const rawItems = settled.flatMap((entry) => entry.items)
    // Enrich up to 36 items missing image or duration so large 12-site searches stay fast
    const enriched =
      fetchImplementation === fetch
        ? await Promise.all(
            rawItems.map((item, idx) =>
              idx < 36 && (!item.imageUrl || item.totalMinutes == null)
                ? enrichCatalogItem(item)
                : item,
            ),
          )
        : rawItems

    baseResult = {
      items: enriched,
      sourceStatuses: settled.map((entry) => entry.status),
    }

    if (fetchImplementation === fetch) {
      searchCache.set(cacheKey, baseResult)
    }
  }

  return {
    items: rankAndDedupeCatalogItems(baseResult.items, query, options),
    sourceStatuses: baseResult.sourceStatuses,
  }
}
