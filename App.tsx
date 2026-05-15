import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView, Modal, TextInput } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState, useEffect } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

const BASE = 'https://sbxh1.com'

interface Novel { id: string; title: string; author: string; status: string; episodeCount: number; genre: string; thumbnailUrl: string; }
interface Episode { id: string; num: string; title: string; date: string; href: string; }
interface NovelDetail { description: string; tags: string; thumbnail: string; }
interface LibraryItem {
  novel: Novel
  lastEpisode?: Episode
  lastReadAt: number
  addedAt: number
  readEpisodes: string[]
  category: 'reading' | 'completed' | 'paused'
}

type MainTab = 'home' | 'library' | 'recent'
type GenreState = 'none' | 'include' | 'exclude'

const GENRES = [
  { label: '판타지', value: 'fantasy' }, { label: '로맨스', value: 'romance' }, { label: '현대', value: 'modern' },
  { label: '무협', value: 'wuxia' }, { label: '라이트노벨', value: 'light_novel' }, { label: 'BL', value: 'bl' },
  { label: '성인', value: 'adult' }, { label: '역사', value: 'history' }, { label: 'SF', value: 'SF' },
  { label: 'NTL', value: 'NTL' }, { label: 'NTR', value: 'NTR' }, { label: '하렘', value: '하렘' },
  { label: '현대판타지', value: '현대판타지' }, { label: 'TS', value: 'TS' }, { label: '집착', value: '집착' },
  { label: '고수위', value: '고수위' }, { label: '일상', value: '일상' }, { label: '먼치킨', value: '먼치킨' },
  { label: '순애', value: '순애' }, { label: '아카데미', value: '아카데미' }, { label: '착각', value: '착각' },
  { label: '빙의', value: '빙의' }, { label: '중세', value: '중세' }, { label: '성장', value: '성장' },
  { label: '피폐', value: '피폐' }, { label: '전생', value: '전생' }, { label: '후회', value: '후회' },
  { label: '남성향', value: '남성향' }, { label: '조교', value: '조교' }, { label: '백합', value: '백합' },
  { label: '코미디', value: '코미디' }, { label: '헌터', value: '헌터' }, { label: '인터넷방송', value: '인터넷방송' },
  { label: '이세계', value: '이세계' }, { label: '게임', value: '게임' }, { label: '얀데레', value: '얀데레' },
  { label: '회귀', value: '회귀' }, { label: '드라마', value: '드라마' }, { label: '약피폐', value: '약피폐' },
  { label: '남녀역전', value: '남녀역전' }, { label: '퓨전', value: '퓨전' }, { label: '아포칼립스', value: '아포칼립스' },
  { label: '떡타지', value: '떡타지' }, { label: '환생', value: '환생' }, { label: '근친', value: '근친' },
  { label: '복수', value: '복수' }, { label: '상태창', value: '상태창' }, { label: '능욕', value: '능욕' },
  { label: '19금', value: '19금' }, { label: '최면', value: '최면' },
]

const INJECTED_BEFORE_CONTENT = `
(function() {
  const originalAttachShadow = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function(init) {
    if (init && init.mode === 'closed') { init.mode = 'open'; }
    return originalAttachShadow.call(this, init);
  };
})();
true;
`

const EXTRACT_OPENED_SHADOW_JS = `
(function() { 
  var checkCount = 0; 
  var timer = setInterval(function() { 
    var results = []; 
    var ignoreTags = ['script', 'style', 'nav', 'header', 'footer', 'aside', 'button', 'form']; 
    function collect(root) { 
      if (!root) return; 
      var nodes = root.childNodes; 
      for (var i = 0; i < nodes.length; i++) { 
        var node = nodes[i]; 
        if (node.nodeType === Node.TEXT_NODE) { 
          var t = node.textContent.trim(); 
          if (t.length > 0) results.push(t); 
        } else if (node.nodeType === Node.ELEMENT_NODE) { 
          var tag = node.tagName.toLowerCase(); 
          if (ignoreTags.indexOf(tag) !== -1) continue; 
          collect(node); 
          if (node.shadowRoot) collect(node.shadowRoot); 
        } 
      } 
    } 
    var contentWrapper = document.querySelector('.novel-content, .ep-content, #viewer, article'); 
    collect(contentWrapper || document.body); 
    var finalContent = results.filter(t => !['글자', 'px', '설정', '목록', '테마'].some(w => t.includes(w)) && t.length > 1).join('\\n\\n'); 
    
    if (finalContent.length > 500 || checkCount > 30) { 
      clearInterval(timer); 
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'reader', text: finalContent.length > 10 ? finalContent : '본문을 불러오지 못했습니다.' })); 
    } 
    checkCount++; 
  }, 500); 
})(); 
true;
`;

