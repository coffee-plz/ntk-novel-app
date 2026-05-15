import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView, TextInput } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState, useEffect, useCallback } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

const BASE = 'https://sbxh1.com'

// 1. 제공해주신 장르 리스트 등록
const GENRES = [
  '판타지', '로맨스', '현대', '무협', '라노벨', 'BL/백합', '성인', '시대/역사', '하렘', '현대판타지', 
  'TS', '집착', '고수위', '일상', '먼치킨', '순애', '아카데미', '착각', '빙의', '중세', 
  '성장', '피폐', '전생', '후회', '남성향', '조교', '백합', '코미디', '헌터', '인터넷방송', 
  '이세계', '게임', '얀데레', '회귀', '드라마', '약피폐', 'SF', '남녀역전', 'NTL', '퓨전', 
  '아포칼립스', '떡타지', '환생', '근친', '복수', ' 상태창', '능욕', 'NTR', '19금', '최면'
];

/** 2. 서버 요청 스크립트 (장르 파라미터 포함) **/
const makeFetchNovelsJS = (page: number, query: string, includes: string[], excludes: string[]) => {
  const q = encodeURIComponent(query);
  const tags = encodeURIComponent(includes.join(','));
  const exTags = encodeURIComponent(excludes.join(','));
  
  return `
    (function() {
      // 일반적인 노벨 사이트의 검색 쿼리 구조 (q=검색어, t=포함태그, ext=제외태그)
      const url = '/api/novel-list?page=${page}&q=${q}&t=${tags}&ext=${exTags}';
      fetch(url, { headers: { 'Accept': 'application/json' } })
      .then(r => r.json())
      .then(data => { 
        window.ReactNativeWebView.postMessage(JSON.stringify({ 
          type: 'novels', 
          data: data, 
          page: ${page},
          isNewSearch: ${page === 1}
        })); 
      })
      .catch(e => { 
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message })); 
      });
    })();
    true;
  `;
};

// ... (상세 정보 및 본문 추출 스크립트는 이전과 동일) ...
const makeFetchEpisodesJS = (novelId: string) => `(function() { fetch('/novel/${novelId}').then(r => r.text()).then(html => { var parser = new DOMParser(); var doc = parser.parseFromString(html, 'text/html'); var info = { description: doc.querySelector('.nd-desc')?.innerText.trim() || '줄거리 정보가 없습니다.', tags: Array.from(doc.querySelectorAll('.hero-v2-tag')).map(a => a.innerText.trim()).join(' ') }; var items = Array.from(doc.querySelectorAll('ul.novel-eps li[data-ep]')).map(li => { var a = li.querySelector('a'); return { id: li.getAttribute('data-ep'), href: a ? a.getAttribute('href') : '', num: li.querySelector('.ne-num')?.innerText.trim() || '', title: li.querySelector('.ne-title')?.innerText.trim() || '', date: li.querySelector('.ne-date')?.innerText.trim() || '' }; }); window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'episodes', data: { info, items } })); }); })(); true;`;
const EXTRACT_JS = `(function() { var results = []; function collect(root) { if (!root) return; var nodes = root.childNodes; for (var i = 0; i < nodes.length; i++) { var node = nodes[i]; if (node.nodeType === 3) { var t = node.textContent.trim(); if (t.length > 0) results.push(t); } else if (node.nodeType === 1) { if (['script', 'style'].includes(node.tagName.toLowerCase())) continue; collect(node); if (node.shadowRoot) collect(node.shadowRoot); } } } var content = document.querySelector('.novel-content, .ep-content, #viewer'); collect(content || document.body); window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'reader', text: results.join('\\n\\n') })); })(); true;`;

