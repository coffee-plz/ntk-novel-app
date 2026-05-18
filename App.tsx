import { StatusBar } from 'expo-status-bar' 
import { 
  StyleSheet, 
  View, 
  Text,
  FlatList, 
  TouchableOpacity, 
  ActivityIndicator, 
  ScrollView, 
  SafeAreaView, 
  Modal,
  TextInput, 
  Alert, 
  Dimensions 
} from 'react-native' 
import { WebView } from 'react-native-webview' 
import { useRef, useState, useEffect } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage' 
import Slider from '@react-native-community/slider' 

interface Novel { 
  id: string;
  title: string; 
  author: string; 
  status: string; 
  episodeCount: number; 
  genre: string; 
  thumbnailUrl: string; 
} 

interface Episode { 
  id: string; 
  num: string;
  title: string; 
  date: string; 
  href: string; 
} 

interface NovelDetail {
  description: string; 
  tags: string; 
  thumbnail: string; 
} 

type FilterState = 'none' | 'include' | 'exclude'

const FILTER_DATA = { 
  genres: [ 
    { label: '판타지', value: 'fantasy' }, 
    { label: '무협', value: 'wuxia' }, 
    { label: '현대', value: 'modern' }, 
    { label: '성인(19)', value: 'adult19' }, 
    { label: 'BL', value: 'bl' }, 
    { label: '로맨스판타지', value: 'romance_fantasy' }, 
    { label: '로맨스', value: 'romance' }, 
    { label: '라이트노벨', value: 'light_novel' }, 
    { label: '기타 장르', value: 'etc' } 
  ], 
  platforms: [ 
    { label: '사용자', value: 'user' }, 
    { label: '노벨피아', value: 'novelpia' }, 
    { label: '북토끼', value: 'booktoki' }, 
    { label: '카카오페이지', value: 'kakaopage' }, 
    { label: '문피아', value: 'munpia' }, 
    { label: '조아라', value: 'joara' }, 
    { label: '시리즈', value: 'series' }, 
    { label: '리디북스', value: 'ridi' }, 
    { label: '기타 플랫폼', value: 'etc' } 
  ], 
  tags: [ 
    { label: '하렘', value: '하렘' }, 
    { label: '현대판타지', value: '현대판타지' }, 
    { label: 'TS', value: 'TS' }, 
    { label: '집착', value: '집착' }, 
    { label: '일상', value: '일상' }, 
    { label: '먼치킨', value: '먼치킨' }, 
    { label: '순애', value: '순애' }, 
    { label: '아카데미', value: '아카데미' }, 
    { label: '착각', value: '착각' }, 
    { label: '빙의', value: '빙의' }, 
    { label: '중세', value: '중세' }, 
    { label: '성장', value: '성장' }, 
    { label: '피폐', value: '피폐' }, 
    { label: '전생', value: '전생' }, 
    { label: '후회', value: '후회' }, 
    { label: '남성향', value: '남성향' }, 
    { label: '조교', value: '조교' }, 
    { label: '백합', value: '백합' }, 
    { label: '코미디', value: '코미디' }, 
    { label: '헌터', value: '헌터' }, 
    { label: '인터넷방송', value: '인터넷방송' }, 
    { label: '이세계', value: '이세계' }, 
    { label: '게임', value: '게임' }, 
    { label: '얀데레', value: '얀데레' }, 
    { label: '회귀', value: '회귀' }, 
    { label: '드라마', value: '드라마' }, 
    { label: '약피폐', value: '약피폐' }, 
    { label: 'SF', value: 'SF' }, 
    { label: '남녀역전', value: '남녀역전' }, 
    { label: 'NTL', value: 'NTL' }, 
    { label: '퓨전', value: '퓨전' }, 
    { label: '아포칼립스', value: '아포칼립스' }, 
    { label: '떡타지', value: '떡타지' }, 
    { label: '환생', value: '환생' }, 
    { label: '근친', value: '근친' }, 
    { label: '복수', value: '복수' }, 
    { label: '상태창', value: '상태창' }, 
    { label: '능욕', value: '능욕' }, 
    { label: 'NTR', value: 'NTR' }, 
    { label: '최면', value: '최면' }, 
    { label: '모험', value: '모험' }, 
    { label: '힐링', value: '힐링' }, 
    { label: '써줘용', value: '써줘용' }, 
    { label: '구원', value: '구원' }, 
    { label: '대체역사', value: '대체역사' }, 
    { label: '인외', value: '인외' }, 
    { label: '기타', value: '기타' }, 
    { label: '스포츠', value: '스포츠' }, 
    { label: '러브코미디', value: '러브코미디' }, 
    { label: 'SM', value: 'SM' }, 
    { label: '생존', value: '생존' }, 
    { label: '노맨스', value: '노맨스' }, 
    { label: '다크판타지', value: '다크판타지' }, 
    { label: '히어로', value: '히어로' }, 
    { label: '여주인공', value: '여주인공' }, 
    { label: '마법소녀', value: '마법소녀' }, 
    { label: '갤러리', value: '갤러리' }, 
    { label: '천재', value: '천재' }, 
    { label: '전쟁', value: '전쟁' }, 
    { label: '역키잡', value: '역키잡' }, 
    { label: '용사', value: '용사' }, 
    { label: '캣파이트', value: '캣파이트' }, 
    { label: '세뇌', value: '세뇌' }, 
    { label: '시스템', value: '시스템' }, 
    { label: '타락', value: '타락' }, 
    { label: '암타', value: '암타' }, 
    { label: '나데나데', value: '나데나데' }, 
    { label: '성장형먼치킨', value: '성장형먼치킨' }, 
    { label: '암컷타락', value: '암컷타락' }, 
    { label: '빌런', value: '빌런' }, 
    { label: '영지', value: '영지' }, 
    { label: '던전', value: '던전' }, 
    { label: '좀비', value: '좀비' }, 
    { label: '노예', value: '노예' }, 
    { label: '상식개변', value: '상식개변' }, 
    { label: '유부녀', value: '유부녀' }, 
    { label: '커뮤니티', value: '커뮤니티' }, 
    { label: '마법', value: '마법' }, 
    { label: '버튜버', value: '버튜버' }, 
    { label: '이종족', value: '이종족' } 
  ]
}