const buildGenreParam = (genreStates: Record<string, GenreState>): string => {
  const parts: string[] = []
  Object.entries(genreStates).forEach(([value, state]) => {
    if (state === 'include') parts.push(value)
    else if (state === 'exclude') parts.push(`-${value}`)
  })
  return parts.length > 0 ? `&g=${encodeURIComponent(parts.join(','))}` : ''
}

const makeFetchNovelsJS = (page: number, status: string, genreStates: Record<string, GenreState>, search: string = '') => {
  const genreParam = buildGenreParam(genreStates)
  const searchParam = search ? `&q=${encodeURIComponent(search)}` : ''
  // pageSize를 20으로 고정하여 체크 로직과 통일
  const url = `/api/novel-list?status=${status}${genreParam}${searchParam}&page=${page}&pageSize=20&withTotal=1`
  return `
  (function() {
    fetch('${url}', { headers: { 'Accept': 'application/json' } })
    .then(r => r.json())
    .then(data => {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'novels', data: data, page: ${page}, status: '${status}'
      }));
    })
    .catch(e => { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message })); });
  })();
  true;
  `
}

const makeFetchEpisodesJS = (novelId: string) => `
(function() {
  fetch('/novel/${novelId}')
  .then(r => r.text())
  .then(html => {
    var parser = new DOMParser();
    var doc = parser.parseFromString(html, 'text/html');
    var info = {
      description: doc.querySelector('.nd-desc')?.innerText.trim() || '줄거리 정보가 없습니다.',
      thumbnail: doc.querySelector('.nd-summary img, .hero-v2-cover img')?.src || '',
      tags: Array.from(doc.querySelectorAll('.hero-v2-tag')).map(a => a.innerText.trim()).join(' ')
    };
    var items = Array.from(doc.querySelectorAll('ul.novel-eps li[data-ep]')).map(li => {
      var a = li.querySelector('a');
      return {
        id: li.getAttribute('data-ep'),
        href: a ? a.getAttribute('href') : '',
        num: li.querySelector('.ne-num')?.innerText.trim() || '',
        title: li.querySelector('.ne-title')?.innerText.trim() || '',
        date: li.querySelector('.ne-date')?.innerText.trim() || ''
      };
    });
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'episodes', data: { info: info, items: items }
    }));
  })
  .catch(e => { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message })); });
})();
true;
`

