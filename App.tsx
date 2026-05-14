import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState } from 'react'
import CookieManager from '@react-native-cookies/cookies'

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

export default function App() {
  const webviewRef = useRef<WebView>(null)
  const [ready, setReady] = useState(false)
  const [novels, setNovels] = useState<Novel[]>([])
  const [loading, setLoading] = useState(false)

  const fetchNovels = async () => {
    setLoading(true)
    const cookies = await CookieManager.get(BASE)
    const cookieStr = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v.value}`)
      .join('; ')

    const res = await fetch(`${BASE}/api/novel-list?page=1&pageSize=20`, {
      headers: {
        'Cookie': cookieStr,
        'Referer': `${BASE}/novel`,
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      },
    })
    const data = await res.json()
    setNovels(data.novels)
    setLoading(false)
  }

  // Cloudflare 통과 완료 감지
  const onNavigationStateChange = async (navState: any) => {
    if (navState.title && !navState.title.includes('Just a moment') && navState.url.includes('sbxh1.com')) {
      setReady(true)
      await fetchNovels()
    }
  }

  if (!ready) {
    return (
      <View style={styles.container}>
        <Text style={styles.loadingText}>인증 중...</Text>
        <WebView
          ref={webviewRef}
          source={{ uri: `${BASE}/novel` }}
          style={styles.hidden}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          sharedCookiesEnabled={true}
          thirdPartyCookiesEnabled={true}
          originWhitelist={['*']}
          userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
          onNavigationStateChange={onNavigationStateChange}
        />
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <Text style={styles.title}>📚 NTK 소설</Text>
      {loading ? (
        <ActivityIndicator size="large" />
      ) : (
        <FlatList
          data={novels}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.card}>
              <Text style={styles.novelTitle}>{item.title}</Text>
              <Text style={styles.novelAuthor}>{item.author}</Text>
              <Text style={styles.novelGenre}>{item.genre} · {item.episodeCount}화</Text>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 60,
    paddingHorizontal: 16,
    backgroundColor: '#fff',
  },
  hidden: {
    width: 0,
    height: 0,
  },
  loadingText: {
    textAlign: 'center',
    marginTop: 100,
    fontSize: 16,
    color: '#666',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 16,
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