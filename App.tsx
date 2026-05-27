import { StatusBar } from 'expo-status-bar'
import * as Clipboard from 'expo-clipboard'
import * as FileSystem from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, SafeAreaView, Modal, TextInput, Alert, Dimensions, Animated, Image } from 'react-native'
import { WebView } from 'react-native-webview'
import { useRef, useState, useEffect } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import Slider from '@react-native-community/slider'

const { width, height } = Dimensions.get('window');

interface Novel { id: string; title: string; author: string; status: string; episodeCount: number; genre: string; thumbnailUrl: string; platform: string; paid: string }
interface Episode { id: string; num: string; title: string; date: string; href: string; paid: 'free' | 'partial' | 'paid' | ''; platform: string }
interface NovelDetail { description: string; tags: string; thumbnail: string; }
type FilterState = 'none' | 'include' | 'exclude'

const FILTER_DATA = {
  genres: [
    { label: '판타지', value: 'fantasy' }, { label: '무협', value: 'wuxia' }, { label: '현대', value: 'modern' },
    { label: '성인(19)', value: 'adult19' }, { label: 'BL', value: 'bl' }, { label: '로맨스판타지', value: 'romance_fantasy' },
    { label: '로맨스', value: 'romance' }, { label: '라이트노벨', value: 'light_novel' }, { label: '기타 장르', value: 'etc' }
  ],
  platforms: [
    { label: '사용자', value: 'user' }, { label: '노벨피아', value: 'novelpia' }, { label: '북토끼', value: 'booktoki' },
    { label: '카카오페이지', value: 'kakaopage' }, { label: '문피아', value: 'munpia' }, { label: '조아라', value: 'joara' },
    { label: '시리즈', value: 'series' }, { label: '리디북스', value: 'ridi' }, { label: '기타 플랫폼', value: 'etc' }
  ],
  tags: [
    { label: '하렘', value: '하렘' }, { label: '현대판타지', value: '현대판타지' }, { label: 'TS', value: 'TS' },
    { label: '집착', value: '집착' }, { label: '일상', value: '일상' }, { label: '먼치킨', value: '먼치킨' },
    { label: '순애', value: '순애' }, { label: '아카데미', value: '아카데미' }, { label: '착각', value: '착각' },
    { label: '빙의', value: '빙의' }, { label: '중세', value: '중세' }, { label: '성장', value: '성장' },
    { label: '피폐', value: '피폐' }, { label: '전생', value: '전생' }, { label: '후회', value: '후회' },
    { label: '남성향', value: '남성향' }, { label: '조교', value: '조교' }, { label: '백합', value: '백합' },
    { label: '코미디', value: '코미디' }, { label: '헌터', value: '헌터' }, { label: '인터넷방송', value: '인터넷방송' },
    { label: '이세계', value: '이세계' }, { label: '게임', value: '게임' }, { label: '얀데레', value: '얀데레' },
    { label: '회귀', value: '회귀' }, { label: '드라마', value: '드라마' }, { label: '약피폐', value: '약피폐' },
    { label: 'SF', value: 'SF' }, { label: '남녀역전', value: '남녀역전' }, { label: 'NTL', value: 'NTL' },
    { label: '퓨전', value: '퓨전' }, { label: '아포칼립스', value: '아포칼립스' }, { label: '떡타지', value: '떡타지' },
    { label: '환생', value: '환생' }, { label: '근친', value: '근친' }, { label: '복수', value: '복수' },
    { label: '상태창', value: '상태창' }, { label: '능욕', value: '능욕' }, { label: 'NTR', value: 'NTR' },
    { label: '최면', value: '최면' }, { label: '모험', value: '모험' }, { label: '힐링', value: '힐링' },
    { label: '써줘용', value: '써줘용' }, { label: '구원', value: '구원' }, { label: '대체역사', value: '대체역사' },
    { label: '인외', value: '인외' }, { label: '기타', value: '기타' }, { label: '스포츠', value: '스포츠' },
    { label: '러브코미디', value: '러브코미디' }, { label: 'SM', value: 'SM' }, { label: '생존', value: '생존' },
    { label: '노맨스', value: '노맨스' }, { label: '다크판타지', value: '다크판타지' }, { label: '히어로', value: '히어로' },
    { label: '여주인공', value: '여주인공' }, { label: '마법소녀', value: '마법소녀' }, { label: '갤러리', value: '갤러리' },
    { label: '천재', value: '천재' }, { label: '전쟁', value: '전쟁' }, { label: '역키잡', value: '역키잡' },
    { label: '용사', value: '용사' }, { label: '캣파이트', value: '캣파이트' }, { label: '세뇌', value: '세뇌' },
    { label: '시스템', value: '시스템' }, { label: '타락', value: '타락' }, { label: '암타', value: '암타' },
    { label: '나데나데', value: '나데나데' }, { label: '성장형먼치킨', value: '성장형먼치킨' }, { label: '암컷타락', value: '암컷타락' },
    { label: '빌런', value: '빌런' }, { label: '영지', value: '영지' }, { label: '던전', value: '던전' },
    { label: '좀비', value: '좀비' }, { label: '노예', value: '노예' }, { label: '상식개변', value: '상식개변' },
    { label: '유부녀', value: '유부녀' }, { label: '커뮤니티', value: '커뮤니티' }, { label: '마법', value: '마법' },
    { label: '버튜버', value: '버튜버' }, { label: '이종족', value: '이종족' }
  ]
}

const INJECTED_BEFORE_CONTENT = `
(function() {
  window.__novelExtractorPassive = true;
})();
true;
`