export default function App() {
  const webviewRef = useRef<WebView>(null)
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [showChallenge, setShowChallenge] = useState(false)
  const [novels, setNovels] = useState<any[]>([])
  const [page, setPage] = useState(1)
  const [isMoreLoading, setIsMoreLoading] = useState(false)
  
  const [searchQuery, setSearchQuery] = useState('')
  const [includeGenres, setIncludeGenres] = useState<string[]>([])
  const [excludeGenres, setExcludeGenres] = useState<string[]>([])
  const [selectedNovel, setSelectedNovel] = useState<any>(null)
  const [episodes, setEpisodes] = useState<any[]>([])
  const [readerText, setReaderText] = useState('')

  const requestNovels = useCallback((targetPage: number, isNew: boolean = false) => {
    if (isNew) setIsMoreLoading(false);
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(targetPage, searchQuery, includeGenres, excludeGenres));
  }, [searchQuery, includeGenres, excludeGenres]);

  // 필터 변경 시 0.5초 뒤 자동 검색
  useEffect(() => {
    if (step !== 'list' && step !== 'auth') return;
    const timer = setTimeout(() => {
      setPage(1);
      requestNovels(1, true);
    }, 500);
    return () => clearTimeout(timer);
  }, [searchQuery, includeGenres, excludeGenres]);

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'novels') {
        setNovels(prev => msg.isNewSearch ? msg.data.novels : [...prev, ...msg.data.novels]);
        setPage(msg.page); setIsMoreLoading(false); setStep('list');
      } else if (msg.type === 'episodes') {
        setEpisodes(msg.data.items); setStep('episodes');
      } else if (msg.type === 'reader') {
        setReaderText(msg.text); setStep('reader');
      }
    } catch (e) { console.log(e); }
  }

  const toggleGenre = (genre: string) => {
    if (includeGenres.includes(genre)) {
      setIncludeGenres(prev => prev.filter(g => g !== genre));
      setExcludeGenres(prev => [...prev, genre]);
    } else if (excludeGenres.includes(genre)) {
      setExcludeGenres(prev => prev.filter(g => g !== genre));
    } else {
      setIncludeGenres(prev => [...prev, genre]);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setIncludeGenres([]);
    setExcludeGenres([]);
    setPage(1);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={showChallenge ? styles.webviewVisible : styles.webviewHidden}>
        <WebView ref={webviewRef} source={{ uri: `${BASE}/novel` }} onMessage={onMessage} 
          onNavigationStateChange={(nav) => setShowChallenge(nav.title?.includes('Just a moment'))} />
      </View>

      {!showChallenge && (
        <View style={styles.container}>
          {step === 'list' && (
            <View style={styles.container}>
              <Text style={styles.headerTitle}>📚 NTK Explorer</Text>
              
              <TextInput style={styles.searchBar} placeholder="소설 제목 또는 작가 검색" value={searchQuery} onChangeText={setSearchQuery} />
              
              <View style={styles.filterWrapper}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
                  {/* 전체(초기화) 버튼 */}
                  <TouchableOpacity onPress={resetFilters} style={styles.resetChip}>
                    <Text style={{ fontSize: 13, fontWeight: 'bold' }}>🔄 전체</Text>
                  </TouchableOpacity>
                  
                  {GENRES.map(g => (
                    <TouchableOpacity key={g} onPress={() => toggleGenre(g)}
                      style={[styles.chip, includeGenres.includes(g) && styles.chipBlue, excludeGenres.includes(g) && styles.chipRed]}>
                      <Text style={[styles.chipText, (includeGenres.includes(g) || excludeGenres.includes(g)) && { color: '#fff' }]}>
                        {excludeGenres.includes(g) ? `✕ ${g}` : g}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              <FlatList data={novels} keyExtractor={(item, idx) => item.id.toString() + idx}
                renderItem={({ item }) => (
                  <TouchableOpacity style={styles.item} onPress={() => { setSelectedNovel(item); setStep('loading'); webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(item.id)); }}>
                    <Text style={styles.itemTitle}>{item.title}</Text>
                    <Text style={styles.itemInfo}>{item.author} | {item.genre}</Text>
                  </TouchableOpacity>
                )}
                onEndReached={() => { if (!isMoreLoading) { setIsMoreLoading(true); requestNovels(page + 1); } }}
                ListFooterComponent={isMoreLoading ? <ActivityIndicator style={{ margin: 20 }} /> : null}
              />
            </View>
          )}

          {step === 'loading' && <View style={styles.center}><ActivityIndicator size="large" color="#007AFF" /><Text style={{marginTop:10}}>데이터를 가져오는 중...</Text></View>}

          {step === 'episodes' && (
            <View style={styles.container}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('list')}><Text style={styles.backText}>← 목록으로</Text></TouchableOpacity>
              <FlatList data={episodes} keyExtractor={(item) => item.id}
                renderItem={({ item }) => (
                  <TouchableOpacity style={styles.item} onPress={() => { 
                    setStep('loading'); 
                    webviewRef.current?.injectJavaScript(`window.location.href='${item.href.startsWith('http') ? item.href : BASE + item.href}';`);
                    setTimeout(() => webviewRef.current?.injectJavaScript(EXTRACT_JS), 3000);
                  }}>
                    <Text style={styles.itemTitle}>{item.num} {item.title}</Text>
                    <Text style={styles.itemInfo}>{item.date}</Text>
                  </TouchableOpacity>
                )}
              />
            </View>
          )}

          {step === 'reader' && (
            <View style={styles.container}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('episodes')}><Text style={styles.backText}>← 에피소드</Text></TouchableOpacity>
              <ScrollView contentContainerStyle={{ padding: 20 }}><Text style={styles.readerText}>{readerText}</Text></ScrollView>
            </View>
          )}
        </View>
      )}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  webviewVisible: { ...StyleSheet.absoluteFillObject, zIndex: 999 },
  webviewHidden: { width: 0, height: 0, position: 'absolute' },
  headerTitle: { fontSize: 22, fontWeight: 'bold', margin: 16, marginBottom: 8 },
  searchBar: { margin: 16, marginTop: 0, padding: 12, backgroundColor: '#f1f3f5', borderRadius: 10 },
  filterWrapper: { marginBottom: 12 },
  resetChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#ffe3e3', marginRight: 8, borderWidth: 1, borderColor: '#ffa8a8' },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#f1f3f5', marginRight: 8, borderWidth: 1, borderColor: '#e9ecef' },
  chipBlue: { backgroundColor: '#007AFF', borderColor: '#007AFF' },
  chipRed: { backgroundColor: '#FF3B30', borderColor: '#FF3B30' },
  chipText: { fontSize: 13, color: '#495057' },
  item: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee' },
  itemTitle: { fontSize: 16, fontWeight: 'bold' },
  itemInfo: { fontSize: 13, color: '#666', marginTop: 4 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  backBtn: { padding: 16 },
  backText: { color: '#007AFF', fontWeight: 'bold' },
  readerText: { fontSize: 17, lineHeight: 28 }
})