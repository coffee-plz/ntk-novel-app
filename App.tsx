import React, { useRef, useState, useEffect } from 'react';
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView, Modal, TextInput, Alert, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Slider from '@react-native-community/slider';

interface Novel { id: string; title: string; author: string; status: string; episodeCount: number; genre: string; thumbnailUrl: string; }
interface Episode { id: string; num: string; title: string; date: string; href: string; }
interface NovelDetail { description: string; tags: string; thumbnail: string; }
type FilterState = 'none' | 'include' | 'exclude';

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
};

const INJECTED_BEFORE_CONTENT = `
(function() {
  const originalAttachShadow = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function(init) {
    if (init && init.mode === 'closed') { init.mode = 'open'; }
    return originalAttachShadow.call(this, init);
  };
})();
true;
`;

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

const buildFilterParams = (genreStates: Record<string, FilterState>, platformStates: Record<string, FilterState>, tagStates: Record<string, FilterState>): string => {
  const formatLayer = (states: Record<string, FilterState>) => {
    const parts: string[] = [];
    Object.entries(states).forEach(([value, state]) => {
      if (state === 'include') parts.push(value);
      else if (state === 'exclude') parts.push(`-${value}`);
    });
    return parts.length > 0 ? encodeURIComponent(parts.join(',')) : '';
  };
  const gParam = formatLayer(genreStates);
  const pParam = formatLayer(platformStates);
  const tParam = formatLayer(tagStates);
  let queryStr = '';
  if (gParam) queryStr += `&g=${gParam}`;
  if (pParam) queryStr += `&p=${pParam}`;
  if (tParam) queryStr += `&t=${tParam}`;
  return queryStr;
};

