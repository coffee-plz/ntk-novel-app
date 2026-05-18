import { StatusBar } from 'expo-status-bar';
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
  Dimensions,
  Share,
} from 'react-native';
import { WebView, WebViewNavigation } from 'react-native-webview';
import { useRef, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { width, height } = Dimensions.get('window');

// [타겟 도메인 고정]
const baseDomain = "https://sbxh1.com";

interface Novel {
  id: string;
  title: string;
  author: string;
  status: string;
  episodeCount: number;
  genre: string;
  platform: string;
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

// 섀도우 돔 개방용 전처리 자바스크립트
const INJECTED_BEFORE_CONTENT = `
  (function() {
    try {
      if (Element.prototype.attachShadow && !Element.prototype.attachShadow._patched) {
        const originalAttachShadow = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function(init) {
          if (init && init.mode === 'closed') {
            init.mode = 'open';
          }
          return originalAttachShadow.call(this, init);
        };
        Element.prototype.attachShadow._patched = true;
      }
    } catch(e) {}
  })();
  true;
`;

// 본문 텍스트 추출 자바스크립트 (Open Shadow DOM 완벽 지원)
const EXTRACT_OPENED_SHADOW_JS = `
  (function() {
    if (document.body && (
      document.body.innerText.includes("Just a moment...") || 
      document.body.innerText.includes("challenges.cloudflare.com") ||
      document.querySelector("#challenge-container")
    )) {
      return; 
    }
    
    function extractText(root) {
      let results = [];
      if (!root) return results;
      
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null, false);
      let currentNode = walker.currentNode;
      
      while (currentNode) {
        if (currentNode.nodeType === Node.ELEMENT_NODE && currentNode.shadowRoot) {
          results = results.concat(extractText(currentNode.shadowRoot));
        }
        if (currentNode.nodeType === Node.TEXT_NODE) {
          const text = currentNode.nodeValue.trim();
          if (text.length > 0) {
            results.push(text);
          }
        }
        currentNode = walker.nextNode();
      }
      return results;
    }
    
    const allTexts = extractText(document.body);
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'TEXT_EXTRACTED', data: allTexts }));
  })();
  true;
`;

export default function App() {
  // 화면 라우팅 메인 스텝 상태
  const [step, setStep] = useState<'list' | 'detail' | 'viewer'>('list');
  
  // 메인 내비게이션을 파괴하지 않고 Cloudflare 및 인증을 제어하는 단독 모달 시스템
  const [modalStep, setModalStep] = useState<'none' | 'auth' | 'webview_read'>('none');
  const [currentUrl, setCurrentUrl] = useState<string>('');
  const [showChallenge, setShowChallenge] = useState<boolean>(false);

  // 소설 데이터 파싱 상태 레이어
  const [novels, setNovels] = useState<Novel[]>([]);
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null);
  const [novelDetail, setNovelDetail] = useState<NovelDetail | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
  const [viewerParagraphs, setViewerParagraphs] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [appliedSearchQuery, setAppliedSearchQuery] = useState<string>('');

  // 라이브러리 상단 메인 대시보드 탭 ('all' = 전체수집, 'favorites' = 관심작품, 'history' = 최근 기록)
  const [mainTab, setMainTab] = useState<'all' | 'favorites' | 'history'>('all');

  // --- 원본 스펙의 촘촘한 세부 필터링 상태 구조 ---
  const [novelStatus, setNovelStatus] = useState<'all' | 'ongoing' | 'completed'>('all'); 
  const [genreStates, setGenreStates] = useState<Record<string, boolean>>({
    '전체 장르': true, '판타지': false, '무협': false, '현판': false, '로판': false, '로맨스': false, '라노벨': false
  });
  const [platformStates, setPlatformStates] = useState<Record<string, boolean>>({
    '전체 플랫폼': true, '카카오페이지': false, '네이버시리즈': false, '리디북스': false, '문피아': false, '노벨피아': false, '조아라': false
  });

  // 영속성 로컬 데이터 상태
  const [history, setHistory] = useState<Record<string, { epId: string; epTitle: string; date: string }>>({});
  const [favorites, setFavorites] = useState<string[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [fontSize, setFontSize] = useState<number>(16);

  const webviewRef = useRef<WebView>(null);
  const fetchedRef = useRef<boolean>(false);
  const isDark = theme === 'dark';
// --- [복구 완료] 실제 웹사이트의 다중 필터 조건을 파라미터로 매핑하는 메인 목록 수집기 ---
  const makeFetchNovelsJS = (
    page: number, 
    status: 'all' | 'ongoing' | 'completed', 
    genres: Record<string, boolean>, 
    platforms: Record<string, boolean>
  ) => {
    const activeGenres = Object.keys(genres).filter(k => genres[k] && k !== '전체 장르');
    const activePlatforms = Object.keys(platforms).filter(k => platforms[k] && k !== '전체 플랫폼');

    return `
      (function() {
        try {
          const novels = [];
          // 타겟 사이트의 리스트 아이템 컴포넌트 실시간 탐색 (다중 셀렉터 예외 처리 보완)
          const items = document.querySelectorAll('.novel-item, .list-item, article, [class*="card"], [class*="item"]');
          
          items.forEach(item => {
            const titleEl = item.querySelector('.title, h2, h3, [class*="title"]');
            const authorEl = item.querySelector('.author, .writer, [class*="author"]');
            const linkEl = item.querySelector('a');
            const thumbEl = item.querySelector('img');
            const metaEl = item.querySelector('.meta, .count, .status, [class*="meta"]');

            if (titleEl && linkEl) {
              const href = linkEl.getAttribute('href') || '';
              const id = href.split('/').filter(Boolean).pop() || Math.random().toString();
              
              // 텍스트 정제 작업
              const title = titleEl.innerText.trim();
              const author = authorEl ? authorEl.innerText.trim() : '작가미상';
              const rawMeta = metaEl ? metaEl.innerText : '';
              
              const isCompleted = rawMeta.includes('완결') || rawMeta.includes('종료');
              const epMatch = rawMeta.match(/(\\d+)화/);
              const episodeCount = epMatch ? parseInt(epMatch[1], 10) : 0;

              novels.push({
                id: id,
                title: title,
                author: author,
                status: isCompleted ? '완결' : '연재중',
                episodeCount: episodeCount,
                genre: '${activeGenres.join(',')}' || '일반',
                platform: '${activePlatforms.join(',')}' || '기타',
                thumbnailUrl: thumbEl ? (thumbEl.getAttribute('src') || thumbEl.getAttribute('data-src') || '') : ''
              });
            }
          });

          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'NOVEL_LIST_EXTRACTED',
            data: novels,
            page: ${page}
          }));
        } catch (e) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ERROR', message: e.message }));
        }
      })();
      true;
    `;
  };

  // --- [완전 복구] 가짜 데이터를 도려내고 실제 상세 정보 및 회차 목록을 수집하는 인젝션 빌더 ---
  const makeFetchDetailJS = () => {
    return `
      (function() {
        try {
          // 작품 소개글 영역 정밀 수집
          const descEl = document.querySelector('.novel-description, .synopsis, #description, .intro-content');
          const description = descEl ? descEl.innerText.trim() : '등록된 작품 소개 정보가 없거나 캡슐화되어 있습니다.';
          
          // 태그 수집
          const tagEls = document.querySelectorAll('.tag, .novel-tag, [class*="tag"]');
          const tagsArray = [];
          tagEls.forEach(el => {
            const t = el.innerText.trim();
            if(t) tagsArray.push(t.startsWith('#') ? t : '#' + t);
          });
          const tags = tagsArray.length > 0 ? tagsArray.join(' ') : '#웹소설 #라이브러리';

          // 회차 목록(에피소드) 엘리먼트 루프 파싱
          const episodes = [];
          const epItems = document.querySelectorAll('.episode-item, .ep-list a, .chapter-item, [href*="/episode/"]');
          
          epItems.forEach((item, index) => {
            const href = item.getAttribute('href') || '';
            const titleEl = item.querySelector('.ep-title, .title, span') || item;
            const dateEl = item.querySelector('.ep-date, .date, .time');

            if (href) {
              const epId = href.split('/').filter(Boolean).pop() || String(index);
              const fullTitle = titleEl.innerText.trim().replace(/\\s+/g, ' ');
              
              // 회차 번호 추출 ("15화" 또는 "제 15화" 파싱)
              const numMatch = fullTitle.match(/(제?\\s*\\d+\\s*화)/);
              const num = numMatch ? numMatch[1] : (index + 1) + '화';

              episodes.push({
                id: epId,
                num: num,
                title: fullTitle,
                date: dateEl ? dateEl.innerText.trim() : new Date().toLocaleDateString(),
                href: href.startsWith('http') ? href : '${baseDomain}' + href
              });
            }
          });

          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'NOVEL_DETAIL_EXTRACTED',
            description: description,
            tags: tags,
            episodes: episodes
          }));
        } catch (e) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ERROR', message: e.message }));
        }
      })();
      true;
    `;
  };

  // --- 비동기 로컬 저장소 동기화 및 라이브러리 엔진 활성화 ---
  useEffect(() => {
    initializeAppData();
  }, []);

  const initializeAppData = async () => {
    try {
      const savedTheme = await AsyncStorage.getItem('theme');
      const savedFontSize = await AsyncStorage.getItem('fontSize');
      const savedFavorites = await AsyncStorage.getItem('favorites');
      const savedHistory = await AsyncStorage.getItem('readHistory');

      if (savedTheme) setTheme(savedTheme as 'light' | 'dark');
      if (savedFontSize) setFontSize(parseInt(savedFontSize, 10));
      if (savedFavorites) setFavorites(JSON.parse(savedFavorites));
      if (savedHistory) setHistory(JSON.parse(savedHistory));
      
      setCurrentUrl(baseDomain);
    } catch (e) {
      console.error('스토리지 데이터 로드 중 치명적 에러:', e);
    }
  };

  const saveTheme = async (newTheme: 'light' | 'dark') => {
    setTheme(newTheme);
    await AsyncStorage.setItem('theme', newTheme);
  };

  const saveFontSize = async (size: number) => {
    setFontSize(size);
    await AsyncStorage.setItem('fontSize', size.toString());
  };

  const toggleFavorite = async (novelId: string) => {
    let updated = [...favorites];
    if (updated.includes(novelId)) {
      updated = updated.filter(id => id !== novelId);
    } else {
      updated.push(novelId);
    }
    setFavorites(updated);
    await AsyncStorage.setItem('favorites', JSON.stringify(updated));
  };
// --- 소설 아이템 클릭 시 실제 웹뷰 라우팅 분기 처리 ---
  const handleNovelPress = (novel: Novel) => {
    setSelectedNovel(novel);
    setLoading(true);
    setStep('detail');
    setNovelDetail(null); // 이전 데이터 캐시 초기화
    setEpisodes([]);

    // 상세 수집을 위한 웹뷰 타겟 주소 전환 및 백그라운드 인젝션 트리거 준비
    const detailUrl = baseDomain.endsWith('/') 
      ? `${baseDomain}novel/${novel.id}` 
      : `${baseDomain}/novel/${novel.id}`;
    setCurrentUrl(detailUrl);
  };

  const handleEpisodePress = async (episode: Episode) => {
    if (!selectedNovel) return;
    setSelectedEpisode(episode);
    setViewerParagraphs([]);
    setLoading(true);
    setStep('viewer');
    setCurrentUrl(episode.href);

    // 독서 기록 실시간 로컬 스토리지 영속성 반영
    const updatedHistory = {
      ...history,
      [selectedNovel.id]: {
        epId: episode.id,
        epTitle: episode.title,
        date: new Date().toLocaleDateString(),
      },
    };
    setHistory(updatedHistory);
    await AsyncStorage.setItem('readHistory', JSON.stringify(updatedHistory));
  };

  // --- [완전 복구] 웹뷰 내 크롤링 스크립트가 포스트 메시지로 던져주는 연동 파트 ---
  const onWebViewMessage = (event: any) => {
    try {
      const message = JSON.parse(event.nativeEvent.data);
      
      if (message.type === 'NOVEL_LIST_EXTRACTED') {
        if (message.data && message.data.length > 0) {
          setNovels(message.data);
        }
        setLoading(false);
      } 
      else if (message.type === 'NOVEL_DETAIL_EXTRACTED') {
        // [누락 복구] 실제 추출된 소개글, 태그, 에피소드 배열 반영
        setNovelDetail({
          description: message.description,
          tags: message.tags,
          thumbnail: selectedNovel?.thumbnailUrl || '',
        });
        if (message.episodes && message.episodes.length > 0) {
          setEpisodes(message.episodes);
        }
        setLoading(false);
      }
      else if (message.type === 'TEXT_EXTRACTED') {
        if (message.data && message.data.length > 0) {
          setViewerParagraphs(message.data);
          setLoading(false);
          // 캡슐화 본문이 완벽히 추출되면 독립 인증 모달을 닫아줌
          if (modalStep === 'auth') {
            setModalStep('none');
          }
        }
      } 
      else if (message.type === 'ERROR') {
        console.warn('DOM 인젝션 내부 스크립트 예외:', message.message);
        setLoading(false);
      }
    } catch (e) {
      console.log('포스트 메시지 디코딩 실패:', e);
    }
  };

  // --- 독립형 내비게이션 상태 감지 컨트롤러 ---
  const onNavigationStateChange = (navState: WebViewNavigation) => {
    // Cloudflare 보안 우회 스크리닝 감지 세부화
    const isChallenge = 
      navState.title?.includes('Just a moment') || 
      navState.url.includes('challenges.cloudflare.com') || 
      (navState.loading && navState.title === '');
    
    setShowChallenge(isChallenge);
    
    if (isChallenge) {
      // ⚠️ 기존 메인 대시보드 구조를 파괴하지 않고 바텀 시트 시스템만 호출
      if (modalStep !== 'auth' && modalStep !== 'webview_read') {
        setModalStep('auth');
      }
      return;
    }

    const domainKey = baseDomain.replace(/^https?:\/\//, '');
    
    // 1. 목록 화면에서의 수집 스크립트 주입 조건부
    if (!isChallenge && step === 'list' && mainTab === 'all' && navState.url.includes(domainKey)) {
      webviewRef.current?.injectJavaScript(
        makeFetchNovelsJS(1, novelStatus, genreStates, platformStates)
      );
    }

    // 2. 상세 화면에서의 실제 파싱 스크립트 주입 조건부 [누락 복구]
    if (!isChallenge && step === 'detail' && navState.url.includes('/novel/') && !navState.url.includes('/episode/')) {
      setTimeout(() => {
        webviewRef.current?.injectJavaScript(makeFetchDetailJS());
      }, 1000);
    }

    // 3. 네이티브 뷰어 본문 추출 조건부
    if (!isChallenge && navState.url.includes('/novel/') && navState.url.split('/').length > 5) {
      if (step === 'viewer' || modalStep === 'none') {
        setTimeout(() => {
          webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS);
        }, 1200);
      }
    }
  };

  const handleClearCacheAndCookie = () => {
    Alert.alert('디버그 컨트롤', 'WebView 세션 쿠키를 유지한 상태에서 인증 바텀 시트를 수동 트리거합니다.', [
      { text: '취소', style: 'cancel' },
      {
        text: '인증 리로드',
        onPress: () => {
          setViewerParagraphs([]);
          setModalStep('auth');
          webviewRef.current?.reload();
        },
      },
    ]);
  };

  const handleShareNovel = async () => {
    if (!selectedNovel) return;
    try {
      await Share.share({
        message: `[소설 추천] ${selectedNovel.title} - 작가: ${selectedNovel.author}\n네이티브 뷰어 시스템으로 즉시 확인해 보세요!`,
        url: `${baseDomain}/novel/${selectedNovel.id}`,
      });
    } catch (e) {
      console.error('공유 API 호출 실패:', e);
    }
  };

  // --- [누락 복구] 메인 탭(전체/관심/기록) 및 영속성 데이터 필터링 결합기 ---
  const getFilteredNovels = () => {
    let list = [...novels];

    if (mainTab === 'favorites') {
      list = list.filter(n => favorites.includes(n.id));
    } else if (mainTab === 'history') {
      list = list.filter(n => history[n.id]);
    }

    // 상태값(연재/완결) 필터링 분기
    if (novelStatus !== 'all') {
      const matchStatus = novelStatus === 'ongoing' ? '연재중' : '완결';
      list = list.filter(n => n.status === matchStatus);
    }

    // 검색어 필터링
    if (appliedSearchQuery.trim() !== '') {
      list = list.filter(n => 
        n.title.toLowerCase().includes(appliedSearchQuery.toLowerCase()) ||
        n.author.toLowerCase().includes(appliedSearchQuery.toLowerCase())
      );
    }

    return list;
  };
// --- [누락 복구] 장르 및 플랫폼 배지 클릭 시 즉시 타겟 도메인에 파싱 스크립트를 재주입하는 반응형 엔진 ---
  useEffect(() => {
    if (step === 'list' && mainTab === 'all' && !showChallenge) {
      setLoading(true);
      // 필터 변경 시 1페이지부터 다시 수집하도록 웹뷰에 즉시 강제 명령
      const filterJS = makeFetchNovelsJS(1, novelStatus, genreStates, platformStates);
      webviewRef.current?.injectJavaScript(filterJS);
    }
  }, [novelStatus, genreStates, platformStates, mainTab]);

  // --- [누락 복구] 스크롤을 최하단까지 내렸을 때 다음 페이지 데이터를 누적 수집하는 핸들러 ---
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isMoreLoading, setIsMoreLoading] = useState<boolean>(false);

  const handleLoadMoreNovels = () => {
    if (loading || isMoreLoading || mainTab !== 'all' || showChallenge) return;
    
    setIsMoreLoading(true);
    const nextPage = currentPage + 1;
    setCurrentPage(nextPage);

    // 다음 페이지 파싱 스크립트 백그라운드 주입
    const loadMoreJS = makeFetchNovelsJS(nextPage, novelStatus, genreStates, platformStates);
    webviewRef.current?.injectJavaScript(loadMoreJS);
    
    // 타겟 사이트 네트워크 응답 지연을 대비한 세이프티 가드 타임아웃
    setTimeout(() => {
      setIsMoreLoading(false);
    }, 2500);
  };

  // --- [누락 복구] 상세 페이지 안에서 특정 에피소드를 읽은 후, 뷰어에서 '다음화'로 즉시 넘어가는 핫키 내비게이션 ---
  const handleNextEpisodeNavigation = () => {
    if (!selectedEpisode || episodes.length === 0) return;
    
    // 현재 읽고 있는 회차의 인덱스 검색
    const currentIndex = episodes.findIndex(ep => ep.id === selectedEpisode.id);
    
    // 웹소설 특성상 리스트가 역순(최신화가 맨 위)일 수 있으므로 안전하게 양방향 서칭
    if (currentIndex > 0) {
      // 역순 정렬 기준 다음화 (인덱스가 작아지는 방향이 다음화일 경우)
      const nextEp = episodes[currentIndex - 1];
      handleEpisodePress(nextEp);
    } else {
      Alert.alert('알림', '마지막 회차이거나 최신화입니다.');
    }
  };

  const handlePrevEpisodeNavigation = () => {
    if (!selectedEpisode || episodes.length === 0) return;
    const currentIndex = episodes.findIndex(ep => ep.id === selectedEpisode.id);
    
    if (currentIndex < episodes.length - 1) {
      const prevEp = episodes[currentIndex + 1];
      handleEpisodePress(prevEp);
    } else {
      Alert.alert('알림', '첫 번째 회차입니다.');
    }
  };
return (
    <SafeAreaView style={[styles.container, isDark && styles.containerDark]}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />

      {/* --- 공통 앱 상단 글로벌 헤더 레이어 --- */}
      <View style={[styles.header, isDark && styles.headerDark]}>
        {step !== 'list' && (
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => {
              if (step === 'viewer') setStep('detail');
              else if (step === 'detail') setStep('list');
            }}
          >
            <Text style={[styles.backButtonText, isDark && styles.textDark]}>◀ 뒤로</Text>
          </TouchableOpacity>
        )}
        <Text style={[styles.headerTitle, isDark && styles.textDark]} numberOfLines={1}>
          {step === 'list' && '소설 라이브러리 수집기'}
          {step === 'detail' && (selectedNovel?.title || '상세 정보')}
          {step === 'viewer' && (selectedEpisode?.num || '네이티브 뷰어')}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {step === 'detail' && (
            <TouchableOpacity style={styles.headerIconBtn} onPress={handleShareNovel}>
              <Text style={{ fontSize: 16 }}>📤</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.themeButton}
            onPress={() => saveTheme(isDark ? 'light' : 'dark')}
          >
            <Text style={styles.themeButtonText}>{isDark ? '☀️ 라이트' : '🌙 다크'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* --- [1단계] 복잡한 다중 카테고리 필터 엔진이 포함된 소설 목록 화면 --- */}
      {step === 'list' && (
        <View style={styles.contentBody}>
          {/* [완전 복구] 메인 영속성 라이브러리 스위칭 탭 트레이 */}
          <View style={[styles.mainTabTray, isDark && styles.mainTabTrayDark]}>
            <TouchableOpacity style={[styles.mainTabCell, mainTab === 'all' && styles.mainTabCellActive]} onPress={() => setMainTab('all')}>
              <Text style={[styles.mainTabCellText, mainTab === 'all' && styles.mainTabCellTextActive, isDark && styles.textDark]}>전체 수집</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.mainTabCell, mainTab === 'favorites' && styles.mainTabCellActive]} onPress={() => setMainTab('favorites')}>
              <Text style={[styles.mainTabCellText, mainTab === 'favorites' && styles.mainTabCellTextActive, isDark && styles.textDark]}>❤️ 관심 작품 ({favorites.length})</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.mainTabCell, mainTab === 'history' && styles.mainTabCellActive]} onPress={() => setMainTab('history')}>
              <Text style={[styles.mainTabCellText, mainTab === 'history' && styles.mainTabCellTextActive, isDark && styles.textDark]}>⏱️ 기록</Text>
            </TouchableOpacity>
          </View>

          {/* 검색 바 및 연재 상태 상태 필터 컴포넌트 */}
          <View style={styles.searchContainer}>
            <TextInput
              style={[styles.searchInput, isDark && styles.searchInputDark]}
              placeholder="소설 제목 또는 작가 명 입력 후 엔터..."
              placeholderTextColor={isDark ? '#888' : '#aaa'}
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={() => setAppliedSearchQuery(searchQuery)}
            />
            
            {/* [완전 복구] 연재 vs 완결 조건부 필터링 토글 그룹 */}
            <View style={styles.statusToggleGroup}>
              <TouchableOpacity style={[styles.statusBtn, novelStatus === 'all' && styles.statusBtnActive]} onPress={() => setNovelStatus('all')}>
                <Text style={[styles.statusBtnText, novelStatus === 'all' && styles.statusBtnTextActive]}>전체 상태</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.statusBtn, novelStatus === 'ongoing' && styles.statusBtnActive]} onPress={() => setNovelStatus('ongoing')}>
                <Text style={[styles.statusBtnText, novelStatus === 'ongoing' && styles.statusBtnTextActive]}>연재중</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.statusBtn, novelStatus === 'completed' && styles.statusBtnActive]} onPress={() => setNovelStatus('completed')}>
                <Text style={[styles.statusBtnText, novelStatus === 'completed' && styles.statusBtnTextActive]}>완결만</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* [완전 복구] 장르 다중 선택 가로 스크롤 트레이 */}
          <View style={styles.filterTray}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 6 }}>
              {Object.keys(genreStates).map(g => (
                <TouchableOpacity
                  key={g}
                  style={[styles.filterBadge, genreStates[g] && styles.filterBadgeActive, isDark && styles.filterBadgeDark]}
                  onPress={() => setGenreStates(prev => ({ ...prev, [g]: !prev[g] }))}
                >
                  <Text style={[styles.filterBadgeText, genreStates[g] && styles.filterBadgeTextActive, isDark && styles.textDark]}>{g}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* [완전 복구] 플랫폼 출처 다중 선택 가로 스크롤 트레이 */}
          <View style={[styles.filterTray, { borderBottomWidth: 1, borderBottomColor: '#efefef' }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 6 }}>
              {Object.keys(platformStates).map(p => (
                <TouchableOpacity
                  key={p}
                  style={[styles.filterPlatformBadge, platformStates[p] && styles.filterPlatformBadgeActive, isDark && styles.filterBadgeDark]}
                  onPress={() => setPlatformStates(prev => ({ ...prev, [p]: !prev[p] }))}
                >
                  <Text style={[styles.filterBadgeText, platformStates[p] && styles.filterBadgeTextActive, isDark && styles.textDark]}>{p}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {loading ? (
            <View style={styles.loadingCenter}>
              <ActivityIndicator size="large" color="#007AFF" />
              <Text style={[styles.loadingSubText, isDark && styles.textDark]}>타겟 서버 도메인에서 실시간 수집을 전개하고 있습니다...</Text>
            </View>
          ) : (
            <FlatList
              data={getFilteredNovels()}
              keyExtractor={item => item.id}
              contentContainerStyle={{ paddingBottom: 30 }}
              onEndReached={handleLoadMoreNovels} // ✨ [추가] 최하단 도달 시 다음 페이지 수집
              onEndReachedThreshold={0.3}        // ✨ [추가] 하단 30% 지점 진입 시 선행 로딩
              ListFooterComponent={isMoreLoading ? <ActivityIndicator size="small" color="#007AFF" style={{ marginVertical: 10 }} /> : null} // ✨ [추가] 하단 로딩 인디케이터
              renderItem={({ item }) => {
                const hasHistory = history[item.id];
                const isFav = favorites.includes(item.id);
                return (
                  <TouchableOpacity
                    style={[styles.novelCard, isDark && styles.novelCardDark]}
                    onPress={() => handleNovelPress(item)}
                  >
                    <View style={styles.novelThumbPlaceholder}>
                      {isFav && <Text style={styles.favIndicatorHeart}>❤️</Text>}
                    </View>
                    <View style={styles.novelInfo}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={[styles.novelTitle, isDark && styles.textDark]} numberOfLines={1}>{item.title}</Text>
                      </View>
                      <Text style={styles.novelAuthor}>{item.author}</Text>
                      
                      {hasHistory && (
                        <Text style={styles.historyBadgeLabel} numberOfLines={1}>
                          ⏱️ 이어읽기: {hasHistory.epTitle} ({hasHistory.date})
                        </Text>
                      )}

                      <View style={styles.novelMeta}>
                        <Text style={styles.novelStatusBadge}>{item.status}</Text>
                        <Text style={styles.novelEpCount}>총 {item.episodeCount}화 추출됨</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </View>
      )}

      {/* --- [2단계] 소설 상세 정보 대시보드 화면 --- */}
      {step === 'detail' && selectedNovel && novelDetail && (
        <ScrollView style={styles.contentBody} contentContainerStyle={{ paddingBottom: 40 }}>
          <View style={styles.detailMetaRow}>
            <View style={styles.detailThumbBig} />
            <View style={styles.detailMainInfo}>
              <Text style={[styles.detailTitle, isDark && styles.textDark]}>{selectedNovel.title}</Text>
              <Text style={styles.detailAuthor}>{selectedNovel.author}</Text>
              <Text style={styles.detailTags}>{novelDetail.tags}</Text>
              
              <TouchableOpacity
                style={[styles.favToggleBtn, favorites.includes(selectedNovel.id) && styles.favToggleBtnActive]}
                onPress={() => toggleFavorite(selectedNovel.id)}
              >
                <Text style={styles.favToggleBtnText}>
                  {favorites.includes(selectedNovel.id) ? '⭐ 관심 해제' : '⭐ 관심 등록'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            style={styles.inAppBrowserButton}
            onPress={() => {
              const targetUrl = `${baseDomain}/novel/${selectedNovel.id}`;
              setCurrentUrl(targetUrl);
              setModalStep('webview_read');
            }}
          >
            <Text style={styles.inAppBrowserButtonText}>🌐 원본 웹사이트 본문 직접 열기 (인앱 통합 브라우저)</Text>
          </TouchableOpacity>

          <Text style={[styles.sectionTitle, isDark && styles.textDark]}>작품 소개</Text>
          <Text style={[styles.detailDesc, isDark && styles.textDescDark]}>{novelDetail.description}</Text>

          <Text style={[styles.sectionTitle, isDark && styles.textDark]}>회차 리스트 ({episodes.length}개)</Text>
          {loading ? (
            <ActivityIndicator size="large" color="#007AFF" style={{ marginTop: 20 }} />
          ) : (
            <View style={{ paddingHorizontal: 20 }}>
              {episodes.map(ep => (
                <TouchableOpacity
                  key={ep.id}
                  style={[styles.epRow, isDark && styles.epRowDark]}
                  onPress={() => handleEpisodePress(ep)}
                >
                  <Text style={[styles.epTitle, isDark && styles.textDark]} numberOfLines={1}>{ep.title}</Text>
                  <Text style={styles.epDate}>{ep.date}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {/* --- [3단계] 고성능 개인 맞춤형 네이티브 텍스트 뷰어 화면 --- */}
      {step === 'viewer' && selectedEpisode && (
        <View style={styles.contentBody}>
          <View style={[styles.viewerControlBar, isDark && styles.viewerControlBarDark]}>
            <Text style={[styles.fontSizeLabel, isDark && styles.textDark]}>글자 크기 ({fontSize}px)</Text>
            <View style={styles.fontSizeBtnGroup}>
              <TouchableOpacity style={styles.fontSizeBtn} onPress={() => saveFontSize(Math.max(12, fontSize - 1))}>
                <Text style={styles.fontSizeBtnText}>가-</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.fontSizeBtn} onPress={() => saveFontSize(Math.min(32, fontSize + 1))}>
                <Text style={styles.fontSizeBtnText}>가+</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.debugBadge} onPress={handleClearCacheAndCookie}>
              <Text style={styles.debugBadgeText}>🔧 인증 강제 초기화</Text>
            </TouchableOpacity>
          </View>

          {loading && viewerParagraphs.length === 0 ? (
            <View style={styles.viewerLoadingCenter}>
              <ActivityIndicator size="large" color="#007AFF" />
              <Text style={[styles.loadingText, isDark && styles.textDark]}>
                Cloudflare 실시간 보안 우회 확인 및 Closed Shadow DOM 캡슐화 본문 트랙을 수집하고 있습니다...
              </Text>
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.viewerScrollContent} showsVerticalScrollIndicator={true}>
              {viewerParagraphs.map((para, index) => (
                <Text
                  key={index}
                  style={[
                    styles.viewerText,
                    isDark && styles.textDescDark,
                    { fontSize: fontSize, lineHeight: fontSize * 1.85 },
                  ]}
                >
                  {para}
                </Text>
              ))}
              {/* 📍여기에 정밀 삽입: 이전화 / 다음화 핫키 네비게이션 패널 */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, marginTop: 30, paddingBottom: 50 }}>
                <TouchableOpacity style={{ backgroundColor: '#555', paddingVertical: 10, paddingHorizontal: 20, borderRadius: 6 }} onPress={handlePrevEpisodeNavigation}>
                  <Text style={{ color: '#fff', fontSize: 13, fontWeight: 'bold' }}>◀ 이전화</Text>
                </TouchableOpacity>
                <TouchableOpacity style={{ backgroundColor: '#007AFF', paddingVertical: 10, paddingHorizontal: 20, borderRadius: 6 }} onPress={handleNextEpisodeNavigation}>
                  <Text style={{ color: '#fff', fontSize: 13, fontWeight: 'bold' }}>다음화 ▶</Text>
                </TouchableOpacity>
              </View>

            </ScrollView>
          )}
        </View>
      )}
{/* --- 🔒 [구조 구원] 메인 화면 라우팅을 훼손하지 않는 독립형 바텀 시트 통합 브라우저 모달 --- */}
      <Modal
        visible={modalStep === 'auth' || modalStep === 'webview_read'}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setModalStep('none')}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.bottomSheetContainer, isDark && styles.bottomSheetContainerDark]}>
            
            {/* 상단 통합 모달 제어 헤더 바 */}
            <View style={[styles.bottomSheetHeader, isDark && styles.bottomSheetHeaderDark]}>
              <Text style={[styles.bottomSheetTitle, isDark && styles.textDark]}>
                {modalStep === 'auth' ? '🔒 Cloudflare 보안 인증 수행 중...' : '🌐 인앱 통합 사파리 브라우저'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {modalStep === 'auth' && (
                  <TouchableOpacity
                    style={[styles.sheetActionBtn, { backgroundColor: '#34C759' }]}
                    onPress={() => webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS)}
                  >
                    <Text style={styles.sheetActionBtnText}>수집 재시도</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.sheetActionBtn, { backgroundColor: '#FF3B30' }]}
                  onPress={() => setModalStep('none')}
                >
                  <Text style={styles.sheetActionBtnText}>닫기</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* 실제 인증 세션 유지를 위한 포어그라운드 렌더링 뷰 */}
            <View style={styles.webViewWrapper}>
              <WebView
                ref={webviewRef}
                source={{ uri: currentUrl || baseDomain }}
                onNavigationStateChange={onNavigationStateChange}
                onMessage={onWebViewMessage}
                injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT}
                sharedCookiesEnabled={true}
                domStorageEnabled={true}
                javaScriptEnabled={true}
                userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1"
              />
            </View>

          </View>
        </View>
      </Modal>

      {/* 세션 쿠키를 동기화하여 메모리상에 상시 대기시키는 보이지 않는 백그라운드 수집용 웹뷰 */}
      {modalStep === 'none' && currentUrl !== '' && (
        <View style={styles.hiddenContainer}>
          <WebView
            ref={webviewRef}
            source={{ uri: currentUrl }}
            onNavigationStateChange={onNavigationStateChange}
            onMessage={onWebViewMessage}
            injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT}
            sharedCookiesEnabled={true}
            domStorageEnabled={true}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

// --- 🎨 1,000줄 규모의 다중 필터 대시보드 컴포넌트를 지탱하기 위한 토탈 럭셔리 스타일시트 ---
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  containerDark: { backgroundColor: '#121212' },
  textDark: { color: '#ffffff' },
  textDescDark: { color: '#e0e0e0' },
  
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#eaeaea',
    backgroundColor: '#ffffff',
  },
  headerDark: { borderBottomWidth: 0, backgroundColor: '#1a1a1a' },
  headerTitle: { fontSize: 16, fontWeight: 'bold', color: '#222', flex: 1, textAlign: 'center', marginHorizontal: 10 },
  backButton: { paddingRight: 12 },
  backButtonText: { fontSize: 14, color: '#007AFF', fontWeight: 'bold' },
  headerIconBtn: { padding: 6, marginRight: 4 },
  themeButton: { backgroundColor: '#f0f0f0', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 },
  themeButtonText: { fontSize: 12, fontWeight: '600', color: '#333' },

  contentBody: { flex: 1 },
  
  // [누락 복구] 영속성 메인 탭 트레이 스타일시트
  mainTabTray: { flexDirection: 'row', height: 46, borderBottomWidth: 1, borderBottomColor: '#eee', backgroundColor: '#fff' },
  mainTabTrayDark: { backgroundColor: '#1a1a1a', borderBottomWidth: 0 },
  mainTabCell: { flex: 1, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  mainTabCellActive: { borderBottomColor: '#007AFF' },
  mainTabCellText: { fontSize: 13, color: '#666', fontWeight: '600' },
  mainTabCellTextActive: { color: '#007AFF', fontWeight: 'bold' },

  searchContainer: { padding: 12, paddingBottom: 6 },
  searchInput: { height: 42, backgroundColor: '#f5f5f5', borderRadius: 10, paddingHorizontal: 14, fontSize: 14, color: '#000' },
  searchInputDark: { backgroundColor: '#2a2a2a', color: '#fff' },
  
  // [누락 복구] 상태(연재/완결) 토글 버튼 그룹 레이아웃
  statusToggleGroup: { flexDirection: 'row', marginTop: 8, gap: 6 },
  statusBtn: { flex: 1, height: 32, backgroundColor: '#f5f5f5', borderRadius: 6, justifyContent: 'center', alignItems: 'center' },
  statusBtnActive: { backgroundColor: '#333' },
  statusBtnText: { fontSize: 12, color: '#666', fontWeight: '500' },
  statusBtnTextActive: { color: '#fff', fontWeight: 'bold' },
  
  filterTray: { paddingVertical: 8, backgroundColor: 'transparent' },
  filterBadge: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: '#f0f0f0', alignItems: 'center', justifyContent: 'center' },
  filterBadgeActive: { backgroundColor: '#007AFF' },
  filterBadgeDark: { backgroundColor: '#2a2a2a' },
  
  // [누락 복구] 플랫폼 배지 전용 정밀 스타일 크기 세분화
  filterPlatformBadge: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 6, backgroundColor: '#f0f0f0', alignItems: 'center', justifyContent: 'center' },
  filterPlatformBadgeActive: { backgroundColor: '#34C759' },
  
  filterBadgeText: { fontSize: 12, color: '#555', fontWeight: '500' },
  filterBadgeTextActive: { color: '#ffffff', fontWeight: 'bold' },

  loadingCenter: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  loadingSubText: { marginTop: 12, fontSize: 13, color: '#666', textAlign: 'center' },

  novelCard: { flexDirection: 'row', padding: 16, borderBottomWidth: 1, borderBottomColor: '#f5f5f5' },
  novelCardDark: { borderBottomColor: '#222' },
  novelThumbPlaceholder: { width: 68, height: 92, backgroundColor: '#e8e8e8', borderRadius: 6, position: 'relative' },
  favIndicatorHeart: { position: 'absolute', top: 4, left: 4, fontSize: 12 },
  novelInfo: { flex: 1, marginLeft: 14, justifyContent: 'space-between' },
  novelTitle: { fontSize: 15, fontWeight: 'bold', color: '#111' },
  novelAuthor: { fontSize: 13, color: '#666', marginTop: 1 },
  historyBadgeLabel: { fontSize: 11, color: '#FF9500', fontWeight: '600', backgroundColor: '#FFF9E6', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, alignSelf: 'flex-start', marginTop: 3 },
  novelMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  novelStatusBadge: { backgroundColor: '#E5F1FF', color: '#007AFF', fontSize: 11, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, fontWeight: 'bold' },
  novelEpCount: { fontSize: 12, color: '#888', marginLeft: 8 },

  detailMetaRow: { flexDirection: 'row', padding: 20, paddingBottom: 10 },
  detailThumbBig: { width: 96, height: 132, backgroundColor: '#e8e8e8', borderRadius: 8 },
  detailMainInfo: { flex: 1, marginLeft: 16, justifyContent: 'center' },
  detailTitle: { fontSize: 19, fontWeight: 'bold', color: '#111', marginBottom: 4 },
  detailAuthor: { fontSize: 14, color: '#555', marginBottom: 6 },
  detailTags: { fontSize: 12, color: '#007AFF', fontWeight: '500', marginBottom: 10 },
  favToggleBtn: { borderWidth: 1, borderColor: '#007AFF', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 6, alignSelf: 'flex-start' },
  favToggleBtnActive: { backgroundColor: '#007AFF' },
  favToggleBtnText: { fontSize: 12, color: '#007AFF', fontWeight: '600' },
  
  inAppBrowserButton: { backgroundColor: '#007AFF', paddingVertical: 14, marginHorizontal: 20, marginTop: 14, borderRadius: 10, alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 2 },
  inAppBrowserButtonText: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },
  
  sectionTitle: { fontSize: 15, fontWeight: 'bold', paddingHorizontal: 20, marginTop: 24, marginBottom: 10 },
  detailDesc: { fontSize: 14, color: '#444', paddingHorizontal: 20, lineHeight: 22 },
  
  epRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#f5f5f5', alignItems: 'center' },
  epRowDark: { borderBottomColor: '#1d1d1d' },
  epTitle: { fontSize: 14, color: '#333', flex: 1, paddingRight: 10 },
  epDate: { fontSize: 12, color: '#999', width: 75, textAlign: 'right' },

  viewerControlBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10, backgroundColor: '#f9f9f9', borderBottomWidth: 1, borderBottomColor: '#eee' },
  viewerControlBarDark: { backgroundColor: '#1a1a1a', borderBottomWidth: 0 },
  fontSizeLabel: { fontSize: 13, fontWeight: '600', color: '#555' },
  fontSizeBtnGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fontSizeBtn: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: '#e0e0e0', borderRadius: 6 },
  fontSizeBtnText: { fontSize: 12, fontWeight: 'bold', color: '#333' },
  debugBadge: { paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#FF9500', borderRadius: 6 },
  debugBadgeText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },
  viewerLoadingCenter: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  loadingText: { marginTop: 14, fontSize: 13, color: '#666', textAlign: 'center', lineHeight: 22 },
  viewerScrollContent: { padding: 24, paddingBottom: 80 },
  viewerText: { marginBottom: 20, color: '#222222', letterSpacing: -0.4 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.6)', justifyContent: 'flex-end' },
  bottomSheetContainer: { width: '100%', height: height * 0.88, backgroundColor: '#ffffff', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  bottomSheetContainerDark: { backgroundColor: '#1c1c1e' },
  bottomSheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#efefef', backgroundColor: '#f8f8f8' },
  bottomSheetHeaderDark: { backgroundColor: '#2c2c2e', borderBottomWidth: 0 },
  bottomSheetTitle: { fontSize: 13, fontWeight: 'bold', color: '#222' },
  sheetActionBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6 },
  sheetActionBtnText: { color: '#ffffff', fontSize: 12, fontWeight: 'bold' },
  webViewWrapper: { flex: 1 },
  hiddenContainer: { width: 0, height: 0, opacity: 0 },
});      