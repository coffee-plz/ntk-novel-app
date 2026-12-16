export interface Novel { id: string; title: string; author: string; status: string; episodeCount: number; episodeLabel?: string; genre: string; thumbnailUrl: string; platform: string; paid: string; updatedAt?: string; badges?: string[]; sourceSiteId?: string }
export interface Episode { id: string; num: string; title: string; date: string; href: string; paid: 'free' | 'partial' | 'paid' | ''; platform: string }
export interface NovelDetail { description: string; tags: string; thumbnail: string; }
export type FilterState = 'none' | 'include' | 'exclude'
export interface Site { id: string; name: string; url: string; parser?: 'ntk' | 'inertia' }
