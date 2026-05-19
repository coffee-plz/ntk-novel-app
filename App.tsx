import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView, Modal, TextInput, Alert, Dimensions, Linking, AppState, AppStateStatus } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState, useEffect } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import Slider from '@react-native-community/slider'

const { width, height } = Dimensions.get('window');

interface Novel { id: string; title: string; author: string; status: string; episodeCount: number; genre: string; thumbnailUrl: string; }
interface Episode { id: string; num: string; title: string; date: string; href: string; }
interface NovelDetail { description: string; tags: string; thumbnail: string; }
type FilterState = 'none' | 'include' | 'exclude'

const FILTER_DATA = {
  genres: [
    { label: '판타지', value: 'fantasy' }, { label: '무협', value: 'wuxia' }, { label: '현대', value: 'modern' },
    { label: '성인(19)', value: 'adult19' }, { label: 'BL', value: 'bl' }, { label: '로맨스판타지', value: 'romance_fantasy' },
    { label: '로맨스', value: 'romance' }, { label: '라이트노벨', value: 'light_novel' }, { label: '기타 장르', value: 'etc' }
  ],
  platforms: [
    { label: '사용자', value: 'user' }, { label: '노벨피아', value: 'novelpia' }, { label: '북토끼', value: 'booktoki' },
    { label: '카카오페이지', value: 'kakaopage' }, { label: '문피아', value: 'munpia' }, { label: '조아라', value: 'joara' },
    { label: '시리즈', value: 'series' }, { label: '리디북스', value: 'ridi' }, { label: '기타 플랫폼', value: 'etc' }
  ],
  tags: [
    { label: '하렘', value: '하렘' }, { label: '현대판타지', value: '현대판타지' }, { label: 'TS', value: 'TS' },
    { label: '집착', value: '집착' }, { label: '일상', value: '일상' }, { label: '먼치킨', value: '먼치킨' },
    { label: '순애', value: '순애' }, { label: '아카데미', value: '아카데미' }, { label: '착각', value: '착각' },
    { label: '빙의', value: '빙의' }, { label: '중세', value: '중세' }, { label: '성장', value: '성장' },
    { label: '피폐', value: '피폐' }, { label: '전생', value: '전생' }, { label: '후회', value: '후회' },
    { label: '남성향', value: '남성향' }, { label: '조교', value: '조교' }, { label: '백합', value: '백합' },
    { label: '코미디', value: '코미디' }, { label: '헌터', value: '헌터' }, { label: '인터넷방송', value: '인터넷방송' },
    { label: '이세계', value: '이세계' }, { label: '게임', value: '게임' }, { label: '얀데레', value: '얀데레' },
    { label: '회귀', value: '회귀' }, { label: '드라마', value: '드라마' }, { label: '약피폐', value: '약피폐' },
    { label: 'SF', value: 'SF' }, { label: '남녀역전', value: '남녀역전' }, { label: 'NTL', value: 'NTL' },
    { label: '퓨전', value: '퓨전' }, { label: '아포칼립스', value: '아포칼립스' }, { label: '떡타지', value: '떡타지' },
    { label: '환생', value: '환생' }, { label: '근친', value: '근친' }, { label: '복수', value: '복수' },
    { label: '상태창', value: '상태창' }, { label: '능욕', value: '능욕' }, { label: 'NTR', value: 'NTR' },
    { label: '최면', value: '최면' }, { label: '모험', value: '모험' }, { label: '힐링', value: '힐링' },
    { label: '써줘용', value: '써줘용' }, { label: '구원', value: '구원' }, { label: '대체역사', value: '대체역사' },
    { label: '인외', value: '인외' }, { label: '기타', value: '기타' }, { label: '스포츠', value: '스포츠' },
    { label: '러브코미디', value: '러브코미디' }, { label: 'SM', value: 'SM' }, { label: '생존', value: '생존' },
    { label: '노맨스', value: '노맨스' }, { label: '다크판타지', value: '다크판타지' }, { label: '히어로', value: '히어로' },
    { label: '여주인공', value: '여주인공' }, { label: '마법소녀', value: '마법소녀' }, { label: '갤러리', value: '갤러리' },
    { label: '천재', value: '천재' }, { label: '전쟁', value: '전쟁' }, { label: '역키잡', value: '역키잡' },
    { label: '용사', value: '용사' }, { label: '캣파이트', value: '캣파이트' }, { label: '세뇌', value: '세뇌' },
    { label: '시스템', value: '시스템' }, { label: '타락', value: '타락' }, { label: '암타', value: '암타' },
    { label: '나데나데', value: '나데나데' }, { label: '성장형먼치킨', value: '성장형먼치킨' }, { label: '암컷타락', value: '암컷타락' },
    { label: '빌런', value: '빌런' }, { label: '영지', value: '영지' }, { label: '던전', value: '던전' },
    { label: '좀비', value: '좀비' }, { label: '노예', value: '노예' }, { label: '상식개변', value: '상식개변' },
    { label: '유부녀', value: '유부녀' }, { label: '커뮤니티', value: '커뮤니티' }, { label: '마법', value: '마법' },
    { label: '버튜버', value: '버튜버' }, { label: '이종족', value: '이종족' }
  ]
}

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

