import type { Novel } from '../types'

export const favoriteKey = (novel: Pick<Novel, 'id' | 'sourceSiteId'>) =>
  `${novel.sourceSiteId || 'main'}::${novel.id}`

export function sortFavorites(
  favorites: Novel[],
  sort: 'added' | 'title' | 'unread',
  unreadCounts: Record<string, number>
): Novel[] {
  const result = [...favorites]
  if (sort === 'title') {
    result.sort((a, b) => a.title.localeCompare(b.title, 'ko'))
  } else if (sort === 'unread') {
    result.sort((a, b) =>
      (unreadCounts[favoriteKey(b)] || 0) - (unreadCounts[favoriteKey(a)] || 0)
    )
  }
  return result
}