export default function App() {
  const webviewRef = useRef<WebView>(null)
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [showChallenge, setShowChallenge] = useState(false)
  const [novels, setNovels] = useState<Novel[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(true) // 더 가져올 데이터가 있는지 여부
  const [novelStatus, setNovelStatus] = useState('ongoing-or-hiatus')
  const [genreStates, setGenreStates] = useState<Record<string, GenreState>>({})
  
  const [searchQuery, setSearchQuery] = useState('')
  const [appliedSearchQuery, setAppliedSearchQuery] = useState('')

  const [showGenreModal, setShowGenreModal] = useState(false)
  const [isMoreLoading, setIsMoreLoading] = useState(false)
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [novelDetail, setNovelDetail] = useState<NovelDetail | null>(null)
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null)
  const [readerText, setReaderText] = useState('')
  const [mainTab, setMainTab] =
  useState<MainTab>('home')
  const [library, setLibrary] =
  useState<Record<string, LibraryItem>>({})
  const fetchedRef = useRef(false)
const libraryNovels: LibraryItem[] =
  Object.values(library)

const recentNovels: LibraryItem[] =
  [...Object.values(library)].sort(
    (a, b) =>
      b.lastReadAt - a.lastReadAt
  )

  useEffect(() => {
  (async () => {
    try {
      const savedLibrary =
        await AsyncStorage.getItem(
          'novelLibrary'
        )

      if (savedLibrary) {
        setLibrary(JSON.parse(savedLibrary))
      }
    } catch (e) {
      console.log(e)
    }
  })()
}, [])

  const reloadNovels = (status: string, states: Record<string, GenreState>, search: string) => {
    setNovels([])
    setPage(1)
    setHasMore(true) // 새로운 검색/필터 시 리셋
    setStep('loading')
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, status, states, search))
  }

  const switchStatus = (status: string) => {
    if (status === novelStatus) return
    setNovelStatus(status)
    reloadNovels(status, genreStates, appliedSearchQuery)
  }

  const handleSearch = () => {
    setAppliedSearchQuery(searchQuery)
    reloadNovels(novelStatus, genreStates, searchQuery)
  }

  const clearSearch = () => {
    setSearchQuery('')
    setAppliedSearchQuery('')
    reloadNovels(novelStatus, genreStates, '')
  }

  const toggleGenre = (value: string) => {
    setGenreStates(prev => {
      const current = prev[value] || 'none'
      const next: GenreState = current === 'none' ? 'include' : current === 'include' ? 'exclude' : 'none'
      const newStates = { ...prev, [value]: next }
      if (next === 'none') delete newStates[value]
      return newStates
    })
  }

  const applyGenres = () => {
    setShowGenreModal(false)
    reloadNovels(novelStatus, genreStates, appliedSearchQuery)
  }

  const clearGenres = () => {
  setGenreStates({})
}
    const persistLibrary = async (
  data: Record<string, LibraryItem>
) => {
  try {
    await AsyncStorage.setItem(
      'novelLibrary',
      JSON.stringify(data)
    )
  } catch (e) {
    console.log(e)
  }
}

const addToLibrary = async (
  novel: Novel
) => {
  try {
    const updated = {
      ...library,
      [novel.id]: {
        ...(library[novel.id] || {}),
        novel,
        addedAt:
          library[novel.id]?.addedAt ||
          Date.now(),
        lastReadAt:
          library[novel.id]
            ?.lastReadAt || Date.now(),
        readEpisodes:
          library[novel.id]
            ?.readEpisodes || [],
        category:
          library[novel.id]
            ?.category || 'reading',
      },
    }

    setLibrary(updated)

await persistLibrary(updated)
  } catch (e) {
    console.log(e)
  }
}

