import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView, Modal, TextInput, Alert } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState, useEffect } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import Slider from '@react-native-community/slider' // 💡 슬라이더 패키지 추가

interface Novel { id: string; title: string; author: string; status: string; episodeCount: number; genre: string; thumbnailUrl: string; }
interface Episode { id: string; num: string; title: string; date: string; href: string; }
interface NovelDetail { description: string; tags: string; thumbnail: string; }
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
`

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
  const readerScrollRef = useRef<ScrollView>(null)

  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [showChallenge, setShowChallenge] = useState(false)
  const [novels, setNovels] = useState<Novel[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [novelStatus, setNovelStatus] = useState('ongoing-or-hiatus')
  const [genreStates, setGenreStates] = useState<Record<string, GenreState>>({})
  
  const [searchQuery, setSearchQuery] = useState('')
  const [appliedSearchQuery, setAppliedSearchQuery] = useState('')

  const [showGenreModal, setShowGenreModal] = useState(false)
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [isDarkMode, setIsDarkMode] = useState(false)
  const [baseDomain, setBaseDomain] = useState('https://sbxh1.com')
  const [inputDomain, setInputDomain] = useState('https://sbxh1.com')

  const [isMoreLoading, setIsMoreLoading] = useState(false)
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [novelDetail, setNovelDetail] = useState<NovelDetail | null>(null)
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null)
  const [readerText, setReaderText] = useState('')
  const [readHistory, setReadHistory] = useState<Record<string, Episode>>({})
  
  const fetchedRef = useRef(false)
  const [clearCacheKey, setClearCacheKey] = useState(0)

  // 뷰어 개선용 상태 변수들
  const [showReaderUI, setShowReaderUI] = useState(true)
  const [contentHeight, setContentHeight] = useState(0)
  const [scrollViewHeight, setScrollViewHeight] = useState(0)
  const [scrollProgress, setScrollProgress] = useState(0) // 💡 현재 스크롤 비율 (0 ~ 100)
  const isSliderMoving = useRef(false) // 사용자가 슬라이더 조작 중 스크롤 이벤트 혼선 방지

  useEffect(() => {
    (async () => {
      try {
        const savedHistory = await AsyncStorage.getItem('novelReadHistory')
        if (savedHistory) setReadHistory(JSON.parse(savedHistory))

        const savedDarkMode = await AsyncStorage.getItem('isDarkMode')
        if (savedDarkMode) setIsDarkMode(JSON.parse(savedDarkMode))

        const savedDomain = await AsyncStorage.getItem('baseDomain')
        if (savedDomain) {
          setBaseDomain(savedDomain)
          setInputDomain(savedDomain)
        }
      } catch (e) { console.log(e) }
    })()
  }, [])

  const reloadNovels = (status: string, states: Record<string, GenreState>, search: string) => {
    setNovels([])
    setPage(1)
    setHasMore(true)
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

  const saveReadHistory = async (novelId: string, episode: Episode) => {
    try {
      const newHistory = { ...readHistory, [novelId]: episode }
      setReadHistory(newHistory)
      await AsyncStorage.setItem('novelReadHistory', JSON.stringify(newHistory))
    } catch (e) { console.log(e) }
  }

  const toggleDarkMode = async () => {
    try {
      const nextMode = !isDarkMode
      setIsDarkMode(nextMode)
      await AsyncStorage.setItem('isDarkMode', JSON.stringify(nextMode))
    } catch (e) { console.log(e) }
  }

  const saveSettings = async () => {
    try {
      let formattedDomain = inputDomain.trim()
      if (!formattedDomain.startsWith('http://') && !formattedDomain.startsWith('https://')) {
        formattedDomain = 'https://' + formattedDomain
      }
      if (formattedDomain.endsWith('/')) {
        formattedDomain = formattedDomain.slice(0, -1)
      }

      if (formattedDomain !== baseDomain) {
        setBaseDomain(formattedDomain)
        setInputDomain(formattedDomain)
        await AsyncStorage.setItem('baseDomain', formattedDomain)
        
        fetchedRef.current = false
        setStep('auth')
        setNovels([])
        webviewRef.current?.reload()
      }

      setShowSettingsModal(false)
    } catch (e) { console.log(e) }
  }

  const handleClearCacheAndCookie = () => {
    Alert.alert(
      "캐시 및 인증 정보 초기화",
      "웹뷰에 저장된 모든 세션 쿠키와 캐시가 삭제됩니다. 클라우드플레어 보안 검사가 다시 작동하는지 테스트하시겠습니까?",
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
            Alert.alert("초기화 완료", "모든 데이터가 비워졌습니다. 보안인증을 다시 시작합니다.")
          } 
        }
      ]
    )
  }

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'novels') {
        const newNovels = msg.data.novels || []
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
        setScrollProgress(0) // 새 본문 로드 시 스크롤 진행도 초기화
        setStep('reader')
      } else if (msg.type === 'error') {
        console.log('에러:', msg.message)
        setIsMoreLoading(false)
        setHasMore(false)
        if (step === 'loading') setStep('list')
      }
    } catch (e) { console.log('파싱 에러', e) }
  }

  const onNavigationStateChange = (navState: any) => {
    const isChallenge = navState.title?.includes('Just a moment') || navState.url.includes('challenges.cloudflare.com') || (navState.loading && navState.title === '');
    setShowChallenge(isChallenge)
    
    const domainKey = baseDomain.replace(/^https?:\/\//, '')
    if (!fetchedRef.current && navState.title && !isChallenge && navState.url.includes(domainKey)) {
      fetchedRef.current = true
      webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, novelStatus, genreStates, appliedSearchQuery))
    }

    if (!isChallenge && navState.url.includes('/novel/') && navState.url.split('/').length > 5) {
      webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS);
    }
  }

  const loadMoreNovels = () => {
    if (isMoreLoading || !hasMore || step !== 'list') return
    setIsMoreLoading(true)
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(page + 1, novelStatus, genreStates, appliedSearchQuery))
  }

  const fetchEpisodes = (novel: Novel) => {
    setSelectedNovel(novel)
    setStep('loading')
    setNovelDetail(null)
    webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(novel.id))
  }

  const openReader = (episode: Episode) => {
    if (selectedNovel) saveReadHistory(selectedNovel.id, episode)
    setSelectedEpisode(episode)
    setStep('loading')
    setReaderText('')
    setShowReaderUI(true)
    
    const targetUrl = episode.href.startsWith('http') ? episode.href : `${baseDomain}${episode.href}`
    webviewRef.current?.injectJavaScript(`window.location.href = "${targetUrl}";`)
  }

  // 💡 스크롤 이동 시 현재 스크롤 퍼센트를 계산하는 핸들러
  const handleScrollEvent = (event: any) => {
    if (isSliderMoving.current) return // 슬라이더 조작 중이면 무시
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent
    const maxScrollY = contentSize.height - layoutMeasurement.height
    if (maxScrollY > 0) {
      const percentage = Math.floor((contentOffset.y / maxScrollY) * 100)
      setScrollProgress(percentage)
    }
  }

  // 💡 슬라이더 조작에 따라 원하는 위치로 스크롤을 동기화시키는 함수
  const handleSliderValueChange = (value: number) => {
    setScrollProgress(value)
    const maxScrollY = contentHeight - scrollViewHeight
    if (maxScrollY > 0 && readerScrollRef.current) {
      const targetY = (value / 100) * maxScrollY
      readerScrollRef.current.scrollTo({ y: targetY, animated: false })
    }
  }

  const currentEpIndex = selectedEpisode ? episodes.findIndex(ep => ep.id === selectedEpisode.id) : -1
  const hasPrev = currentEpIndex < episodes.length - 1 && currentEpIndex !== -1
  const hasNext = currentEpIndex > 0
  const activeGenreCount = Object.values(genreStates).filter(s => s !== 'none').length

  return (
    <SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
      <StatusBar style={isDarkMode ? "light" : "dark"} />

      {/* Cloudflare 인증용 웹뷰 */}
      <View style={showChallenge ? styles.webviewVisible : styles.webviewHidden}>
        <WebView
          key={clearCacheKey}
          ref={webviewRef}
          source={{ uri: `${baseDomain}/novel` }}
          style={styles.webview}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          sharedCookiesEnabled={clearCacheKey === 0}
          thirdPartyCookiesEnabled={clearCacheKey === 0}
          incognito={clearCacheKey > 0}
          cacheEnabled={clearCacheKey === 0}
          originWhitelist={['*']}
          userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
          onNavigationStateChange={onNavigationStateChange}
          onMessage={onMessage}
          injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT}
        />
      </View>

      {/* 장르 선택 모달 */}
      <Modal visible={showGenreModal} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
          <View style={[styles.modalHeader, isDarkMode && styles.modalHeaderDark]}>
            <TouchableOpacity onPress={() => setShowGenreModal(false)}>
              <Text style={[styles.modalCancel, isDarkMode && styles.textDarkGrey]}>취소</Text>
            </TouchableOpacity>
            <Text style={[styles.modalTitle, isDarkMode && styles.textDark]}>장르 선택</Text>
            <TouchableOpacity onPress={applyGenres}>
              <Text style={styles.modalApply}>적용</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={[styles.clearBtn, isDarkMode && styles.btnDarkGrey]} onPress={clearGenres}>
            <Text style={[styles.clearBtnText, isDarkMode && styles.textDark]}>선택 초기화 ({activeGenreCount}개 선택됨)</Text>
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
                    isDarkMode && styles.genreChipDark,
                    state === 'include' && styles.genreChipInclude,
                    state === 'exclude' && styles.genreChipExclude,
                  ]}
                  onPress={() => toggleGenre(genre.value)}
                >
                  <Text style={[
                    styles.genreChipText,
                    isDarkMode && styles.textDark,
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

      {/* 설정 모달 */}
      <Modal visible={showSettingsModal} animationType="fade" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.settingsBox, isDarkMode && styles.settingsBoxDark]}>
            <Text style={[styles.settingsTitle, isDarkMode && styles.textDark]}>설정</Text>
            
            <View style={styles.settingItem}>
              <Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>다크 모드</Text>
              <TouchableOpacity style={[styles.toggleBtn, isDarkMode && styles.toggleBtnActive]} onPress={toggleDarkMode}>
                <Text style={styles.toggleBtnText}>{isDarkMode ? 'ON' : 'OFF'}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.settingItemVertical}>
              <Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>접속 도메인 변경</Text>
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
          </View>
        </View>
      </Modal>

      {!showChallenge && (
        <View style={{ flex: 1 }}>
          {step === 'auth' && (
            <View style={styles.center}>
              <ActivityIndicator size="large" color="#007AFF" />
              <Text style={[{ marginTop: 12 }, isDarkMode && styles.textDark]}>서버 연결 중 (보안 우회 확인)...</Text>
            </View>
          )}

          {step === 'loading' && (
            <View style={styles.center}>
              <ActivityIndicator size="large" color="#007AFF" />
              <Text style={[{ marginTop: 12 }, isDarkMode && styles.textDark]}>데이터 로딩 중...</Text>
            </View>
          )}

          {/* 뷰어 화면 (개선본) */}
          {step === 'reader' && selectedEpisode && (
            <View style={{ flex: 1, position: 'relative' }}>
              {/* 상단바 */}
              {showReaderUI && (
                <View style={[styles.readerHeaderBar, isDarkMode && styles.readerHeaderBarDark]}>
                  <TouchableOpacity style={styles.backBtn} onPress={() => setStep('episodes')}>
                    <Text style={styles.backText}>← 목록</Text>
                  </TouchableOpacity>
                  <Text numberOfLines={1} style={[styles.readerHeaderTitle, isDarkMode && styles.textDark]}>
                    {selectedEpisode.num} {selectedEpisode.title}
                  </Text>
                </View>
              )}

              {/* 본문 스크롤 영역 */}
              <ScrollView 
                ref={readerScrollRef}
                style={styles.readerScroll} 
                contentContainerStyle={[
                  styles.readerContent, 
                  { paddingTop: showReaderUI ? 70 : 20, paddingBottom: showReaderUI ? 150 : 40 }
                ]}
                onScroll={handleScrollEvent}
                scrollEventThrottle={16} // 스크롤 감지 주기 정밀화
                onContentSizeChange={(w, h) => setContentHeight(h)}
                onLayout={(e) => setScrollViewHeight(e.nativeEvent.layout.height)}
              >
                <TouchableOpacity activeOpacity={1} onPress={() => setShowReaderUI(!showReaderUI)}>
                  <Text style={[styles.readerText, isDarkMode && styles.readerTextDark]}>{readerText}</Text>
                </TouchableOpacity>
              </ScrollView>

              {/* 하단 제어 바 패널 (슬라이더 + 이동버튼 통합 레이아웃) */}
              {showReaderUI && (
                <View style={[styles.bottomControlPanel, isDarkMode && styles.bottomControlPanelDark]}>
                  {/* 💡 자유 스크롤 제어 슬라이더 및 진행률 수치 표기 */}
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

                  {/* 하단 내비게이션 버튼 (이전화 / 다음화) */}
                  <View style={styles.bottomNavRow}> 
                    <TouchableOpacity
                      style={[styles.navButton, !hasPrev && styles.disabledBtn, !hasPrev && isDarkMode && styles.disabledBtnDark]}
                      disabled={!hasPrev}
                      onPress={() => openReader(episodes[currentEpIndex + 1])}
                    >
                      <Text style={[styles.navButtonText, !hasPrev && styles.disabledBtnText]}>이전화</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.navButton, !hasNext && styles.disabledBtn, !hasNext && isDarkMode && styles.disabledBtnDark]}
                      disabled={!hasNext}
                      onPress={() => openReader(episodes[currentEpIndex - 1])}
                    >
                      <Text style={[styles.navButtonText, !hasNext && styles.disabledBtnText]}>다음화</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* 에피소드 목록 화면 */}
          {step === 'episodes' && selectedNovel && (
            <View style={{ flex: 1 }}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('list')}>
                <Text style={styles.backText}>← 소설 목록</Text>
              </TouchableOpacity>
              <ScrollView style={{ flex: 1 }}>
                <View style={[styles.detailHeader, isDarkMode && styles.detailHeaderDark]}>
                  <Text style={[styles.title, isDarkMode && styles.textDark]}>{selectedNovel.title}</Text>
                  <Text style={[styles.authorTag, isDarkMode && styles.textDarkGrey]}>{selectedNovel.author} · {selectedNovel.genre}</Text>
                  {novelDetail && (
                    <View style={[styles.infoBox, isDarkMode && styles.infoBoxDark]}>
                      <Text style={[styles.descriptionText, isDarkMode && styles.textDark]}>{novelDetail.description}</Text>
                      {novelDetail.tags ? <Text style={styles.tagsText}>{novelDetail.tags}</Text> : null}
                    </View>
                  )}
                </View>
                <View style={styles.actionRow}>
                  <TouchableOpacity style={[styles.actionButton, isDarkMode && styles.btnDarkGrey]} onPress={() => openReader(episodes[episodes.length - 1])}>
                    <Text style={[styles.actionButtonText, isDarkMode && styles.textDark]}>1화부터</Text>
                  </TouchableOpacity>
                  {readHistory[selectedNovel.id] && (
                    <TouchableOpacity style={[styles.actionButton, styles.resumeButton]} onPress={() => openReader(readHistory[selectedNovel.id])}>
                      <Text style={styles.resumeButtonText}>이어서 보기 ({readHistory[selectedNovel.id].num})</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {episodes.map((item) => (
                  <TouchableOpacity key={item.id} style={[styles.card, isDarkMode && styles.borderDark]} onPress={() => openReader(item)}>
                    <Text style={[styles.novelTitle, isDarkMode && styles.textDark, readHistory[selectedNovel.id]?.id === item.id && styles.readNovelTitle]}>
                      {item.num} {item.title}
                    </Text>
                    <Text style={[styles.novelAuthor, isDarkMode && styles.textDarkGrey]}>{item.date}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* 소설 탐색 목록 화면 */}
          {step === 'list' && (
            <View style={{ flex: 1 }}>
              <View style={styles.listHeaderRow}>
                <Text style={[styles.listTitle, isDarkMode && styles.textDark]}>📚 NTK 소설</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={[styles.tabContainer, isDarkMode && styles.tabContainerDark]}>
                    <TouchableOpacity
                      style={[styles.tab, novelStatus === 'ongoing-or-hiatus' && styles.tabActive, novelStatus === 'ongoing-or-hiatus' && isDarkMode && styles.tabActiveDark]}
                      onPress={() => switchStatus('ongoing-or-hiatus')}
                    >
                      <Text style={[styles.tabText, novelStatus === 'ongoing-or-hiatus' && styles.tabTextActive]}>연재</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.tab, novelStatus === 'completed' && styles.tabActive, novelStatus === 'completed' && isDarkMode && styles.tabActiveDark]}
                      onPress={() => switchStatus('completed')}
                    >
                      <Text style={[styles.tabText, novelStatus === 'completed' && styles.tabTextActive]}>완결</Text>
                    </TouchableOpacity>
                  </View>
                  
                  <TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => setShowSettingsModal(true)}>
                    <Text style={{ fontSize: 18 }}>⚙️</Text>
                  </TouchableOpacity>
                </View>
              </View>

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

              <TouchableOpacity
                style={[styles.genreFilterBtn, isDarkMode && styles.btnDarkGrey, activeGenreCount > 0 && styles.genreFilterBtnActive]}
                onPress={() => setShowGenreModal(true)}
              >
                <Text style={[styles.genreFilterText, isDarkMode && styles.textDark, activeGenreCount > 0 && styles.genreFilterTextActive]}>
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

              <FlatList
                data={novels}
                keyExtractor={(item, index) => item.id + index}
                renderItem={({ item }) => (
                  <TouchableOpacity style={[styles.card, isDarkMode && styles.borderDark]} onPress={() => fetchEpisodes(item)}>
                    <Text style={[styles.novelTitle, isDarkMode && styles.textDark]}>{item.title}</Text>
                    <Text style={[styles.novelAuthor, isDarkMode && styles.textDarkGrey]}>{item.author} · {item.genre} · {item.episodeCount}화</Text>
                  </TouchableOpacity>
                )}
                ListEmptyComponent={!isMoreLoading ? (
                  <View style={styles.center}>
                    <Text style={{ marginTop: 40, color: '#999' }}>검색 결과가 없습니다.</Text>
                  </View>
                ) : null}
                onEndReached={loadMoreNovels}
                onEndReachedThreshold={0.1}
                ListFooterComponent={isMoreLoading && hasMore ? <ActivityIndicator style={{ margin: 20 }} /> : null}
              />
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
  settingsToggleBtn: { padding: 8, backgroundColor: '#f0f0f0', borderRadius: 50 },

  // 다크모드 전용 스타일
  containerDark: { backgroundColor: '#121212' },
  textDark: { color: '#e0e0e0' },
  textDarkGrey: { color: '#888' },
  borderDark: { borderBottomColor: '#2c2c2c', borderTopColor: '#2c2c2c' },
  btnDarkGrey: { backgroundColor: '#2c2c2c' },
  modalHeaderDark: { borderBottomColor: '#2c2c2c' },
  genreChipDark: { backgroundColor: '#1e1e1e', borderColor: '#333' },
  detailHeaderDark: { backgroundColor: '#1a1a1a', borderBottomColor: '#2c2c2c' },
  infoBoxDark: { backgroundColor: '#222', borderColor: '#333' },
  readerTextDark: { color: '#bbb' },
  disabledBtnDark: { backgroundColor: '#222' },
  tabContainerDark: { backgroundColor: '#222' },
  tabActiveDark: { backgroundColor: '#333' },
  searchInputDark: { backgroundColor: '#222', color: '#fff' },

  // 설정 창 스타일
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  settingsBox: { width: '100%', maxWidth: 340, backgroundColor: '#fff', borderRadius: 12, padding: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 },
  settingsBoxDark: { backgroundColor: '#1e1e1e' },
  settingsTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 20, textAlign: 'center' },
  settingItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  settingItemVertical: { marginBottom: 20 },
  settingLabel: { fontSize: 15, fontWeight: '600', marginBottom: 8 },
  toggleBtn: { paddingVertical: 6, paddingHorizontal: 16, backgroundColor: '#FF3B30', borderRadius: 15 },
  toggleBtnActive: { backgroundColor: '#34C759' },
  toggleBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  domainInput: { backgroundColor: '#f0f0f0', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: '#000' },
  domainInputDark: { backgroundColor: '#2c2c2c', color: '#fff' },
  settingsActionRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  settingsCancelBtn: { flex: 1, paddingVertical: 12, backgroundColor: '#f0f0f0', borderRadius: 8, alignItems: 'center' },
  settingsCancelText: { fontSize: 14, fontWeight: '600', color: '#333' },
  settingsSaveBtn: { flex: 1, paddingVertical: 12, backgroundColor: '#007AFF', borderRadius: 8, alignItems: 'center' },
  settingsSaveText: { fontSize: 14, fontWeight: '600', color: '#fff' },

  // 디버깅 캐시 삭제 버튼 스타일
  clearCacheBtnAction: { width: '100%', paddingVertical: 12, backgroundColor: '#FF9500', borderRadius: 8, alignItems: 'center' },
  clearCacheBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },

  // 뷰어 고도화 탑바 스타일
  readerHeaderBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 60,
    backgroundColor: '#ffffff',
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    zIndex: 10,
    paddingHorizontal: 4,
  },
  readerHeaderBarDark: {
    backgroundColor: '#1a1a1a',
    borderBottomColor: '#2c2c2c',
  },
  readerHeaderTitle: {
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
    marginRight: 16,
    textAlign: 'right',
    color: '#333',
  },

  // 💡 하단 통합 컨트롤 패널 스타일 (슬라이더 영역 + 이동 버튼 통합)
  bottomControlPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#eee',
    zIndex: 10,
    paddingBottom: 16,
  },
  bottomControlPanelDark: {
    backgroundColor: '#1a1a1a',
    borderTopColor: '#2c2c2c',
  },
  sliderWrapper: {
    paddingHorizontal: 20,
    paddingTop: 12,
    alignItems: 'center',
  },
  progressIndicatorText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
    marginBottom: 4,
  },
  readerSlider: {
    width: '100%',
    height: 40,
  },
  bottomNavRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 30,
    marginTop: 4,
  }
})