// 🛡️ TypeScript 매칭 오류 수정 완료: 실행 함수 블록을 문자열 포맷팅으로 전면 개편
const INJECTED_BEFORE_CONTENT = `
  (function() { 
    const originalAttachShadow = Element.prototype.attachShadow; 
    Element.prototype.attachShadow = function(init) { 
      if (init && init.mode === 'closed') { 
        init.mode = 'open'; 
      } 
      return originalAttachShadow.call(this, init); 
    }; 
  })();
  true;
`;

// 🛡️ 클라우드플레어 인증 중일 때는 감시 및 데이터 수집 타이머 가동을 제한하는 브레이커 로직 추가
const EXTRACT_OPENED_SHADOW_JS = ` 
(function() { 
  var checkCount = 0; 
  var timer = setInterval(function() { 
    if (
      window.location.host.includes('challenges.cloudflare.com') ||
      document.title.includes('Just a moment') ||
      document.body.innerText.includes('Please turn on JavaScript and cookies') ||
      document.querySelector('#cloudflare-challenge')
    ) {
      console.log("[ExtractJS] Cloudflare challenge active. Waiting user action...");
      return;
    }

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
    
    if (finalContent.length > 100) {
      clearInterval(timer);
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'text', data: finalContent }));
    }
  }, 500); 
})(); 
true; 
`;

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
  return `(function() { 
    fetch('${url}', { headers: { 'Accept': 'application/json' } }) 
      .then(r => r.json()) 
      .then(data => {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'novels', data: data, page: ${page}, status: '${status}' })); 
      }) 
      .catch(e => {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message })); 
      }); 
  })(); true;` 
} 

