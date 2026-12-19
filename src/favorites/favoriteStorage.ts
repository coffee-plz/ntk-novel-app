import type { Novel, Site } from '../types'

type AsyncStorageLike = {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
}

export const favoriteStorageKey = (siteId: string) =>
  siteId === 'main' ? 'novelFavorites' : `novelFavorites__${siteId}`

/** Load each site's legacy storage independently and annotate every entry with its origin. */
export async function loadFavoritesAcrossSites(
  sites: Site[],
  storage: AsyncStorageLike
): Promise<Novel[]> {
  const results = await Promise.all(sites.map(async site => {
    try {
      const raw = await storage.getItem(favoriteStorageKey(site.id))
      const parsed = raw ? JSON.parse(raw) : []
      if (!Array.isArray(parsed)) return []
      return parsed
        .filter((item): item is Novel => !!item && typeof item.id === 'string')
        .map(item => ({ ...item, sourceSiteId: site.id }))
    } catch {
      return []
    }
  }))
  return results.flat()
}

/** Persist only the selected site's entries; never copy the merged list into one site's key. */
export async function saveFavoritesForSite(
  favorites: Novel[],
  siteId: string,
  storage: AsyncStorageLike
): Promise<void> {
  const siteFavorites = favorites
    .filter(item => (item.sourceSiteId || 'main') === siteId)
    .map(item => ({ ...item, sourceSiteId: siteId }))
  await storage.setItem(favoriteStorageKey(siteId), JSON.stringify(siteFavorites))
}
