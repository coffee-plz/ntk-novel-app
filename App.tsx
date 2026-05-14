import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef } from 'react'

const BYPASS_JS = `
(function() {
  function checkAndBypass() {
    const title = document.title;
    const body = document.body ? document.body.innerText : '';
    if (
      title.includes('Just a moment') ||
      body.includes('Checking your browser') ||
      body.includes('cf-browser-verification')
    ) {
      const form = document.querySelector('#challenge-form');
      if (form) form.submit();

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
        onShouldStartLoadWithRequest={(request) => {
          if (request.url.startsWith('about:')) return true
          return true
        }}
        allowingReadAccessToURL="https://sbxh1.com"
        originWhitelist={['*']}
        mixedContentMode="always"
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