const EXTRACT_OPENED_SHADOW_JS = `
(function() { 
  var checkCount = 0; 
  var maxChecks = 240;
  var minLength = 100;
  var sent = false;

  function cleanText(text) {
    return (text || '')
      .replace(/\\u00a0/g, ' ')
      .replace(/[ \\t]+\\n/g, '\\n')
      .replace(/\\n{3,}/g, '\\n\\n')
      .trim();
  }

  function sendReader(text) {
    if (sent) return;
    sent = true;
    clearInterval(timer);
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'reader',
      text: text && text.trim().length > 10 ? text.trim() : '본문을 불러오지 못했습니다.'
    }));
  }

  function getShadowHost() {
    var novelEl = document.querySelector('#novel_content');
    var rendered = document.querySelector('.novel-epub-rendered');
    var toolbar = document.querySelector('.vw-bot-mini--novel');
    var candidates = [
      (novelEl && novelEl.getRootNode && novelEl.getRootNode().host),
      (rendered && rendered.getRootNode && rendered.getRootNode().host),
      (toolbar && toolbar.parentElement && toolbar.parentElement.querySelector('div[style*="--novel-font-size"]')),
      document.querySelector('div[style*="--novel-font-size"]')
    ].filter(Boolean);

    for (var i = 0; i < candidates.length; i++) {
      if (isNovelRoot(getRoot(candidates[i]))) return candidates[i];
    }

    var all = document.querySelectorAll('body *');
    for (var j = 0; j < all.length; j++) {
      if (all[j].tagName && all[j].tagName.toLowerCase() === 'next-route-announcer') continue;
      if (isNovelRoot(getRoot(all[j]))) return all[j];
    }

    return candidates[0] || null;
  }

  function extractFromNovelTTS() {
    var ttsText = window.__novelTTSText;
    if (typeof ttsText !== 'string') return '';
    return cleanText(ttsText);
  }

  function getWindowTextCandidates() {
    return Object.keys(window).filter(function(k) {
      var key = k.toLowerCase();
      if (key.indexOf('novel') === -1 && key.indexOf('tts') === -1 && key.indexOf('content') === -1 && key.indexOf('episode') === -1) return false;
      try {
        return typeof window[k] === 'string' && cleanText(window[k]).length > 0;
      } catch (e) {
        return false;
      }
    }).map(function(k) {
      return { key: k, length: cleanText(window[k]).length };
    }).sort(function(a, b) { return b.length - a.length; }).slice(0, 10);
  }

  function extractFromWindowTextCandidates() {
    var candidates = getWindowTextCandidates();
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i].length > minLength) return cleanText(window[candidates[i].key]);
    }
    return '';
  }

  function getStorageTextCandidates() {
    var results = [];
    function scanStorage(storage, prefix) {
      if (!storage) return;
      for (var i = 0; i < storage.length; i++) {
        var key = storage.key(i);
        var low = String(key || '').toLowerCase();
        if (low.indexOf('novel') === -1 && low.indexOf('tts') === -1 && low.indexOf('content') === -1 && low.indexOf('episode') === -1) continue;
        var value = storage.getItem(key) || '';
        var len = cleanText(value).length;
        if (len > 0) results.push({ key: prefix + key, length: len });
      }
    }
    try { scanStorage(localStorage, 'localStorage.'); } catch (e) {}
    try { scanStorage(sessionStorage, 'sessionStorage.'); } catch (e) {}
    return results.sort(function(a, b) { return b.length - a.length; }).slice(0, 10);
  }

  function extractFromStorageCandidates() {
    var candidates = getStorageTextCandidates();
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i].length <= minLength) continue;
      var parts = candidates[i].key.split('.');
      var storageName = parts.shift();
      var key = parts.join('.');
      try {
        var value = storageName === 'localStorage' ? localStorage.getItem(key) : sessionStorage.getItem(key);
        if (value) return cleanText(value);
      } catch (e) {}
    }
    return '';
  }

  function readQuotedJsString(raw) {
    try {
      return JSON.parse(raw);
    } catch (e) {
      try {
        return Function('return ' + raw)();
      } catch (err) {
        return '';
      }
    }
  }

  function extractFromScripts() {
    var scripts = Array.from(document.scripts || []);
    for (var i = 0; i < scripts.length; i++) {
      var text = scripts[i].textContent || '';
      if (text.indexOf('__novelTTSText') === -1) continue;
      var match = text.match(/__novelTTSText\\s*=\\s*("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*')/);
      if (match) {
        var value = cleanText(readQuotedJsString(match[1]));
        if (value.length > minLength) return value;
      }
    }
    return '';
  }

  function getScriptHints() {
    return Array.from(document.scripts || []).map(function(script, index) {
      var text = script.textContent || '';
      var hasNovelTTS = text.indexOf('__novelTTSText') !== -1;
      var hasToken = text.indexOf('token') !== -1;
      var hasNovelContent = text.indexOf('novel-content') !== -1;
      if (!hasNovelTTS && !hasToken && !hasNovelContent) return null;
      return {
        index: index,
        length: text.length,
        hasNovelTTS: hasNovelTTS,
        hasToken: hasToken,
        hasNovelContent: hasNovelContent,
        sample: text.substring(Math.max(0, Math.min(text.length - 1, text.indexOf('__novelTTSText')) - 80), Math.max(0, Math.min(text.length, text.indexOf('__novelTTSText') + 220)))
      };
    }).filter(Boolean).slice(0, 10);
  }

  function summarizeEl(el) {
    if (!el) return null;
    return {
      tag: el.tagName || '',
      id: el.id || '',
      cls: el.getAttribute ? (el.getAttribute('class') || '') : '',
      style: el.getAttribute ? ((el.getAttribute('style') || '').substring(0, 160)) : '',
      textLen: cleanText(el.innerText || el.textContent).length,
      html: el.outerHTML ? el.outerHTML.substring(0, 260) : ''
    };
  }

  function getHostProbe() {
    var host = getShadowHost();
    if (!host) return null;
    var parent = host.parentElement;
    return {
      host: summarizeEl(host),
      parent: summarizeEl(parent),
      previousSibling: summarizeEl(host.previousElementSibling),
      nextSibling: summarizeEl(host.nextElementSibling),
      parentChildren: parent ? Array.from(parent.children).slice(0, 12).map(summarizeEl) : []
    };
  }

  function b64urlDecode(str) {
    var pad = str.length % 4 === 0 ? '' : '='.repeat(4 - str.length % 4);
    var bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function b64urlEncode(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  }

  async function hmacSign(secret, message) {
    var enc = new TextEncoder();
    var key = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    var sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
    return b64urlEncode(new Uint8Array(sig));
  }

  function xorDecrypt(payloadB64, token) {
    var payload = b64urlDecode(payloadB64);
    var xorKey = token.split('.')[0];
    var key = new TextEncoder().encode(xorKey);
    var result = new Uint8Array(payload.length);
    for (var i = 0; i < payload.length; i++) {
      result[i] = payload[i] ^ key[i % key.length];
    }
    return new TextDecoder('utf-8').decode(result);
  }

  function getCookie(name) {
    var match = document.cookie.match(new RegExp('(?:^|;\\\\s*)' + name + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : null;
  }

  async function resetNvCookie() {
    document.cookie = 'nv=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
    await fetch('/api/nv-issue', { method: 'POST', credentials: 'same-origin' });
  }

  function getIdsFromUrl(url) {
    var parts = String(url || '').split('/').filter(Boolean);
    var idx = parts.indexOf('novel');
    if (idx === -1 || !parts[idx + 1] || !parts[idx + 2]) return null;
    return { novelId: parts[idx + 1], episodeId: parts[idx + 2] };
  }

  function getValidNonce(token) {
    try {
      var payload = token.split('.')[0];
      var bytes = b64urlDecode(payload);
      var decoded = new TextDecoder('utf-8').decode(bytes);
      var tokenData = JSON.parse(decoded);
      if (tokenData && tokenData.nonce) return tokenData.nonce;
    } catch (e) {}
    return b64urlEncode(crypto.getRandomValues(new Uint8Array(24)));
  }

  async function fetchNovelTextViaApi(isRetry) {
    var ids = getIdsFromUrl(location.pathname);
    if (!ids) return '';

    var html = await fetch(location.href, { credentials: 'same-origin' }).then(function(r) { return r.text(); });
    var tokenMatch = html.match(/\\\\?"token\\\\?":\\\\?"(eyJ[A-Za-z0-9_-]+[A-Za-z0-9_=.-]*)\\\\?"/);
    if (!tokenMatch) throw new Error('token not found');

    var token = tokenMatch[1];
    var cookie = getCookie('nv');
    if (!cookie) {
      await resetNvCookie();
      cookie = getCookie('nv');
    }
    if (!cookie) throw new Error('nv cookie not found');

    var nonce = getValidNonce(token);
    var proof = await hmacSign(cookie, token + '.' + nonce + '.' + navigator.userAgent);
    var resp = await fetch('/api/novel-content', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'content-type': 'application/json',
        'x-novel-client': 'shadow-v2'
      },
      body: JSON.stringify({
        novelId: ids.novelId,
        episodeId: ids.episodeId,
        token: token,
        nonce: nonce,
        proof: proof
      })
    });

    if (!resp.ok) {
      if (!isRetry) {
        await resetNvCookie();
        return fetchNovelTextViaApi(true);
      }
      var errText = '';
      try {
        errText = await resp.text();
      } catch (e) {}
      throw new Error('novel-content ' + resp.status + (errText ? ': ' + errText.substring(0, 180) : ''));
    }
    var data = await resp.json();
    if (!data.ok || !data.payload) throw new Error('empty payload');

    var text = xorDecrypt(data.payload, token);
    if (text && text.charAt(0) === '%') text = decodeURIComponent(text);
    return cleanText(text);
  }

  function getRoot(host) {
    return host
      ? (host.shadowRoot
        || (window.__getNovelShadowRoot && window.__getNovelShadowRoot(host))
        || null)
      : null;
  }

  function isNovelRoot(root) {
    if (!root) return false;
    if (root.querySelector && root.querySelector('#novel_content, .novel-epub-rendered, .vw-bot-mini--novel')) return true;
    var text = cleanText(root.innerText || root.textContent);
    return text.length > minLength;
  }

  function countUsefulShadowRoots() {
    var count = 0;
    var all = document.querySelectorAll('body *');
    for (var i = 0; i < all.length; i++) {
      if (isNovelRoot(getRoot(all[i]))) count++;
    }
    return count;
  }

  function getDebugState() {
    var host = getShadowHost();
    var root = getRoot(host);
    return {
      hasNovelTTS: typeof window.__novelTTSText === 'string',
      novelTTSLength: typeof window.__novelTTSText === 'string' ? cleanText(window.__novelTTSText).length : 0,
      windowTextCandidates: getWindowTextCandidates(),
      storageTextCandidates: getStorageTextCandidates(),
      scriptHints: getScriptHints(),
      networkLog: (window.__novelNetworkLog || []).slice(-20),
      userAgent: navigator.userAgent,
      hasNovelContent: !!document.querySelector('#novel_content'),
      hasRendered: !!document.querySelector('.novel-epub-rendered'),
      hasShadowHost: !!host,
      hasShadowRoot: !!root,
      usefulShadowRoots: countUsefulShadowRoots(),
      hostTag: host ? host.tagName : '',
      hostClass: host ? (host.getAttribute('class') || '') : '',
      hostStyle: host ? ((host.getAttribute('style') || '').substring(0, 120)) : '',
      rootTextLength: root ? cleanText(root.innerText || root.textContent).length : 0,
      hostProbe: getHostProbe()
    };
  }

  function extractFromShadow() {
    var host = getShadowHost();
    var root = getRoot(host);
    if (!root) return '';

    var paragraphs = Array.from(root.querySelectorAll('.novel-epub-rendered p, p'))
      .map(function(p) { return cleanText(p.textContent); })
      .filter(function(t) { return t.length > 0; });

    if (paragraphs.length > 0) return paragraphs.join('\\n\\n');

    var bodyEl = root.querySelector('.novel-epub-rendered, #novel_content');
    if (bodyEl) return cleanText(bodyEl.innerText || bodyEl.textContent);

    var tempDiv = document.createElement('div');
    tempDiv.innerHTML = root.innerHTML;
    tempDiv.querySelectorAll('script, style, nav, header, footer, aside, button, form').forEach(function(el) { el.remove(); });
    return cleanText(tempDiv.innerText || tempDiv.textContent);
  }

  function extractFromRegularDom() {
    var contentWrapper = document.querySelector('#novel_content, .novel-epub-rendered, .novel-content, .ep-content, #viewer, article, .reader-content, .content-wrap, [class*="content"], [class*="reader"], [class*="viewer"]');
    if (!contentWrapper) return '';

    var pTags = contentWrapper.querySelectorAll ? contentWrapper.querySelectorAll('p') : [];
    if (pTags.length > 0) {
      var pText = Array.from(pTags)
        .map(function(p) { return cleanText(p.textContent); })
        .filter(function(t) { return t.length > 0; })
        .join('\\n\\n');
      if (pText.length > minLength) return pText;
    }

    var results = []; 
    var ignoreTags = ['script', 'style', 'nav', 'header', 'footer', 'aside', 'button', 'form']; 
    function collect(root) { 
      if (!root) return; 
      var nodes = root.childNodes; 
      for (var i = 0; i < nodes.length; i++) { 
        var node = nodes[i]; 
        if (node.nodeType === Node.TEXT_NODE) { 
          var t = cleanText(node.textContent); 
          if (t.length > 0) results.push(t); 
        } else if (node.nodeType === Node.ELEMENT_NODE) { 
          var tag = node.tagName.toLowerCase(); 
          if (ignoreTags.indexOf(tag) !== -1) continue;
          var cls = node.getAttribute ? (node.getAttribute('class') || '') : '';
          if (cls.indexOf('novel-font-size') !== -1) continue;
          collect(node); 
          if (node.shadowRoot) collect(node.shadowRoot); 
        } 
      } 
    }

    collect(contentWrapper);
    return cleanText(results.filter(function(t) {
      if (t.length <= 1) return false;
      if (/^\\d+px$/.test(t)) return false;
      if (['글자', 'px', '설정', '목록', '테마', '폰트', '크기', '배경', '색상'].some(function(w) { return t.indexOf(w) !== -1; })) return false;
      return true;
    }).join('\\n\\n'));
  }

  var timer = setInterval(function() { 
    // 디버그: 렌더링 후 실제 DOM 구조 확인
    if (checkCount === 3) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'debug',
        html: JSON.stringify(getDebugState())
      }));
    } 

    var finalContent = extractFromNovelTTS() || extractFromWindowTextCandidates() || extractFromStorageCandidates() || extractFromScripts() || extractFromShadow() || extractFromRegularDom();
    if (finalContent.length > minLength) {
      sendReader(finalContent);
    } else if (checkCount > maxChecks) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'debug',
        html: JSON.stringify(Object.assign({ timeout: true }, getDebugState()))
      }));
      sendReader(finalContent);
    }
    checkCount++; 
  }, 500); 

  setTimeout(function() {
    if (sent) return;
    if (!window.__enableNovelApiFallback) return;
    fetchNovelTextViaApi()
      .then(function(text) {
        if (text && text.length > minLength) sendReader(text);
      })
      .catch(function(e) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'debug',
          html: JSON.stringify(Object.assign({ apiFallbackError: e.message }, getDebugState()))
        }));
      });
  }, 2500);
})(); 
true;
`

const buildFilterParams = (
  genreStates: Record<string, FilterState>,
  platformStates: Record<string, FilterState>,
  tagStates: Record<string, FilterState>
): string => {
  const formatLayer = (states: Record<string, FilterState>) => {
    const parts: string[] = []
    Object.entries(states).forEach(([value, state]) => {
      if (state === 'include') parts.push(value)
      else if (state === 'exclude') parts.push(`-${value}`)
    })
    return parts.length > 0 ? encodeURIComponent(parts.join(',')) : ''
  }

  const gParam = formatLayer(genreStates)
  const pParam = formatLayer(platformStates)
  const tParam = formatLayer(tagStates)

  let queryStr = ''
  if (gParam) queryStr += `&g=${gParam}`
  if (pParam) queryStr += `&p=${pParam}`
  if (tParam) queryStr += `&t=${tParam}`
  return queryStr
}

