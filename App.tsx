import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView, TextInput } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState, useEffect, useMemo } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

const BASE = 'https://sbxh1.com'

/** 인터페이스 **/
interface Novel { id: string; title: string; author: string; status: string; episodeCount: number; genre: string; thumbnailUrl: string; }
interface Episode { id: string; num: string; title: string; date: string; href: string; }
interface NovelDetail { description: string; tags: string; thumbnail: string; }

/** 웹 주입 스크립트 (기존과 동일) **/
const INJECTED_BEFORE_CONTENT = `(function() { const originalAttachShadow = Element.prototype.attachShadow; Element.prototype.attachShadow = function(init) { if (init && init.mode === 'closed') { init.mode = 'open'; } return originalAttachShadow.call(this, init); }; })(); true;`;

const makeFetchNovelsJS = (page: number) => `
(function() {
  fetch('/api/novel-list?page=${page}&pageSize=20', { headers: { 'Accept': 'application/json' } })
  .then(r => r.json())
  .then(data => { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'novels', data: data, page: ${page} })); })
  .catch(e => { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message })); });
})();
true;
`;

const makeFetchEpisodesJS = (novelId: string) => `
(function() {
  fetch('/novel/${novelId}').then(r => r.text()).then(html => {
    var parser = new DOMParser(); var doc = parser.parseFromString(html, 'text/html');
    var info = {
      description: doc.querySelector('.nd-desc')?.innerText.trim() || '줄거리 정보가 없습니다.',
      thumbnail: doc.querySelector('.nd-summary img, .hero-v2-cover img')?.src || '',
      tags: Array.from(doc.querySelectorAll('.hero-v2-tag')).map(a => a.innerText.trim()).join(' ')
    };
    var items = Array.from(doc.querySelectorAll('ul.novel-eps li[data-ep]')).map(li => {
      var a = li.querySelector('a');
      return { id: li.getAttribute('data-ep'), href: a ? a.getAttribute('href') : '', num: li.querySelector('.ne-num')?.innerText.trim() || '', title: li.querySelector('.ne-title')?.innerText.trim() || '', date: li.querySelector('.ne-date')?.innerText.trim() || '' };
    });
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'episodes', data: { info, items } }));
  });
})();
true;
`;

const EXTRACT_OPENED_SHADOW_JS = `(function() { var checkCount = 0; var timer = setInterval(function() { var results = []; var ignoreTags = ['script', 'style', 'nav', 'header', 'footer', 'aside', 'button', 'form']; function collect(root) { if (!root) return; var nodes = root.childNodes; for (var i = 0; i < nodes.length; i++) { var node = nodes[i]; if (node.nodeType === Node.TEXT_NODE) { var t = node.textContent.trim(); if (t.length > 0) results.push(t); } else if (node.nodeType === Node.ELEMENT_NODE) { var tag = node.tagName.toLowerCase(); if (ignoreTags.indexOf(tag) !== -1) continue; collect(node); if (node.shadowRoot) collect(node.shadowRoot); } } } var contentWrapper = document.querySelector('.novel-content, .ep-content, #viewer, article'); collect(contentWrapper || document.body); var finalContent = results.filter(t => !['글자', 'px', '설정', '목록', '테마'].some(w => t.includes(w)) && t.length > 1).join('\\n\\n'); if (finalContent.length > 500 || checkCount > 30) { clearInterval(timer); window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'reader', text: finalContent })); } checkCount++; }, 500); })(); true;`;