const makeFetchEpisodesJS = (novelId: string) => `(function() { 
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
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'episodes', data: { info: info, items: items } })); 
    }) 
    .catch(e => {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message }));
    }); 
})(); true;`

export default function App() { 
  const webviewRef = useRef<WebView>(null) 
  const readerScrollRef = useRef<ScrollView>(null) 
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('list') 
  
  // 💡 사용자의 기존 클라우드플레어 플래그 변수 100% 매칭 유지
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
  const [targetUrl, setTargetUrl] = useState('')

  // 💡 실시간 라우팅 변경 가동 감지 스위처 추가
  const handleNavigationStateChange = (navState: any) => {
    const { url, title } = navState;
    console.log("[WebView 라우팅 확인]", url, title);

    // 1. 보안 장벽 주소 진입 및 우회 대기 타이틀 캡처 시 하단 바텀 시트 노출 가동
    if (
      url.includes('challenges.cloudflare.com') ||
      title.includes('Just a moment') ||
      url.includes('__cf_chl_tk')
    ) {
      if (!showChallenge) {
        setShowChallenge(true);
      }
    } else {
      // 2. 우회가 종료되어 원래 도메인 컨텐츠 데이터 영역으로 정상 수렴 완료 시 시트 종료
      if (showChallenge && url.startsWith(baseDomain) && !title.includes('Just a moment')) {
        setShowChallenge(false);
        Alert.alert("보안 우회 성공", "보안 통과 확인 절차가 모두 정상 완료되었습니다.");
      }
    }
  }

  const handleWebViewMessage = (event: any) => { 
    try { 
      const res = JSON.parse(event.nativeEvent.data) 
      if (res.type === 'novels') { 
        if (res.page === 1) setNovels(res.data.items) 
        else setNovels(prev => [...prev, ...res.data.items]) 
        setHasMore(res.data.items.length === 20) 
        setStep('list') 
        setIsMoreLoading(false) 
      } else if (res.type === 'episodes') { 
        setNovelDetail(res.data.info) 
        setEpisodes(res.data.items) 
        setStep('episodes') 
      } else if (res.type === 'text') { 
        setReaderText(res.data) 
        setStep('reader') 
      } else if (res.type === 'error') { 
        // 💡 백그라운드 API 호출 실패 및 차단 에러 발생 시 사용자가 풀 수 있게 바텀 시트를 직접 띄움
        if (!showChallenge) {
          setShowChallenge(true);
        }
        setStep('list');
        setIsMoreLoading(false);
      } 
    } catch (e) { 
      console.log(e) 
    } 
  }

  const fetchEpisodes = (novel: Novel) => { 
    setSelectedNovel(novel) 
    setStep('loading') 
    setNovelDetail(null) 
    webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(novel.id)) 
  }

  return (
    <SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
      <StatusBar style={isDarkMode ? 'light' : 'dark'} />

      {/* 기본 화면 레이아웃 스켈레톤 가이드 피드 */}
      {step === 'loading' && (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      )}

      {step === 'list' && (
        <View style={{ flex: 1 }}>
          <Text style={[styles.listTitle, isDarkMode && { color: '#fff' }]}>소설 목록</Text>
          <FlatList
            data={novels}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.novelItem} onPress={() => fetchEpisodes(item)}>
                <Text style={styles.novelItemTitle}>{item.title}</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      )}

      {/* ----------------- 완벽 통합: 클라우드플레어 전용 바텀 시트 모달 영역 ----------------- */}
      <Modal
        visible={showChallenge}
        animationType="slide"          // 💡 부드럽게 화면 아래쪽 바닥면에서 수직으로 상승하는 슬라이더 효과 구현
        transparent={true}             // 백그라운드 오버레이 처리를 위해 투명 모드 On
        statusBarTranslucent={true}    // 최상단 노치/인디케이터 스크린 라인까지 딤드 색감 확장
        onRequestClose={() => setShowChallenge(false)}
      >
        <View style={styles.modalOverlayContainer}>
          {/* 아웃포커스 아웃사이드 영역을 터치로부터 격리하는 불투명 배경 막 */}
          <View style={styles.modalDimmedBackground} />
          
          {/* 바텀 시트 본체 컨테이너 바디 카드 */}
          <View style={[styles.bottomSheetContent, isDarkMode && styles.bottomSheetContentDark]}>
            {/* 상단 스와이프 손잡이 느낌의 네이티브 피드백 가이드 바 디스플레이 */}
            <View style={styles.bottomSheetHandle} />
            
            <View style={styles.bottomSheetHeader}>
              <Text style={[styles.bottomSheetTitle, isDarkMode && { color: '#fff' }]}>안전한 보안 연결 확인</Text>
              <Text style={styles.bottomSheetSubTitle}>
                컨텐츠를 정상적으로 가져오기 위해 아래의 로봇 확인 체크박스를 눌러주세요.
              </Text>
            </View>

            {/* 클라우드플레어 챌린지 웹 페이지가 렌더링될 내부 스크롤 격리 레이아웃 */}
            <View style={styles.bottomSheetWebviewWrapper}>
              <WebView 
                ref={webviewRef} 
                source={{ uri: baseDomain }} 
                injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT} 
                onNavigationStateChange={handleNavigationStateChange} 
                onMessage={handleWebViewMessage} 
                style={{ flex: 1 }}
                javaScriptEnabled={true}
                domStorageEnabled={true}
                userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/605.1.15"
              />
            </View>
            
            {/* 하단 시트 팝업 폐쇄 전용 액션 트래커 제어기 */}
            <TouchableOpacity 
              style={[styles.closeSheetBtn, isDarkMode && styles.closeSheetBtnDark]} 
              onPress={() => setShowChallenge(false)}
            >
              <Text style={styles.closeSheetBtnText}>인증창 숨기기</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  )
}