const makeFetchNovelsJS = (
  page: number, 
  status: string, 
  genreStates: Record<string, FilterState>, 
  platformStates: Record<string, FilterState>, 
  tagStates: Record<string, FilterState>, 
  search: string = '',
  sort: string = ''
) => {
  const filterParams = buildFilterParams(genreStates, platformStates, tagStates)
  const searchParam = search ? `&q=${encodeURIComponent(search)}` : ''
  const sortParam = sort ? `&sort=${sort}` : ''
  const statusPath = status === 'completed' ? 'novel-end' : 'novel'
  const url = `/${statusPath}?status=${status}${filterParams}${searchParam}${sortParam}&page=${page}`
  return `
  (function() {
    fetch('${url}', { headers: { 'Accept': 'text/html' } })
    .then(r => r.text())
    .then(html => {
      var parser = new DOMParser();
      var doc = parser.parseFromString(html, 'text/html');
      var items = Array.from(doc.querySelectorAll('li:has(a.novel-card), li:has(.nv-title)')).map(li => {
        var a = li.querySelector('a.novel-card, a[href^="/novel/"]');
        var href = a ? a.getAttribute('href') : '';
        var id = href ? href.replace('/novel/', '').split('/')[0] : '';
        var badge = li.querySelector('[class*="paid-badge--"]');
        var paidType = '';
        if (badge) {
          var cn = badge.getAttribute('class') || '';
          if (cn.indexOf('paid-badge--free') !== -1) paidType = 'free';
          else if (cn.indexOf('paid-badge--partial') !== -1) paidType = 'partial';
          else if (cn.indexOf('paid-badge--paid') !== -1) paidType = 'paid';
        }
        var metaSpans = Array.from(li.querySelectorAll('.nv-meta span'));
        var platform = metaSpans.length > 0 ? metaSpans[0].innerText.trim() : '';
        var epCountText = metaSpans.length > 1 ? metaSpans[1].innerText.trim() : '';
        var epCount = parseInt(epCountText.replace(/,/g, '')) || 0;
        var isDone = (li.querySelector('.nv-badge--done') !== null);
        return {
          id: id,
          title: li.querySelector('.nv-title')?.innerText.trim() || '',
          author: li.querySelector('.nv-author')?.innerText.trim() || '',
          status: isDone ? 'completed' : '${status}',
          episodeCount: epCount,
          genre: li.querySelector('.nv-genre')?.innerText.trim() || '',
          thumbnailUrl: li.querySelector('img')?.src || '',
          platform: platform,
          paid: paidType
        };
      }).filter(n => n.id && n.title);
      var total = parseInt(doc.querySelector('[data-total]')?.getAttribute('data-total') || '0');
      var hasMore = items.length >= 20;
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'novels', data: { novels: items, total: total }, page: ${page}, status: '${status}', hasMore: hasMore
      }));
    })
    .catch(e => { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message })); });
  })();
  true;
  `
}

const makeFetchEpisodesJS = (novelId: string) => `
(function() {
  fetch('/novel/${novelId}')
  .then(r => r.text())
  .then(html => {
    var parser = new DOMParser();
    var doc = parser.parseFromString(html, 'text/html');
    var info = {
      description: doc.querySelector('.nd-desc')?.innerText.trim() || '줄거리 정보가 없습니다.',
      thumbnail: doc.querySelector('.nd-summary img, .hero-v2-cover img')?.src || '',
      tags: Array.from(doc.querySelectorAll('.hero-v2-tag')).map(a => a.innerText.trim()).join(' ')
    };
    var items = Array.from(doc.querySelectorAll('ul.novel-eps li[data-ep]')).map(li => {
      var a = li.querySelector('a');
      var badge = li.querySelector('[class*="paid-badge--"]');
      var paidType = '';
      if (badge) {
        var cn = badge.getAttribute('class') || '';
        if (cn.indexOf('paid-badge--free') !== -1) paidType = 'free';
        else if (cn.indexOf('paid-badge--partial') !== -1) paidType = 'partial';
        else if (cn.indexOf('paid-badge--paid') !== -1) paidType = 'paid';
      }
      var metaSpans = Array.from(li.querySelectorAll('.nv-meta span'));
      var platform = metaSpans.length > 0 ? metaSpans[0].innerText.trim() : '';
      return {
        id: li.getAttribute('data-ep'),
        href: a ? a.getAttribute('href') : '',
        num: li.querySelector('.ne-num')?.innerText.trim() || '',
        title: li.querySelector('.ne-title')?.innerText.trim() || '',
        date: li.querySelector('.ne-date')?.innerText.trim() || '',
        paid: paidType,
        platform: platform
      };
    });
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'episodes', data: { info: info, items: items }
    }));
  })
  .catch(e => { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message })); });
})();
true;
`

