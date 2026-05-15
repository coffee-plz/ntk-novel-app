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

const makeFetchReaderJS = (href: string) => `
(function() {
  fetch('${href}')
  .then(r => r.text())
  .then(html => {
    var parser = new DOMParser();
    var doc = parser.parseFromString(html, 'text/html');
    
    // Next.js의 데이터를 담고 있는 스크립트 태그를 찾습니다.
    var script = doc.querySelector('#__NEXT_DATA__');
    var text = '';

    if (script) {
      try {
        var jsonData = JSON.parse(script.textContent);
        // JSON 구조 내에서 실제 소설 본문(content)을 추출합니다.
        // 사이트 구조에 따라 props.pageProps.data.content 또는 유사한 경로에 위치합니다.
        var pageProps = jsonData.props.pageProps;
        var content = pageProps.episode?.content || pageProps.data?.content || '';
        
        if (content) {
          // HTML 태그가 포함되어 있을 수 있으므로 임시 div를 만들어 텍스트만 추출합니다.
          var tempDiv = document.createElement('div');
          tempDiv.innerHTML = content;
          text = tempDiv.innerText.trim();
        } else {
          text = '본문 데이터를 찾을 수 없습니다.';
        }
      } catch (e) {
        text = '데이터 파싱 중 오류가 발생했습니다: ' + e.message;
      }
    } else {
      // 스크립트 태그가 없는 경우 기존 방식(DOM 추출) 시도
      var container = doc.querySelector('.novel-epub-rendered') || doc.querySelector('.view-content');
      text = container ? container.innerText.trim() : '본문을 불러올 수 없습니다.';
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

    if (!fetchedRef.current && navState.title && !isChallenge && navState.url.includes('sbxh1.com') && !navState.url.includes('challenges')) {
      fetchedRef.current = true
      webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1))
    }
  }

  const loadMoreNovels = () => {
    if (isMoreLoading || step !== 'list') return
    setIsMoreLoading(true)
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(page + 1))
  }

  const fetchEpisodes = (novel) => {
    setSelectedNovel(novel)
    setStep('loading')
    webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(novel.id))
  }

  const openReader = (episode) => {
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
