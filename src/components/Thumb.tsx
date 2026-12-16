import { useEffect, useState } from 'react'
import { Image, View } from 'react-native'
import { WebView } from 'react-native-webview'

const nativeFailedHosts = new Set<string>()
const hostOf = (u: string) => { const m = /^https?:\/\/([^\/?#]+)/i.exec(u || ''); return m ? m[1] : '' }
export const WebThumb = ({ uri, baseDomain, ua, style }: { uri: string; baseDomain: string; ua: string; style: any }) => {
const safe = uri.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
const html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;height:100%;background:transparent;overflow:hidden}img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}</style></head><body><img src="${safe}" onerror="window.ReactNativeWebView.postMessage('img-error')"></body></html>`
return (
<View style={style} pointerEvents="none">
<WebView
originWhitelist={['*']}
source={{ html, baseUrl: baseDomain + '/' }}
style={{ flex: 1, backgroundColor: 'transparent' }}
containerStyle={{ backgroundColor: 'transparent' }}
scrollEnabled={false}
userAgent={ua}
sharedCookiesEnabled={true}
thirdPartyCookiesEnabled={true}
onMessage={e => { if (e.nativeEvent.data === 'img-error') console.log('WebThumb 실패:', uri) }}
onError={e => console.log('WebThumb 웹뷰 오류:', uri, e.nativeEvent?.description)}
onHttpError={e => console.log('WebThumb HTTP 오류:', uri, e.nativeEvent?.statusCode)}
/>
</View>
)
}
export const Thumb = ({ uri, baseDomain, ua, style }: { uri: string; baseDomain: string; ua: string; style: any }) => {
const [nativeFailed, setNativeFailed] = useState(nativeFailedHosts.has(hostOf(uri)))
useEffect(() => { setNativeFailed(nativeFailedHosts.has(hostOf(uri))) }, [uri])
if (!uri) return null
if (nativeFailed) return <WebThumb uri={uri} baseDomain={baseDomain} ua={ua} style={style} />
return (
<Image
source={{
uri,
headers: {
Referer: baseDomain + '/',
'User-Agent': ua,
Accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
},
}}
style={style}
resizeMode="cover"
onError={e => {
const err = String((e.nativeEvent as any)?.error || '')
console.log('썸네일 실패(네이티브→웹뷰로 전환):', uri, err)
nativeFailedHosts.add(hostOf(uri))
setNativeFailed(true)
}}
/>
)
}