const buildFilterParams = (
  genreStates: Record<string, FilterState>,
  platformStates: Record<string, FilterState>,
  tagStates: Record<string, FilterState>
): string => {
  const formatLayer = (states: Record<string, FilterState>) => {
    const parts: string[] = []
    Object.entries(states).forEach(([value, state]) => {
      if (state === 'include') parts.push(value)
      else if (state === 'exclude') parts.push(`-${value}`)
    })
    return parts.length > 0 ? encodeURIComponent(parts.join(',')) : ''
  }

  const gParam = formatLayer(genreStates)
  const pParam = formatLayer(platformStates)
  const tParam = formatLayer(tagStates)

  let queryStr = ''
  if (gParam) queryStr += `&g=${gParam}`
  if (pParam) queryStr += `&p=${pParam}`
  if (tParam) queryStr += `&t=${tParam}`
  return queryStr
}

const makeFetchNovelsJS = (
  page: number, 
  status: string, 
  genreStates: Record<string, FilterState>, 
  platformStates: Record<string, FilterState>, 
  tagStates: Record<string, FilterState>, 
  search: string = ''
) => {
  const filterParams = buildFilterParams(genreStates, platformStates, tagStates)
  const searchParam = search ? `&q=${encodeURIComponent(search)}` : ''
  const url = `/api/novel-list?status=${status}${filterParams}${searchParam}&page=${page}&pageSize=20&withTotal=1`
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

  // 💡 수동 사파리 터치를 위해 'auth' 상태를 첫 관문으로 유지합니다.
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [showChallenge, setShowChallenge] = useState(false)
  const [novels, setNovels] = useState<Novel[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [novelStatus, setNovelStatus] = useState('favorites') 
  
  const [genreStates, setGenreStates] = useState<Record<string, FilterState>>({})
  const [platformStates, setPlatformStates] = useState<Record<string, FilterState>>({})
  const [tagStates, setTagStates] = useState<Record<string, FilterState>>({})
  
  const [filterModalTab, setFilterModalTab] = useState<'genres' | 'platforms' | 'tags'>('genres')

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
  const [favorites, setFavorites] = useState<Novel[]>([])

  const fetchedRef = useRef(false)
  const [clearCacheKey, setClearCacheKey] = useState(0)

  const [showReaderUI, setShowReaderUI] = useState(true)
  const [contentHeight, setContentHeight] = useState(0)
  const [scrollViewHeight, setScrollViewHeight] = useState(0)
  const [scrollProgress, setScrollProgress] = useState(0) 
  const isSliderMoving = useRef(false) 

  const [readerFontSize, setReaderFontSize] = useState(17)

  // 💡 [추가] 외부 사파리로 이동 후 앱 복귀 감지를 위한 AppState 레퍼런스 및 동기화 상태값
  const appStateRef = useRef<AppStateStatus>(AppState.currentState)
  const [isSyncing, setIsSyncing] = useState<boolean>(false)
  const [targetUrl, setTargetUrl] = useState<string>('')
  const [webViewCustomUA, setWebViewCustomUA] = useState<string>('')

  // 💡 [추가] 타겟 주소 결합 동적 관리
  useEffect(() => {
    if (baseDomain) {
      setTargetUrl(`${baseDomain}/novel`)
    }
  }, [baseDomain])

  // 💡 [추가] Cloudflare에 걸리지 않도록 iOS 순정 사파리 18 버전 기반 무적의 위장 UA 주입
  useEffect(() => {
    const fallbackUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1"
    setWebViewCustomUA(fallbackUA)
  }, [])

  // 💡 [추가 핵심 엔진] 사파리 인증 유도 후 유저가 앱으로 다시 복귀하는 타이밍 리스닝
  useEffect(() => {
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      if (
        (appStateRef.current === 'inactive' || appStateRef.current === 'background') &&
        nextAppState === 'active'
      ) {
        // 인증 전 상태이며 도메인이 잡혀있을 때 복귀했다면 즉시 쿠키 주입 동기화 실행
        if (step === 'auth' && baseDomain) {
          console.log("아이폰 순정 사파리로부터 앱 복귀를 감지하여 세션 상속을 시작합니다.");
          triggerCookieSync();
        }
      }
      appStateRef.current = nextAppState;
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, [baseDomain, step])

  // 🔒 [추가] 무조건 유저가 직접 버튼을 터치해야만 진짜 외부 정품 사파리를 강제 팝업하는 핸들러
  const handleOpenExternalSafari = async () => {
    const startUrl = `${baseDomain}/novel`;
    try {
      const supported = await Linking.canOpenURL(startUrl);
      if (supported) {
        // 인앱 팝업이 아닌, 앱 자체를 이탈해 iOS 기본 사파리 브라우저 앱을 띄웁니다.
        await Linking.openURL(startUrl);
      } else {
        Alert.alert("에러", "사파리 앱을 열 수 없는 도메인 형식입니다.");
      }
    } catch (error) {
      console.error("외부 브라우저 기동 실패:", error);
    }
  };

  // 🔒 [추가] 사파리 쿠키가 리액트 네이티브 웹뷰 내부 저장소로 흘러들어오게 마법을 부리는 리프레시 트리거
  const triggerCookieSync = () => {
    setIsSyncing(true);
    
    // 외부 브라우저가 승인받은 세션을 낚아채 정착시키기 위해 주소 뒤에 유니크 타임스탬프 쿼리 바인딩
    setTargetUrl(`${baseDomain}/novel?cf_sync=${Date.now()}`);
    
    // 시스템 쿠키 공유 저장소에 동기화가 안전하게 완료될 수 있도록 0.6초간 버퍼 로딩 부여
    setTimeout(() => {
      setIsSyncing(false);
      // 복귀했으므로 웹뷰 장막 뒤의 기존 리스트 스텝으로 전면 전환
      if (novelStatus !== 'favorites') {
        setStep('loading');
        webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery));
      } else {
        setStep('list');
      }
    }, 600);
  };

  const saveReadingPosition = async (yOffset: number) => {
    if (!selectedNovel || !selectedEpisode) return;
    const storageKey = `SAVED_POS_${selectedNovel.id}_${selectedEpisode.id}`;
    try {
      await AsyncStorage.setItem(storageKey, String(yOffset));
    } catch (e) { console.log(e); }
  };

  const loadReadingPosition = async () => {
    if (!selectedNovel || !selectedEpisode) return;
    const storageKey = `SAVED_POS_${selectedNovel.id}_${selectedEpisode.id}`;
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
        const savedHistory = await AsyncStorage.getItem('novelReadHistory')
        if (savedHistory) setReadHistory(JSON.parse(savedHistory))

        const savedDarkMode = await AsyncStorage.getItem('isDarkMode')
        if (savedDarkMode) setIsDarkMode(JSON.parse(savedDarkMode))

        const savedFontSize = await AsyncStorage.getItem('readerFontSize')
        if (savedFontSize) setReaderFontSize(Number(savedFontSize))

        const savedDomain = await AsyncStorage.getItem('baseDomain')
        if (savedDomain) {
          setBaseDomain(savedDomain)
          setInputDomain(savedDomain)
        }

        const savedFavorites = await AsyncStorage.getItem('novelFavorites')
        if (savedFavorites) setFavorites(JSON.parse(savedFavorites))
      } catch (e) { console.log(e) }
    })()
  }, [])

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
    search: string
  ) => {
    if (status === 'favorites') {
      setStep('list')
      return
    }
    setNovels([])
    setPage(1)
    setHasMore(true)
    setStep('loading')
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, status, gStates, pStates, tStates, search))
  }

  const switchStatus = (status: string) => {
    if (status === novelStatus) return
    setNovelStatus(status)
    reloadNovels(status, genreStates, platformStates, tagStates, appliedSearchQuery)
  }

  const toggleFavorite = async (novel: Novel) => {
    try {
      const isFav = favorites.some(fav => fav.id === novel.id)
      let updatedFavorites: Novel[] = []
      
      if (isFav) {
        updatedFavorites = favorites.filter(fav => fav.id !== novel.id)
      } else {
        updatedFavorites = [...favorites, novel]
      }
      
      setFavorites(updatedFavorites)
      await AsyncStorage.setItem('novelFavorites', JSON.stringify(updatedFavorites))
    } catch (e) { console.log(e) }
  }

  const handleSearch = () => {
    const targetStatus = novelStatus === 'favorites' ? 'ongoing-or-hiatus' : novelStatus
    setNovelStatus(targetStatus)
    setAppliedSearchQuery(searchQuery)
    reloadNovels(targetStatus, genreStates, platformStates, tagStates, searchQuery)
  }

  const clearSearch = () => {
    setSearchQuery('')
    setAppliedSearchQuery('')
    reloadNovels(novelStatus, genreStates, platformStates, tagStates, '')
  }

  const toggleFilterItem = (tab: 'genres' | 'platforms' | 'tags', value: string) => {
    const setter = tab === 'genres' ? setGenreStates : tab === 'platforms' ? setPlatformStates : setTagStates
    setter(prev => {
      const current = prev[value] || 'none'
      const next: FilterState = current === 'none' ? 'include' : current === 'include' ? 'exclude' : 'none'
      const newStates = { ...prev, [value]: next }
      if (next === 'none') delete newStates[value]
      return newStates
    })
  }

  const applyFilters = () => {
    setShowGenreModal(false)
    const targetStatus = novelStatus === 'favorites' ? 'ongoing-or-hiatus' : novelStatus
    setNovelStatus(targetStatus)
    reloadNovels(targetStatus, genreStates, platformStates, tagStates, appliedSearchQuery)
  }

  const clearAllFilters = () => {
    setGenreStates({})
    setPlatformStates({})
    setTagStates({})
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
    reloadNovels(novelStatus, nextGenres, nextPlatforms, nextTags, appliedSearchQuery)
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

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'novels') {
        const newNovels = msg.data.novels || []
        if (newNovels.length < 20) setHasMore(false)
        else setHasMore(true)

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
        setScrollProgress(0) 
        setStep('reader')
      } else if (msg.type === 'error') {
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
      if (novelStatus !== 'favorites') {
        webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery))
      } else {
        setStep('list')
      }
    }

    if (!isChallenge && navState.url.includes('/novel/') && navState.url.split('/').length > 5) {
      webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS);
    }
  }

  const loadMoreNovels = () => {
    if (novelStatus === 'favorites' || isMoreLoading || !hasMore || step !== 'list') return
    setIsMoreLoading(true)
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(page + 1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery))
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

  const handleScrollEvent = (event: any) => {
    if (isSliderMoving.current) return 
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent
    const maxScrollY = contentSize.height - layoutMeasurement.height
    if (maxScrollY > 0) {
      const percentage = Math.floor((contentOffset.y / maxScrollY) * 100)
      setScrollProgress(percentage)
    }
  }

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
  const activePlatformCount = Object.values(platformStates).filter(s => s !== 'none').length
  const activeTagCount = Object.values(tagStates).filter(s => s !== 'none').length
  const totalActiveFilterCount = activeGenreCount + activePlatformCount + activeTagCount

  const displayNovels = novelStatus === 'favorites' ? favorites : novels

  return (
    <SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
      <StatusBar style={isDarkMode ? "light" : "dark"} />

      {/* 💡 백그라운드 웹뷰: 평소에는 숨김 처리되어 있다가, 사파리 우회 완료 복귀 후 또는 챌린지 뜰 때 세션 공유를 완벽하게 유지합니다. */}
      <View style={(showChallenge || step !== 'auth') ? styles.webviewHidden : styles.webviewHidden}>
        {/* 기존의 복잡한 노출 로직을 간소화하고 사파리 전용 UA와 쿠키 연동 옵션을 부여합니다. */}
      </View>
      
      {/* 💡 실제 API 통신과 파싱을 물밑에서 받아먹을 순정 웹뷰 정의 코어 */}
      <View style={styles.webviewHidden}>
        <WebView
          key={clearCacheKey}
          ref={webviewRef}
          source={{ uri: targetUrl || `${baseDomain}/novel` }}
          style={styles.webview}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          sharedCookiesEnabled={clearCacheKey === 0}
          thirdPartyCookiesEnabled={clearCacheKey === 0}
          incognito={clearCacheKey > 0}
          cacheEnabled={clearCacheKey === 0}
          originWhitelist={['*']}
          userAgent={webViewCustomUA || "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"}
          onNavigationStateChange={onNavigationStateChange}
          onMessage={onMessage}
          injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT}
        />
      </View>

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
            <TouchableOpacity 
              style={[styles.filterSubTab, filterModalTab === 'tags' && styles.filterSubTabActive]} 
              onPress={() => setFilterModalTab('tags')}
            >
              <Text style={[styles.filterSubTabText, filterModalTab === 'tags' && styles.filterSubTabTextActive, isDarkMode && styles.textDark]}>
                태그 ({activeTagCount})
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={[styles.clearBtn, isDarkMode && styles.btnDarkGrey]} onPress={clearAllFilters}>
            <Text style={[styles.clearBtnText, isDarkMode && styles.textDark]}>모든 필터 초기화 ({totalActiveFilterCount}개 선택됨)</Text>
          </TouchableOpacity>
          <Text style={styles.genreHint}>1번 선택 = 포함 ✓　2번 선택 = 제외 ✕　3번 선택 = 해제</Text>
          
          <ScrollView contentContainerStyle={styles.genreGrid}>
            {FILTER_DATA[filterModalTab].map(item => {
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

      <View style={{ flex: 1 }}>
        {/* 🛠️ [조건 개편] 처음 진입 시 또는 외부 사파리에서 복귀하여 동기화 작업 중일 때 수동 터치 보드 가동 */}
        {(step === 'auth' || isSyncing) ? (
          <View style={styles.center}>
            {isSyncing ? (
              <View style={{ alignItems: 'center' }}>
                <ActivityIndicator size="large" color="#FF9500" />
                <Text style={[{ marginTop: 16, fontWeight: '600' }, isDarkMode && styles.textDark]}>
                  사파리 보안 세션 가져오는 중...
                </Text>
              </View>
            ) : (
              <View style={[styles.authCard, isDarkMode && styles.settingsBoxDark]}>
                <Text style={{ fontSize: 48, marginBottom: 12 }}>🧭</Text>
                <Text style={[{ fontSize: 19, fontWeight: 'bold', marginBottom: 8 }, isDarkMode && styles.textDark]}>
                  Cloudflare 보안 우회 인증
                </Text>
                <Text style={[{ fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 24, color: '#636366' }, isDarkMode && styles.textDarkGrey]}>
                  안전한 소설 데이터 갱신을 위해{"\n"}진짜 아이폰 사파리 앱으로 이동하여 통과해 주세요.
                </Text>
                
                <TouchableOpacity style={styles.safariTriggerBtn} onPress={handleOpenExternalSafari}>
                  <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 15 }}>
                    🧭 순정 사파리 앱 열기
                  </Text>
                </TouchableOpacity>
                
                <Text style={{ fontSize: 11, color: '#8e8e93', textAlign: 'center', marginTop: 12 }}>
                  인증을 마친 후 다시 앱으로 돌아오시면 메인 화면이 시작됩니다.
                </Text>
              </View>
            )}
          </View>
        ) : null}

        {step === 'loading' && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#007AFF" />
            <Text style={[{ marginTop: 12 }, isDarkMode && styles.textDark]}>데이터 로딩 중...</Text>
          </View>
        )}

        {step === 'reader' && selectedEpisode && (
          <View style={{ flex: 1, position: 'relative' }}>
            <ScrollView 
              ref={readerScrollRef}
              style={styles.readerScroll} 
              contentContainerStyle={styles.readerContentFixed}
              scrollEventThrottle={16}
              onScroll={(event) => {
                handleScrollEvent(event);
                const yOffset = event.nativeEvent.contentOffset.y;
                saveReadingPosition(yOffset);
              }}
              onContentSizeChange={(w, h) => setContentHeight(h)}
              onLayout={(e) => setScrollViewHeight(e.nativeEvent.layout.height)}
            >
              <TouchableOpacity activeOpacity={1} onPress={() => setShowReaderUI(!showReaderUI)}>
                <Text style={[styles.readerText, isDarkMode && styles.readerTextDark, { fontSize: readerFontSize, lineHeight: readerFontSize * 1.65 }]}>
                  {readerText}
                </Text>
              </TouchableOpacity>
            </ScrollView>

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

            {showReaderUI && (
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

        {step === 'episodes' && selectedNovel && (
          <View style={{ flex: 1 }}>
            <View style={[
              styles.modalHeader, 
              isDarkMode && styles.modalHeaderDark, 
              { 
                paddingHorizontal: 16, 
                paddingTop: 10,      
                height: 70,          
                borderBottomWidth: 1, 
                flexDirection: 'row', 
                alignItems: 'center', 
                justifyContent: 'space-between' 
              }
            ]}>
              <TouchableOpacity 
                style={{ paddingVertical: 10, minWidth: 80, alignItems: 'flex-start' }} 
                onPress={() => setStep('list')}
              >
                <Text style={[styles.backText, { fontSize: 16, fontWeight: '600' }]}>← 목록</Text>
              </TouchableOpacity>
              
              <Text numberOfLines={1} style={[
                { fontSize: 16, fontWeight: 'bold', flex: 1, textAlign: 'center', marginHorizontal: 8 }, 
                isDarkMode ? styles.textDark : { color: '#333' }
              ]}>
                {selectedNovel.title}
              </Text>

              <TouchableOpacity 
                style={{ minWidth: 80, height: 48, justifyContent: 'center', alignItems: 'flex-end' }} 
                onPress={() => toggleFavorite(selectedNovel)}
              >
                <Text style={{ fontSize: 22, textAlign: 'center' }}>
                  {favorites.some(fav => fav.id === selectedNovel.id) ? '⭐' : '☆'}
                </Text>
              </TouchableOpacity>
            </View>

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
                  <TouchableOpacity style={[styles.novelAuthor, isDarkMode && styles.textDarkGrey]}>
                    <Text style={isDarkMode ? styles.textDarkGrey : { color: '#666' }}>{item.date}</Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {step === 'list' && (
          <View style={{ flex: 1 }}>
            <View style={styles.listHeaderRow}>
              <Text style={[styles.listTitle, isDarkMode && styles.textDark]}>📚 NTK 소설</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={[styles.tabContainer, isDarkMode && styles.tabContainerDark]}>
                  <TouchableOpacity
                    style={[styles.tab, novelStatus === 'favorites' && styles.tabActive, novelStatus === 'favorites' && isDarkMode && styles.tabActiveDark]}
                    onPress={() => switchStatus('favorites')}
                  >
                    <Text style={[styles.tabText, novelStatus === 'favorites' && styles.tabTextActive]}>내 서재</Text>
                  </TouchableOpacity>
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
                  <Text style={{ fontSize: 16 }}>⚙️</Text>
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
              style={[styles.genreFilterBtn, isDarkMode && styles.btnDarkGrey, totalActiveFilterCount > 0 && styles.genreFilterBtnActive]}
              onPress={() => setShowGenreModal(true)}
            >
              <Text style={[styles.genreFilterText, isDarkMode && styles.textDark, totalActiveFilterCount > 0 && styles.genreFilterTextActive]}>
                🏷 {totalActiveFilterCount === 0 ? '고급 필터 (장르·플랫폼·태그)' : `${totalActiveFilterCount}개 필터 선택됨`}
              </Text>
            </TouchableOpacity>

            {totalActiveFilterCount > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectedGenreRow}>
                {Object.entries(genreStates).map(([value, state]) => {
                  const label = FILTER_DATA.genres.find(g => g.value === value)?.label
                  return (
                    <TouchableOpacity key={`g-${value}`} style={[styles.selectedGenreTag, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('genres', value)}>
                      <Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
                    </TouchableOpacity>
                  )
                })}
                {Object.entries(platformStates).map(([value, state]) => {
                  const label = FILTER_DATA.platforms.find(p => p.value === value)?.label
                  return (
                    <TouchableOpacity key={`p-${value}`} style={[styles.selectedGenreTag, { backgroundColor: '#34C759' }, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('platforms', value)}>
                      <Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
                    </TouchableOpacity>
                  )
                })}
                {Object.entries(tagStates).map(([value, state]) => {
                  const label = FILTER_DATA.tags.find(t => t.value === value)?.label
                  return (
                    <TouchableOpacity key={`t-${value}`} style={[styles.selectedGenreTag, { backgroundColor: '#5856D6' }, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('tags', value)}>
                      <Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
                    </TouchableOpacity>
                  )
                })}
              </ScrollView>
            )}

            <FlatList
              data={displayNovels}
              keyExtractor={(item, index) => item.id + index}
              renderItem={({ item }) => {
                const isFav = favorites.some(fav => fav.id === item.id)
                return (
                  <View style={[styles.cardContainer, isDarkMode && styles.borderDark]}>
                    <TouchableOpacity style={{ flex: 1, padding: 16 }} onPress={() => fetchEpisodes(item)}>
                      <Text style={[styles.novelTitle, isDarkMode && styles.textDark]}>{item.title}</Text>
                      <Text style={[styles.novelAuthor, isDarkMode && styles.textDarkGrey]}>
                        {item.author} · {item.genre} {item.episodeCount ? `· ${item.episodeCount}화` : ''}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.favoriteListBtn} onPress={() => toggleFavorite(item)}>
                      <Text style={{ fontSize: 20 }}>{isFav ? '⭐' : '☆'}</Text>
                    </TouchableOpacity>
                  </View>
                )
              }}
              ListEmptyComponent={!isMoreLoading ? (
                <View style={styles.center}>
                  <Text style={{ marginTop: 40, color: '#999' }}>
                    {novelStatus === 'favorites' ? '서재가 비어있습니다. 작품을 즐겨찾기(⭐) 해보세요!' : '검색 결과가 없습니다.'}
                  </Text>
                </View>
              ) : null}
              onEndReached={novelStatus === 'favorites' ? null : loadMoreNovels}
              onEndReachedThreshold={0.1}
              ListFooterComponent={isMoreLoading && hasMore && novelStatus !== 'favorites' ? <ActivityIndicator style={{ margin: 20 }} /> : null}
            />
          </View>
        )}
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  webview: { flex: 1 },
  webviewVisible: { ...StyleSheet.absoluteFillObject, zIndex: 999, backgroundColor: '#fff' },
  webviewHidden: { width: 0, height: 0, position: 'absolute', opacity: 0 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: 10 },
  listTitle: { fontSize: 20, fontWeight: 'bold', margin: 16 },
  tabContainer: { flexDirection: 'row', backgroundColor: '#f0f0f0', borderRadius: 20, padding: 3 },
  tab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 17 },
  tabActive: { backgroundColor: '#fff', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.2, shadowRadius: 1 },
  tabText: { fontSize: 12, color: '#888', fontWeight: 'bold' },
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
  selectedGenreRow: { paddingHorizontal: 16, marginBottom: 8, flexGrow: 0, flexDirection: 'row' },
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
  cardContainer: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#eee', justifyContent: 'space-between' },
  favoriteListBtn: { padding: 16, justifyContent: 'center', alignItems: 'center' },
  novelTitle: { fontSize: 16, fontWeight: 'bold' },
  readNovelTitle: { color: '#007AFF' },
  novelAuthor: { fontSize: 14, color: '#666', marginTop: 2 },
  readerScroll: { flex: 1 },
  
  readerContentFixed: { paddingHorizontal: 20, paddingTop: 80, paddingBottom: 190 }, 
  readerText: { color: '#222' }, 

  actionRow: { flexDirection: 'row', padding: 16, gap: 10 },
  actionButton: { flex: 1, backgroundColor: '#f0f0f0', paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  actionButtonText: { fontSize: 14, fontWeight: 'bold' },
  resumeButton: { backgroundColor: '#007AFF' },
  resumeButtonText: { color: '#fff', fontSize: 14, fontWeight: 'bold' },
  navButton: { paddingVertical: 12, paddingHorizontal: 24, backgroundColor: '#007AFF', borderRadius: 24 },
  navButtonText: { color: '#fff', fontWeight: 'bold' },
  disabledBtn: { backgroundColor: '#f0f0f0' },
  disabledBtnText: { color: '#aaa' },
  settingsToggleBtn: { padding: 8, backgroundColor: '#f0f0f0', borderRadius: 50 },

  containerDark: { backgroundColor: '#121212' },
  textDark: { color: '#e0e0e0' },
  textDarkGrey: { color: '#888' },
  borderDark: { borderBottomColor: '#2c2c2c', borderTopColor: '#2c2c2c' },
  btnDarkGrey: { backgroundColor: '#2c2c2c' },
  modalHeaderDark: { borderBottomColor: '#2c2c2c', backgroundColor: '#1a1a1a' },
  genreChipDark: { backgroundColor: '#1e1e1e', borderColor: '#333' },
  detailHeaderDark: { backgroundColor: '#1a1a1a', borderBottomColor: '#2c2c2c' },
  infoBoxDark: { backgroundColor: '#222', borderColor: '#333' },
  readerTextDark: { color: '#bbb' },
  disabledBtnDark: { backgroundColor: '#222' },
  tabContainerDark: { backgroundColor: '#222' },
  tabActiveDark: { backgroundColor: '#333' },
  searchInputDark: { backgroundColor: '#222', color: '#fff' },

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
  clearCacheBtnAction: { width: '100%', paddingVertical: 12, backgroundColor: '#FF9500', borderRadius: 8, alignItems: 'center' },
  clearCacheBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },

  readerHeaderBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 60, backgroundColor: '#ffffff', flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#eee', zIndex: 10, paddingHorizontal: 4 },
  readerHeaderBarDark: { backgroundColor: '#1a1a1a', borderBottomColor: '#2c2c2c' },
  readerHeaderTitle: { fontSize: 14, fontWeight: '600', flex: 1, marginRight: 16, textAlign: 'right', color: '#333' },
  bottomControlPanel: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#ffffff', borderTopWidth: 1, borderTopColor: '#eee', zIndex: 10, paddingBottom: 16 },
  bottomControlPanelDark: { backgroundColor: '#1a1a1a', borderTopColor: '#2c2c2c' },
  sliderWrapper: { paddingHorizontal: 20, paddingTop: 10, alignItems: 'center' },
  progressIndicatorText: { fontSize: 12, fontWeight: '600', color: '#666', marginBottom: 4 },
  readerSlider: { width: '100%', height: 40 },
  bottomNavRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 30, marginTop: 4 },

  filterTabContainer: { flexDirection: 'row', backgroundColor: '#f0f0f0', marginHorizontal: 16, marginTop: 10, borderRadius: 8, padding: 3 },
  filterTabContainerDark: { backgroundColor: '#222' },
  filterSubTab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 6 },
  filterSubTabActive: { backgroundColor: '#007AFF' },
  filterSubTabText: { fontSize: 13, fontWeight: 'bold', color: '#666' },
  filterSubTabTextActive: { color: '#fff' },

  fontSizeControlRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingTop: 12, paddingBottom: 4, borderBottomWidth: 1, borderBottomColor: '#f5f5f5' },
  fontSizeControlRowDark: { borderBottomWidth: 0 },
  fontSizeLabel: { fontSize: 13, fontWeight: '600', color: '#555' },
  fontSizeBtnGroup: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fontSizeBtn: { paddingHorizontal: 14, paddingVertical: 6, backgroundColor: '#f0f0f0', borderRadius: 6 },
  fontSizeBtnText: { fontSize: 13, fontWeight: 'bold', color: '#333' },
  fontSizeDisplay: { fontSize: 14, fontWeight: 'bold', minWidth: 20, textAlign: 'center', color: '#333' },

  // 💡 [추가] 수동 인증 전용 카드 및 귤색 브라우저 연동 버튼 스타일
  authCard: { backgroundColor: '#ffffff', width: width * 0.88, padding: 28, borderRadius: 24, alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 12, elevation: 4 },
  safariTriggerBtn: { backgroundColor: '#FF9500', width: '100%', paddingVertical: 15, borderRadius: 14, alignItems: 'center', shadowColor: '#FF9500', shadowOpacity: 0.2, shadowRadius: 4 }
})