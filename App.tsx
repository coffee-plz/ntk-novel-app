import { StatusBar } from 'expo-status-bar'
import * as Clipboard from 'expo-clipboard'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import { StyleSheet, View, Text, FlatList, TouchableOpacity, ActivityIndicator, ScrollView, Modal, TextInput, Alert, Dimensions, Animated, Image } from 'react-native'
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { useRef, useState, useEffect } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import Slider from '@react-native-community/slider'
import JSZip from 'jszip'
const { width, height } = Dimensions.get('window');
interface Novel { id: string; title: string; author: string; status: string; episodeCount: number; episodeLabel?: string; genre: string; thumbnailUrl: string; platform: string; paid: string; updatedAt?: string; badges?: string[]; sourceSiteId?: string }
interface Episode { id: string; num: string; title: string; date: string; href: string; paid: 'free' | 'partial' | 'paid' | ''; platform: string }
interface NovelDetail { description: string; tags: string; thumbnail: string; }
type FilterState = 'none' | 'include' | 'exclude'
interface Site { id: string; name: string; url: string; parser?: 'ntk' | 'inertia' }
const DEFAULT_SITES: Site[] = [
{ id: 'main', name: 'NTK', url: 'https://sbxh1.com', parser: 'ntk' },
{ id: 'bookkor', name: '북코', url: 'https://002.bookkor.com', parser: 'inertia' },
]
const normalizeUrl = (raw: string) => {
let u = raw.trim()
if (!u.startsWith('http://') && !u.startsWith('https://')) u = 'https://' + u
return u.endsWith('/') ? u.slice(0, -1) : u
}
const toAbsUrl = (u: string, base: string) => !u ? '' : /^https?:\/\//.test(u) ? u : base + u
const INERTIA_GENRES = ['판타지', '무협', '19금', '현대', '로맨스', '로맨스 판타지', 'BL', '라노벨', '드라마', '기타']
.map(g => ({ label: g, value: g }))
const buildInertiaListUrl = (
page: number, status: string, genreStates: Record<string, FilterState>, sort: string, keyword: string = ''
) => {
const parts: string[] = []
if (keyword) parts.push(`keyword=${encodeURIComponent(keyword)}`)
if (status !== 'all') {
const statusKo = status === 'completed' ? '완결' : '연재중'
parts.push(`status=${encodeURIComponent(statusKo)}`)
}
Object.entries(genreStates).filter(([, st]) => st === 'include')
.forEach(([v], i) => parts.push(`genres[${i}]=${encodeURIComponent(v)}`))
parts.push(`sort=${sort || 'latest'}`)
parts.push(`page=${page}`)
return '/?' + parts.join('&')
}
const makeFetchNovelsInertiaJS = (
page: number, status: string, genreStates: Record<string, FilterState>, sort: string, keyword: string = ''
) => {
const url = buildInertiaListUrl(page, status, genreStates, sort, keyword)
return `(function() {
fetch(${JSON.stringify(url)}, { headers: { 'Accept': 'text/html' } })
.then(function(r) { return r.text(); })
.then(function(html) {
var el = new DOMParser().parseFromString(html, 'text/html').querySelector('script[data-page]');
var props = JSON.parse(el.textContent).props;
var pg = props.comics;
if (!pg || !Array.isArray(pg.data)) {
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'debug',
html: '[inertia-list] comics 없음\\nurl=' + ${JSON.stringify(url)} + '\\npropsKeys=' + Object.keys(props).join(',')
}));
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'novels', data: { novels: [], total: 0 }, page: ${page}, status: '${status}', hasMore: false }));
return;
}
var items = pg.data.map(function(it) {
var tags = Array.isArray(it.tags) ? it.tags : [];
var tagNames = tags.map(function(t) {
  var name = t && t.name;
  return String(typeof name === 'string' ? name : (name && (name.ko || name.en)) || (t && t.label) || '').trim();
}).filter(Boolean);
var isAdultTag = function(name) { return /^(19금|19세|성인|adult|19\+)$/i.test(name.trim()); };
var isBlTag = function(name) { return /^BL$/i.test(name.trim()); };
var isGlTag = function(name) { return /^(GL|백합)$/i.test(name.trim()); };
var badges = [];
if (tagNames.some(isAdultTag) || it.is_adult === true || it.adult === true) badges.push('19');
if (tagNames.some(isBlTag)) badges.push('BL');
if (tagNames.some(isGlTag)) badges.push('GL');
var genres = tags.filter(function(t) {
  if (!t || t.type !== 'genre') return false;
  var name = t.name;
  name = String(typeof name === 'string' ? name : (name && (name.ko || name.en)) || '').trim();
  return !!name && !isAdultTag(name) && !isBlTag(name) && !isGlTag(name);
}).map(function(t) {
  var name = t.name;
  return String(typeof name === 'string' ? name : (name && (name.ko || name.en)) || '').trim();
}).filter(Boolean);
var th = it.thumbnail ? '/storage/' + it.thumbnail : '';
var done = !!it.completed_at || (it.metadata && it.metadata.ntk_status === 'completed');
var le = it.latest_episode || {};
var lastEp = String(it.last_ep || '');
var epm = lastEp.match(/(\\d+)\\s*화/) || lastEp.match(/(\\d+)/);
var episodeCount = epm ? parseInt(epm[1], 10) : (Number(le.sort) || Number(it.episodes_count) || 0);
return {
  id: it.slug || '',
  title: it.title || '',
  author: '',
  status: done ? 'completed' : '',
  episodeCount: episodeCount,
  episodeLabel: lastEp.trim(),
  genre: genres.join(', '),
  badges: badges,
  thumbnailUrl: th,
  platform: '',
  paid: '',
  updatedAt: String(it.updated_at || le.published_at || '')
};
}).filter(function(n){ return n.id && n.title; });
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'novels',
data: { novels: items, total: pg.total || items.length },
page: ${page}, status: '${status}',
hasMore: pg.current_page < pg.last_page
}));
})
.catch(function(e) {
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: String(e.message || e) }));
});
})(); true;`
}
const makeFetchEpisodesInertiaJS = (slug: string) => `(function() {
var base = '/' + encodeURIComponent(${JSON.stringify(slug)});
function getPageObj(html) {
var el = new DOMParser().parseFromString(html, 'text/html').querySelector('script[data-page]');
if (!el) throw new Error('data-page 없음');
return JSON.parse(el.textContent);
}
function mapEp(e, idx, arr) {
var isArr = Array.isArray(e);
var id = isArr ? e[0] : e.id;
var title = (isArr ? e[1] : e.title) || '';
var epSlug = isArr ? e[2] : (e.slug || e.uuid || e.id);
var date = (isArr ? e[3] : e.published_at) || '';
var num = (!isArr && e.sort != null) ? e.sort : (arr.length - idx);
return {
id: String(id),
href: base + '/' + epSlug,
num: String(num),
title: String(title).trim(),
date: String(date).slice(0, 10),
paid: 'free',
platform: ''
};
}
fetch(base, { headers: { 'Accept': 'text/html' } })
.then(function(r) {
if (!r.ok) throw new Error('작품 페이지 요청 실패: HTTP ' + r.status);
return r.text();
})
.then(function(html) {
var page = getPageObj(html);
var comic = page.props && page.props.comic;
if (!comic) throw new Error('작품 정보(comic)를 찾을 수 없음');
return fetch(base, { headers: {
'Accept': 'text/html, application/xhtml+xml',
'X-Requested-With': 'XMLHttpRequest',
'X-Inertia': 'true',
'X-Inertia-Version': page.version || '',
'X-Inertia-Partial-Component': 'contents/List',
'X-Inertia-Partial-Data': 'episodesAll'
} }).then(function(r) {
if (!r.ok) throw new Error('전체 회차 요청 실패: HTTP ' + r.status);
return r.json();
}).then(function(result) {
var rows = result && result.props && result.props.episodesAll && result.props.episodesAll.rows;
if (!Array.isArray(rows)) {
throw new Error('episodesAll.rows 없음 propsKeys=' + Object.keys((result && result.props) || {}).join(','));
}
var all = rows.slice();
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'episodes',
data: {
info: {
description: comic.description || '줄거리 정보가 없습니다.',
thumbnail: comic.thumbnail ? '/storage/' + comic.thumbnail : '',
tags: (comic.tags || []).filter(function(t) { return t.type === 'keyword'; })
.map(function(t) { return '#' + ((t.name && t.name.ko) || ''); }).join(' ')
},
items: all.map(mapEp),
hasOlder: false,
cursor: null
}
}));
});
})
.catch(function(e) {
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'debug',
html: '[inertia-episodesAll] slug=' + ${JSON.stringify(slug)} + '\\n' + String(e && e.message || e)
}));
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: String(e && e.message || e) }));
});
})(); true;`
const makeFetchBodyInertiaJS = (href: string) => `(function() {
var sent = false;
var checks = 0;
var stableCount = 0;
var previousText = '';
var cachedTarget = null;
var timer = null;
var targetHref = ${JSON.stringify(href)};
function cleanText(value) {
return String(value || '').replace(/\\u00a0/g, ' ').replace(/[ \\t]+\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').trim();
}
// 기존 뉴토끼 EPUB 추출기와 같은 방식으로 BR 및 문단 경계를 보존한다.
function walkText(node) {
if (!node) return '';
if (node.nodeType === 3) return node.nodeValue || '';
if (node.nodeType !== 1 && node.nodeType !== 11) return '';
var tag = node.nodeType === 1 ? String(node.tagName || '').toUpperCase() : '';
if (/^(SCRIPT|STYLE|NOSCRIPT|SVG|CANVAS|BUTTON|INPUT|TEXTAREA|SELECT|NAV|HEADER|FOOTER|ASIDE)$/.test(tag)) return '';
if (tag === 'BR') return '\\n';
var out = '';
for (var child = node.firstChild; child; child = child.nextSibling) out += walkText(child);
if (/^(P|DIV|SECTION|ARTICLE|LI|BLOCKQUOTE|H[1-6])$/.test(tag)) out += '\\n';
return out;
}
function elementText(element) {
if (!element) return '';
var clone = element.cloneNode(true);
var removeSelectors = 'script,style,noscript,svg,canvas,button,input,textarea,select,nav,header,footer,aside,[role="navigation"],[role="button"],.header,.footer,.navbar,.navigation,.toolbar,.menu,.sidebar,.comment,.comments,.recommend,.recommendation,.banner,.ad,.ads,.pagination,.breadcrumb,.share,.social,.episode-list,.episode-navigation,.episode-list-wrapper';
try {
var unwanted = clone.querySelectorAll(removeSelectors);
for (var i = unwanted.length - 1; i >= 0; i--) {
if (unwanted[i] && unwanted[i].parentNode) unwanted[i].parentNode.removeChild(unwanted[i]);
}
} catch (e) {}
return cleanText(walkText(clone));
}
function paragraphText(element) {
var paragraphs = element.querySelectorAll('p');
var lines = [];
for (var i = 0; i < paragraphs.length; i++) {
var paragraph = paragraphs[i];
try {
if (paragraph.closest('nav,header,footer,aside,[role=\"navigation\"],.header,.footer,.navbar,.navigation,.toolbar,.menu,.sidebar,.comment,.comments,.recommend,.recommendation,.banner,.ad,.ads,.pagination,.breadcrumb,.share,.social,.episode-list,.episode-navigation,.episode-list-wrapper')) continue;
} catch (e) {}
var line = elementText(paragraph);
if (line.length) lines.push(line);
}
return { text: lines.join('\\n\\n'), count: lines.length };
}
function depthOf(element) {
var depth = 0;
for (var node = element; node && node.parentElement; node = node.parentElement) depth++;
return depth;
}
function inspectDocument(doc) {
if (!doc || !doc.querySelectorAll) return { text: '', selector: '', paragraphs: 0, score: 0 };
var selectors = [
'article.novel-reader', '[class*="episode-content"]', '[id*="episode-content"]',
'[class*="reader-content"]', '[id*="reader-content"]',
'[class*="novel-content"]', '[id*="novel-content"]',
'[class*="chapter-content"]', '[id*="chapter-content"]',
'[class*="prose"]', '.ql-editor', 'article', 'main', '[role="main"]'
];
var nodes = [];
for (var s = 0; s < selectors.length; s++) {
try {
var found = doc.querySelectorAll(selectors[s]);
for (var j = 0; j < found.length && nodes.length < 120; j++) {
var node = found[j];
if (node && nodes.indexOf(node) === -1) nodes.push(node);
}
} catch (e) {}
}
var best = { text: '', selector: '', paragraphs: 0, score: 0, depth: -1, element: null };
for (var n = 0; n < nodes.length; n++) {
var candidate = nodes[n];
var cls = typeof candidate.className === 'string' ? candidate.className : '';
var ident = candidate.id || '';
if (/comment|recommend|sidebar|footer|header|menu|nav|list|pagination|related|episode-list|banner|advert/i.test(cls + ' ' + ident)) continue;
var extracted = paragraphText(candidate);
if (extracted.count < 2 || extracted.text.length < 80) continue;
var tag = String(candidate.tagName || '').toLowerCase();
var depth = depthOf(candidate);
// 같은 문단을 포함하는 상위 래퍼보다 실제 본문에 가까운 작은 컨테이너를 우선한다.
var score = extracted.text.length + Math.min(extracted.count, 100) * 12;
if (/reader|episode|chapter|novel|content|prose|body/i.test(cls + ' ' + ident)) score += 180;
if (tag === 'article' || tag === 'main') score += 80;
var childTextLength = 0;
try {
var directText = '';
for (var c = candidate.firstChild; c; c = c.nextSibling) {
if (c.nodeType === 3) directText += c.nodeValue || '';
}
childTextLength = directText.trim().length;
} catch (e) {}
score -= childTextLength * 2;
if (score > best.score || (score === best.score && depth > best.depth)) {
best = {
text: extracted.text,
selector: tag + (ident ? '#' + ident : '') + (cls ? '.' + cls.trim().replace(/\\s+/g, '.') : ''),
paragraphs: extracted.count,
score: score,
depth: depth,
element: candidate
};
}
}
// 문단 태그가 없는 사이트의 제한적 대체 경로. body 전체는 절대 추출하지 않는다.
if (best.text.length < 80) {
var fallbackSelectors = ['[class*="reader"]', '[id*="reader"]', '[class*="episode"]', '[id*="episode"]', '[class*="chapter"]', '[id*="chapter"]', '[class*="content"]', '[id*="content"]', '.prose'];
for (var f = 0; f < fallbackSelectors.length; f++) {
try {
var fallbackNodes = doc.querySelectorAll(fallbackSelectors[f]);
for (var k = 0; k < fallbackNodes.length && k < 20; k++) {
var fallbackNode = fallbackNodes[k];
var fallbackText = elementText(fallbackNode);
if (fallbackText.length > best.text.length && fallbackText.length > 100) {
best = { text: fallbackText, selector: fallbackSelectors[f], paragraphs: 0, score: fallbackText.length, depth: depthOf(fallbackNode), element: fallbackNode };
}
}
} catch (e) {}
}
}
return best;
}
function extractBest() {
// 본문 컨테이너를 한 번 찾으면 이후에는 전체 DOM을 다시 훑지 않는다.
if (cachedTarget && cachedTarget.isConnected) {
var cached = paragraphText(cachedTarget);
if (cached.text.length >= 80) {
return { text: cached.text, selector: 'cached-reader', paragraphs: cached.count, score: cached.text.length, element: cachedTarget };
}
} else {
cachedTarget = null;
}
var docs = [document];
try {
var frames = document.querySelectorAll('iframe');
for (var i = 0; i < frames.length; i++) {
try { if (frames[i].contentDocument) docs.push(frames[i].contentDocument); } catch (e) {}
}
} catch (e) {}
var best = { text: '', selector: '', paragraphs: 0, score: 0, element: null };
for (var d = 0; d < docs.length; d++) {
var result = inspectDocument(docs[d]);
if (result.score > best.score) best = result;
}
if (best.element && best.text.length >= 80) cachedTarget = best.element;
return best;
}
function finish(result) {
if (sent) return;
sent = true;
if (timer) clearInterval(timer);
if (window.__novelBodySent) return;
window.__novelBodySent = true;
try {
if (window.__netLog && !window.__netSent) {
window.__netSent = true;
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'netLog', log: window.__netLog, eb: { hooked: !!window.__ebHooked, expected: ebExpected, pending: window.__ebPending || 0, checks: checks, domTextLen: (result && result.text ? result.text.length : 0) } }));
}
} catch (e) {}
var text = result && result.text ? result.text : '';
if (text.length < 20) {
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'debug',
html: '[inertia-epub-style-extraction-failed]\\n' + JSON.stringify({
url: location.href,
expectedUrl: targetHref,
readyState: document.readyState,
bodyTextLength: document.body ? String(document.body.innerText || document.body.textContent || '').length : 0,
selector: result && result.selector || '',
paragraphs: result && result.paragraphs || 0,
textLength: text.length
}, null, 2)
}));
}
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'reader',
text: text.length >= 20 ? text : '본문을 불러오지 못했습니다.'
}));
}
var ebExpected = null;
// 페이지가 /_eb로 본문을 받아 교체하는 구조면, 그 응답이 오기 전의 DOM은 본문이 아닐 수 있어 기다린다.
function waitingForEb() {
if (!window.__ebHooked) return false;
if ((window.__ebPending || 0) > 0 && checks < 80) return true;
if (ebExpected === null) {
ebExpected = false;
try {
var dp = document.querySelector('script[data-page]');
var pr = dp ? (JSON.parse(dp.textContent).props || {}) : {};
ebExpected = !!pr.bodyTicket;
} catch (e) {}
}
return ebExpected && checks < 60;
}
timer = setInterval(function() {
if (window.__novelBodySent) { sent = true; clearInterval(timer); return; }
checks++;
if (waitingForEb()) return;
var result = extractBest();
var text = result.text || '';
if (text.length >= 80 && text === previousText) stableCount++;
else stableCount = 0;
previousText = text;
if (text.length >= 80 && stableCount >= 4) {
finish(result);
return;
}
if (checks >= 80) finish(result);
}, 120);
})(); true;`
// 북코 본문은 data-page props에 없고, 페이지의 bodyTicket으로 POST /_eb/{episode.id} 를 호출해 받는다.
// 요청에는 서명 p = KID + '.' + gJ(KEY, ticket) 이 필요하다. KID/KEY는 사이트 번들(app-*.js)의 VITE_BK_BODY_KID / VITE_BK_BODY_K 값이며,
// 사이트가 재빌드되어 값이 바뀌면 409가 오고, 이때 번들에서 새 값을 읽어 자동으로 갱신한다.
// false(기본): 실제 페이지를 웹뷰로 로드해 렌더링된 본문을 읽는다(makeFetchBodyInertiaJS).
// true: /_eb 를 직접 호출하는 빠른 경로. 서버가 본문을 오염시켜 보내는 문제가 있어 기본은 꺼 둔다.
const USE_INERTIA_FAST_BODY = false
// true: 북코 페이지가 스스로 보내는 /_eb 응답을 가로채 본문을 바로 읽는다(실패하면 기존 DOM 추출로 폴백).
const USE_EB_INTERCEPT = true
// 일괄 다운로드에서 화와 화 사이에 일부러 두는 간격(서버 부담 완화). 최소값 + 랜덤 지터.
const BATCH_GAP_MIN_MS = 600
const BATCH_GAP_JITTER_MS = 500
const batchGap = () => BATCH_GAP_MIN_MS + Math.floor(Math.random() * BATCH_GAP_JITTER_MS)
const BOOKKOR_DEFAULT_KID = '933d2d7f'
const BOOKKOR_DEFAULT_KEY = '0d517ad14f5b43f7192545ba1c48843c57707671961ac8d0469e5cd5ffd9d9a9'
const makeFetchBodyInertiaFastJS = (href: string, kid: string, key: string) => `(function() {
var KID = ${JSON.stringify(kid)};
var KEY = ${JSON.stringify(key)};
function rotl(e, t) { return ((e << t) | (e >>> (32 - t))) >>> 0; }
function mix(e) {
e = (e ^ (e >>> 16)) >>> 0; e = Math.imul(e, 2246822507) >>> 0;
e = (e ^ (e >>> 13)) >>> 0; e = Math.imul(e, 3266489909) >>> 0;
return (e ^ (e >>> 16)) >>> 0;
}
function hex8(e) { return (e >>> 0).toString(16).padStart(8, '0'); }
function gJ(key, ticket) {
var n = key + '|' + ticket, r = n.length;
var i = (2654435769 ^ r) >>> 0, a = 2246822507, o = 3266489909, s = 668265263;
for (var x = 0; x < 2; x++) {
for (var y = 0; y < r; y++) {
var t = n.charCodeAt(y) & 255;
i = Math.imul((i ^ t) >>> 0, 16777619) >>> 0;
a = Math.imul((rotl(a, 5) ^ t) >>> 0, 1540483477) >>> 0;
o = Math.imul((o + t + (i >>> 3)) >>> 0, 461845907) >>> 0;
s = Math.imul((rotl((s ^ a) >>> 0, 13) ^ t) >>> 0, 3432918353) >>> 0;
}
}
var c = mix((i ^ o) >>> 0), l = mix((a ^ s ^ c) >>> 0), u = mix((o ^ l) >>> 0), d = mix((s ^ i ^ u) >>> 0);
return hex8(c) + hex8(l) + hex8(u) + hex8(d);
}
function htmlToText(s) {
    var doc = new DOMParser().parseFromString(
        String(s || ''),
        'text/html'
    );

    var root = doc.body;

    // 불필요한 요소 제거
    var unwanted = root.querySelectorAll(
        'script, style, noscript, svg, canvas'
    );

    for (var i = unwanted.length - 1; i >= 0; i--) {
        unwanted[i].remove();
    }

    function walk(node) {
        if (!node) return '';

        // 텍스트 노드
        if (node.nodeType === 3) {
            return node.nodeValue || '';
        }

        if (node.nodeType !== 1 && node.nodeType !== 11) {
            return '';
        }

        var tag = node.nodeType === 1
            ? String(node.tagName).toUpperCase()
            : '';

        if (tag === 'BR') return '\\n';

        var result = '';

        for (
            var child = node.firstChild;
            child;
            child = child.nextSibling
        ) {
            result += walk(child);
        }

        if (/^(P|DIV|SECTION|ARTICLE|LI|BLOCKQUOTE|H[1-6])$/.test(tag)) {
            result += '\\n\\n';
        }

        return result;
    }

    return walk(root)
        .replace(/\\u00a0/g, ' ')
        .replace(/[ \\t]+\\n/g, '\\n')
        .replace(/\\n{3,}/g, '\\n\\n')
        .trim();
}
function bodyToText(b) {
if (!b) return '';
if (typeof b.html === 'string') return htmlToText(b.html);
if (typeof b.text === 'string') return b.text.trim();
return '';
}
function xsrf() {
var m = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/);
return m ? decodeURIComponent(m[1]) : '';
}
function fallback(reason, info) {
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'readerFallback', href: ${JSON.stringify(href)}, reason: reason, info: info || null }));
}
function postBody(epId, ticket, kid, key) {
var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json, text/plain, */*', 'X-Requested-With': 'XMLHttpRequest' };
var xs = xsrf();
if (xs) headers['X-XSRF-TOKEN'] = xs;
return fetch('/_eb/' + epId, { method: 'POST', credentials: 'same-origin', headers: headers, body: JSON.stringify({ t: ticket, p: kid + '.' + gJ(key, ticket) }) })
.then(function(r) { return r.text().then(function(t) { return { status: r.status, text: t }; }); });
}
function parseResult(res) {
var text = '';
try { text = bodyToText((JSON.parse(res.text) || {}).body); } catch (e) {}
return text;
}
function refreshKeys(html) {
var doc = new DOMParser().parseFromString(html, 'text/html');
var src = Array.from(doc.querySelectorAll('script[src]')).map(function(s) { return s.getAttribute('src'); })
.filter(function(u) { return u && u.indexOf('/build/') >= 0; })[0];
if (!src) return Promise.resolve(null);
return fetch(new URL(src, location.href).href).then(function(r) { return r.text(); }).then(function(t) {
var k = /VITE_BK_BODY_K:\`([0-9a-f]+)\`/.exec(t);
var id = /VITE_BK_BODY_KID:\`([^\`]+)\`/.exec(t);
return k && id ? { kid: id[1], k: k[1] } : null;
}).catch(function() { return null; });
}
fetch(${JSON.stringify(href)}, { headers: { 'Accept': 'text/html' }, credentials: 'same-origin' })
.then(function(r) { return r.text(); })
.then(function(html) {
var doc = new DOMParser().parseFromString(html, 'text/html');
var el = doc.querySelector('script[data-page]');
var props = null;
try { props = el ? JSON.parse(el.textContent).props : null; } catch (e) {}
var epId = props && props.episode && props.episode.id;
var ticket = props && props.bodyTicket;
var info = { href: ${JSON.stringify(href)}, propsKeys: props ? Object.keys(props).join(',') : '(no data-page)', episodeId: epId || null, hasTicket: !!ticket };
function done(text) {
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'reader', text: text }));
}
var inlineText = bodyToText(props && props.episode && props.episode.body);
if (inlineText.length >= 80) { done(inlineText); return; }
if (!epId || !ticket) { fallback('no-ticket', info); return; }
return postBody(epId, ticket, KID, KEY).then(function(res) {
var text = parseResult(res);
if (text.length >= 80) { done(text); return; }
info.status = res.status;
info.respPreview = res.text.slice(0, 200);
if (res.status !== 409 && res.status !== 419) { fallback('eb-short:' + text.length, info); return; }
return refreshKeys(html).then(function(nk) {
if (!nk || (nk.kid === KID && nk.k === KEY)) { info.keysChanged = false; fallback('eb-rejected', info); return; }
return postBody(epId, ticket, nk.kid, nk.k).then(function(res2) {
var text2 = parseResult(res2);
if (text2.length >= 80) {
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'bkKeys', kid: nk.kid, k: nk.k }));
done(text2);
return;
}
info.status2 = res2.status;
info.respPreview2 = res2.text.slice(0, 200);
fallback('eb-rejected-after-refresh', info);
});
});
});
})
.catch(function(e) { fallback(String(e && e.message || e), null); });
})(); true;`
const makeFetchNovelInfoInertiaJS = (slug: string, errorType: string = 'error') => `(function() {
fetch('/' + encodeURIComponent(${JSON.stringify(slug)}), { headers: { 'Accept': 'text/html' } })
.then(function(r) { return r.text(); })
.then(function(html) {
var el = new DOMParser().parseFromString(html, 'text/html').querySelector('script[data-page]');
var p = JSON.parse(el.textContent).props;
var c = p.comic;
var first = (p.episodes && p.episodes.data && p.episodes.data[0]) || {};
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'novelInfo',
data: {
id: ${JSON.stringify(slug)}, title: c.title || '', author: '',
genre: (c.tags || []).filter(function(t) { return t.type === 'genre'; }).map(function(t) { return t.name.ko; }).join(', '),
status: c.completed_at ? 'completed' : '',
episodeCount: first.sort || (p.episodes ? p.episodes.total : 0) || 0,
thumbnailUrl: c.thumbnail ? '/storage/' + c.thumbnail : '',
platform: '', paid: ''
}
}));
})
.catch(function(e) { window.ReactNativeWebView.postMessage(JSON.stringify({ type: '${errorType}', id: ${JSON.stringify(slug)}, message: String(e.message || e) })); });
})(); true;`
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
const THUMB_HELPER = `
function pickThumb(root) {
if (!root) return '';
function srcOf(i) {
var s = i.getAttribute('src') || i.getAttribute('data-src') || i.getAttribute('data-lazy-src') || '';
if (!s || s.indexOf('data:') === 0) {
var ss = i.getAttribute('srcset') || i.getAttribute('data-srcset') || '';
if (ss) s = ss.split(',')[0].trim().split(' ')[0];
}
return s || '';
}
var imgs = Array.from(root.querySelectorAll('img'));
var best = imgs.find(function(i) {
var s = srcOf(i);
return s.indexOf('board_uploads') !== -1 || s.indexOf('/storage/') !== -1 || s.indexOf('_thumb') !== -1 || s.indexOf('/thumbs/') !== -1;
}) || imgs.find(function(i) {
var s = srcOf(i);
return s && s.indexOf('data:') !== 0 && !/\\.svg(\\?|$)/i.test(s);
});
if (!best) return '';
var s = srcOf(best);
if (!s || s.indexOf('data:') === 0) return '';
if (s.indexOf('//') === 0) return 'https:' + s;
if (s.indexOf('http') !== 0) {
try { return new URL(s, location.origin).href; } catch (e) { return s; }
}
return s;
}
`
const NETWORK_DIAGNOSTICS = `
(function() {
try {
if (window.__netHooked) return;
window.__netHooked = true;
window.__netLog = [];
function skip(u) { return /\\.(png|jpe?g|gif|webp|svg|css|woff2?|ico|js)(\\?|$)/i.test(u || ''); }
function push(e) { if (window.__netLog.length < 60) window.__netLog.push(e); }
var of = window.fetch;
if (of) {
window.fetch = function(input, init) {
var url = typeof input === 'string' ? input : ((input && input.url) || '');
var method = (init && init.method) || (input && input.method) || 'GET';
var body = init && typeof init.body === 'string' ? init.body.slice(0, 200) : '';
var p = of.apply(this, arguments);
if (!skip(url)) {
p.then(function(r) {
try {
r.clone().text().then(function(t) {
push({ t: 'fetch', m: method, url: String(url).slice(0, 200), body: body, status: r.status, len: t.length, preview: t.slice(0, 80) });
});
} catch (e) {}
}).catch(function() {});
}
return p;
};
}
var oo = XMLHttpRequest.prototype.open;
var os = XMLHttpRequest.prototype.send;
XMLHttpRequest.prototype.open = function(m, u) { this.__m = m; this.__u = String(u); return oo.apply(this, arguments); };
XMLHttpRequest.prototype.send = function(b) {
var x = this;
x.addEventListener('load', function() {
if (skip(x.__u)) return;
var t = '';
try { t = typeof x.responseText === 'string' ? x.responseText : ''; } catch (e) {}
push({ t: 'xhr', m: x.__m, url: String(x.__u).slice(0, 200), body: typeof b === 'string' ? b.slice(0, 200) : '', status: x.status, len: t.length, preview: t.slice(0, 80) });
});
return os.apply(this, arguments);
};
} catch (e) {}
})(); true;
`
const EB_INTERCEPT_JS = `
(function() {
try {
if (window.__ebHooked) return;
window.__ebHooked = true;
function htmlToText(h) {
var doc = new DOMParser().parseFromString(String(h || ''), 'text/html');
var root = doc.body;
if (!root) return '';
var unwanted = root.querySelectorAll('script, style, noscript, svg, canvas');
for (var i = unwanted.length - 1; i >= 0; i--) unwanted[i].remove();
function walk(node) {
if (!node) return '';
if (node.nodeType === 3) return node.nodeValue || '';
if (node.nodeType !== 1 && node.nodeType !== 11) return '';
var tag = node.nodeType === 1 ? String(node.tagName).toUpperCase() : '';
if (tag === 'BR') return '\\n';
var out = '';
for (var c = node.firstChild; c; c = c.nextSibling) out += walk(c);
if (/^(P|DIV|SECTION|ARTICLE|LI|BLOCKQUOTE|H[1-6])$/.test(tag)) out += '\\n\\n';
return out;
}
return walk(root).replace(/\\u00a0/g, ' ').replace(/[ \\t]+\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').trim();
}
function bodyToText(b) {
if (!b) return '';
if (typeof b.html === 'string') return htmlToText(b.html);
if (typeof b.text === 'string') return b.text.trim();
return '';
}
function deliver(raw) {
try {
if (window.__novelBodySent) return;
var text = bodyToText((JSON.parse(raw) || {}).body);
if (text.length < 80) return;
window.__novelBodySent = true;
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'reader', text: text, viaEb: true, url: location.href }));
} catch (e) {}
}
function isEb(u) { return /\\/_eb\\/\\d+/.test(String(u || '')); }
var of = window.fetch;
if (of) {
window.fetch = function(input, init) {
var url = typeof input === 'string' ? input : ((input && input.url) || '');
var p = of.apply(this, arguments);
if (isEb(url)) {
window.__ebPending = (window.__ebPending || 0) + 1;
var dec = function() { window.__ebPending = Math.max(0, (window.__ebPending || 1) - 1); };
p.then(function(r) {
if (r.status !== 200) { dec(); return; }
r.clone().text().then(function(t) { dec(); deliver(t); }).catch(dec);
}).catch(dec);
}
return p;
};
}
var oo = XMLHttpRequest.prototype.open;
var os = XMLHttpRequest.prototype.send;
XMLHttpRequest.prototype.open = function(m, u) { this.__ebU = String(u); return oo.apply(this, arguments); };
XMLHttpRequest.prototype.send = function(b) {
var x = this;
if (isEb(x.__ebU)) {
window.__ebPending = (window.__ebPending || 0) + 1;
x.addEventListener('loadend', function() { window.__ebPending = Math.max(0, (window.__ebPending || 1) - 1); });
x.addEventListener('load', function() {
if (x.status !== 200) return;
var t = '';
try { t = typeof x.responseText === 'string' ? x.responseText : ''; } catch (e) {}
deliver(t);
});
}
return os.apply(this, arguments);
};
} catch (e) {}
})(); true;
`
const INJECTED_BEFORE_CONTENT = (enableNetworkLogging: boolean, enableEbIntercept: boolean = false) => `

(function() {
try {
window.__novelExtractorPassive = true;
window.__novelCapturedShadowRoots = window.__novelCapturedShadowRoots || [];
var originalAttachShadow = Element.prototype.attachShadow;
if (!Element.prototype.__novelAttachShadowPatched) {
Element.prototype.attachShadow = function(init) {
var root = originalAttachShadow.call(this, init);
try {
window.__novelCapturedShadowRoots.push({ host: this, root: root, mode: init && init.mode ? init.mode : 'open' });
} catch (e) {}
return root;
};
Element.prototype.__novelAttachShadowPatched = true;
}
function collectOpenRoots(node) {
if (!node || !node.querySelectorAll) return;
var all = node.querySelectorAll('*');
for (var i = 0; i < all.length; i++) {
try {
if (all[i].shadowRoot) {
var exists = window.__novelCapturedShadowRoots.some(function(x) { return x.root === all[i].shadowRoot; });
if (!exists) window.__novelCapturedShadowRoots.push({ host: all[i], root: all[i].shadowRoot, mode: 'open' });
}
} catch (e) {}
}
}
collectOpenRoots(document);
} catch (e) {}
})();
${enableEbIntercept ? EB_INTERCEPT_JS : ''}
${enableNetworkLogging ? NETWORK_DIAGNOSTICS : ''}
true;
`
const EXTRACT_OPENED_SHADOW_JS = `
(function() {
// 같은 페이지에 중복 주입되면 이전 인스턴스를 먼저 정리한다(타이머/Observer 누수 방지).
if (window.__novelExtractorDispose) { try { window.__novelExtractorDispose(); } catch (e) {} }
var maxWaitMs = 10000;
var minLength = 100;
var settleMs = 250;
var pollMs = 600;
var startedAt = Date.now();
var sent = false;
var scanning = false;
var scanQueued = false;
var apiStarted = false;
var checkCount = 0;
var timer = null;
var timeoutTimer = null;
var settleTimer = null;
var mutationObserver = null;
var observedRoots = [];
var lastText = '';
var lastChangeAt = 0;
function cleanup() {
if (timer) { clearInterval(timer); timer = null; }
if (timeoutTimer) { clearTimeout(timeoutTimer); timeoutTimer = null; }
if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
if (mutationObserver) { try { mutationObserver.disconnect(); } catch (e) {} mutationObserver = null; }
}
window.__novelExtractorDispose = function() { sent = true; cleanup(); };
if (window.__novelReaderSentUrl === location.href) { sent = true; return; }
function cleanText(text) {
return (text || '').replace(/\\u00a0/g, ' ').replace(/[ \\t]+\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').trim();
}
function hasReaderContext() {
if (document.querySelector('#novel_content, article.novel-viewer, .novel-epub-rendered')) return true;
var capturedRoots = window.__novelCapturedShadowRoots || [];
for (var i = 0; i < capturedRoots.length; i++) {
var entry = capturedRoots[i];
var root = entry && entry.root ? entry.root : entry;
var host = entry && entry.host ? entry.host : null;
if (root && root.querySelector && root.querySelector('.novel-epub-rendered')) return true;
if (host && host.closest && host.closest('article.novel-viewer')) return true;
}
return false;
}
function walkText(node) {
if (!node) return '';
if (node.nodeType === 3) return node.nodeValue || '';
if (node.nodeType !== 1 && node.nodeType !== 11) return '';
var tag = node.nodeType === 1 ? String(node.tagName || '').toUpperCase() : '';
if (tag === 'BR') return '\\n';
var out = '';
for (var c = node.firstChild; c; c = c.nextSibling) out += walkText(c);
if (/^(P|DIV|SECTION|ARTICLE|LI|BLOCKQUOTE|H[1-6])$/.test(tag)) out += '\\n';
return out;
}
function extractRenderedText(rendered) {
if (!rendered) return '';
var clone = rendered.cloneNode(true);
var unwanted = clone.querySelectorAll('.cover-wrapper, .cover-text, img, script, style, button, [role="button"]');
for (var u = unwanted.length - 1; u >= 0; u--) {
if (unwanted[u] && unwanted[u].parentNode) unwanted[u].parentNode.removeChild(unwanted[u]);
}
// 문서에 붙지 않은 clone의 innerText는 textContent처럼 동작해 <br>/문단 줄바꿈이 사라질 수 있으므로 walk를 먼저 쓴다.
var walked = cleanText(walkText(clone));
if (walked.length > 0) return walked;
try { return cleanText(clone.innerText || ''); } catch (e) { return ''; }
}
function sendReader(text) {
if (sent) return;
sent = true;
cleanup();
if (window.__novelReaderSentUrl === location.href) return;
if (text && text.trim().length > 100) window.__novelReaderSentUrl = location.href;
if (!text || text.trim().length <= 10) {
var captured = window.__novelCapturedShadowRoots || [];
var rootInfo = captured.map(function(entry, index) {
var root = entry && entry.root ? entry.root : entry;
var host = entry && entry.host ? entry.host : null;
var ps = root && root.querySelectorAll ? root.querySelectorAll('p') : [];
return {
index: index,
mode: entry && entry.mode ? entry.mode : 'unknown',
host: host ? (host.tagName + (host.className ? '.' + String(host.className).replace(/\\s+/g, '.') : '') + (host.getAttribute('style') ? '[' + host.getAttribute('style') + ']' : '')) : null,
paragraphCount: ps.length,
textLength: root ? String(root.textContent || '').length : 0
};
});
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'debug',
html: JSON.stringify({
stage: 'reader-extraction-failed',
url: location.href,
readyState: document.readyState,
bodyTextLength: (document.body && (document.body.innerText || document.body.textContent) || '').length,
capturedShadowRootCount: captured.length,
roots: rootInfo,
checkCount: checkCount,
attachShadowPatched: !!Element.prototype.__novelAttachShadowPatched
}, null, 2)
}));
}
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'reader',
text: text && text.trim().length > 10 ? text.trim() : '본문을 불러오지 못했습니다.'
}));
}
function observeCapturedRoots() {
if (!mutationObserver) return;
var captured = window.__novelCapturedShadowRoots || [];
for (var i = 0; i < captured.length; i++) {
var entry = captured[i];
var root = entry && entry.root ? entry.root : entry;
if (!root || !root.querySelectorAll) continue;
if (observedRoots.indexOf(root) !== -1) continue;
var host = entry && entry.host ? entry.host : null;
if (host && !(host.closest && host.closest('article.novel-viewer')) && !(root.querySelector && root.querySelector('.novel-epub-rendered'))) continue;
try {
mutationObserver.observe(root, { childList: true, subtree: true, characterData: true });
observedRoots.push(root);
} catch (e) {}
}
}
function getBestText() {
if (typeof window.__novelTTSText === 'string') {
var ttsText = cleanText(window.__novelTTSText);
if (ttsText.length > minLength) return ttsText;
}
var content = document.querySelector('#novel_content, .novel-epub-rendered');
if (content) {
var domText = cleanText(content.innerText || content.textContent);
if (domText.length > minLength) return domText;
}
var captured = window.__novelCapturedShadowRoots || [];
var bestText = '';
for (var r = 0; r < captured.length; r++) {
var entry = captured[r];
var root = entry && entry.root ? entry.root : entry;
if (!root || !root.querySelectorAll) continue;
var host = entry && entry.host ? entry.host : null;
if (host && !(host.matches && host.matches('article.novel-viewer div[style*="--novel-font-size"]'))) {
if (!(host.closest && host.closest('article.novel-viewer'))) continue;
}
var paragraphs = root.querySelectorAll('p');
var lines = [];
for (var p = 0; p < paragraphs.length; p++) {
var line = cleanText(paragraphs[p].innerText || paragraphs[p].textContent || '');
if (line) lines.push(line);
}
var candidate = cleanText(lines.join('\\n'));
// 뉴토끼는 회차에 따라 p 문단 또는 i.icon.ion-ios-arrow-up 안에 본문을 넣는다.
// 두 구조가 함께 존재할 수 있으므로 각각 추출한 뒤 더 긴 결과를 사용한다.
var rendered = root.querySelector('.novel-epub-rendered');
if (rendered) {
var renderedText = extractRenderedText(rendered);
if (renderedText.length > candidate.length) candidate = renderedText;
var textElements = rendered.querySelectorAll('i.icon.ion-ios-arrow-up');
for (var t = 0; t < textElements.length; t++) {
var elementText = cleanText(textElements[t].innerText || '');
if (elementText.length > candidate.length) candidate = elementText;
}
}
if (candidate.length > bestText.length) bestText = candidate;
}
return bestText;
}
function scanForReader() {
if (sent || scanning) return;
scanning = true;
checkCount++;
try {
if (hasReaderContext()) {
observeCapturedRoots();
var text = getBestText();
if (text.length > minLength) {
var now = Date.now();
if (text !== lastText) {
// 아직 렌더링 중일 수 있으니 값이 바뀔 때마다 안정화 타이머를 다시 건다.
lastText = text;
lastChangeAt = now;
if (settleTimer) clearTimeout(settleTimer);
settleTimer = setTimeout(scheduleScan, settleMs + 30);
} else if (now - lastChangeAt >= settleMs) {
scanning = false;
sendReader(text);
return;
}
} else if (!apiStarted && Date.now() - startedAt >= 600 && typeof fetchNovelTextViaApi === 'function') {
apiStarted = true;
fetchNovelTextViaApi()
.then(function(resText) {
if (resText && resText.length > minLength) sendReader(resText);
})
.catch(function(e) {});
}
}
} catch (e) {}
scanning = false;
}
function scheduleScan() {
if (sent || scanQueued) return;
scanQueued = true;
setTimeout(function() {
scanQueued = false;
scanForReader();
}, 50);
}
if (typeof MutationObserver !== 'undefined') {
try {
mutationObserver = new MutationObserver(function() {
observeCapturedRoots();
scheduleScan();
});
if (document.documentElement) {
// 문서 전체는 childList만 본다(characterData는 광고/카운터 노이즈가 많다).
mutationObserver.observe(document.documentElement, { childList: true, subtree: true });
}
observeCapturedRoots();
} catch (e) { mutationObserver = null; }
}
// 폴링은 Observer가 놓친 경우를 위한 안전망으로만 쓴다.
timer = setInterval(scanForReader, pollMs);
// 타임아웃은 스캔 주기와 무관하게 정확히 동작시킨다.
timeoutTimer = setTimeout(function() {
if (sent) return;
var finalText = lastText;
if (finalText.length <= minLength && hasReaderContext()) {
try { finalText = getBestText(); } catch (e) {}
}
sendReader(finalText);
}, maxWaitMs);
scanForReader();
})();
true;
`;
const READER_DIAGNOSTIC_JS = `
(function() {
try {
var roots = window.__novelCapturedShadowRoots || [];
var host = document.querySelector('article.novel-viewer div[style*="--novel-font-size"]');
var readerContent = document.querySelector('#novel_content, article.novel-viewer, .novel-epub-rendered');
var hasReaderContext = !!readerContent;
if (!hasReaderContext) {
for (var contextIndex = 0; contextIndex < roots.length; contextIndex++) {
var contextEntry = roots[contextIndex];
var contextRoot = contextEntry && contextEntry.root ? contextEntry.root : contextEntry;
var contextHost = contextEntry && contextEntry.host ? contextEntry.host : null;
if ((contextRoot && contextRoot.querySelector && contextRoot.querySelector('.novel-epub-rendered')) ||
(contextHost && contextHost.closest && contextHost.closest('article.novel-viewer'))) {
hasReaderContext = true;
break;
}
}
}
if (!hasReaderContext) return true;
function cleanText(text) {
return (text || '').replace(/\\u00a0/g, ' ').replace(/[ \\t]+\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').trim();
}
function extractRenderedText(rendered) {
if (!rendered) return '';
var clone = rendered.cloneNode(true);
var unwanted = clone.querySelectorAll('.cover-wrapper, .cover-text, img, script, style, button, [role="button"]');
for (var u = unwanted.length - 1; u >= 0; u--) {
if (unwanted[u] && unwanted[u].parentNode) unwanted[u].parentNode.removeChild(unwanted[u]);
}
var visibleText = '';
try { visibleText = cleanText(clone.innerText || ''); } catch (e) {}
if (visibleText.length > 0) return visibleText;
function walk(node) {
if (!node) return '';
if (node.nodeType === 3) return node.nodeValue || '';
if (node.nodeType !== 1 && node.nodeType !== 11) return '';
var tag = node.nodeType === 1 ? String(node.tagName || '').toUpperCase() : '';
if (tag === 'BR') return '\\n';
var out = '';
for (var c = node.firstChild; c; c = c.nextSibling) out += walk(c);
if (/^(P|DIV|SECTION|ARTICLE|LI|BLOCKQUOTE|H[1-6])$/.test(tag)) out += '\\n';
return out;
}
return cleanText(walk(clone));
}
var info = [];
var bestText = '';
roots.forEach(function(entry, index) {
var root = entry && entry.root ? entry.root : entry;
var h = entry && entry.host ? entry.host : null;
var ps = root && root.querySelectorAll ? root.querySelectorAll('p') : [];
var lines = [];
for (var i = 0; i < ps.length; i++) {
var line = cleanText(ps[i].innerText || ps[i].textContent || '');
if (line) lines.push(line);
}
var candidate = cleanText(lines.join('\\n\\n'));
var rendered = root && root.querySelector ? root.querySelector('.novel-epub-rendered') : null;
var renderedTextLength = 0;
var iconTextLength = 0;
if (rendered) {
var renderedText = extractRenderedText(rendered);
renderedTextLength = renderedText.length;
if (renderedText.length > candidate.length) candidate = renderedText;
var textElements = rendered.querySelectorAll('i.icon.ion-ios-arrow-up');
for (var t = 0; t < textElements.length; t++) {
var elementText = cleanText(textElements[t].innerText || '');
if (elementText.length > iconTextLength) iconTextLength = elementText.length;
if (elementText.length > candidate.length) candidate = elementText;
}
}
if (candidate.length > bestText.length) bestText = candidate;
info.push({
index: index,
mode: entry && entry.mode ? entry.mode : 'unknown',
hostTag: h ? h.tagName : null,
hostStyle: h && h.getAttribute ? h.getAttribute('style') : null,
paragraphCount: ps.length,
iconTextLength: iconTextLength,
renderedTextLength: renderedTextLength,
textLength: root ? String(root.textContent || '').length : 0,
extractedTextLength: candidate.length
});
});
if (bestText.length > 100 && window.__novelReaderSentUrl !== location.href) {
window.__novelReaderSentUrl = location.href;
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'reader', text: bestText }));
return true;
}
if (window.__novelReaderSentUrl !== location.href && bestText.length <= 100) {
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'debug',
html: JSON.stringify({
stage: 'load-end-extraction-failed',
url: location.href,
readyState: document.readyState,
bridgeAvailable: !!(window.ReactNativeWebView && window.ReactNativeWebView.postMessage),
bodyTextLength: document.body ? String(document.body.innerText || document.body.textContent || '').length : 0,
viewerHostFound: !!host,
viewerHostHasOpenShadowRoot: !!(host && host.shadowRoot),
capturedShadowRootCount: roots.length,
extractedTextLength: bestText.length,
roots: info,
attachShadowPatched: !!Element.prototype.__novelAttachShadowPatched
}, null, 2)
}));
}
} catch (e) {
try {
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'debug',
html: JSON.stringify({ stage: 'diagnostic-exception', message: String(e), url: location.href })
}));
} catch (_) {}
}
})();
true;
`;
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
return `(function() {
${THUMB_HELPER}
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
thumbnailUrl: pickThumb(li),
platform: platform,
paid: paidType
};
}).filter(n => n.id && n.title);
var total = parseInt(doc.querySelector('[data-total]')?.getAttribute('data-total') || '0');
var hasMore = items.length >= 20;
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'novels',
data: { novels: items, total: total },
page: ${page},
status: '${status}',
hasMore: hasMore
}));
})
.catch(e => {
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message }));
});
})(); true;`
}
const makeFetchEpisodesJS = (novelId: string) => `(function() {
${THUMB_HELPER}
function parseItem(li) {
var epNum = li.getAttribute('data-ep') || '';
var epId = li.getAttribute('data-episode-id') || '';
var a = li.querySelector('a.novel-ep-link');
var href = a ? a.getAttribute('href') : ('/novel/${novelId}/' + epId);
var gate = a ? a.getAttribute('data-novel-episode-gate') : null;
var costEl = li.querySelector('.ne-unlock-num');
var cost = costEl ? (parseInt(costEl.innerText, 10) || 0) : 0;
var paidType = !gate ? 'free' : (cost > 0 ? 'paid' : 'partial');
return {
id: epId,
href: href,
num: epNum,
title: li.querySelector('.ne-title')?.innerText.trim() || '',
date: li.querySelector('.ne-date')?.innerText.trim() || '',
paid: paidType,
platform: ''
};
}
fetch('/novel/${novelId}')
.then(r => r.text())
.then(html => {
var parser = new DOMParser();
var doc = parser.parseFromString(html, 'text/html');
var info = {
description: doc.querySelector('.nd-desc')?.innerText.trim() || '줄거리 정보가 없습니다.',
thumbnail: pickThumb(doc.querySelector('.nd-summary, .hero-v2-cover')),
tags: Array.from(doc.querySelectorAll('.hero-v2-tag')).map(a => a.innerText.trim()).join(' ')
};
var items = Array.from(doc.querySelectorAll('ul.novel-eps li.novel-ep-row[data-episode-id]')).map(parseItem);
var hasOlder = Array.from(doc.querySelectorAll('button')).some(function(b) {
return (b.innerText || '').indexOf('이전 회차') !== -1;
});
var cursor = null;
if (items.length > 0) {
var last = items[items.length - 1];
cursor = last.num + ':' + last.id;
}
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'episodes',
data: { info: info, items: items, hasOlder: hasOlder, cursor: cursor }
}));
})
.catch(e => {
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message }));
});
})(); true;`
const makeFetchOlderEpisodesJS = (novelId: string, cursor: string) => `(function() {
fetch('/api/novel/${novelId}/episodes/window?direction=older&cursor=' + encodeURIComponent('${cursor}'), {
headers: { 'Accept': 'application/json' }
})
.then(r => r.json())
.then(json => {
var items = (json.items || []).map(function(it) {
var paidType = (!it.gateMode || it.gateMode === 'none')
? 'free'
: ((it.cost || 0) > 0 ? 'paid' : 'partial');
return {
id: String(it.id),
href: '/novel/${novelId}/' + it.id,
num: String(it.number),
title: it.title || it.episodeLabel || '',
date: it.publishedAtLabel || '',
paid: paidType,
platform: ''
};
});
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'episodesOlder',
data: {
items: items,
hasOlder: !!json.hasOlder,
cursor: json.olderCursor || null
}
}));
})
.catch(e => {
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message }));
});
})(); true;`
const makeFetchNovelInfoJS = (novelId: string, errorType: string = 'error') => `(function() {
${THUMB_HELPER}
fetch('/novel/${novelId}')
.then(r => r.text())
.then(html => {
var parser = new DOMParser();
var doc = parser.parseFromString(html, 'text/html');
var badge = doc.querySelector('[class*="paid-badge--"]');
var paidType = '';
if (badge) {
var cn = badge.getAttribute('class') || '';
if (cn.indexOf('paid-badge--free') !== -1) paidType = 'free';
else if (cn.indexOf('paid-badge--partial') !== -1) paidType = 'partial';
else if (cn.indexOf('paid-badge--paid') !== -1) paidType = 'paid';
}
var isDone = !!doc.querySelector('.nv-badge--done, .hero-v2-status--done, .nd-status--done');
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'novelInfo',
data: {
id: '${novelId}',
title: doc.querySelector('.nd-title, .hero-v2-title')?.innerText.trim() || '',
author: doc.querySelector('.nd-author, .hero-v2-author')?.innerText.trim() || '',
genre: doc.querySelector('.nd-genre, .hero-v2-genre')?.innerText.trim() || '',
status: isDone ? 'completed' : '',
episodeCount: doc.querySelectorAll('ul.novel-eps li[data-ep]').length,
thumbnailUrl: pickThumb(doc.querySelector('.nd-summary, .hero-v2-cover')),
platform: '',
paid: paidType
}
}));
})
.catch(e => {
window.ReactNativeWebView.postMessage(JSON.stringify({ type: '${errorType}', id: '${novelId}', message: e.message }));
});
})(); true;`
const makeFetchAuthorSearchJS = (author: string, page: number) => {
const exactUrl = `/search?q=${encodeURIComponent(author)}&kind=novel&field=author&match=exact&page=${page}`
const fallbackUrl = `/search?q=${encodeURIComponent(author)}&kind=novel&page=${page}`
const authorLiteral = JSON.stringify(author)
return `(function() {
${THUMB_HELPER}
var parser = new DOMParser();
function parseList(doc, exactFlag) {
return Array.from(doc.querySelectorAll('a.card[href^="/novel/"]')).map(function(a) {
var href = a.getAttribute('href') || '';
var id = href.replace('/novel/', '').split('/')[0].split('?')[0];
var thumb = a.querySelector('.thumb');
var isDone = false;
if (thumb) {
var badges = Array.from(thumb.querySelectorAll('.badge'));
isDone = badges.some(function(b) { return (b.textContent || '').indexOf('완결') !== -1; });
}
var badgeEl = a.querySelector('[class*="paid-badge--"]');
var paidType = '';
if (badgeEl) {
var cn = badgeEl.getAttribute('class') || '';
if (cn.indexOf('paid-badge--free') !== -1) paidType = 'free';
else if (cn.indexOf('paid-badge--partial') !== -1) paidType = 'partial';
else if (cn.indexOf('paid-badge--paid') !== -1) paidType = 'paid';
}
var img = a.querySelector('img.search-thumb-img, img');
var subject = (a.querySelector('.info .subject')?.textContent || img?.getAttribute('alt') || '').trim();
var genre = (a.querySelector('.info .genre')?.textContent || '').trim();
var epText = (a.querySelector('.info .ep')?.textContent || '').trim();
var epCount = parseInt((epText || '').replace(/[^0-9]/g, '')) || 0;
return {
id: id,
title: subject,
author: exactFlag ? ${authorLiteral} : '',
status: isDone ? 'completed' : '',
episodeCount: epCount,
genre: genre,
thumbnailUrl: pickThumb(a),
platform: '',
paid: paidType
};
}).filter(function(n) { return n.id && n.title; });
}
function sendResult(items, exact) {
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'novels',
data: { novels: items, total: items.length },
page: ${page},
status: 'author-search',
exact: exact,
hasMore: items.length >= 20
}));
}
fetch('${exactUrl}', { headers: { 'Accept': 'text/html' } })
.then(r => r.text())
.then(function(html) {
var doc = parser.parseFromString(html, 'text/html');
var items = parseList(doc, true);
if (items.length > 0) { sendResult(items, true); return; }
return fetch('${fallbackUrl}', { headers: { 'Accept': 'text/html' } })
.then(function(r2) { return r2.text(); })
.then(function(html2) {
var doc2 = parser.parseFromString(html2, 'text/html');
var items2 = parseList(doc2, false);
if (items2.length > 0) { sendResult(items2, false); return; }
var raw = html2 || html || '';
var bodyIdx = raw.indexOf('<body');
var body = bodyIdx >= 0 ? raw.slice(bodyIdx) : raw;
var markers = ['a class="card', 'href="/novel/', 'card-grid', 'search-results-grid'];
var foundMarker = null;
var markerIdx = -1;
for (var mi = 0; mi < markers.length; mi++) {
var idx = body.indexOf(markers[mi]);
if (idx >= 0) { foundMarker = markers[mi]; markerIdx = idx; break; }
}
var snippet;
if (markerIdx >= 0) {
var s = Math.max(0, markerIdx - 800);
snippet = body.slice(s, s + 4000);
} else {
snippet = body.slice(0, 4000);
}
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'debug',
html: '[author-search]\\nexactUrl=${exactUrl}\\nfallbackUrl=${fallbackUrl}\\nrawLength=' + raw.length + ' bodyLength=' + body.length + ' foundMarker=' + foundMarker + '\\n\\n--- body snippet ---\\n' + snippet
}));
sendResult([], false);
});
})
.catch(function(e) {
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: e.message }));
});
})(); true;`
}
const MAX_TEXT_CHUNK_LEN = 3000
const splitTextForRender = (text: string): string[] => {
if (!text) return []
const paragraphs = text.split(/\n{2,}/)
const chunks: string[] = []
paragraphs.forEach(p => {
if (p.length <= MAX_TEXT_CHUNK_LEN) {
chunks.push(p)
} else {
for (let i = 0; i < p.length; i += MAX_TEXT_CHUNK_LEN) {
chunks.push(p.slice(i, i + MAX_TEXT_CHUNK_LEN))
}
}
})
return chunks
}
const nativeFailedHosts = new Set<string>()
const hostOf = (u: string) => { const m = /^https?:\/\/([^\/?#]+)/i.exec(u || ''); return m ? m[1] : '' }
const WebThumb = ({ uri, baseDomain, ua, style }: { uri: string; baseDomain: string; ua: string; style: any }) => {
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
const Thumb = ({ uri, baseDomain, ua, style }: { uri: string; baseDomain: string; ua: string; style: any }) => {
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

export default function App() {
const webviewRef = useRef<any>(null)
const readerWebviewRef = useRef<any>(null)
const readerScrollRef = useRef<any>(null)
const readingPositionSaveTimerRef = useRef<any>(null)
const [step, setStep] = useState<'auth' | 'list' | 'loading' | 'episodes' | 'reader'>('auth')
const [showChallenge, setShowChallenge] = useState(false)
const [novels, setNovels] = useState<Novel[]>([])
const [page, setPage] = useState(1)
const [hasMore, setHasMore] = useState(true)
const [novelStatus, setNovelStatus] = useState('favorites')
const [novelSort, setNovelSort] = useState('')
const [genreStates, setGenreStates] = useState<Record<string, FilterState>>({})
const [platformStates, setPlatformStates] = useState<Record<string, FilterState>>({})
const [tagStates, setTagStates] = useState<Record<string, FilterState>>({})
const [filterModalTab, setFilterModalTab] = useState<'genres' | 'platforms' | 'tags'>('genres')
const [searchQuery, setSearchQuery] = useState('')
const [appliedSearchQuery, setAppliedSearchQuery] = useState('')
const [isAuthorSearchMode, setIsAuthorSearchMode] = useState(false)
const [authorSearchName, setAuthorSearchName] = useState('')
const [authorSearchExact, setAuthorSearchExact] = useState(true)
const [showGenreModal, setShowGenreModal] = useState(false)
const [showSettingsModal, setShowSettingsModal] = useState(false)
const [isDarkMode, setIsDarkMode] = useState(false)
const [debugMode, setDebugMode] = useState(false)
const [sites, setSites] = useState<Site[]>(DEFAULT_SITES)
const [activeSiteId, setActiveSiteId] = useState('main')
const [inputDomain, setInputDomain] = useState('')
const [newSiteName, setNewSiteName] = useState('')
const [newSiteUrl, setNewSiteUrl] = useState('')
const [newSiteParser, setNewSiteParser] = useState<'ntk' | 'inertia'>('inertia')
const activeSite = sites.find(x => x.id === activeSiteId) || sites[0]
const baseDomain = activeSite.url
const isInertia = activeSite.parser === 'inertia'
const sk = (key: string, siteId: string = activeSiteId) => siteId === 'main' ? key : `${key}__${siteId}`
const dlRoot = (siteId: string = activeSiteId) =>
`${FileSystem.documentDirectory}downloads${siteId === 'main' ? '' : '_' + siteId}/`
useEffect(() => { setInputDomain(activeSite.url) }, [activeSite.url])
const [isMoreLoading, setIsMoreLoading] = useState(false)
const [selectedNovel, setSelectedNovel] = useState<Novel | null>(null)
const [episodes, setEpisodes] = useState<Episode[]>([])
const [episodesCursor, setEpisodesCursor] = useState<string | null>(null)
const [hasOlderEpisodes, setHasOlderEpisodes] = useState(false)
const [isLoadingOlderEpisodes, setIsLoadingOlderEpisodes] = useState(false)
const [novelDetail, setNovelDetail] = useState<NovelDetail | null>(null)
const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null)
const [readerText, setReaderText] = useState('')
const [readerChapters, setReaderChapters] = useState<{episode: Episode, text: string}[]>([])
const [isLoadingNextChapter, setIsLoadingNextChapter] = useState(false)
const loadingNextChapterRef = useRef(false)
const appendEpisodeRef = useRef<Episode | null>(null)
const pendingFavoriteRef = useRef<{ id: string, title: string } | null>(null)
const [readHistory, setReadHistory] = useState<Record<string, Episode>>({})
const [readEpisodes, setReadEpisodes] = useState<Record<string, boolean>>({})
const [favorites, setFavorites] = useState<Novel[]>([])
const fetchedRef = useRef(false)
const [clearCacheKey, setClearCacheKey] = useState(0)
const favRefreshQueueRef = useRef<string[]>([])
const favRefreshCurrentRef = useRef<string | null>(null)
const favRefreshTimerRef = useRef<any>(null)
const favRefreshDoneRef = useRef(0)
const favRefreshTotalRef = useRef(0)
const autoFavRefreshedRef = useRef(false)
const [favRefreshProgress, setFavRefreshProgress] = useState<{ done: number, total: number } | null>(null)
const readerUrlRef = useRef<string>('')
const bodyDbgShownRef = useRef(false)
const bodyDbgInfoRef = useRef<any>(null)
const bkKeysRef = useRef({ kid: BOOKKOR_DEFAULT_KID, k: BOOKKOR_DEFAULT_KEY })
const [showReaderUI, setShowReaderUI] = useState(true)
const [contentHeight, setContentHeight] = useState(0)
const [scrollViewHeight, setScrollViewHeight] = useState(0)
const [scrollProgress, setScrollProgress] = useState(0)
const isSliderMoving = useRef(false)
const [readerFontSize, setReaderFontSize] = useState(17)
const [viewMode, setViewMode] = useState<'list' | 'thumbnail'>('list')
const [favSort, setFavSort] = useState<'added' | 'title' | 'unread'>('added')
const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({})
const [showEpMenu, setShowEpMenu] = useState(false)
const [isRefreshing, setIsRefreshing] = useState(false)
const [debugText, setDebugText] = useState('')
const [showDebugModal, setShowDebugModal] = useState(false)
const listScrollRef = useRef<FlatList>(null)
const savedScrollOffset = useRef(0)
const [showWebViewReader, setShowWebViewReader] = useState(false)
const [webViewReaderUrl, setWebViewReaderUrl] = useState('')
const [webViewReaderTitle, setWebViewReaderTitle] = useState('')
const [downloadEnabled, setDownloadEnabled] = useState<Record<string, boolean>>({})
const [downloadedNovels, setDownloadedNovels] = useState<Record<string, { novel: Novel, episodes: Record<string, Episode & { fileName: string, savedAt: number }> }>>({})
const downloadKey = (novelId: string, siteId: string = activeSiteId) => `${siteId}::${novelId}`
const getDownloadedEntry = (novelId: string, siteId: string = activeSiteId) => downloadedNovels[downloadKey(novelId, siteId)]
const persistDownloadedNovels = (updated: Record<string, { novel: Novel, episodes: Record<string, Episode & { fileName: string, savedAt: number }> }>, siteId: string) => {
const siteData: Record<string, any> = {}
Object.values(updated).forEach(entry => {
const entrySiteId = entry.novel.sourceSiteId || 'main'
if (entrySiteId === siteId) siteData[entry.novel.id] = entry
})
AsyncStorage.setItem(sk('downloadedNovelsMeta', siteId), JSON.stringify(siteData)).catch(e => console.log(e))
}
const persistDownloadEnabled = (updated: Record<string, boolean>, siteId: string) => {
const siteData: Record<string, boolean> = {}
const prefix = `${siteId}::`
Object.entries(updated).forEach(([key, enabled]) => {
if (key.startsWith(prefix)) siteData[key.slice(prefix.length)] = enabled
})
AsyncStorage.setItem(sk('novelDownloadEnabled', siteId), JSON.stringify(siteData)).catch(e => console.log(e))
}
const [readerLoadFailed, setReaderLoadFailed] = useState(false)
const [isZipping, setIsZipping] = useState(false)
const [isOfflineMode, setIsOfflineMode] = useState(false)
const [downloadOnlyEpisode, setDownloadOnlyEpisode] = useState<Episode | null>(null)
const [batchProgress, setBatchProgress] = useState<{ done: number, total: number } | null>(null)
const [showCaptchaWebView, setShowCaptchaWebView] = useState(false)
const [captchaPendingEpisode, setCaptchaPendingEpisode] = useState<Episode | null>(null)
const downloadOnlyEpisodeRef = useRef<Episode | null>(null)
const downloadInProgressRef = useRef(false)
const downloadQueueRef = useRef<Episode[]>([])
const isBatchActiveRef = useRef(false)
const batchDoneRef = useRef(0)
const batchTotalRef = useRef(0)
const batchFailedRef = useRef<Episode[]>([])
const fullLoadModeRef = useRef<'download' | 'auto' | null>(null)
const [isPreparingFullDownload, setIsPreparingFullDownload] = useState(false)
const [prepareFullDownloadCount, setPrepareFullDownloadCount] = useState(0)
const [isAutoLoadingAllEpisodes, setIsAutoLoadingAllEpisodes] = useState(false)
const AUTO_LOAD_ALL_THRESHOLD = 500
const finishFavRefresh = () => {
if (favRefreshTimerRef.current) clearTimeout(favRefreshTimerRef.current)
favRefreshTimerRef.current = null
favRefreshCurrentRef.current = null
favRefreshQueueRef.current = []
setFavRefreshProgress(null)
}
const processFavRefreshQueue = () => {
if (favRefreshTimerRef.current) clearTimeout(favRefreshTimerRef.current)
favRefreshTimerRef.current = null
if (readerUrlRef.current) {
favRefreshTimerRef.current = setTimeout(processFavRefreshQueue, 1500)
return
}
const next = favRefreshQueueRef.current.shift()
if (!next) { finishFavRefresh(); return }
favRefreshCurrentRef.current = next
webviewRef.current?.injectJavaScript(
isInertia ? makeFetchNovelInfoInertiaJS(next, 'novelInfoError') : makeFetchNovelInfoJS(next, 'novelInfoError')
)
favRefreshTimerRef.current = setTimeout(advanceFavRefresh, 10000)
}
const advanceFavRefresh = () => {
if (favRefreshTimerRef.current) clearTimeout(favRefreshTimerRef.current)
favRefreshTimerRef.current = null
favRefreshCurrentRef.current = null
favRefreshDoneRef.current += 1
setFavRefreshProgress({ done: favRefreshDoneRef.current, total: favRefreshTotalRef.current })
favRefreshTimerRef.current = setTimeout(processFavRefreshQueue, 250)
}
const startFavoritesRefresh = () => {
if (favRefreshCurrentRef.current || favRefreshQueueRef.current.length > 0) return
if (favorites.length === 0) return
favRefreshQueueRef.current = favorites.map(f => f.id)
favRefreshTotalRef.current = favorites.length
favRefreshDoneRef.current = 0
setFavRefreshProgress({ done: 0, total: favorites.length })
processFavRefreshQueue()
}
useEffect(() => {
if (autoFavRefreshedRef.current) return
if (step === 'list' && novelStatus === 'favorites' && favorites.length > 0) {
autoFavRefreshedRef.current = true
setTimeout(() => startFavoritesRefresh(), 1500)
}
}, [step, novelStatus, favorites.length])
const authPanelAnim = useRef(new Animated.Value(height)).current
const [webViewCustomUA] = useState(
"Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1"
)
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
const buildNovelsJS = (
page: number, status: string,
g: Record<string, FilterState>, p: Record<string, FilterState>, t: Record<string, FilterState>,
search: string = '', sort: string = ''
) => isInertia
? makeFetchNovelsInertiaJS(page, status, g, sort, search)
: makeFetchNovelsJS(page, status, g, p, t, search, sort)
const handleRefresh = () => {
if (isAuthorSearchMode) {
setIsRefreshing(true)
setNovels([])
setPage(1)
setHasMore(true)
webviewRef.current?.injectJavaScript(makeFetchAuthorSearchJS(authorSearchName, 1))
return
}
if (novelStatus === 'favorites' || novelStatus === 'history' || novelStatus === 'downloads') {
if (novelStatus === 'favorites') { refreshUnreadCounts(); startFavoritesRefresh() }
setIsRefreshing(false)
return
}
setIsRefreshing(true)
setNovels([])
setPage(1)
setHasMore(true)
fetchedRef.current = true
webviewRef.current?.injectJavaScript(buildNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort))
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
const storageKey = sk(`SAVED_POS_${selectedNovel.id}_${selectedEpisode.id}`);
try {
await AsyncStorage.setItem(storageKey, String(yOffset));
} catch (e) { console.log(e); }
};
const scheduleReadingPositionSave = (yOffset: number) => {
if (readingPositionSaveTimerRef.current) clearTimeout(readingPositionSaveTimerRef.current);
readingPositionSaveTimerRef.current = setTimeout(() => {
readingPositionSaveTimerRef.current = null;
saveReadingPosition(yOffset);
}, 700);
};
const flushReadingPositionSave = (yOffset: number) => {
if (readingPositionSaveTimerRef.current) {
clearTimeout(readingPositionSaveTimerRef.current);
readingPositionSaveTimerRef.current = null;
}
saveReadingPosition(yOffset);
};
const loadReadingPosition = async () => {
if (!selectedNovel || !selectedEpisode) return;
const storageKey = sk(`SAVED_POS_${selectedNovel.id}_${selectedEpisode.id}`);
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
const dm = await AsyncStorage.getItem('isDarkMode')
if (dm) setIsDarkMode(JSON.parse(dm))
const savedDebugMode = await AsyncStorage.getItem('debugMode')
if (savedDebugMode !== null) setDebugMode(JSON.parse(savedDebugMode))
const fs = await AsyncStorage.getItem('readerFontSize')
if (fs) setReaderFontSize(Number(fs))
let loaded: Site[]
const savedSites = await AsyncStorage.getItem('sites')
if (savedSites) {
loaded = JSON.parse(savedSites)
} else {
const oldDomain = await AsyncStorage.getItem('baseDomain')
loaded = DEFAULT_SITES.map(x => x.id === 'main' && oldDomain ? { ...x, url: oldDomain } : x)
}
setSites(loaded)
const savedActive = await AsyncStorage.getItem('activeSiteId')
if (savedActive && loaded.some(x => x.id === savedActive)) setActiveSiteId(savedActive)
} catch (e) { console.log(e) }
})()
}, [])
useEffect(() => {
let cancelled = false
;(async () => {
const get = async (k: string, siteId: string, fb: any) => {
try {
const v = await AsyncStorage.getItem(sk(k, siteId))
return v ? JSON.parse(v) : fb
} catch (e) { return fb }
}
setReadHistory(await get('novelReadHistory', activeSiteId, {}))
setReadEpisodes(await get('novelReadEpisodes', activeSiteId, {}))
setFavorites(await get('novelFavorites', activeSiteId, []))
const mergedDownloads: Record<string, any> = {}
const mergedDownloadEnabled: Record<string, boolean> = {}
for (const site of sites) {
const siteMeta = await get('downloadedNovelsMeta', site.id, {})
Object.entries(siteMeta || {}).forEach(([novelId, rawEntry]: [string, any]) => {
const entry = { ...rawEntry, novel: { ...rawEntry.novel, sourceSiteId: site.id } }
mergedDownloads[downloadKey(novelId, site.id)] = entry
})
const siteEnabled = await get('novelDownloadEnabled', site.id, {})
Object.entries(siteEnabled || {}).forEach(([novelId, enabled]) => {
mergedDownloadEnabled[downloadKey(novelId, site.id)] = !!enabled
})
}
if (!cancelled) {
setDownloadedNovels(mergedDownloads)
setDownloadEnabled(mergedDownloadEnabled)
}
})()
return () => { cancelled = true }
}, [activeSiteId, sites])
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
if (status === 'favorites' || status === 'downloads') {
setStep('list')
return
}
setNovels([])
setPage(1)
setHasMore(true)
setStep('loading')
savedScrollOffset.current = 0
listScrollRef.current?.scrollToOffset({ offset: 0, animated: false })
webviewRef.current?.injectJavaScript(buildNovelsJS(1, status, gStates, pStates, tStates, search, sort))
}
const searchByAuthor = (author: string) => {
if (!author) return
setIsAuthorSearchMode(true)
setAuthorSearchName(author)
setAuthorSearchExact(true)
setNovels([])
setPage(1)
setHasMore(true)
setStep('loading')
savedScrollOffset.current = 0
listScrollRef.current?.scrollToOffset({ offset: 0, animated: false })
webviewRef.current?.injectJavaScript(makeFetchAuthorSearchJS(author, 1))
}
const exitAuthorSearch = () => {
setIsAuthorSearchMode(false)
setAuthorSearchName('')
reloadNovels(novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort)
}
const switchStatus = (status: string) => {
const wasAuthorSearch = isAuthorSearchMode
if (wasAuthorSearch) {
setIsAuthorSearchMode(false)
setAuthorSearchName('')
}
if (status === novelStatus && !wasAuthorSearch) return
setNovelStatus(status)
if (status === 'favorites' || status === 'history' || status === 'downloads') {
setStep('list')
return
}
reloadNovels(status, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort)
}
const switchSort = (sort: string) => {
if (isInertia) {
if ((sort || 'latest') === (novelSort || 'latest')) return
} else {
if (sort === novelSort) return
}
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
await AsyncStorage.setItem(sk('novelFavorites'), JSON.stringify(updatedFavorites))
} catch (e) { console.log(e) }
}
const addHistoryItemToFavorites = (item: Novel) => {
pendingFavoriteRef.current = { id: item.id, title: item.title }
webviewRef.current?.injectJavaScript(isInertia ? makeFetchNovelInfoInertiaJS(item.id) : makeFetchNovelInfoJS(item.id))
}
const setDownloadPreference = async (novelId: string, enabled: boolean, siteId: string = activeSiteId) => {
setDownloadEnabled(prev => {
const updated = { ...prev, [downloadKey(novelId, siteId)]: enabled }
persistDownloadEnabled(updated, siteId)
return updated
})
}
const saveEpisodeToDownload = async (novel: Novel, episode: Episode, text: string) => {
try {
const siteId = novel.sourceSiteId || activeSiteId
const key = downloadKey(novel.id, siteId)
const novelWithSource = { ...novel, sourceSiteId: siteId }
const dir = `${dlRoot(siteId)}${novel.id}/`
const dirInfo = await FileSystem.getInfoAsync(dir)
if (!dirInfo.exists) {
await FileSystem.makeDirectoryAsync(dir, { intermediates: true })
}
const safeNum = (episode.num || '').replace(/[\/:*?"<>|]/g, '_')
const safeTitle = (episode.title || '').replace(/[\/:*?"<>|]/g, '_')
const fileName = `${safeNum}_${safeTitle}.txt`.replace(/^_+/, '')
const filePath = dir + fileName
const existingMeta = getDownloadedEntry(novel.id, siteId)?.episodes[episode.id]
if (existingMeta && existingMeta.fileName !== fileName) {
await FileSystem.deleteAsync(dir + existingMeta.fileName, { idempotent: true })
}
await FileSystem.writeAsStringAsync(filePath, text, { encoding: 'utf8' })
setDownloadedNovels(prev => {
const existing = prev[key] || { novel: novelWithSource, episodes: {} }
const updated = {
...prev,
[key]: {
novel: { ...existing.novel, ...novelWithSource },
episodes: {
...existing.episodes,
[episode.id]: { ...episode, fileName, savedAt: Date.now() }
}
}
}
persistDownloadedNovels(updated, siteId)
return updated
})
} catch (e) { console.log('다운로드 저장 오류', e) }
}
const deleteEpisodeDownload = async (novelId: string, episodeId: string, siteId: string = selectedNovel?.sourceSiteId || activeSiteId) => {
try {
const key = downloadKey(novelId, siteId)
const entry = downloadedNovels[key]
const meta = entry?.episodes[episodeId]
if (!entry || !meta) return
const dir = `${dlRoot(siteId)}${novelId}/`
await FileSystem.deleteAsync(dir + meta.fileName, { idempotent: true })
setDownloadedNovels(prev => {
const existing = prev[key]
if (!existing) return prev
const newEpisodes = { ...existing.episodes }
delete newEpisodes[episodeId]
const updated = { ...prev }
if (Object.keys(newEpisodes).length === 0) {
delete updated[key]
} else {
updated[key] = { ...existing, episodes: newEpisodes }
}
persistDownloadedNovels(updated, siteId)
return updated
})
} catch (e) { console.log(e) }
}
const shareNovelZip = async (novelId: string, siteId: string = activeSiteId) => {
const entry = getDownloadedEntry(novelId, siteId)
if (!entry) return
setIsZipping(true)
try {
const dir = `${dlRoot(siteId)}${novelId}/`
const dirInfo = await FileSystem.getInfoAsync(dir)
if (!dirInfo.exists) {
Alert.alert('알림', '저장된 화가 없습니다.')
return
}
const files = await FileSystem.readDirectoryAsync(dir)
if (files.length === 0) {
Alert.alert('알림', '저장된 화가 없습니다.')
return
}
const zip = new JSZip()
for (const fileName of files) {
const content = await FileSystem.readAsStringAsync(dir + fileName, { encoding: 'utf8' })
zip.file(fileName, content)
}
const base64 = await zip.generateAsync({ type: 'base64', compression: 'DEFLATE' })
const zipFileName = `${entry.novel.title}.zip`.replace(/[\/:*?"<>|]/g, '_')
const zipPath = `${(FileSystem as any).cacheDirectory}${zipFileName}`
await FileSystem.writeAsStringAsync(zipPath, base64, { encoding: (FileSystem as any).EncodingType.Base64 })
const canShare = await Sharing.isAvailableAsync()
if (canShare) {
await Sharing.shareAsync(zipPath, { mimeType: 'application/zip', dialogTitle: zipFileName })
} else {
Alert.alert('오류', '파일 공유를 지원하지 않는 기기입니다.')
}
} catch (e: any) {
Alert.alert('오류', `압축 파일 생성에 실패했습니다.\n${e?.message || ''}`)
} finally {
setIsZipping(false)
}
}
const deleteNovelDownload = async (novelId: string, siteId: string = activeSiteId) => {
try {
const key = downloadKey(novelId, siteId)
const dir = `${dlRoot(siteId)}${novelId}/`
await FileSystem.deleteAsync(dir, { idempotent: true })
setDownloadedNovels(prev => {
const updated = { ...prev }
delete updated[key]
persistDownloadedNovels(updated, siteId)
return updated
})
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
const next: FilterState = isInertia
? (current === 'none' ? 'include' : 'none')
: (current === 'none' ? 'include' : current === 'include' ? 'exclude' : 'none')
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
const saveReadHistory = async (novelId: string, episode: Episode, novel?: Novel) => {
try {
const entry: any = { ...episode, readAt: Date.now() }
if (novel) {
entry.novelTitle = novel.title
entry.novelInfo = novel
}
const newHistory = { ...readHistory, [novelId]: entry }
setReadHistory(newHistory)
await AsyncStorage.setItem(sk('novelReadHistory'), JSON.stringify(newHistory))
const newReadEpisodes = { ...readEpisodes, [`${novelId}_${episode.id}`]: true }
setReadEpisodes(newReadEpisodes)
await AsyncStorage.setItem(sk('novelReadEpisodes'), JSON.stringify(newReadEpisodes))
} catch (e) { console.log(e) }
}
const toggleDarkMode = async () => {
try {
const nextMode = !isDarkMode
setIsDarkMode(nextMode)
await AsyncStorage.setItem('isDarkMode', JSON.stringify(nextMode))
} catch (e) { console.log(e) }
}
const toggleDebugMode = async () => {
try {
const nextMode = !debugMode
setDebugMode(nextMode)
await AsyncStorage.setItem('debugMode', JSON.stringify(nextMode))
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
const resetSession = () => {
finishFavRefresh()
autoFavRefreshedRef.current = false
isBatchActiveRef.current = false
downloadQueueRef.current = []
downloadOnlyEpisodeRef.current = null
downloadInProgressRef.current = false
fullLoadModeRef.current = null
readerUrlRef.current = ''
fetchedRef.current = false
pendingFavoriteRef.current = null
setDownloadOnlyEpisode(null)
setBatchProgress(null)
setIsPreparingFullDownload(false)
setIsAutoLoadingAllEpisodes(false)
setShowCaptchaWebView(false)
setCaptchaPendingEpisode(null)
setIsAuthorSearchMode(false)
setAuthorSearchName('')
setSelectedNovel(null)
setEpisodes([])
setNovels([])
setPage(1)
setHasMore(true)
setNovelSort('')
setGenreStates({})
setPlatformStates({})
setTagStates({})
setFilterModalTab('genres')
setStep('auth')
setClearCacheKey(k => k + 1)
}
const switchSite = async (siteId: string, opts?: { searchTitle?: string }) => {
if (siteId === activeSiteId && !opts) return
try { await AsyncStorage.setItem('activeSiteId', siteId) } catch (e) { console.log(e) }
resetSession()
const target = sites.find(x => x.id === siteId)
if (opts?.searchTitle) {
setNovelStatus(target?.parser === 'inertia' ? 'all' : 'ongoing-or-hiatus')
setSearchQuery(opts.searchTitle)
setAppliedSearchQuery(opts.searchTitle)
} else {
setNovelStatus('favorites')
setSearchQuery('')
setAppliedSearchQuery('')
}
setActiveSiteId(siteId)
setShowSettingsModal(false)
setShowEpMenu(false)
}
const addSite = async () => {
if (!newSiteName.trim() || !newSiteUrl.trim()) {
Alert.alert('알림', '이름과 주소를 모두 입력하세요.')
return
}
const site: Site = { id: `s${Date.now()}`, name: newSiteName.trim(), url: normalizeUrl(newSiteUrl), parser: newSiteParser }
const next = [...sites, site]
setSites(next)
await AsyncStorage.setItem('sites', JSON.stringify(next))
setNewSiteName('')
setNewSiteUrl('')
}
const removeSite = (id: string) => {
if (id === 'main') return
Alert.alert('사이트 삭제', '이 사이트의 즐겨찾기/기록은 목록에서 숨겨집니다(저장된 파일은 남아있음). 삭제할까요?', [
{ text: '취소', style: 'cancel' },
{ text: '삭제', style: 'destructive', onPress: async () => {
const next = sites.filter(x => x.id !== id)
setSites(next)
await AsyncStorage.setItem('sites', JSON.stringify(next))
if (activeSiteId === id) switchSite('main')
} }
])
}
const saveSettings = async () => {
try {
const u = normalizeUrl(inputDomain)
if (u !== activeSite.url) {
const next = sites.map(x => x.id === activeSiteId ? { ...x, url: u } : x)
setSites(next)
await AsyncStorage.setItem('sites', JSON.stringify(next))
resetSession()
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
if (debugMode) openDebugModal(msg.html)
return
}
if (msg.type === 'netLog') {
if (debugMode && !bodyDbgShownRef.current) {
bodyDbgShownRef.current = true
openDebugModal(JSON.stringify({ stage: 'body-network-log', fast: bodyDbgInfoRef.current, eb: msg.eb, net: msg.log }))
}
return
}
if (msg.type === 'bkKeys') {
if (msg.kid && msg.k) bkKeysRef.current = { kid: String(msg.kid), k: String(msg.k) }
return
}
if (msg.type === 'readerFallback') {
if (step !== 'loading') return
if (debugMode && msg.info) bodyDbgInfoRef.current = msg.info
const fbUrl = msg.href.startsWith('http') ? msg.href : `${baseDomain}${msg.href.startsWith('/') ? '' : '/'}${msg.href}`
readerUrlRef.current = fbUrl
setClearCacheKey(prev => prev + 1)
return
}
if (msg.type === 'novels') {
const newNovels = (msg.data.novels || []).map((novel: Novel) => ({ ...novel, sourceSiteId: activeSiteId }))
setIsRefreshing(false)
setHasMore(msg.hasMore !== false)
if (msg.page === 1) setNovels(newNovels)
else setNovels(prev => [...prev, ...newNovels])
if (msg.status === 'author-search' && typeof msg.exact === 'boolean') {
setAuthorSearchExact(msg.exact)
}
setPage(msg.page)
setIsMoreLoading(false)
setStep('list')
} else if (msg.type === 'episodes') {
setEpisodes(msg.data.items)
setNovelDetail(msg.data.info)
setHasOlderEpisodes(!!msg.data.hasOlder)
setEpisodesCursor(msg.data.cursor || null)
setStep('episodes')
const totalCount = selectedNovel?.episodeCount || 0
if (msg.data.hasOlder && msg.data.cursor && selectedNovel && totalCount > 0 && totalCount <= AUTO_LOAD_ALL_THRESHOLD) {
fullLoadModeRef.current = 'auto'
setIsAutoLoadingAllEpisodes(true)
webviewRef.current?.injectJavaScript(makeFetchOlderEpisodesJS(selectedNovel.id, msg.data.cursor))
}
} else if (msg.type === 'episodesOlder') {
setEpisodes(prev => {
const existingIds = new Set(prev.map(e => e.id))
const newOnes = (msg.data.items || []).filter((e: Episode) => !existingIds.has(e.id))
return [...prev, ...newOnes]
})
setHasOlderEpisodes(!!msg.data.hasOlder)
setEpisodesCursor(msg.data.cursor || null)
const mode = fullLoadModeRef.current
if (mode) {
if (mode === 'download') setPrepareFullDownloadCount(prev => prev + (msg.data.items || []).length)
if (msg.data.hasOlder && msg.data.cursor && selectedNovel) {
webviewRef.current?.injectJavaScript(makeFetchOlderEpisodesJS(selectedNovel.id, msg.data.cursor))
} else {
fullLoadModeRef.current = null
setIsAutoLoadingAllEpisodes(false)
if (mode === 'download') {
setIsPreparingFullDownload(false)
setTimeout(() => runBatchDownloadConfirm(), 60)
}
}
} else {
setIsLoadingOlderEpisodes(false)
}
} else if (msg.type === 'reader') {
if (msg.viaEb) {
const normPath = (u: string) => {
let pth = (u || '').replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0] || '/'
try { pth = decodeURIComponent(pth) } catch (e) {}
return pth
}
if (!readerUrlRef.current || step !== 'loading' || normPath(readerUrlRef.current) !== normPath(msg.url)) return
console.log('[reader] /_eb 가로채기로 본문 수신')
}
readerUrlRef.current = ''
if (downloadOnlyEpisodeRef.current) {
if (!downloadInProgressRef.current) return
downloadInProgressRef.current = false
const ep = downloadOnlyEpisodeRef.current
downloadOnlyEpisodeRef.current = null
setDownloadOnlyEpisode(null)
const ok = !!(msg.text && msg.text !== '본문을 불러오지 못했습니다.' && selectedNovel)
if (ok && selectedNovel) {
saveEpisodeToDownload(selectedNovel, ep, msg.text)
}
if (isBatchActiveRef.current) {
batchDoneRef.current += 1
if (!ok) {
batchFailedRef.current.push(ep)
const url = ep.href.startsWith('http') ? ep.href : `${baseDomain}${ep.href}`
setBatchProgress({ done: batchDoneRef.current, total: batchTotalRef.current })
if (isInertia) {
setTimeout(() => processBatchQueue(), batchGap())
} else {
setCaptchaPendingEpisode(ep)
setShowCaptchaWebView(true)
}
} else {
setBatchProgress({ done: batchDoneRef.current, total: batchTotalRef.current })
setTimeout(() => processBatchQueue(), batchGap())
}
} else {
if (ok) {
Alert.alert('다운로드 완료', `${ep.num} ${ep.title}\n저장되었습니다.`)
} else {
if (isInertia) {
Alert.alert('다운로드 실패', `${ep.num} ${ep.title}\n본문을 불러오지 못했습니다.`)
} else {
setCaptchaPendingEpisode(ep)
setShowCaptchaWebView(true)
}
}
setStep('episodes')
}
} else if (appendEpisodeRef.current) {
const ep = appendEpisodeRef.current
appendEpisodeRef.current = null
setIsLoadingNextChapter(false)
loadingNextChapterRef.current = false
if (msg.text && msg.text !== '본문을 불러오지 못했습니다.') {
setReaderChapters(prev => [...prev, { episode: ep, text: msg.text }])
if (selectedNovel && downloadEnabled[downloadKey(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)]) {
saveEpisodeToDownload(selectedNovel, ep, msg.text)
}
}
} else if (!loadingNextChapterRef.current) {
if (msg.text && msg.text !== '본문을 불러오지 못했습니다.') {
setReaderLoadFailed(false)
setReaderText(msg.text)
setReaderChapters([])
setScrollProgress(0)
setStep('reader')
if (selectedNovel && selectedEpisode && downloadEnabled[downloadKey(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)]) {
saveEpisodeToDownload(selectedNovel, selectedEpisode, msg.text)
}
} else {
setReaderLoadFailed(true)
setReaderText('')
setReaderChapters([])
setStep('reader')
}
}
} else if (msg.type === 'readerAppend') {
appendEpisodeRef.current = null
setIsLoadingNextChapter(false)
loadingNextChapterRef.current = false
if (msg.episode && msg.text && msg.text !== '본문을 불러오지 못했습니다.') {
setReaderChapters(prev => [...prev, { episode: msg.episode, text: msg.text }])
if (selectedNovel && downloadEnabled[downloadKey(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)]) {
saveEpisodeToDownload(selectedNovel, msg.episode, msg.text)
}
}
} else if (msg.type === 'novelInfo') {
if (favRefreshCurrentRef.current && favRefreshCurrentRef.current === msg.data.id) {
const newThumb: string = msg.data.thumbnailUrl || ''
if (newThumb) {
setFavorites(prev => {
let changed = false
const updated = prev.map(f => {
if (f.id === msg.data.id && f.thumbnailUrl !== newThumb) {
changed = true
return { ...f, thumbnailUrl: newThumb }
}
return f
})
if (!changed) return prev
AsyncStorage.setItem(sk('novelFavorites'), JSON.stringify(updated)).catch(e => console.log(e))
return updated
})
}
advanceFavRefresh()
return
}
if (pendingFavoriteRef.current && pendingFavoriteRef.current.id === msg.data.id) {
const pending = pendingFavoriteRef.current
pendingFavoriteRef.current = null
const newNovel: Novel = {
...msg.data,
title: msg.data.title || pending.title,
sourceSiteId: activeSiteId
}
setFavorites(prev => {
if (prev.some(fav => fav.id === newNovel.id)) return prev
const updated = [...prev, newNovel]
AsyncStorage.setItem(sk('novelFavorites'), JSON.stringify(updated)).catch(e => console.log(e))
return updated
})
}
} else if (msg.type === 'novelInfoError') {
if (favRefreshCurrentRef.current && favRefreshCurrentRef.current === msg.id) advanceFavRefresh()
} else if (msg.type === 'error') {
pendingFavoriteRef.current = null
setIsMoreLoading(false)
setHasMore(false)
if (downloadOnlyEpisodeRef.current) {
if (!downloadInProgressRef.current) return
downloadInProgressRef.current = false
const ep = downloadOnlyEpisodeRef.current
downloadOnlyEpisodeRef.current = null
setDownloadOnlyEpisode(null)
if (isBatchActiveRef.current) {
batchDoneRef.current += 1
batchFailedRef.current.push(ep)
setBatchProgress({ done: batchDoneRef.current, total: batchTotalRef.current })
if (isInertia) {
setTimeout(() => processBatchQueue(), batchGap())
} else {
setCaptchaPendingEpisode(ep)
setShowCaptchaWebView(true)
}
} else {
if (isInertia) {
Alert.alert('다운로드 실패', `${ep.num} ${ep.title}\n네트워크 오류가 발생했습니다.`)
} else {
setCaptchaPendingEpisode(ep)
setShowCaptchaWebView(true)
}
setStep('episodes')
}
} else if (step === 'loading') setStep('list')
if (fullLoadModeRef.current) {
const failedMode = fullLoadModeRef.current
fullLoadModeRef.current = null
setIsAutoLoadingAllEpisodes(false)
if (failedMode === 'download') {
setIsPreparingFullDownload(false)
Alert.alert('알림', '전체 회차 목록을 불러오는 중 오류가 발생했습니다. 다시 시도해주세요.')
}
}
}
} catch (e) { console.log('파싱 에러', e) }
}
const onNavigationStateChange = (navState: any) => {
const isChallenge = navState.title?.includes('Just a moment') || navState.url.includes('challenges.cloudflare.com') || (navState.loading && navState.title === '');
setShowChallenge(isChallenge)
if (step === 'auth') return
const domainKey = baseDomain.replace(/^https?:\/\//, '')
if (!readerUrlRef.current) {
if (!fetchedRef.current && navState.title && !isChallenge && navState.url.includes(domainKey)) {
fetchedRef.current = true
if (novelStatus !== 'favorites') {
webviewRef.current?.injectJavaScript(buildNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery))
} else {
setStep('list')
}
}
}
if (!isChallenge && /\/novel\/[^/?#]+\/[^/?#]+(?:[?#].*)?$/.test(navState.url) && !navState.loading) {
if (appendEpisodeRef.current) {
const ep = appendEpisodeRef.current
const epJson = JSON.stringify(ep)
webviewRef.current?.injectJavaScript(`
(function() {
var sent = false;
var checkCount = 0;
var ep = ${epJson};
function cleanText(text) {
return (text || '').replace(/\\u00a0/g, ' ').replace(/[ \\t]+\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').trim();
}
function extractRenderedText(rendered) {
if (!rendered) return '';
var clone = rendered.cloneNode(true);
var unwanted = clone.querySelectorAll('.cover-wrapper, .cover-text, img, script, style, button, [role="button"]');
for (var u = unwanted.length - 1; u >= 0; u--) {
if (unwanted[u] && unwanted[u].parentNode) unwanted[u].parentNode.removeChild(unwanted[u]);
}
var visibleText = '';
try { visibleText = cleanText(clone.innerText || ''); } catch (e) {}
if (visibleText.length > 0) return visibleText;
function walk(node) {
if (!node) return '';
if (node.nodeType === 3) return node.nodeValue || '';
if (node.nodeType !== 1 && node.nodeType !== 11) return '';
var tag = node.nodeType === 1 ? String(node.tagName || '').toUpperCase() : '';
if (tag === 'BR') return '\\n';
var out = '';
for (var c = node.firstChild; c; c = c.nextSibling) out += walk(c);
if (/^(P|DIV|SECTION|ARTICLE|LI|BLOCKQUOTE|H[1-6])$/.test(tag)) out += '\\n';
return out;
}
return cleanText(walk(clone));
}
function sendAppend(text) {
if (sent) return;
sent = true;
clearInterval(timer);
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'readerAppend',
text: text && text.trim().length > 10 ? text.trim() : '본문을 불러오지 못했습니다.',
episode: ep
}));
}
var timer = setInterval(function() {
checkCount++;
if (typeof window.__novelTTSText === 'string' && window.__novelTTSText.length > 100) {
return sendAppend(cleanText(window.__novelTTSText));
}
var content = document.querySelector('#novel_content, .novel-epub-rendered');
if (content) {
var text = cleanText(content.innerText || content.textContent || '');
if (text.length > 100) return sendAppend(text);
}
var captured = window.__novelCapturedShadowRoots || [];
var bestText = '';
for (var r = 0; r < captured.length; r++) {
var entry = captured[r];
var root = entry && entry.root ? entry.root : entry;
if (!root || !root.querySelectorAll) continue;
var host = entry && entry.host ? entry.host : null;
if (host && !(host.closest && host.closest('article.novel-viewer'))) continue;
var paragraphs = root.querySelectorAll('p');
var lines = [];
for (var p = 0; p < paragraphs.length; p++) {
var line = cleanText(paragraphs[p].innerText || paragraphs[p].textContent || '');
if (line) lines.push(line);
}
var candidate = cleanText(lines.join('\\n'));
// 뉴토끼는 회차에 따라 p 문단 또는 i.icon.ion-ios-arrow-up 안에 본문을 넣는다.
// 두 구조가 함께 존재할 수 있으므로 각각 추출한 뒤 더 긴 결과를 사용한다.
var rendered = root.querySelector('.novel-epub-rendered');
if (rendered) {
// p/i 요소 외에도 렌더링 컨테이너 자체의 텍스트와 <br> 줄바꿈을 추출한다.
var renderedText = extractRenderedText(rendered);
if (renderedText.length > candidate.length) candidate = renderedText;
var textElements = rendered.querySelectorAll('i.icon.ion-ios-arrow-up');
for (var t = 0; t < textElements.length; t++) {
var elementText = cleanText(textElements[t].innerText || '');
if (elementText.length > candidate.length) candidate = elementText;
}
}
if (candidate.length > bestText.length) bestText = candidate;
}
if (bestText.length > 100) return sendAppend(bestText);
if (checkCount >= 50) sendAppend('');
}, 200);
})();
true;
`)
} else {
webviewRef.current?.injectJavaScript(EXTRACT_OPENED_SHADOW_JS);
}
}
}
const loadMoreNovels = () => {
if (isAuthorSearchMode) {
if (isMoreLoading || !hasMore || step !== 'list') return
setIsMoreLoading(true)
webviewRef.current?.injectJavaScript(makeFetchAuthorSearchJS(authorSearchName, page + 1))
return
}
if (novelStatus === 'favorites' || novelStatus === 'history' || novelStatus === 'downloads' || isMoreLoading || !hasMore || step !== 'list') return
setIsMoreLoading(true)
webviewRef.current?.injectJavaScript(buildNovelsJS(page + 1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort))
}
const fetchEpisodes = (novel: Novel) => {
readerUrlRef.current = ''
setSelectedNovel(novel)
setStep('loading')
setNovelDetail(null)
setIsOfflineMode(false)
setEpisodesCursor(null)
setHasOlderEpisodes(false)
setIsLoadingOlderEpisodes(false)
fullLoadModeRef.current = null
setIsPreparingFullDownload(false)
setIsAutoLoadingAllEpisodes(false)
setPrepareFullDownloadCount(0)
setTimeout(() => {
webviewRef.current?.injectJavaScript(isInertia ? makeFetchEpisodesInertiaJS(novel.id) : makeFetchEpisodesJS(novel.id))
}, 100)
}
const loadOlderEpisodes = () => {
if (!selectedNovel || !episodesCursor || !hasOlderEpisodes || isLoadingOlderEpisodes || isOfflineMode || fullLoadModeRef.current) return
setIsLoadingOlderEpisodes(true)
webviewRef.current?.injectJavaScript(makeFetchOlderEpisodesJS(selectedNovel.id, episodesCursor))
}
const viewDownloadedEpisodes = (novel: Novel) => {
const siteId = novel.sourceSiteId || activeSiteId
const entry = getDownloadedEntry(novel.id, siteId)
const eps: Episode[] = entry
? Object.values(entry.episodes)
.sort((a, b) => (parseFloat(b.num.replace(/[^0-9.]/g, '')) || 0) - (parseFloat(a.num.replace(/[^0-9.]/g, '')) || 0))
.map(e => ({
id: e.id,
num: e.num,
title: e.title,
date: e.date || '',
href: e.href || '',
paid: (e.paid || '') as Episode['paid'],
platform: e.platform || ''
}))
: []
readerUrlRef.current = ''
setSelectedNovel(novel)
setEpisodes(eps)
setNovelDetail(null)
setIsOfflineMode(true)
setEpisodesCursor(null)
setHasOlderEpisodes(false)
setIsLoadingOlderEpisodes(false)
fullLoadModeRef.current = null
setIsPreparingFullDownload(false)
setIsAutoLoadingAllEpisodes(false)
setPrepareFullDownloadCount(0)
setStep('episodes')
}
useEffect(() => {
if (isOfflineMode && selectedNovel && step === 'episodes') {
const entry = getDownloadedEntry(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)
const eps: Episode[] = entry
? Object.values(entry.episodes)
.sort((a, b) => (parseFloat(b.num.replace(/[^0-9.]/g, '')) || 0) - (parseFloat(a.num.replace(/[^0-9.]/g, '')) || 0))
.map(e => ({
id: e.id,
num: e.num,
title: e.title,
date: e.date || '',
href: e.href || '',
paid: (e.paid || '') as Episode['paid'],
platform: e.platform || ''
}))
: []
setEpisodes(eps)
}
}, [downloadedNovels])
const goBackToList = () => {
setStep('list')
setTimeout(() => {
if (savedScrollOffset.current > 0) {
listScrollRef.current?.scrollToOffset({ offset: savedScrollOffset.current, animated: false })
}
}, 50)
}
const startBodyLoad = (episode: Episode) => {
if (isInertia && USE_INERTIA_FAST_BODY) {
readerUrlRef.current = ''
setTimeout(() => {
webviewRef.current?.injectJavaScript(makeFetchBodyInertiaFastJS(episode.href, bkKeysRef.current.kid, bkKeysRef.current.k))
}, 50)
return
}
const url = episode.href.startsWith('http')
? episode.href
: `${baseDomain}${episode.href.startsWith('/') ? '' : '/'}${episode.href}`
readerUrlRef.current = url
setClearCacheKey(prev => prev + 1)
}
const openReader = (episode: Episode) => {
if (selectedNovel) saveReadHistory(selectedNovel.id, episode, selectedNovel)
setSelectedEpisode(episode)
setStep('loading')
setReaderText('')
setReaderChapters([])
setReaderLoadFailed(false)
setIsLoadingNextChapter(false)
loadingNextChapterRef.current = false
appendEpisodeRef.current = null
setShowReaderUI(true)
startBodyLoad(episode)
}
const openDownloadedReader = async (episode: Episode) => {
if (!selectedNovel) return
saveReadHistory(selectedNovel.id, episode, selectedNovel)
setSelectedEpisode(episode)
setReaderChapters([])
setReaderLoadFailed(false)
setShowReaderUI(true)
readerUrlRef.current = ''
setStep('loading')
try {
const siteId = selectedNovel.sourceSiteId || activeSiteId
const meta = getDownloadedEntry(selectedNovel.id, siteId)?.episodes[episode.id]
if (!meta) throw new Error('저장된 파일 정보를 찾을 수 없습니다.')
const dir = `${dlRoot(siteId)}${selectedNovel.id}/`
const text = await FileSystem.readAsStringAsync(dir + meta.fileName, { encoding: 'utf8' })
setReaderText(text)
setScrollProgress(0)
setStep('reader')
} catch (e) {
setReaderText('')
setReaderLoadFailed(true)
setStep('reader')
}
}
const goToEpisode = (episode: Episode) => {
if (isOfflineMode) openDownloadedReader(episode)
else openReader(episode)
}
const downloadEpisodeOnly = (episode: Episode) => {
if (!selectedNovel) return
if (!episode.href) {
Alert.alert('오류', '이 화의 원본 링크 정보가 없어 새로 받을 수 없습니다.')
return
}
downloadOnlyEpisodeRef.current = episode
downloadInProgressRef.current = true
setDownloadOnlyEpisode(episode)
setReaderLoadFailed(false)
appendEpisodeRef.current = null
loadingNextChapterRef.current = false
setStep('loading')
startBodyLoad(episode)
}
const redownloadEpisode = async (episode: Episode) => {
if (!selectedNovel) return
if (!episode.href) {
Alert.alert('오류', '이 화의 원본 링크 정보가 없어 다시 받을 수 없습니다. 목록에서 새로 읽으면 다시 저장됩니다.')
return
}
await deleteEpisodeDownload(selectedNovel.id, episode.id, selectedNovel.sourceSiteId || activeSiteId)
downloadEpisodeOnly(episode)
}
const processBatchQueue = () => {
if (!isBatchActiveRef.current) return
const next = downloadQueueRef.current.shift()
if (!next) {
finishBatchDownload()
return
}
downloadOnlyEpisodeRef.current = next
downloadInProgressRef.current = true
setDownloadOnlyEpisode(next)
setReaderLoadFailed(false)
appendEpisodeRef.current = null
loadingNextChapterRef.current = false
setStep('loading')
startBodyLoad(next)
}
const finishBatchDownload = () => {
isBatchActiveRef.current = false
const done = batchDoneRef.current
const total = batchTotalRef.current
const failed = batchFailedRef.current.length
setBatchProgress(null)
setStep('episodes')
Alert.alert(
'전체 다운로드 완료',
`${done - failed}/${total}화 저장 완료${failed > 0 ? `\n실패: ${failed}화 (해당 화의 🔄 버튼으로 재시도해주세요)` : ''}`
)
}
const cancelBatchDownload = () => {
isBatchActiveRef.current = false
downloadQueueRef.current = []
readerUrlRef.current = ''
downloadOnlyEpisodeRef.current = null
downloadInProgressRef.current = false
setDownloadOnlyEpisode(null)
const done = batchDoneRef.current
const total = batchTotalRef.current
setBatchProgress(null)
setStep('episodes')
Alert.alert('다운로드 중단됨', `${done}/${total}화까지 받은 상태에서 중단했습니다.`)
}
const startBatchDownload = (eps: Episode[]) => {
const targets = eps.filter(ep => !!ep.href)
if (targets.length === 0) {
Alert.alert('알림', '받을 수 있는 화가 없습니다.')
return
}
downloadQueueRef.current = [...targets]
batchTotalRef.current = targets.length
batchDoneRef.current = 0
batchFailedRef.current = []
isBatchActiveRef.current = true
setBatchProgress({ done: 0, total: targets.length })
processBatchQueue()
}
const runBatchDownloadConfirm = () => {
if (!selectedNovel || episodes.length === 0) {
Alert.alert('알림', '에피소드 목록이 없습니다.')
return
}
const downloadable = episodes.filter(ep => !!ep.href)
const notDownloaded = downloadable.filter(ep => !getDownloadedEntry(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)?.episodes[ep.id])
if (downloadable.length === 0) {
Alert.alert('알림', '받을 수 있는 화 정보가 없습니다.')
return
}
const buttons: any[] = [{ text: '취소', style: 'cancel' }]
if (notDownloaded.length > 0 && notDownloaded.length < downloadable.length) {
buttons.push({ text: `안 받은 ${notDownloaded.length}화만`, onPress: () => startBatchDownload(notDownloaded) })
}
buttons.push({
text: notDownloaded.length === downloadable.length ? `전체 ${downloadable.length}화 받기` : '전체 다시 받기',
onPress: () => startBatchDownload(downloadable)
})
Alert.alert(
'전체 다운로드',
`총 ${downloadable.length}화 중 ${notDownloaded.length}화가 아직 저장되지 않았습니다.\n화 수가 많으면 시간이 오래 걸릴 수 있습니다.`,
buttons
)
}
const cancelPrepareFullDownload = () => {
fullLoadModeRef.current = null
setIsPreparingFullDownload(false)
setIsAutoLoadingAllEpisodes(false)
}
const confirmBatchDownload = () => {
if (!selectedNovel) {
Alert.alert('알림', '에피소드 목록이 없습니다.')
return
}
if (hasOlderEpisodes && !isOfflineMode) {
if (!episodesCursor) {
Alert.alert('알림', '이전 회차 정보를 확인할 수 없습니다. 잠시 후 다시 시도해주세요.')
return
}
if (fullLoadModeRef.current === 'auto') {
fullLoadModeRef.current = 'download'
setIsPreparingFullDownload(true)
return
}
fullLoadModeRef.current = 'download'
setPrepareFullDownloadCount(episodes.length)
setIsPreparingFullDownload(true)
webviewRef.current?.injectJavaScript(makeFetchOlderEpisodesJS(selectedNovel.id, episodesCursor))
return
}
runBatchDownloadConfirm()
}
const handleScrollEvent = (event: any) => {
if (isSliderMoving.current) return
const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent
const maxScrollY = contentSize.height - layoutMeasurement.height
if (maxScrollY > 0) {
const percentage = Math.round((contentOffset.y / maxScrollY) * 100)
if (percentage !== scrollProgress) {
setScrollProgress(percentage)
}
}
}
const handleSliderValueChange = (value: number) => {
setScrollProgress(value)
const maxScrollY = contentHeight - scrollViewHeight
if (maxScrollY > 0 && readerScrollRef.current) {
const targetY = (value / 100) * maxScrollY
try {
readerScrollRef.current.scrollTo({ y: targetY, animated: false })
} catch (e) {
console.log('Scroll error', e)
}
}
}
const currentEpIndex = selectedEpisode ? episodes.findIndex(ep => ep.id === selectedEpisode.id) : -1
const hasPrev = currentEpIndex < episodes.length - 1 && currentEpIndex !== -1
const hasNext = currentEpIndex > 0
const activeGenreCount = Object.values(genreStates).filter(s => s !== 'none').length
const activePlatformCount = Object.values(platformStates).filter(s => s !== 'none').length
const activeTagCount = Object.values(tagStates).filter(s => s !== 'none').length
const totalActiveFilterCount = activeGenreCount + activePlatformCount + activeTagCount
const displayNovels = isAuthorSearchMode
? novels
: novelStatus === 'favorites'
? [...favorites].sort((a, b) => {
if (favSort === 'title') return a.title.localeCompare(b.title)
if (favSort === 'unread') return (unreadCounts[b.id] || 0) - (unreadCounts[a.id] || 0)
return 0
})
: novelStatus === 'downloads'
? Object.values(downloadedNovels).map(d => d.novel)
: novelStatus === 'history'
? Object.entries(readHistory)
.sort((a, b) => ((b[1] as any).readAt || 0) - ((a[1] as any).readAt || 0))
.map(([novelId, ep]) => {
const found = favorites.find(f => f.id === novelId)
const historyNovel = (ep as any).novelInfo as Novel | undefined
const title = found?.title || historyNovel?.title || (ep as any).novelTitle || novelId
return found || historyNovel || { id: novelId, title, author: '', status: '', episodeCount: 0, genre: '', thumbnailUrl: '', platform: '', paid: '' }
}).filter(Boolean)
: novels
const isReaderWebViewActive = !!readerUrlRef.current && step === 'loading'
return (
<SafeAreaProvider>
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
<Modal visible={showWebViewReader} animationType="slide" presentationStyle="fullScreen">
<SafeAreaView style={[{ flex: 1, backgroundColor: '#fff' }, isDarkMode && { backgroundColor: '#121212' }]}>
<View style={[styles.webviewReaderHeader, isDarkMode && styles.webviewReaderHeaderDark]}>
<TouchableOpacity onPress={() => setShowWebViewReader(false)}>
<Text style={[styles.webviewReaderClose, isDarkMode && styles.textDark]}>← 닫기</Text>
</TouchableOpacity>
<Text numberOfLines={1} style={[styles.webviewReaderTitle, isDarkMode && styles.textDark]}>
{webViewReaderTitle}
</Text>
<TouchableOpacity onPress={() => readerWebviewRef.current?.reload()}>
<Text style={{ fontSize: 18 }}>🔄</Text>
</TouchableOpacity>
</View>
<WebView
ref={readerWebviewRef}
source={{ uri: webViewReaderUrl }}
style={{ flex: 1 }}
javaScriptEnabled={true}
domStorageEnabled={true}
sharedCookiesEnabled={true}
thirdPartyCookiesEnabled={true}
cacheEnabled={true}
originWhitelist={['*']}
userAgent={webViewCustomUA}
setSupportMultipleWindows={false}
/>
</SafeAreaView>
</Modal>
<Modal visible={showCaptchaWebView} animationType="slide" presentationStyle="pageSheet">
<SafeAreaView style={[{ flex: 1 }, isDarkMode && { backgroundColor: '#121212' }]}>
<View style={[styles.webviewReaderHeader, isDarkMode && styles.webviewReaderHeaderDark]}>
<TouchableOpacity onPress={() => {
setShowCaptchaWebView(false)
setCaptchaPendingEpisode(null)
if (isBatchActiveRef.current) cancelBatchDownload()
}}>
<Text style={[styles.webviewReaderClose, isDarkMode && styles.textDark]}>✕ 취소</Text>
</TouchableOpacity>
<Text numberOfLines={1} style={[styles.webviewReaderTitle, isDarkMode && styles.textDark]}>
🛡 보안 확인 후 아래 버튼을 누르세요
</Text>
<TouchableOpacity
style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: '#007AFF', borderRadius: 14 }}
onPress={() => {
setShowCaptchaWebView(false)
if (captchaPendingEpisode) {
if (isBatchActiveRef.current) {
downloadQueueRef.current.unshift(captchaPendingEpisode)
batchFailedRef.current = batchFailedRef.current.filter(e => e.id !== captchaPendingEpisode.id)
batchDoneRef.current = Math.max(0, batchDoneRef.current - 1)
setCaptchaPendingEpisode(null)
setTimeout(() => processBatchQueue(), 600)
} else if (downloadOnlyEpisodeRef.current === null && !isBatchActiveRef.current && step === 'reader') {
const ep = captchaPendingEpisode
setCaptchaPendingEpisode(null)
setTimeout(() => openReader(ep), 600)
} else {
const ep = captchaPendingEpisode
setCaptchaPendingEpisode(null)
setTimeout(() => downloadEpisodeOnly(ep), 600)
}
}
}}
>
<Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 13 }}>통과 완료 →</Text>
</TouchableOpacity>
</View>
<WebView
source={{ uri: captchaPendingEpisode
? (captchaPendingEpisode.href.startsWith('http') ? captchaPendingEpisode.href : `${baseDomain}${captchaPendingEpisode.href}`)
: baseDomain
}}
style={{ flex: 1 }}
javaScriptEnabled={true}
domStorageEnabled={true}
sharedCookiesEnabled={true}
thirdPartyCookiesEnabled={true}
cacheEnabled={true}
originWhitelist={['*']}
userAgent={webViewCustomUA}
setSupportMultipleWindows={false}
/>
</SafeAreaView>
</Modal>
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
setTimeout(() => {
webviewRef.current?.injectJavaScript(buildNovelsJS(1, novelStatus, genreStates, platformStates, tagStates, appliedSearchQuery, novelSort))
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
source={{ uri: readerUrlRef.current && step === 'loading' ? readerUrlRef.current : `${baseDomain}${isInertia ? '/' : '/novel'}` }}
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
onLoadEnd={(event) => {
const currentUrl = readerUrlRef.current
const loadedUrl = event?.nativeEvent?.url || ''
if (isInertia && currentUrl && loadedUrl) {
const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0] || '/'
if (pathOf(currentUrl) === pathOf(loadedUrl)) {
setTimeout(() => {
if (readerUrlRef.current === currentUrl) {
webviewRef.current?.injectJavaScript(makeFetchBodyInertiaJS(currentUrl))
}
}, 120)
}
return
}
if (currentUrl && /\/novel\/[^/?#]+\/[^/?#]+/.test(currentUrl)) {
setTimeout(() => {
webviewRef.current?.injectJavaScript(READER_DIAGNOSTIC_JS)
}, 1200)
}
}}
injectedJavaScriptBeforeContentLoaded={INJECTED_BEFORE_CONTENT(debugMode, isInertia && USE_EB_INTERCEPT)}
/>
</Animated.View>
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
{!isInertia && (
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
</View>)}
<TouchableOpacity style={[styles.clearBtn, isDarkMode && styles.btnDarkGrey]} onPress={clearAllFilters}>
<Text style={[styles.clearBtnText, isDarkMode && styles.textDark]}>모든 필터 초기화 ({totalActiveFilterCount}개 선택됨)</Text>
</TouchableOpacity>
<Text style={styles.genreHint}>{isInertia ? '선택 = 포함 ✓, 다시 누르면 해제' : '1번 선택 = 포함 ✓ 2번 선택 = 제외 ✕ 3번 선택 = 해제'}</Text>
<ScrollView contentContainerStyle={styles.genreGrid}>
{(isInertia ? INERTIA_GENRES : FILTER_DATA[filterModalTab]).map(item => {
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
<View style={[styles.settingsBox, isDarkMode && styles.settingsBoxDark, { maxHeight: '88%' }]}>
<ScrollView keyboardShouldPersistTaps="handled">
<Text style={[styles.settingsTitle, isDarkMode && styles.textDark]}>설정</Text>
<View style={styles.settingItem}>
<Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>다크 모드</Text>
<TouchableOpacity style={[styles.toggleBtn, isDarkMode && styles.toggleBtnActive]} onPress={toggleDarkMode}>
<Text style={styles.toggleBtnText}>{isDarkMode ? 'ON' : 'OFF'}</Text>
</TouchableOpacity>
</View>
<View style={styles.settingItem}>
<Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>디버그 모드</Text>
<TouchableOpacity style={[styles.toggleBtn, debugMode && styles.toggleBtnActive]} onPress={toggleDebugMode}>
<Text style={styles.toggleBtnText}>{debugMode ? 'ON' : 'OFF'}</Text>
</TouchableOpacity>
</View>
<View style={styles.settingItemVertical}>
<Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>현재 사이트 주소 수정 (주소가 바뀌었을 때)</Text>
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
<View style={styles.settingItemVertical}>
<Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>사이트 목록 (현재: {activeSite.name})</Text>
{sites.map(x => (
<View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6, gap: 6 }}>
<TouchableOpacity
style={{ flex: 1, padding: 10, borderRadius: 8, backgroundColor: x.id === activeSiteId ? '#007AFF' : (isDarkMode ? '#2c2c2c' : '#f0f0f0') }}
onPress={() => switchSite(x.id)}>
<Text style={{ fontWeight: '600', color: x.id === activeSiteId ? '#fff' : (isDarkMode ? '#e0e0e0' : '#333') }}>
{x.name} {x.parser === 'inertia' ? '(Inertia형)' : '(기본형)'}
</Text>
<Text style={{ fontSize: 11, color: x.id === activeSiteId ? '#dbeaff' : '#999' }}>{x.url}</Text>
</TouchableOpacity>
{x.id !== 'main' && (
<TouchableOpacity onPress={() => removeSite(x.id)}><Text style={{ fontSize: 18 }}>🗑</Text></TouchableOpacity>
)}
</View>
))}
<Text style={{ fontSize: 11, color: '#999', marginTop: 4 }}>
새 사이트는 아래에서 추가하고, 같은 사이트의 주소가 바뀐 경우는 위 '주소 수정'을 쓰세요(데이터 유지).
</Text>
<TextInput style={[styles.domainInput, isDarkMode && styles.domainInputDark, { marginTop: 6 }]}
value={newSiteName} onChangeText={setNewSiteName} placeholder="새 사이트 이름"
placeholderTextColor={isDarkMode ? '#666' : '#999'} />
<TextInput style={[styles.domainInput, isDarkMode && styles.domainInputDark, { marginTop: 6 }]}
value={newSiteUrl} onChangeText={setNewSiteUrl} placeholder="https://..."
placeholderTextColor={isDarkMode ? '#666' : '#999'} autoCapitalize="none" autoCorrect={false} />
<View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
{(['inertia', 'ntk'] as const).map(pk => (
<TouchableOpacity key={pk}
style={[styles.sortBtn, newSiteParser === pk && styles.sortBtnActive, isDarkMode && newSiteParser !== pk && styles.btnDarkGrey]}
onPress={() => setNewSiteParser(pk)}>
<Text style={[styles.sortBtnText, newSiteParser === pk && styles.sortBtnTextActive, isDarkMode && newSiteParser !== pk && styles.textDark]}>
{pk === 'inertia' ? 'Inertia형(북코)' : '기본형(NTK)'}
</Text>
</TouchableOpacity>
))}
</View>
<TouchableOpacity style={[styles.clearCacheBtnAction, { backgroundColor: '#34C759', marginTop: 8 }]} onPress={addSite}>
<Text style={styles.clearCacheBtnText}>+ 사이트 추가</Text>
</TouchableOpacity>
</View>
<View style={[styles.settingItemVertical, { borderTopWidth: 1, borderTopColor: isDarkMode ? '#2c2c2c' : '#eee', paddingTop: 16 }]}>
<Text style={[styles.settingLabel, isDarkMode && styles.textDark]}>읽음 기록 초기화</Text>
<TouchableOpacity style={[styles.clearCacheBtnAction, { backgroundColor: '#FF3B30' }]} onPress={async () => {
try {
await AsyncStorage.removeItem(sk('novelReadEpisodes'))
await AsyncStorage.removeItem(sk('novelReadHistory'))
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
</ScrollView>
</View>
</View>
</Modal>
<View style={{ flex: 1 }}>
{step === 'loading' && (
<View style={[styles.center, { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10, backgroundColor: isDarkMode ? 'rgba(18,18,18,0.3)' : 'rgba(255,255,255,0.3)' }]}>
<ActivityIndicator size="large" color="#007AFF" />
<Text style={[{ marginTop: 12 }, isDarkMode && styles.textDark]}>
{downloadOnlyEpisode ? `${downloadOnlyEpisode.num} ${downloadOnlyEpisode.title} 다운로드 중...` : isAuthorSearchMode ? `'${authorSearchName}' 작가 검색 중...` : '데이터 로딩 중...'}
</Text>
{batchProgress && (
<Text style={[{ marginTop: 6, fontSize: 13, color: '#007AFF', fontWeight: '600' }]}>
전체 다운로드 {batchProgress.done}/{batchProgress.total}
</Text>
)}
{batchProgress ? (
<TouchableOpacity
style={[styles.loadingBackBtn, isDarkMode && styles.btnDarkGrey]}
onPress={cancelBatchDownload}
>
<Text style={[styles.loadingBackBtnText, isDarkMode && styles.textDark]}>■ 중단</Text>
</TouchableOpacity>
) : readerUrlRef.current ? (
<TouchableOpacity
style={[styles.loadingBackBtn, isDarkMode && styles.btnDarkGrey]}
onPress={() => {
readerUrlRef.current = ''
downloadOnlyEpisodeRef.current = null
downloadInProgressRef.current = false
setDownloadOnlyEpisode(null)
setStep('episodes')
}}
>
<Text style={[styles.loadingBackBtnText, isDarkMode && styles.textDark]}>← 에피소드 목록으로</Text>
</TouchableOpacity>
) : isAuthorSearchMode ? (
<TouchableOpacity
style={[styles.loadingBackBtn, isDarkMode && styles.btnDarkGrey]}
onPress={() => {
setIsAuthorSearchMode(false)
setAuthorSearchName('')
setIsMoreLoading(false)
setStep('list')
}}
>
<Text style={[styles.loadingBackBtnText, isDarkMode && styles.textDark]}>← 취소</Text>
</TouchableOpacity>
) : null}
</View>
)}
{step === 'reader' && selectedEpisode && (
<View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10, backgroundColor: isDarkMode ? '#121212' : '#fff' }}>
{readerLoadFailed ? (
<View style={styles.center}>
<Text style={[{ fontSize: 15, marginBottom: 6 }, isDarkMode && styles.textDark]}>본문을 불러오지 못했습니다.</Text>
<Text style={[{ fontSize: 12, color: '#999', marginBottom: 20, textAlign: 'center', paddingHorizontal: 32 }]}>
보안 캡챠가 뜬 경우, 웹뷰에서 직접 통과한 뒤 다시 시도해주세요.
</Text>
<TouchableOpacity
style={[styles.navButton, { marginBottom: 10 }]}
onPress={() => goToEpisode(selectedEpisode)}
>
<Text style={styles.navButtonText}>🔄 다시 시도</Text>
</TouchableOpacity>
{selectedEpisode && selectedEpisode.href && !isInertia ? (
<TouchableOpacity
style={[styles.navButton, { marginBottom: 10, backgroundColor: '#FF9500' }]}
onPress={() => {
const url = selectedEpisode.href.startsWith('http')
? selectedEpisode.href
: `${baseDomain}${selectedEpisode.href}`
setCaptchaPendingEpisode(selectedEpisode)
setShowCaptchaWebView(true)
}}
>
<Text style={styles.navButtonText}>🛡 캡챠 통과 후 재시도</Text>
</TouchableOpacity>
) : null}
<TouchableOpacity onPress={() => setStep('episodes')}>
<Text style={[{ fontSize: 14, color: '#007AFF' }]}>← 에피소드 목록으로</Text>
</TouchableOpacity>
</View>
) : (
<ScrollView
ref={readerScrollRef}
style={styles.readerScroll}
contentContainerStyle={styles.readerContentFixed}
scrollEventThrottle={16}
onScroll={(event) => {
handleScrollEvent(event);
const yOffset = event.nativeEvent.contentOffset.y;
scheduleReadingPositionSave(yOffset);
}}
onScrollEndDrag={(event) => {
flushReadingPositionSave(event.nativeEvent.contentOffset.y);
}}
onMomentumScrollEnd={(event) => {
flushReadingPositionSave(event.nativeEvent.contentOffset.y);
}}
onContentSizeChange={(w, h) => setContentHeight(h)}
onLayout={(e) => setScrollViewHeight(e.nativeEvent.layout.height)}
>
<TouchableOpacity activeOpacity={1} onPress={() => setShowReaderUI(!showReaderUI)}>
{splitTextForRender(readerText).map((chunk, idx) => (
<Text
key={`main_chunk_${idx}`}
style={[styles.readerText, isDarkMode && styles.readerTextDark, { fontSize: readerFontSize, lineHeight: readerFontSize * 1.65 }]}
>
{chunk}
{'\n'}
</Text>
))}
{readerChapters.map((chapter, index) => (
<View key={`chapter_${chapter.episode.id}_${index}`}>
<View style={[styles.chapterDivider, isDarkMode && styles.chapterDividerDark]}>
<View style={styles.chapterDividerLine} />
<Text style={[styles.chapterDividerText, isDarkMode && styles.textDarkGrey]}>
{chapter.episode.num} {chapter.episode.title}
</Text>
<View style={styles.chapterDividerLine} />
</View>
{splitTextForRender(chapter.text).map((chunk, idx) => (
<Text
key={`chapter_${chapter.episode.id}_${index}_chunk_${idx}`}
style={[styles.readerText, isDarkMode && styles.readerTextDark, { fontSize: readerFontSize, lineHeight: readerFontSize * 1.65 }]}
>
{chunk}
{'\n'}
</Text>
))}
</View>
))}
</TouchableOpacity>
</ScrollView>
)}
{showReaderUI && !readerLoadFailed && (
<View style={[styles.readerHeaderBar, isDarkMode && styles.readerHeaderBarDark]}>
<TouchableOpacity style={styles.backBtn} onPress={() => setStep('episodes')}>
<Text style={styles.backText}>← 목록</Text>
</TouchableOpacity>
<Text numberOfLines={1} style={[styles.readerHeaderTitle, isDarkMode && styles.textDark]}>
{selectedEpisode.num} {selectedEpisode.title}
</Text>
{!isOfflineMode && (
<TouchableOpacity
style={{ paddingHorizontal: 6, paddingVertical: 6 }}
onPress={() => {
if (!selectedEpisode) return;
const url = selectedEpisode.href.startsWith('http')
? selectedEpisode.href
: `${baseDomain}${selectedEpisode.href}`;
setWebViewReaderUrl(url);
setWebViewReaderTitle(`${selectedEpisode.num} ${selectedEpisode.title}`);
setShowWebViewReader(true);
}}
>
<Text style={{ fontSize: 16 }}>🌐</Text>
</TouchableOpacity>
)}
<TouchableOpacity
style={{ paddingHorizontal: 10, paddingVertical: 6 }}
onPress={() => {
Alert.alert('본문 저장', '저장 방식을 선택하세요', [
{
text: '📋 클립보드 복사',
onPress: async () => {
let fullText = readerText
readerChapters.forEach(chapter => {
fullText += '\n' + '─'.repeat(20) + '\n' + chapter.episode.num + ' ' + chapter.episode.title + '\n' + '─'.repeat(20) + '\n' + chapter.text
})
await Clipboard.setStringAsync(fullText)
Alert.alert('복사 완료', '본문이 클립보드에 복사됐습니다.')
}
},
{
text: '📄 TXT 파일로 저장',
onPress: async () => {
try {
const fileName = `${selectedNovel?.title}_${selectedEpisode.num}.txt`.replace(/[\/:*?"<>|]/g, '_')
const cache = (FileSystem as any).cacheDirectory as string
const filePath = cache + fileName
let fullText = readerText
readerChapters.forEach(chapter => {
fullText += '\n' + '─'.repeat(20) + '\n' + chapter.episode.num + ' ' + chapter.episode.title + '\n' + '─'.repeat(20) + '\n' + chapter.text
})
await (FileSystem as any).writeAsStringAsync(filePath, fullText, {
encoding: 'utf8'
})
const canShare = await Sharing.isAvailableAsync()
if (canShare) {
await Sharing.shareAsync(filePath, { mimeType: 'text/plain', dialogTitle: fileName })
} else {
Alert.alert('오류', '파일 공유를 지원하지 않는 기기입니다.')
}
} catch (e: any) {
Alert.alert('오류', `파일 저장에 실패했습니다.\n${e?.message || ''}`)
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
{showReaderUI && !readerLoadFailed && (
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
onPress={() => goToEpisode(episodes[currentEpIndex + 1])}
>
<Text style={[styles.navButtonText, !hasPrev && styles.disabledBtnText]}>이전화</Text>
</TouchableOpacity>
<TouchableOpacity
style={[styles.navButton, isDarkMode && styles.btnDarkGrey]}
onPress={() => { if (selectedEpisode) goToEpisode(selectedEpisode) }}
>
<Text style={[styles.navButtonText, isDarkMode && styles.textDark]}>🔄</Text>
</TouchableOpacity>
<TouchableOpacity
style={[styles.navButton, !hasNext && styles.disabledBtn, !hasNext && isDarkMode && styles.disabledBtnDark]}
disabled={!hasNext}
onPress={() => goToEpisode(episodes[currentEpIndex - 1])}
>
<Text style={[styles.navButtonText, !hasNext && styles.disabledBtnText]}>다음화</Text>
</TouchableOpacity>
</View>
</View>
)}
</View>
)}
{step === 'episodes' && selectedNovel && (
<View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10, backgroundColor: isDarkMode ? '#121212' : '#fff' }}>
{isPreparingFullDownload && (
<View style={[styles.center, { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 30, backgroundColor: isDarkMode ? 'rgba(18,18,18,0.92)' : 'rgba(255,255,255,0.92)' }]}>
<ActivityIndicator size="large" color="#007AFF" />
<Text style={[{ marginTop: 12, fontSize: 14, fontWeight: '600' }, isDarkMode && styles.textDark]}>
전체 회차 목록을 불러오는 중...
</Text>
<Text style={[{ marginTop: 4, fontSize: 13, color: '#007AFF' }]}>
현재 {prepareFullDownloadCount}화 확인됨
</Text>
<TouchableOpacity
style={[styles.loadingBackBtn, isDarkMode && styles.btnDarkGrey]}
onPress={cancelPrepareFullDownload}
>
<Text style={[styles.loadingBackBtnText, isDarkMode && styles.textDark]}>■ 중단</Text>
</TouchableOpacity>
</View>
)}
<View style={[
styles.modalHeader,
isDarkMode && styles.modalHeaderDark,
{
paddingHorizontal: 8,
height: 60,
borderBottomWidth: 1,
flexDirection: 'row',
alignItems: 'center',
justifyContent: 'space-between'
}
]}>
<TouchableOpacity
style={{ paddingHorizontal: 8, height: 60, justifyContent: 'center', alignItems: 'flex-start', minWidth: 60 }}
onPress={goBackToList}
>
<Text style={[styles.backText, { fontSize: 16, fontWeight: '600' }]}>← 목록</Text>
</TouchableOpacity>
<Text numberOfLines={1} style={[
{ fontSize: 16, fontWeight: 'bold', flex: 1, textAlign: 'center', marginHorizontal: 4 },
isDarkMode ? styles.textDark : { color: '#333' }
]}>
{selectedNovel.title}
</Text>
<View style={{ flexDirection: 'row', alignItems: 'center', height: 60 }}>
{!isOfflineMode && (
<TouchableOpacity
style={{ width: 40, height: 40, justifyContent: 'center', alignItems: 'center' }}
onPress={() => {
if (!selectedNovel) return;
setWebViewReaderUrl(isInertia ? `${baseDomain}/${encodeURIComponent(selectedNovel.id)}` : `${baseDomain}/novel/${selectedNovel.id}`);
setWebViewReaderTitle(selectedNovel.title);
setShowWebViewReader(true);
}}
>
<Text style={{ fontSize: 20 }}>🌐</Text>
</TouchableOpacity>
)}
<TouchableOpacity
style={{ width: 40, height: 40, justifyContent: 'center', alignItems: 'center' }}
onPress={() => toggleFavorite(selectedNovel)}
>
<Text style={{ fontSize: 22, lineHeight: 24 }}>
{favorites.some(fav => fav.id === selectedNovel.id) ? '⭐' : '☆'}
</Text>
</TouchableOpacity>
<TouchableOpacity
style={{ width: 40, height: 40, justifyContent: 'center', alignItems: 'center' }}
onPress={() => setShowEpMenu(true)}
>
<Text style={[{ fontSize: 20, lineHeight: 24 }, isDarkMode && styles.textDark]}>⋯</Text>
</TouchableOpacity>
</View>
</View>
<Modal visible={showEpMenu} transparent animationType="fade" onRequestClose={() => setShowEpMenu(false)}>
<TouchableOpacity style={styles.epMenuOverlay} activeOpacity={1} onPress={() => setShowEpMenu(false)}>
<View style={[styles.epMenuBox, isDarkMode && styles.settingsBoxDark]}>
<TouchableOpacity style={styles.epMenuItem} onPress={async () => {
setShowEpMenu(false)
const newReadEpisodes = { ...readEpisodes }
episodes.forEach(ep => { newReadEpisodes[`${selectedNovel.id}_${ep.id}`] = true })
setReadEpisodes(newReadEpisodes)
await AsyncStorage.setItem(sk('novelReadEpisodes'), JSON.stringify(newReadEpisodes))
const lastEp = [...episodes].sort((a, b) => parseInt(b.num) - parseInt(a.num))[0]
if (lastEp) {
const entry: any = { ...lastEp, readAt: Date.now(), novelTitle: selectedNovel.title, novelInfo: selectedNovel }
const newHistory = { ...readHistory, [selectedNovel.id]: entry }
setReadHistory(newHistory)
await AsyncStorage.setItem(sk('novelReadHistory'), JSON.stringify(newHistory))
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
await AsyncStorage.setItem(sk('novelReadEpisodes'), JSON.stringify(newReadEpisodes))
const newHistory = { ...readHistory }
delete newHistory[selectedNovel.id]
setReadHistory(newHistory)
await AsyncStorage.setItem(sk('novelReadHistory'), JSON.stringify(newHistory))
}}>
<Text style={[styles.epMenuItemText, { color: '#FF3B30' }]}>✕ 모두 안읽음 처리</Text>
</TouchableOpacity>
<View style={[styles.epMenuDivider, isDarkMode && styles.borderDark]} />
<TouchableOpacity style={styles.epMenuItem} onPress={() => {
setShowEpMenu(false)
setDownloadPreference(selectedNovel.id, !downloadEnabled[downloadKey(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)], selectedNovel.sourceSiteId || activeSiteId)
}}>
<Text style={[styles.epMenuItemText, isDarkMode && styles.textDark]}>
{downloadEnabled[downloadKey(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)] ? '💾 자동 다운로드 끄기' : '💾 자동 다운로드 켜기'}
</Text>
</TouchableOpacity>
{!isOfflineMode && (
<>
<View style={[styles.epMenuDivider, isDarkMode && styles.borderDark]} />
<TouchableOpacity style={styles.epMenuItem} onPress={() => {
setShowEpMenu(false)
confirmBatchDownload()
}}>
<Text style={[styles.epMenuItemText, isDarkMode && styles.textDark]}>
📦 전체 에피소드 다운로드
</Text>
</TouchableOpacity>
</>
)}
{sites.filter(x => x.id !== activeSiteId).map(x => (
<View key={x.id}>
<View style={[styles.epMenuDivider, isDarkMode && styles.borderDark]} />
<TouchableOpacity style={styles.epMenuItem}
onPress={() => switchSite(x.id, { searchTitle: selectedNovel.title })}>
<Text style={[styles.epMenuItemText, isDarkMode && styles.textDark]}>🔁 {x.name}에서 찾기</Text>
</TouchableOpacity>
</View>
))}
</View>
</TouchableOpacity>
</Modal>
<ScrollView style={{ flex: 1 }}>
<View style={[styles.detailHeader, isDarkMode && styles.detailHeaderDark]}>
<View style={{ flexDirection: 'row', gap: 14, marginBottom: 12 }}>
<View style={[styles.detailThumbnailContainer, isDarkMode && styles.detailThumbnailContainerDark]}>
<Text style={{ fontSize: 32, color: '#ccc' }}>📖</Text>
{selectedNovel.thumbnailUrl ? (
<Thumb
uri={toAbsUrl(selectedNovel.thumbnailUrl, baseDomain)}
baseDomain={baseDomain}
ua={webViewCustomUA}
style={StyleSheet.absoluteFill}
/>
) : null}
</View>
<View style={{ flex: 1, justifyContent: 'center' }}>
<Text style={[styles.title, isDarkMode && styles.textDark, { marginBottom: 6 }]}>{selectedNovel.title}</Text>
<Text style={[styles.authorTag, isDarkMode && styles.textDarkGrey, { marginBottom: 0 }]}>
{selectedNovel.author ? (
<Text onPress={() => searchByAuthor(selectedNovel.author)} style={styles.authorTagLink}>
{selectedNovel.author}
</Text>
) : selectedNovel.author}
{selectedNovel.author && selectedNovel.genre ? ' · ' : ''}{selectedNovel.genre}
</Text>
<Text style={[styles.authorTag, isDarkMode && styles.textDarkGrey, { marginTop: 4, marginBottom: 0 }]}>
총 {episodes.length || selectedNovel.episodeCount || 0}화
</Text>
</View>
</View>
{novelDetail && (
<View style={[styles.infoBox, isDarkMode && styles.infoBoxDark]}>
<Text style={[styles.descriptionText, isDarkMode && styles.textDark]}>{novelDetail.description}</Text>
{novelDetail.tags ? <Text style={styles.tagsText}>{novelDetail.tags}</Text> : null}
</View>
)}
{isOfflineMode && (
<Text style={{ marginTop: 8, fontSize: 12, color: '#888' }}>📥 저장된 파일에서 바로 불러오는 오프라인 보기입니다.</Text>
)}
</View>
<View style={styles.actionRow}>
<TouchableOpacity style={[styles.actionButton, isDarkMode && styles.btnDarkGrey]} onPress={() => {
const firstEp = [...episodes].sort((a, b) => parseInt(a.num) - parseInt(b.num))[0]
if (firstEp) goToEpisode(firstEp)
}}>
<Text style={[styles.actionButtonText, isDarkMode && styles.textDark]}>1화부터</Text>
</TouchableOpacity>
{readHistory[selectedNovel.id] && (!isOfflineMode || getDownloadedEntry(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)?.episodes[readHistory[selectedNovel.id].id]) && (
<TouchableOpacity style={[styles.actionButton, styles.resumeButton]} onPress={() => goToEpisode(readHistory[selectedNovel.id])}>
<Text style={styles.resumeButtonText}>이어서 보기 ({readHistory[selectedNovel.id].num})</Text>
</TouchableOpacity>
)}
</View>
{episodes.map((item, index) => {
const isRead = readEpisodes[`${selectedNovel.id}_${item.id}`]
const isLastRead = readHistory[selectedNovel.id]?.id === item.id
const paidLabel = item.paid === 'free' ? null : item.paid === 'partial' ? '🔸' : item.paid === 'paid' ? '💎' : null
const paidStyle = item.paid === 'partial' ? styles.badgePartial : item.paid === 'paid' ? styles.badgePaid : null
const isDownloaded = !!getDownloadedEntry(selectedNovel.id, selectedNovel.sourceSiteId || activeSiteId)?.episodes[item.id]
return (
<TouchableOpacity key={`ep_${item.id}_${index}`} style={[styles.card, isDarkMode && styles.borderDark]} onPress={() => goToEpisode(item)}>
<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
{isRead && <Text style={styles.readDot}>●</Text>}
<Text style={[styles.novelTitle, isDarkMode && styles.textDark, isLastRead && styles.readNovelTitle, { flex: 1 }]}>
{isInertia ? (item.title.trim() === '외전' ? `${item.title.trim()} ${item.num}` : (item.title.trim() || item.num)) : `${item.num} ${item.title}`}
</Text>
{paidLabel && (
<View style={[styles.paidBadge, paidStyle]}>
<Text style={styles.paidBadgeText}>{paidLabel}</Text>
</View>
)}
{!isOfflineMode && (
<TouchableOpacity
style={styles.epDownloadBtn}
onPress={() => {
if (isDownloaded) {
Alert.alert('다시 받기', `${item.num} ${item.title}\n이미 저장된 화입니다. 다시 받을까요?`, [
{ text: '취소', style: 'cancel' },
{ text: '다시 받기', onPress: () => downloadEpisodeOnly(item) }
])
} else {
downloadEpisodeOnly(item)
}
}}
>
<Text style={{ fontSize: 14 }}>{isDownloaded ? '✅' : '📥'}</Text>
</TouchableOpacity>
)}
{isOfflineMode && (
<>
<TouchableOpacity style={styles.epDownloadBtn} onPress={() => redownloadEpisode(item)}>
<Text style={{ fontSize: 14 }}>🔄</Text>
</TouchableOpacity>
<TouchableOpacity style={styles.epDownloadBtn} onPress={() => {
Alert.alert('삭제', `${item.num} ${item.title}\n저장된 파일을 삭제할까요?`, [
{ text: '취소', style: 'cancel' },
{ text: '삭제', style: 'destructive', onPress: () => deleteEpisodeDownload(selectedNovel.id, item.id, selectedNovel.sourceSiteId || activeSiteId) }
])
}}>
<Text style={{ fontSize: 14, color: '#FF3B30' }}>🗑</Text>
</TouchableOpacity>
</>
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
{!isOfflineMode && isAutoLoadingAllEpisodes && !isPreparingFullDownload && (
<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 20 }}>
<ActivityIndicator size="small" color="#007AFF" />
<Text style={[{ fontSize: 12, color: '#999' }]}>나머지 회차 자동으로 불러오는 중... ({episodes.length}화)</Text>
</View>
)}
{!isOfflineMode && hasOlderEpisodes && !isAutoLoadingAllEpisodes && !isPreparingFullDownload && (
<TouchableOpacity
style={[styles.actionButton, { margin: 16 }, isDarkMode && styles.btnDarkGrey]}
disabled={isLoadingOlderEpisodes}
onPress={loadOlderEpisodes}
>
{isLoadingOlderEpisodes ? (
<ActivityIndicator size="small" color="#007AFF" />
) : (
<Text style={[styles.actionButtonText, isDarkMode && styles.textDark]}>이전 회차 더 보기</Text>
)}
</TouchableOpacity>
)}
</ScrollView>
</View>
)}
<View style={{ flex: 1, opacity: step === 'list' ? 1 : 0, pointerEvents: step === 'list' ? 'auto' : 'none' }}>
<View style={[styles.listHeaderRow, { justifyContent: 'space-between' }]}>
<Text style={[styles.listTitle, isDarkMode && styles.textDark]}>📚 NTK 소설</Text>
<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
<TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => setViewMode(v => v === 'list' ? 'thumbnail' : 'list')}>
<Text style={{ fontSize: 16 }}>{viewMode === 'list' ? '▦' : '☰'}</Text>
</TouchableOpacity>
{novelStatus === 'favorites' && (
<TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => { refreshUnreadCounts(); startFavoritesRefresh() }}>
<Text style={{ fontSize: 16 }}>🔄</Text>
</TouchableOpacity>
)}
{novelStatus === 'history' && (
<TouchableOpacity style={[styles.settingsToggleBtn, isDarkMode && styles.btnDarkGrey]} onPress={() => {
Alert.alert('히스토리 초기화', '모든 히스토리를 삭제하시겠습니까?', [
{ text: '취소', style: 'cancel' },
{ text: '삭제', style: 'destructive', onPress: async () => {
setReadHistory({})
await AsyncStorage.setItem(sk('novelReadHistory'), JSON.stringify({}))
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
{sites.length > 1 && novelStatus !== 'downloads' && (
<ScrollView horizontal showsHorizontalScrollIndicator={false}
style={{ flexGrow: 0, marginBottom: 8 }}
contentContainerStyle={{ paddingHorizontal: 16, gap: 6 }}>
{sites.map(x => (
<TouchableOpacity key={x.id}
style={[styles.sortBtn, x.id === activeSiteId && styles.sortBtnActive, isDarkMode && x.id !== activeSiteId && styles.btnDarkGrey]}
onPress={() => switchSite(x.id)}>
<Text style={[styles.sortBtnText, x.id === activeSiteId && styles.sortBtnTextActive, isDarkMode && x.id !== activeSiteId && styles.textDark]}>
{x.name}
</Text>
</TouchableOpacity>
))}
</ScrollView>
)}
{isAuthorSearchMode && (
<View style={[styles.authorSearchBanner, isDarkMode && styles.authorSearchBannerDark]}>
<Text style={[styles.authorSearchBannerText, isDarkMode && styles.textDark]} numberOfLines={1}>
✍️ '{authorSearchName}' 작가 검색결과{!authorSearchExact ? ' (유사 검색)' : ''}
</Text>
<TouchableOpacity onPress={exitAuthorSearch} style={styles.authorSearchBannerCloseBtn}>
<Text style={styles.authorSearchBannerCloseText}>✕ 닫기</Text>
</TouchableOpacity>
</View>
)}
{!isAuthorSearchMode && (
<>
<ScrollView
horizontal
showsHorizontalScrollIndicator={false}
style={[styles.tabScrollRow, isDarkMode && styles.tabContainerDark]}
contentContainerStyle={{ paddingHorizontal: 12, gap: 6, alignItems: 'center' }}
>
{[
{ label: '내 서재', value: 'favorites' },
{ label: '히스토리', value: 'history' },
{ label: '다운로드', value: 'downloads' },
{ label: '연재', value: 'ongoing-or-hiatus' },
{ label: '완결', value: 'completed' },
...(isInertia ? [{ label: '전체', value: 'all' }] : []),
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
{novelStatus === 'favorites' && favRefreshProgress && (
<Text style={{ fontSize: 12, color: '#007AFF', paddingHorizontal: 16, paddingBottom: 6 }}>
🔄 서재 정보 갱신 중 {favRefreshProgress.done}/{favRefreshProgress.total}
</Text>
)}
{isInertia && novelStatus !== 'favorites' && novelStatus !== 'history' && novelStatus !== 'downloads' && (
<View style={[styles.sortBarRow, isDarkMode && styles.sortBarRowDark]}>
{[
{ label: '최신순', value: 'latest' },
{ label: '북마크순', value: 'bookmark' },
{ label: '조회수순', value: 'views' },
{ label: '평점순', value: 'rating' },
].map(x => {
const active = (novelSort || 'latest') === x.value
return (
<TouchableOpacity
key={x.value}
style={[styles.sortBtn, active && styles.sortBtnActive, isDarkMode && !active && styles.btnDarkGrey]}
onPress={() => switchSort(x.value)}
>
<Text style={[styles.sortBtnText, active && styles.sortBtnTextActive, isDarkMode && !active && styles.textDark]}>
{x.label}
</Text>
</TouchableOpacity>
)
})}
</View>
)}
{!isInertia && novelStatus !== 'favorites' && novelStatus !== 'history' && novelStatus !== 'downloads' && (
<ScrollView
horizontal
showsHorizontalScrollIndicator={false}
style={[styles.sortBarRowScroll, isDarkMode && styles.sortBarRowDark]}
contentContainerStyle={{ gap: 8, alignItems: 'center' }}
>
{[
{ label: '최신순', value: '' },
{ label: '신작', value: 'fresh' },
{ label: '조회순', value: 'views' },
{ label: '북마크순', value: 'hot' },
{ label: '평점순', value: 'rating' },
{ label: '화수순', value: 'episodes' },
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
</ScrollView>
)}
{novelStatus !== 'downloads' && (
<>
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
const label = (isInertia ? INERTIA_GENRES : FILTER_DATA.genres).find(g => g.value === value)?.label ?? value
return (
<TouchableOpacity key={`g-${value}`} style={[styles.selectedGenreTag, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('genres', value)}>
<Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
</TouchableOpacity>
)
})}
{Object.entries(platformStates).map(([value, state]) => {
const label = FILTER_DATA.platforms.find(p => p.value === value)?.label ?? value
return (
<TouchableOpacity key={`p-${value}`} style={[styles.selectedGenreTag, { backgroundColor: '#34C759' }, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('platforms', value)}>
<Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
</TouchableOpacity>
)
})}
{Object.entries(tagStates).map(([value, state]) => {
const label = FILTER_DATA.tags.find(t => t.value === value)?.label ?? value
return (
<TouchableOpacity key={`t-${value}`} style={[styles.selectedGenreTag, { backgroundColor: '#5856D6' }, state === 'exclude' && styles.selectedGenreTagExclude]} onPress={() => removeSingleFilter('tags', value)}>
<Text style={styles.selectedGenreTagText}>{state === 'include' ? '✓ ' : '✕ '}{label} ×</Text>
</TouchableOpacity>
)
})}
</ScrollView>
)}
</>
)}
</>
)}
<FlatList
ref={listScrollRef}
key={`${viewMode}_${novelStatus === 'downloads' ? 'dl' : 'normal'}`}
data={displayNovels}
keyExtractor={(item, index) => `novel_${item.id}_${index}`}
numColumns={viewMode === 'thumbnail' && novelStatus !== 'downloads' ? 3 : 1}
onScroll={e => { savedScrollOffset.current = e.nativeEvent.contentOffset.y }}
scrollEventThrottle={16}
refreshing={isRefreshing}
onRefresh={handleRefresh}
renderItem={({ item }) => {
const isFav = favorites.some(fav => fav.id === item.id)
const unread = unreadCounts[item.id] || 0
const isCompleted = item.status === 'completed'
if (novelStatus === 'downloads') {
const sourceSiteId = item.sourceSiteId || activeSiteId
const entry = getDownloadedEntry(item.id, sourceSiteId)
const epCount = entry ? Object.keys(entry.episodes).length : 0
const isOn = !!downloadEnabled[downloadKey(item.id, sourceSiteId)]
const sourceSite = sites.find(site => site.id === sourceSiteId)
const sourceLabel = sourceSiteId === 'main' ? '뉴토끼' : (sourceSite?.name || '기타')
return (
<View style={[styles.cardContainer, isDarkMode && styles.borderDark]}>
<TouchableOpacity style={{ flex: 1, padding: 16 }} onPress={() => viewDownloadedEpisodes(item)}>
<Text style={[styles.novelTitle, isDarkMode && styles.textDark]}>{item.title}</Text>
<Text style={[styles.novelAuthor, isDarkMode && styles.textDarkGrey]}>
{sourceLabel} · {item.author ? `${item.author} · ` : ''}저장된 화 {epCount}개{isOn ? ' · 자동저장 ON' : ' · 자동저장 OFF'}
</Text>
</TouchableOpacity>
<TouchableOpacity style={styles.favoriteListBtn} disabled={isZipping} onPress={() => shareNovelZip(item.id, sourceSiteId)}>
<Text style={{ fontSize: 18 }}>{isZipping ? '⏳' : '📦'}</Text>
</TouchableOpacity>
<TouchableOpacity style={[styles.favoriteListBtn, { paddingLeft: 0 }]} onPress={() => {
Alert.alert('삭제', `'${item.title}'의 다운로드된 파일을 모두 삭제할까요?`, [
{ text: '취소', style: 'cancel' },
{ text: '삭제', style: 'destructive', onPress: () => deleteNovelDownload(item.id, sourceSiteId) }
])
}}>
<Text style={{ fontSize: 18, color: '#FF3B30' }}>🗑</Text>
</TouchableOpacity>
</View>
)
}
if (viewMode === 'thumbnail') {
return (
<TouchableOpacity
style={[styles.thumbCard, isDarkMode && styles.thumbCardDark]}
onPress={() => fetchEpisodes(item)}
onLongPress={() => toggleFavorite(item)}
>
<View style={[styles.thumbImageContainer, isDarkMode && styles.thumbImageContainerDark]}>
<Text style={{ fontSize: 28, color: '#999' }}>📖</Text>
{item.thumbnailUrl ? (
<Thumb
uri={toAbsUrl(item.thumbnailUrl, baseDomain)}
baseDomain={baseDomain}
ua={webViewCustomUA}
style={StyleSheet.absoluteFill}
/>
) : null}
{((item.badges && item.badges.length > 0) || isCompleted) && (
<View style={{ position: 'absolute', top: 5, right: 5, alignItems: 'flex-end', gap: 3 }}>
{(item.badges || []).map((badge: string) => (
<Text key={`${item.id}_${badge}`} style={{ overflow: 'hidden', borderRadius: 3, paddingHorizontal: 5, paddingVertical: 3, color: '#fff', fontSize: 9, lineHeight: 11, fontWeight: '700', backgroundColor: badge === '19' ? '#DC2626' : badge === 'BL' ? '#4F46E5' : '#EC4899' }}>{badge}</Text>
))}
{isCompleted && <Text style={{ overflow: 'hidden', borderRadius: 3, paddingHorizontal: 5, paddingVertical: 3, color: '#fff', fontSize: 9, lineHeight: 11, fontWeight: '700', backgroundColor: '#059669' }}>완결</Text>}
</View>
)}
</View>
{unread > 0 && (
<View style={styles.thumbUnreadBadge}>
<Text style={styles.thumbUnreadBadgeText}>+{unread}</Text>
</View>
)}
{isFav && <Text style={styles.thumbFavStar}>⭐</Text>}
<View style={{ flexDirection: 'row', gap: 3, marginTop: 3 }}>
{item.paid === 'free' && <Text style={[styles.paidTag, styles.paidTagFree]}>무료</Text>}
{item.paid === 'paid' && <Text style={[styles.paidTag, styles.paidTagPaid]}>💎</Text>}
</View>
<Text numberOfLines={2} style={[styles.thumbTitle, isDarkMode && styles.textDark]}>{item.title}</Text>
<Text numberOfLines={1} style={{ fontSize: 10, color: isDarkMode ? '#AAA' : '#777', marginTop: 2 }}>
{item.episodeLabel || (item.episodeCount ? `${item.episodeCount}화` : '')}
</Text>
</TouchableOpacity>
)
}
return (
<View style={[styles.cardContainer, isDarkMode && styles.borderDark]}>
<TouchableOpacity style={{ flex: 1, padding: 16 }} onPress={() => fetchEpisodes(item)}>
<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
<Text style={[styles.novelTitle, isDarkMode && styles.textDark]}>{item.title}</Text>
{(item.badges || []).map((badge: string) => (
<Text key={`${item.id}_list_${badge}`} style={{ overflow: 'hidden', borderRadius: 3, paddingHorizontal: 5, paddingVertical: 3, color: '#fff', fontSize: 10, fontWeight: '700', backgroundColor: badge === '19' ? '#DC2626' : badge === 'BL' ? '#4F46E5' : '#EC4899' }}>{badge}</Text>
))}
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
{[item.author, item.genre, item.episodeLabel || (item.episodeCount ? `${item.episodeCount}화` : '')].filter(Boolean).join(' · ')}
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
<TouchableOpacity style={styles.favoriteListBtn} onPress={() => {
if (isFav) {
toggleFavorite(item)
} else if (novelStatus === 'history' && !item.thumbnailUrl && !item.episodeCount) {
addHistoryItemToFavorites(item)
} else {
toggleFavorite(item)
}
}}>
<Text style={{ fontSize: 20 }}>{isFav ? '⭐' : '☆'}</Text>
</TouchableOpacity>
{novelStatus === 'history' && (
<TouchableOpacity style={[styles.favoriteListBtn, { paddingLeft: 0 }]} onPress={async () => {
const newHistory = { ...readHistory }
delete newHistory[item.id]
setReadHistory(newHistory)
await AsyncStorage.setItem(sk('novelReadHistory'), JSON.stringify(newHistory))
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
{novelStatus === 'favorites' ? '서재가 비어있습니다. 작품을 즐겨찾기(⭐) 해보세요!' :
novelStatus === 'downloads' ? '다운로드된 소설이 없습니다. 에피소드 목록에서 다운로드를 켜고 화를 읽으면 자동 저장됩니다.' :
'검색 결과가 없습니다.'}
</Text>
</View>
) : undefined}
onEndReached={(!isAuthorSearchMode && novelStatus === 'favorites') ? undefined : loadMoreNovels}
onEndReachedThreshold={0.1}
ListFooterComponent={isMoreLoading && hasMore && (isAuthorSearchMode || novelStatus !== 'favorites') ? <ActivityIndicator style={{ margin: 20 }} /> : undefined}
/>
</View>
</View>
</SafeAreaView>
</SafeAreaProvider>
)
}
const styles = StyleSheet.create({
container: { flex: 1, backgroundColor: '#fff' },
webview: { flex: 1 },
webviewVisible: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 999, backgroundColor: '#fff' },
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
detailThumbnailContainer: { width: 90, height: 128, borderRadius: 8, backgroundColor: '#e0e0e0', overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
detailThumbnailContainerDark: { backgroundColor: '#333' },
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
sortBarRowScroll: { height: 44, flexDirection: 'row', paddingHorizontal: 16, backgroundColor: '#fff' },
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
thumbImageContainer: { width: '100%', aspectRatio: 0.7, borderRadius: 6, backgroundColor: '#f0f0f0', overflow: 'hidden', justifyContent: 'center', alignItems: 'center', marginBottom: 4 },
thumbImageContainerDark: { backgroundColor: '#2c2c2c' },
thumbTitle: { fontSize: 11, marginTop: 2, textAlign: 'center', color: '#333', width: '100%' },
thumbFavStar: { position: 'absolute', top: 8, right: 8, fontSize: 12 },
thumbUnreadBadge: { position: 'absolute', top: 8, left: 8, backgroundColor: '#FF3B30', borderRadius: 10, paddingHorizontal: 5, paddingVertical: 2 },
thumbUnreadBadgeText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
epMenuOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'flex-start', alignItems: 'flex-end', paddingTop: 100, paddingRight: 12 },
epMenuBox: { backgroundColor: '#fff', borderRadius: 12, minWidth: 180, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, elevation: 8 },
epMenuItem: { paddingHorizontal: 18, paddingVertical: 14 },
epMenuItemText: { fontSize: 15, fontWeight: '500', color: '#333' },
epMenuDivider: { height: 1, backgroundColor: '#eee', marginHorizontal: 8 },
epDownloadBtn: { paddingHorizontal: 6, paddingVertical: 2 },
tabScrollRow: { height: 44, backgroundColor: '#f5f5f5', borderBottomWidth: 1, borderBottomColor: '#eee' },
authorTagLink: { textDecorationLine: 'underline', color: '#007AFF' },
authorSearchBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginBottom: 12, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: '#eaf2ff', borderRadius: 10 },
authorSearchBannerDark: { backgroundColor: '#1c2733' },
authorSearchBannerText: { fontSize: 14, fontWeight: '600', color: '#007AFF', flex: 1, marginRight: 10 },
authorSearchBannerCloseBtn: { paddingHorizontal: 10, paddingVertical: 5, backgroundColor: '#007AFF', borderRadius: 14 },
authorSearchBannerCloseText: { color: '#fff', fontSize: 12, fontWeight: '600' },
chapterDivider: { flexDirection: 'row', alignItems: 'center', marginVertical: 32, paddingHorizontal: 8 },
chapterDividerDark: {},
chapterDividerLine: { flex: 1, height: 1, backgroundColor: '#ddd' },
chapterDividerText: { fontSize: 13, fontWeight: '600', color: '#999', marginHorizontal: 12, textAlign: 'center' },
nextChapterLoader: { alignItems: 'center', paddingVertical: 40 },
webviewReaderHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#eee', backgroundColor: '#fff' },
webviewReaderHeaderDark: { backgroundColor: '#1a1a1a', borderBottomColor: '#2c2c2c' },
webviewReaderClose: { fontSize: 16, color: '#007AFF', fontWeight: 'bold' },
webviewReaderTitle: { flex: 1, fontSize: 14, fontWeight: '600', textAlign: 'center', marginHorizontal: 10 },
})