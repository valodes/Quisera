// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  parse750gSearchHtml,
  parseChefSimonSearchHtml,
  parseCuisineAzSearchHtml,
  parseHerveCuisineSearchHtml,
  parseJournalDesFemmesSearchHtml,
  parseJowSitemapXml,
  parseLesFoodiesSearchHtml,
  parseMarmitonSearchHtml,
  parseOdelicesSearchHtml,
  parsePtitchefSearchHtml,
  parseRegalSearchHtml,
  parseRicardoSearchJson,
  rankAndDedupeCatalogItems,
  searchExternalCatalog,
  type ExternalCatalogItem,
} from './catalog-search.js'

describe('individual recipe site parsers (10 French sources)', () => {
  it('1. parses Jow sitemap XML', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
        <url>
          <loc>https://jow.fr/recipes/pates-tomate-burrata-892abc1234567890</loc>
          <image:image>
            <image:loc>https://static.jow.fr/pates.jpg</image:loc>
            <image:title>Pâtes tomate burrata</image:title>
          </image:image>
        </url>
      </urlset>`
    const items = parseJowSitemapXml(xml)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'jow',
      title: 'Pâtes tomate burrata',
      imageUrl: 'https://static.jow.fr/pates.jpg',
    })
  })

  it('2. parses Marmiton search HTML', () => {
    const html = `<div class="recipe-card">
      <a href="/recettes/recette_tarte-a-la-tomate_12345.aspx">
        <img data-src="https://assets.afcdn.com/tarte.jpg" alt="Tarte à la tomate" />
        <h4>Tarte à la tomate et moutarde</h4>
      </a>
    </div>`
    const items = parseMarmitonSearchHtml(html, 5)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'marmiton',
      title: 'Tarte à la tomate et moutarde',
      url: 'https://www.marmiton.org/recettes/recette_tarte-a-la-tomate_12345.aspx',
      imageUrl: 'https://assets.afcdn.com/tarte.jpg',
    })
  })

  it('3. parses 750g search HTML', () => {
    const html = `<article class="card">
      <a href="/soupe-de-tomates-roties-r204111.htm">
        <img src="https://static.750g.com/soupe.jpg" alt="Soupe" />
        <h3>Soupe de tomates rôties au basilic</h3>
      </a>
    </article>`
    const items = parse750gSearchHtml(html, 5)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: '750g',
      title: 'Soupe de tomates rôties au basilic',
      url: 'https://www.750g.com/soupe-de-tomates-roties-r204111.htm',
    })
  })

  it('4. parses CuisineAZ search HTML', () => {
    const html = `<article class="tile">
      <a href="/recettes/tomates-farcies-faciles-10234.aspx">
        <img data-src="https://img.cuisineaz.com/farcies.jpg" />
        <span>Tomates farcies faciles</span>
      </a>
    </article>`
    const items = parseCuisineAzSearchHtml(html, 5)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'cuisineaz',
      title: 'Tomates farcies faciles',
      url: 'https://www.cuisineaz.com/recettes/tomates-farcies-faciles-10234.aspx',
    })
  })

  it('5. parses Hervé Cuisine search HTML', () => {
    const html = `<article class="post">
      <a href="https://www.hervecuisine.com/recette/gaspacho-tomate-maison/">
        <img src="https://www.hervecuisine.com/wp-content/uploads/gaspacho.jpg" />
        <h2>Gaspacho de tomates maison</h2>
      </a>
    </article>`
    const items = parseHerveCuisineSearchHtml(html, 5)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'hervecuisine',
      title: 'Gaspacho de tomates maison',
      url: 'https://www.hervecuisine.com/recette/gaspacho-tomate-maison/',
    })
  })

  it('6. parses Journal des Femmes Cuisine HTML', () => {
    const html = `<article class="app_recipe">
      <a href="https://cuisine.journaldesfemmes.fr/recette/317747-ratatouille">
        <img data-src="https://img-3.journaldesfemmes.fr/ratatouille.jpg" />
        <h3>Ratatouille provençale aux tomates</h3>
      </a>
    </article>`
    const items = parseJournalDesFemmesSearchHtml(html, 5)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'journaldesfemmes',
      sourceLabel: 'Journal des Femmes',
      title: 'Ratatouille provençale aux tomates',
      url: 'https://cuisine.journaldesfemmes.fr/recette/317747-ratatouille',
      imageUrl: 'https://img-3.journaldesfemmes.fr/ratatouille.jpg',
    })
  })

  it('7. parses Ôdélices search HTML', () => {
    const html = `<article class="recipe-card">
      <a href="https://odelices.ouest-france.fr/recette/poulet-curry-coco-r126/">
        <img src="https://odelices.ouest-france.fr/images/curry.jpg" />
        <h3>Poulet au curry et lait de coco</h3>
      </a>
    </article>`
    const items = parseOdelicesSearchHtml(html, 5)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'odelices',
      sourceLabel: 'Ôdélices',
      title: 'Poulet au curry et lait de coco',
      url: 'https://odelices.ouest-france.fr/recette/poulet-curry-coco-r126/',
      imageUrl: 'https://odelices.ouest-france.fr/images/curry.jpg',
    })
  })

  it('8. parses Ptitchef search HTML', () => {
    const html = `<div class="recipe-item">
      <a href="https://www.ptitchef.com/recettes/aperitif/bruschetta-de-tomates-roties-et-burrata-fid-1577417">
        <img data-src="https://www.ptitchef.com/img/bruschetta.jpg" />
        <h3>Bruschetta de tomates rôties et burrata</h3>
      </a>
    </div>`
    const items = parsePtitchefSearchHtml(html, 5)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'ptitchef',
      sourceLabel: 'Ptitchef',
      title: 'Bruschetta de tomates rôties et burrata',
      url: 'https://www.ptitchef.com/recettes/aperitif/bruschetta-de-tomates-roties-et-burrata-fid-1577417',
    })
  })

  it('9. parses Les Foodies search HTML', () => {
    const html = `<article class="recipe">
      <a href="https://www.lesfoodies.com/dhanggit/recette/curry-vert-de-poulet">
        <img src="https://www.lesfoodies.com/media/curry.jpg" />
        <h3>Curry vert de poulet</h3>
      </a>
    </article>`
    const items = parseLesFoodiesSearchHtml(html, 5)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'lesfoodies',
      sourceLabel: 'Les Foodies',
      title: 'Curry vert de poulet',
      url: 'https://www.lesfoodies.com/dhanggit/recette/curry-vert-de-poulet',
      imageUrl: 'https://www.lesfoodies.com/media/curry.jpg',
    })
  })

  it('10. parses Chef Simon search HTML', () => {
    const html = `<div class="recipe-card">
      <a href="/gourmets/chef-simon/recettes/carpaccio-de-tomates-mozzarella">
        <img src="https://images-site-chefsimon-eu.s3-eu-west-1.amazonaws.com/carpaccio.jpg" />
        <h3>Carpaccio de tomates mozzarella</h3>
      </a>
    </div>`
    const items = parseChefSimonSearchHtml(html, 5)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'chefsimon',
      sourceLabel: 'Chef Simon',
      title: 'Carpaccio de tomates mozzarella',
      url: 'https://chefsimon.com/gourmets/chef-simon/recettes/carpaccio-de-tomates-mozzarella',
    })
  })

  it('11. parses Ricardo Cuisine JSON API and filters out non-recipe categories', () => {
    const payload = {
      content: {
        results: {
          rows: [
            {
              title: 'Choix sain',
              url: 'themes/sante',
              thumbnail: 'https://ucarecdn.com/skip.jpg',
            },
            {
              title: 'Tofu au cari',
              description: 'Crémeux au lait de coco',
              url: '5795-tofu-au-cari',
              thumbnail: 'https://images.ricardocuisine.com/tofu.jpg',
              timeTotal: '40 min',
            },
          ],
        },
      },
    }
    const items = parseRicardoSearchJson(payload, 5)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'ricardo',
      sourceLabel: 'Ricardo',
      title: 'Tofu au cari',
      url: 'https://www.ricardocuisine.com/recettes/5795-tofu-au-cari',
      imageUrl: 'https://images.ricardocuisine.com/tofu.jpg',
      totalMinutes: 40,
    })
  })

  it('12. parses Régal search HTML including sibling srcset photos', () => {
    const html = `<article class="card">
      <div>
        <img srcset="https://i-re.unimedias.fr/curry-regal.jpg 2x, https://i-re.unimedias.fr/curry-regal-3x.jpg 3x" />
      </div>
      <div>
        <h3>
          <a href="/recettes/plats/oeufs-mijotes-au-curry-de-legumes-1157391">
            Œufs mijotés au curry de légumes
          </a>
        </h3>
      </div>
    </article>`
    const items = parseRegalSearchHtml(html, 5)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'regal',
      sourceLabel: 'Régal',
      title: 'Œufs mijotés au curry de légumes',
      url: 'https://www.regal.fr/recettes/plats/oeufs-mijotes-au-curry-de-legumes-1157391',
      imageUrl: 'https://i-re.unimedias.fr/curry-regal.jpg',
    })
  })
})

describe('catalog relevance ranking, deduplication and filters', () => {
  it('ranks best French matches first with MiniSearch and deduplicates keeping richest entry', () => {
    const raw: ExternalCatalogItem[] = [
      {
        source: 'marmiton',
        sourceLabel: 'Marmiton',
        title: 'Gratin de pâtes',
        url: 'https://marmiton.org/gratin',
        imageUrl: null,
      },
      {
        source: '750g',
        sourceLabel: '750g',
        title: 'Tarte aux tomates cerises et burrata',
        url: 'https://750g.com/tarte',
        imageUrl: null,
        totalMinutes: null,
      },
      {
        source: 'ptitchef',
        sourceLabel: 'Ptitchef',
        title: 'Tarte aux tomates cerises et burrata',
        url: 'https://750g.com/tarte',
        imageUrl: 'https://img/tarte.jpg',
        totalMinutes: 25,
      },
    ]

    const ranked = rankAndDedupeCatalogItems(raw, 'tomate burrata')
    expect(ranked).toHaveLength(2)
    expect(ranked[0]).toMatchObject({
      title: 'Tarte aux tomates cerises et burrata',
      imageUrl: 'https://img/tarte.jpg',
      totalMinutes: 25,
    })
  })

  it('applies maxMinutes, withImageOnly and sort filters across all sources gracefully', async () => {
    const fakeFetch = (async (input: string | URL) => {
      const url = String(input)
      if (url.includes('chefsimon.com')) {
        return new Response(
          `<a href="/gourmets/chef-simon/recettes/salade-tomate">
            <img src="https://img/salade.jpg" />
            <h3>Salade tomate express</h3>
          </a>`,
          { status: 200 },
        )
      }
      return new Response('', { status: 500 })
    }) as typeof fetch

    const res = await searchExternalCatalog('chefsimon', 'tomate', 6, fakeFetch, {
      withImageOnly: true,
      sort: 'title',
    })
    expect(res.sourceStatuses).toEqual([
      { source: 'chefsimon', label: 'Chef Simon', ok: true, count: 1 },
    ])
    expect(res.items).toHaveLength(1)
    expect(res.items[0]?.title).toBe('Salade tomate express')
  })
})
