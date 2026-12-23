import type { FilterState } from '../types'

export const buildInertiaListUrl = (
page: number,
status: string,
genreStates: Record<string, FilterState>,
platformStates: Record<string, FilterState>,
adultFilter: string,
sort: string,
keyword: string = '',
translatedList: boolean = false
) => {
const parts: string[] = []
if (keyword) parts.push(`keyword=${encodeURIComponent(keyword)}`)
if (status !== 'all') {
const statusKo = status === 'completed' ? '완결' : '연재중'
parts.push(`status=${encodeURIComponent(statusKo)}`)
}

const includedGenres = Object.entries(genreStates)
.filter(([, state]) => state === 'include')
.map(([value]) => value)

const excludedGenres = Object.entries(genreStates)
.filter(([, state]) => state === 'exclude')
.map(([value]) => value)

const selectedPlatforms = Object.entries(platformStates)
.filter(([, state]) => state === 'include')
.map(([value]) => value)

if (includedGenres.length) {
parts.push(`genre=${encodeURIComponent(includedGenres.join(','))}`)
}
if (excludedGenres.length) {
parts.push(`xgenre=${encodeURIComponent(excludedGenres.join(','))}`)
}
if (adultFilter === '1' || adultFilter === '0') {
parts.push(`adult=${adultFilter}`)
}
if (selectedPlatforms.length) {
parts.push(`platform=${encodeURIComponent(selectedPlatforms.join(','))}`)
}

parts.push(`sort=${sort || 'latest'}`)
parts.push(`page=${page}`)
return (translatedList ? '/번역소설?' : '/?') + parts.join('&')
}
export const makeFetchNovelsInertiaJS = (
page: number,
status: string,
genreStates: Record<string, FilterState>,
platformStates: Record<string, FilterState>,
adultFilter: string,
sort: string,
keyword: string = '',
translatedList: boolean = false
) => {
const url = buildInertiaListUrl(
page, status, genreStates, platformStates, adultFilter, sort, keyword, translatedList
)
return `(function() {
fetch(${JSON.stringify(url)}, { headers: { 'Accept': 'text/html' } })
.then(function(r) { return r.text(); })
.then(function(html) {
var doc = new DOMParser().parseFromString(html, 'text/html');
var el = doc.querySelector('script[data-page]');
var props = JSON.parse(el.textContent).props;
function getBookkorPlatform(slug) {
var expected = '/' + encodeURIComponent(String(slug || ''));
var links = doc.querySelectorAll('a[href]');
for (var li = 0; li < links.length; li++) {
var href = links[li].getAttribute('href') || '';
if (href !== expected && href.indexOf(expected + '?') !== 0 && href.indexOf(expected + '#') !== 0) continue;
var node = links[li];
for (var depth = 0; node && depth < 8; depth++, node = node.parentElement) {
var badge = null;
try { badge = node.querySelector('[class*="left-1.5"][class*="absolute"] span[title]'); } catch (e) {}
if (badge) {
var label = String(badge.getAttribute('title') || badge.textContent || '').trim();
if (label) return label;
}
}
}
return '';
}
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
var platform = getBookkorPlatform(it.slug) || String(it.platform || it.platform_name || '').trim();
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
  platform: platform,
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
export const makeFetchEpisodesInertiaJS = (slug: string) => `(function() {
var base = '/' + encodeURIComponent(${JSON.stringify(slug)});
function getPageObj(html) {
var doc = new DOMParser().parseFromString(html, 'text/html');
var el = doc.querySelector('script[data-page]');
if (!el) {
var title = String(doc.title || '');
var bodyText = String(doc.body && (doc.body.innerText || doc.body.textContent) || '').replace(/\\s+/g, ' ').trim();
var challengeText = title + ' ' + bodyText.slice(0, 2500) + ' ' + String(html || '').slice(0, 2500);
var challengeSelector = !!doc.querySelector(
'iframe[src*="challenges.cloudflare.com"], #cf-challenge-running, .cf-turnstile, input[name="cf-turnstile-response"], [id*="challenge-form"]'
);

var bookkorCaptchaSelector = !!doc.querySelector(
'main[role="status"] #bx, main[role="status"] #im, main[role="status"] #ok, main[role="status"] button.c[aria-label], #bx #im, #bx button.c'
);

var bookkorCaptchaScript = false;
try {
var scripts = doc.querySelectorAll('script');
for (var si = 0; si < scripts.length; si++) {
var scriptText = String(scripts[si].textContent || '');
if (scriptText.indexOf('/_pz') !== -1 || scriptText.indexOf('/_pz/v') !== -1) {
bookkorCaptchaScript = true;
break;
}
}
} catch (e) {}

var bookkorCaptchaText = /자동 수집 프로그램인지 확인하고 있습니다|칸을 모두 고른 뒤 확인을 눌러 주세요/i.test(challengeText);

var bookkorCaptchaDetected =
bookkorCaptchaSelector || (bookkorCaptchaScript && bookkorCaptchaText);

var challengeDetected =
bookkorCaptchaDetected ||
challengeSelector ||
/just a moment|checking your browser|verify you are human|verify that you are human|security check|attention required|cloudflare|cf-chl-|turnstile|captcha/i.test(challengeText);
var diagnostic = {
url: location.href,
title: title,
bodyPreview: bodyText.slice(0, 700),
challengeDetected: challengeDetected
};
if (challengeDetected) {
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'captchaRequired',
diagnostic: diagnostic
}));
return null;
}
throw new Error('data-page 없음; title=' + title + '; body=' + bodyText.slice(0, 350));
}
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
if (!page) return;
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
export const makeFetchBodyInertiaJS = (href: string) => `(function() {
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
export const BOOKKOR_DEFAULT_KID = '933d2d7f'
export const BOOKKOR_DEFAULT_KEY = '0d517ad14f5b43f7192545ba1c48843c57707671961ac8d0469e5cd5ffd9d9a9'
export const makeFetchBodyInertiaFastJS = (href: string, kid: string, key: string) => `(function() {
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
function isBookkorCaptcha(markup) {
var html = String(markup || '');
var captchaHint = /자동 수집 프로그램인지 확인하고 있습니다|Automated access, scraping and AI training are not permitted/i;
// CAPTCHA 안내 문구가 없으면 DOM 파싱을 생략한다.
if (!captchaHint.test(html)) return false;
var doc = new DOMParser().parseFromString(html, 'text/html');
var marker = captchaHint.test(doc.body ? doc.body.textContent : '');
return !!(doc.querySelector('main[role="status"] #bx img#im') &&
doc.querySelector('main[role="status"] #ok') && marker);
}
function notifyCaptcha(stage, status) {
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'captchaRequired',
diagnostic: { stage: stage, href: ${JSON.stringify(href)}, status: status || null }
}));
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
if (isBookkorCaptcha(html)) { notifyCaptcha('episode-html'); return; }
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
if (isBookkorCaptcha(res.text)) { notifyCaptcha('episode-body', res.status); return; }
var text = parseResult(res);
if (text.length >= 80) { done(text); return; }
info.status = res.status;
info.respPreview = res.text.slice(0, 200);
if (res.status !== 409 && res.status !== 419) { fallback('eb-short:' + text.length, info); return; }
return refreshKeys(html).then(function(nk) {
if (!nk || (nk.kid === KID && nk.k === KEY)) { info.keysChanged = false; fallback('eb-rejected', info); return; }
return postBody(epId, ticket, nk.kid, nk.k).then(function(res2) {
if (isBookkorCaptcha(res2.text)) { notifyCaptcha('episode-body-retry', res2.status); return; }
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
export const makeFetchNovelInfoInertiaJS = (slug: string, errorType: string = 'error') => `(function() {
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
