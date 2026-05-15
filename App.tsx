import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState } from 'react'

const BASE = 'https://sbxh1.com'

interface Novel { id: string; title: string; author: string; status: string; episodeCount: number; genre: string; thumbnailUrl: string; }
interface Episode { id: string; num: string; title: string; date: string; href: string; }

const makeFetchNovelsJS = (page: number ) => `
(function() {
  fetch('/api/novel-list?page=${page}&pageSize=20', { headers: { 'Accept': 'application/json' } })
  .then(r => r.json())
  .then(data => { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'novels', data: data, page: ${page} })); })
  .catch(e => { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message })); });
})();
true;
`

const makeFetchEpisodesJS = (novelId: string) => `
(function() {
  fetch('/novel/${novelId}')
  .then(r => r.text())
  .then(html => {
    var parser = new DOMParser();
    var doc = parser.parseFromString(html, 'text/html');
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
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'episodes', data: items }));
  })
  .catch(e => { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message })); });
})();
true;
`

// 지능형 본문 추출 스크립트
const EXTRACT_SMART_CONTENT_JS = `
(function() {
  var checkCount = 0;
  var timer = setInterval(function() {
    var bestText = "";
    var maxScore = 0;

    function scan(root) {
      var elements = root.querySelectorAll('*');
      for (var i = 0; i < elements.length; i++) {
        var el = elements[i];
        
        // 1. UI 요소 제외 (클래스명 기반)
        var cls = (el.className || "").toString().toLowerCase();
        if (cls.includes('toolbar') || cls.includes('setting') || cls.includes('nav') || cls.includes('footer')) continue;

        // 2. 텍스트 및 구조 분석
        var text = (el.innerText || "").trim();
        if (text.length > 100) {
          // 점수 계산: 글자 수 + (단락 수 * 100) + (줄바꿈 수 * 50)
          var pCount = el.querySelectorAll('p').length;
          var brCount = (el.innerHTML || "").split(/<br\\s*\\/?>/i).length - 1;
          var score = text.length + (pCount * 100) + (brCount * 50);
          
          // 3. 네거티브 필터링 (UI 문구 포함 시 점수 삭감)
          if (text.includes('글자16px') || text.includes('불러오는 중') || text.includes('폰트')) {
            score -= 20000;
          }

          if (score > maxScore) {
            maxScore = score;
            bestText = text;
          }
        }

        // 4. Shadow DOM 재귀 탐색
        if (el.shadowRoot) {
          scan(el.shadowRoot);
        }
      }
    }

    scan(document.body);

    // 충분한 점수(본문으로 확신할 수 있는 수준)를 얻었거나 시간이 다 됐을 때 전송
    if (maxScore > 1000 || checkCount > 25) {
      clearInterval(timer);
      if (bestText.length > 200) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'reader', text: bestText }));
      } else {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: '본문을 찾을 수 없습니다. (최고 점수: ' + maxScore + ')' }));
      }
    }
    checkCount++;
  }, 400);
})();
true;
`