const removeFromLibrary = async (
  novelId: string
) => {
  try {
    const updated = {
      ...library,
    }

    delete updated[novelId]

    setLibrary(updated)

await persistLibrary(updated)
  } catch (e) {
    console.log(e)
  }
}

  const updateReadingProgress = async (
  novel: Novel,
  episode: Episode
) => {
  try {
    const existing = library[novel.id]

    const alreadyRead =
      existing?.readEpisodes?.includes(
        episode.id
      )

    const updated = {
      ...library,
      [novel.id]: {
        novel,
        addedAt:
          existing?.addedAt || Date.now(),
        lastEpisode: episode,
        lastReadAt: Date.now(),
        readEpisodes: alreadyRead
          ? existing.readEpisodes
          : [
              ...(existing?.readEpisodes ||
                []),
              episode.id,
            ],
        category:
          existing?.category || 'reading',
      },
    }

    setLibrary(updated)

    await persistLibrary(updated)
  } catch (e) {
    console.log(e)
  }
}

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'novels') {
        const newNovels = msg.data.novels || []
        
        // 데이터가 20개(pageSize)보다 적으면 다음 페이지가 없는 것으로 간주
        if (newNovels.length < 20) {
          setHasMore(false)
        } else {
          setHasMore(true)
        }

        if (msg.page === 1) setNovels(newNovels)
        else setNovels(prev => [...prev, ...newNovels])
        
        setPage(msg.page)
        setIsMoreLoading(false)
        setStep('list')
      } else if (msg.type === 'episodes') {
        setEpisodes(msg.data.items)
        setNovelDetail(msg.data.info)
        setStep('episodes')
      } else if (msg.type === 'reader') {
        setReaderText(msg.text)
        setStep('reader')
      } else if (msg.type === 'error') {
        console.log('에러:', msg.message)
        setIsMoreLoading(false)
        setHasMore(false) // 에러 발생 시 추가 로딩 중단
        if (step === 'loading') setStep('list')
      }
    } catch (e) { console.log('파싱 에러', e) }
  }

  const onNavigationStateChange = (navState: any) => {
    const isChallenge = navState.title?.includes('Just a moment') || navState.url.includes('challenges.cloudflare.com') || (navState.loading && navState.title === '');
    setShowChallenge(isChallenge)
    
    if (!fetchedRef.current && navState.title && !isChallenge && navState.url.includes('sbxh1.com')) {
      fetchedRef.current = true
      webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, novelStatus, genreStates, appliedSearchQuery))
    }

    if (!isChallenge && navState.url.includes('/novel/') && navState.url.split('/').length > 5) {
      webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS);
    }
  }

  const loadMoreNovels = () => {
    // 이미 로딩 중이거나, 더 이상 데이터가 없으면 중단
    if (isMoreLoading || !hasMore || step !== 'list') return
    setIsMoreLoading(true)
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(page + 1, novelStatus, genreStates, appliedSearchQuery))
  }

  const fetchEpisodes = (
  novel: Novel
) => {
  if (!webviewRef.current)
    return

  setSelectedNovel(novel)

  webviewRef.current.injectJavaScript(
    makeFetchEpisodesJS(novel.id)
  )
}
const openNovel = (
  novel: Novel
) => {
  fetchEpisodes(novel)
}
  const openReader = (episode: Episode) => {
    if (selectedNovel) updateReadingProgress(selectedNovel, episode)
    setSelectedEpisode(episode)
    setStep('loading')
    setReaderText('')
    
    const targetUrl = episode.href.startsWith('http') ? episode.href : `${BASE}${episode.href}`
    webviewRef.current?.injectJavaScript(`window.location.href = "${targetUrl}";`)
  }

  const currentEpIndex = selectedEpisode ? episodes.findIndex(ep => ep.id === selectedEpisode.id) : -1
  const hasPrev = currentEpIndex < episodes.length - 1 && currentEpIndex !== -1
  const hasNext = currentEpIndex > 0
  const activeGenreCount = Object.values(genreStates)
  .filter(s => s !== 'none')
  .length

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="auto" />

      <View style={showChallenge ? styles.webviewVisible : styles.webviewHidden}>
        <WebView
          ref={webviewRef}
          source={{ uri: `${BASE}/novel` }}
          style={styles.webview}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          sharedCookiesEnabled={true}
          thirdPartyCookiesEnabled={true}
          originWhitelist={['*']}
          userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
          onNavigationStateChange={onNavigationStateChange}
          onMessage={onMessage}
          injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT}
        />
      </View>

      <Modal visible={showGenreModal} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.container}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setShowGenreModal(false)}>
              <Text style={styles.modalCancel}>취소</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>장르 선택</Text>
            <TouchableOpacity onPress={applyGenres}>
              <Text style={styles.modalApply}>적용</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.clearBtn} onPress={clearGenres}>
            <Text style={styles.clearBtnText}>선택 초기화 ({activeGenreCount}개 선택됨)</Text>
          </TouchableOpacity>
          <Text style={styles.genreHint}>1번 탭 = 포함 ✓　2번 탭 = 제외 ✕　3번 탭 = 초기화</Text>
          <ScrollView contentContainerStyle={styles.genreGrid}>
            {GENRES.map(genre => {
              const state = genreStates[genre.value] || 'none'
              return (
                <TouchableOpacity
                  key={genre.value}
                  style={[
                    styles.genreChip,
                    state === 'include' && styles.genreChipInclude,
                    state === 'exclude' && styles.genreChipExclude,
                  ]}
                  onPress={() => toggleGenre(genre.value)}
                >
                  <Text style={[
                    styles.genreChipText,
                    (state === 'include' || state === 'exclude') && styles.genreChipTextActive,
                  ]}>
                    {state === 'include' ? '✓ ' : state === 'exclude' ? '✕ ' : ''}{genre.label}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {!showChallenge && (
        <View style={styles.container}>
          {step === 'auth' && (
            <View style={styles.center}>
              <ActivityIndicator size="large" color="#007AFF" />
              <Text style={{ marginTop: 12 }}>서버 연결 중...</Text>
            </View>
          )}

          {step === 'loading' && (
            <View style={styles.center}>
              <ActivityIndicator size="large" color="#007AFF" />
              <Text style={{ marginTop: 12 }}>데이터 로딩 중...</Text>
            </View>
          )}

          {step === 'reader' && selectedEpisode && (
  <View style={styles.container}>
    <TouchableOpacity style={styles.backBtn} onPress={() => setStep('episodes')}>
      <Text style={styles.backText}>← 목록</Text>
    </TouchableOpacity>
    <ScrollView style={styles.readerScroll} contentContainerStyle={styles.readerContent}>
      <Text style={styles.readerText}>{readerText}</Text>
                <View style={styles.bottomNav}> 
        <TouchableOpacity
          style={[styles.navButton, !hasPrev && styles.disabledBtn]}
          disabled={!hasPrev}
          onPress={() => openReader(episodes[currentEpIndex + 1])}
        >
          <Text style={[styles.navButtonText, !hasPrev && styles.disabledBtnText]}>이전화</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.navButton, !hasNext && styles.disabledBtn]}
          disabled={!hasNext}
          onPress={() => openReader(episodes[currentEpIndex - 1])}
        >
          <Text style={[styles.navButtonText, !hasNext && styles.disabledBtnText]}>다음화</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  </View>
)}

          {step === 'episodes' && selectedNovel && (
            <View style={styles.container}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('list')}>
                <Text style={styles.backText}>← 소설 목록</Text>
              </TouchableOpacity>
              <ScrollView style={{ flex: 1 }}>
                <View style={styles.detailHeader}>
                  <Text style={styles.title}>{selectedNovel.title}</Text>
                  <Text style={styles.authorTag}>{selectedNovel.author} · {selectedNovel.genre}</Text>
                  {novelDetail && (
                    <View style={styles.infoBox}>
                      <Text style={styles.descriptionText}>{novelDetail.description}</Text>
                      {novelDetail.tags ? <Text style={styles.tagsText}>{novelDetail.tags}</Text> : null}
                    </View>
                  )}
                </View>
                <View style={styles.actionRow}><TouchableOpacity
  style={[
    styles.libraryManageButton,
    library[selectedNovel.id] &&
      styles.libraryRemoveButton,
  ]}
  onPress={() => {
    if (library[selectedNovel.id]) {
      removeFromLibrary(
        selectedNovel.id
      )
    } else {
      addToLibrary(selectedNovel)
    }
  }}
>
  <Text
    style={
      styles.libraryManageButtonText
    }
  >
    {library[selectedNovel.id]
      ? '라이브러리 제거'
      : '라이브러리 추가'}
  </Text>
</TouchableOpacity>
                  <TouchableOpacity style={styles.actionButton} onPress={() => openReader(episodes[episodes.length - 1])}>
                    <Text style={styles.actionButtonText}>1화부터</Text>
                  </TouchableOpacity>
                  {library[selectedNovel.id] && (
                    <TouchableOpacity
  style={[
    styles.actionButton,
    styles.resumeButton
  ]}
  onPress={() => {
    const lastEpisode =
      selectedNovel
        ? library[selectedNovel.id]
            ?.lastEpisode
        : null

    if (lastEpisode) {
      openReader(lastEpisode)
    } else if (episodes.length > 0) {
      openReader(episodes[0])
    }
  }}
>
  <Text style={styles.resumeButtonText}>
    이어서 보기 (
    {selectedNovel &&
    library[selectedNovel.id]
      ?.lastEpisode?.num
      ? library[selectedNovel.id]
          ?.lastEpisode?.num
      : '1화'}
    )
  </Text>
</TouchableOpacity>
                  )}
                </View>
                {episodes.map((item) => (
                  <TouchableOpacity key={item.id} style={styles.card} onPress={() => openReader(item)}>
                    <Text style={[styles.novelTitle, library[selectedNovel.id]?.readEpisodes?.includes(item.id) && styles.readNovelTitle]}>
                      {item.num} {item.title}
                    </Text>
                    <Text style={styles.novelAuthor}>{item.date}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {step === 'list' && (
            <View style={styles.container}>
              <View style={styles.mainTabRow}>
  <TouchableOpacity
    style={[
      styles.mainTab,
      mainTab === 'home' &&
        styles.mainTabActive,
    ]}
    onPress={() =>
      setMainTab('home')
    }
  >
    <Text
      style={[
        styles.mainTabText,
        mainTab === 'home' &&
          styles.mainTabTextActive,
      ]}
    >
      홈
    </Text>
  </TouchableOpacity>

  <TouchableOpacity
    style={[
      styles.mainTab,
      mainTab === 'library' &&
        styles.mainTabActive,
    ]}
    onPress={() =>
      setMainTab('library')
    }
  >
    <Text
      style={[
        styles.mainTabText,
        mainTab === 'library' &&
          styles.mainTabTextActive,
      ]}
    >
      라이브러리
    </Text>
  </TouchableOpacity>

  <TouchableOpacity
    style={[
      styles.mainTab,
      mainTab === 'recent' &&
        styles.mainTabActive,
    ]}
    onPress={() =>
      setMainTab('recent')
    }
  >
    <Text
      style={[
        styles.mainTabText,
        mainTab === 'recent' &&
          styles.mainTabTextActive,
      ]}
    >
      최근 감상
    </Text>
  </TouchableOpacity>
</View>
              <View style={styles.listHeaderRow}>
                <Text style={styles.listTitle}>📚 NTK 소설</Text>
                <View style={styles.tabContainer}>
                  <TouchableOpacity
                    style={[styles.tab, novelStatus === 'ongoing-or-hiatus' && styles.tabActive]}
                    onPress={() => switchStatus('ongoing-or-hiatus')}
                  >
                    <Text style={[styles.tabText, novelStatus === 'ongoing-or-hiatus' && styles.tabTextActive]}>연재</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.tab, novelStatus === 'completed' && styles.tabActive]}
                    onPress={() => switchStatus('completed')}
                  >
                    <Text style={[styles.tabText, novelStatus === 'completed' && styles.tabTextActive]}>완결</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.searchContainer}>
                <TextInput
                  style={styles.searchInput}
                  placeholder="소설 제목 검색..."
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

              <TouchableOpacity
                style={[styles.genreFilterBtn, activeGenreCount > 0 && styles.genreFilterBtnActive]}
                onPress={() => setShowGenreModal(true)}
              >
                <Text style={[styles.genreFilterText, activeGenreCount > 0 && styles.genreFilterTextActive]}>
                  🏷 {activeGenreCount === 0 ? '장르 필터' : `${activeGenreCount}개 장르 선택됨`}
                </Text>
              </TouchableOpacity>

              {activeGenreCount > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectedGenreRow}>
                  {Object.entries(genreStates).map(([value, state]) => {
                    if (state === 'none') return null
                    const genre = GENRES.find(g => g.value === value)
                    return (
                      <TouchableOpacity
                        key={value}
                        style={[styles.selectedGenreTag, state === 'exclude' && styles.selectedGenreTagExclude]}
                        onPress={() => {
                          const newStates = { ...genreStates }
                          delete newStates[value]
                          setGenreStates(newStates)
                          reloadNovels(novelStatus, newStates, appliedSearchQuery)
                        }}
                      >
                        <Text style={styles.selectedGenreTagText}>
                          {state === 'include' ? '✓ ' : '✕ '}{genre?.label} ×
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </ScrollView>
              )}

              {mainTab === 'home' && (
<FlatList<Novel>
  data={novels}
    keyExtractor={(item) => item.id}
    renderItem={({ item }) => (
      <TouchableOpacity
        style={styles.card}
        onPress={() =>
          openNovel(item)
        }
      >
        <Text style={styles.novelTitle}>
          {item.title}
        </Text>

        <Text style={styles.novelAuthor}>
          {item.author}
        </Text>
      </TouchableOpacity>
    )}
  />
)}

{mainTab === 'library' && (
<FlatList<LibraryItem>
  data={libraryNovels}
    keyExtractor={(item) => item.novel.id}
    ListEmptyComponent={
      <Text style={styles.emptyText}>
        라이브러리가 비어있습니다.
      </Text>
    }
    renderItem={({ item }) => (
      <TouchableOpacity
        style={styles.card}
        onPress={() =>
          openNovel(item.novel)
        }
      >
        <Text style={styles.novelTitle}>
          {item.novel.title}
        </Text>

        <Text style={styles.novelAuthor}>
          마지막 읽은 화:
          {' '}
          {item.lastEpisode?.num ||
            '없음'}
        </Text>
      </TouchableOpacity>
    )}
  />
)}

{mainTab === 'recent' && (
<FlatList<LibraryItem>
  data={recentNovels}
    keyExtractor={(item) => item.novel.id}
    ListEmptyComponent={
      <Text style={styles.emptyText}>
        최근 감상 기록이 없습니다.
      </Text>
    }
    renderItem={({ item }) => (
      <TouchableOpacity
        style={styles.card}
        onPress={() =>
          openNovel(item.novel)
        }
      >
        <Text style={styles.novelTitle}>
          {item.novel.title}
        </Text>

        <Text style={styles.novelAuthor}>
          최근 읽은 화:
          {' '}
          {item.lastEpisode?.num ||
            '없음'}
        </Text>
      </TouchableOpacity>
    )}
  />
)}
            </View>
          )}
        </View>
      )}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  webview: { flex: 1 },
  webviewVisible: { ...StyleSheet.absoluteFillObject, zIndex: 999, backgroundColor: '#fff' },
  webviewHidden: { width: 0, height: 0, position: 'absolute', opacity: 0 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: 16 },
  listTitle: { fontSize: 22, fontWeight: 'bold', margin: 16 },
  tabContainer: { flexDirection: 'row', backgroundColor: '#f0f0f0', borderRadius: 20, padding: 3 },
  tab: { paddingHorizontal: 16, paddingVertical: 6, borderRadius: 17 },
  tabActive: { backgroundColor: '#fff', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.2, shadowRadius: 1 },
  tabText: { fontSize: 13, color: '#888', fontWeight: 'bold' },
  tabTextActive: { color: '#007AFF' },
  searchContainer: { flexDirection: 'row', paddingHorizontal: 16, marginBottom: 12, alignItems: 'center' },
  searchInput: { flex: 1, backgroundColor: '#f0f0f0', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  searchBtn: { marginLeft: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#007AFF', borderRadius: 8 },
  searchBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  clearSearchBtn: { marginLeft: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#FF3B30', borderRadius: 8 },
  clearSearchText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  genreFilterBtn: { marginHorizontal: 16, marginBottom: 8, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: '#f0f0f0', borderRadius: 20, alignSelf: 'flex-start' },
  genreFilterBtnActive: { backgroundColor: '#007AFF' },
  genreFilterText: { fontSize: 13, color: '#333', fontWeight: '600' },
  genreFilterTextActive: { color: '#fff' },
  selectedGenreRow: { paddingHorizontal: 16, marginBottom: 8, flexGrow: 0 },
  selectedGenreTag: { backgroundColor: '#007AFF', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 5, marginRight: 6 },
  selectedGenreTagExclude: { backgroundColor: '#FF3B30' },
  selectedGenreTagText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee' },
  modalTitle: { fontSize: 17, fontWeight: 'bold' },
  modalCancel: { fontSize: 16, color: '#666' },
  modalApply: { fontSize: 16, color: '#007AFF', fontWeight: 'bold' },
  clearBtn: { margin: 16, marginBottom: 4, padding: 10, backgroundColor: '#f0f0f0', borderRadius: 8, alignItems: 'center' },
  clearBtnText: { fontSize: 14, color: '#333' },
  genreHint: { textAlign: 'center', fontSize: 12, color: '#999', marginBottom: 8 },
  genreGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 12, gap: 8 },
  genreChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#f0f0f0', borderWidth: 1, borderColor: '#e0e0e0' },
  genreChipInclude: { backgroundColor: '#007AFF', borderColor: '#007AFF' },
  genreChipExclude: { backgroundColor: '#FF3B30', borderColor: '#FF3B30' },
  genreChipText: { fontSize: 13, color: '#333', fontWeight: '500' },
  genreChipTextActive: { color: '#fff' },
  title: { fontSize: 20, fontWeight: 'bold', marginBottom: 4 },
  detailHeader: { padding: 16, backgroundColor: '#f9f9f9', borderBottomWidth: 1, borderBottomColor: '#eee' },
  authorTag: { fontSize: 14, color: '#666', marginBottom: 12 },
  infoBox: { backgroundColor: '#fff', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#eee' },
  descriptionText: { fontSize: 14, lineHeight: 22, color: '#444', marginBottom: 10 },
  tagsText: { fontSize: 13, color: '#007AFF', fontWeight: '600' },
  backBtn: { padding: 16 },
  backText: { fontSize: 16, color: '#007AFF' },
  card: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee' },
  novelTitle: { fontSize: 16, fontWeight: 'bold' },
  readNovelTitle: { color: '#007AFF' },
  novelAuthor: { fontSize: 14, color: '#666', marginTop: 2 },
  readerScroll: { flex: 1 },
  readerContent: { padding: 20, paddingBottom: 60 },
  readerText: { fontSize: 17, lineHeight: 28, color: '#222' },
  actionRow: { flexDirection: 'row', padding: 16, gap: 10 },
  actionButton: { flex: 1, backgroundColor: '#f0f0f0', paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  actionButtonText: { fontSize: 14, fontWeight: 'bold' },
  resumeButton: { backgroundColor: '#007AFF' },
  resumeButtonText: { color: '#fff', fontSize: 14, fontWeight: 'bold' },
  bottomNav: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 40, borderTopWidth: 1, borderTopColor: '#eee', paddingTop: 20 },
  navButton: { paddingVertical: 12, paddingHorizontal: 24, backgroundColor: '#007AFF', borderRadius: 24 },
  navButtonText: { color: '#fff', fontWeight: 'bold' },
  disabledBtn: { backgroundColor: '#f0f0f0' },
  disabledBtnText: { color: '#aaa' },
  mainTabRow: {
  flexDirection: 'row',
  paddingHorizontal: 16,
  marginBottom: 12,
  gap: 8,
},

mainTab: {
  flex: 1,
  paddingVertical: 10,
  borderRadius: 12,
  backgroundColor: '#f0f0f0',
  alignItems: 'center',
},

mainTabActive: {
  backgroundColor: '#007AFF',
},

mainTabText: {
  fontWeight: '600',
  color: '#666',
},

mainTabTextActive: {
  color: '#fff',
},

libraryManageButton: {
  marginHorizontal: 16,
  marginBottom: 12,
  paddingVertical: 12,
  borderRadius: 10,
  alignItems: 'center',
  backgroundColor: '#007AFF',
},

libraryRemoveButton: {
  backgroundColor: '#FF3B30',
},

libraryManageButtonText: {
  color: '#fff',
  fontWeight: 'bold',
},

emptyText: {
  textAlign: 'center',
  marginTop: 40,
  color: '#999',
  fontSize: 16,}
})