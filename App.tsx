import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef } from 'react'

const BYPASS_JS = `
(function() {
  // Cloudflare 챌린지 감지 후 자동 통과 시도
  function checkAndBypass() {
    const title = document.title;
    const body = document.body ? document.body.innerText : '';
    if (
      title.includes('Just a moment') ||
      body.includes('Checking your browser') ||
      body.includes('cf-browser-verification')
    ) {
      // 챌린지 폼 자동 제출 시도
      const form = document.querySelector('#challenge-form');
      if (form) form.submit();

      // 챌린지 버튼 클릭 시도
      const btn = document.querySelector('input[type=submit], button[type=submit]');
      if (btn) btn.click();
    }
  }

  checkAndBypass();
  setInterval(checkAndBypass, 1000);
})();
true;
`

export default function App() {
  const webviewRef = useRef<WebView>(null)

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <WebView
        ref={webviewRef}
        source={{ uri: 'https://sbxh1.com/novel' }}
        style={styles.webview}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        sharedCookiesEnabled={true}
        thirdPartyCookiesEnabled={true}
        injectedJavaScript={BYPASS_JS}
        userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
        onShouldStartLoadWithRequest={() => true}
        onNavigationStateChange={(navState) => {
          console.log('현재 URL:', navState.url)
          console.log('타이틀:', navState.title)
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  webview: {
    flex: 1,
  },
})