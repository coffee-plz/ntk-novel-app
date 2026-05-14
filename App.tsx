cat > App.tsx << 'EOF'
import { StatusBar } from 'expo-status-bar'
import { StyleSheet, View, Platform } from 'react-native'

export default function App() {
  if (Platform.OS === 'web') {
    return (
      <View style={styles.container}>
        <iframe
          src="https://sbxh1.com/novel"
          style={{ width: '100%', height: '100%', border: 'none' }}
        />
      </View>
    )
  }

  const { WebView } = require('react-native-webview')
  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <WebView
        source={{ uri: 'https://sbxh1.com/novel' }}
        style={styles.webview}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        sharedCookiesEnabled={true}
        userAgent="Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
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
EOF