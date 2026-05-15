import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView, TextInput } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState, useEffect, useCallback } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

const BASE = 'https://sbxh1.com'

/** 1. 서버 요청 JS 생성 함수 (필터 쿼리 포함) **/
const makeFetchNovelsJS = (page: number, query: string, includes: string[], excludes: string[]) => {
  // 실제 사이트 API 규격에 맞게 쿼리 스트링 조립
  // q: 검색어, g: 포함 장르(배열/쉼표), ex_g: 제외 장르(배열/쉼표)
  const q = encodeURIComponent(query);
  const inc = encodeURIComponent(includes.join(','));
  const exc = encodeURIComponent(excludes.join(','));
  
  return `
    (function() {
      const url = '/api/novel-list?page=${page}&pageSize=20&q=${q}&g=${inc}&ex_g=${exc}';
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
      .catch(e => { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message })); });
    })();
    true;
  `;
};

// ... (makeFetchEpisodesJS, EXTRACT_OPENED_SHADOW_JS 등은 이전과 동일) ...

export default function App() {
  const webviewRef = useRef<WebView>(null)
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [showChallenge, setShowChallenge] = useState(false)
  const [novels, setNovels] = useState<any[]>([])
  const [page, setPage] = useState(1)
  const [isMoreLoading, setIsMoreLoading] = useState(false)
  
  // 검색 및 필터 상태
  const [searchQuery, setSearchQuery] = useState('')
  const [includeGenres, setIncludeGenres] = useState<string[]>([])
  const [excludeGenres, setExcludeGenres] = useState<string[]>([])
  const [selectedNovel, setSelectedNovel] = useState<any>(null)
  const [episodes, setEpisodes] = useState<any[]>([])
  const [readerText, setReaderText] = useState('')

  // 장르 목록 (이 부분은 사이트에서 제공하는 고정 장르 리스트로 구성하는 것이 좋습니다)
  const GENRE_LIST = ['현대판타지', '판타지', '무협', '로맨스', '라이트노벨', '미스터리'];

  /** 2. 서버 데이터 요청 함수 **/
  const requestNovels = useCallback((targetPage: number, isNew: boolean = false) => {
    if (isNew) setIsMoreLoading(false);
    webviewRef.current?.injectJavaScript(
      makeFetchNovelsJS(targetPage, searchQuery, includeGenres, excludeGenres)
    );
  }, [searchQuery, includeGenres, excludeGenres]);

  /** 3. 필터 변경 시 자동 재검색 (디바운스 효과) **/
  useEffect(() => {
    if (step !== 'list') return;
    const delayDebounceFn = setTimeout(() => {
      setPage(1);
      requestNovels(1, true);
    }, 500); // 0.5초 대기 후 서버 요청

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery, includeGenres, excludeGenres]);

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'novels') {
        if (msg.isNewSearch) setNovels(msg.data.novels);
        else setNovels(prev => [...prev, ...msg.data.novels]);
        setPage(msg.page);
        setIsMoreLoading(false);
        setStep('list');
      } else if (msg.type === 'episodes') {
        setEpisodes(msg.data.items);
        setStep('episodes');
      } else if (msg.type === 'reader') {
        setReaderText(msg.text);
        setStep('reader');
      }
    } catch (e) { console.log(e); }
  }

  // 장르 토글 (포함 -> 제외 -> 해제)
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

  return (
    <SafeAreaView style={styles.container}>
      {/* 클라우드플레어 인증을 위한 숨겨진 웹뷰 */}
      <View style={showChallenge ? styles.webviewVisible : styles.webviewHidden}>
        <WebView 
          ref={webviewRef} 
          source={{ uri: `${BASE}/novel` }} 
          onNavigationStateChange={(nav) => {
            const isCfm = nav.title?.includes('Just a moment');
            setShowChallenge(isCfm);
            if (!isCfm && novels.length === 0) requestNovels(1, true);
          }}
          onMessage={onMessage}
        />
      </View>

      {!showChallenge && (
        <View style={styles.container}>
          {step === 'list' && (
            <View style={styles.container}>
              <Text style={styles.headerTitle}>검색 및 필터</Text>
              
              {/* 입력창 */}
              <TextInput 
                style={styles.searchBar} 
                placeholder="검색어를 입력하면 서버에서 찾아옵니다..." 
                value={searchQuery} 
                onChangeText={setSearchQuery} 
              />
              
              {/* 장르 선택 영역 */}
              <View style={{ marginBottom: 10 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
                  {GENRE_LIST.map(g => (
                    <TouchableOpacity 
                      key={g} 
                      onPress={() => toggleGenre(g)}
                      style={[
                        styles.chip, 
                        includeGenres.includes(g) && styles.chipBlue,
                        excludeGenres.includes(g) && styles.chipRed
                      ]}
                    >
                      <Text style={[styles.chipText, (includeGenres.includes(g) || excludeGenres.includes(g)) && { color: '#fff' }]}>
                        {excludeGenres.includes(g) ? `✕ ${g}` : g}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              {/* 결과 목록 */}
              <FlatList 
                data={novels} 
                keyExtractor={(item) => item.id.toString()}
                renderItem={({ item }) => (
                  <TouchableOpacity style={styles.item} onPress={() => { setSelectedNovel(item); setStep('loading'); }}>
                    <Text style={styles.itemTitle}>{item.title}</Text>
                    <Text style={styles.itemInfo}>{item.author} | {item.genre}</Text>
                  </TouchableOpacity>
                )}
                onEndReached={() => {
                  if (!isMoreLoading) {
                    setIsMoreLoading(true);
                    requestNovels(page + 1);
                  }
                }}
                ListEmptyComponent={<Text style={styles.empty}>검색 결과가 없습니다.</Text>}
              />
            </View>
          )}
          {/* ... 에피소드 및 리더 화면은 이전 코드와 동일 ... */}
        </View>
      )}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  webviewVisible: { ...StyleSheet.absoluteFillObject, zIndex: 999 },
  webviewHidden: { width: 0, height: 0, position: 'absolute' },
  headerTitle: { fontSize: 22, fontWeight: 'bold', margin: 16 },
  searchBar: { margin: 16, marginTop: 0, padding: 12, backgroundColor: '#f1f3f5', borderRadius: 10 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#eee', marginRight: 8 },
  chipBlue: { backgroundColor: '#007AFF' },
  chipRed: { backgroundColor: '#FF3B30' },
  chipText: { fontSize: 13 },
  item: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee' },
  itemTitle: { fontSize: 16, fontWeight: 'bold' },
  itemInfo: { fontSize: 13, color: '#666' },
  empty: { textAlign: 'center', marginTop: 50, color: '#999' }
})