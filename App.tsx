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
  num: string
  title: string
  date: string
  href: string
}

const EXTRACT_COOKIE_JS = `
  window.ReactNativeWebView.postMessage(document.cookie);
  true;
`

export default function App() {
  const webviewRef = useRef<WebView>(null)
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [showChallenge, setShowChallenge] = useState(false)
  const [novels, setNovels] = useState<Novel[]>([])
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [readerUrl, setReaderUrl] = useState('')
  const cookieRef = useRef('')
  const fetchedRef = useRef(false)

  const fetchNovels = async (cookie: string) => {
    if (fetchedRef.current) return
    fetchedRef.current = true
    try {
      const res = await fetch(`${BASE}/api/novel-list?page=1&pageSize=20`, {
        headers: {
          'Cookie': cookie,
          'Referer': `${BASE}/novel`,
          'Accept': 'application/json',
        },
      })
      const text = await res.text()
      if (text.startsWith('<')) {
        fetchedRef.current = false
        return
      }
      const data = JSON.parse(text)
      setNovels(data.novels)
      setStep('list')
    } catch (e) {
      fetchedRef.current = false
    }
  }

  const fetchEpisodes = async (novel: Novel) => {
    setSelectedNovel(novel)
    setStep('loading')
    try {
      const res = await fetch(`${BASE}/novel/${novel.id}`, {
        headers: {
          'Cookie': cookieRef.current,
          'Referer': `${BASE}/novel`,
        },
      })
      const html = await res.text()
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
      setEpisodes(eps)
      setStep('episodes')
    } catch (e) {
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
      webviewRef.current?.injectJavaScript(EXTRACT_COOKIE_JS)
    }
  }

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />

      {/* 인증용 WebView — auth 단계에서만 보임 */}
      <View style={step === 'auth' ? styles.webview : styles.hidden}>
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
        {/* Cloudflare 챌린지가 아닐 때만 오버레이 표시 */}
        {!showChallenge && (
          <View style={styles.overlay}>
            <ActivityIndicator size="large" />
            <Text style={{ marginTop: 12, color: '#666' }}>인증 중...</Text>
          </View>
        )}
      </View>

      {step === 'loading' && (
        <View style={styles.center}>
          <ActivityIndicator size="large" />
          <Text style={{ marginTop: 12, color: '#666' }}>불러오는 중...</Text>
        </View>
      )}

      {step === 'reader' && (
        <View style={styles.webview}>
          <TouchableOpacity style={styles.backBtn} onPress={() => setStep('episodes')}>
            <Text style={styles.backText}>← 목록으로</Text>
          </TouchableOpacity>
          <WebView
            source={{ uri: `${BASE}${readerUrl}` }}
            style={styles.webview}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            sharedCookiesEnabled={true}
            userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
          />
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
                  onPress={() => {
                    setReaderUrl(item.href)
                    setStep('reader')
                  }}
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
  hidden: {
    width: 0,
    height: 0,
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
})