const makeFetchNovelsJS = (page: number, status: string, genreStates: Record<string, FilterState>, platformStates: Record<string, FilterState>, tagStates: Record<string, FilterState>, search: string = '') => {
  const filterParams = buildFilterParams(genreStates, platformStates, tagStates);
  const searchParam = search ? `&q=${encodeURIComponent(search)}` : '';
  const url = `/api/novel-list?status=${status}${filterParams}${searchParam}&page=${page}&pageSize=20&withTotal=1`;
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
  `;
};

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
`;

export default function App() {
  const webviewRef = useRef<WebView>(null);
  const readerScrollRef = useRef<ScrollView>(null);

  const [baseDomain, setBaseDomain] = useState('https://sbxh1.com');
  const [targetUrl, setTargetUrl] = useState<string>('https://sbxh1.com'); 
  const [webViewCustomUA, setWebViewCustomUA] = useState<string | undefined>(undefined);
  const [clearCacheKey, setClearCacheKey] = useState(0);

  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth');
  const [showChallenge, setShowChallenge] = useState(false); 
  const [novels, setNovels] = useState<Novel[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [novelStatus, setNovelStatus] = useState('favorites'); 
  
  const [genreStates, setGenreStates] = useState<Record<string, FilterState>>({});
  const [platformStates, setPlatformStates] = useState<Record<string, FilterState>>({});
  const [tagStates, setTagStates] = useState<Record<string, FilterState>>({});
  const [filterModalTab, setFilterModalTab] = useState<'genres' | 'platforms' | 'tags'>('genres');

  const [searchQuery, setSearchQuery] = useState('');
  const [appliedSearchQuery, setAppliedSearchQuery] = useState('');

  const [showGenreModal, setShowGenreModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [inputDomain, setInputDomain] = useState('https://sbxh1.com');

  const [isMoreLoading, setIsMoreLoading] = useState(false);
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [novelDetail, setNovelDetail] = useState<NovelDetail | null>(null);
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
  const [readerText, setReaderText] = useState('');
  const [readHistory, setReadHistory] = useState<Record<string, Episode>>({});
  const [favorites, setFavorites] = useState<Novel[]>([]);

  const fetchedRef = useRef(false);
  const [showReaderUI, setShowReaderUI] = useState(true);
  const [contentHeight, setContentHeight] = useState(0);
  const [scrollViewHeight, setScrollViewHeight] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0); 
  const isSliderMoving = useRef(false); 
  const [readerFontSize, setReaderFontSize] = useState(17);

  // 🌟 고정식 iOS 모바일 순정 사파리 유저에이전트 지정
  useEffect(() => {
    if (Platform.OS === 'ios') {
      setWebViewCustomUA("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1");
    }
  }, []);

  const saveReadingPosition = async (yOffset: number) => {
    if (!selectedNovel || !selectedEpisode) return;
    const storageKey = `SAVED_POS_${selectedNovel.id}_${selectedEpisode.id}`;
    try { await AsyncStorage.setItem(storageKey, String(yOffset)); } catch (e) { console.log(e); }
  };

  const loadReadingPosition = async () => {
    if (!selectedNovel || !selectedEpisode) return;
    const storageKey = `SAVED_POS_${selectedNovel.id}_${selectedEpisode.id}`;
    try {
      const savedOffset = await AsyncStorage.getItem(storageKey);
      if (savedOffset !== null && readerScrollRef.current) {
        const offsetNumber = parseFloat(savedOffset);
        setTimeout(() => { readerScrollRef.current?.scrollTo({ y: offsetNumber, animated: false }); }, 180);
      }
    } catch (e) { console.log(e); }
  };

  useEffect(() => {
    if (step === 'reader' && readerText) { loadReadingPosition(); }
  }, [step, readerText]);

  useEffect(() => {
    (async () => {
      try {
        const savedHistory = await AsyncStorage.getItem('novelReadHistory');
        if (savedHistory) setReadHistory(JSON.parse(savedHistory));
        const savedDarkMode = await AsyncStorage.getItem('isDarkMode');
        if (savedDarkMode) setIsDarkMode(JSON.parse(savedDarkMode));
        const savedFontSize = await AsyncStorage.getItem('readerFontSize');
        if (savedFontSize) setReaderFontSize(Number(savedFontSize));
        const savedDomain = await AsyncStorage.getItem('baseDomain');
        if (savedDomain) {
          setBaseDomain(savedDomain);
          setInputDomain(savedDomain);
          setTargetUrl(savedDomain);
        }
        const savedFavorites = await AsyncStorage.getItem('novelFavorites');
        if (savedFavorites) setFavorites(JSON.parse(savedFavorites));
      } catch (e) { console.log(e); }
    })();
  }, []);

  const changeFontSize = async (amount: number) => {
    const nextSize = Math.max(12, Math.min(30, readerFontSize + amount));
    setReaderFontSize(nextSize);
    try { await AsyncStorage.setItem('readerFontSize', String(nextSize)); } catch (e) { console.log(e); }
  };

  const reloadNovels = (status: string, gStates: Record<string, FilterState>, pStates: Record<string, FilterState>, tStates: Record<string, FilterState>, search: string) => {
    if (status === 'favorites') { setStep('list'); return; }
    setNovels([]);
    setPage(1);
    setHasMore(true);
    setStep('loading');
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, status, gStates, pStates, tStates, search));
  };

  const switchStatus = (status: string) => {
    if (status === novelStatus) return;
    setNovelStatus(status);
    reloadNovels(status, genreStates, platformStates, tagStates, appliedSearchQuery);
  };

  const toggleFavorite = async (novel: Novel) => {
    try {
      const isFav = favorites.some(fav => fav.id === novel.id);
      let updatedFavorites = isFav ? favorites.filter(fav => fav.id !== novel.id) : [...favorites, novel];
      setFavorites(updatedFavorites);
      await AsyncStorage.setItem('novelFavorites', JSON.stringify(updatedFavorites));
    } catch (e) { console.log(e); }
  };

  const handleSearch = () => {
    const targetStatus = novelStatus === 'favorites' ? 'ongoing-or-hiatus' : novelStatus;
    setNovelStatus(targetStatus);
    setAppliedSearchQuery(searchQuery);
    reloadNovels(targetStatus, genreStates, platformStates, tagStates, searchQuery);
  };

  const clearSearch = () => {
    setSearchQuery('');
    setAppliedSearchQuery('');
    reloadNovels(novelStatus, genreStates, platformStates, tagStates, '');
  };

  const toggleFilterItem = (tab: 'genres' | 'platforms' | 'tags', value: string) => {
    const setter = tab === 'genres' ? setGenreStates : tab === 'platforms' ? setPlatformStates : setTagStates;
    setter(prev => {
      const current = prev[value] || 'none';
      const next: FilterState = current === 'none' ? 'include' : current === 'include' ? 'exclude' : 'none';
      const newStates = { ...prev, [value]: next };
      if (next === 'none') delete newStates[value];
      return newStates;
    });
  };

  const applyFilters = () => {
    setShowGenreModal(false);
    const targetStatus = novelStatus === 'favorites' ? 'ongoing-or-hiatus' : novelStatus;
    setNovelStatus(targetStatus);
    reloadNovels(targetStatus, genreStates, platformStates, tagStates, appliedSearchQuery);
  };

  const saveReadHistory = async (novelId: string, episode: Episode) => {
    try {
      const newHistory = { ...readHistory, [novelId]: episode };
      setReadHistory(newHistory);
      await AsyncStorage.setItem('novelReadHistory', JSON.stringify(newHistory));
    } catch (e) { console.log(e); }
  };

  const toggleDarkMode = async () => {
    try {
      const nextMode = !isDarkMode;
      setIsDarkMode(nextMode);
      await AsyncStorage.setItem('isDarkMode', JSON.stringify(nextMode));
    } catch (e) { console.log(e); }
  };

  const saveSettings = async () => {
    try {
      let formattedDomain = inputDomain.trim();
      if (!formattedDomain.startsWith('http://') && !formattedDomain.startsWith('https://')) formattedDomain = 'https://' + formattedDomain;
      if (formattedDomain.endsWith('/')) formattedDomain = formattedDomain.slice(0, -1);

      if (formattedDomain !== baseDomain) {
        setBaseDomain(formattedDomain);
        setInputDomain(formattedDomain);
        setTargetUrl(formattedDomain);
        await AsyncStorage.setItem('baseDomain', formattedDomain);
        fetchedRef.current = false;
        setStep('auth');
        setNovels([]);
        webviewRef.current?.reload();
      }
      setShowSettingsModal(false);
    } catch (e) { console.log(e); }
  };

  const handleClearCacheAndCookie = () => {
    Alert.alert("초기화", "모든 세션 캐시가 삭제됩니다.", [
      { text: "취소", style: "cancel" },
      { text: "실행", style: "destructive", onPress: () => {
        webviewRef.current?.clearCache?.(true);
        fetchedRef.current = false;
        setNovels([]);
        setStep('auth');
        setShowSettingsModal(false);
        setClearCacheKey(prev => prev + 1);
      }}
    ]);
  };

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'novels') {
        const newNovels = msg.data.novels || [];
        setHasMore(newNovels.length >= 20);
        setNovels(msg.page === 1 ? newNovels : [...novels, ...newNovels]);
        setPage(msg.page);
        setIsMoreLoading(false);
        setStep('list');
      } else if (msg.type === 'episodes') {
        setEpisodes(msg.data.items);
        setNovelDetail(msg.data.info);
        setStep('episodes');
      } else if (msg.type === 'reader') {
        setReaderText(msg.text);
        setScrollProgress(0);
        setStep('reader');
      } else if (msg.type === 'error') {
        setIsMoreLoading(false);
        setHasMore(false);
        if (step === 'loading') setStep('list');
      }
    } catch (e) { console.log(e); }
  };

  // 🌟 초강력 초정밀 감지 필터로 업그레이드된 내비게이션 관리자
  const onNavigationStateChange = (navState: any) => {
    const hasCloudflareTitle = 
      navState.title?.includes('Just a moment') || 
      navState.title?.includes('잠시만') ||
      navState.title?.includes('Cloudflare') ||
      (navState.loading && (navState.title === '' || navState.title === 'about:blank'));

    const hasCloudflareUrl = 
      navState.url.includes('challenges.cloudflare.com') || 
      navState.url.includes('chk_jschl');

    const isChallenge = hasCloudflareTitle || hasCloudflareUrl;
    
    if (isChallenge) {
      setShowChallenge(true); 
    }

    const domainKey = baseDomain.replace(/^https?:\/\//, '');
    if (!fetchedRef.current && navState.title && !isChallenge && navState.url.includes(domainKey)) {
      fetchedRef.current = true;
      setShowChallenge(false); 
      if (novelStatus !== 'favorites') {
        webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery));
      } else {
        setStep('list');
      }
    }
    if (!isChallenge && navState.url.includes('/novel/') && navState.url.split('/').length > 5) {
      webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS);
    }
  };

  const loadMoreNovels = () => {
    if (novelStatus === 'favorites' || isMoreLoading || !hasMore || step !== 'list') return;
    setIsMoreLoading(true);
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(page + 1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery));
  };

  const fetchEpisodes = (novel: Novel) => {
    setSelectedNovel(novel);
    setStep('loading');
    setNovelDetail(null);
    webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(novel.id));
  };

  const openReader = (episode: Episode) => {
    if (selectedNovel) saveReadHistory(selectedNovel.id, episode);
    setSelectedEpisode(episode);
    setStep('loading');
    setReaderText('');
    setShowReaderUI(true);
    const targetUrl = episode.href.startsWith('http') ? episode.href : `${baseDomain}${episode.href}`;
    webviewRef.current?.injectJavaScript(`window.location.href = "${targetUrl}";`);
  };

  const handleScrollEvent = (event: any) => {
    if (isSliderMoving.current) return;
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const maxScrollY = contentSize.height - layoutMeasurement.height;
    if (maxScrollY > 0) setScrollProgress(Math.floor((contentOffset.y / maxScrollY) * 100));
  };

  const handleSliderValueChange = (value: number) => {
    setScrollProgress(value);
    const maxScrollY = contentHeight - scrollViewHeight;
    if (maxScrollY > 0 && readerScrollRef.current) {
      readerScrollRef.current.scrollTo({ y: (value / 100) * maxScrollY, animated: false });
    }
  };

  // 🌟 비상 수동 해제 버튼 트리거 함수
  const triggerManualBypass = () => {
    setTargetUrl(`${baseDomain}?manual_auth=${Date.now()}`);
    setShowChallenge(true);
  };

  const manualBypassComplete = () => {
    setShowChallenge(false);
    fetchedRef.current = false;
    setTargetUrl(`${baseDomain}?auth_refresh=${Date.now()}`);
  };

  const displayNovels = novelStatus === 'favorites' ? favorites : novels;

  return (
    <SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
      <StatusBar style={isDarkMode ? "light" : "dark"} />

      {/* 📱 1. 메인 본진 레이아웃 */}
      <View style={{ flex: 1 }}>
        <View style={[styles.header, isDarkMode && styles.headerDark]}>
          {step !== 'list' && (
            <TouchableOpacity onPress={() => setStep(step === 'reader' ? 'episodes' : 'list')}>
              <Text style={styles.backBtn}>◀ 뒤로</Text>
            </TouchableOpacity>
          )}
          <Text style={[styles.headerTitle, isDarkMode && styles.textDark]}>
            {step === 'episodes' ? selectedNovel?.title : step === 'reader' ? selectedEpisode?.title : '소설 리더 앱'}
          </Text>
          <TouchableOpacity onPress={() => setShowSettingsModal(true)}>
            <Text style={styles.settingsBtn}>⚙️</Text>
          </TouchableOpacity>
        </View>

        {step === 'auth' && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#007AFF" />
            <Text style={[styles.infoText, isDarkMode && styles.textDark]}>서버 우회 동기화 확인 중...</Text>
            {/* 인증 확인 단계에서도 안 풀리면 수동으로 켤 수 있도록 배치 */}
            <TouchableOpacity style={styles.emergencyRowBtn} onPress={triggerManualBypass}>
              <Text style={styles.emergencyRowBtnText}>🔑 강제 수동 우회 창 열기</Text>
            </TouchableOpacity>
          </View>
        )}

        {step === 'loading' && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#007AFF" />
            <Text style={[styles.infoText, isDarkMode && styles.textDark]}>데이터를 파싱하고 있습니다...</Text>
          </View>
        )}

        {step === 'list' && (
          <View style={{ flex: 1 }}>
            <View style={styles.searchRow}>
              <TextInput style={[styles.searchInput, isDarkMode && styles.searchInputDark]} placeholder="작품 검색..." value={searchQuery} onChangeText={setSearchQuery} onSubmitEditing={handleSearch} placeholderTextColor="#888" />
              {appliedSearchQuery ? <TouchableOpacity onPress={clearSearch} style={styles.clearSearch}><Text style={{color:'#fff'}}>X</Text></TouchableOpacity> : null}
              <TouchableOpacity style={styles.searchBtn} onPress={handleSearch}><Text style={{color:'#fff', fontWeight:'bold'}}>검색</Text></TouchableOpacity>
              <TouchableOpacity style={styles.filterTrigger} onPress={() => setShowGenreModal(true)}><Text style={{color:'#fff'}}>필터</Text></TouchableOpacity>
            </View>

            {/* 🚨 타치요미식 수동 비상 차단 우회 버튼 (검색 영역 바로 밑 배치) */}
            <TouchableOpacity style={styles.emergencyRowBtn} onPress={triggerManualBypass}>
              <Text style={styles.emergencyRowBtnText}>⚠️ 데이터가 안 나오나요? Cloudflare 수동 인증하기</Text>
            </TouchableOpacity>

            <View style={styles.tabRow}>
              {['favorites', 'ongoing', 'completed'].map(st => (
                <TouchableOpacity key={st} style={[styles.tab, novelStatus === st && styles.tabActive]} onPress={() => switchStatus(st)}>
                  <Text style={[styles.tabText, novelStatus === st && styles.tabTextActive]}>{st === 'favorites' ? '★ 즐겨찾기' : st === 'ongoing' ? '연재' : '완결'}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <FlatList
              data={displayNovels}
              keyExtractor={(item, idx) => item.id || String(idx)}
              onEndReached={loadMoreNovels}
              onEndReachedThreshold={0.4}
              renderItem={({ item }) => (
                <View style={[styles.novelItem, isDarkMode && styles.novelItemDark]}>
                  <TouchableOpacity style={{ flex: 1 }} onPress={() => fetchEpisodes(item)}>
                    <Text style={[styles.titleText, isDarkMode && styles.textDark]}>{item.title}</Text>
                    <Text style={styles.authorText}>{item.author} | {item.genre} ({item.episodeCount}화)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => toggleFavorite(item)} style={styles.favBtn}>
                    <Text style={{ fontSize: 18 }}>{favorites.some(f => f.id === item.id) ? '★' : '☆'}</Text>
                  </TouchableOpacity>
                </View>
              )}
              ListFooterComponent={isMoreLoading ? <ActivityIndicator size="small" style={{ margin: 15 }} /> : null}
            />
          </View>
        )}

        {step === 'episodes' && (
          <View style={{ flex: 1 }}>
            {novelDetail && (
              <View style={[styles.detailHeader, isDarkMode && styles.detailHeaderDark]}>
                <Text style={[styles.descText, isDarkMode && styles.textDarkGrey]}>{novelDetail.description}</Text>
                <Text style={styles.tagText}>{novelDetail.tags}</Text>
              </View>
            )}
            <FlatList
              data={episodes}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity style={[styles.epItem, isDarkMode && styles.epItemDark]} onPress={() => openReader(item)}>
                  <Text style={[styles.epTitle, isDarkMode && styles.textDark]}>{item.num}화 - {item.title}</Text>
                  <Text style={styles.epDate}>{item.date}</Text>
                </TouchableOpacity>
              )}
            />
          </View>
        )}

        {step === 'reader' && (
          <View style={{ flex: 1, backgroundColor: isDarkMode ? '#1a1a1a' : '#fff' }}>
            <ScrollView 
              ref={readerScrollRef}
              style={styles.readerScroll} 
              contentContainerStyle={styles.readerContentFixed}
              scrollEventThrottle={16}
              onScroll={handleScrollEvent}
              onContentSizeChange={(_, h) => setContentHeight(h)}
              onLayout={(e) => setScrollViewHeight(e.nativeEvent.layout.height)}
            >
              <TouchableOpacity activeOpacity={1} onPress={() => setShowReaderUI(!showReaderUI)}>
                <Text style={[styles.viewerText, { fontSize: readerFontSize }, isDarkMode && styles.textDark]}>
                  {readerText || '본문을 불러오는 중이거나 데이터가 비어있습니다.'}
                </Text>
              </TouchableOpacity>
            </ScrollView>

            {showReaderUI && (
              <View style={[styles.readerUIBottom, isDarkMode && styles.readerUIBottomDark]}>
                <View style={styles.fontSizeRow}>
                  <TouchableOpacity style={styles.fontBtn} onPress={() => changeFontSize(-1)}><Text style={{color:'#fff'}}>A-</Text></TouchableOpacity>
                  <Text style={[styles.fontIndicator, isDarkMode && styles.textDark]}>글자 크기: {readerFontSize}</Text>
                  <TouchableOpacity style={styles.fontBtn} onPress={() => changeFontSize(1)}><Text style={{color:'#fff'}}>A+</Text></TouchableOpacity>
                </View>
                <View style={styles.sliderRow}>
                  <Text style={[styles.progressText, isDarkMode && styles.textDark]}>{scrollProgress}%</Text>
                  <Slider
                    style={{ flex: 1, height: 40 }}
                    minimumValue={0}
                    maximumValue={100}
                    step={1}
                    value={scrollProgress}
                    onSlidingStart={() => { isSliderMoving.current = true; }}
                    onSlidingComplete={(v) => { isSliderMoving.current = false; handleSliderValueChange(v); }}
                    minimumTrackTintColor="#007AFF"
                    maximumTrackTintColor={isDarkMode ? "#555" : "#ccc"}
                  />
                </View>
              </View>
            )}
          </View>
        )}
      </View>

      {/* 🚀 2. [타치요미 모드] 하단 슬라이드 업 풀 스크린 인증 웹뷰 팝업 */}
      <Modal visible={showChallenge} animationType="slide" presentationStyle="overFullScreen">
        <SafeAreaView style={styles.tachiyomiContainer}>
          <View style={styles.tachiyomiHeader}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={styles.tachiyomiTitle}>Cloudflare 보안 해제 중</Text>
              <Text style={styles.tachiyomiSub} numberOfLines={1}>체크박스가 보이면 눌러서 인증을 완료하세요.</Text>
            </View>
            <TouchableOpacity style={styles.tachiyomiDoneBtn} onPress={manualBypassComplete}>
              <Text style={styles.tachiyomiDoneBtnText}>인증 완료</Text>
            </TouchableOpacity>
          </View>
          
          <View style={styles.tachiyomiWebviewWrapper}>
            <WebView
              key={clearCacheKey}
              ref={webviewRef}
              style={{ flex: 1 }}
              source={{ uri: targetUrl }} 
              userAgent={webViewCustomUA}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              sharedCookiesEnabled={clearCacheKey === 0}
              thirdPartyCookiesEnabled={clearCacheKey === 0}
              incognito={clearCacheKey > 0}
              cacheEnabled={clearCacheKey === 0}
              originWhitelist={['*']}
              onNavigationStateChange={onNavigationStateChange}
              onMessage={onMessage}
              injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT}
            />
          </View>
        </SafeAreaView>
      </Modal>

      {/* 필터 선택 장르 모달 */}
      <Modal visible={showGenreModal} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
          <View style={[styles.modalHeader, isDarkMode && styles.modalHeaderDark]}>
            <TouchableOpacity onPress={() => setShowGenreModal(false)}><Text style={styles.modalCancel}>취소</Text></TouchableOpacity>
            <Text style={[styles.modalTitle, isDarkMode && styles.textDark]}>필터 선택</Text>
            <TouchableOpacity onPress={applyFilters}><Text style={styles.modalApply}>적용</Text></TouchableOpacity>
          </View>
          <View style={styles.modalTabRow}>
            {(['genres', 'platforms', 'tags'] as const).map(tab => (
              <TouchableOpacity key={tab} style={[styles.modalSubTab, filterModalTab === tab && styles.modalSubTabActive]} onPress={() => setFilterModalTab(tab)}>
                <Text style={[styles.modalSubTabText, isDarkMode && styles.textDark]}>{tab.toUpperCase()}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <ScrollView contentContainerStyle={styles.genreGrid}>
            {FILTER_DATA[filterModalTab].map(item => {
              const currentStates = filterModalTab === 'genres' ? genreStates : filterModalTab === 'platforms' ? platformStates : tagStates;
              const state = currentStates[item.value] || 'none';
              return (
                <TouchableOpacity key={item.value} style={[styles.genreChip, state === 'include' && styles.genreChipInclude, state === 'exclude' && styles.genreChipExclude]} onPress={() => toggleFilterItem(filterModalTab, item.value)}>
                  <Text style={[styles.genreChipText, state !== 'none' && styles.genreChipTextActive]}>{state === 'include' ? '✓ ' : state === 'exclude' ? '✕ ' : ''}{item.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* 환경설정 모달 */}
      <Modal visible={showSettingsModal} animationType="fade" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.settingsBox, isDarkMode && styles.settingsBoxDark]}>
            <Text style={[styles.settingsTitle, isDarkMode && styles.textDark]}>설정</Text>
            <TouchableOpacity style={styles.toggleBtn} onPress={toggleDarkMode}><Text style={{color:'#fff'}}>{isDarkMode ? '다크모드 ON' : '라이트모드 OFF'}</Text></TouchableOpacity>
            <TextInput style={[styles.domainInput, isDarkMode && styles.domainInputDark]} value={inputDomain} onChangeText={setInputDomain} placeholder="도메인 주소" placeholderTextColor="#666" />
            <TouchableOpacity style={styles.saveSettingsBtn} onPress={saveSettings}><Text style={{color:'#fff', fontWeight:'bold'}}>저장 및 도메인 새로고침</Text></TouchableOpacity>
            <TouchableOpacity style={styles.cacheBtn} onPress={handleClearCacheAndCookie}><Text style={{color:'#ff4a4a'}}>쿠키/캐시 초기화</Text></TouchableOpacity>
            <TouchableOpacity style={styles.closeSettingsBtn} onPress={() => setShowSettingsModal(false)}><Text style={[isDarkMode && styles.textDark]}>닫기</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  containerDark: { backgroundColor: '#121212' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderColor: '#eee' },
  headerDark: { backgroundColor: '#1e1e1e', borderColor: '#333' },
  headerTitle: { fontSize: 16, fontWeight: 'bold', color: '#000' },
  textDark: { color: '#fff' },
  textDarkGrey: { color: '#aaa' },
  backBtn: { color: '#007AFF', fontSize: 15 },
  settingsBtn: { fontSize: 20 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  infoText: { marginTop: 10, color: '#666' },
  searchRow: { flexDirection: 'row', padding: 12, alignItems: 'center' },
  searchInput: { flex: 1, height: 38, borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 10, backgroundColor: '#f9f9f9' },
  searchInputDark: { backgroundColor: '#222', color: '#fff', borderColor: '#444' },
  searchBtn: { backgroundColor: '#007AFF', paddingHorizontal: 14, height: 38, justifyContent: 'center', borderRadius: 8, marginLeft: 6 },
  clearSearch: { marginRight: 8 },
  filterTrigger: { backgroundColor: '#34c759', paddingHorizontal: 12, height: 38, justifyContent: 'center', borderRadius: 8, marginLeft: 6 },
  
  // 🌟 가로 한 줄형 수동 비상벨 우회 버튼 디자인
  emergencyRowBtn: { backgroundColor: '#ff9500', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8, marginHorizontal: 12, marginBottom: 12, alignItems: 'center' },
  emergencyRowBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 13, textAlign: 'center' },

  tabRow: { flexDirection: 'row', paddingHorizontal: 12, marginBottom: 8 },
  tab: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 16, backgroundColor: '#eee', marginRight: 8 },
  tabActive: { backgroundColor: '#007AFF' },
  tabText: { color: '#555', fontSize: 13 },
  tabTextActive: { color: '#fff', fontWeight: 'bold' },
  novelItem: { flexDirection: 'row', padding: 16, borderBottomWidth: 1, borderColor: '#eee', alignItems: 'center' },
  novelItemDark: { borderColor: '#222' },
  titleText: { fontSize: 15, fontWeight: 'bold', color: '#000' },
  authorText: { fontSize: 12, color: '#777', marginTop: 4 },
  favBtn: { padding: 8 },
  detailHeader: { padding: 16, borderBottomWidth: 1, borderColor: '#eee' },
  detailHeaderDark: { borderColor: '#222' },
  descText: { fontSize: 13, color: '#444' },
  tagText: { fontSize: 12, color: '#007AFF', marginTop: 6 },
  epItem: { padding: 16, borderBottomWidth: 1, borderColor: '#eee' },
  epItemDark: { borderColor: '#222' },
  epTitle: { fontSize: 14, color: '#000' },
  epDate: { fontSize: 11, color: '#999', marginTop: 4 },
  readerScroll: { flex: 1 },
  readerContentFixed: { padding: 20, paddingBottom: 100 },
  viewerText: { lineHeight: 28, color: '#000' },
  readerUIBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(255,255,255,0.95)', padding: 16, borderTopWidth: 1, borderColor: '#eee' },
  readerUIBottomDark: { backgroundColor: 'rgba(30,30,30,0.95)', borderColor: '#444' },
  fontSizeRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
  fontBtn: { backgroundColor: '#555', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 6, marginHorizontal: 15 },
  fontIndicator: { fontSize: 13 },
  sliderRow: { flexDirection: 'row', alignItems: 'center' },
  progressText: { minWidth: 40, fontSize: 13, textAlign: 'center' },
  webviewHidden: { width: 0, height: 0, opacity: 0, position: 'absolute' },
  
  // 🌟 타치요미식 하단 모달 웹뷰 브라우저 스타일 레이아웃
  tachiyomiContainer: { flex: 1, backgroundColor: '#1c1c1e' },
  tachiyomiHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: '#2c2c2e', borderBottomWidth: 1, borderColor: '#3a3a3c' },
  tachiyomiTitle: { color: '#fff', fontSize: 15, fontWeight: 'bold' },
  tachiyomiSub: { color: '#aaa', fontSize: 12, marginTop: 2 },
  tachiyomiDoneBtn: { backgroundColor: '#34c759', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 6 },
  tachiyomiDoneBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  tachiyomiWebviewWrapper: { flex: 1, backgroundColor: '#fff' },

  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderColor: '#eee' },
  modalHeaderDark: { backgroundColor: '#1e1e1e', borderColor: '#333' },
  modalCancel: { color: '#ff3b30', fontSize: 15 },
  modalTitle: { fontSize: 16, fontWeight: 'bold' },
  modalApply: { color: '#007AFF', fontSize: 15, fontWeight: 'bold' },
  modalTabRow: { flexDirection: 'row', backgroundColor: '#eee' },
  modalSubTab: { flex: 1, padding: 12, alignItems: 'center' },
  modalSubTabActive: { borderBottomWidth: 2, borderColor: '#007AFF' },
  modalSubTabText: { fontSize: 13 },
  genreGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 12 },
  genreChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: '#eee', marginRight: 6, marginBottom: 8 },
  genreChipInclude: { backgroundColor: '#34c759' },
  genreChipExclude: { backgroundColor: '#ff3b30' },
  genreChipText: { fontSize: 12, color: '#333' },
  genreChipTextActive: { color: '#fff', fontWeight: 'bold' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  settingsBox: { width: '85%', backgroundColor: '#fff', borderRadius: 12, padding: 20, alignItems: 'center' },
  settingsBoxDark: { backgroundColor: '#1e1e1e' },
  settingsTitle: { fontSize: 16, fontWeight: 'bold', marginBottom: 15 },
  toggleBtn: { backgroundColor: '#555', padding: 10, borderRadius: 8, width: '100%', alignItems: 'center', marginBottom: 12 },
  domainInput: { width: '100%', height: 40, borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 10, marginBottom: 12 },
  domainInputDark: { backgroundColor: '#222', color: '#fff', borderColor: '#444' },
  saveSettingsBtn: { backgroundColor: '#007AFF', padding: 12, borderRadius: 8, width: '100%', alignItems: 'center', marginBottom: 12 },
  cacheBtn: { padding: 10, marginBottom: 10 },
  closeSettingsBtn: { padding: 10, marginTop: 5 }
});