export default function App() {
  const webviewRef = useRef<WebView>(null)
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [showChallenge, setShowChallenge] = useState(false)
  const [novels, setNovels] = useState<Novel[]>([])
  const [page, setPage] = useState(1)
  const [isMoreLoading, setIsMoreLoading] = useState(false)
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [novelDetail, setNovelDetail] = useState<NovelDetail | null>(null)
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null)
  const [readerText, setReaderText] = useState('')
  const [readHistory, setReadHistory] = useState<Record<string, Episode>>({})
  
  // 검색 및 필터링 상태
  const [searchQuery, setSearchQuery] = useState('')
  const [includeGenres, setIncludeGenres] = useState<string[]>([])
  const [excludeGenres, setExcludeGenres] = useState<string[]>([])

  useEffect(() => {
    (async () => {
      const saved = await AsyncStorage.getItem('novelReadHistory');
      if (saved) setReadHistory(JSON.parse(saved));
    })();
  }, [])

  // 전체 소설 목록에서 고유 장르 추출
  const allGenres = useMemo(() => {
    const genres = new Set<string>();
    novels.forEach(n => { if (n.genre) genres.add(n.genre) });
    return Array.from(genres);
  }, [novels]);

  // 필터링된 소설 목록 계산
  const filteredNovels = useMemo(() => {
    return novels.filter(novel => {
      const matchesSearch = novel.title.includes(searchQuery) || novel.author.includes(searchQuery);
      const isIncluded = includeGenres.length === 0 || includeGenres.includes(novel.genre);
      const isExcluded = excludeGenres.includes(novel.genre);
      return matchesSearch && isIncluded && !isExcluded;
    });
  }, [novels, searchQuery, includeGenres, excludeGenres]);

  const toggleGenre = (genre: string) => {
    if (includeGenres.includes(genre)) {
      // 포함 상태 -> 제외 상태로 변경
      setIncludeGenres(prev => prev.filter(g => g !== genre));
      setExcludeGenres(prev => [...prev, genre]);
    } else if (excludeGenres.includes(genre)) {
      // 제외 상태 -> 해제
      setExcludeGenres(prev => prev.filter(g => g !== genre));
    } else {
      // 해제 상태 -> 포함 상태로 변경
      setIncludeGenres(prev => [...prev, genre]);
    }
  };

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'novels') {
        if (msg.page === 1) setNovels(msg.data.novels);
        else setNovels(prev => [...prev, ...msg.data.novels]);
        setPage(msg.page); setIsMoreLoading(false); setStep('list');
      } else if (msg.type === 'episodes') {
        setEpisodes(msg.data.items); setNovelDetail(msg.data.info); setStep('episodes');
      } else if (msg.type === 'reader') {
        setReaderText(msg.text); setStep('reader');
      }
    } catch (e) { console.log(e) }
  }

  const onNavigationStateChange = (navState: any) => {
    const isChallenge = navState.title?.includes('Just a moment') || navState.url.includes('challenges.cloudflare.com');
    setShowChallenge(isChallenge);
    if (navState.title && !isChallenge && navState.url.includes('sbxh1.com') && novels.length === 0) {
      webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1));
    }
    if (!isChallenge && navState.url.includes('/novel/') && navState.url.split('/').length > 5) {
      webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS);
    }
  }

  const openReader = (episode: Episode) => {
    if (selectedNovel) {
      const newHistory = { ...readHistory, [selectedNovel.id]: episode };
      setReadHistory(newHistory);
      AsyncStorage.setItem('novelReadHistory', JSON.stringify(newHistory));
    }
    setSelectedEpisode(episode); setStep('loading'); setReaderText('');
    const targetUrl = episode.href.startsWith('http') ? episode.href : `${BASE}${episode.href}`;
    webviewRef.current?.injectJavaScript(`window.location.href = "${targetUrl}";`);
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="auto" />
      <View style={showChallenge ? styles.webviewVisible : styles.webviewHidden}>
        <WebView ref={webviewRef} source={{ uri: `${BASE}/novel` }} javaScriptEnabled={true} userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" onNavigationStateChange={onNavigationStateChange} onMessage={onMessage} injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT} />
      </View>

      {!showChallenge && (
        <View style={styles.container}>
          {step === 'loading' && <View style={styles.center}><ActivityIndicator size="large" color="#007AFF" /></View>}
          
          {step === 'list' && (
            <View style={styles.container}>
              <Text style={styles.listTitle}>📚 NTK 소설</Text>
              
              {/* 검색 바 */}
              <TextInput style={styles.searchBar} placeholder="제목 또는 작가 검색" value={searchQuery} onChangeText={setSearchQuery} />
              
              {/* 장르 필터 영역 */}
              <View style={styles.genreContainer}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
                  {allGenres.map(genre => {
                    const isInc = includeGenres.includes(genre);
                    const isExc = excludeGenres.includes(genre);
                    return (
                      <TouchableOpacity key={genre} onPress={() => toggleGenre(genre)} style={[styles.genreChip, isInc && styles.chipInc, isExc && styles.chipExc]}>
                        <Text style={[styles.genreText, (isInc || isExc) && { color: '#fff' }]}>{isExc ? `✕ ${genre}` : genre}</Text>
                      </TouchableOpacity>
                    )
                  })}
                </ScrollView>
              </View>

              <FlatList data={filteredNovels} keyExtractor={(item, index) => item.id + index} renderItem={({ item }) => (
                <TouchableOpacity style={styles.card} onPress={() => { setSelectedNovel(item); setStep('loading'); webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(item.id)); }}>
                  <Text style={styles.novelTitle}>{item.title}</Text>
                  <Text style={styles.novelAuthor}>{item.author} · {item.genre} · {item.episodeCount}화</Text>
                </TouchableOpacity>
              )} onEndReached={() => { if (!isMoreLoading) { setIsMoreLoading(true); webviewRef.current?.injectJavaScript(makeFetchNovelsJS(page + 1)); } }} />
            </View>
          )}

          {step === 'episodes' && selectedNovel && (
            <View style={styles.container}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('list')}><Text style={styles.backText}>← 목록</Text></TouchableOpacity>
              <ScrollView>
                <View style={styles.detailHeader}>
                  <Text style={styles.title}>{selectedNovel.title}</Text>
                  <Text style={styles.authorTag}>{selectedNovel.author} · {selectedNovel.genre}</Text>
                  <View style={styles.infoBox}><Text style={styles.descriptionText}>{novelDetail?.description}</Text><Text style={styles.tagsText}>{novelDetail?.tags}</Text></View>
                </View>
                <View style={styles.actionRow}>
                  <TouchableOpacity style={styles.actionButton} onPress={() => openReader(episodes[episodes.length - 1])}><Text style={styles.actionButtonText}>1화부터</Text></TouchableOpacity>
                  {readHistory[selectedNovel.id] && <TouchableOpacity style={[styles.actionButton, styles.resumeButton]} onPress={() => openReader(readHistory[selectedNovel.id])}><Text style={styles.resumeButtonText}>이어서 보기 ({readHistory[selectedNovel.id].num})</Text></TouchableOpacity>}
                </View>
                {episodes.map(item => (
                  <TouchableOpacity key={item.id} style={styles.card} onPress={() => openReader(item)}>
                    <Text style={[styles.novelTitle, readHistory[selectedNovel.id]?.id === item.id && styles.readNovelTitle]}>{item.num} {item.title}</Text>
                    <Text style={styles.novelAuthor}>{item.date}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {step === 'reader' && (
            <View style={styles.container}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('episodes')}><Text style={styles.backText}>← 에피소드</Text></TouchableOpacity>
              <ScrollView contentContainerStyle={styles.readerContent}>
                <Text style={styles.readerText}>{readerText}</Text>
              </ScrollView>
            </View>
          )}
        </View>
      )}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  webviewVisible: { ...StyleSheet.absoluteFillObject, zIndex: 999, backgroundColor: '#fff' },
  webviewHidden: { width: 0, height: 0, position: 'absolute', opacity: 0 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listTitle: { fontSize: 22, fontWeight: 'bold', margin: 16, marginBottom: 8 },
  searchBar: { margin: 16, marginTop: 0, padding: 12, backgroundColor: '#f1f3f5', borderRadius: 10, fontSize: 15 },
  genreContainer: { marginBottom: 8 },
  genreChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#f1f3f5', marginRight: 8, borderWidth: 1, borderColor: '#e9ecef' },
  chipInc: { backgroundColor: '#007AFF', borderColor: '#007AFF' },
  chipExc: { backgroundColor: '#FF3B30', borderColor: '#FF3B30' },
  genreText: { fontSize: 13, color: '#495057' },
  card: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee' },
  novelTitle: { fontSize: 16, fontWeight: 'bold' },
  novelAuthor: { fontSize: 14, color: '#666', marginTop: 2 },
  detailHeader: { padding: 16, backgroundColor: '#f9f9f9' },
  title: { fontSize: 20, fontWeight: 'bold' },
  authorTag: { fontSize: 14, color: '#666', marginBottom: 12 },
  infoBox: { backgroundColor: '#fff', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#eee' },
  descriptionText: { fontSize: 14, lineHeight: 22, color: '#444' },
  tagsText: { fontSize: 13, color: '#007AFF', marginTop: 8 },
  backBtn: { padding: 16 },
  backText: { fontSize: 16, color: '#007AFF' },
  actionRow: { flexDirection: 'row', padding: 16, gap: 10 },
  actionButton: { flex: 1, backgroundColor: '#f0f0f0', paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  actionButtonText: { fontSize: 14, fontWeight: 'bold' },
  resumeButton: { backgroundColor: '#007AFF' },
  resumeButtonText: { color: '#fff' },
  readerContent: { padding: 20, paddingBottom: 60 },
  readerText: { fontSize: 17, lineHeight: 30, color: '#222' },
  readNovelTitle: { color: '#007AFF' }
})