export default function App() {
  const webviewRef = useRef<WebView>(null)
  const readerScrollRef = useRef<ScrollView>(null)

  // 💡 수동 사파리 터치를 위해 'auth' 상태를 첫 관문으로 유지합니다.
  const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
  const [showChallenge, setShowChallenge] = useState(false)
  const [novels, setNovels] = useState<Novel[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [novelStatus, setNovelStatus] = useState('favorites') 
  const [novelSort, setNovelSort] = useState('')  // '' = 최신순, 'views' = 조회순, 'hot' = 북마크순
  
  const [genreStates, setGenreStates] = useState<Record<string, FilterState>>({})
  const [platformStates, setPlatformStates] = useState<Record<string, FilterState>>({})
  const [tagStates, setTagStates] = useState<Record<string, FilterState>>({})
  
  const [filterModalTab, setFilterModalTab] = useState<'genres' | 'platforms' | 'tags'>('genres')

  const [searchQuery, setSearchQuery] = useState('')
  const [appliedSearchQuery, setAppliedSearchQuery] = useState('')

  const [showGenreModal, setShowGenreModal] = useState(false)
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [isDarkMode, setIsDarkMode] = useState(false)
  
  const [baseDomain, setBaseDomain] = useState('https://sbxh1.com')
  const [inputDomain, setInputDomain] = useState('https://sbxh1.com')

  const [isMoreLoading, setIsMoreLoading] = useState(false)
  const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [novelDetail, setNovelDetail] = useState<NovelDetail | null>(null)
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null)
  const [readerText, setReaderText] = useState('')
  const [readHistory, setReadHistory] = useState<Record<string, Episode>>({})
  const [readEpisodes, setReadEpisodes] = useState<Record<string, boolean>>({})  // 읽은 에피소드 id 목록
  const [favorites, setFavorites] = useState<Novel[]>([])

  const fetchedRef = useRef(false)
  const [clearCacheKey, setClearCacheKey] = useState(0)
  const readerUrlRef = useRef<string>('')  // 본문 URL 저장용 (재마운트 시 source로 사용)

  const [showReaderUI, setShowReaderUI] = useState(true)
  const [contentHeight, setContentHeight] = useState(0)
  const [scrollViewHeight, setScrollViewHeight] = useState(0)
  const [scrollProgress, setScrollProgress] = useState(0) 
  const isSliderMoving = useRef(false) 

  const [readerFontSize, setReaderFontSize] = useState(17)
  const [viewMode, setViewMode] = useState<'list' | 'thumbnail'>('list')
  const [favSort, setFavSort] = useState<'added' | 'title' | 'unread'>('added') // 라이브러리 정렬
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({})
  const [showEpMenu, setShowEpMenu] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [debugText, setDebugText] = useState('')
  const [showDebugModal, setShowDebugModal] = useState(false)
  const listScrollRef = useRef<FlatList>(null)
  const savedScrollOffset = useRef(0)

  // 웹뷰 인증 패널 슬라이드 애니메이션
  const authPanelAnim = useRef(new Animated.Value(height)).current
  const [webViewCustomUA] = useState(
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1"
  )

  // 인증 패널 슬라이드업/다운 애니메이션
  useEffect(() => {
    if (step === 'auth') {
      Animated.spring(authPanelAnim, {
        toValue: 0,
        useNativeDriver: true,
        bounciness: 4,
      }).start()
    } else {
      Animated.timing(authPanelAnim, {
        toValue: height,
        duration: 280,
        useNativeDriver: true,
      }).start()
    }
  }, [step])

  const handleRefresh = () => {
    if (novelStatus === 'favorites' || novelStatus === 'history') {
      if (novelStatus === 'favorites') refreshUnreadCounts()
      setIsRefreshing(false)
      return
    }
    setIsRefreshing(true)
    setNovels([])
    setPage(1)
    setHasMore(true)
    fetchedRef.current = true
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort))
  }

  const refreshUnreadCounts = () => {
    const counts: Record<string, number> = {}
    favorites.forEach(novel => {
      const lastRead = readHistory[novel.id]
      if (!lastRead) {
        counts[novel.id] = novel.episodeCount || 0
      } else {
        const lastNum = parseInt(lastRead.num) || 0
        const total = novel.episodeCount || 0
        counts[novel.id] = Math.max(0, total - lastNum)
      }
    })
    setUnreadCounts(counts)
  }

  useEffect(() => {
    if (novelStatus === 'favorites') refreshUnreadCounts()
  }, [favorites, readHistory, novelStatus])

  const saveReadingPosition = async (yOffset: number) => {
    if (!selectedNovel || !selectedEpisode) return;
    const storageKey = `SAVED_POS_${selectedNovel.id}_${selectedEpisode.id}`;
    try {
      await AsyncStorage.setItem(storageKey, String(yOffset));
    } catch (e) { console.log(e); }
  };

  const loadReadingPosition = async () => {
    if (!selectedNovel || !selectedEpisode) return;
    const storageKey = `SAVED_POS_${selectedNovel.id}_${selectedEpisode.id}`;
    try {
      const savedOffset = await AsyncStorage.getItem(storageKey);
      if (savedOffset !== null && readerScrollRef.current) {
        const offsetNumber = parseFloat(savedOffset);
        setTimeout(() => {
          readerScrollRef.current?.scrollTo({ y: offsetNumber, animated: false });
        }, 180);
      }
    } catch (e) { console.log(e); }
  };

  useEffect(() => {
    if (step === 'reader' && readerText) {
      loadReadingPosition();
    }
  }, [step, readerText]);

  useEffect(() => {
    (async () => {
      try {
        const savedHistory = await AsyncStorage.getItem('novelReadHistory')
        if (savedHistory) setReadHistory(JSON.parse(savedHistory))

        const savedReadEpisodes = await AsyncStorage.getItem('novelReadEpisodes')
        if (savedReadEpisodes) setReadEpisodes(JSON.parse(savedReadEpisodes))

        const savedDarkMode = await AsyncStorage.getItem('isDarkMode')
        if (savedDarkMode) setIsDarkMode(JSON.parse(savedDarkMode))

        const savedFontSize = await AsyncStorage.getItem('readerFontSize')
        if (savedFontSize) setReaderFontSize(Number(savedFontSize))

        const savedDomain = await AsyncStorage.getItem('baseDomain')
        if (savedDomain) {
          setBaseDomain(savedDomain)
          setInputDomain(savedDomain)
        }

        const savedFavorites = await AsyncStorage.getItem('novelFavorites')
        if (savedFavorites) setFavorites(JSON.parse(savedFavorites))
      } catch (e) { console.log(e) }
    })()
  }, [])

  const changeFontSize = async (amount: number) => {
    const nextSize = Math.max(12, Math.min(30, readerFontSize + amount))
    setReaderFontSize(nextSize)
    try {
      await AsyncStorage.setItem('readerFontSize', String(nextSize))
    } catch (e) { console.log(e) }
  }

  const reloadNovels = (
    status: string, 
    gStates: Record<string, FilterState>, 
    pStates: Record<string, FilterState>, 
    tStates: Record<string, FilterState>, 
    search: string,
    sort: string = novelSort
  ) => {
    if (status === 'favorites') {
      setStep('list')
      return
    }
    setNovels([])
    setPage(1)
    setHasMore(true)
    setStep('loading')
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, status, gStates, pStates, tStates, search, sort))
  }

  const switchStatus = (status: string) => {
    if (status === novelStatus) return
    setNovelStatus(status)
    if (status === 'favorites' || status === 'history') {
      setStep('list')
      return
    }
    reloadNovels(status, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort)
  }

  const switchSort = (sort: string) => {
    if (sort === novelSort) return
    setNovelSort(sort)
    const targetStatus = novelStatus === 'favorites' ? 'ongoing-or-hiatus' : novelStatus
    if (novelStatus === 'favorites') setNovelStatus(targetStatus)
    reloadNovels(targetStatus, genreStates, platformStates, tagStates, appliedSearchQuery, sort)
  }

  const toggleFavorite = async (novel: Novel) => {
    try {
      const isFav = favorites.some(fav => fav.id === novel.id)
      let updatedFavorites: Novel[] = []
      
      if (isFav) {
        updatedFavorites = favorites.filter(fav => fav.id !== novel.id)
      } else {
        updatedFavorites = [...favorites, novel]
      }
      
      setFavorites(updatedFavorites)
      await AsyncStorage.setItem('novelFavorites', JSON.stringify(updatedFavorites))
    } catch (e) { console.log(e) }
  }

  const handleSearch = () => {
    const targetStatus = novelStatus === 'favorites' ? 'ongoing-or-hiatus' : novelStatus
    setNovelStatus(targetStatus)
    setAppliedSearchQuery(searchQuery)
    reloadNovels(targetStatus, genreStates, platformStates, tagStates, searchQuery, novelSort)
  }

  const clearSearch = () => {
    setSearchQuery('')
    setAppliedSearchQuery('')
    reloadNovels(novelStatus, genreStates, platformStates, tagStates, '', novelSort)
  }

  const toggleFilterItem = (tab: 'genres' | 'platforms' | 'tags', value: string) => {
    const setter = tab === 'genres' ? setGenreStates : tab === 'platforms' ? setPlatformStates : setTagStates
    setter(prev => {
      const current = prev[value] || 'none'
      const next: FilterState = current === 'none' ? 'include' : current === 'include' ? 'exclude' : 'none'
      const newStates = { ...prev, [value]: next }
      if (next === 'none') delete newStates[value]
      return newStates
    })
  }

  const applyFilters = () => {
    setShowGenreModal(false)
    const targetStatus = novelStatus === 'favorites' ? 'ongoing-or-hiatus' : novelStatus
    setNovelStatus(targetStatus)
    reloadNovels(targetStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort)
  }

  const clearAllFilters = () => {
    setGenreStates({})
    setPlatformStates({})
    setTagStates({})
  }

  const removeSingleFilter = (tab: 'genres' | 'platforms' | 'tags', value: string) => {
    const states = tab === 'genres' ? genreStates : tab === 'platforms' ? platformStates : tagStates
    const setter = tab === 'genres' ? setGenreStates : tab === 'platforms' ? setPlatformStates : setTagStates
    const newStates = { ...states }
    delete newStates[value]
    setter(newStates)
    
    const nextGenres = tab === 'genres' ? newStates : genreStates
    const nextPlatforms = tab === 'platforms' ? newStates : platformStates
    const nextTags = tab === 'tags' ? newStates : tagStates
    reloadNovels(novelStatus, nextGenres, nextPlatforms, nextTags, appliedSearchQuery, novelSort)
  }

  const saveReadHistory = async (novelId: string, episode: Episode, novelTitle?: string) => {
    try {
      const entry = novelTitle ? { ...episode, novelTitle, readAt: Date.now() } : { ...episode, readAt: Date.now() }
      const newHistory = { ...readHistory, [novelId]: entry }
      setReadHistory(newHistory)
      await AsyncStorage.setItem('novelReadHistory', JSON.stringify(newHistory))

      const newReadEpisodes = { ...readEpisodes, [`${novelId}_${episode.id}`]: true }
      setReadEpisodes(newReadEpisodes)
      await AsyncStorage.setItem('novelReadEpisodes', JSON.stringify(newReadEpisodes))
    } catch (e) { console.log(e) }
  }

  const toggleDarkMode = async () => {
    try {
      const nextMode = !isDarkMode
      setIsDarkMode(nextMode)
      await AsyncStorage.setItem('isDarkMode', JSON.stringify(nextMode))
    } catch (e) { console.log(e) }
  }

  const openDebugModal = (rawDebug: string) => {
    let formatted = rawDebug || ''
    try {
      formatted = JSON.stringify(JSON.parse(rawDebug), null, 2)
    } catch (e) {}
    setDebugText(formatted)
    setShowDebugModal(true)
  }

  const copyDebugText = async () => {
    await Clipboard.setStringAsync(debugText)
    Alert.alert('복사 완료', '디버그 내용이 클립보드에 복사됐습니다.')
  }

  const saveSettings = async () => {
    try {
      let formattedDomain = inputDomain.trim()
      if (!formattedDomain.startsWith('http://') && !formattedDomain.startsWith('https://')) {
        formattedDomain = 'https://' + formattedDomain
      }
      if (formattedDomain.endsWith('/')) {
        formattedDomain = formattedDomain.slice(0, -1)
      }

      if (formattedDomain !== baseDomain) {
        setBaseDomain(formattedDomain)
        setInputDomain(formattedDomain)
        await AsyncStorage.setItem('baseDomain', formattedDomain)
        
        fetchedRef.current = false
        setStep('auth')
        setNovels([])
        setClearCacheKey(prev => prev + 1)
      }

      setShowSettingsModal(false)
    } catch (e) { console.log(e) }
  }

  const handleClearCacheAndCookie = () => {
    Alert.alert(
      "캐시 및 인증 정보 초기화",
      "웹뷰에 저장된 모든 세션 쿠키와 캐시가 삭제됩니다. 보안 검사가 재작동하는지 테스트하시겠습니까?",
      [
        { text: "취소", style: "cancel" },
        { 
          text: "초기화 실행", 
          style: "destructive",
          onPress: () => {
            if (webviewRef.current) {
              webviewRef.current.clearCache?.(true)
            }
            fetchedRef.current = false
            setNovels([])
            setStep('auth')
            setShowSettingsModal(false)
            setClearCacheKey(prev => prev + 1)
            Alert.alert("초기화 완료", "보안인증을 다시 시작합니다.")
          } 
        }
      ]
    )
  }

  const onMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'debug') {
        openDebugModal(msg.html)
        return
      }
      if (msg.type === 'novels') {
        const newNovels = msg.data.novels || []
        setIsRefreshing(false)
        if (msg.hasMore === false || newNovels.length < 20) setHasMore(false)
        else setHasMore(true)

        if (msg.page === 1) setNovels(newNovels)
        else setNovels(prev => [...prev, ...newNovels])
        
        setPage(msg.page)
        setIsMoreLoading(false)
        setStep('list')
      } else if (msg.type === 'episodes') {
        setEpisodes(msg.data.items)
        setNovelDetail(msg.data.info)
        setStep('episodes')
      } else if (msg.type === 'reader') {
        readerUrlRef.current = ''
        setReaderText(msg.text)
        setScrollProgress(0) 
        setStep('reader')
      } else if (msg.type === 'error') {
        setIsMoreLoading(false)
        setHasMore(false)
        if (step === 'loading') setStep('list')
      }
    } catch (e) { console.log('파싱 에러', e) }
  }

  const onNavigationStateChange = (navState: any) => {
    const isChallenge = navState.title?.includes('Just a moment') || navState.url.includes('challenges.cloudflare.com') || (navState.loading && navState.title === '');
    setShowChallenge(isChallenge)
    
    // 인증 패널이 열려있는 동안은 자동 전환하지 않음
    if (step === 'auth') return

    const domainKey = baseDomain.replace(/^https?:\/\//, '')

    // 본문 로딩 중일 때는 novels fetch만 건너뛰고, 본문 추출은 계속 수행
    if (!readerUrlRef.current) {
      if (!fetchedRef.current && navState.title && !isChallenge && navState.url.includes(domainKey)) {
        fetchedRef.current = true
        if (novelStatus !== 'favorites') {
          webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery))
        } else {
          setStep('list')
        }
      }
    }

    if (!isChallenge && navState.url.includes('/novel/') && navState.url.split('/').length > 5) {
      webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS);
    }
  }

  const loadMoreNovels = () => {
    if (novelStatus === 'favorites' || isMoreLoading || !hasMore || step !== 'list') return
    setIsMoreLoading(true)
    webviewRef.current?.injectJavaScript(makeFetchNovelsJS(page + 1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort))
  }

  const fetchEpisodes = (novel: Novel) => {
    readerUrlRef.current = ''
    setSelectedNovel(novel)
    setStep('loading')
    setNovelDetail(null)
    webviewRef.current?.injectJavaScript(makeFetchEpisodesJS(novel.id))
  }

  const goBackToList = () => {
    setStep('list')
    setTimeout(() => {
      if (savedScrollOffset.current > 0) {
        listScrollRef.current?.scrollToOffset({ offset: savedScrollOffset.current, animated: false })
      }
    }, 50)
  }

  const openReader = (episode: Episode) => {
    if (selectedNovel) saveReadHistory(selectedNovel.id, episode, selectedNovel.title)
    setSelectedEpisode(episode)
    setStep('loading')
    setReaderText('')
    setShowReaderUI(true)
    
    const url = episode.href.startsWith('http') ? episode.href : `${baseDomain}${episode.href}`
    readerUrlRef.current = url
    // shadow DOM 인터셉터가 페이지 로드 전에 실행되도록 WebView를 재마운트
    setClearCacheKey(prev => prev + 1)
  }

  const handleScrollEvent = (event: any) => {
    if (isSliderMoving.current) return 
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent
    const maxScrollY = contentSize.height - layoutMeasurement.height
    if (maxScrollY > 0) {
      const percentage = Math.floor((contentOffset.y / maxScrollY) * 100)
      setScrollProgress(percentage)
    }
  }

  const handleSliderValueChange = (value: number) => {
    setScrollProgress(value)
    const maxScrollY = contentHeight - scrollViewHeight
    if (maxScrollY > 0 && readerScrollRef.current) {
      const targetY = (value / 100) * maxScrollY
      readerScrollRef.current.scrollTo({ y: targetY, animated: false })
    }
  }

  const currentEpIndex = selectedEpisode ? episodes.findIndex(ep => ep.id === selectedEpisode.id) : -1
  const hasPrev = currentEpIndex < episodes.length - 1 && currentEpIndex !== -1
  const hasNext = currentEpIndex > 0
  
  const activeGenreCount = Object.values(genreStates).filter(s => s !== 'none').length
  const activePlatformCount = Object.values(platformStates).filter(s => s !== 'none').length
  const activeTagCount = Object.values(tagStates).filter(s => s !== 'none').length
  const totalActiveFilterCount = activeGenreCount + activePlatformCount + activeTagCount

  const displayNovels = novelStatus === 'favorites'
    ? [...favorites].sort((a, b) => {
        if (favSort === 'title') return a.title.localeCompare(b.title)
        if (favSort === 'unread') return (unreadCounts[b.id] || 0) - (unreadCounts[a.id] || 0)
        return 0 // 'added': 추가순 유지
      })
    : novelStatus === 'history'
    ? Object.entries(readHistory)
        .sort((a, b) => ((b[1] as any).readAt || 0) - ((a[1] as any).readAt || 0))
        .map(([novelId, ep]) => {
          const found = favorites.find(f => f.id === novelId)
          const title = found?.title || (ep as any).novelTitle || novelId
          return found || { id: novelId, title, author: '', status: '', episodeCount: 0, genre: '', thumbnailUrl: '', platform: '', paid: '' }
        }).filter(Boolean)
    : novels

  const isReaderWebViewActive = !!readerUrlRef.current && step === 'loading'

  return (
    <SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
      <StatusBar style={isDarkMode ? "light" : "dark"} />

      <Modal visible={showDebugModal} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
          <View style={[styles.modalHeader, isDarkMode && styles.modalHeaderDark]}>
            <TouchableOpacity onPress={() => setShowDebugModal(false)}>
              <Text style={[styles.modalCancel, isDarkMode && styles.textDarkGrey]}>닫기</Text>
            </TouchableOpacity>
            <Text style={[styles.modalTitle, isDarkMode && styles.textDark]}>DEBUG</Text>
            <TouchableOpacity onPress={copyDebugText}>
              <Text style={styles.modalApply}>복사</Text>
            </TouchableOpacity>
          </View>
          <TextInput
            value={debugText}
            multiline
            editable={false}
            selectTextOnFocus
            style={[styles.debugInput, isDarkMode && styles.debugInputDark]}
          />
        </SafeAreaView>
      </Modal>

      {/* 클라우드플레어 인증용 슬라이드업 웹뷰 패널 */}
      <Animated.View
        style={[
          styles.authPanel,
          isDarkMode && styles.authPanelDark,
          isReaderWebViewActive ? styles.readerWebViewStage : { transform: [{ translateY: authPanelAnim }] },
        ]}
        pointerEvents={step === 'auth' ? 'auto' : 'none'}
      >
        {!isReaderWebViewActive && <View style={[styles.authPanelHandle, isDarkMode && styles.authPanelHandleDark]}>
          <View style={styles.authPanelDot} />
          <Text style={[styles.authPanelTitle, isDarkMode && styles.textDark]}>
            🔐 보안 인증 — 완료되면 자동으로 이동합니다
          </Text>
          <TouchableOpacity
            onPress={() => {
              fetchedRef.current = false
              if (novelStatus !== 'favorites' && novelStatus !== 'history') {
                setStep('loading')
                // WebView가 /novel로 이동 완료 후 fetch 실행
                setTimeout(() => {
                  webviewRef.current?.injectJavaScript(makeFetchNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort))
                }, 800)
              } else {
                setStep('list')
              }
            }}
            style={styles.authPanelCloseBtn}
          >
            <Text style={styles.authPanelCloseBtnText}>완료</Text>
          </TouchableOpacity>
        </View>}
        <WebView
          key={clearCacheKey}
          ref={webviewRef}
          source={{ uri: readerUrlRef.current && step === 'loading' ? readerUrlRef.current : `${baseDomain}/novel` }}
          style={{ flex: 1 }}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          sharedCookiesEnabled={true}
          thirdPartyCookiesEnabled={true}
          cacheEnabled={true}
          originWhitelist={['*']}
          userAgent={webViewCustomUA}
          onNavigationStateChange={onNavigationStateChange}
          onMessage={onMessage}
          injectedJavaScriptBeforeContentLoaded={undefined}
        />
      </Animated.View>

      {/* 인증 완료 후에도 WebView는 authPanel 안에 살아있어 API fetch가 계속 동작함 */}

      <Modal visible={showGenreModal} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={[styles.container, isDarkMode && styles.containerDark]}>
          <View style={[styles.modalHeader, isDarkMode && styles.modalHeaderDark]}>
            <TouchableOpacity onPress={() => setShowGenreModal(false)}>
              <Text style={[styles.modalCancel, isDarkMode && styles.textDarkGrey]}>취소</Text>
            </TouchableOpacity>
            <Text style={[styles.modalTitle, isDarkMode && styles.textDark]}>상세 필터 검색</Text>
            <TouchableOpacity onPress={applyFilters}>
              <Text style={styles.modalApply}>적용</Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.filterTabContainer, isDarkMode && styles.filterTabContainerDark]}>
            <TouchableOpacity 
              style={[styles.filterSubTab, filterModalTab === 'genres' && styles.filterSubTabActive]} 
              onPress={() => setFilterModalTab('genres')}
            >
              <Text style={[styles.filterSubTabText, filterModalTab === 'genres' && styles.filterSubTabTextActive, isDarkMode && styles.textDark]}>
                장르 ({activeGenreCount})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.filterSubTab, filterModalTab === 'platforms' && styles.filterSubTabActive]} 
              onPress={() => setFilterModalTab('platforms')}
            >
              <Text style={[styles.filterSubTabText, filterModalTab === 'platforms' && styles.filterSubTabTextActive, isDarkMode && styles.textDark]}>
                플랫폼 ({activePlatformCount})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.filterSubTab, filterModalTab === 'tags' && styles.filterSubTabActive]} 
              onPress={() => setFilterModalTab('tags')}
            >
              <Text style={[styles.filterSubTabText, filterModalTab === 'tags' && styles.filterSubTabTextActive, isDarkMode && styles.textDark]}>
                태그 ({activeTagCount})
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={[styles.clearBtn, isDarkMode && styles.btnDarkGrey]} onPress={clearAllFilters}>
            <Text style={[styles.clearBtnText, isDarkMode && styles.textDark]}>모든 필터 초기화 ({totalActiveFilterCount}개 선택됨)</Text>
          </TouchableOpacity>
          <Text style={styles.genreHint}>1번 선택 = 포함 ✓　2번 선택 = 제외 ✕　3번 선택 = 해제</Text>
          
          <ScrollView contentContainerStyle={styles.genreGrid}>
            {FILTER_DATA[filterModalTab].map(item => {
              const currentStates = filterModalTab === 'genres' ? genreStates : filterModalTab === 'platforms' ? platformStates : tagStates
              const state = currentStates[item.value] || 'none'
              return (
                <TouchableOpacity
                  key={item.value}
                  style={[
                    styles.genreChip,
                    isDarkMode && styles.genreChipDark,
                    state === 'include' && styles.genreChipInclude,
                    state === 'exclude' && styles.genreChipExclude,
                  ]}
                  onPress={() => toggleFilterItem(filterModalTab, item.value)}
                >
                  <Text style={[
                    styles.genreChipText,
                    isDarkMode && styles.textDark,
                    (state === 'include' || state === 'exclude') && styles.genreChipTextActive,
                  ]}>
                    {state === 'include' ? '✓ ' : state === 'exclude' ? '✕ ' : ''}{item.label}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal visible={showSettingsModal} animationType="fade" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.settingsBox, isDarkMode && styles.settingsBoxDark]}>
            <Text style={[styles.settingsTitle, isDarkMode && styles.textDark]}>설정</Text>
            
            <View style={styles.settingItem}>
              <Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>다크 모드</Text>
              <TouchableOpacity style={[styles.toggleBtn, isDarkMode && styles.toggleBtnActive]} onPress={toggleDarkMode}>
                <Text style={styles.toggleBtnText}>{isDarkMode ? 'ON' : 'OFF'}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.settingItemVertical}>
              <Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>접속 도메인 변경</Text>
              <TextInput
                style={[styles.domainInput, isDarkMode && styles.domainInputDark]}
                value={inputDomain}
                onChangeText={setInputDomain}
                placeholder="https://..."
                placeholderTextColor={isDarkMode ? '#666' : '#999'}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <View style={[styles.settingItemVertical, { borderTopWidth: 1, borderTopColor: isDarkMode ? '#2c2c2c' : '#eee', paddingTop: 16 }]}>
              <Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>읽음 기록 초기화</Text>
              <TouchableOpacity style={[styles.clearCacheBtnAction, { backgroundColor: '#FF3B30' }]} onPress={async () => {
                try {
                  await AsyncStorage.removeItem('novelReadEpisodes')
                  await AsyncStorage.removeItem('novelReadHistory')
                  setReadEpisodes({})
                  setReadHistory({})
                  Alert.alert('완료', '읽음 기록이 초기화되었습니다.')
                } catch (e) { console.log(e) }
              }}>
                <Text style={styles.clearCacheBtnText}>읽음 기록 전체 초기화</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.settingItemVertical, { borderTopWidth: 1, borderTopColor: isDarkMode ? '#2c2c2c' : '#eee', paddingTop: 16 }]}>
              <Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>클라우드플레어 디버깅</Text>
              <TouchableOpacity style={styles.clearCacheBtnAction} onPress={handleClearCacheAndCookie}>
                <Text style={styles.clearCacheBtnText}>웹뷰 캐시 및 세션 쿠키 전체 초기화</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.settingsActionRow}>
              <TouchableOpacity style={[styles.settingsCancelBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => { setShowSettingsModal(false); setInputDomain(baseDomain); }}>
                <Text style={[styles.settingsCancelText, isDarkMode && styles.textDark]}>취소</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.settingsSaveBtn} onPress={saveSettings}>
                <Text style={styles.settingsSaveText}>저장 및 적용</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <View style={{ flex: 1 }}>
        {step === 'loading' && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#007AFF" />
            <Text style={[{ marginTop: 12 }, isDarkMode && styles.textDark]}>데이터 로딩 중...</Text>
            {readerUrlRef.current ? (
              <TouchableOpacity
                style={[styles.loadingBackBtn, isDarkMode && styles.btnDarkGrey]}
                onPress={() => {
                  readerUrlRef.current = ''
                  setStep('episodes')
                }}
              >
                <Text style={[styles.loadingBackBtnText, isDarkMode && styles.textDark]}>← 에피소드 목록으로</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}

        {step === 'reader' && selectedEpisode && (
          <View style={{ flex: 1, position: 'relative' }}>
            <ScrollView 
              ref={readerScrollRef}
              style={styles.readerScroll} 
              contentContainerStyle={styles.readerContentFixed}
              scrollEventThrottle={16}
              onScroll={(event) => {
                handleScrollEvent(event);
                const yOffset = event.nativeEvent.contentOffset.y;
                saveReadingPosition(yOffset);
              }}
              onContentSizeChange={(w, h) => setContentHeight(h)}
              onLayout={(e) => setScrollViewHeight(e.nativeEvent.layout.height)}
            >
              <TouchableOpacity activeOpacity={1} onPress={() => setShowReaderUI(!showReaderUI)}>
                <Text style={[styles.readerText, isDarkMode && styles.readerTextDark, { fontSize: readerFontSize, lineHeight: readerFontSize * 1.65 }]}>
                  {readerText}
                </Text>
              </TouchableOpacity>
            </ScrollView>

            {showReaderUI && (
              <View style={[styles.readerHeaderBar, isDarkMode && styles.readerHeaderBarDark]}>
                <TouchableOpacity style={styles.backBtn} onPress={() => setStep('episodes')}>
                  <Text style={styles.backText}>← 목록</Text>
                </TouchableOpacity>
                <Text numberOfLines={1} style={[styles.readerHeaderTitle, isDarkMode && styles.textDark]}>
                  {selectedEpisode.num} {selectedEpisode.title}
                </Text>
                <TouchableOpacity
                  style={{ paddingHorizontal: 10, paddingVertical: 6 }}
                  onPress={() => {
                    Alert.alert('본문 저장', '저장 방식을 선택하세요', [
                      {
                        text: '📋 클립보드 복사',
                        onPress: async () => {
                          await Clipboard.setStringAsync(readerText)
                          Alert.alert('복사 완료', '본문이 클립보드에 복사됐습니다.')
                        }
                      },
                      {
                        text: '📄 TXT 파일로 저장',
                        onPress: async () => {
                          try {
                            const fileName = `${selectedNovel?.title}_${selectedEpisode.num}.txt`
                              .replace(/[\\/:*?"<>|]/g, '_')
                            const fs = FileSystem as any
                            const filePath = `${fs.cacheDirectory}${fileName}`
                            await fs.writeAsStringAsync(filePath, readerText, { encoding: 'utf8' })
                            const canShare = await Sharing.isAvailableAsync()
                            if (canShare) {
                              await Sharing.shareAsync(filePath, { mimeType: 'text/plain', dialogTitle: fileName })
                            } else {
                              Alert.alert('오류', '파일 공유를 지원하지 않는 기기입니다.')
                            }
                          } catch (e) {
                            Alert.alert('오류', '파일 저장에 실패했습니다.')
                          }
                        }
                      },
                      { text: '취소', style: 'cancel' }
                    ])
                  }}
                >
                  <Text style={{ fontSize: 16 }}>💾</Text>
                </TouchableOpacity>
              </View>
            )}

            {showReaderUI && (
              <View style={[styles.bottomControlPanel, isDarkMode && styles.bottomControlPanelDark]}>
                <View style={[styles.fontSizeControlRow, isDarkMode && styles.fontSizeControlRowDark]}>
                  <Text style={[styles.fontSizeLabel, isDarkMode && styles.textDark]}>글자 크기</Text>
                  <View style={styles.fontSizeBtnGroup}>
                    <TouchableOpacity style={[styles.fontSizeBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => changeFontSize(-1)}>
                      <Text style={[styles.fontSizeBtnText, isDarkMode && styles.textDark]}>가-</Text>
                    </TouchableOpacity>
                    <Text style={[styles.fontSizeDisplay, isDarkMode && styles.textDark]}>{readerFontSize}</Text>
                    <TouchableOpacity style={[styles.fontSizeBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => changeFontSize(1)}>
                      <Text style={[styles.fontSizeBtnText, isDarkMode && styles.textDark]}>가+</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.sliderWrapper}>
                  <Text style={[styles.progressIndicatorText, isDarkMode && styles.textDark]}>
                    진행도: {scrollProgress}%
                  </Text>
                  <Slider
                    style={styles.readerSlider}
                    minimumValue={0}
                    maximumValue={100}
                    step={1}
                    value={scrollProgress}
                    minimumTrackTintColor="#007AFF"
                    maximumTrackTintColor={isDarkMode ? "#444" : "#e0e0e0"}
                    thumbTintColor="#007AFF"
                    onSlidingStart={() => { isSliderMoving.current = true }}
                    onValueChange={handleSliderValueChange}
                    onSlidingComplete={() => { isSliderMoving.current = false }}
                  />
                </View>

                <View style={styles.bottomNavRow}> 
                  <TouchableOpacity
                    style={[styles.navButton, !hasPrev && styles.disabledBtn, !hasPrev && isDarkMode && styles.disabledBtnDark]}
                    disabled={!hasPrev}
                    onPress={() => openReader(episodes[currentEpIndex + 1])}
                    >
                    <Text style={[styles.navButtonText, !hasPrev && styles.disabledBtnText]}>이전화</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.navButton, !hasNext && styles.disabledBtn, !hasNext && isDarkMode && styles.disabledBtnDark]}
                    disabled={!hasNext}
                    onPress={() => openReader(episodes[currentEpIndex - 1])}
                  >
                    <Text style={[styles.navButtonText, !hasNext && styles.disabledBtnText]}>다음화</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        )}

        {step === 'episodes' && selectedNovel && (
          <View style={{ flex: 1 }}>
            <View style={[
              styles.modalHeader, 
              isDarkMode && styles.modalHeaderDark, 
              { 
                paddingHorizontal: 16, 
                paddingTop: 10,      
                height: 70,          
                borderBottomWidth: 1, 
                flexDirection: 'row', 
                alignItems: 'center', 
                justifyContent: 'space-between' 
              }
            ]}>
              <TouchableOpacity 
                style={{ paddingVertical: 10, minWidth: 80, alignItems: 'flex-start' }} 
                onPress={goBackToList}
              >
                <Text style={[styles.backText, { fontSize: 16, fontWeight: '600' }]}>← 목록</Text>
              </TouchableOpacity>
              
              <Text numberOfLines={1} style={[
                { fontSize: 16, fontWeight: 'bold', flex: 1, textAlign: 'center', marginHorizontal: 8 }, 
                isDarkMode ? styles.textDark : { color: '#333' }
              ]}>
                {selectedNovel.title}
              </Text>

              <TouchableOpacity 
                style={{ minWidth: 80, height: 48, justifyContent: 'center', alignItems: 'flex-end', flexDirection: 'row', gap: 8 }} 
                onPress={() => toggleFavorite(selectedNovel)}
              >
                <Text style={{ fontSize: 22, textAlign: 'center' }}>
                  {favorites.some(fav => fav.id === selectedNovel.id) ? '⭐' : '☆'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ paddingHorizontal: 8, height: 48, justifyContent: 'center' }}
                onPress={() => setShowEpMenu(true)}
              >
                <Text style={[{ fontSize: 20 }, isDarkMode && styles.textDark]}>⋯</Text>
              </TouchableOpacity>
            </View>

            {/* 모두 읽음/안읽음 메뉴 모달 */}
            <Modal visible={showEpMenu} transparent animationType="fade" onRequestClose={() => setShowEpMenu(false)}>
              <TouchableOpacity style={styles.epMenuOverlay} activeOpacity={1} onPress={() => setShowEpMenu(false)}>
                <View style={[styles.epMenuBox, isDarkMode && styles.settingsBoxDark]}>
                  <TouchableOpacity style={styles.epMenuItem} onPress={async () => {
                    setShowEpMenu(false)
                    const newReadEpisodes = { ...readEpisodes }
                    episodes.forEach(ep => { newReadEpisodes[`${selectedNovel.id}_${ep.id}`] = true })
                    setReadEpisodes(newReadEpisodes)
                    await AsyncStorage.setItem('novelReadEpisodes', JSON.stringify(newReadEpisodes))
                    const lastEp = [...episodes].sort((a, b) => parseInt(b.num) - parseInt(a.num))[0]
                    if (lastEp) {
                      const newHistory = { ...readHistory, [selectedNovel.id]: lastEp }
                      setReadHistory(newHistory)
                      await AsyncStorage.setItem('novelReadHistory', JSON.stringify(newHistory))
                    }
                  }}>
                    <Text style={[styles.epMenuItemText, isDarkMode && styles.textDark]}>✓ 모두 읽음 처리</Text>
                  </TouchableOpacity>
                  <View style={[styles.epMenuDivider, isDarkMode && styles.borderDark]} />
                  <TouchableOpacity style={styles.epMenuItem} onPress={async () => {
                    setShowEpMenu(false)
                    const newReadEpisodes = { ...readEpisodes }
                    episodes.forEach(ep => { delete newReadEpisodes[`${selectedNovel.id}_${ep.id}`] })
                    setReadEpisodes(newReadEpisodes)
                    await AsyncStorage.setItem('novelReadEpisodes', JSON.stringify(newReadEpisodes))
                    const newHistory = { ...readHistory }
                    delete newHistory[selectedNovel.id]
                    setReadHistory(newHistory)
                    await AsyncStorage.setItem('novelReadHistory', JSON.stringify(newHistory))
                  }}>
                    <Text style={[styles.epMenuItemText, { color: '#FF3B30' }]}>✕ 모두 안읽음 처리</Text>
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            </Modal>

            <ScrollView style={{ flex: 1 }}>
              <View style={[styles.detailHeader, isDarkMode && styles.detailHeaderDark]}>
                <View style={{ flexDirection: 'row', gap: 14, marginBottom: 12 }}>
                  {selectedNovel.thumbnailUrl ? (
                    <Image
                      source={{ uri: selectedNovel.thumbnailUrl }}
                      style={styles.detailThumbnail}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={[styles.detailThumbnail, styles.detailThumbnailPlaceholder, isDarkMode && styles.btnDarkGrey]}>
                      <Text style={{ fontSize: 32 }}>📖</Text>
                    </View>
                  )}
                  <View style={{ flex: 1, justifyContent: 'center' }}>
                    <Text style={[styles.title, isDarkMode && styles.textDark, { marginBottom: 6 }]}>{selectedNovel.title}</Text>
                    <Text style={[styles.authorTag, isDarkMode && styles.textDarkGrey, { marginBottom: 0 }]}>{selectedNovel.author} · {selectedNovel.genre}</Text>
                  </View>
                </View>
                {novelDetail && (
                  <View style={[styles.infoBox, isDarkMode && styles.infoBoxDark]}>
                    <Text style={[styles.descriptionText, isDarkMode && styles.textDark]}>{novelDetail.description}</Text>
                    {novelDetail.tags ? <Text style={styles.tagsText}>{novelDetail.tags}</Text> : null}
                  </View>
                )}
              </View>
              <View style={styles.actionRow}>
                <TouchableOpacity style={[styles.actionButton, isDarkMode && styles.btnDarkGrey]} onPress={() => {
                  const firstEp = [...episodes].sort((a, b) => parseInt(a.num) - parseInt(b.num))[0]
                  if (firstEp) openReader(firstEp)
                }}>
                  <Text style={[styles.actionButtonText, isDarkMode && styles.textDark]}>1화부터</Text>
                </TouchableOpacity>
                {readHistory[selectedNovel.id] && (
                  <TouchableOpacity style={[styles.actionButton, styles.resumeButton]} onPress={() => openReader(readHistory[selectedNovel.id])}>
                    <Text style={styles.resumeButtonText}>이어서 보기 ({readHistory[selectedNovel.id].num})</Text>
                  </TouchableOpacity>
                )}
              </View>
              {episodes.map((item) => {
                const isRead = readEpisodes[`${selectedNovel.id}_${item.id}`]
                const isLastRead = readHistory[selectedNovel.id]?.id === item.id
                const paidLabel = item.paid === 'free' ? null : item.paid === 'partial' ? '🔸' : item.paid === 'paid' ? '💎' : null
                const paidStyle = item.paid === 'partial' ? styles.badgePartial : item.paid === 'paid' ? styles.badgePaid : null
                return (
                  <TouchableOpacity key={item.id} style={[styles.card, isDarkMode && styles.borderDark]} onPress={() => openReader(item)}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {isRead && <Text style={styles.readDot}>●</Text>}
                      <Text style={[styles.novelTitle, isDarkMode && styles.textDark, isLastRead && styles.readNovelTitle, { flex: 1 }]}>
                        {item.num} {item.title}
                      </Text>
                      {paidLabel && (
                        <View style={[styles.paidBadge, paidStyle]}>
                          <Text style={styles.paidBadgeText}>{paidLabel}</Text>
                        </View>
                      )}
                    </View>
                    <TouchableOpacity>
                      <Text style={[styles.novelAuthor, isDarkMode && styles.textDarkGrey]}>
                        {item.platform ? `${item.platform} · ` : ''}{item.date}
                      </Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                )
              })}
            </ScrollView>
          </View>
        )}

        {step === 'list' && (
          <View style={{ flex: 1 }}>
            <View style={[styles.listHeaderRow, { justifyContent: 'space-between' }]}>
              <Text style={[styles.listTitle, isDarkMode && styles.textDark]}>📚 NTK 소설</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => setViewMode(v => v === 'list' ? 'thumbnail' : 'list')}>
                  <Text style={{ fontSize: 16 }}>{viewMode === 'list' ? '▦' : '☰'}</Text>
                </TouchableOpacity>
                {novelStatus === 'favorites' && (
                  <TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={refreshUnreadCounts}>
                    <Text style={{ fontSize: 16 }}>🔄</Text>
                  </TouchableOpacity>
                )}
                {novelStatus === 'history' && (
                  <TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => {
                    Alert.alert('히스토리 초기화', '모든 히스토리를 삭제하시겠습니까?', [
                      { text: '취소', style: 'cancel' },
                      { text: '삭제', style: 'destructive', onPress: async () => {
                        setReadHistory({})
                        await AsyncStorage.setItem('novelReadHistory', JSON.stringify({}))
                      }}
                    ])
                  }}>
                    <Text style={{ fontSize: 14, color: '#FF3B30', fontWeight: 'bold' }}>전체삭제</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => setShowSettingsModal(true)}>
                  <Text style={{ fontSize: 16 }}>⚙️</Text>
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={[styles.tabScrollRow, isDarkMode && styles.tabContainerDark]}
              contentContainerStyle={{ paddingHorizontal: 12, gap: 6, alignItems: 'center' }}
            >
              {[
                { label: '내 서재', value: 'favorites' },
                { label: '히스토리', value: 'history' },
                { label: '연재', value: 'ongoing-or-hiatus' },
                { label: '완결', value: 'completed' },
              ].map(tab => (
                <TouchableOpacity
                  key={tab.value}
                  style={[styles.tab, novelStatus === tab.value && styles.tabActive, novelStatus === tab.value && isDarkMode && styles.tabActiveDark]}
                  onPress={() => switchStatus(tab.value)}
                >
                  <Text style={[styles.tabText, novelStatus === tab.value && styles.tabTextActive]}>{tab.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {novelStatus === 'favorites' && (
              <View style={[styles.sortBarRow, isDarkMode && styles.sortBarRowDark]}>
                {[
                  { label: '추가순', value: 'added' },
                  { label: '제목순', value: 'title' },
                  { label: '안읽은순', value: 'unread' },
                ].map(s => (
                  <TouchableOpacity
                    key={s.value}
                    style={[styles.sortBtn, favSort === s.value && styles.sortBtnActive, isDarkMode && favSort !== s.value && styles.btnDarkGrey]}
                    onPress={() => setFavSort(s.value as any)}
                  >
                    <Text style={[styles.sortBtnText, favSort === s.value && styles.sortBtnTextActive, isDarkMode && favSort !== s.value && styles.textDark]}>
                      {s.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {novelStatus !== 'favorites' && novelStatus !== 'history' && (
              <View style={[styles.sortBarRow, isDarkMode && styles.sortBarRowDark]}>
                {[
                  { label: '최신순', value: '' },
                  { label: '조회순', value: 'views' },
                  { label: '북마크순', value: 'hot' },
                ].map(s => (
                  <TouchableOpacity
                    key={s.value}
                    style={[styles.sortBtn, novelSort === s.value && styles.sortBtnActive, isDarkMode && novelSort !== s.value && styles.btnDarkGrey]}
                    onPress={() => switchSort(s.value)}
                  >
                    <Text style={[styles.sortBtnText, novelSort === s.value && styles.sortBtnTextActive, isDarkMode && novelSort !== s.value && styles.textDark]}>
                      {s.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={styles.searchContainer}>
              <TextInput
                style={[styles.searchInput, isDarkMode && styles.searchInputDark]}
                placeholder="소설 제목 검색..."
                placeholderTextColor={isDarkMode ? '#666' : '#999'}
                value={searchQuery}
                onChangeText={setSearchQuery}
                onSubmitEditing={handleSearch}
                returnKeyType="search"
                autoCorrect={false}
                autoCapitalize="none"
              />
              {appliedSearchQuery ? (
                <TouchableOpacity onPress={clearSearch} style={styles.clearSearchBtn}>
                  <Text style={styles.clearSearchText}>✕</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={handleSearch} style={styles.searchBtn}>
                  <Text style={styles.searchBtnText}>검색</Text>
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              style={[styles.genreFilterBtn, isDarkMode && styles.btnDarkGrey, totalActiveFilterCount > 0 && styles.genreFilterBtnActive]}
              onPress={() => setShowGenreModal(true)}
            >
              <Text style={[styles.genreFilterText, isDarkMode && styles.textDark, totalActiveFilterCount > 0 && styles.genreFilterTextActive]}>
                🏷 {totalActiveFilterCount === 0 ? '고급 필터 (장르·플랫폼·태그)' : `${totalActiveFilterCount}개 필터 선택됨`}
              </Text>
            </TouchableOpacity>

            {totalActiveFilterCount > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectedGenreRow}>
                {Object.entries(genreStates).map(([value, state]) => {
                  const label = FILTER_DATA.genres.find(g => g.value === value)?.label
                  return (
                    <TouchableOpacity key={`g-${value}`} style={[styles.selectedGenreTag, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('genres', value)}>
                      <Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
                    </TouchableOpacity>
                  )
                })}
                {Object.entries(platformStates).map(([value, state]) => {
                  const label = FILTER_DATA.platforms.find(p => p.value === value)?.label
                  return (
                    <TouchableOpacity key={`p-${value}`} style={[styles.selectedGenreTag, { backgroundColor: '#34C759' }, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('platforms', value)}>
                      <Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
                    </TouchableOpacity>
                  )
                })}
                {Object.entries(tagStates).map(([value, state]) => {
                  const label = FILTER_DATA.tags.find(t => t.value === value)?.label
                  return (
                    <TouchableOpacity key={`t-${value}`} style={[styles.selectedGenreTag, { backgroundColor: '#5856D6' }, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('tags', value)}>
                      <Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
                    </TouchableOpacity>
                  )
                })}
              </ScrollView>
            )}

            <FlatList
              ref={listScrollRef}
              key={viewMode}
              data={displayNovels}
              keyExtractor={(item, index) => item.id + index}
              numColumns={viewMode === 'thumbnail' ? 3 : 1}
              onScroll={e => { savedScrollOffset.current = e.nativeEvent.contentOffset.y }}
              scrollEventThrottle={16}
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              renderItem={({ item }) => {
                const isFav = favorites.some(fav => fav.id === item.id)
                const unread = unreadCounts[item.id] || 0
                const isCompleted = item.status === 'completed'

                if (viewMode === 'thumbnail') {
                  return (
                    <TouchableOpacity
                      style={[styles.thumbCard, isDarkMode && styles.thumbCardDark]}
                      onPress={() => fetchEpisodes(item)}
                      onLongPress={() => toggleFavorite(item)}
                    >
                      {item.thumbnailUrl ? (
                        <Image
                          source={{ uri: item.thumbnailUrl }}
                          style={styles.thumbImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={[styles.thumbImagePlaceholder, isDarkMode && styles.btnDarkGrey]}>
                          <Text style={{ fontSize: 28 }}>📖</Text>
                        </View>
                      )}
                      {unread > 0 && (
                        <View style={styles.thumbUnreadBadge}>
                          <Text style={styles.thumbUnreadBadgeText}>+{unread}</Text>
                        </View>
                      )}
                      {isFav && <Text style={styles.thumbFavStar}>⭐</Text>}
                      <View style={{ flexDirection: 'row', gap: 3, marginTop: 3 }}>
                        {isCompleted && <Text style={styles.statusBadgeDone}>완결</Text>}
                        {item.paid === 'free' && <Text style={[styles.paidTag, styles.paidTagFree]}>무료</Text>}
                        {item.paid === 'paid' && <Text style={[styles.paidTag, styles.paidTagPaid]}>💎</Text>}
                      </View>
                      <Text numberOfLines={2} style={[styles.thumbTitle, isDarkMode && styles.textDark]}>{item.title}</Text>
                    </TouchableOpacity>
                  )
                }

                  return (
                  <View style={[styles.cardContainer, isDarkMode && styles.borderDark]}>
                    <TouchableOpacity style={{ flex: 1, padding: 16 }} onPress={() => fetchEpisodes(item)}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={[styles.novelTitle, isDarkMode && styles.textDark]}>{item.title}</Text>
                        {isCompleted && <Text style={styles.statusBadgeDone}>완결</Text>}
                        {unread > 0 && (
                          <View style={styles.unreadBadge}>
                            <Text style={styles.unreadBadgeText}>+{unread}</Text>
                          </View>
                        )}
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                        {novelStatus === 'history' && readHistory[item.id] ? (
                          <Text style={[styles.novelAuthor, { color: '#007AFF' }]}>
                            📖 {readHistory[item.id].num} — {readHistory[item.id].title}
                          </Text>
                        ) : (
                          <Text style={[styles.novelAuthor, isDarkMode && styles.textDarkGrey]}>
                            {item.author}{item.genre ? ` · ${item.genre}` : ''}{item.episodeCount ? ` · ${item.episodeCount}화` : ''}
                          </Text>
                        )}
                        {item.platform ? <Text style={styles.platformTag}>{item.platform}</Text> : null}
                        {item.paid === 'free' ? (
                          <Text style={[styles.paidTag, styles.paidTagFree]}>무료</Text>
                        ) : item.paid === 'partial' ? (
                          <Text style={[styles.paidTag, styles.paidTagPartial]}>🔸일부</Text>
                        ) : item.paid === 'paid' ? (
                          <Text style={[styles.paidTag, styles.paidTagPaid]}>💎유료</Text>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.favoriteListBtn} onPress={() => toggleFavorite(item)}>
                      <Text style={{ fontSize: 20 }}>{isFav ? '⭐' : '☆'}</Text>
                    </TouchableOpacity>
                    {novelStatus === 'history' && (
                      <TouchableOpacity style={[styles.favoriteListBtn, { paddingLeft: 0 }]} onPress={async () => {
                        const newHistory = { ...readHistory }
                        delete newHistory[item.id]
                        setReadHistory(newHistory)
                        await AsyncStorage.setItem('novelReadHistory', JSON.stringify(newHistory))
                      }}>
                        <Text style={{ fontSize: 18, color: '#FF3B30' }}>🗑</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )
              }}
              ListEmptyComponent={!isMoreLoading ? (
                <View style={styles.center}>
                  <Text style={{ marginTop: 40, color: '#999' }}>
                    {novelStatus === 'favorites' ? '서재가 비어있습니다. 작품을 즐겨찾기(⭐) 해보세요!' : '검색 결과가 없습니다.'}
                  </Text>
                </View>
              ) : null}
              onEndReached={novelStatus === 'favorites' ? null : loadMoreNovels}
              onEndReachedThreshold={0.1}
              ListFooterComponent={isMoreLoading && hasMore && novelStatus !== 'favorites' ? <ActivityIndicator style={{ margin: 20 }} /> : null}
            />
          </View>
        )}
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  webview: { flex: 1 },
  webviewVisible: { ...StyleSheet.absoluteFillObject, zIndex: 999, backgroundColor: '#fff' },
  webviewHidden: { width: 0, height: 0, position: 'absolute', opacity: 0 },
  readerWebViewStage: { top: 0, bottom: 0, height: height, borderTopLeftRadius: 0, borderTopRightRadius: 0, opacity: 0.01, zIndex: 0 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: 10 },
  listTitle: { fontSize: 20, fontWeight: 'bold', margin: 16 },
  tabContainer: { flexDirection: 'row', backgroundColor: '#f0f0f0', borderRadius: 20, padding: 3 },
  tab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 17 },
  tabActive: { backgroundColor: '#fff', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.2, shadowRadius: 1 },
  tabText: { fontSize: 12, color: '#888', fontWeight: 'bold' },
  tabTextActive: { color: '#007AFF' },
  searchContainer: { flexDirection: 'row', paddingHorizontal: 16, marginBottom: 12, alignItems: 'center' },
  searchInput: { flex: 1, backgroundColor: '#f0f0f0', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  searchBtn: { marginLeft: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#007AFF', borderRadius: 8 },
  searchBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  clearSearchBtn: { marginLeft: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#FF3B30', borderRadius: 8 },
  clearSearchText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  genreFilterBtn: { marginHorizontal: 16, marginBottom: 8, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: '#f0f0f0', borderRadius: 20, alignSelf: 'flex-start' },
  genreFilterBtnActive: { backgroundColor: '#007AFF' },
  genreFilterText: { fontSize: 13, color: '#333', fontWeight: '600' },
  genreFilterTextActive: { color: '#fff' },
  selectedGenreRow: { paddingHorizontal: 16, marginBottom: 8, flexGrow: 0, flexDirection: 'row' },
  selectedGenreTag: { backgroundColor: '#007AFF', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 5, marginRight: 6 },
  selectedGenreTagExclude: { backgroundColor: '#FF3B30' },
  selectedGenreTagText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee' },
  modalTitle: { fontSize: 17, fontWeight: 'bold' },
  modalCancel: { fontSize: 16, color: '#666' },
  modalApply: { fontSize: 16, color: '#007AFF', fontWeight: 'bold' },
  debugInput: { flex: 1, margin: 16, padding: 12, borderRadius: 8, backgroundColor: '#f5f5f5', color: '#111', fontSize: 13, lineHeight: 19, textAlignVertical: 'top' },
  clearBtn: { margin: 16, marginBottom: 4, padding: 10, backgroundColor: '#f0f0f0', borderRadius: 8, alignItems: 'center' },
  clearBtnText: { fontSize: 14, color: '#333' },
  genreHint: { textAlign: 'center', fontSize: 12, color: '#999', marginBottom: 8 },
  genreGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 12, gap: 8 },
  genreChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#f0f0f0', borderWidth: 1, borderColor: '#e0e0e0' },
  genreChipInclude: { backgroundColor: '#007AFF', borderColor: '#007AFF' },
  genreChipExclude: { backgroundColor: '#FF3B30', borderColor: '#FF3B30' },
  genreChipText: { fontSize: 13, color: '#333', fontWeight: '500' },
  genreChipTextActive: { color: '#fff' },
  title: { fontSize: 20, fontWeight: 'bold', marginBottom: 4 },
  detailHeader: { padding: 16, backgroundColor: '#f9f9f9', borderBottomWidth: 1, borderBottomColor: '#eee' },
  detailThumbnail: { width: 90, height: 128, borderRadius: 8, backgroundColor: '#e0e0e0' },
  detailThumbnailPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  authorTag: { fontSize: 14, color: '#666', marginBottom: 12 },
  infoBox: { backgroundColor: '#fff', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#eee' },
  descriptionText: { fontSize: 14, lineHeight: 22, color: '#444', marginBottom: 10 },
  tagsText: { fontSize: 13, color: '#007AFF', fontWeight: '600' },
  backBtn: { padding: 16 },
  backText: { fontSize: 16, color: '#007AFF' },
  card: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee' },
  cardContainer: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#eee', justifyContent: 'space-between' },
  favoriteListBtn: { padding: 16, justifyContent: 'center', alignItems: 'center' },
  novelTitle: { fontSize: 16, fontWeight: 'bold' },
  readNovelTitle: { color: '#007AFF' },
  novelAuthor: { fontSize: 14, color: '#666', marginTop: 2 },
  readerScroll: { flex: 1 },
  
  readerContentFixed: { paddingHorizontal: 20, paddingTop: 80, paddingBottom: 190 }, 
  readerText: { color: '#222' }, 

  actionRow: { flexDirection: 'row', padding: 16, gap: 10 },
  actionButton: { flex: 1, backgroundColor: '#f0f0f0', paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  actionButtonText: { fontSize: 14, fontWeight: 'bold' },
  resumeButton: { backgroundColor: '#007AFF' },
  resumeButtonText: { color: '#fff', fontSize: 14, fontWeight: 'bold' },
  navButton: { paddingVertical: 12, paddingHorizontal: 24, backgroundColor: '#007AFF', borderRadius: 24 },
  navButtonText: { color: '#fff', fontWeight: 'bold' },
  disabledBtn: { backgroundColor: '#f0f0f0' },
  disabledBtnText: { color: '#aaa' },
  settingsToggleBtn: { padding: 8, backgroundColor: '#f0f0f0', borderRadius: 50 },

  containerDark: { backgroundColor: '#121212' },
  textDark: { color: '#e0e0e0' },
  textDarkGrey: { color: '#888' },
  borderDark: { borderBottomColor: '#2c2c2c', borderTopColor: '#2c2c2c' },
  btnDarkGrey: { backgroundColor: '#2c2c2c' },
  modalHeaderDark: { borderBottomColor: '#2c2c2c', backgroundColor: '#1a1a1a' },
  debugInputDark: { backgroundColor: '#1e1e1e', color: '#e0e0e0' },
  genreChipDark: { backgroundColor: '#1e1e1e', borderColor: '#333' },
  detailHeaderDark: { backgroundColor: '#1a1a1a', borderBottomColor: '#2c2c2c' },
  infoBoxDark: { backgroundColor: '#222', borderColor: '#333' },
  readerTextDark: { color: '#bbb' },
  disabledBtnDark: { backgroundColor: '#222' },
  tabContainerDark: { backgroundColor: '#222' },
  tabActiveDark: { backgroundColor: '#333' },
  searchInputDark: { backgroundColor: '#222', color: '#fff' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  settingsBox: { width: '100%', maxWidth: 340, backgroundColor: '#fff', borderRadius: 12, padding: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 },
  settingsBoxDark: { backgroundColor: '#1e1e1e' },
  settingsTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 20, textAlign: 'center' },
  settingItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  settingItemVertical: { marginBottom: 20 },
  settingLabel: { fontSize: 15, fontWeight: '600', marginBottom: 8 },
  toggleBtn: { paddingVertical: 6, paddingHorizontal: 16, backgroundColor: '#FF3B30', borderRadius: 15 },
  toggleBtnActive: { backgroundColor: '#34C759' },
  toggleBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  domainInput: { backgroundColor: '#f0f0f0', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: '#000' },
  domainInputDark: { backgroundColor: '#2c2c2c', color: '#fff' },
  settingsActionRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  settingsCancelBtn: { flex: 1, paddingVertical: 12, backgroundColor: '#f0f0f0', borderRadius: 8, alignItems: 'center' },
  settingsCancelText: { fontSize: 14, fontWeight: '600', color: '#333' },
  settingsSaveBtn: { flex: 1, paddingVertical: 12, backgroundColor: '#007AFF', borderRadius: 8, alignItems: 'center' },
  settingsSaveText: { fontSize: 14, fontWeight: '600', color: '#fff' },
  clearCacheBtnAction: { width: '100%', paddingVertical: 12, backgroundColor: '#FF9500', borderRadius: 8, alignItems: 'center' },
  clearCacheBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },

  readerHeaderBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 60, backgroundColor: '#ffffff', flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#eee', zIndex: 10, paddingHorizontal: 4 },
  readerHeaderBarDark: { backgroundColor: '#1a1a1a', borderBottomColor: '#2c2c2c' },
  readerHeaderTitle: { fontSize: 14, fontWeight: '600', flex: 1, marginRight: 16, textAlign: 'right', color: '#333' },
  bottomControlPanel: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#ffffff', borderTopWidth: 1, borderTopColor: '#eee', zIndex: 10, paddingBottom: 16 },
  bottomControlPanelDark: { backgroundColor: '#1a1a1a', borderTopColor: '#2c2c2c' },
  sliderWrapper: { paddingHorizontal: 20, paddingTop: 10, alignItems: 'center' },
  progressIndicatorText: { fontSize: 12, fontWeight: '600', color: '#666', marginBottom: 4 },
  readerSlider: { width: '100%', height: 40 },
  bottomNavRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 30, marginTop: 4 },

  filterTabContainer: { flexDirection: 'row', backgroundColor: '#f0f0f0', marginHorizontal: 16, marginTop: 10, borderRadius: 8, padding: 3 },
  filterTabContainerDark: { backgroundColor: '#222' },
  filterSubTab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 6 },
  filterSubTabActive: { backgroundColor: '#007AFF' },
  filterSubTabText: { fontSize: 13, fontWeight: 'bold', color: '#666' },
  filterSubTabTextActive: { color: '#fff' },

  fontSizeControlRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingTop: 12, paddingBottom: 4, borderBottomWidth: 1, borderBottomColor: '#f5f5f5' },
  fontSizeControlRowDark: { borderBottomWidth: 0 },
  fontSizeLabel: { fontSize: 13, fontWeight: '600', color: '#555' },
  fontSizeBtnGroup: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fontSizeBtn: { paddingHorizontal: 14, paddingVertical: 6, backgroundColor: '#f0f0f0', borderRadius: 6 },
  fontSizeBtnText: { fontSize: 13, fontWeight: 'bold', color: '#333' },
  fontSizeDisplay: { fontSize: 14, fontWeight: 'bold', minWidth: 20, textAlign: 'center', color: '#333' },

  sortBarRow: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 6, gap: 8, backgroundColor: '#fff' },
  sortBarRowDark: { backgroundColor: '#121212' },
  sortBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, backgroundColor: '#f0f0f0' },
  sortBtnActive: { backgroundColor: '#007AFF' },
  sortBtnText: { fontSize: 12, fontWeight: '600', color: '#555' },
  sortBtnTextActive: { color: '#fff' },
  readDot: { fontSize: 8, color: '#007AFF', marginTop: 2 },
  platformTag: { fontSize: 11, color: '#fff', backgroundColor: '#636366', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  paidTag: { fontSize: 11, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  paidTagFree: { backgroundColor: '#34C759', color: '#fff' },
  paidTagPartial: { backgroundColor: '#FF9500', color: '#fff' },
  paidTagPaid: { backgroundColor: '#5856D6', color: '#fff' },
  paidBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: '#e8f4e8' },
  badgePartial: { backgroundColor: '#fff3e0' },
  badgePaid: { backgroundColor: '#f3e5f5' },
  paidBadgeText: { fontSize: 11 },

  // 클라우드플레어 인증용 슬라이드업 패널
  authPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, height: height * 0.88, backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, shadowColor: '#000', shadowOffset: { width: 0, height: -3 }, shadowOpacity: 0.15, shadowRadius: 8, elevation: 20, zIndex: 999, overflow: 'hidden' },
  authPanelDark: { backgroundColor: '#1a1a1a' },
  authPanelHandle: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#eee', gap: 8 },
  authPanelHandleDark: { borderBottomColor: '#2c2c2c' },
  authPanelDot: { width: 36, height: 4, backgroundColor: '#c7c7cc', borderRadius: 2, alignSelf: 'center' },
  authPanelTitle: { fontSize: 13, fontWeight: '600', color: '#333', flex: 1 },
  authPanelCloseBtn: { paddingHorizontal: 14, paddingVertical: 6, backgroundColor: '#007AFF', borderRadius: 14 },
  authPanelCloseBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  loadingBackBtn: { marginTop: 24, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: '#f0f0f0', borderRadius: 20 },
  loadingBackBtnText: { fontSize: 14, fontWeight: '600', color: '#333' },
  statusBadgeDone: { fontSize: 10, fontWeight: 'bold', color: '#fff', backgroundColor: '#FF9500', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  unreadBadge: { backgroundColor: '#FF3B30', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2, alignItems: 'center' },
  unreadBadgeText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
  thumbCard: { width: (width - 4) / 3, padding: 4, alignItems: 'center', position: 'relative' },
  thumbCardDark: { backgroundColor: '#121212' },
  thumbImage: { width: '100%', aspectRatio: 0.7, borderRadius: 6, backgroundColor: '#f0f0f0' },
  thumbImagePlaceholder: { width: '100%', aspectRatio: 0.7, borderRadius: 6, backgroundColor: '#f0f0f0', justifyContent: 'center', alignItems: 'center' },
  thumbTitle: { fontSize: 11, marginTop: 2, textAlign: 'center', color: '#333', width: '100%' },
  thumbFavStar: { position: 'absolute', top: 8, right: 8, fontSize: 12 },
  thumbUnreadBadge: { position: 'absolute', top: 8, left: 8, backgroundColor: '#FF3B30', borderRadius: 10, paddingHorizontal: 5, paddingVertical: 2 },
  thumbUnreadBadgeText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
  epMenuOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'flex-start', alignItems: 'flex-end', paddingTop: 100, paddingRight: 12 },
  epMenuBox: { backgroundColor: '#fff', borderRadius: 12, minWidth: 180, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, elevation: 8 },
  epMenuItem: { paddingHorizontal: 18, paddingVertical: 14 },
  epMenuItemText: { fontSize: 15, fontWeight: '500', color: '#333' },
  epMenuDivider: { height: 1, backgroundColor: '#eee', marginHorizontal: 8 },
  tabScrollRow: { maxHeight: 44, backgroundColor: '#f5f5f5', borderBottomWidth: 1, borderBottomColor: '#eee' },
})