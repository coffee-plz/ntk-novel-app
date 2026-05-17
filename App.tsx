import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView, Modal, TextInput, Switch } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState, useEffect } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

interface Novel { id: string; title: string; author: string; status: string; episodeCount: number; genre: string; thumbnailUrl: string; platform?: string; }
interface Episode { id: string; num: string; title: string; date: string; href: string; }
interface NovelDetail { description: string; tags: string; thumbnail: string; }
interface HistoryItem { novel: Novel; episode: Episode; readAt: string; }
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

export default function App() {
  const webviewRef = useRef<WebView>(null)
  
  // 핵심 설정 관리
  const [baseUrl, setBaseUrl] = useState('https://sbxh1.com')
  const [isDarkMode, setIsDarkMode] = useState(false)
  const [fontSize, setFontSize] = useState(17)

  // 네비게이션 구조 (타치망가 스타일 5개 탭)
  const [currentTab, setCurrentTab] = useState<'library' | 'updates' | 'browser' | 'history' | 'more'>('browser')
  const [subStep, setSubStep] = useState<'list' | 'loading' | 'episodes' | 'reader'>('list')

  // 데이터 스토어
  const [library, setLibrary] = useState<Novel[]>([])
  const [historyList, setHistoryList] = useState<HistoryItem[]>([])
  const [novels, setNovels] = useState<Novel[]>([])
  const [page, setPage] = useState(1)
  
  // 필터링 상태값
  const [novelStatus, setNovelStatus] = useState('ongoing-or-hiatus') // ongoing-or-hiatus 또는 completed
  const [genreStates, setGenreStates] = useState<Record<string, GenreState>>({})
  const [platformFilter, setPlatformFilter] = useState<'all' | 'user' | 'except_user'>('all')
  const [tagSearch, setTagSearch] = useState('')

  // UI 상태제어
  const [showGenreModal, setShowGenreModal] = useState(false)
  const [isMoreLoading, setIsMoreLoading] = useState(false)
  const [showChallenge, setShowChallenge] = useState(false)
  const [inputDomain, setInputDomain] = useState('https://sbxh1.com')

  // 상세 및 뷰어 데이터
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [novelDetail, setNovelDetail] = useState<NovelDetail | null>(null)
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null)
  const [readerText, setReaderText] = useState('')
  
  const fetchedRef = useRef(false)

  // 앱 구동 시 저장소 데이터 연동
  useEffect(() => {
    (async () => {
      try {
        const savedDomain = await AsyncStorage.getItem('appBaseDomain')
        if (savedDomain) {
          setBaseUrl(savedDomain)
          setInputDomain(savedDomain)
        }
        const savedLibrary = await AsyncStorage.getItem('novelLibrary')
        if (savedLibrary) setLibrary(JSON.parse(savedLibrary))

        const savedHistory = await AsyncStorage.getItem('novelHistoryList')
        if (savedHistory) setHistoryList(JSON.parse(savedHistory))

        const savedDarkMode = await AsyncStorage.getItem('appDarkMode')
        if (savedDarkMode) setIsDarkMode(JSON.parse(savedDarkMode))

        const savedFontSize = await AsyncStorage.getItem('appFontSize')
        if (savedFontSize) setFontSize(Number(savedFontSize))
      } catch (e) { console.log(e) }
    })()
  }, [])

  // 도메인 동적 저장
  const saveDomain = async () => {
    try {
      let formatted = inputDomain.trim()
      if (!formatted.startsWith('http')) formatted = 'https://' + formatted
      setBaseUrl(formatted)
      await AsyncStorage.setItem('appBaseDomain', formatted)
      alert('도메인이 성공적으로 변경되었습니다.')
      reloadNovels(novelStatus, genreStates)
    } catch (e) { console.log(e) }
  }

  // URL 쿼리 조합 빌더 (요청사양 반영)
  const buildSearchUrl = (pageNumber: number, status: string, genres: Record<string, GenreState>) => {
    let endpoint = status === 'completed' ? '/api/novel-list?status=completed' : '/api/novel-list?status=ongoing-or-hiatus'
    
    // 1. 장르 조합
    const genreParts: string[] = []
    Object.entries(genres).forEach(([value, state]) => {
      if (state === 'include') genreParts.push(value)
      else if (state === 'exclude') genreParts.push(`-${value}`)
    })
    if (genreParts.length > 0) endpoint += `&g=${encodeURIComponent(genreParts.join(','))}`

    // 2. 플랫폼 조합
    if (platformFilter === 'user') endpoint += `&p=user`
    else if (platformFilter === 'except_user') endpoint += `&p=-user`

    // 3. 태그 조합
    if (tagSearch.trim().length > 0) {
      endpoint += `&t=${encodeURIComponent(tagSearch.trim())}`
    }

    endpoint += `&page=${pageNumber}&pageSize=20&withTotal=1`
    return endpoint
  }

  const makeFetchNovelsJS = (pageNumber: number, status: string, genres: Record<string, GenreState>) => {
    const url = buildSearchUrl(pageNumber, status, genres)
    return `
    (function() {
      fetch('${url}', { headers: { 'Accept': 'application/json' } })
      .then(r => r.json())
      .then(data => {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'novels', data: data, page: ${pageNumber}, status: '${status}'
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

  const reloadNovels = (status: string, states: Record<string, GenreState>) => {
    setNovels([])
    setPage(1)
    setSubStep('loading')
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, status, states))
  }

  const toggleLibrary = async (novel: Novel) => {
    let newLib = [...library]
    const isExist = library.some(item => item.id === novel.id)
    if (isExist) {
      newLib = library.filter(item => item.id !== novel.id)
    } else {
      newLib.push(novel)
    }
    setLibrary(newLib)
    await AsyncStorage.setItem('novelLibrary', JSON.stringify(newLib))
  }

  const saveHistory = async (novel: Novel, episode: Episode) => {
    const newItem: HistoryItem = { novel, episode, readAt: new Date().toLocaleDateString() }
    const filtered = historyList.filter(h => h.novel.id !== novel.id)
    const newHistory = [newItem, ...filtered]
    setHistoryList(newHistory)
    await AsyncStorage.setItem('novelHistoryList', JSON.stringify(newHistory))
  }

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'novels') {
        if (msg.page === 1) setNovels(msg.data.novels || [])
        else setNovels(prev => [...prev, ...(msg.data.novels || [])])
        setPage(msg.page)
        setIsMoreLoading(false)
        setSubStep('list')
      } else if (msg.type === 'episodes') {
        setEpisodes(msg.data.items)
        setNovelDetail(msg.data.info)
        setSubStep('episodes')
      } else if (msg.type === 'reader') {
        setReaderText(msg.text)
        setSubStep('reader')
      } else if (msg.type === 'error') {
        setIsMoreLoading(false)
        if (subStep === 'loading') setSubStep('list')
      }
    } catch (e) { console.log(e) }
  }

  const onNavigationStateChange = (navState: any) => {
    const isChallenge = navState.title?.includes('Just a moment') || navState.url.includes('challenges.cloudflare.com');
    setShowChallenge(isChallenge)
    
    if (!fetchedRef.current && navState.title && !isChallenge && navState.url.includes(baseUrl.replace('https://',''))) {
      fetchedRef.current = true
      webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, novelStatus, genreStates))
    }

    if (!isChallenge && navState.url.includes('/novel/') && navState.url.split('/').length > 5) {
      webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS);
    }
  }

  const openReader = (episode: Episode) => {
    if (selectedNovel) saveHistory(selectedNovel, episode)
    setSelectedEpisode(episode)
    setSubStep('loading')
    setReaderText('')
    const targetUrl = episode.href.startsWith('http') ? episode.href : `${baseUrl}${episode.href}`
    webviewRef.current?.injectJavaScript(`window.location.href = "${targetUrl}";`)
  }

  const themeStyles = isDarkMode ? darkTheme : lightTheme;

  return (
    <SafeAreaView style={[styles.container, themeStyles.bg]}>
      <StatusBar style={isDarkMode ? "light" : "dark"} />

      {/* Cloudflare 통과용 히든 웹뷰 공간 */}
      <View style={showChallenge ? styles.webviewVisible : styles.webviewHidden}>
        <WebView
          ref={webviewRef}
          source={{ uri: `${baseUrl}/novel` }}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          sharedCookiesEnabled={true}
          thirdPartyCookiesEnabled={true}
          userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
          onNavigationStateChange={onNavigationStateChange}
          onMessage={onMessage}
          injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT}
        />
      </View>

      {/* 탭 본문 영역 */}
      {!showChallenge && (
        <View style={styles.mainContent}>
          
          {/* [1] 브라우저(탐색) 탭 */}
          {currentTab === 'browser' && (
            <View style={styles.container}>
              {subStep === 'list' && (
                <View style={styles.container}>
                  <View style={styles.headerRow}>
                    <Text style={[styles.listTitle, themeStyles.text]}>🌐 브라우저 탐색</Text>
                    {/* 정렬 전환 탭 */}
                    <View style={styles.tabContainer}>
                      <TouchableOpacity style={[styles.tab, novelStatus === 'ongoing-or-hiatus' && styles.tabActive]} onPress={() => { setNovelStatus('ongoing-or-hiatus'); reloadNovels('ongoing-or-hiatus', genreStates); }}>
                        <Text style={styles.tabText}>연재</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.tab, novelStatus === 'completed' && styles.tabActive]} onPress={() => { setNovelStatus('completed'); reloadNovels('completed', genreStates); }}>
                        <Text style={styles.tabText}>완결</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* 세부 고급 필터 바 */}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar}>
                    <TouchableOpacity style={styles.filterChip} onPress={() => setShowGenreModal(true)}>
                      <Text style={styles.filterChipText}>🏷 장르 필터 ({Object.keys(genreStates).length})</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.filterChip} onPress={() => {
                      const next = platformFilter === 'all' ? 'user' : platformFilter === 'user' ? 'except_user' : 'all';
                      setPlatformFilter(next);
                    }}>
                      <Text style={styles.filterChipText}>💻 플랫폼: {platformFilter === 'all' ? '전체' : platformFilter === 'user' ? '유저등록' : '유저제외'}</Text>
                    </TouchableOpacity>
                  </ScrollView>

                  {/* 태그 검색창 */}
                  <View style={styles.searchRow}>
                    <TextInput 
                      style={[styles.searchInput, { color: themeStyles.text.color, borderColor: isDarkMode ? '#444' : '#ccc' }]}
                      placeholder="제외 하려면 앞에 - 기입 (예: 하렘, -TS)"
                      placeholderTextColor="#999"
                      value={tagSearch}
                      onChangeText={setTagSearch}
                    />
                    <TouchableOpacity style={styles.searchBtn} onPress={() => reloadNovels(novelStatus, genreStates)}>
                      <Text style={{ color: '#fff', fontWeight: 'bold' }}>검색</Text>
                    </TouchableOpacity>
                  </View>

                  {/* 결과 목록 리스트 */}
                  <FlatList
                    data={novels}
                    keyExtractor={(item, index) => item.id + index}
                    renderItem={({ item }) => (
                      <TouchableOpacity style={[styles.card, { borderBottomColor: isDarkMode ? '#333' : '#eee' }]} onPress={() => { setSelectedNovel(item); setSubStep('loading'); webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(item.id)) }}>
                        <Text style={[styles.novelTitle, themeStyles.text]}>{item.title}</Text>
                        <Text style={styles.novelAuthor}>{item.author} · {item.genre} · {item.episodeCount}화</Text>
                      </TouchableOpacity>
                    )}
                    onEndReached={() => { if (!isMoreLoading) { setIsMoreLoading(true); webviewRef.current?.injectJavaScript(makeFetchNovelsJS(page + 1, novelStatus, genreStates)) } }}
                    onEndReachedThreshold={0.4}
                    ListFooterComponent={isMoreLoading ? <ActivityIndicator style={{ margin: 20 }} /> : null}
                  />
                </View>
              )}

              {/* 작품 상세 (회차 목록) 에피소드 스텝 */}
              {subStep === 'episodes' && selectedNovel && (
                <View style={styles.container}>
                  <TouchableOpacity style={styles.backBtn} onPress={() => setSubStep('list')}>
                    <Text style={styles.backText}>← 탐색 목록으로 돌아가기</Text>
                  </TouchableOpacity>
                  <ScrollView>
                    <View style={[styles.detailHeader, { backgroundColor: isDarkMode ? '#1e1e1e' : '#f9f9f9' }]}>
                      <Text style={[styles.title, themeStyles.text]}>{selectedNovel.title}</Text>
                      <Text style={styles.authorTag}>{selectedNovel.author} · {selectedNovel.genre}</Text>
                      
                      <TouchableOpacity style={[styles.favBtn, library.some(i => i.id === selectedNovel.id) && styles.favBtnActive]} onPress={() => toggleLibrary(selectedNovel)}>
                        <Text style={{ color: '#fff', fontWeight: 'bold' }}>
                          {library.some(i => i.id === selectedNovel.id) ? '🌟 즐겨찾기 해제' : '⭐ 라이브러리에 추가'}
                        </Text>
                      </TouchableOpacity>

                      {novelDetail && (
                        <View style={[styles.infoBox, { borderColor: isDarkMode ? '#444' : '#eee', backgroundColor: themeStyles.bg.backgroundColor }]}>
                          <Text style={[styles.descriptionText, { color: isDarkMode ? '#aaa' : '#444' }]}>{novelDetail.description}</Text>
                          {novelDetail.tags ? <Text style={styles.tagsText}>{novelDetail.tags}</Text> : null}
                        </View>
                      )}
                    </View>
                    
                    {episodes.map((item) => (
                      <TouchableOpacity key={item.id} style={[styles.card, { borderBottomColor: isDarkMode ? '#333' : '#eee' }]} onPress={() => openReader(item)}>
                        <Text style={[styles.novelTitle, themeStyles.text]}>{item.num} {item.title}</Text>
                        <Text style={styles.novelAuthor}>{item.date}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* 독서 뷰어 스텝 */}
              {subStep === 'reader' && selectedEpisode && (
                <View style={styles.container}>
                  <TouchableOpacity style={styles.backBtn} onPress={() => setSubStep('episodes')}>
                    <Text style={styles.backText}>← 회차 목록</Text>
                  </TouchableOpacity>
                  <ScrollView style={styles.readerScroll} contentContainerStyle={styles.readerContent}>
                    <Text style={[styles.readerText, { fontSize: fontSize, color: isDarkMode ? '#ddd' : '#222' }]}>{readerText}</Text>
                  </ScrollView>
                </View>
              )}

              {subStep === 'loading' && (
                <View style={styles.center}>
                  <ActivityIndicator size="large" color="#007AFF" />
                  <Text style={[{ marginTop: 12 }, themeStyles.text]}>소설 정보를 파싱하는 중입니다...</Text>
                </View>
              )}
            </View>
          )}

          {/* [2] 라이브러리 탭 (즐겨찾기 보관함) */}
          {currentTab === 'library' && (
            <View style={styles.container}>
              <Text style={[styles.listTitle, themeStyles.text]}>📚 내 라이브러리</Text>
              {library.length === 0 ? (
                <View style={styles.center}><Text style={themeStyles.text}>즐겨찾기한 소설이 여기에 표시됩니다.</Text></View>
              ) : (
                <FlatList
                  data={library}
                  keyExtractor={(item) => item.id}
                  renderItem={({ item }) => (
                    <TouchableOpacity style={styles.card} onPress={() => { setSelectedNovel(item); setCurrentTab('browser'); setSubStep('loading'); webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(item.id)) }}>
                      <Text style={[styles.novelTitle, themeStyles.text]}>{item.title}</Text>
                      <Text style={styles.novelAuthor}>{item.author} · {item.genre}</Text>
                    </TouchableOpacity>
                  )}
                />
              )}
            </View>
          )}

          {/* [3] 업데이트 탭 */}
          {currentTab === 'updates' && (
            <View style={styles.container}>
              <Text style={[styles.listTitle, themeStyles.text]}>📅 최근 업데이트</Text>
              <View style={styles.center}><Text style={themeStyles.text}>해당 도메인의 최신 연재 타임라인 데이터를 스트리밍합니다.</Text></View>
            </View>
          )}

          {/* [4] 히스토리 탭 (기록) */}
          {currentTab === 'history' && (
            <View style={styles.container}>
              <Text style={[styles.listTitle, themeStyles.text]}>⏱ 정주행 기록</Text>
              {historyList.length === 0 ? (
                <View style={styles.center}><Text style={themeStyles.text}>최근에 감상한 이어보기 목록이 비어있습니다.</Text></View>
              ) : (
                <FlatList
                  data={historyList}
                  keyExtractor={(item, index) => item.novel.id + index}
                  renderItem={({ item }) => (
                    <TouchableOpacity style={styles.card} onPress={() => { setSelectedNovel(item.novel); setCurrentTab('browser'); openReader(item.episode); }}>
                      <Text style={[styles.novelTitle, themeStyles.text]}>{item.novel.title}</Text>
                      <Text style={{ color: '#007AFF', fontSize: 13, marginTop: 2 }}>이어서 보기: {item.episode.num} ({item.readAt})</Text>
                    </TouchableOpacity>
                  )}
                />
              )}
            </View>
          )}

          {/* [5] 모어 탭 (설정 및 도메인 교체공간) */}
          {currentTab === 'more' && (
            <ScrollView style={styles.container} contentContainerStyle={{ padding: 16 }}>
              <Text style={[styles.listTitle, themeStyles.text]}>⚙️ 설정 및 모어</Text>
              
              <View style={[styles.configBox, { backgroundColor: isDarkMode ? '#222' : '#f0f0f0' }]}>
                <Text style={[styles.configLabel, themeStyles.text]}>🔗 연재처 도메인 변경 자동 우회</Text>
                <TextInput 
                  style={[styles.domainInput, { color: themeStyles.text.color, backgroundColor: isDarkMode ? '#333' : '#fff' }]}
                  value={inputDomain}
                  onChangeText={setInputDomain}
                  placeholder="https://sbxh1.com"
                />
                <TouchableOpacity style={styles.saveBtn} onPress={saveDomain}>
                  <Text style={{ color: '#fff', fontWeight: 'bold' }}>연결 엔드포인트 도메인 갱신</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.settingRow}>
                <Text style={themeStyles.text}>🌙 다크 모드 활성화</Text>
                <Switch value={isDarkMode} onValueChange={async (val) => { setIsDarkMode(val); await AsyncStorage.setItem('appDarkMode', JSON.stringify(val)); }} />
              </View>

              <View style={styles.settingRow}>
                <Text style={themeStyles.text}>🔠 뷰어 본문 글자 크기 ({fontSize}px)</Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity style={styles.sizeBtn} onPress={async () => { const s = fontSize - 1; setFontSize(s); await AsyncStorage.setItem('appFontSize', String(s)); }}><Text style={themeStyles.text}>-</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.sizeBtn} onPress={async () => { const s = fontSize + 1; setFontSize(s); await AsyncStorage.setItem('appFontSize', String(s)); }}><Text style={themeStyles.text}>+</Text></TouchableOpacity>
                </View>
              </View>
            </ScrollView>
          )}

        </View>
      )}

      {/* 타치망가 스타일 공통 하단 탭 내비게이션 바 */}
      <View style={[styles.bottomTabBar, { borderTopColor: isDarkMode ? '#333' : '#ddd', backgroundColor: isDarkMode ? '#111' : '#fff' }]}>
        {(['library', 'updates', 'browser', 'history', 'more'] as const).map((tab) => (
          <TouchableOpacity key={tab} style={styles.tabBarItem} onPress={() => setCurrentTab(tab)}>
            <Text style={{ fontSize: 11, fontWeight: 'bold', color: currentTab === tab ? '#007AFF' : '#888' }}>
              {tab === 'library' ? '라이브러리' : tab === 'updates' ? '업데이트' : tab === 'browser' ? '브라우저' : tab === 'history' ? '기록' : '설정'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* 장르 선택 다중 토글 구조 모달 */}
      <Modal visible={showGenreModal} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={[styles.container, themeStyles.bg]}>
          <View style={[styles.modalHeader, { borderBottomColor: isDarkMode ? '#333' : '#eee' }]}>
            <TouchableOpacity onPress={() => setShowGenreModal(false)}><Text style={{ color: '#888' }}>취소</Text></TouchableOpacity>
            <Text style={[styles.modalTitle, themeStyles.text]}>필터 장르 지정</Text>
            <TouchableOpacity onPress={() => { setShowGenreModal(false); reloadNovels(novelStatus, genreStates); }}><Text style={{ color: '#007AFF', fontWeight: 'bold' }}>적용</Text></TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.genreGrid}>
            {GENRES.map(genre => {
              const state = genreStates[genre.value] || 'none'
              return (
                <TouchableOpacity key={genre.value} style={[styles.genreChip, state === 'include' && styles.genreChipInclude, state === 'exclude' && styles.genreChipExclude]} onPress={() => {
                  setGenreStates(prev => {
                    const current = prev[genre.value] || 'none';
                    const next: GenreState = current === 'none' ? 'include' : current === 'include' ? 'exclude' : 'none';
                    const updated = { ...prev, [genre.value]: next };
                    if (next === 'none') delete updated[genre.value];
                    return updated;
                  });
                }}>
                  <Text style={{ color: state === 'none' ? themeStyles.text.color : '#fff' }}>
                    {state === 'include' ? '✓ ' : state === 'exclude' ? '✕ ' : ''}{genre.label}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  )
}

const lightTheme = StyleSheet.create({ bg: { backgroundColor: '#fff' }, text: { color: '#000' } })
const darkTheme = StyleSheet.create({ bg: { backgroundColor: '#121212' }, text: { color: '#ffffff' } })

const styles = StyleSheet.create({
  container: { flex: 1 },
  mainContent: { flex: 1, paddingBottom: 60 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  webviewVisible: { ...StyleSheet.absoluteFillObject, zIndex: 9999, backgroundColor: '#fff' },
  webviewHidden: { width: 0, height: 0, position: 'absolute', opacity: 0 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: 16 },
  listTitle: { fontSize: 20, fontWeight: 'bold', margin: 16 },
  tabContainer: { flexDirection: 'row', backgroundColor: '#f0f0f0', borderRadius: 15, padding: 2 },
  tab: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 13 },
  tabActive: { backgroundColor: '#fff' },
  tabText: { fontSize: 12, color: '#333', fontWeight: 'bold' },
  filterBar: { flexDirection: 'row', paddingHorizontal: 16, marginBottom: 8, flexGrow: 0 },
  filterChip: { backgroundColor: '#007AFF', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 15, marginRight: 8 },
  filterChipText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  searchRow: { flexDirection: 'row', paddingHorizontal: 16, gap: 8, marginBottom: 10 },
  searchInput: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, height: 40 },
  searchBtn: { backgroundColor: '#007AFF', width: 60, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  card: { padding: 16, borderBottomWidth: 1 },
  novelTitle: { fontSize: 15, fontWeight: 'bold' },
  novelAuthor: { fontSize: 13, color: '#777', marginTop: 4 },
  backBtn: { padding: 16 },
  backText: { fontSize: 15, color: '#007AFF', fontWeight: 'bold' },
  detailHeader: { padding: 16, borderBottomWidth: 1 },
  title: { fontSize: 20, fontWeight: 'bold' },
  authorTag: { fontSize: 14, color: '#666', marginTop: 4 },
  favBtn: { backgroundColor: '#FF9500', padding: 10, borderRadius: 8, alignItems: 'center', marginVertical: 10 },
  favBtnActive: { backgroundColor: '#FF3B30', // 즐겨찾기 해제 상태일 때 보여줄 배경색 (예: 빨간색 또는 다른 색상)
  },
  infoBox: { padding: 12, borderRadius: 8, borderWidth: 1, marginTop: 8 },
  descriptionText: { fontSize: 13, lineHeight: 18 },
  tagsText: { fontSize: 12, color: '#007AFF', marginTop: 8, fontWeight: '600' },
  readerScroll: { flex: 1 },
  readerContent: { padding: 20, paddingBottom: 80 },
  readerText: { lineHeight: 28 },
  bottomTabBar: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 60, flexDirection: 'row', borderTopWidth: 1, justifyContent: 'space-around', alignItems: 'center' },
  tabBarItem: { alignItems: 'center', justifyContent: 'center', flex: 1, height: '100%' },
  configBox: { margin: 16, padding: 16, borderRadius: 8 },
  configLabel: { fontSize: 14, fontWeight: 'bold', marginBottom: 8 },
  domainInput: { height: 40, borderRadius: 6, borderWidth: 1, paddingHorizontal: 10, marginBottom: 10, borderColor: '#ccc' },
  saveBtn: { backgroundColor: '#34C759', padding: 12, borderRadius: 6, alignItems: 'center' },
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee' },
  sizeBtn: { paddingHorizontal: 16, paddingVertical: 6, backgroundColor: '#8e8e93', borderRadius: 4 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1 },
  modalTitle: { fontSize: 16, fontWeight: 'bold' },
  genreGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 16, gap: 8 },
  genreChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#f0f0f0' },
  genreChipInclude: { backgroundColor: '#007AFF' },
  genreChipExclude: { backgroundColor: '#FF3B30' },
})