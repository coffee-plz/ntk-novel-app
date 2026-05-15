import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState } from 'react'

const BASE = 'https://sbxh1.com'

interface Novel {
  id: string
  title: string
  author: string
  status: string
  episodeCount: number
  genre: string
  thumbnailUrl: string
}

interface Episode {
  id: string
  num: string
  title: string
  date: string
  href: string
}

// 페이지 번호를 인자로 받는 소설 목록 호출 스크립트
const makeFetchNovelsJS = (page: number ) => `
(function() {
  fetch('/api/novel-list?page=${page}&pageSize=20', {
    headers: { 'Accept': 'application/json' }
  })
  .then(r => r.json())
  .then(data => {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'novels', data: data, page: ${page} }));
  })
  .catch(e => {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message }));
  });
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
  .catch(e => {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message }));
  });
})();
true;
`

// 본문 추출 로직 강화: 여러 선택자를 시도하고 텍스트를 정제합니다.
const makeFetchReaderJS = (href: string) => `
(function() {
  fetch('${href}')
  .then(r => r.text())
  .then(html => {
    var parser = new DOMParser();
    var doc = parser.parseFromString(html, 'text/html');
    
    // 본문이 들어있을 법한 여러 선택자들을 시to
    var contentSelectors = ['.novel-epub-rendered', '#novel_content', '.view-content', '.content', 'article'];
    var content = null;
    for (var selector of contentSelectors) {
      content = doc.querySelector(selector);
      if (content && content.innerText.trim().length > 10) break;
    }

    var text = '';
    if (content) {
      // 불필요한 태그(광고, 버튼 등) 제거
      var extras = content.querySelectorAll('script, style, button, .ad-container');
      extras.forEach(el => el.remove());
      text = content.innerText.trim();
    } else {
      text = '본문을 찾을 수 없습니다. (HTML 구조가 변경되었을 수 있습니다)';
    }
    
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'reader', text: text }));
  })
  .catch(e => {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message }));
  });
})();
true;
`

export default function App() {
  const webviewRef = useRef<WebView>(null)
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [showChallenge, setShowChallenge] = useState(false)
  
  // 소설 목록 관련 상태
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
        if (msg.page === 1) {
          setNovels(msg.data.novels)
        } else {
          setNovels(prev => [...prev, ...msg.data.novels])
        }
        setPage(msg.page)
        setIsMoreLoading(false)
        setStep('list')
      } else if (msg.type === 'episodes') {
        setEpisodes(msg.data)
        setStep('episodes')
      } else if (msg.type === 'reader') {
        setReaderText(msg.text)
        setStep('reader')
      } else if (msg.type === 'error') {
        console.log('에러:', msg.message)
        setIsMoreLoading(false)
      }
    } catch (e) {
      console.log('메시지 파싱 에러:', e)
    }
  }

  const onNavigationStateChange = (navState: any) => {
    const isChallenge =
      navState.title?.includes('Just a moment') ||
      navState.title?.includes('잠시만') ||
      navState.url.includes('challenges.cloudflare.com')

    setShowChallenge(isChallenge)

    if (
      !fetchedRef.current &&
      navState.title &&
      !isChallenge &&
      navState.url.includes('sbxh1.com') &&
      !navState.url.includes('challenges')
    ) {
      fetchedRef.current = true
      webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1))
    }
  }

  // 다음 페이지 소설 불러오기
  const loadMoreNovels = () => {
    if (isMoreLoading || step !== 'list') return
    setIsMoreLoading(true)
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(page + 1))
  }

  const fetchEpisodes = (novel: Novel) => {
    setSelectedNovel(novel)
    setStep('loading')
    webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(novel.id))
  }

  const openReader = (episode: Episode) => {
    setSelectedEpisode(episode)
    setStep('loading')
    webviewRef.current?.injectJavaScript(makeFetchReaderJS(episode.href))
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
          javaScriptEnabled={true}
          domStorageEnabled={true}
          sharedCookiesEnabled={true}
          thirdPartyCookiesEnabled={true}
          originWhitelist={['*']}
          userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
          onNavigationStateChange={onNavigationStateChange}
          onMessage={onMessage}
        />
      </View>

      {!showChallenge && (
        <View style={styles.container}>
          {step === 'auth' && (
            <View style={styles.center}>
              <ActivityIndicator size="large" color="#007AFF" />
              <Text style={{ marginTop: 12, color: '#666' }}>서버 연결 중...</Text>
            </View>
          )}

          {step === 'loading' && (
            <View style={styles.center}>
              <ActivityIndicator size="large" color="#007AFF" />
              <Text style={{ marginTop: 12, color: '#666' }}>데이터를 불러오는 중...</Text>
            </View>
          )}

          {step === 'reader' && selectedNovel && selectedEpisode && (
            <View style={styles.container}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('episodes')}>
                <Text style={styles.backText}>← {selectedEpisode.num}</Text>
              </TouchableOpacity>
              <ScrollView style={styles.readerScroll} contentContainerStyle={styles.readerContent}>
                <Text style={styles.readerText}>{readerText}</Text>
              </ScrollView>
            </View>
          )}

          {step === 'episodes' && selectedNovel && (
            <View style={styles.container}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('list')}>
                <Text style={styles.backText}>← 소설 목록</Text>
              </TouchableOpacity>
              <Text style={styles.title}>{selectedNovel.title}</Text>
              <FlatList
                data={episodes}
                keyExtractor={item => item.id}
                renderItem={({ item }) => (
                  <TouchableOpacity style={styles.card} onPress={() => openReader(item)}>
                    <Text style={styles.novelTitle}>{item.num} {item.title}</Text>
                    <Text style={styles.novelAuthor}>{item.date}</Text>
                  </TouchableOpacity>
                )}
              />
            </View>
          )}

          {step === 'list' && (
            <View style={styles.container}>
              <Text style={styles.title}>📚 NTK 소설</Text>
              <FlatList
                data={novels}
                keyExtractor={(item, index) => item.id + index}
                renderItem={({ item }) => (
                  <TouchableOpacity style={styles.card} onPress={() => fetchEpisodes(item)}>
                    <Text style={styles.novelTitle}>{item.title}</Text>
                    <Text style={styles.novelAuthor}>{item.author}</Text>
                    <Text style={styles.novelGenre}>{item.genre} · {item.episodeCount}화</Text>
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
