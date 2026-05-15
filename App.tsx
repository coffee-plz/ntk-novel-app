import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView } from 'react-native'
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

const FETCH_NOVELS_JS = `
(function() {
  fetch('/api/novel-list?page=1&pageSize=20', {
    headers: { 'Accept': 'application/json' }
  })
  .then(r => r.json())
  .then(data => {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'novels', data: data }));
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
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'html', novelId: '${novelId}', html: html }));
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
    var content = doc.querySelector('.novel-epub-rendered');
    var text = content ? content.innerText : '본문을 불러올 수 없어요';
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
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null)
  const [readerText, setReaderText] = useState('')
  const fetchedRef = useRef(false)

  const parseEpisodes = (html: string): Episode[] => {
    const eps: Episode[] = []
    const liRegex = /<li[^>]*data-ep="(\d+)"[^>]*>[\s\S]*?<a[^>]*href="(\/novel\/[^"]+)"[\s\S]*?<span[^>]*ne-num[^>]*>([^<]+)<\/span>[\s\S]*?<span[^>]*ne-title[^>]*>([^<]+)<\/span>[\s\S]*?<span[^>]*ne-date[^>]*>([^<]+)<\/span>/g
    let match
    while ((match = liRegex.exec(html)) !== null) {
      eps.push({
        id: match[1],
        href: match[2],
        num: match[3].trim(),
        title: match[4].trim(),
        date: match[5].trim(),
      })
    }
    return eps
  }

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'novels') {
        setNovels(msg.data.novels)
        setStep('list')
      } else if (msg.type === 'html') {
        const eps = parseEpisodes(msg.html)
        setEpisodes(eps)
        setStep('episodes')
      } else if (msg.type === 'reader') {
        setReaderText(msg.text)
        setStep('reader')
      } else if (msg.type === 'error') {
        console.log('에러:', msg.message)
      }
    } catch (e) {
      console.log('메시지 파싱 에러:', e)
    }
  }

  const onNavigationStateChange = (navState: any) => {
    const isChallenge =
      navState.title?.includes('Just a moment') ||
      navState.title?.includes('잠시만')

    setShowChallenge(isChallenge)

    if (
      !fetchedRef.current &&
      navState.title &&
      !isChallenge &&
      navState.url.includes('sbxh1.com')
    ) {
      fetchedRef.current = true
      webviewRef.current?.injectJavaScript(FETCH_NOVELS_JS)
    }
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
    <View style={styles.container}>
      <StatusBar style="auto" />

      {/* 인증용 WebView — 항상 숨김으로 유지 */}
      <View style={styles.webviewHidden}>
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
        {!showChallenge && step === 'auth' && (
          <View style={styles.overlay}>
            <ActivityIndicator size="large" />
            <Text style={{ marginTop: 12, color: '#666' }}>인증 중...</Text>
          </View>
        )}
      </View>

      {step === 'auth' && (
        <View style={styles.center}>
          {showChallenge ? (
            <Text style={{ color: '#666' }}>Cloudflare 인증이 필요해요</Text>
          ) : (
            <>
              <ActivityIndicator size="large" />
              <Text style={{ marginTop: 12, color: '#666' }}>인증 중...</Text>
            </>
          )}
        </View>
      )}

      {step === 'loading' && (
        <View style={styles.center}>
          <ActivityIndicator size="large" />
          <Text style={{ marginTop: 12, color: '#666' }}>불러오는 중...</Text>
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
          {episodes.length === 0 ? (
            <Text style={{ padding: 16, color: '#999' }}>에피소드를 불러올 수 없어요</Text>
          ) : (
            <FlatList
              data={episodes}
              keyExtractor={item => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.card}
                  onPress={() => openReader(item)}
                >
                  <Text style={styles.novelTitle}>{item.num} {item.title}</Text>
                  <Text style={styles.novelAuthor}>{item.date}</Text>
                </TouchableOpacity>
              )}
            />
          )}
        </View>
      )}

      {step === 'list' && (
        <View style={styles.container}>
          <Text style={styles.title}>📚 NTK 소설</Text>
          <FlatList
            data={novels}
            keyExtractor={item => item.id}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.card} onPress={() => fetchEpisodes(item)}>
                <Text style={styles.novelTitle}>{item.title}</Text>
                <Text style={styles.novelAuthor}>{item.author}</Text>
                <Text style={styles.novelGenre}>{item.genre} · {item.episodeCount}화</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  webview: {
    flex: 1,
  },
  webviewHidden: {
    width: 0,
    height: 0,
    position: 'absolute',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    margin: 16,
    marginTop: 60,
  },
  backBtn: {
    paddingTop: 60,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  backText: {
    fontSize: 16,
    color: '#007AFF',
  },
  card: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  novelTitle: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  novelAuthor: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  novelGenre: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
  readerScroll: {
    flex: 1,
  },
  readerContent: {
    padding: 20,
    paddingBottom: 60,
  },
  readerText: {
    fontSize: 16,
    lineHeight: 28,
    color: '#222',
  },
})