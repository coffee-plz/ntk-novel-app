import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native'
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
  episodeNumber: number
  title: string
}

const EXTRACT_COOKIE_JS = `
  window.ReactNativeWebView.postMessage(document.cookie);
  true;
`

export default function App() {
  const webviewRef = useRef<WebView>(null)
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [novels, setNovels] = useState<Novel[]>([])
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [readerUrl, setReaderUrl] = useState('')
  const cookieRef = useRef('')
  const fetchedRef = useRef(false)

  const fetchNovels = async (cookie: string) => {
    if (fetchedRef.current) return
    fetchedRef.current = true
    setStep('loading')
    try {
      const res = await fetch(`${BASE}/api/novel-list?page=1&pageSize=20`, {
        headers: {
          'Cookie': cookie,
          'Referer': `${BASE}/novel`,
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
          'Accept': 'application/json',
        },
      })
      const text = await res.text()
      if (text.startsWith('<')) {
        // Cloudflare HTML 반환 시 재시도
        fetchedRef.current = false
        setStep('auth')
        return
      }
      const data = JSON.parse(text)
      setNovels(data.novels)
      setStep('list')
    } catch (e) {
      fetchedRef.current = false
      setStep('auth')
    }
  }

  const fetchEpisodes = async (novel: Novel) => {
    setSelectedNovel(novel)
    setStep('loading')
    try {
      const res = await fetch(`${BASE}/api/novel/${novel.id}/episodes?page=1&pageSize=50`, {
        headers: {
          'Cookie': cookieRef.current,
          'Referer': `${BASE}/novel/${novel.id}`,
          'Accept': 'application/json',
        },
      })
      const text = await res.text()
      console.log('에피소드 응답:', text.substring(0, 300))
      const data = JSON.parse(text)
      setEpisodes(data.episodes || data)
      setStep('episodes')
    } catch (e) {
      console.log('에피소드 에러:', e)
      setStep('list')
    }
  }

  const onMessage = async (event: any) => {
    const cookie = event.nativeEvent.data
    if (cookie && cookie.length > 0) {
      cookieRef.current = cookie
      await fetchNovels(cookie)
    }
  }

  const onNavigationStateChange = (navState: any) => {
    if (
      navState.title &&
      !navState.title.includes('Just a moment') &&
      !navState.title.includes('잠시만') &&
      navState.url.includes('sbxh1.com')
    ) {
      webviewRef.current?.injectJavaScript(EXTRACT_COOKIE_JS)
    }
  }

  if (step === 'auth') {
    return (
      <View style={styles.container}>
        <StatusBar style="auto" />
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
    )
  }

  if (step === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
        <Text style={{ marginTop: 12, color: '#666' }}>불러오는 중...</Text>
      </View>
    )
  }

  if (step === 'reader') {
    return (
      <View style={styles.container}>
        <TouchableOpacity style={styles.backBtn} onPress={() => setStep('episodes')}>
          <Text style={styles.backText}>← 목록으로</Text>
        </TouchableOpacity>
        <WebView
          source={{ uri: readerUrl }}
          style={styles.webview}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          sharedCookiesEnabled={true}
          userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
        />
      </View>
    )
  }

  if (step === 'episodes' && selectedNovel) {
    return (
      <View style={styles.container}>
        <TouchableOpacity style={styles.backBtn} onPress={() => setStep('list')}>
          <Text style={styles.backText}>← 소설 목록</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{selectedNovel.title}</Text>
        <FlatList
          data={episodes}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              onPress={() => {
                setReaderUrl(`${BASE}/novel/${selectedNovel.id}/${item.id}`)
                setStep('reader')
              }}
            >
              <Text style={styles.novelTitle}>{item.episodeNumber}화 {item.title}</Text>
            </TouchableOpacity>
          )}
        />
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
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
})