const styles = StyleSheet.create({ 
  container: { flex: 1, backgroundColor: '#fff' }, 
  containerDark: { backgroundColor: '#121212' }, 
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' }, 
  listTitle: { fontSize: 20, fontWeight: 'bold', margin: 16 }, 
  novelItem: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee' },
  novelItemTitle: { fontSize: 16, fontWeight: '600' },

  /* 💡 바텀 시트 최적화 구조 전용 스타일셋 정밀 적용 */
  modalOverlayContainer: {
    flex: 1,
    justifyContent: 'flex-end',          // 하단 정렬 배치를 통하여 자연스러운 바텀 시트 구현
    backgroundColor: 'rgba(0, 0, 0, 0.4)' // 자연스러운 흐림 처리를 위한 불투명 백그라운드 레이어링 
  },
  modalDimmedBackground: {
    ...StyleSheet.absoluteFillObject,
    zIndex: -1
  },
  bottomSheetContent: {
    height: '80%',                        // 기기 세로 전체 길이의 80%를 매끄럽게 차지하는 구조
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,              // 좌우측 상단 모서리를 부드러운 라운딩으로 라운드 가공
    borderTopRightRadius: 24,
    paddingTop: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 8
  },
  bottomSheetContentDark: {
    backgroundColor: '#1e1e1e'
  },
  bottomSheetHandle: {
    width: 44,
    height: 5,
    backgroundColor: '#e0e0e0',
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 14
  },
  bottomSheetHeader: {
    paddingHorizontal: 20,
    paddingBottom: 12
  },
  bottomSheetTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#111'
  },
  bottomSheetSubTitle: {
    fontSize: 12,
    color: '#777',
    marginTop: 4,
    lineHeight: 16
  },
  bottomSheetWebviewWrapper: {
    flex: 1,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#eaeaea'
  },
  closeSheetBtn: {
    height: 54,
    backgroundColor: '#f9f9f9',
    justifyContent: 'center',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#eee'
  },
  closeSheetBtnDark: {
    backgroundColor: '#252525',
    borderTopColor: '#333'
  },
  closeSheetBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ff3b30'
  }
})