export default function App() {
  const webviewRef = useRef<WebView>(null)
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [showChallenge, setShowChallenge] = useState(false)
  const [novels, setNovels] = useState<Novel[]>([])
  const [page, setPage] = useState(1)
  const [isMoreLoading, setIsMoreLoading] = useState(false)
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null)
  const [readerText, setReaderText] = useState('')
  const fetchedRef = useRef(false)

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'novels') {
        if (msg.page === 1) setNovels(msg.data.novels)
        else setNovels(prev => [...prev, ...msg.data.novels])
        setPage(msg.page); setIsMoreLoading(false); setStep('list')
      } else if (msg.type === 'episodes') {
        setEpisodes(msg.data); setStep('episodes')
      } else if (msg.type === 'reader') {
        setReaderText(msg.text); setStep('reader')
      } else if (msg.type === 'error') {
        console.log('에러:', msg.message)
        setIsMoreLoading(false)
        if (step === 'loading') setStep('episodes')
      }
    } catch (e) { console.log('메시지 파싱 에러:', e) }
  }

  const onNavigationStateChange = (navState: any) => {
    const isChallenge = navState.title?.includes('Just a moment') || navState.title?.includes('잠시만') || navState.url.includes('challenges.cloudflare.com')
    setShowChallenge(isChallenge)

    if (!fetchedRef.current && navState.title && !isChallenge && navState.url.includes('sbxh1.com') && !navState.url.includes('challenges')) {
      fetchedRef.current = true
      webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1))
    }

    // 본문 페이지 도달 시 스마트 추출 실행
    if (!isChallenge && navState.url.includes('/novel/') && navState.url.split('/').length > 5) {
      webviewRef.current?.injectJavaScript(EXTRACT_SMART_CONTENT_JS)
    }
  }

  const loadMoreNovels = () => {
    if (isMoreLoading || step !== 'list') return
    setIsMoreLoading(true)
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(page + 1))
  }

  const fetchEpisodes = (novel: Novel) => {
    setSelectedNovel(novel); setStep('loading')
    webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(novel.id))
  }

  const openReader = (episode: Episode) => {
    setSelectedEpisode(episode); setStep('loading')
    const targetUrl = episode.href.startsWith('http' ) ? episode.href : `${BASE}${episode.href}`
    webviewRef.current?.injectJavaScript(`window.location.href = "${targetUrl}";`)
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="auto" />
      <View style={showChallenge ? styles.webviewVisible : styles.webviewHidden}>
        {showChallenge && (
          <View style={styles.challengeHeader}>
            <Text style={styles.challengeHeaderText}>보안 인증이 필요합니다. 아래 체크박스를 클릭해주세요.</Text>
          </View>
        )}
        <WebView
          ref={webviewRef}
          source={{ uri: `${BASE}/novel` }}
          style={styles.webview}
          javaScriptEnabled={true} domStorageEnabled={true} sharedCookiesEnabled={true} thirdPartyCookiesEnabled={true}
          originWhitelist={['*']}
          userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
          onNavigationStateChange={onNavigationStateChange}
          onMessage={onMessage}
        />
      </View>

      {!showChallenge && (
        <View style={styles.container}>
          {step === 'auth' && <View style={styles.center}><ActivityIndicator size="large" color="#007AFF" /><Text style={{ marginTop: 12 }}>서버 연결 중...</Text></View>}
          {step === 'loading' && <View style={styles.center}><ActivityIndicator size="large" color="#007AFF" /><Text style={{ marginTop: 12 }}>데이터를 불러오는 중...</Text></View>}
          {step === 'reader' && selectedNovel && selectedEpisode && (
            <View style={styles.container}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('episodes')}><Text style={styles.backText}>← {selectedEpisode.num}</Text></TouchableOpacity>
              <ScrollView style={styles.readerScroll} contentContainerStyle={styles.readerContent}><Text style={styles.readerText}>{readerText}</Text></ScrollView>
            </View>
          )}
          {step === 'episodes' && selectedNovel && (
            <View style={styles.container}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('list')}><Text style={styles.backText}>← 소설 목록</Text></TouchableOpacity>
              <Text style={styles.title}>{selectedNovel.title}</Text>
              <FlatList data={episodes} keyExtractor={item => item.id} renderItem={({ item }) => (
                <TouchableOpacity style={styles.card} onPress={() => openReader(item)}><Text style={styles.novelTitle}>{item.num} {item.title}</Text><Text style={styles.novelAuthor}>{item.date}</Text></TouchableOpacity>
              )} />
            </View>
          )}
          {step === 'list' && (
            <View style={styles.container}>
              <Text style={styles.title}>📚 NTK 소설</Text>
              <FlatList data={novels} keyExtractor={(item, index) => item.id + index} renderItem={({ item }) => (
                <TouchableOpacity style={styles.card} onPress={() => fetchEpisodes(item)}><Text style={styles.novelTitle}>{item.title}</Text><Text style={styles.novelAuthor}>{item.author}</Text><Text style={styles.novelGenre}>{item.genre} · {item.episodeCount}화</Text></TouchableOpacity>
              )} onEndReached={loadMoreNovels} onEndReachedThreshold={0.5} ListFooterComponent={isMoreLoading ? <ActivityIndicator style={{ margin: 20 }} /> : null} />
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
  challengeHeader: { padding: 20, backgroundColor: '#f8f9fa', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#ddd', paddingTop: 50 },
  challengeHeaderText: { fontSize: 14, color: '#d32f2f', fontWeight: 'bold', textAlign: 'center' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 22, fontWeight: 'bold', margin: 16 },
  backBtn: { paddingHorizontal: 16, paddingBottom: 8 },
  backText: { fontSize: 16, color: '#007AFF' },
  card: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee' },
  novelTitle: { fontSize: 16, fontWeight: 'bold' },
  novelAuthor: { fontSize: 14, color: '#666', marginTop: 2 },
  novelGenre: { fontSize: 12, color: '#999', marginTop: 2 },
  readerScroll: { flex: 1 },
  readerContent: { padding: 20, paddingBottom: 60 },
  readerText: { fontSize: 16, lineHeight: 28, color: '#222' },
})
