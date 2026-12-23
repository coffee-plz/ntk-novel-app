import { StatusBar } from 'expo-status-bar'
import * as Clipboard from 'expo-clipboard'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, Modal, TextInput, Alert, Dimensions, Animated, Image } from 'react-native'
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { useRef, useState, useEffect } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import Slider from '@react-native-community/slider'
import JSZip from 'jszip'
import type { Novel, Episode, NovelDetail, FilterState, Site } from './src/types'
import { DEFAULT_SITES, BOOKKOR_GENRES, BOOKKOR_PLATFORMS, FILTER_DATA, USE_INERTIA_FAST_BODY, USE_EB_INTERCEPT, batchGap } from './src/constants'
import { normalizeUrl, toAbsUrl, splitTextForRender } from './src/utils'
import { makeFetchNovelsInertiaJS, makeFetchEpisodesInertiaJS, makeFetchBodyInertiaJS, BOOKKOR_DEFAULT_KID, BOOKKOR_DEFAULT_KEY, makeFetchBodyInertiaFastJS, makeFetchNovelInfoInertiaJS, makeFetchNovelsJS, makeFetchEpisodesJS, makeFetchOlderEpisodesJS, makeFetchNovelInfoJS, makeFetchAuthorSearchJS, INJECTED_BEFORE_CONTENT, EXTRACT_OPENED_SHADOW_JS, READER_DIAGNOSTIC_JS, makeAppendEpisodeJS } from './src/injected'
import { Thumb } from './src/components/Thumb'
import { styles } from './src/styles'
import { loadFavoritesAcrossSites, saveFavoritesForSite } from './src/favorites/favoriteStorage'
import { favoriteKey, sortFavorites } from './src/favorites/favoriteUtils'
const { width, height } = Dimensions.get('window');
const stripNumericSub = (host: string) => host.replace(/^\d+\./, '')
const sameSiteOrigin = (a: string, b: string) => {
try {
if (a === b) return true
const A = new URL(a), B = new URL(b)
return A.protocol === B.protocol && A.port === B.port && stripNumericSub(A.hostname) === stripNumericSub(B.hostname)
} catch (e) { return false }
}
const APP_T0 = Date.now()
export default function App() {
const webviewRef = useRef<any>(null)
const readerWebviewRef = useRef<any>(null)
const captchaWebviewRef = useRef<any>(null)
const readerScrollRef = useRef<any>(null)
const readingPositionSaveTimerRef = useRef<any>(null)
const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
const [showChallenge, setShowChallenge] = useState(false)
const [novels, setNovels] = useState<Novel[]>([])
const [page, setPage] = useState(1)
const [hasMore, setHasMore] = useState(true)
const [novelStatus, setNovelStatus] = useState('favorites')
const [bootReady, setBootReady] = useState(false)
const [novelSort, setNovelSort] = useState('')
const [bookkorListType, setBookkorListType] = useState<'normal' | 'translated'>('normal')
const [genreStates, setGenreStates] = useState<Record<string, FilterState>>({})
const [platformStates, setPlatformStates] = useState<Record<string, FilterState>>({})
const [tagStates, setTagStates] = useState<Record<string, FilterState>>({})
const [adultFilter, setAdultFilter] = useState<'all' | '1' | '0'>('all')
const [filterModalTab, setFilterModalTab] = useState<'genres' | 'platforms' | 'tags'>('genres')
const [searchQuery, setSearchQuery] = useState('')
const [appliedSearchQuery, setAppliedSearchQuery] = useState('')
const [isAuthorSearchMode, setIsAuthorSearchMode] = useState(false)
const [authorSearchName, setAuthorSearchName] = useState('')
const [authorSearchExact, setAuthorSearchExact] = useState(true)
const [searchKind, setSearchKind] = useState<'author' | 'title'>('author')
const [showGenreModal, setShowGenreModal] = useState(false)
const [showSettingsModal, setShowSettingsModal] = useState(false)
const [isDarkMode, setIsDarkMode] = useState(false)
const [debugMode, setDebugMode] = useState(false)
const [sites, setSites] = useState<Site[]>(DEFAULT_SITES)
const sitesRef = useRef(sites)
sitesRef.current = sites
const siteIdsKey = sites.map(x => x.id).join(',')
const [activeSiteId, setActiveSiteId] = useState('main')
const [inputDomain, setInputDomain] = useState('')
const [newSiteName, setNewSiteName] = useState('')
const [newSiteUrl, setNewSiteUrl] = useState('')
const [newSiteParser, setNewSiteParser] = useState<'ntk' | 'inertia'>('inertia')
const activeSite = sites.find(x => x.id === activeSiteId) || sites[0]
const baseDomain = activeSite.url
const isInertia = activeSite.parser === 'inertia'
const sk = (key: string, siteId: string = activeSiteId) => siteId === 'main' ? key : `${key}__${siteId}`
const dlRoot = (siteId: string = activeSiteId) =>
`${FileSystem.documentDirectory}downloads${siteId === 'main' ? '' : '_' + siteId}/`
useEffect(() => { setInputDomain(activeSite.url) }, [activeSite.url])
const [isMoreLoading, setIsMoreLoading] = useState(false)
const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
const [episodes, setEpisodes] = useState<Episode[]>([])
const [episodesCursor, setEpisodesCursor] = useState<string | null>(null)
const [hasOlderEpisodes, setHasOlderEpisodes] = useState(false)
const [isLoadingOlderEpisodes, setIsLoadingOlderEpisodes] = useState(false)
const [novelDetail, setNovelDetail] = useState<NovelDetail | null>(null)
const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null)
const [readerText, setReaderText] = useState('')
const [readerChapters, setReaderChapters] = useState<{episode: Episode, text: string}[]>([])
const [isLoadingNextChapter, setIsLoadingNextChapter] = useState(false)
const loadingNextChapterRef = useRef(false)
const appendEpisodeRef = useRef<Episode | null>(null)
const pendingOpenNovelRef = useRef<Novel | null>(null)
const pendingStarNovelRef = useRef<Novel | null>(null)
const pendingTitleSearchRef = useRef<{ siteId: string, title: string } | null>(null)
const pendingFavoriteRef = useRef<Record<string, { id: string, title: string, siteId: string }>>({})
const [readHistory, setReadHistory] = useState<Record<string, Episode>>({})
const [otherHistories, setOtherHistories] = useState<Record<string, Record<string, any>>>({})
const [readEpisodes, setReadEpisodes] = useState<Record<string, boolean>>({})
const [favorites, setFavorites] = useState<Novel[]>([])
const favoritesRef = useRef<Novel[]>([])
favoritesRef.current = favorites
const fetchedRef = useRef(false)
const [clearCacheKey, setClearCacheKey] = useState(0)
const favRefreshQueueRef = useRef<{ id: string, siteId: string }[]>([])
const favRefreshCurrentRef = useRef<{ id: string, siteId: string } | null>(null)
const favRefreshTimerRef = useRef<any>(null)
const favRefreshDoneRef = useRef(0)
const favRefreshTotalRef = useRef(0)
const autoFavRefreshedRef = useRef(false)
const [favRefreshProgress, setFavRefreshProgress] = useState<{ done: number, total: number } | null>(null)
const readerUrlRef = useRef<string>('')
const webViewPageUrlRef = useRef<string>('')
const bodyDbgShownRef = useRef(false)
const bodyDbgInfoRef = useRef<any>(null)
const bkKeysRef = useRef({ kid: BOOKKOR_DEFAULT_KID, k: BOOKKOR_DEFAULT_KEY })
const [showReaderUI, setShowReaderUI] = useState(true)
const [contentHeight, setContentHeight] = useState(0)
const [scrollViewHeight, setScrollViewHeight] = useState(0)
const [scrollProgress, setScrollProgress] = useState(0)
const isSliderMoving = useRef(false)
const [readerFontSize, setReaderFontSize] = useState(17)
const [viewMode, setViewMode] = useState<'list' | 'thumbnail'>('list')
const [favSort, setFavSort] = useState<'added' | 'title' | 'unread'>('added')
const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({})
const [showEpMenu, setShowEpMenu] = useState(false)
const [isRefreshing, setIsRefreshing] = useState(false)
const [debugText, setDebugText] = useState('')
const [showDebugModal, setShowDebugModal] = useState(false)
const listScrollRef = useRef<FlatList>(null)
const savedScrollOffset = useRef(0)
const [showWebViewReader, setShowWebViewReader] = useState(false)
const [webViewReaderUrl, setWebViewReaderUrl] = useState('')
const [webViewReaderTitle, setWebViewReaderTitle] = useState('')
const [downloadEnabled, setDownloadEnabled] = useState<Record<string, boolean>>({})
const [downloadedNovels, setDownloadedNovels] = useState<Record<string, { novel: Novel, episodes: Record<string, Episode & { fileName: string, savedAt: number }> }>>({})
const downloadKey = (novelId: string, siteId: string = activeSiteId) => `${siteId}::${novelId}`
const getDownloadedEntry = (novelId: string, siteId: string = activeSiteId) => downloadedNovels[downloadKey(novelId, siteId)]
const persistDownloadedNovels = (updated: Record<string, { novel: Novel, episodes: Record<string, Episode & { fileName: string, savedAt: number }> }>, siteId: string) => {
const siteData: Record<string, any> = {}
Object.values(updated).forEach(entry => {
const entrySiteId = entry.novel.sourceSiteId || 'main'
if (entrySiteId === siteId) siteData[entry.novel.id] = entry
})
AsyncStorage.setItem(sk('downloadedNovelsMeta', siteId), JSON.stringify(siteData)).catch(e => console.log(e))
}
const persistDownloadEnabled = (updated: Record<string, boolean>, siteId: string) => {
const siteData: Record<string, boolean> = {}
const prefix = `${siteId}::`
Object.entries(updated).forEach(([key, enabled]) => {
if (key.startsWith(prefix)) siteData[key.slice(prefix.length)] = enabled
})
AsyncStorage.setItem(sk('novelDownloadEnabled', siteId), JSON.stringify(siteData)).catch(e => console.log(e))
}
const [readerLoadFailed, setReaderLoadFailed] = useState(false)
const [isZipping, setIsZipping] = useState(false)
const [isOfflineMode, setIsOfflineMode] = useState(false)
const [downloadOnlyEpisode, setDownloadOnlyEpisode] = useState<Episode | null>(null)
const [batchProgress, setBatchProgress] = useState<{ done: number, total: number } | null>(null)
const [showCaptchaWebView, setShowCaptchaWebView] = useState(false)
const [captchaPendingEpisode, setCaptchaPendingEpisode] = useState<Episode | null>(null)
const [captchaPendingNovel, setCaptchaPendingNovel] = useState<Novel | null>(null)
const captchaBodyReceivedRef = useRef(false)
const downloadOnlyEpisodeRef = useRef<Episode | null>(null)
const downloadInProgressRef = useRef(false)
const downloadQueueRef = useRef<Episode[]>([])
const isBatchActiveRef = useRef(false)
const batchDoneRef = useRef(0)
const batchTotalRef = useRef(0)
const batchFailedRef = useRef<Episode[]>([])
const fullLoadModeRef = useRef<'download' | 'auto' | null>(null)
const [isPreparingFullDownload, setIsPreparingFullDownload] = useState(false)
const [prepareFullDownloadCount, setPrepareFullDownloadCount] = useState(0)
const [isAutoLoadingAllEpisodes, setIsAutoLoadingAllEpisodes] = useState(false)
const AUTO_LOAD_ALL_THRESHOLD = 500
const finishFavRefresh = () => {
if (favRefreshTimerRef.current) clearTimeout(favRefreshTimerRef.current)
favRefreshTimerRef.current = null
favRefreshCurrentRef.current = null
favRefreshQueueRef.current = []
setFavRefreshProgress(null)
}
const processFavRefreshQueue = () => {
if (favRefreshTimerRef.current) clearTimeout(favRefreshTimerRef.current)
favRefreshTimerRef.current = null
if (readerUrlRef.current) {
favRefreshTimerRef.current = setTimeout(processFavRefreshQueue, 1500)
return
}
const next = favRefreshQueueRef.current.shift()
if (!next) { finishFavRefresh(); return }
// A single WebView can safely refresh only the currently active site's entries.
if (next.siteId !== activeSiteId) { advanceFavRefresh(); return }
favRefreshCurrentRef.current = next
webviewRef.current?.injectJavaScript(
isInertia ? makeFetchNovelInfoInertiaJS(next.id, 'novelInfoError') : makeFetchNovelInfoJS(next.id, 'novelInfoError')
)
favRefreshTimerRef.current = setTimeout(advanceFavRefresh, 10000)
}
const advanceFavRefresh = () => {
if (favRefreshTimerRef.current) clearTimeout(favRefreshTimerRef.current)
favRefreshTimerRef.current = null
favRefreshCurrentRef.current = null
favRefreshDoneRef.current += 1
setFavRefreshProgress({ done: favRefreshDoneRef.current, total: favRefreshTotalRef.current })
favRefreshTimerRef.current = setTimeout(processFavRefreshQueue, 250)
}
const startFavoritesRefresh = () => {
if (favRefreshCurrentRef.current || favRefreshQueueRef.current.length > 0) return
if (favorites.length === 0) return
const activeFavorites = favorites.filter(f => (f.sourceSiteId || 'main') === activeSiteId)
favRefreshQueueRef.current = activeFavorites.map(f => ({ id: f.id, siteId: f.sourceSiteId || 'main' }))
favRefreshTotalRef.current = activeFavorites.length
if (activeFavorites.length === 0) return
favRefreshDoneRef.current = 0
setFavRefreshProgress({ done: 0, total: activeFavorites.length })
processFavRefreshQueue()
}
useEffect(() => {
console.log('[CAPTCHA_MODAL_STATE]', {
visible: showCaptchaWebView,
pendingEpisode: captchaPendingEpisode?.id ?? null,
pendingNovel: captchaPendingNovel?.id ?? null,
step,
readerUrl: !!readerUrlRef.current,
webViewUrl: !!webViewPageUrlRef.current,
})
}, [showCaptchaWebView, captchaPendingEpisode, captchaPendingNovel, step])
useEffect(() => {
if (autoFavRefreshedRef.current) return
if (step === 'list' && novelStatus === 'favorites' && favorites.length > 0) {
autoFavRefreshedRef.current = true
setTimeout(() => startFavoritesRefresh(), 1500)
}
}, [step, novelStatus, favorites.length])
const authPanelAnim = useRef(new Animated.Value(height)).current
const [webViewCustomUA] = useState(
"Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1"
)
useEffect(() => {
if (step === 'auth') {
Animated.spring(authPanelAnim, {
toValue: 0,
useNativeDriver: true,
bounciness: 4,
}).start()
} else {
Animated.timing(authPanelAnim, {
toValue: height,
duration: 280,
useNativeDriver: true,
}).start()
}
}, [step])
const buildNovelsJS = (
page: number, status: string,
g: Record<string, FilterState>, p: Record<string, FilterState>, t: Record<string, FilterState>,
search: string = '', sort: string = '', adult: string = adultFilter,
translatedList: boolean = bookkorListType === 'translated'
) => isInertia
? makeFetchNovelsInertiaJS(page, status, g, p, adult, sort, search, translatedList)
: makeFetchNovelsJS(page, status, g, p, t, search, sort)
const handleRefresh = () => {
if (isAuthorSearchMode) {
setIsRefreshing(true)
setNovels([])
setPage(1)
setHasMore(true)
webviewRef.current?.injectJavaScript(makeFetchAuthorSearchJS(authorSearchName, 1, searchKind))
return
}
if (novelStatus === 'favorites' || novelStatus === 'history' || novelStatus === 'downloads') {
if (novelStatus === 'favorites') { refreshUnreadCounts(); startFavoritesRefresh() }
setIsRefreshing(false)
return
}
setIsRefreshing(true)
setNovels([])
setPage(1)
setHasMore(true)
fetchedRef.current = true
webviewRef.current?.injectJavaScript(buildNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort))
}
const refreshUnreadCounts = async () => {
const counts: Record<string, number> = {}
for (const site of sites) {
let siteHistory: Record<string, Episode> = {}
if (site.id === activeSiteId) siteHistory = readHistory
else {
try {
const raw = await AsyncStorage.getItem(sk('novelReadHistory', site.id))
siteHistory = raw ? JSON.parse(raw) : {}
} catch { siteHistory = {} }
}
favorites.filter(novel => (novel.sourceSiteId || 'main') === site.id).forEach(novel => {
const lastRead = siteHistory[novel.id]
const total = novel.episodeCount || 0
counts[favoriteKey(novel)] = lastRead ? Math.max(0, total - (parseInt(lastRead.num) || 0)) : total
})
}
setUnreadCounts(counts)
}
useEffect(() => {
if (novelStatus === 'favorites') refreshUnreadCounts()
}, [favorites, readHistory, novelStatus, sites, activeSiteId])
const saveReadingPosition = async (yOffset: number) => {
if (!selectedNovel || !selectedEpisode) return;
const storageKey = sk(`SAVED_POS_${selectedNovel.id}_${selectedEpisode.id}`);
try {
await AsyncStorage.setItem(storageKey, String(yOffset));
} catch (e) { console.log(e); }
};
const scheduleReadingPositionSave = (yOffset: number) => {
if (readingPositionSaveTimerRef.current) clearTimeout(readingPositionSaveTimerRef.current);
readingPositionSaveTimerRef.current = setTimeout(() => {
readingPositionSaveTimerRef.current = null;
saveReadingPosition(yOffset);
}, 700);
};
const flushReadingPositionSave = (yOffset: number) => {
if (readingPositionSaveTimerRef.current) {
clearTimeout(readingPositionSaveTimerRef.current);
readingPositionSaveTimerRef.current = null;
}
saveReadingPosition(yOffset);
};
const loadReadingPosition = async () => {
if (!selectedNovel || !selectedEpisode) return;
const storageKey = sk(`SAVED_POS_${selectedNovel.id}_${selectedEpisode.id}`);
try {
const savedOffset = await AsyncStorage.getItem(storageKey);
if (savedOffset !== null && readerScrollRef.current) {
const offsetNumber = parseFloat(savedOffset);
setTimeout(() => {
readerScrollRef.current?.scrollTo({ y: offsetNumber, animated: false });
}, 180);
}
} catch (e) { console.log(e); }
};
useEffect(() => {
if (step === 'reader' && readerText) {
loadReadingPosition();
}
}, [step, readerText]);
useEffect(() => {
(async () => {
try {
const dm = await AsyncStorage.getItem('isDarkMode')
if (dm) setIsDarkMode(JSON.parse(dm))
const savedDebugMode = await AsyncStorage.getItem('debugMode')
if (savedDebugMode !== null) setDebugMode(JSON.parse(savedDebugMode))
const fs = await AsyncStorage.getItem('readerFontSize')
if (fs) setReaderFontSize(Number(fs))
let loaded: Site[]
const savedSites = await AsyncStorage.getItem('sites')
if (savedSites) {
loaded = JSON.parse(savedSites)
} else {
const oldDomain = await AsyncStorage.getItem('baseDomain')
loaded = DEFAULT_SITES.map(x => x.id === 'main' && oldDomain ? { ...x, url: oldDomain } : x)
}
setSites(loaded)
const savedActive = await AsyncStorage.getItem('activeSiteId')
if (savedActive && loaded.some(x => x.id === savedActive)) setActiveSiteId(savedActive)
} catch (e) { console.log(e) } finally { setBootReady(true) }
})()
}, [])
useEffect(() => {
let cancelled = false
;(async () => {
const get = async (k: string, siteId: string, fb: any) => {
try {
const v = await AsyncStorage.getItem(sk(k, siteId))
return v ? JSON.parse(v) : fb
} catch (e) { return fb }
}
const [loadedReadHistory, loadedReadEpisodes, loadedFavorites] = await Promise.all([
get('novelReadHistory', activeSiteId, {}),
get('novelReadEpisodes', activeSiteId, {}),
loadFavoritesAcrossSites(sites, AsyncStorage)
])
if (cancelled) return
setReadHistory(loadedReadHistory)
const loadedOthers: Record<string, Record<string, any>> = {}
for (const site of sites) {
if (site.id === activeSiteId) continue
loadedOthers[site.id] = await get('novelReadHistory', site.id, {})
}
if (cancelled) return
setOtherHistories(loadedOthers)
setReadEpisodes(loadedReadEpisodes)
setFavorites(loadedFavorites)
const mergedDownloads: Record<string, any> = {}
const mergedDownloadEnabled: Record<string, boolean> = {}
for (const site of sites) {
const siteMeta = await get('downloadedNovelsMeta', site.id, {})
Object.entries(siteMeta || {}).forEach(([novelId, rawEntry]: [string, any]) => {
const entry = { ...rawEntry, novel: { ...rawEntry.novel, sourceSiteId: site.id } }
mergedDownloads[downloadKey(novelId, site.id)] = entry
})
const siteEnabled = await get('novelDownloadEnabled', site.id, {})
Object.entries(siteEnabled || {}).forEach(([novelId, enabled]) => {
mergedDownloadEnabled[downloadKey(novelId, site.id)] = !!enabled
})
}
if (!cancelled) {
setDownloadedNovels(mergedDownloads)
setDownloadEnabled(mergedDownloadEnabled)
}
})()
return () => { cancelled = true }
}, [activeSiteId, siteIdsKey])
const changeFontSize = async (amount: number) => {
const nextSize = Math.max(12, Math.min(30, readerFontSize + amount))
setReaderFontSize(nextSize)
try {
await AsyncStorage.setItem('readerFontSize', String(nextSize))
} catch (e) { console.log(e) }
}
const reloadNovels = (
status: string,
gStates: Record<string, FilterState>,
pStates: Record<string, FilterState>,
tStates: Record<string, FilterState>,
search: string,
sort: string = novelSort,
adult: string = adultFilter,
translatedList: boolean = bookkorListType === 'translated'
) => {
if (status === 'favorites' || status === 'downloads') {
setStep('list')
return
}
setNovels([])
setPage(1)
setHasMore(true)
setStep('loading')
savedScrollOffset.current = 0
listScrollRef.current?.scrollToOffset({ offset: 0, animated: false })
webviewRef.current?.injectJavaScript(buildNovelsJS(1, status, gStates, pStates, tStates, search, sort, adult, translatedList))
}
const searchByTitle = (title: string) => {
if (!title) return
setSearchKind('title')
setIsAuthorSearchMode(true)
setAuthorSearchName(title)
setAuthorSearchExact(true)
setNovels([])
setPage(1)
setHasMore(true)
setStep('loading')
savedScrollOffset.current = 0
listScrollRef.current?.scrollToOffset({ offset: 0, animated: false })
webviewRef.current?.injectJavaScript(makeFetchAuthorSearchJS(title, 1, 'title'))
}
const searchByAuthor = (author: string) => {
if (!author) return
setSearchKind('author')
setIsAuthorSearchMode(true)
setAuthorSearchName(author)
setAuthorSearchExact(true)
setNovels([])
setPage(1)
setHasMore(true)
setStep('loading')
savedScrollOffset.current = 0
listScrollRef.current?.scrollToOffset({ offset: 0, animated: false })
webviewRef.current?.injectJavaScript(makeFetchAuthorSearchJS(author, 1))
}
const exitAuthorSearch = () => {
setIsAuthorSearchMode(false)
setAuthorSearchName('')
reloadNovels(novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort)
}
const switchStatus = (status: string) => {
const wasAuthorSearch = isAuthorSearchMode
if (wasAuthorSearch) {
setIsAuthorSearchMode(false)
setAuthorSearchName('')
}
if (status === novelStatus && !wasAuthorSearch) return
setNovelStatus(status)
if (status === 'favorites' || status === 'history' || status === 'downloads') {
if (status === 'history') { setSearchQuery(''); setAppliedSearchQuery('') }
setStep('list')
return
}
reloadNovels(status, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort)
}
const switchBookkorListType = (type: 'normal' | 'translated') => {
if (type === bookkorListType) return
setBookkorListType(type)
const targetStatus = ['favorites', 'history', 'downloads'].includes(novelStatus) ? 'ongoing-or-hiatus' : novelStatus
setNovelStatus(targetStatus)
setIsAuthorSearchMode(false)
setAuthorSearchName('')
reloadNovels(targetStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort, adultFilter, type === 'translated')
}
const switchSort = (sort: string) => {
if (isInertia) {
if ((sort || 'latest') === (novelSort || 'latest')) return
} else {
if (sort === novelSort) return
}
setNovelSort(sort)
const targetStatus = novelStatus === 'favorites' ? 'ongoing-or-hiatus' : novelStatus
if (novelStatus === 'favorites') setNovelStatus(targetStatus)
reloadNovels(targetStatus, genreStates, platformStates, tagStates, appliedSearchQuery, sort)
}
const toggleFavorite = async (novel: Novel) => {
try {
const sourceSiteId = novel.sourceSiteId || activeSiteId
const normalizedNovel = { ...novel, sourceSiteId }
const key = favoriteKey(normalizedNovel)
const currentFavorites = favoritesRef.current
const isFav = currentFavorites.some(fav => favoriteKey(fav) === key)
const updatedFavorites = isFav
? currentFavorites.filter(fav => favoriteKey(fav) !== key)
: [...currentFavorites, normalizedNovel]
favoritesRef.current = updatedFavorites
setFavorites(updatedFavorites)
await saveFavoritesForSite(updatedFavorites, sourceSiteId, AsyncStorage)
} catch (e) { console.log(e) }
}
const addHistoryItemToFavorites = (item: Novel) => {
const siteId = item.sourceSiteId || activeSiteId
if (siteId !== activeSiteId) {
pendingStarNovelRef.current = { ...item, sourceSiteId: siteId }
switchSite(siteId, { keepStatus: 'history' })
return
}
pendingFavoriteRef.current[`${siteId}::${item.id}`] = { id: item.id, title: item.title, siteId }
webviewRef.current?.injectJavaScript(isInertia ? makeFetchNovelInfoInertiaJS(item.id) : makeFetchNovelInfoJS(item.id))
}
const setDownloadPreference = async (novelId: string, enabled: boolean, siteId: string = activeSiteId) => {
setDownloadEnabled(prev => {
const updated = { ...prev, [downloadKey(novelId, siteId)]: enabled }
persistDownloadEnabled(updated, siteId)
return updated
})
}
const saveEpisodeToDownload = async (novel: Novel, episode: Episode, text: string) => {
try {
const siteId = novel.sourceSiteId || activeSiteId
const key = downloadKey(novel.id, siteId)
const novelWithSource = { ...novel, sourceSiteId: siteId }
const dir = `${dlRoot(siteId)}${novel.id}/`
const dirInfo = await FileSystem.getInfoAsync(dir)
if (!dirInfo.exists) {
await FileSystem.makeDirectoryAsync(dir, { intermediates: true })
}
const safeNum = (episode.num || '').replace(/[\/:*?"<>|]/g, '_')
const safeTitle = (episode.title || '').replace(/[\/:*?"<>|]/g, '_')
const fileName = `${safeNum}_${safeTitle}.txt`.replace(/^_+/, '')
const filePath = dir + fileName
const existingMeta = getDownloadedEntry(novel.id, siteId)?.episodes[episode.id]
if (existingMeta && existingMeta.fileName !== fileName) {
await FileSystem.deleteAsync(dir + existingMeta.fileName, { idempotent: true })
}
await FileSystem.writeAsStringAsync(filePath, text, { encoding: 'utf8' })
setDownloadedNovels(prev => {
const existing = prev[key] || { novel: novelWithSource, episodes: {} }
const updated = {
...prev,
[key]: {
novel: { ...existing.novel, ...novelWithSource },
episodes: {
...existing.episodes,
[episode.id]: { ...episode, fileName, savedAt: Date.now() }
}
}
}
persistDownloadedNovels(updated, siteId)
return updated
})
} catch (e) { console.log('다운로드 저장 오류', e) }
}
const deleteEpisodeDownload = async (novelId: string, episodeId: string, siteId: string = selectedNovel?.sourceSiteId || activeSiteId) => {
try {
const key = downloadKey(novelId, siteId)
const entry = downloadedNovels[key]
const meta = entry?.episodes[episodeId]
if (!entry || !meta) return
const dir = `${dlRoot(siteId)}${novelId}/`
await FileSystem.deleteAsync(dir + meta.fileName, { idempotent: true })
setDownloadedNovels(prev => {
const existing = prev[key]
if (!existing) return prev
const newEpisodes = { ...existing.episodes }
delete newEpisodes[episodeId]
const updated = { ...prev }
if (Object.keys(newEpisodes).length === 0) {
delete updated[key]
} else {
updated[key] = { ...existing, episodes: newEpisodes }
}
persistDownloadedNovels(updated, siteId)
return updated
})
} catch (e) { console.log(e) }
}
const shareNovelZip = async (novelId: string, siteId: string = activeSiteId) => {
const entry = getDownloadedEntry(novelId, siteId)
if (!entry) return
setIsZipping(true)
try {
const dir = `${dlRoot(siteId)}${novelId}/`
const dirInfo = await FileSystem.getInfoAsync(dir)
if (!dirInfo.exists) {
Alert.alert('알림', '저장된 화가 없습니다.')
return
}
const files = await FileSystem.readDirectoryAsync(dir)
if (files.length === 0) {
Alert.alert('알림', '저장된 화가 없습니다.')
return
}
const zip = new JSZip()
for (const fileName of files) {
const content = await FileSystem.readAsStringAsync(dir + fileName, { encoding: 'utf8' })
zip.file(fileName, content)
}
const base64 = await zip.generateAsync({ type: 'base64', compression: 'DEFLATE' })
const zipFileName = `${entry.novel.title}.zip`.replace(/[\/:*?"<>|]/g, '_')
const zipPath = `${(FileSystem as any).cacheDirectory}${zipFileName}`
await FileSystem.writeAsStringAsync(zipPath, base64, { encoding: (FileSystem as any).EncodingType.Base64 })
const canShare = await Sharing.isAvailableAsync()
if (canShare) {
await Sharing.shareAsync(zipPath, { mimeType: 'application/zip', dialogTitle: zipFileName })
} else {
Alert.alert('오류', '파일 공유를 지원하지 않는 기기입니다.')
}
} catch (e: any) {
Alert.alert('오류', `압축 파일 생성에 실패했습니다.\n${e?.message || ''}`)
} finally {
setIsZipping(false)
}
}
const deleteNovelDownload = async (novelId: string, siteId: string = activeSiteId) => {
try {
const key = downloadKey(novelId, siteId)
const dir = `${dlRoot(siteId)}${novelId}/`
await FileSystem.deleteAsync(dir, { idempotent: true })
setDownloadedNovels(prev => {
const updated = { ...prev }
delete updated[key]
persistDownloadedNovels(updated, siteId)
return updated
})
} catch (e) { console.log(e) }
}
const handleSearch = () => {
if (novelStatus === 'history') {
setAppliedSearchQuery(searchQuery)
return
}
const targetStatus = novelStatus === 'favorites' ? 'ongoing-or-hiatus' : novelStatus
setNovelStatus(targetStatus)
setAppliedSearchQuery(searchQuery)
reloadNovels(targetStatus, genreStates, platformStates, tagStates, searchQuery, novelSort)
}
const clearSearch = () => {
setSearchQuery('')
setAppliedSearchQuery('')
if (novelStatus === 'history') return
reloadNovels(novelStatus, genreStates, platformStates, tagStates, '', novelSort)
}
const toggleFilterItem = (tab: 'genres' | 'platforms' | 'tags', value: string) => {
const setter = tab === 'genres' ? setGenreStates : tab === 'platforms' ? setPlatformStates : setTagStates
setter(prev => {
const current = prev[value] || 'none'
const next: FilterState = isInertia
? (tab === 'genres'
    ? (current === 'none' ? 'include' : current === 'include' ? 'exclude' : 'none')
    : (current === 'none' ? 'include' : 'none'))
: (current === 'none' ? 'include' : current === 'include' ? 'exclude' : 'none')
const newStates = { ...prev, [value]: next }
if (next === 'none') delete newStates[value]
return newStates
})
}
const applyFilters = () => {
setShowGenreModal(false)
const targetStatus = novelStatus === 'favorites' ? 'ongoing-or-hiatus' : novelStatus
setNovelStatus(targetStatus)
reloadNovels(targetStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort)
}
const clearAllFilters = () => {
setGenreStates({})
setPlatformStates({})
setTagStates({})
setAdultFilter('all')
}
const removeAdultFilter = () => {
setAdultFilter('all')
reloadNovels(novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort, 'all')
}
const removeSingleFilter = (tab: 'genres' | 'platforms' | 'tags', value: string) => {
const states = tab === 'genres' ? genreStates : tab === 'platforms' ? platformStates : tagStates
const setter = tab === 'genres' ? setGenreStates : tab === 'platforms' ? setPlatformStates : setTagStates
const newStates = { ...states }
delete newStates[value]
setter(newStates)
const nextGenres = tab === 'genres' ? newStates : genreStates
const nextPlatforms = tab === 'platforms' ? newStates : platformStates
const nextTags = tab === 'tags' ? newStates : tagStates
reloadNovels(novelStatus, nextGenres, nextPlatforms, nextTags, appliedSearchQuery, novelSort)
}
const saveReadHistory = async (novelId: string, episode: Episode, novel?: Novel) => {
try {
const entry: any = { ...episode, readAt: Date.now() }
if (novel) {
entry.novelTitle = novel.title
entry.novelInfo = novel
}
const newHistory = { ...readHistory, [novelId]: entry }
setReadHistory(newHistory)
await AsyncStorage.setItem(sk('novelReadHistory'), JSON.stringify(newHistory))
const newReadEpisodes = { ...readEpisodes, [`${novelId}_${episode.id}`]: true }
setReadEpisodes(newReadEpisodes)
await AsyncStorage.setItem(sk('novelReadEpisodes'), JSON.stringify(newReadEpisodes))
} catch (e) { console.log(e) }
}
const toggleDarkMode = async () => {
try {
const nextMode = !isDarkMode
setIsDarkMode(nextMode)
await AsyncStorage.setItem('isDarkMode', JSON.stringify(nextMode))
} catch (e) { console.log(e) }
}
const toggleDebugMode = async () => {
try {
const nextMode = !debugMode
setDebugMode(nextMode)
await AsyncStorage.setItem('debugMode', JSON.stringify(nextMode))
} catch (e) { console.log(e) }
}
const openDebugModal = (rawDebug: string) => {
let formatted = rawDebug || ''
try {
formatted = JSON.stringify(JSON.parse(rawDebug), null, 2)
} catch (e) {}
setDebugText(formatted)
setShowDebugModal(true)
}
const copyDebugText = async () => {
await Clipboard.setStringAsync(debugText)
Alert.alert('복사 완료', '디버그 내용이 클립보드에 복사됐습니다.')
}
const resetSession = () => {
finishFavRefresh()
autoFavRefreshedRef.current = false
isBatchActiveRef.current = false
downloadQueueRef.current = []
downloadOnlyEpisodeRef.current = null
downloadInProgressRef.current = false
fullLoadModeRef.current = null
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
fetchedRef.current = false
pendingFavoriteRef.current = {}
setDownloadOnlyEpisode(null)
setBatchProgress(null)
setIsPreparingFullDownload(false)
setIsAutoLoadingAllEpisodes(false)
setShowCaptchaWebView(false)
setCaptchaPendingEpisode(null)
setCaptchaPendingNovel(null)
setIsAuthorSearchMode(false)
setAuthorSearchName('')
setSelectedNovel(null)
setEpisodes([])
setNovels([])
setPage(1)
setHasMore(true)
setNovelSort('')
setGenreStates({})
setPlatformStates({})
setTagStates({})
setFilterModalTab('genres')
setStep('auth')
setClearCacheKey(k => k + 1)
}
const switchSite = async (siteId: string, opts?: { searchTitle?: string, keepStatus?: string }) => {
if (siteId === activeSiteId && !opts) return
try { await AsyncStorage.setItem('activeSiteId', siteId) } catch (e) { console.log(e) }
resetSession()
if (pendingOpenNovelRef.current && (pendingOpenNovelRef.current.sourceSiteId || 'main') !== siteId) pendingOpenNovelRef.current = null
if (pendingStarNovelRef.current && (pendingStarNovelRef.current.sourceSiteId || 'main') !== siteId) pendingStarNovelRef.current = null
if (pendingTitleSearchRef.current && pendingTitleSearchRef.current.siteId !== siteId) pendingTitleSearchRef.current = null
const target = sites.find(x => x.id === siteId)
if (target?.parser !== 'inertia') setBookkorListType('normal')
if (opts?.searchTitle && target?.parser === 'inertia') {
setNovelStatus('all')
setSearchQuery(opts.searchTitle)
setAppliedSearchQuery(opts.searchTitle)
} else if (opts?.searchTitle) {
pendingTitleSearchRef.current = { siteId, title: opts.searchTitle }
setNovelStatus('favorites')
setSearchQuery('')
setAppliedSearchQuery('')
} else {
setNovelStatus(opts?.keepStatus || 'favorites')
setSearchQuery('')
setAppliedSearchQuery('')
}
setActiveSiteId(siteId)
setShowSettingsModal(false)
setShowEpMenu(false)
}
const addSite = async () => {
if (!newSiteName.trim() || !newSiteUrl.trim()) {
Alert.alert('알림', '이름과 주소를 모두 입력하세요.')
return
}
const site: Site = { id: `s${Date.now()}`, name: newSiteName.trim(), url: normalizeUrl(newSiteUrl), parser: newSiteParser }
const next = [...sites, site]
setSites(next)
await AsyncStorage.setItem('sites', JSON.stringify(next))
setNewSiteName('')
setNewSiteUrl('')
}
const removeSite = (id: string) => {
if (id === 'main') return
Alert.alert('사이트 삭제', '이 사이트의 즐겨찾기/기록은 목록에서 숨겨집니다(저장된 파일은 남아있음). 삭제할까요?', [
{ text: '취소', style: 'cancel' },
{ text: '삭제', style: 'destructive', onPress: async () => {
const next = sites.filter(x => x.id !== id)
setSites(next)
await AsyncStorage.setItem('sites', JSON.stringify(next))
if (activeSiteId === id) switchSite('main')
} }
])
}
const saveSettings = async () => {
try {
const u = normalizeUrl(inputDomain)
if (u !== activeSite.url) {
const next = sites.map(x => x.id === activeSiteId ? { ...x, url: u } : x)
setSites(next)
await AsyncStorage.setItem('sites', JSON.stringify(next))
resetSession()
}
setShowSettingsModal(false)
} catch (e) { console.log(e) }
}
const handleClearCacheAndCookie = () => {
Alert.alert(
"캐시 및 인증 정보 초기화",
"웹뷰에 저장된 모든 세션 쿠키와 캐시가 삭제됩니다. 보안 검사가 재작동하는지 테스트하시겠습니까?",
[
{ text: "취소", style: "cancel" },
{
text: "초기화 실행",
style: "destructive",
onPress: () => {
if (webviewRef.current) {
webviewRef.current.clearCache?.(true)
}
fetchedRef.current = false
setNovels([])
setStep('auth')
setShowSettingsModal(false)
setClearCacheKey(prev => prev + 1)
Alert.alert("초기화 완료", "보안인증을 다시 시작합니다.")
}
}
]
)
}
const onMessage = (event: any, fromCaptchaWebView: boolean = false) => {
try {
const messageUrl = event?.nativeEvent?.url
let msg: any = null
try {
msg = JSON.parse(event?.nativeEvent?.data || '')
} catch (parseError) {
if (fromCaptchaWebView) console.log('[CAPTCHA_MESSAGE_PARSE_ERROR]', { url: messageUrl || null, error: String(parseError) })
return
}
if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return
if (fromCaptchaWebView) console.log('[CAPTCHA_MESSAGE_RECEIVED]', { type: msg.type, url: messageUrl || null, textLength: typeof msg.text === 'string' ? msg.text.length : undefined, stage: msg.stage || undefined })
if (typeof messageUrl !== 'string' || !messageUrl) {
if (fromCaptchaWebView) console.log('[CAPTCHA_MESSAGE_URL_MISSING]', { type: msg.type })
return
}
let messageOrigin = ''
let activeOrigin = ''
try {
messageOrigin = new URL(messageUrl).origin
activeOrigin = new URL(baseDomain).origin
} catch (e) {
if (fromCaptchaWebView) console.log('[CAPTCHA_MESSAGE_URL_INVALID]', { messageUrl: String(messageUrl) })
return
}
if (!messageOrigin || !sameSiteOrigin(messageOrigin, activeOrigin)) {
console.log(fromCaptchaWebView ? '[CAPTCHA_MESSAGE_DROPPED]' : '[MSG_DROPPED]', { messageOrigin, activeOrigin, type: msg.type })
return
}
if (msg.type === 'novels' && (!msg.data || !Array.isArray(msg.data.novels) || !Number.isInteger(msg.page))) return
if (msg.type === 'episodes' && (!msg.data || !Array.isArray(msg.data.items))) return
if (msg.type === 'episodesOlder' && (!msg.data || !Array.isArray(msg.data.items))) return
if (msg.type === 'reader' && typeof msg.text !== 'string') return
if (msg.type === 'reader' && fromCaptchaWebView && captchaPendingEpisode && msg.text && msg.text !== '본문을 불러오지 못했습니다.') {
captchaBodyReceivedRef.current = true
console.log('[CAPTCHA_WEBVIEW_BODY_RECEIVED]', { episodeId: captchaPendingEpisode.id, textLength: msg.text.length })
}
if (msg.type === 'captchaRequired') {
if (step !== 'loading' || !selectedNovel || !isInertia) return
console.log('[BOOKKOR_CAPTCHA_REQUIRED]', msg.diagnostic || {})
if (downloadOnlyEpisodeRef.current) {
const ep = downloadOnlyEpisodeRef.current
downloadInProgressRef.current = false
downloadOnlyEpisodeRef.current = null
setDownloadOnlyEpisode(null)
if (isBatchActiveRef.current) {
batchDoneRef.current += 1
if (!batchFailedRef.current.some(item => item.id === ep.id)) batchFailedRef.current.push(ep)
setBatchProgress({ done: batchDoneRef.current, total: batchTotalRef.current })
}
setCaptchaPendingEpisode(ep)
setCaptchaPendingNovel(null)
} else if (selectedEpisode) {
setStep('reader')
setCaptchaPendingEpisode(selectedEpisode)
setCaptchaPendingNovel(null)
} else {
setCaptchaPendingEpisode(null)
setCaptchaPendingNovel(selectedNovel)
}
setShowCaptchaWebView(true)
return
}
if (msg.type === 'captchaDiagnostic') {
if (fromCaptchaWebView) console.log('[CAPTCHA_EXTRACT_DIAGNOSTIC]', msg)
return
}
if (msg.type === 'debug') {
if (fromCaptchaWebView) console.log('[CAPTCHA_EXTRACT_DEBUG]', msg.html)
if (debugMode) openDebugModal(msg.html)
return
}
if (msg.type === 'netLog') {
if (debugMode && !bodyDbgShownRef.current) {
bodyDbgShownRef.current = true
openDebugModal(JSON.stringify({ stage: 'body-network-log', fast: bodyDbgInfoRef.current, eb: msg.eb, net: msg.log }))
}
return
}
if (msg.type === 'bkKeys') {
if (msg.kid && msg.k) bkKeysRef.current = { kid: String(msg.kid), k: String(msg.k) }
return
}
if (msg.type === 'readerFallback') {
if (step !== 'loading') return
if (debugMode && msg.info) bodyDbgInfoRef.current = msg.info
const fbUrl = msg.href.startsWith('http') ? msg.href : `${baseDomain}${msg.href.startsWith('/') ? '' : '/'}${msg.href}`
readerUrlRef.current = fbUrl
webViewPageUrlRef.current = fbUrl
setClearCacheKey(prev => prev + 1)
return
}
if (msg.type === 'novels') {
const newNovels = (msg.data.novels || []).map((novel: Novel) => ({ ...novel, sourceSiteId: activeSiteId }))
setIsRefreshing(false)
setHasMore(msg.hasMore !== false)
if (msg.page === 1) setNovels(newNovels)
else setNovels(prev => [...prev, ...newNovels])
if (msg.status === 'author-search' && typeof msg.exact === 'boolean') {
setAuthorSearchExact(msg.exact)
}
setPage(msg.page)
setIsMoreLoading(false)
setStep('list')
} else if (msg.type === 'episodes') {
setEpisodes(msg.data.items)
setNovelDetail(msg.data.info)
setHasOlderEpisodes(!!msg.data.hasOlder)
setEpisodesCursor(msg.data.cursor || null)
setStep('episodes')
const totalCount = selectedNovel?.episodeCount || 0
if (msg.data.hasOlder && msg.data.cursor && selectedNovel && totalCount > 0 && totalCount <= AUTO_LOAD_ALL_THRESHOLD) {
fullLoadModeRef.current = 'auto'
setIsAutoLoadingAllEpisodes(true)
webviewRef.current?.injectJavaScript(makeFetchOlderEpisodesJS(selectedNovel.id, msg.data.cursor))
}
} else if (msg.type === 'episodesOlder') {
setEpisodes(prev => {
const existingIds = new Set(prev.map(e => e.id))
const newOnes = (msg.data.items || []).filter((e: Episode) => !existingIds.has(e.id))
return [...prev, ...newOnes]
})
setHasOlderEpisodes(!!msg.data.hasOlder)
setEpisodesCursor(msg.data.cursor || null)
const mode = fullLoadModeRef.current
if (mode) {
if (mode === 'download') setPrepareFullDownloadCount(prev => prev + (msg.data.items || []).length)
if (msg.data.hasOlder && msg.data.cursor && selectedNovel) {
webviewRef.current?.injectJavaScript(makeFetchOlderEpisodesJS(selectedNovel.id, msg.data.cursor))
} else {
fullLoadModeRef.current = null
setIsAutoLoadingAllEpisodes(false)
if (mode === 'download') {
setIsPreparingFullDownload(false)
setTimeout(() => runBatchDownloadConfirm(), 60)
}
}
} else {
setIsLoadingOlderEpisodes(false)
}
} else if (msg.type === 'reader') {
// 북코가 본문 대신 "다음 회차 더 보기"와 회차 제목 목록을 반환하는 경우
// EB 가로채기뿐 아니라 일반 reader 추출 경로에서도 인증을 요청한다.
// 일반 본문 대부분에는 '다음'이 없으므로 값싼 선행 검사로 정규식 검색을 건너뛴다.
const hasMoreLabel = msg.text.includes('다음') &&
/다음\s*회차\s*더\s*보기|다음\s*회차\s*보기/.test(msg.text);
const rejectedEpisodeList = hasMoreLabel &&
/(?:^|\n)\s*\d+\s*화\s*[^\n]{1,100}/.test(msg.text);
if (isInertia && step === 'loading' && selectedNovel && rejectedEpisodeList) {
console.log('[BOOKKOR_BODY_REJECTED]', {
reason: 'episode-list-instead-of-body',
textLength: msg.text.length,
preview: msg.text.slice(0, 240)
});
if (downloadOnlyEpisodeRef.current) {
const ep = downloadOnlyEpisodeRef.current;
downloadInProgressRef.current = false;
downloadOnlyEpisodeRef.current = null;
setDownloadOnlyEpisode(null);
if (isBatchActiveRef.current) {
if (!batchFailedRef.current.some(item => item.id === ep.id)) batchFailedRef.current.push(ep);
batchDoneRef.current += 1;
setBatchProgress({ done: batchDoneRef.current, total: batchTotalRef.current });
}
setCaptchaPendingEpisode(ep);
setCaptchaPendingNovel(null);
} else {
const ep = appendEpisodeRef.current || selectedEpisode;
setCaptchaPendingEpisode(ep || null);
setCaptchaPendingNovel(ep ? null : selectedNovel);
setStep('reader');
}
console.log('[CAPTCHA_MODAL_REQUEST]', {
source: 'episode-list-instead-of-body',
step,
pendingEpisode: (appendEpisodeRef.current || selectedEpisode)?.id ?? null,
pendingNovel: selectedNovel.id,
downloadOnly: !!downloadOnlyEpisodeRef.current,
readerUrl: readerUrlRef.current,
webViewUrl: webViewPageUrlRef.current,
});
setShowCaptchaWebView(true);
return;
}
if (msg.viaEb) {
console.log('[BOOKKOR_BODY_RECEIVED]', {
receivedAt: Date.now(),
textLength: typeof msg.text === 'string' ? msg.text.length : 0,
timing: msg.timing || null
});
const normPath = (u: string) => {
let pth = (u || '').replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0] || '/'
try { pth = decodeURIComponent(pth) } catch (e) {}
return pth
}
if (!readerUrlRef.current || step !== 'loading' || normPath(readerUrlRef.current) !== normPath(msg.url)) return
console.log('[reader] /_eb 가로채기로 본문 수신')
}
readerUrlRef.current = ''
if (fromCaptchaWebView && captchaPendingEpisode && msg.text && msg.text !== '본문을 불러오지 못했습니다.' && selectedNovel &&
(isBatchActiveRef.current || (step === 'loading' && !appendEpisodeRef.current))) {
const ep = captchaPendingEpisode
saveEpisodeToDownload(selectedNovel, ep, msg.text)
if (isBatchActiveRef.current) {
batchFailedRef.current = batchFailedRef.current.filter(item => item.id !== ep.id)
setBatchProgress({ done: batchDoneRef.current, total: batchTotalRef.current })
} else {
Alert.alert('다운로드 완료', `${ep.num} ${ep.title}\n저장되었습니다.`)
webViewPageUrlRef.current = ''
setStep('episodes')
}
return
}
if (downloadOnlyEpisodeRef.current) {
if (!downloadInProgressRef.current) return
downloadInProgressRef.current = false
const ep = downloadOnlyEpisodeRef.current
downloadOnlyEpisodeRef.current = null
setDownloadOnlyEpisode(null)
const ok = !!(msg.text && msg.text !== '본문을 불러오지 못했습니다.' && selectedNovel)
if (ok && selectedNovel) {
saveEpisodeToDownload(selectedNovel, ep, msg.text)
}
if (isBatchActiveRef.current) {
batchDoneRef.current += 1
if (!ok) {
batchFailedRef.current.push(ep)
const url = ep.href.startsWith('http') ? ep.href : `${baseDomain}${ep.href}`
setBatchProgress({ done: batchDoneRef.current, total: batchTotalRef.current })
if (isInertia) {
setTimeout(() => processBatchQueue(), batchGap())
} else {
setCaptchaPendingEpisode(ep)
setShowCaptchaWebView(true)
}
} else {
setBatchProgress({ done: batchDoneRef.current, total: batchTotalRef.current })
setTimeout(() => processBatchQueue(), batchGap())
}
} else {
if (ok) {
Alert.alert('다운로드 완료', `${ep.num} ${ep.title}\n저장되었습니다.`)
} else {
if (isInertia) {
Alert.alert('다운로드 실패', `${ep.num} ${ep.title}\n본문을 불러오지 못했습니다.`)
} else {
setCaptchaPendingEpisode(ep)
setShowCaptchaWebView(true)
}
}
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
setStep('episodes')
}
} else if (appendEpisodeRef.current) {
const ep = appendEpisodeRef.current
appendEpisodeRef.current = null
setIsLoadingNextChapter(false)
loadingNextChapterRef.current = false
if (msg.text && msg.text !== '본문을 불러오지 못했습니다.') {
setReaderChapters(prev => [...prev, { episode: ep, text: msg.text }])
if (selectedNovel && downloadEnabled[downloadKey(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)]) {
saveEpisodeToDownload(selectedNovel, ep, msg.text)
}
}
} else if (!loadingNextChapterRef.current) {
if (msg.text && msg.text !== '본문을 불러오지 못했습니다.') {
setReaderLoadFailed(false)
setReaderText(msg.text)
setReaderChapters([])
setScrollProgress(0)
setStep('reader')
if (selectedNovel && selectedEpisode && downloadEnabled[downloadKey(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)]) {
saveEpisodeToDownload(selectedNovel, selectedEpisode, msg.text)
}
} else {
setReaderLoadFailed(true)
setReaderText('')
setReaderChapters([])
setStep('reader')
}
}
} else if (msg.type === 'readerAppend') {
appendEpisodeRef.current = null
setIsLoadingNextChapter(false)
loadingNextChapterRef.current = false
if (msg.episode && msg.text && msg.text !== '본문을 불러오지 못했습니다.') {
setReaderChapters(prev => [...prev, { episode: msg.episode, text: msg.text }])
if (selectedNovel && downloadEnabled[downloadKey(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)]) {
saveEpisodeToDownload(selectedNovel, msg.episode, msg.text)
}
}
} else if (msg.type === 'novelInfo') {
if (favRefreshCurrentRef.current && favRefreshCurrentRef.current.id === msg.data.id && favRefreshCurrentRef.current.siteId === activeSiteId) {
const newThumb: string = msg.data.thumbnailUrl || ''
if (newThumb) {
setFavorites(prev => {
let changed = false
const updated = prev.map(f => {
if (favoriteKey(f) === favoriteKey({ ...msg.data, sourceSiteId: activeSiteId }) && f.thumbnailUrl !== newThumb) {
changed = true
return { ...f, thumbnailUrl: newThumb }
}
return f
})
if (!changed) return prev
saveFavoritesForSite(updated, activeSiteId, AsyncStorage).catch(e => console.log(e))
return updated
})
}
advanceFavRefresh()
return
}
const pendingKey = `${activeSiteId}::${msg.data.id}`
const pending = pendingFavoriteRef.current[pendingKey]
if (pending) {
delete pendingFavoriteRef.current[pendingKey]
const newNovel: Novel = {
...msg.data,
title: msg.data.title || pending.title,
sourceSiteId: pending.siteId
}
setFavorites(prev => {
if (prev.some(fav => favoriteKey(fav) === favoriteKey(newNovel))) return prev
const updated = [...prev, newNovel]
saveFavoritesForSite(updated, pending.siteId, AsyncStorage).catch(e => console.log(e))
return updated
})
}
} else if (msg.type === 'novelInfoError') {
if (favRefreshCurrentRef.current && favRefreshCurrentRef.current.id === msg.id && favRefreshCurrentRef.current.siteId === activeSiteId) advanceFavRefresh()
} else if (msg.type === 'error') {
console.log('[MSG_ERROR]', (Date.now() - APP_T0) + 'ms', 'step=' + step, String(msg.message || '').slice(0, 200))
setIsMoreLoading(false)
setHasMore(false)
if (downloadOnlyEpisodeRef.current) {
if (!downloadInProgressRef.current) return
downloadInProgressRef.current = false
const ep = downloadOnlyEpisodeRef.current
downloadOnlyEpisodeRef.current = null
setDownloadOnlyEpisode(null)
if (isBatchActiveRef.current) {
batchDoneRef.current += 1
batchFailedRef.current.push(ep)
setBatchProgress({ done: batchDoneRef.current, total: batchTotalRef.current })
if (isInertia) {
setTimeout(() => processBatchQueue(), batchGap())
} else {
setCaptchaPendingEpisode(ep)
setShowCaptchaWebView(true)
}
} else {
if (isInertia) {
Alert.alert('다운로드 실패', `${ep.num} ${ep.title}\n네트워크 오류가 발생했습니다.`)
} else {
setCaptchaPendingEpisode(ep)
setShowCaptchaWebView(true)
}
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
setStep('episodes')
}
} else if (step === 'loading') {
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
setStep('list')
}
if (fullLoadModeRef.current) {
const failedMode = fullLoadModeRef.current
fullLoadModeRef.current = null
setIsAutoLoadingAllEpisodes(false)
if (failedMode === 'download') {
setIsPreparingFullDownload(false)
Alert.alert('알림', '전체 회차 목록을 불러오는 중 오류가 발생했습니다. 다시 시도해주세요.')
}
}
}
} catch (e) { console.log('파싱 에러', e) }
}
const onNavigationStateChange = (navState: any) => {
const isChallenge = navState.title?.includes('Just a moment') || navState.url.includes('challenges.cloudflare.com') || (navState.loading && navState.title === '');
setShowChallenge(isChallenge)
if (!navState.loading && !isChallenge) {
try {
const navOrigin = new URL(navState.url).origin
const curOrigin = new URL(baseDomain).origin
if (navOrigin !== curOrigin && sameSiteOrigin(navOrigin, curOrigin)) {
const nextSites = sitesRef.current.map(x => x.id === activeSiteId ? { ...x, url: navOrigin } : x)
setSites(nextSites)
AsyncStorage.setItem('sites', JSON.stringify(nextSites)).catch(e => console.log(e))
}
} catch (e) {}
}
if (step === 'auth') return
const domainKey = baseDomain.replace(/^https?:\/\//, '')
if (!readerUrlRef.current) {
if (!fetchedRef.current && navState.title && !isChallenge && navState.url.includes(domainKey) && (step === 'list' || step === 'loading')) {
fetchedRef.current = true
if (novelStatus !== 'favorites' && novelStatus !== 'history' && novelStatus !== 'downloads' && step === 'loading' && novels.length === 0) {
webviewRef.current?.injectJavaScript(buildNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery))
}
}
}
if (!isChallenge && /\/novel\/[^/?#]+\/[^/?#]+(?:[?#].*)?$/.test(navState.url) && !navState.loading) {
if (appendEpisodeRef.current) {
const ep = appendEpisodeRef.current
const epJson = JSON.stringify(ep)
webviewRef.current?.injectJavaScript(makeAppendEpisodeJS(epJson))

} else {
webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS);
}
}
}
const loadMoreNovels = () => {
if (isAuthorSearchMode) {
if (isMoreLoading || !hasMore || step !== 'list') return
setIsMoreLoading(true)
webviewRef.current?.injectJavaScript(makeFetchAuthorSearchJS(authorSearchName, page + 1, searchKind))
return
}
if (novelStatus === 'favorites' || novelStatus === 'history' || novelStatus === 'downloads' || isMoreLoading || !hasMore || step !== 'list') return
setIsMoreLoading(true)
webviewRef.current?.injectJavaScript(buildNovelsJS(page + 1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort))
}
const fetchEpisodes = (novel: Novel) => {
const sourceSiteId = novel.sourceSiteId || activeSiteId
if (sourceSiteId !== activeSiteId) {
pendingOpenNovelRef.current = { ...novel, sourceSiteId }
switchSite(sourceSiteId, { keepStatus: novelStatus === 'history' ? 'history' : 'favorites' })
return
}
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
setSelectedNovel(novel)
setStep('loading')
setNovelDetail(null)
setIsOfflineMode(false)
setEpisodesCursor(null)
setHasOlderEpisodes(false)
setIsLoadingOlderEpisodes(false)
fullLoadModeRef.current = null
setIsPreparingFullDownload(false)
setIsAutoLoadingAllEpisodes(false)
setPrepareFullDownloadCount(0)
setTimeout(() => {
webviewRef.current?.injectJavaScript(isInertia ? makeFetchEpisodesInertiaJS(novel.id) : makeFetchEpisodesJS(novel.id))
}, 100)
}
useEffect(() => {
if (step !== 'list') return
const openPending = pendingOpenNovelRef.current
if (openPending && (openPending.sourceSiteId || 'main') === activeSiteId) {
pendingOpenNovelRef.current = null
setTimeout(() => fetchEpisodes(openPending), 300)
return
}
const starPending = pendingStarNovelRef.current
if (starPending && (starPending.sourceSiteId || 'main') === activeSiteId) {
pendingStarNovelRef.current = null
setTimeout(() => addHistoryItemToFavorites(starPending), 300)
return
}
const titlePending = pendingTitleSearchRef.current
if (titlePending && titlePending.siteId === activeSiteId) {
pendingTitleSearchRef.current = null
setTimeout(() => searchByTitle(titlePending.title), 300)
}
}, [step, activeSiteId])
const loadOlderEpisodes = () => {
if (!selectedNovel || !episodesCursor || !hasOlderEpisodes || isLoadingOlderEpisodes || isOfflineMode || fullLoadModeRef.current) return
setIsLoadingOlderEpisodes(true)
webviewRef.current?.injectJavaScript(makeFetchOlderEpisodesJS(selectedNovel.id, episodesCursor))
}
const viewDownloadedEpisodes = (novel: Novel) => {
const siteId = novel.sourceSiteId || activeSiteId
const entry = getDownloadedEntry(novel.id, siteId)
const eps: Episode[] = entry
? Object.values(entry.episodes)
.sort((a, b) => (parseFloat(b.num.replace(/[^0-9.]/g, '')) || 0) - (parseFloat(a.num.replace(/[^0-9.]/g, '')) || 0))
.map(e => ({
id: e.id,
num: e.num,
title: e.title,
date: e.date || '',
href: e.href || '',
paid: (e.paid || '') as Episode['paid'],
platform: e.platform || ''
}))
: []
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
setSelectedNovel(novel)
setEpisodes(eps)
setNovelDetail(null)
setIsOfflineMode(true)
setEpisodesCursor(null)
setHasOlderEpisodes(false)
setIsLoadingOlderEpisodes(false)
fullLoadModeRef.current = null
setIsPreparingFullDownload(false)
setIsAutoLoadingAllEpisodes(false)
setPrepareFullDownloadCount(0)
setStep('episodes')
}
useEffect(() => {
if (isOfflineMode && selectedNovel && step === 'episodes') {
const entry = getDownloadedEntry(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)
const eps: Episode[] = entry
? Object.values(entry.episodes)
.sort((a, b) => (parseFloat(b.num.replace(/[^0-9.]/g, '')) || 0) - (parseFloat(a.num.replace(/[^0-9.]/g, '')) || 0))
.map(e => ({
id: e.id,
num: e.num,
title: e.title,
date: e.date || '',
href: e.href || '',
paid: (e.paid || '') as Episode['paid'],
platform: e.platform || ''
}))
: []
setEpisodes(eps)
}
}, [downloadedNovels])
const goBackToList = () => {
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
setStep('list')
setTimeout(() => {
if (savedScrollOffset.current > 0) {
listScrollRef.current?.scrollToOffset({ offset: savedScrollOffset.current, animated: false })
}
}, 50)
}
const startBodyLoad = (episode: Episode) => {
if (isInertia && USE_INERTIA_FAST_BODY) {
readerUrlRef.current = ''
setTimeout(() => {
webviewRef.current?.injectJavaScript(makeFetchBodyInertiaFastJS(episode.href, bkKeysRef.current.kid, bkKeysRef.current.k))
}, 50)
return
}
const url = episode.href.startsWith('http')
? episode.href
: `${baseDomain}${episode.href.startsWith('/') ? '' : '/'}${episode.href}`
readerUrlRef.current = url
webViewPageUrlRef.current = url
setClearCacheKey(prev => prev + 1)
}
const openReader = (episode: Episode) => {
if (selectedNovel) saveReadHistory(selectedNovel.id, episode, selectedNovel)
setSelectedEpisode(episode)
setStep('loading')
setReaderText('')
setReaderChapters([])
setReaderLoadFailed(false)
setIsLoadingNextChapter(false)
loadingNextChapterRef.current = false
appendEpisodeRef.current = null
setShowReaderUI(true)
startBodyLoad(episode)
}
const openDownloadedReader = async (episode: Episode) => {
if (!selectedNovel) return
saveReadHistory(selectedNovel.id, episode, selectedNovel)
setSelectedEpisode(episode)
setReaderChapters([])
setReaderLoadFailed(false)
setShowReaderUI(true)
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
setStep('loading')
try {
const siteId = selectedNovel.sourceSiteId || activeSiteId
const meta = getDownloadedEntry(selectedNovel.id, siteId)?.episodes[episode.id]
if (!meta) throw new Error('저장된 파일 정보를 찾을 수 없습니다.')
const dir = `${dlRoot(siteId)}${selectedNovel.id}/`
const text = await FileSystem.readAsStringAsync(dir + meta.fileName, { encoding: 'utf8' })
setReaderText(text)
setScrollProgress(0)
setStep('reader')
} catch (e) {
setReaderText('')
setReaderLoadFailed(true)
setStep('reader')
}
}
useEffect(() => {
console.log('[STEP]', (Date.now() - APP_T0) + 'ms', step, 'readerUrl=' + !!readerUrlRef.current, 'fetched=' + fetchedRef.current)
}, [step])
const goToEpisode = (episode: Episode) => {
if (isOfflineMode) openDownloadedReader(episode)
else openReader(episode)
}
const downloadEpisodeOnly = (episode: Episode) => {
if (!selectedNovel) return
if (!episode.href) {
Alert.alert('오류', '이 화의 원본 링크 정보가 없어 새로 받을 수 없습니다.')
return
}
downloadOnlyEpisodeRef.current = episode
downloadInProgressRef.current = true
setDownloadOnlyEpisode(episode)
setReaderLoadFailed(false)
appendEpisodeRef.current = null
loadingNextChapterRef.current = false
setStep('loading')
startBodyLoad(episode)
}
const redownloadEpisode = async (episode: Episode) => {
if (!selectedNovel) return
if (!episode.href) {
Alert.alert('오류', '이 화의 원본 링크 정보가 없어 다시 받을 수 없습니다. 목록에서 새로 읽으면 다시 저장됩니다.')
return
}
await deleteEpisodeDownload(selectedNovel.id, episode.id, selectedNovel.sourceSiteId || activeSiteId)
downloadEpisodeOnly(episode)
}
const processBatchQueue = () => {
if (!isBatchActiveRef.current) return
const next = downloadQueueRef.current.shift()
if (!next) {
finishBatchDownload()
return
}
downloadOnlyEpisodeRef.current = next
downloadInProgressRef.current = true
setDownloadOnlyEpisode(next)
setReaderLoadFailed(false)
appendEpisodeRef.current = null
loadingNextChapterRef.current = false
setStep('loading')
startBodyLoad(next)
}
const finishBatchDownload = () => {
isBatchActiveRef.current = false
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
const done = batchDoneRef.current
const total = batchTotalRef.current
const failed = batchFailedRef.current.length
setBatchProgress(null)
setStep('episodes')
Alert.alert(
'전체 다운로드 완료',
`${done - failed}/${total}화 저장 완료${failed > 0 ? `\n실패: ${failed}화 (해당 화의 🔄 버튼으로 재시도해주세요)` : ''}`
)
}
const cancelBatchDownload = () => {
isBatchActiveRef.current = false
downloadQueueRef.current = []
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
downloadOnlyEpisodeRef.current = null
downloadInProgressRef.current = false
setDownloadOnlyEpisode(null)
const done = batchDoneRef.current
const total = batchTotalRef.current
setBatchProgress(null)
setStep('episodes')
Alert.alert('다운로드 중단됨', `${done}/${total}화까지 받은 상태에서 중단했습니다.`)
}
const startBatchDownload = (eps: Episode[]) => {
const targets = eps.filter(ep => !!ep.href)
if (targets.length === 0) {
Alert.alert('알림', '받을 수 있는 화가 없습니다.')
return
}
downloadQueueRef.current = [...targets]
batchTotalRef.current = targets.length
batchDoneRef.current = 0
batchFailedRef.current = []
isBatchActiveRef.current = true
setBatchProgress({ done: 0, total: targets.length })
processBatchQueue()
}
const runBatchDownloadConfirm = () => {
if (!selectedNovel || episodes.length === 0) {
Alert.alert('알림', '에피소드 목록이 없습니다.')
return
}
const downloadable = episodes.filter(ep => !!ep.href)
const notDownloaded = downloadable.filter(ep => !getDownloadedEntry(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)?.episodes[ep.id])
if (downloadable.length === 0) {
Alert.alert('알림', '받을 수 있는 화 정보가 없습니다.')
return
}
const buttons: any[] = [{ text: '취소', style: 'cancel' }]
if (notDownloaded.length > 0 && notDownloaded.length < downloadable.length) {
buttons.push({ text: `안 받은 ${notDownloaded.length}화만`, onPress: () => startBatchDownload(notDownloaded) })
}
buttons.push({
text: notDownloaded.length === downloadable.length ? `전체 ${downloadable.length}화 받기` : '전체 다시 받기',
onPress: () => startBatchDownload(downloadable)
})
Alert.alert(
'전체 다운로드',
`총 ${downloadable.length}화 중 ${notDownloaded.length}화가 아직 저장되지 않았습니다.\n화 수가 많으면 시간이 오래 걸릴 수 있습니다.`,
buttons
)
}
const cancelPrepareFullDownload = () => {
fullLoadModeRef.current = null
setIsPreparingFullDownload(false)
setIsAutoLoadingAllEpisodes(false)
}
const confirmBatchDownload = () => {
if (!selectedNovel) {
Alert.alert('알림', '에피소드 목록이 없습니다.')
return
}
if (hasOlderEpisodes && !isOfflineMode) {
if (!episodesCursor) {
Alert.alert('알림', '이전 회차 정보를 확인할 수 없습니다. 잠시 후 다시 시도해주세요.')
return
}
if (fullLoadModeRef.current === 'auto') {
fullLoadModeRef.current = 'download'
setIsPreparingFullDownload(true)
return
}
fullLoadModeRef.current = 'download'
setPrepareFullDownloadCount(episodes.length)
setIsPreparingFullDownload(true)
webviewRef.current?.injectJavaScript(makeFetchOlderEpisodesJS(selectedNovel.id, episodesCursor))
return
}
runBatchDownloadConfirm()
}
const handleScrollEvent = (event: any) => {
if (isSliderMoving.current) return
const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent
const maxScrollY = contentSize.height - layoutMeasurement.height
if (maxScrollY > 0) {
const percentage = Math.round((contentOffset.y / maxScrollY) * 100)
if (percentage !== scrollProgress) {
setScrollProgress(percentage)
}
}
}
const handleSliderValueChange = (value: number) => {
setScrollProgress(value)
const maxScrollY = contentHeight - scrollViewHeight
if (maxScrollY > 0 && readerScrollRef.current) {
const targetY = (value / 100) * maxScrollY
try {
readerScrollRef.current.scrollTo({ y: targetY, animated: false })
} catch (e) {
console.log('Scroll error', e)
}
}
}
useEffect(() => {
if (showCaptchaWebView) captchaBodyReceivedRef.current = false
}, [showCaptchaWebView])
const currentEpIndex = selectedEpisode ? episodes.findIndex(ep => ep.id === selectedEpisode.id) : -1
const hasPrev = currentEpIndex < episodes.length - 1 && currentEpIndex !== -1
const hasNext = currentEpIndex > 0
const activeGenreCount = Object.values(genreStates).filter(s => s !== 'none').length
const activePlatformCount = Object.values(platformStates).filter(s => s !== 'none').length
const activeTagCount = Object.values(tagStates).filter(s => s !== 'none').length
const totalActiveFilterCount = activeGenreCount + activePlatformCount + activeTagCount + (isInertia && adultFilter !== 'all' ? 1 : 0)
const historyEpOf = (item: Novel): any => {
const siteId = item.sourceSiteId || activeSiteId
return siteId === activeSiteId ? readHistory[item.id] : otherHistories[siteId]?.[item.id]
}
const historyEntries: { siteId: string, ep: any, novel: Novel }[] = novelStatus !== 'history' ? [] : (() => {
const all: { siteId: string, ep: any, novel: Novel }[] = []
const add = (siteId: string, hist: Record<string, any>) => {
Object.entries(hist || {}).forEach(([novelId, ep]) => {
const found = favorites.find(f => f.id === novelId && (f.sourceSiteId || 'main') === siteId)
const info = (ep as any).novelInfo as Novel | undefined
const title = found?.title || info?.title || (ep as any).novelTitle || novelId
const base: Novel = found || info || { id: novelId, title, author: '', status: '', episodeCount: 0, genre: '', thumbnailUrl: '', platform: '', paid: '' }
all.push({ siteId, ep, novel: { ...base, sourceSiteId: siteId } })
})
}
add(activeSiteId, readHistory as any)
Object.entries(otherHistories).forEach(([siteId, hist]) => {
if (siteId !== activeSiteId && sites.some(x => x.id === siteId)) add(siteId, hist)
})
const q = appliedSearchQuery.trim().toLowerCase()
const filtered = q ? all.filter(h => (h.novel.title || '').toLowerCase().includes(q) || (h.novel.author || '').toLowerCase().includes(q)) : all
return filtered.sort((a, b) => (b.ep.readAt || 0) - (a.ep.readAt || 0))
})()
const displayNovels = isAuthorSearchMode
? novels
: novelStatus === 'favorites'
? sortFavorites(favorites, favSort, unreadCounts)
: novelStatus === 'downloads'
? Object.values(downloadedNovels).map(d => d.novel)
: novelStatus === 'history'
? historyEntries.map(h => h.novel)
: novels
const isReaderWebViewActive = !!readerUrlRef.current && step === 'loading'
return (
<SafeAreaProvider>
<SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
<StatusBar style={isDarkMode ? "light" : "dark"} />
<Modal visible={showDebugModal} animationType="slide" presentationStyle="pageSheet">
<SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
<View style={[styles.modalHeader, isDarkMode && styles.modalHeaderDark]}>
<TouchableOpacity onPress={() => setShowDebugModal(false)}>
<Text style={[styles.modalCancel, isDarkMode && styles.textDarkGrey]}>닫기</Text>
</TouchableOpacity>
<Text style={[styles.modalTitle, isDarkMode && styles.textDark]}>DEBUG</Text>
<TouchableOpacity onPress={copyDebugText}>
<Text style={styles.modalApply}>복사</Text>
</TouchableOpacity>
</View>
<TextInput
value={debugText}
multiline
editable={false}
selectTextOnFocus
style={[styles.debugInput, isDarkMode && styles.debugInputDark]}
/>
</SafeAreaView>
</Modal>
<Modal visible={showWebViewReader} animationType="slide" presentationStyle="fullScreen">
<SafeAreaView style={[{ flex: 1, backgroundColor: '#fff' }, isDarkMode && { backgroundColor: '#121212' }]}>
<View style={[styles.webviewReaderHeader, isDarkMode && styles.webviewReaderHeaderDark]}>
<TouchableOpacity onPress={() => setShowWebViewReader(false)}>
<Text style={[styles.webviewReaderClose, isDarkMode && styles.textDark]}>← 닫기</Text>
</TouchableOpacity>
<Text numberOfLines={1} style={[styles.webviewReaderTitle, isDarkMode && styles.textDark]}>
{webViewReaderTitle}
</Text>
<TouchableOpacity onPress={() => readerWebviewRef.current?.reload()}>
<Text style={{ fontSize: 18 }}>🔄</Text>
</TouchableOpacity>
</View>
<WebView
ref={readerWebviewRef}
source={{ uri: webViewReaderUrl }}
style={{ flex: 1 }}
javaScriptEnabled={true}
domStorageEnabled={true}
sharedCookiesEnabled={true}
thirdPartyCookiesEnabled={true}
cacheEnabled={true}
originWhitelist={['*']}
userAgent={webViewCustomUA}
setSupportMultipleWindows={false}
/>
</SafeAreaView>
</Modal>
{showCaptchaWebView && <View
style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 9999, elevation: 9999, backgroundColor: isDarkMode ? '#121212' : '#FFFFFF' }}
>
<SafeAreaView style={{ flex: 1, backgroundColor: isDarkMode ? '#121212' : '#FFFFFF' }}>
<View style={[styles.webviewReaderHeader, isDarkMode && styles.webviewReaderHeaderDark]}>
<TouchableOpacity onPress={() => {
setShowCaptchaWebView(false)
setCaptchaPendingEpisode(null)
setCaptchaPendingNovel(null)
if (isBatchActiveRef.current) cancelBatchDownload()
}}>
<Text style={[styles.webviewReaderClose, isDarkMode && styles.textDark]}>✕ 취소</Text>
</TouchableOpacity>
<Text numberOfLines={1} style={[styles.webviewReaderTitle, isDarkMode && styles.textDark]}>
🛡 북코 보안 인증을 완료한 뒤 아래 버튼을 누르세요
</Text>
<TouchableOpacity
style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: '#007AFF', borderRadius: 14 }}
onPress={() => {
if (captchaBodyReceivedRef.current) {
setShowCaptchaWebView(false)
setCaptchaPendingEpisode(null)
setCaptchaPendingNovel(null)
if (isBatchActiveRef.current) setTimeout(() => processBatchQueue(), 600)
return
}
setShowCaptchaWebView(false)
if (captchaPendingNovel) {
const novel = captchaPendingNovel
setCaptchaPendingNovel(null)
setTimeout(() => {
setStep('loading')
webviewRef.current?.injectJavaScript(makeFetchEpisodesInertiaJS(novel.id))
}, 700)
return
}
if (captchaPendingEpisode) {
if (isBatchActiveRef.current) {
downloadQueueRef.current.unshift(captchaPendingEpisode)
batchFailedRef.current = batchFailedRef.current.filter(e => e.id !== captchaPendingEpisode.id)
batchDoneRef.current = Math.max(0, batchDoneRef.current - 1)
setCaptchaPendingEpisode(null)
setTimeout(() => processBatchQueue(), 600)
} else if (downloadOnlyEpisodeRef.current === null && !isBatchActiveRef.current && step === 'reader') {
const ep = captchaPendingEpisode
setCaptchaPendingEpisode(null)
setTimeout(() => openReader(ep), 600)
} else {
const ep = captchaPendingEpisode
setCaptchaPendingEpisode(null)
setTimeout(() => downloadEpisodeOnly(ep), 600)
}
}
}}
>
<Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 13 }}>통과 완료 →</Text>
</TouchableOpacity>
</View>
<WebView
ref={captchaWebviewRef}
source={{ uri: captchaPendingNovel
? `${baseDomain.replace(/\/$/, '')}/${encodeURIComponent(captchaPendingNovel.id)}`
: captchaPendingEpisode
? (captchaPendingEpisode.href.startsWith('http') ? captchaPendingEpisode.href : `${baseDomain}${captchaPendingEpisode.href}`)
: baseDomain
}}
style={{ flex: 1 }}
javaScriptEnabled={true}
domStorageEnabled={true}
sharedCookiesEnabled={true}
thirdPartyCookiesEnabled={true}
cacheEnabled={true}
originWhitelist={['*']}
userAgent={webViewCustomUA}
setSupportMultipleWindows={false}
injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT(false, false)}
onMessage={(event) => onMessage(event, true)}
onLoadStart={({ nativeEvent }) => console.log('[CAPTCHA_WEBVIEW] loadStart', nativeEvent.url)}
onLoadEnd={({ nativeEvent }) => {
console.log('[CAPTCHA_WEBVIEW] loadEnd', nativeEvent.url)
if (captchaPendingEpisode && !captchaPendingNovel) {
console.log('[CAPTCHA_EXTRACT_INJECT_REQUEST]', { url: nativeEvent.url, delayMs: 150 })
setTimeout(() => {
console.log('[CAPTCHA_EXTRACT_INJECT_CALL]', { url: nativeEvent.url, hasWebView: !!captchaWebviewRef.current })
captchaWebviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS)
}, 150)
}
}}
onError={({ nativeEvent }) => console.log('[CAPTCHA_WEBVIEW] error', nativeEvent)}
onHttpError={({ nativeEvent }) => console.log('[CAPTCHA_WEBVIEW] httpError', nativeEvent)}
/>
</SafeAreaView>
</View>}
<Animated.View
style={[
styles.authPanel,
isDarkMode && styles.authPanelDark,
isReaderWebViewActive ? styles.readerWebViewStage : { transform: [{ translateY: authPanelAnim }] },
]}
pointerEvents={step === 'auth' ? 'auto' : 'none'}
>
{!isReaderWebViewActive && <View style={[styles.authPanelHandle, isDarkMode && styles.authPanelHandleDark]}>
<View style={styles.authPanelDot} />
<Text style={[styles.authPanelTitle, isDarkMode && styles.textDark]}>
🔐 보안 인증 — 완료되면 자동으로 이동합니다
</Text>
<TouchableOpacity
onPress={() => {
fetchedRef.current = false
if (novelStatus !== 'favorites' && novelStatus !== 'history') {
setStep('loading')
setTimeout(() => {
webviewRef.current?.injectJavaScript(buildNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort))
}, 800)
} else {
setStep('list')
}
}}
style={styles.authPanelCloseBtn}
>
<Text style={styles.authPanelCloseBtnText}>완료</Text>
</TouchableOpacity>
</View>}
{bootReady && <WebView
key={clearCacheKey}
ref={webviewRef}
source={{ uri: webViewPageUrlRef.current || `${baseDomain}${isInertia ? '/' : '/novel'}` }}
style={{ flex: 1 }}
javaScriptEnabled={true}
domStorageEnabled={true}
sharedCookiesEnabled={true}
thirdPartyCookiesEnabled={true}
cacheEnabled={true}
originWhitelist={['*']}
userAgent={webViewCustomUA}
onMessage={onMessage}
onShouldStartLoadWithRequest={(request) => {
const url = request.url || ''
const safeUrl = url.split('?')[0].split('#')[0]
const allowed = /^(https?:|about:|blob:|data:)/i.test(url)
console.log('[MAIN_WEBVIEW]', (Date.now() - APP_T0) + 'ms', 'shouldStart', {
url: safeUrl,
allowed,
navigationType: request.navigationType,
isTopFrame: request.isTopFrame
})
return allowed
}}
onOpenWindow={(event) => {
const targetUrl = event?.nativeEvent?.targetUrl || ''
const safeUrl = targetUrl.split('?')[0].split('#')[0]
console.log('[MAIN_WEBVIEW]', (Date.now() - APP_T0) + 'ms', 'openWindow', safeUrl)
let popupSameSite = false
try { popupSameSite = sameSiteOrigin(new URL(targetUrl).origin, new URL(baseDomain).origin) } catch (e) {}
if ((targetUrl.startsWith('https://') || targetUrl.startsWith('http://')) && popupSameSite) {
webviewRef.current?.injectJavaScript(`window.location.href = ${JSON.stringify(targetUrl)}; true;`)
} else {
console.log('[POPUP_BLOCKED]', safeUrl)
}
}}
onNavigationStateChange={(navState) => {
const safeUrl = (navState.url || '').split('?')[0].split('#')[0]
console.log('[MAIN_WEBVIEW]', (Date.now() - APP_T0) + 'ms', 'navigation', {
url: safeUrl,
loading: navState.loading,
title: navState.title
})
onNavigationStateChange(navState)
}}
onLoadStart={(event) => {
const safeUrl = (event?.nativeEvent?.url || '').split('?')[0].split('#')[0]
console.log('[MAIN_WEBVIEW]', (Date.now() - APP_T0) + 'ms', 'loadStart', safeUrl)
}}
onLoadEnd={(event) => {
const safeUrl = (event?.nativeEvent?.url || '').split('?')[0].split('#')[0]
console.log('[MAIN_WEBVIEW]', (Date.now() - APP_T0) + 'ms', 'loadEnd', safeUrl)
const currentUrl = readerUrlRef.current
const loadedUrl = event?.nativeEvent?.url || ''
if (isInertia && currentUrl && loadedUrl) {
const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0] || '/'
if (pathOf(currentUrl) === pathOf(loadedUrl)) {
setTimeout(() => {
if (readerUrlRef.current === currentUrl) {
webviewRef.current?.injectJavaScript(makeFetchBodyInertiaJS(currentUrl))
}
}, 120)
}
return
}
if (currentUrl && /\/novel\/[^/?#]+\/[^/?#]+/.test(currentUrl)) {
setTimeout(() => {
webviewRef.current?.injectJavaScript(READER_DIAGNOSTIC_JS)
}, 1200)
}
}}
onError={(event) => {
const error = event?.nativeEvent || {}
console.log('[MAIN_WEBVIEW]', (Date.now() - APP_T0) + 'ms', 'error', {
code: error.code,
description: error.description,
url: (error.url || '').split('?')[0].split('#')[0]
})
}}
onHttpError={(event) => {
const error = event?.nativeEvent || {}
console.log('[MAIN_WEBVIEW]', (Date.now() - APP_T0) + 'ms', 'httpError', {
statusCode: error.statusCode,
description: error.description,
url: (error.url || '').split('?')[0].split('#')[0]
})
}}
injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT(debugMode, isInertia && USE_EB_INTERCEPT)}
/>}
</Animated.View>
<Modal visible={showGenreModal} animationType="slide" presentationStyle="pageSheet">
<SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
<View style={[styles.modalHeader, isDarkMode && styles.modalHeaderDark]}>
<TouchableOpacity onPress={() => setShowGenreModal(false)}>
<Text style={[styles.modalCancel, isDarkMode && styles.textDarkGrey]}>취소</Text>
</TouchableOpacity>
<Text style={[styles.modalTitle, isDarkMode && styles.textDark]}>상세 필터 검색</Text>
<TouchableOpacity onPress={applyFilters}>
<Text style={styles.modalApply}>적용</Text>
</TouchableOpacity>
</View>
{isInertia && (
<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
<Text style={[{ fontSize: 13, fontWeight: '700', marginBottom: 8 }, isDarkMode && styles.textDark]}>
성인 작품
</Text>
<View style={{ flexDirection: 'row', gap: 8 }}>
{[
{ label: '전체', value: 'all' },
{ label: '19금만', value: '1' },
{ label: '19금 제외', value: '0' },
].map(option => {
const active = adultFilter === option.value
return (
<TouchableOpacity
key={option.value}
style={[
styles.sortBtn,
active && styles.sortBtnActive,
isDarkMode && !active && styles.btnDarkGrey
]}
onPress={() => setAdultFilter(option.value as 'all' | '1' | '0')}
>
<Text style={[
styles.sortBtnText,
active && styles.sortBtnTextActive,
isDarkMode && !active && styles.textDark
]}>{option.label}</Text>
</TouchableOpacity>
)
})}
</View>
</View>
)}
<View style={[styles.filterTabContainer, isDarkMode && styles.filterTabContainerDark]}>
<TouchableOpacity
style={[styles.filterSubTab, filterModalTab === 'genres' && styles.filterSubTabActive]}
onPress={() => setFilterModalTab('genres')}
>
<Text style={[styles.filterSubTabText, filterModalTab === 'genres' && styles.filterSubTabTextActive, isDarkMode && styles.textDark]}>
장르 ({activeGenreCount})
</Text>
</TouchableOpacity>
<TouchableOpacity
style={[styles.filterSubTab, filterModalTab === 'platforms' && styles.filterSubTabActive]}
onPress={() => setFilterModalTab('platforms')}
>
<Text style={[styles.filterSubTabText, filterModalTab === 'platforms' && styles.filterSubTabTextActive, isDarkMode && styles.textDark]}>
플랫폼 ({activePlatformCount})
</Text>
</TouchableOpacity>
{!isInertia && (
<TouchableOpacity
style={[styles.filterSubTab, filterModalTab === 'tags' && styles.filterSubTabActive]}
onPress={() => setFilterModalTab('tags')}
>
<Text style={[styles.filterSubTabText, filterModalTab === 'tags' && styles.filterSubTabTextActive, isDarkMode && styles.textDark]}>
태그 ({activeTagCount})
</Text>
</TouchableOpacity>
)}
</View>
<TouchableOpacity style={[styles.clearBtn, isDarkMode && styles.btnDarkGrey]} onPress={clearAllFilters}>
<Text style={[styles.clearBtnText, isDarkMode && styles.textDark]}>모든 필터 초기화 ({totalActiveFilterCount}개 선택됨)</Text>
</TouchableOpacity>
<Text style={styles.genreHint}>{isInertia ? (filterModalTab === 'genres' ? '1번 선택 = 포함 ✓ 2번 선택 = 제외 ✕ 3번 선택 = 해제' : '선택 = 포함 ✓, 다시 누르면 해제') : '1번 선택 = 포함 ✓ 2번 선택 = 제외 ✕ 3번 선택 = 해제'}</Text>
<ScrollView contentContainerStyle={styles.genreGrid}>
{(isInertia
? (filterModalTab === 'platforms' ? BOOKKOR_PLATFORMS : BOOKKOR_GENRES)
: FILTER_DATA[filterModalTab]).map(item => {
const currentStates = filterModalTab === 'genres' ? genreStates : filterModalTab === 'platforms' ? platformStates : tagStates
const state = currentStates[item.value] || 'none'
return (
<TouchableOpacity
key={item.value}
style={[
styles.genreChip,
isDarkMode && styles.genreChipDark,
state === 'include' && styles.genreChipInclude,
state === 'exclude' && styles.genreChipExclude,
]}
onPress={() => toggleFilterItem(filterModalTab, item.value)}
>
<Text style={[
styles.genreChipText,
isDarkMode && styles.textDark,
(state === 'include' || state === 'exclude') && styles.genreChipTextActive,
]}>
{state === 'include' ? '✓ ' : state === 'exclude' ? '✕ ' : ''}{item.label}
</Text>
</TouchableOpacity>
)
})}
</ScrollView>
</SafeAreaView>
</Modal>
<Modal visible={showSettingsModal} animationType="fade" transparent={true}>
<View style={styles.modalOverlay}>
<View style={[styles.settingsBox, isDarkMode && styles.settingsBoxDark, { maxHeight: '88%' }]}>
<ScrollView keyboardShouldPersistTaps="handled">
<Text style={[styles.settingsTitle, isDarkMode && styles.textDark]}>설정</Text>
<View style={styles.settingItem}>
<Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>다크 모드</Text>
<TouchableOpacity style={[styles.toggleBtn, isDarkMode && styles.toggleBtnActive]} onPress={toggleDarkMode}>
<Text style={styles.toggleBtnText}>{isDarkMode ? 'ON' : 'OFF'}</Text>
</TouchableOpacity>
</View>
<View style={styles.settingItem}>
<Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>디버그 모드</Text>
<TouchableOpacity style={[styles.toggleBtn, debugMode && styles.toggleBtnActive]} onPress={toggleDebugMode}>
<Text style={styles.toggleBtnText}>{debugMode ? 'ON' : 'OFF'}</Text>
</TouchableOpacity>
</View>
<View style={styles.settingItemVertical}>
<Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>현재 사이트 주소 수정 (주소가 바뀌었을 때)</Text>
<TextInput
style={[styles.domainInput, isDarkMode && styles.domainInputDark]}
value={inputDomain}
onChangeText={setInputDomain}
placeholder="https://..."
placeholderTextColor={isDarkMode ? '#666' : '#999'}
autoCapitalize="none"
autoCorrect={false}
/>
</View>
<View style={styles.settingItemVertical}>
<Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>사이트 목록 (현재: {activeSite.name})</Text>
{sites.map(x => (
<View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6, gap: 6 }}>
<TouchableOpacity
style={{ flex: 1, padding: 10, borderRadius: 8, backgroundColor: x.id === activeSiteId ? '#007AFF' : (isDarkMode ? '#2c2c2c' : '#f0f0f0') }}
onPress={() => switchSite(x.id)}>
<Text style={{ fontWeight: '600', color: x.id === activeSiteId ? '#fff' : (isDarkMode ? '#e0e0e0' : '#333') }}>
{x.name} {x.parser === 'inertia' ? '(Inertia형)' : '(기본형)'}
</Text>
<Text style={{ fontSize: 11, color: x.id === activeSiteId ? '#dbeaff' : '#999' }}>{x.url}</Text>
</TouchableOpacity>
{x.id !== 'main' && (
<TouchableOpacity onPress={() => removeSite(x.id)}><Text style={{ fontSize: 18 }}>🗑</Text></TouchableOpacity>
)}
</View>
))}
<Text style={{ fontSize: 11, color: '#999', marginTop: 4 }}>
새 사이트는 아래에서 추가하고, 같은 사이트의 주소가 바뀐 경우는 위 '주소 수정'을 쓰세요(데이터 유지).
</Text>
<TextInput style={[styles.domainInput, isDarkMode && styles.domainInputDark, { marginTop: 6 }]}
value={newSiteName} onChangeText={setNewSiteName} placeholder="새 사이트 이름"
placeholderTextColor={isDarkMode ? '#666' : '#999'} />
<TextInput style={[styles.domainInput, isDarkMode && styles.domainInputDark, { marginTop: 6 }]}
value={newSiteUrl} onChangeText={setNewSiteUrl} placeholder="https://..."
placeholderTextColor={isDarkMode ? '#666' : '#999'} autoCapitalize="none" autoCorrect={false} />
<View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
{(['inertia', 'ntk'] as const).map(pk => (
<TouchableOpacity key={pk}
style={[styles.sortBtn, newSiteParser === pk && styles.sortBtnActive, isDarkMode && newSiteParser !== pk && styles.btnDarkGrey]}
onPress={() => setNewSiteParser(pk)}>
<Text style={[styles.sortBtnText, newSiteParser === pk && styles.sortBtnTextActive, isDarkMode && newSiteParser !== pk && styles.textDark]}>
{pk === 'inertia' ? 'Inertia형(북코)' : '기본형(NTK)'}
</Text>
</TouchableOpacity>
))}
</View>
<TouchableOpacity style={[styles.clearCacheBtnAction, { backgroundColor: '#34C759', marginTop: 8 }]} onPress={addSite}>
<Text style={styles.clearCacheBtnText}>+ 사이트 추가</Text>
</TouchableOpacity>
</View>
<View style={[styles.settingItemVertical, { borderTopWidth: 1, borderTopColor: isDarkMode ? '#2c2c2c' : '#eee', paddingTop: 16 }]}>
<Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>읽음 기록 초기화</Text>
<TouchableOpacity style={[styles.clearCacheBtnAction, { backgroundColor: '#FF3B30' }]} onPress={async () => {
try {
await AsyncStorage.removeItem(sk('novelReadEpisodes'))
await AsyncStorage.removeItem(sk('novelReadHistory'))
setReadEpisodes({})
setReadHistory({})
Alert.alert('완료', '읽음 기록이 초기화되었습니다.')
} catch (e) { console.log(e) }
}}>
<Text style={styles.clearCacheBtnText}>읽음 기록 전체 초기화</Text>
</TouchableOpacity>
</View>
<View style={[styles.settingItemVertical, { borderTopWidth: 1, borderTopColor: isDarkMode ? '#2c2c2c' : '#eee', paddingTop: 16 }]}>
<Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>클라우드플레어 디버깅</Text>
<TouchableOpacity style={styles.clearCacheBtnAction} onPress={handleClearCacheAndCookie}>
<Text style={styles.clearCacheBtnText}>웹뷰 캐시 및 세션 쿠키 전체 초기화</Text>
</TouchableOpacity>
</View>
<View style={styles.settingsActionRow}>
<TouchableOpacity style={[styles.settingsCancelBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => { setShowSettingsModal(false); setInputDomain(baseDomain); }}>
<Text style={[styles.settingsCancelText, isDarkMode && styles.textDark]}>취소</Text>
</TouchableOpacity>
<TouchableOpacity style={styles.settingsSaveBtn} onPress={saveSettings}>
<Text style={styles.settingsSaveText}>저장 및 적용</Text>
</TouchableOpacity>
</View>
</ScrollView>
</View>
</View>
</Modal>
<View style={{ flex: 1 }}>
{step === 'loading' && (
<View style={[styles.center, { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10, backgroundColor: isDarkMode ? 'rgba(18,18,18,0.3)' : 'rgba(255,255,255,0.3)' }]}>
<ActivityIndicator size="large" color="#007AFF" />
<Text style={[{ marginTop: 12 }, isDarkMode && styles.textDark]}>
{downloadOnlyEpisode ? `${downloadOnlyEpisode.num} ${downloadOnlyEpisode.title} 다운로드 중...` : isAuthorSearchMode ? `'${authorSearchName}' ${searchKind === 'title' ? '통합' : '작가'} 검색 중...` : '데이터 로딩 중...'}
</Text>
{batchProgress && (
<Text style={[{ marginTop: 6, fontSize: 13, color: '#007AFF', fontWeight: '600' }]}>
전체 다운로드 {batchProgress.done}/{batchProgress.total}
</Text>
)}
{batchProgress ? (
<TouchableOpacity
style={[styles.loadingBackBtn, isDarkMode && styles.btnDarkGrey]}
onPress={cancelBatchDownload}
>
<Text style={[styles.loadingBackBtnText, isDarkMode && styles.textDark]}>■ 중단</Text>
</TouchableOpacity>
) : readerUrlRef.current ? (
<TouchableOpacity
style={[styles.loadingBackBtn, isDarkMode && styles.btnDarkGrey]}
onPress={() => {
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
downloadOnlyEpisodeRef.current = null
downloadInProgressRef.current = false
setDownloadOnlyEpisode(null)
setStep('episodes')
}}
>
<Text style={[styles.loadingBackBtnText, isDarkMode && styles.textDark]}>← 에피소드 목록으로</Text>
</TouchableOpacity>
) : isAuthorSearchMode ? (
<TouchableOpacity
style={[styles.loadingBackBtn, isDarkMode && styles.btnDarkGrey]}
onPress={() => {
setIsAuthorSearchMode(false)
setAuthorSearchName('')
setIsMoreLoading(false)
setStep('list')
}}
>
<Text style={[styles.loadingBackBtnText, isDarkMode && styles.textDark]}>← 취소</Text>
</TouchableOpacity>
) : null}
</View>
)}
{step === 'reader' && selectedEpisode && (
<View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10, backgroundColor: isDarkMode ? '#121212' : '#fff' }}>
{readerLoadFailed ? (
<View style={styles.center}>
<Text style={[{ fontSize: 15, marginBottom: 6 }, isDarkMode && styles.textDark]}>본문을 불러오지 못했습니다.</Text>
<Text style={[{ fontSize: 12, color: '#999', marginBottom: 20, textAlign: 'center', paddingHorizontal: 32 }]}>
보안 캡챠가 뜬 경우, 웹뷰에서 직접 통과한 뒤 다시 시도해주세요.
</Text>
<TouchableOpacity
style={[styles.navButton, { marginBottom: 10 }]}
onPress={() => goToEpisode(selectedEpisode)}
>
<Text style={styles.navButtonText}>🔄 다시 시도</Text>
</TouchableOpacity>
{selectedEpisode && selectedEpisode.href && !isInertia ? (
<TouchableOpacity
style={[styles.navButton, { marginBottom: 10, backgroundColor: '#FF9500' }]}
onPress={() => {
const url = selectedEpisode.href.startsWith('http')
? selectedEpisode.href
: `${baseDomain}${selectedEpisode.href}`
setCaptchaPendingEpisode(selectedEpisode)
setShowCaptchaWebView(true)
}}
>
<Text style={styles.navButtonText}>🛡 캡챠 통과 후 재시도</Text>
</TouchableOpacity>
) : null}
<TouchableOpacity onPress={() => {
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
setStep('episodes')
}}>
<Text style={[{ fontSize: 14, color: '#007AFF' }]}>← 에피소드 목록으로</Text>
</TouchableOpacity>
</View>
) : (
<ScrollView
ref={readerScrollRef}
style={styles.readerScroll}
contentContainerStyle={styles.readerContentFixed}
scrollEventThrottle={16}
onScroll={(event) => {
handleScrollEvent(event);
const yOffset = event.nativeEvent.contentOffset.y;
scheduleReadingPositionSave(yOffset);
}}
onScrollEndDrag={(event) => {
flushReadingPositionSave(event.nativeEvent.contentOffset.y);
}}
onMomentumScrollEnd={(event) => {
flushReadingPositionSave(event.nativeEvent.contentOffset.y);
}}
onContentSizeChange={(w, h) => setContentHeight(h)}
onLayout={(e) => setScrollViewHeight(e.nativeEvent.layout.height)}
>
<TouchableOpacity activeOpacity={1} onPress={() => setShowReaderUI(!showReaderUI)}>
{splitTextForRender(readerText).map((chunk, idx) => (
<Text
key={`main_chunk_${idx}`}
style={[styles.readerText, isDarkMode && styles.readerTextDark, { fontSize: readerFontSize, lineHeight: readerFontSize * 1.65 }]}
>
{chunk}
{'\n'}
</Text>
))}
{readerChapters.map((chapter, index) => (
<View key={`chapter_${chapter.episode.id}_${index}`}>
<View style={[styles.chapterDivider, isDarkMode && styles.chapterDividerDark]}>
<View style={styles.chapterDividerLine} />
<Text style={[styles.chapterDividerText, isDarkMode && styles.textDarkGrey]}>
{chapter.episode.num} {chapter.episode.title}
</Text>
<View style={styles.chapterDividerLine} />
</View>
{splitTextForRender(chapter.text).map((chunk, idx) => (
<Text
key={`chapter_${chapter.episode.id}_${index}_chunk_${idx}`}
style={[styles.readerText, isDarkMode && styles.readerTextDark, { fontSize: readerFontSize, lineHeight: readerFontSize * 1.65 }]}
>
{chunk}
{'\n'}
</Text>
))}
</View>
))}
</TouchableOpacity>
</ScrollView>
)}
{showReaderUI && !readerLoadFailed && (
<View style={[styles.readerHeaderBar, isDarkMode && styles.readerHeaderBarDark]}>
<TouchableOpacity style={styles.backBtn} onPress={() => {
readerUrlRef.current = ''
webViewPageUrlRef.current = ''
setStep('episodes')
}}>
<Text style={styles.backText}>← 목록</Text>
</TouchableOpacity>
<Text numberOfLines={1} style={[styles.readerHeaderTitle, isDarkMode && styles.textDark]}>
{selectedEpisode.num} {selectedEpisode.title}
</Text>
{!isOfflineMode && (
<TouchableOpacity
style={{ paddingHorizontal: 6, paddingVertical: 6 }}
onPress={() => {
if (!selectedEpisode) return;
const url = selectedEpisode.href.startsWith('http')
? selectedEpisode.href
: `${baseDomain}${selectedEpisode.href}`;
setWebViewReaderUrl(url);
setWebViewReaderTitle(`${selectedEpisode.num} ${selectedEpisode.title}`);
setShowWebViewReader(true);
}}
>
<Text style={{ fontSize: 16 }}>🌐</Text>
</TouchableOpacity>
)}
<TouchableOpacity
style={{ paddingHorizontal: 10, paddingVertical: 6 }}
onPress={() => {
Alert.alert('본문 저장', '저장 방식을 선택하세요', [
{
text: '📋 클립보드 복사',
onPress: async () => {
let fullText = readerText
readerChapters.forEach(chapter => {
fullText += '\n' + '─'.repeat(20) + '\n' + chapter.episode.num + ' ' + chapter.episode.title + '\n' + '─'.repeat(20) + '\n' + chapter.text
})
await Clipboard.setStringAsync(fullText)
Alert.alert('복사 완료', '본문이 클립보드에 복사됐습니다.')
}
},
{
text: '📄 TXT 파일로 저장',
onPress: async () => {
try {
const fileName = `${selectedNovel?.title}_${selectedEpisode.num}.txt`.replace(/[\/:*?"<>|]/g, '_')
const cache = (FileSystem as any).cacheDirectory as string
const filePath = cache + fileName
let fullText = readerText
readerChapters.forEach(chapter => {
fullText += '\n' + '─'.repeat(20) + '\n' + chapter.episode.num + ' ' + chapter.episode.title + '\n' + '─'.repeat(20) + '\n' + chapter.text
})
await (FileSystem as any).writeAsStringAsync(filePath, fullText, {
encoding: 'utf8'
})
const canShare = await Sharing.isAvailableAsync()
if (canShare) {
await Sharing.shareAsync(filePath, { mimeType: 'text/plain', dialogTitle: fileName })
} else {
Alert.alert('오류', '파일 공유를 지원하지 않는 기기입니다.')
}
} catch (e: any) {
Alert.alert('오류', `파일 저장에 실패했습니다.\n${e?.message || ''}`)
}
}
},
{ text: '취소', style: 'cancel' }
])
}}
>
<Text style={{ fontSize: 16 }}>💾</Text>
</TouchableOpacity>
</View>
)}
{showReaderUI && !readerLoadFailed && (
<View style={[styles.bottomControlPanel, isDarkMode && styles.bottomControlPanelDark]}>
<View style={[styles.fontSizeControlRow, isDarkMode && styles.fontSizeControlRowDark]}>
<Text style={[styles.fontSizeLabel, isDarkMode && styles.textDark]}>글자 크기</Text>
<View style={styles.fontSizeBtnGroup}>
<TouchableOpacity style={[styles.fontSizeBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => changeFontSize(-1)}>
<Text style={[styles.fontSizeBtnText, isDarkMode && styles.textDark]}>가-</Text>
</TouchableOpacity>
<Text style={[styles.fontSizeDisplay, isDarkMode && styles.textDark]}>{readerFontSize}</Text>
<TouchableOpacity style={[styles.fontSizeBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => changeFontSize(1)}>
<Text style={[styles.fontSizeBtnText, isDarkMode && styles.textDark]}>가+</Text>
</TouchableOpacity>
</View>
</View>
<View style={styles.sliderWrapper}>
<Text style={[styles.progressIndicatorText, isDarkMode && styles.textDark]}>
진행도: {scrollProgress}%
</Text>
<Slider
style={styles.readerSlider}
minimumValue={0}
maximumValue={100}
step={1}
value={scrollProgress}
minimumTrackTintColor="#007AFF"
maximumTrackTintColor={isDarkMode ? "#444" : "#e0e0e0"}
thumbTintColor="#007AFF"
onSlidingStart={() => { isSliderMoving.current = true }}
onValueChange={handleSliderValueChange}
onSlidingComplete={() => { isSliderMoving.current = false }}
/>
</View>
<View style={styles.bottomNavRow}>
<TouchableOpacity
style={[styles.navButton, !hasPrev && styles.disabledBtn, !hasPrev && isDarkMode && styles.disabledBtnDark]}
disabled={!hasPrev}
onPress={() => goToEpisode(episodes[currentEpIndex + 1])}
>
<Text style={[styles.navButtonText, !hasPrev && styles.disabledBtnText]}>이전화</Text>
</TouchableOpacity>
<TouchableOpacity
style={[styles.navButton, isDarkMode && styles.btnDarkGrey]}
onPress={() => { if (selectedEpisode) goToEpisode(selectedEpisode) }}
>
<Text style={[styles.navButtonText, isDarkMode && styles.textDark]}>🔄</Text>
</TouchableOpacity>
<TouchableOpacity
style={[styles.navButton, !hasNext && styles.disabledBtn, !hasNext && isDarkMode && styles.disabledBtnDark]}
disabled={!hasNext}
onPress={() => goToEpisode(episodes[currentEpIndex - 1])}
>
<Text style={[styles.navButtonText, !hasNext && styles.disabledBtnText]}>다음화</Text>
</TouchableOpacity>
</View>
</View>
)}
</View>
)}
{step === 'episodes' && selectedNovel && (
<View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10, backgroundColor: isDarkMode ? '#121212' : '#fff' }}>
{isPreparingFullDownload && (
<View style={[styles.center, { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 30, backgroundColor: isDarkMode ? 'rgba(18,18,18,0.92)' : 'rgba(255,255,255,0.92)' }]}>
<ActivityIndicator size="large" color="#007AFF" />
<Text style={[{ marginTop: 12, fontSize: 14, fontWeight: '600' }, isDarkMode && styles.textDark]}>
전체 회차 목록을 불러오는 중...
</Text>
<Text style={[{ marginTop: 4, fontSize: 13, color: '#007AFF' }]}>
현재 {prepareFullDownloadCount}화 확인됨
</Text>
<TouchableOpacity
style={[styles.loadingBackBtn, isDarkMode && styles.btnDarkGrey]}
onPress={cancelPrepareFullDownload}
>
<Text style={[styles.loadingBackBtnText, isDarkMode && styles.textDark]}>■ 중단</Text>
</TouchableOpacity>
</View>
)}
<View style={[
styles.modalHeader,
isDarkMode && styles.modalHeaderDark,
{
paddingHorizontal: 8,
height: 60,
borderBottomWidth: 1,
flexDirection: 'row',
alignItems: 'center',
justifyContent: 'space-between'
}
]}>
<TouchableOpacity
style={{ paddingHorizontal: 8, height: 60, justifyContent: 'center', alignItems: 'flex-start', minWidth: 60 }}
onPress={goBackToList}
>
<Text style={[styles.backText, { fontSize: 16, fontWeight: '600' }]}>← 목록</Text>
</TouchableOpacity>
<Text numberOfLines={1} style={[
{ fontSize: 16, fontWeight: 'bold', flex: 1, textAlign: 'center', marginHorizontal: 4 },
isDarkMode ? styles.textDark : { color: '#333' }
]}>
{selectedNovel.title}
</Text>
<View style={{ flexDirection: 'row', alignItems: 'center', height: 60 }}>
{!isOfflineMode && (
<TouchableOpacity
style={{ width: 40, height: 40, justifyContent: 'center', alignItems: 'center' }}
onPress={() => {
if (!selectedNovel) return;
setWebViewReaderUrl(isInertia ? `${baseDomain}/${encodeURIComponent(selectedNovel.id)}` : `${baseDomain}/novel/${selectedNovel.id}`);
setWebViewReaderTitle(selectedNovel.title);
setShowWebViewReader(true);
}}
>
<Text style={{ fontSize: 20 }}>🌐</Text>
</TouchableOpacity>
)}
<TouchableOpacity
style={{ width: 40, height: 40, justifyContent: 'center', alignItems: 'center' }}
onPress={() => toggleFavorite(selectedNovel)}
>
<Text style={{ fontSize: 22, lineHeight: 24 }}>
{favorites.some(fav => favoriteKey(fav) === favoriteKey({ ...selectedNovel, sourceSiteId: selectedNovel.sourceSiteId || activeSiteId })) ? '⭐' : '☆'}
</Text>
</TouchableOpacity>
<TouchableOpacity
style={{ width: 40, height: 40, justifyContent: 'center', alignItems: 'center' }}
onPress={() => setShowEpMenu(true)}
>
<Text style={[{ fontSize: 20, lineHeight: 24 }, isDarkMode && styles.textDark]}>⋯</Text>
</TouchableOpacity>
</View>
</View>
<Modal visible={showEpMenu} transparent animationType="fade" onRequestClose={() => setShowEpMenu(false)}>
<TouchableOpacity style={styles.epMenuOverlay} activeOpacity={1} onPress={() => setShowEpMenu(false)}>
<View style={[styles.epMenuBox, isDarkMode && styles.settingsBoxDark]}>
<TouchableOpacity style={styles.epMenuItem} onPress={async () => {
setShowEpMenu(false)
const newReadEpisodes = { ...readEpisodes }
episodes.forEach(ep => { newReadEpisodes[`${selectedNovel.id}_${ep.id}`] = true })
setReadEpisodes(newReadEpisodes)
await AsyncStorage.setItem(sk('novelReadEpisodes'), JSON.stringify(newReadEpisodes))
const lastEp = [...episodes].sort((a, b) => parseInt(b.num) - parseInt(a.num))[0]
if (lastEp) {
const entry: any = { ...lastEp, readAt: Date.now(), novelTitle: selectedNovel.title, novelInfo: selectedNovel }
const newHistory = { ...readHistory, [selectedNovel.id]: entry }
setReadHistory(newHistory)
await AsyncStorage.setItem(sk('novelReadHistory'), JSON.stringify(newHistory))
}
}}>
<Text style={[styles.epMenuItemText, isDarkMode && styles.textDark]}>✓ 모두 읽음 처리</Text>
</TouchableOpacity>
<View style={[styles.epMenuDivider, isDarkMode && styles.borderDark]} />
<TouchableOpacity style={styles.epMenuItem} onPress={async () => {
setShowEpMenu(false)
const newReadEpisodes = { ...readEpisodes }
episodes.forEach(ep => { delete newReadEpisodes[`${selectedNovel.id}_${ep.id}`] })
setReadEpisodes(newReadEpisodes)
await AsyncStorage.setItem(sk('novelReadEpisodes'), JSON.stringify(newReadEpisodes))
const newHistory = { ...readHistory }
delete newHistory[selectedNovel.id]
setReadHistory(newHistory)
await AsyncStorage.setItem(sk('novelReadHistory'), JSON.stringify(newHistory))
}}>
<Text style={[styles.epMenuItemText, { color: '#FF3B30' }]}>✕ 모두 안읽음 처리</Text>
</TouchableOpacity>
<View style={[styles.epMenuDivider, isDarkMode && styles.borderDark]} />
<TouchableOpacity style={styles.epMenuItem} onPress={() => {
setShowEpMenu(false)
setDownloadPreference(selectedNovel.id, !downloadEnabled[downloadKey(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)], selectedNovel.sourceSiteId || activeSiteId)
}}>
<Text style={[styles.epMenuItemText, isDarkMode && styles.textDark]}>
{downloadEnabled[downloadKey(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)] ? '💾 자동 다운로드 끄기' : '💾 자동 다운로드 켜기'}
</Text>
</TouchableOpacity>
{!isOfflineMode && (
<>
<View style={[styles.epMenuDivider, isDarkMode && styles.borderDark]} />
<TouchableOpacity style={styles.epMenuItem} onPress={() => {
setShowEpMenu(false)
confirmBatchDownload()
}}>
<Text style={[styles.epMenuItemText, isDarkMode && styles.textDark]}>
📦 전체 에피소드 다운로드
</Text>
</TouchableOpacity>
</>
)}
{sites.filter(x => x.id !== activeSiteId).map(x => (
<View key={x.id}>
<View style={[styles.epMenuDivider, isDarkMode && styles.borderDark]} />
<TouchableOpacity style={styles.epMenuItem}
onPress={() => switchSite(x.id, { searchTitle: selectedNovel.title })}>
<Text style={[styles.epMenuItemText, isDarkMode && styles.textDark]}>🔁 {x.name}에서 찾기</Text>
</TouchableOpacity>
</View>
))}
</View>
</TouchableOpacity>
</Modal>
<ScrollView style={{ flex: 1 }}>
<View style={[styles.detailHeader, isDarkMode && styles.detailHeaderDark]}>
<View style={{ flexDirection: 'row', gap: 14, marginBottom: 12 }}>
<View style={[styles.detailThumbnailContainer, isDarkMode && styles.detailThumbnailContainerDark]}>
<Text style={{ fontSize: 32, color: '#ccc' }}>📖</Text>
{selectedNovel.thumbnailUrl ? (
<Thumb
uri={toAbsUrl(selectedNovel.thumbnailUrl, baseDomain)}
baseDomain={baseDomain}
ua={webViewCustomUA}
style={StyleSheet.absoluteFill}
/>
) : null}
</View>
<View style={{ flex: 1, justifyContent: 'center' }}>
<Text style={[styles.title, isDarkMode && styles.textDark, { marginBottom: 6 }]}>{selectedNovel.title}</Text>
<Text style={[styles.authorTag, isDarkMode && styles.textDarkGrey, { marginBottom: 0 }]}>
{selectedNovel.author ? (
<Text onPress={() => searchByAuthor(selectedNovel.author)} style={styles.authorTagLink}>
{selectedNovel.author}
</Text>
) : selectedNovel.author}
{selectedNovel.author && selectedNovel.genre ? ' · ' : ''}{selectedNovel.genre}
</Text>
<Text style={[styles.authorTag, isDarkMode && styles.textDarkGrey, { marginTop: 4, marginBottom: 0 }]}>
총 {episodes.length || selectedNovel.episodeCount || 0}화
</Text>
</View>
</View>
{novelDetail && (
<View style={[styles.infoBox, isDarkMode && styles.infoBoxDark]}>
<Text style={[styles.descriptionText, isDarkMode && styles.textDark]}>{novelDetail.description}</Text>
{novelDetail.tags ? <Text style={styles.tagsText}>{novelDetail.tags}</Text> : null}
</View>
)}
{isOfflineMode && (
<Text style={{ marginTop: 8, fontSize: 12, color: '#888' }}>📥 저장된 파일에서 바로 불러오는 오프라인 보기입니다.</Text>
)}
</View>
<View style={styles.actionRow}>
<TouchableOpacity style={[styles.actionButton, isDarkMode && styles.btnDarkGrey]} onPress={() => {
const firstEp = [...episodes].sort((a, b) => parseInt(a.num) - parseInt(b.num))[0]
if (firstEp) goToEpisode(firstEp)
}}>
<Text style={[styles.actionButtonText, isDarkMode && styles.textDark]}>1화부터</Text>
</TouchableOpacity>
{readHistory[selectedNovel.id] && (!isOfflineMode || getDownloadedEntry(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)?.episodes[readHistory[selectedNovel.id].id]) && (
<TouchableOpacity style={[styles.actionButton, styles.resumeButton]} onPress={() => goToEpisode(readHistory[selectedNovel.id])}>
<Text style={styles.resumeButtonText}>이어서 보기 ({readHistory[selectedNovel.id].num})</Text>
</TouchableOpacity>
)}
</View>
{episodes.map((item, index) => {
const isRead = readEpisodes[`${selectedNovel.id}_${item.id}`]
const isLastRead = readHistory[selectedNovel.id]?.id === item.id
const paidLabel = item.paid === 'free' ? null : item.paid === 'partial' ? '🔸' : item.paid === 'paid' ? '💎' : null
const paidStyle = item.paid === 'partial' ? styles.badgePartial : item.paid === 'paid' ? styles.badgePaid : null
const isDownloaded = !!getDownloadedEntry(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)?.episodes[item.id]
return (
<TouchableOpacity key={`ep_${item.id}_${index}`} style={[styles.card, isDarkMode && styles.borderDark]} onPress={() => goToEpisode(item)}>
<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
{isRead && <Text style={styles.readDot}>●</Text>}
<Text style={[styles.novelTitle, isDarkMode && styles.textDark, isLastRead && styles.readNovelTitle, { flex: 1 }]}>
{isInertia ? (item.title.trim() === '외전' ? `${item.title.trim()} ${item.num}` : (item.title.trim() || item.num)) : `${item.num} ${item.title}`}
</Text>
{paidLabel && (
<View style={[styles.paidBadge, paidStyle]}>
<Text style={styles.paidBadgeText}>{paidLabel}</Text>
</View>
)}
{!isOfflineMode && (
<TouchableOpacity
style={styles.epDownloadBtn}
onPress={() => {
if (isDownloaded) {
Alert.alert('다시 받기', `${item.num} ${item.title}\n이미 저장된 화입니다. 다시 받을까요?`, [
{ text: '취소', style: 'cancel' },
{ text: '다시 받기', onPress: () => downloadEpisodeOnly(item) }
])
} else {
downloadEpisodeOnly(item)
}
}}
>
<Text style={{ fontSize: 14 }}>{isDownloaded ? '✅' : '📥'}</Text>
</TouchableOpacity>
)}
{isOfflineMode && (
<>
<TouchableOpacity style={styles.epDownloadBtn} onPress={() => redownloadEpisode(item)}>
<Text style={{ fontSize: 14 }}>🔄</Text>
</TouchableOpacity>
<TouchableOpacity style={styles.epDownloadBtn} onPress={() => {
Alert.alert('삭제', `${item.num} ${item.title}\n저장된 파일을 삭제할까요?`, [
{ text: '취소', style: 'cancel' },
{ text: '삭제', style: 'destructive', onPress: () => deleteEpisodeDownload(selectedNovel.id, item.id, selectedNovel.sourceSiteId || activeSiteId) }
])
}}>
<Text style={{ fontSize: 14, color: '#FF3B30' }}>🗑</Text>
</TouchableOpacity>
</>
)}
</View>
<TouchableOpacity>
<Text style={[styles.novelAuthor, isDarkMode && styles.textDarkGrey]}>
{item.platform ? `${item.platform} · ` : ''}{item.date}
</Text>
</TouchableOpacity>
</TouchableOpacity>
)
})}
{!isOfflineMode && isAutoLoadingAllEpisodes && !isPreparingFullDownload && (
<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 20 }}>
<ActivityIndicator size="small" color="#007AFF" />
<Text style={[{ fontSize: 12, color: '#999' }]}>나머지 회차 자동으로 불러오는 중... ({episodes.length}화)</Text>
</View>
)}
{!isOfflineMode && hasOlderEpisodes && !isAutoLoadingAllEpisodes && !isPreparingFullDownload && (
<TouchableOpacity
style={[styles.actionButton, { margin: 16 }, isDarkMode && styles.btnDarkGrey]}
disabled={isLoadingOlderEpisodes}
onPress={loadOlderEpisodes}
>
{isLoadingOlderEpisodes ? (
<ActivityIndicator size="small" color="#007AFF" />
) : (
<Text style={[styles.actionButtonText, isDarkMode && styles.textDark]}>이전 회차 더 보기</Text>
)}
</TouchableOpacity>
)}
</ScrollView>
</View>
)}
<View style={{ flex: 1, opacity: step === 'list' ? 1 : 0, pointerEvents: step === 'list' ? 'auto' : 'none' }}>
<View style={[styles.listHeaderRow, { justifyContent: 'space-between' }]}>
<Text style={[styles.listTitle, isDarkMode && styles.textDark]}>{`📚 ${activeSite.name} 소설`}</Text>
<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
<TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => setViewMode(v => v === 'list' ? 'thumbnail' : 'list')}>
<Text style={{ fontSize: 16 }}>{viewMode === 'list' ? '▦' : '☰'}</Text>
</TouchableOpacity>
{novelStatus === 'favorites' && (
<TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => { refreshUnreadCounts(); startFavoritesRefresh() }}>
<Text style={{ fontSize: 16 }}>🔄</Text>
</TouchableOpacity>
)}
{novelStatus === 'history' && (
<TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => {
Alert.alert('히스토리 초기화', '모든 히스토리를 삭제하시겠습니까?', [
{ text: '취소', style: 'cancel' },
{ text: '삭제', style: 'destructive', onPress: async () => {
setReadHistory({})
await AsyncStorage.setItem(sk('novelReadHistory'), JSON.stringify({}))
for (const otherId of Object.keys(otherHistories)) {
await AsyncStorage.setItem(sk('novelReadHistory', otherId), JSON.stringify({}))
}
setOtherHistories({})
}}
])
}}>
<Text style={{ fontSize: 14, color: '#FF3B30', fontWeight: 'bold' }}>전체삭제</Text>
</TouchableOpacity>
)}
<TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => setShowSettingsModal(true)}>
<Text style={{ fontSize: 16 }}>⚙️</Text>
</TouchableOpacity>
</View>
</View>
{sites.length > 1 && novelStatus !== 'downloads' && novelStatus !== 'favorites' && novelStatus !== 'history' && (
<ScrollView horizontal showsHorizontalScrollIndicator={false}
style={{ flexGrow: 0, marginBottom: 8 }}
contentContainerStyle={{ paddingHorizontal: 16, gap: 6 }}>
{sites.map(x => (
<TouchableOpacity key={x.id}
style={[styles.sortBtn, x.id === activeSiteId && styles.sortBtnActive, isDarkMode && x.id !== activeSiteId && styles.btnDarkGrey]}
onPress={() => switchSite(x.id)}>
<Text style={[styles.sortBtnText, x.id === activeSiteId && styles.sortBtnTextActive, isDarkMode && x.id !== activeSiteId && styles.textDark]}>
{x.name}
</Text>
</TouchableOpacity>
))}
</ScrollView>
)}
{isAuthorSearchMode && (
<View style={[styles.authorSearchBanner, isDarkMode && styles.authorSearchBannerDark]}>
<Text style={[styles.authorSearchBannerText, isDarkMode && styles.textDark]} numberOfLines={1}>
{searchKind === 'title' ? `🔍 '${authorSearchName}' 통합 검색결과 (연재·완결)` : `✍️ '${authorSearchName}' 작가 검색결과${!authorSearchExact ? ' (유사 검색)' : ''}`}
</Text>
<TouchableOpacity onPress={exitAuthorSearch} style={styles.authorSearchBannerCloseBtn}>
<Text style={styles.authorSearchBannerCloseText}>✕ 닫기</Text>
</TouchableOpacity>
</View>
)}
{!isAuthorSearchMode && (
<>
{isInertia && (
<ScrollView
horizontal
showsHorizontalScrollIndicator={false}
style={[styles.tabScrollRow, isDarkMode && styles.tabContainerDark]}
contentContainerStyle={{ paddingHorizontal: 12, gap: 6, alignItems: 'center' }}
>
{([
{ label: '일반소설', value: 'normal' },
{ label: '번역소설', value: 'translated' },
] as const).map(tab => (
<TouchableOpacity
key={tab.value}
style={[styles.tab, bookkorListType === tab.value && styles.tabActive, bookkorListType === tab.value && isDarkMode && styles.tabActiveDark]}
onPress={() => switchBookkorListType(tab.value)}
>
<Text style={[styles.tabText, bookkorListType === tab.value && styles.tabTextActive]}>{tab.label}</Text>
</TouchableOpacity>
))}
</ScrollView>
)}
<ScrollView
horizontal
showsHorizontalScrollIndicator={false}
style={[styles.tabScrollRow, isDarkMode && styles.tabContainerDark]}
contentContainerStyle={{ paddingHorizontal: 12, gap: 6, alignItems: 'center' }}
>
{[
{ label: '내 서재', value: 'favorites' },
{ label: '히스토리', value: 'history' },
{ label: '다운로드', value: 'downloads' },
{ label: '연재', value: 'ongoing-or-hiatus' },
{ label: '완결', value: 'completed' },
...(isInertia ? [{ label: '전체', value: 'all' }] : []),
].map(tab => (
<TouchableOpacity
key={tab.value}
style={[styles.tab, novelStatus === tab.value && styles.tabActive, novelStatus === tab.value && isDarkMode && styles.tabActiveDark]}
onPress={() => switchStatus(tab.value)}
>
<Text style={[styles.tabText, novelStatus === tab.value && styles.tabTextActive]}>{tab.label}</Text>
</TouchableOpacity>
))}
</ScrollView>
{novelStatus === 'favorites' && (
<View style={[styles.sortBarRow, isDarkMode && styles.sortBarRowDark]}>
{[
{ label: '추가순', value: 'added' },
{ label: '제목순', value: 'title' },
{ label: '안읽은순', value: 'unread' },
].map(s => (
<TouchableOpacity
key={s.value}
style={[styles.sortBtn, favSort === s.value && styles.sortBtnActive, isDarkMode && favSort !== s.value && styles.btnDarkGrey]}
onPress={() => setFavSort(s.value as any)}
>
<Text style={[styles.sortBtnText, favSort === s.value && styles.sortBtnTextActive, isDarkMode && favSort !== s.value && styles.textDark]}>
{s.label}
</Text>
</TouchableOpacity>
))}
</View>
)}
{novelStatus === 'favorites' && favRefreshProgress && (
<Text style={{ fontSize: 12, color: '#007AFF', paddingHorizontal: 16, paddingBottom: 6 }}>
🔄 서재 정보 갱신 중 {favRefreshProgress.done}/{favRefreshProgress.total}
</Text>
)}
{isInertia && novelStatus !== 'favorites' && novelStatus !== 'history' && novelStatus !== 'downloads' && (
<View style={[styles.sortBarRow, isDarkMode && styles.sortBarRowDark]}>
{[
{ label: '최신순', value: 'latest' },
{ label: '북마크순', value: 'bookmark' },
{ label: '조회수순', value: 'views' },
{ label: '평점순', value: 'rating' },
{ label: '회차수순', value: 'episodes' },
].map(x => {
const active = (novelSort || 'latest') === x.value
return (
<TouchableOpacity
key={x.value}
style={[styles.sortBtn, active && styles.sortBtnActive, isDarkMode && !active && styles.btnDarkGrey]}
onPress={() => switchSort(x.value)}
>
<Text style={[styles.sortBtnText, active && styles.sortBtnTextActive, isDarkMode && !active && styles.textDark]}>
{x.label}
</Text>
</TouchableOpacity>
)
})}
</View>
)}
{!isInertia && novelStatus !== 'favorites' && novelStatus !== 'history' && novelStatus !== 'downloads' && (
<ScrollView
horizontal
showsHorizontalScrollIndicator={false}
style={[styles.sortBarRowScroll, isDarkMode && styles.sortBarRowDark]}
contentContainerStyle={{ gap: 8, alignItems: 'center' }}
>
{[
{ label: '최신순', value: '' },
{ label: '신작', value: 'fresh' },
{ label: '조회순', value: 'views' },
{ label: '북마크순', value: 'hot' },
{ label: '평점순', value: 'rating' },
{ label: '화수순', value: 'episodes' },
].map(s => (
<TouchableOpacity
key={s.value}
style={[styles.sortBtn, novelSort === s.value && styles.sortBtnActive, isDarkMode && novelSort !== s.value && styles.btnDarkGrey]}
onPress={() => switchSort(s.value)}
>
<Text style={[styles.sortBtnText, novelSort === s.value && styles.sortBtnTextActive, isDarkMode && novelSort !== s.value && styles.textDark]}>
{s.label}
</Text>
</TouchableOpacity>
))}
</ScrollView>
)}
{novelStatus !== 'downloads' && (
<>
<View style={styles.searchContainer}>
<TextInput
style={[styles.searchInput, isDarkMode && styles.searchInputDark]}
placeholder="소설 제목 검색..."
placeholderTextColor={isDarkMode ? '#666' : '#999'}
value={searchQuery}
onChangeText={setSearchQuery}
onSubmitEditing={handleSearch}
returnKeyType="search"
autoCorrect={false}
autoCapitalize="none"
/>
{appliedSearchQuery ? (
<TouchableOpacity onPress={clearSearch} style={styles.clearSearchBtn}>
<Text style={styles.clearSearchText}>✕</Text>
</TouchableOpacity>
) : (
<TouchableOpacity onPress={handleSearch} style={styles.searchBtn}>
<Text style={styles.searchBtnText}>검색</Text>
</TouchableOpacity>
)}
</View>
{novelStatus !== 'history' && (
<TouchableOpacity
style={[styles.genreFilterBtn, isDarkMode && styles.btnDarkGrey, totalActiveFilterCount > 0 && styles.genreFilterBtnActive]}
onPress={() => setShowGenreModal(true)}
>
<Text style={[styles.genreFilterText, isDarkMode && styles.textDark, totalActiveFilterCount > 0 && styles.genreFilterTextActive]}>
🏷 {totalActiveFilterCount === 0 ? (isInertia ? '고급 필터 (장르·성인·플랫폼)' : '고급 필터 (장르·플랫폼·태그)') : `${totalActiveFilterCount}개 필터 선택됨`}
</Text>
</TouchableOpacity>
)}
{novelStatus !== 'history' && totalActiveFilterCount > 0 && (
<ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectedGenreRow}>
{isInertia && adultFilter !== 'all' && (
<TouchableOpacity
style={[styles.selectedGenreTag, { backgroundColor: '#DC2626' }]}
onPress={removeAdultFilter}
>
<Text style={styles.selectedGenreTagText}>{adultFilter === '1' ? '19금만' : '19금 제외'} ×</Text>
</TouchableOpacity>
)}
{Object.entries(genreStates).map(([value, state]) => {
const label = (isInertia ? BOOKKOR_GENRES : FILTER_DATA.genres).find(g => g.value === value)?.label ?? value
return (
<TouchableOpacity key={`g-${value}`} style={[styles.selectedGenreTag, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('genres', value)}>
<Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
</TouchableOpacity>
)
})}
{Object.entries(platformStates).map(([value, state]) => {
const label = (isInertia ? BOOKKOR_PLATFORMS : FILTER_DATA.platforms).find(p => p.value === value)?.label ?? value
return (
<TouchableOpacity key={`p-${value}`} style={[styles.selectedGenreTag, { backgroundColor: '#34C759' }, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('platforms', value)}>
<Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
</TouchableOpacity>
)
})}
{Object.entries(tagStates).map(([value, state]) => {
const label = FILTER_DATA.tags.find(t => t.value === value)?.label ?? value
return (
<TouchableOpacity key={`t-${value}`} style={[styles.selectedGenreTag, { backgroundColor: '#5856D6' }, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('tags', value)}>
<Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
</TouchableOpacity>
)
})}
</ScrollView>
)}
</>
)}
</>
)}
<FlatList
ref={listScrollRef}
key={`${viewMode}_${novelStatus === 'downloads' ? 'dl' : 'normal'}`}
data={displayNovels}
keyExtractor={(item, index) => `novel_${item.sourceSiteId || activeSiteId}_${item.id}_${index}`}
numColumns={viewMode === 'thumbnail' && novelStatus !== 'downloads' ? 3 : 1}
onScroll={e => { savedScrollOffset.current = e.nativeEvent.contentOffset.y }}
scrollEventThrottle={16}
refreshing={isRefreshing}
onRefresh={handleRefresh}
renderItem={({ item }) => {
const isFav = favorites.some(fav => favoriteKey(fav) === favoriteKey({ ...item, sourceSiteId: item.sourceSiteId || activeSiteId }))
const unread = unreadCounts[favoriteKey({ ...item, sourceSiteId: item.sourceSiteId || activeSiteId })] || 0
const isCompleted = item.status === 'completed'
const itemSiteId = item.sourceSiteId || activeSiteId
const itemSite = sites.find(site => site.id === itemSiteId)
const itemBaseDomain = itemSite?.url || baseDomain
const itemSourceLabel = itemSite?.name || (itemSiteId === 'main' ? 'NTK' : '기타')
if (novelStatus === 'downloads') {
const sourceSiteId = item.sourceSiteId || activeSiteId
const entry = getDownloadedEntry(item.id, sourceSiteId)
const epCount = entry ? Object.keys(entry.episodes).length : 0
const isOn = !!downloadEnabled[downloadKey(item.id, sourceSiteId)]
const sourceSite = sites.find(site => site.id === sourceSiteId)
const sourceLabel = sourceSiteId === 'main' ? '뉴토끼' : (sourceSite?.name || '기타')
return (
<View style={[styles.cardContainer, isDarkMode && styles.borderDark]}>
<TouchableOpacity style={{ flex: 1, padding: 16 }} onPress={() => viewDownloadedEpisodes(item)}>
<Text style={[styles.novelTitle, isDarkMode && styles.textDark]}>{item.title}</Text>
<Text style={[styles.novelAuthor, isDarkMode && styles.textDarkGrey]}>
{sourceLabel} · {item.author ? `${item.author} · ` : ''}저장된 화 {epCount}개{isOn ? ' · 자동저장 ON' : ' · 자동저장 OFF'}
</Text>
</TouchableOpacity>
<TouchableOpacity style={styles.favoriteListBtn} disabled={isZipping} onPress={() => shareNovelZip(item.id, sourceSiteId)}>
<Text style={{ fontSize: 18 }}>{isZipping ? '⏳' : '📦'}</Text>
</TouchableOpacity>
<TouchableOpacity style={[styles.favoriteListBtn, { paddingLeft: 0 }]} onPress={() => {
Alert.alert('삭제', `'${item.title}'의 다운로드된 파일을 모두 삭제할까요?`, [
{ text: '취소', style: 'cancel' },
{ text: '삭제', style: 'destructive', onPress: () => deleteNovelDownload(item.id, sourceSiteId) }
])
}}>
<Text style={{ fontSize: 18, color: '#FF3B30' }}>🗑</Text>
</TouchableOpacity>
</View>
)
}
if (viewMode === 'thumbnail') {
return (
<TouchableOpacity
style={[styles.thumbCard, isDarkMode && styles.thumbCardDark]}
onPress={() => fetchEpisodes(item)}
onLongPress={() => toggleFavorite(item)}
>
<View style={[styles.thumbImageContainer, isDarkMode && styles.thumbImageContainerDark]}>
<Text style={{ fontSize: 28, color: '#999' }}>📖</Text>
{item.thumbnailUrl ? (
<Thumb
uri={toAbsUrl(item.thumbnailUrl, itemBaseDomain)}
baseDomain={itemBaseDomain}
ua={webViewCustomUA}
style={StyleSheet.absoluteFill}
/>
) : null}
{item.platform ? (
<View pointerEvents="none" style={{ position: 'absolute', top: 5, left: 5, right: 5, zIndex: 2, alignItems: 'flex-start' }}>
<Text numberOfLines={1} style={{ maxWidth: '100%', overflow: 'hidden', borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 6, paddingVertical: 3, color: '#fff', fontSize: 10, lineHeight: 12, fontWeight: '700' }}>{item.platform}</Text>
</View>
) : null}
{((item.badges && item.badges.length > 0) || isCompleted) && (
<View style={{ position: 'absolute', top: 5, right: 5, alignItems: 'flex-end', gap: 3 }}>
{(item.badges || []).map((badge: string) => (
<Text key={`${item.id}_${badge}`} style={{ overflow: 'hidden', borderRadius: 3, paddingHorizontal: 5, paddingVertical: 3, color: '#fff', fontSize: 9, lineHeight: 11, fontWeight: '700', backgroundColor: badge === '19' ? '#DC2626' : badge === 'BL' ? '#4F46E5' : '#EC4899' }}>{badge}</Text>
))}
{isCompleted && <Text style={{ overflow: 'hidden', borderRadius: 3, paddingHorizontal: 5, paddingVertical: 3, color: '#fff', fontSize: 9, lineHeight: 11, fontWeight: '700', backgroundColor: '#059669' }}>완결</Text>}
</View>
)}
</View>
{unread > 0 && (
<View style={styles.thumbUnreadBadge}>
<Text style={styles.thumbUnreadBadgeText}>+{unread}</Text>
</View>
)}
{isFav && <Text style={styles.thumbFavStar}>⭐</Text>}
<View style={{ flexDirection: 'row', gap: 3, marginTop: 3 }}>
{item.paid === 'free' && <Text style={[styles.paidTag, styles.paidTagFree]}>무료</Text>}
{item.paid === 'paid' && <Text style={[styles.paidTag, styles.paidTagPaid]}>💎</Text>}
</View>
<Text numberOfLines={2} style={[styles.thumbTitle, isDarkMode && styles.textDark]}>{item.title}</Text>
<Text numberOfLines={1} style={{ fontSize: 10, color: isDarkMode ? '#AAA' : '#777', marginTop: 2 }}>
{item.episodeLabel || (item.episodeCount ? `${item.episodeCount}화` : '')}{novelStatus === 'favorites' ? ` · ${itemSourceLabel}` : ''}
</Text>
</TouchableOpacity>
)
}
return (
<View style={[styles.cardContainer, isDarkMode && styles.borderDark]}>
<TouchableOpacity style={{ flex: 1, padding: 16 }} onPress={() => fetchEpisodes(item)}>
<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
<Text style={[styles.novelTitle, isDarkMode && styles.textDark]}>{item.title}</Text>
{(item.badges || []).map((badge: string) => (
<Text key={`${item.id}_list_${badge}`} style={{ overflow: 'hidden', borderRadius: 3, paddingHorizontal: 5, paddingVertical: 3, color: '#fff', fontSize: 10, fontWeight: '700', backgroundColor: badge === '19' ? '#DC2626' : badge === 'BL' ? '#4F46E5' : '#EC4899' }}>{badge}</Text>
))}
{isCompleted && <Text style={styles.statusBadgeDone}>완결</Text>}
{unread > 0 && (
<View style={styles.unreadBadge}>
<Text style={styles.unreadBadgeText}>+{unread}</Text>
</View>
)}
</View>
<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
{novelStatus === 'history' && historyEpOf(item) ? (
<Text style={[styles.novelAuthor, { color: '#007AFF' }]}>
📖 {historyEpOf(item)?.num} — {historyEpOf(item)?.title}{sites.length > 1 ? ` · ${itemSourceLabel}` : ''}
</Text>
) : (
<Text style={[styles.novelAuthor, isDarkMode && styles.textDarkGrey]}>
{[item.author, item.genre, item.episodeLabel || (item.episodeCount ? `${item.episodeCount}화` : ''), novelStatus === 'favorites' ? itemSourceLabel : ''].filter(Boolean).join(' · ')}
</Text>
)}
{item.platform ? <Text style={styles.platformTag}>{item.platform}</Text> : null}
{item.paid === 'free' ? (
<Text style={[styles.paidTag, styles.paidTagFree]}>무료</Text>
) : item.paid === 'partial' ? (
<Text style={[styles.paidTag, styles.paidTagPartial]}>🔸일부</Text>
) : item.paid === 'paid' ? (
<Text style={[styles.paidTag, styles.paidTagPaid]}>💎유료</Text>
) : null}
</View>
</TouchableOpacity>
<TouchableOpacity style={styles.favoriteListBtn} onPress={() => {
if (isFav) {
toggleFavorite(item)
} else if (novelStatus === 'history' && !item.thumbnailUrl && !item.episodeCount) {
addHistoryItemToFavorites(item)
} else {
toggleFavorite(item)
}
}}>
<Text style={{ fontSize: 20 }}>{isFav ? '⭐' : '☆'}</Text>
</TouchableOpacity>
{novelStatus === 'history' && (
<TouchableOpacity style={[styles.favoriteListBtn, { paddingLeft: 0 }]} onPress={async () => {
const delSite = item.sourceSiteId || activeSiteId
if (delSite === activeSiteId) {
const newHistory = { ...readHistory }
delete newHistory[item.id]
setReadHistory(newHistory)
await AsyncStorage.setItem(sk('novelReadHistory'), JSON.stringify(newHistory))
} else {
const siteHist = { ...(otherHistories[delSite] || {}) }
delete siteHist[item.id]
setOtherHistories(prev => ({ ...prev, [delSite]: siteHist }))
await AsyncStorage.setItem(sk('novelReadHistory', delSite), JSON.stringify(siteHist))
}
}}>
<Text style={{ fontSize: 18, color: '#FF3B30' }}>🗑</Text>
</TouchableOpacity>
)}
</View>
)
}}
ListEmptyComponent={!isMoreLoading ? (
<View style={styles.center}>
<Text style={{ marginTop: 40, color: '#999' }}>
{novelStatus === 'favorites' ? '서재가 비어있습니다. 작품을 즐겨찾기(⭐) 해보세요!' :
novelStatus === 'downloads' ? '다운로드된 소설이 없습니다. 에피소드 목록에서 다운로드를 켜고 화를 읽으면 자동 저장됩니다.' :
novelStatus === 'history' && !appliedSearchQuery ? '읽은 기록이 없습니다.' :
'검색 결과가 없습니다.'}
</Text>
</View>
) : undefined}
onEndReached={(!isAuthorSearchMode && novelStatus === 'favorites') ? undefined : loadMoreNovels}
onEndReachedThreshold={0.1}
ListFooterComponent={isMoreLoading && hasMore && (isAuthorSearchMode || novelStatus !== 'favorites') ? <ActivityIndicator style={{ margin: 20 }} /> : undefined}
/>
</View>
</View>
</SafeAreaView>
</SafeAreaProvider>
)
}
