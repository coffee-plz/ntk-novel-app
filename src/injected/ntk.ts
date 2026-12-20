import type { FilterState } from '../types'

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
export const buildFilterParams = (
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
export const makeFetchNovelsJS = (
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
fetch(${JSON.stringify(url)}, { headers: { 'Accept': 'text/html' } })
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
export const makeFetchEpisodesJS = (novelId: string) => {
const novelIdLiteral = JSON.stringify(novelId)
return `(function() {
${THUMB_HELPER}
function parseItem(li) {
var epNum = li.getAttribute('data-ep') || '';
var epId = li.getAttribute('data-episode-id') || '';
var a = li.querySelector('a.novel-ep-link');
var href = a ? a.getAttribute('href') : ('/novel/' + ${novelIdLiteral} + '/' + epId);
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
fetch('/novel/' + encodeURIComponent(${novelIdLiteral}))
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
}
export const makeFetchOlderEpisodesJS = (novelId: string, cursor: string) => {
const novelIdLiteral = JSON.stringify(novelId)
const cursorLiteral = JSON.stringify(cursor)
return `(function() {
var novelId = ${novelIdLiteral};
var cursor = ${cursorLiteral};
fetch('/api/novel/' + encodeURIComponent(novelId) + '/episodes/window?direction=older&cursor=' + encodeURIComponent(cursor), {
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
href: '/novel/' + encodeURIComponent(novelId) + '/' + encodeURIComponent(String(it.id)),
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
}
export const makeFetchNovelInfoJS = (novelId: string, errorType: string = 'error') => {
const novelIdLiteral = JSON.stringify(novelId)
const errorTypeLiteral = JSON.stringify(errorType)
return `(function() {
${THUMB_HELPER}
var novelId = ${novelIdLiteral};
fetch('/novel/' + encodeURIComponent(novelId))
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
id: novelId,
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
window.ReactNativeWebView.postMessage(JSON.stringify({ type: ${errorTypeLiteral}, id: novelId, message: e.message }));
});
})(); true;`
}
export const makeFetchAuthorSearchJS = (author: string, page: number, kind: 'author' | 'title' = 'author') => {
const exactUrl = kind === 'title'
? `/search?q=${encodeURIComponent(author).replace(/'/g, '%27')}&kind=novel&page=${page}`
: `/search?q=${encodeURIComponent(author).replace(/'/g, '%27')}&kind=novel&field=author&match=exact&page=${page}`
const fallbackUrl = `/search?q=${encodeURIComponent(author).replace(/'/g, '%27')}&kind=novel&page=${page}`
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
author: exactFlag && ${kind === 'author'} ? ${authorLiteral} : '',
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
fetch(${JSON.stringify(exactUrl)}, { headers: { 'Accept': 'text/html' } })
.then(r => r.text())
.then(function(html) {
var doc = parser.parseFromString(html, 'text/html');
var items = parseList(doc, true);
if (items.length > 0) { sendResult(items, true); return; }
return fetch(${JSON.stringify(fallbackUrl)}, { headers: { 'Accept': 'text/html' } })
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
