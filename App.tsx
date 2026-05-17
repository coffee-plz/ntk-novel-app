import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState, useEffect } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

const BASE = 'https://sbxh1.com'

interface Novel { id: string; title: string; author: string; status: string; episodeCount: number; genre: string; thumbnailUrl: string; }
interface Episode { id: string; num: string; title: string; date: string; href: string; }
interface NovelDetail { description: string; tags: string; thumbnail: string; }

/** 웹 주입 스크립트 **/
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

// [수정됨] 확인된 API 파라미터 (status, g, withTotal) 적용
const makeFetchNovelsJS = (page: number, isEnd: boolean) => {
  const status = isEnd ? 'completed' : 'ongoing-or-hiatus';
  // 필요 시 g=fantasy 등을 추가할 수 있도록 구조화
  const url = `/api/novel-list?status=${status}&page=${page}&pageSize=20&withTotal=1`;
  
  return `
  (function() {
    fetch('${url}', { headers: { 'Accept': 'application/json' } })
    .then(r => r.json())
    .then(data => { 
      window.ReactNativeWebView.postMessage(JSON.stringify({ 
        type: 'novels', 
        data: data, 
        page: ${page},
        isEndMode: ${isEnd}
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
      type: 'episodes', 
      data: { info: info, items: items } 
    }));
  })
  .catch(e => { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message })); });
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
    var finalContent = results
      .filter(t => !['글자', 'px', '설정', '목록', '테마'].some(w => t.includes(w)) && t.length > 1)
      .join('\\n\\n');
    if (finalContent.length > 500 || checkCount > 30) {
      clearInterval(timer);
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'reader', text: finalContent }));
    }
    checkCount++;
  }, 500);
})();
true;
`;

export default function App() {
  const webviewRef = useRef<WebView>(null)
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [showChallenge, setShowChallenge] = useState(false)
  const [novels, setNovels] = useState<Novel[]>([])
  const [page, setPage] = useState(1)
  const [isEndMode, setIsEndMode] = useState(false)
  const [isMoreLoading, setIsMoreLoading] = useState(false)
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [novelDetail, setNovelDetail] = useState<NovelDetail | null>(null)
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null)
  const [readerText, setReaderText] = useState('')
  const [readHistory, setReadHistory] = useState<Record<string, Episode>>({})
  const fetchedRef = useRef(false)

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem('novelReadHistory');
        if (saved) setReadHistory(JSON.parse(saved));
      } catch (e) { console.log(e); }
    })();
  }, [])

  // 탭 변경 시 리스트 초기화 및 재요청 로직
  const switchMode = (isEnd: boolean) => {
    if (isEnd === isEndMode) return;
    setIsEndMode(isEnd);
    setNovels([]);
    setPage(1);
    setStep('loading');
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, isEnd));
  };

  const saveReadHistory = async (novelId: string, episode: Episode) => {
    try {
      const newHistory = { ...readHistory, [novelId]: episode };
      setReadHistory(newHistory);
      await AsyncStorage.setItem('novelReadHistory', JSON.stringify(newHistory));
    } catch (e) { console.log(e); }
  }

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'novels') {
        if (msg.page === 1) setNovels(msg.data.novels || msg.data.items || []);
        else setNovels(prev => [...prev, ...(msg.data.novels || msg.data.items || [])]);
        setPage(msg.page); 
        setIsMoreLoading(false); 
        setStep('list');
      } else if (msg.type === 'episodes') {
        setEpisodes(msg.data.items);
        setNovelDetail(msg.data.info);
        setStep('episodes');
      } else if (msg.type === 'reader') {
        setReaderText(msg.text); setStep('reader');
      } else if (msg.type === 'error') {
        setIsMoreLoading(false);
        if (step === 'loading') setStep('list');
      }
    } catch (e) { console.log('파싱 에러', e) }
  }

  const onNavigationStateChange = (navState: any) => {
    const isChallenge = navState.title?.includes('Just a moment') || navState.url.includes('challenges.cloudflare.com');
    setShowChallenge(isChallenge);
    if (!fetchedRef.current && navState.title && !isChallenge && navState.url.includes('sbxh1.com')) {
      fetchedRef.current = true;
      webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, isEndMode));
    }
    if (!isChallenge && navState.url.includes('/novel/') && navState.url.split('/').length > 5) {
      webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS);
    }
  }

  const loadMoreNovels = () => {
    if (isMoreLoading || step !== 'list') return;
    setIsMoreLoading(true);
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(page + 1, isEndMode));
  }

  const fetchEpisodes = (novel: Novel) => {
    setSelectedNovel(novel); setStep('loading'); setNovelDetail(null);
    webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(novel.id));
  }

  const openReader = (episode: Episode) => {
    if (selectedNovel) saveReadHistory(selectedNovel.id, episode);
    setSelectedEpisode(episode); setStep('loading'); setReaderText('');
    const targetUrl = episode.href.startsWith('http') ? episode.href : `${BASE}${episode.href}`;
    webviewRef.current?.injectJavaScript(`window.location.href = "${targetUrl}";`);
  }

  const currentEpIndex = selectedEpisode ? episodes.findIndex(ep => ep.id === selectedEpisode.id) : -1;
  const hasPrev = currentEpIndex < episodes.length - 1 && currentEpIndex !== -1;
  const hasNext = currentEpIndex > 0;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="auto" />
      <View style={showChallenge ? styles.webviewVisible : styles.webviewHidden}>
        <WebView
          ref={webviewRef}
          source={{ uri: `${BASE}/novel` }}
          style={styles.webview}
          javaScriptEnabled={true} domStorageEnabled={true} sharedCookiesEnabled={true}
          userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
          onNavigationStateChange={onNavigationStateChange}
          onMessage={onMessage}
          injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT}
        />
      </View>

      {!showChallenge && (
        <View style={styles.container}>
          {step === 'auth' && <View style={styles.center}><ActivityIndicator size="large" color="#007AFF" /><Text style={{ marginTop: 12 }}>서버 연결 중...</Text></View>}
          {step === 'loading' && <View style={styles.center}><ActivityIndicator size="large" color="#007AFF" /><Text style={{ marginTop: 12 }}>데이터 로딩 중...</Text></View>}
          
          {step === 'reader' && selectedEpisode && (
            <View style={styles.container}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('episodes')}><Text style={styles.backText}>← 목록</Text></TouchableOpacity>
              <ScrollView style={styles.readerScroll} contentContainerStyle={styles.readerContent}>
                <Text style={styles.readerText}>{readerText}</Text>
                <View style={styles.bottomNav}>
                  <TouchableOpacity style={[styles.navButton, !hasPrev && styles.disabledBtn]} disabled={!hasPrev} onPress={() => openReader(episodes[currentEpIndex + 1])}><Text style={styles.navButtonText}>이전화</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.navButton, !hasNext && styles.disabledBtn]} disabled={!hasNext} onPress={() => openReader(episodes[currentEpIndex - 1])}><Text style={styles.navButtonText}>다음화</Text></TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          )}

          {step === 'episodes' && selectedNovel && (
            <View style={styles.container}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('list')}><Text style={styles.backText}>← 소설 목록</Text></TouchableOpacity>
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

                <View style={styles.actionRow}>
                  <TouchableOpacity style={styles.actionButton} onPress={() => openReader(episodes[episodes.length - 1])}><Text style={styles.actionButtonText}>1화부터</Text></TouchableOpacity>
                  {readHistory[selectedNovel.id] && (
                    <TouchableOpacity style={[styles.actionButton, styles.resumeButton]} onPress={() => openReader(readHistory[selectedNovel.id])}>
                      <Text style={styles.resumeButtonText}>이어서 보기 ({readHistory[selectedNovel.id].num})</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {episodes.map((item) => (
                  <TouchableOpacity key={item.id} style={styles.card} onPress={() => openReader(item)}>
                    <Text style={[styles.novelTitle, readHistory[selectedNovel.id]?.id === item.id && styles.readNovelTitle]}>{item.num} {item.title}</Text>
                    <Text style={styles.novelAuthor}>{item.date}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {step === 'list' && (
            <View style={styles.container}>
              <View style={styles.listHeaderRow}>
                <Text style={styles.listTitle}>📚 NTK 소설</Text>
                <View style={styles.tabContainer}>
                  <TouchableOpacity 
                    style={[styles.tab, !isEndMode && styles.tabActive]} 
                    onPress={() => switchMode(false)}>
                    <Text style={[styles.tabText, !isEndMode && styles.tabTextActive]}>연재</Text>
                  </TouchableOpacity>
                  <TouchableOpacity 
                    style={[styles.tab, isEndMode && styles.tabActive]} 
                    onPress={() => switchMode(true)}>
                    <Text style={[styles.tabText, isEndMode && styles.tabTextActive]}>완결</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <FlatList 
                data={novels} 
                keyExtractor={(item, index) => item.id + index} 
                renderItem={({ item }) => (
                  <TouchableOpacity style={styles.card} onPress={() => fetchEpisodes(item)}>
                    <Text style={styles.novelTitle}>{item.title}</Text>
                    <Text style={styles.novelAuthor}>{item.author} · {item.genre} · {item.episodeCount}화</Text>
                  </TouchableOpacity>
                )} 
                onEndReached={loadMoreNovels} 
                onEndReachedThreshold={0.5} 
                ListFooterComponent={isMoreLoading ? <ActivityIndicator style={{ margin: 20 }} /> : null} 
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
  resumeButtonText: { color: '#fff' },
  bottomNav: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 40, borderTopWidth: 1, borderTopColor: '#eee', paddingTop: 20 },
  navButton: { paddingVertical: 12, paddingHorizontal: 24, backgroundColor: '#007AFF', borderRadius: 24 },
  navButtonText: { color: '#fff', fontWeight: 'bold' },
  disabledBtn: { backgroundColor: '#f0f0f0' }
})