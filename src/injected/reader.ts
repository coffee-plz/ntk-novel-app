export const NETWORK_DIAGNOSTICS = `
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
export const EB_INTERCEPT_JS = `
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
function notifyCaptcha(reason, detail) {
window.ReactNativeWebView.postMessage(JSON.stringify({
type: 'captchaRequired',
diagnostic: Object.assign({ stage: 'eb-response', reason: reason, href: location.href }, detail || {})
}));
}
function inspectBodyResponse(raw, body, text) {
// 정상 본문에서는 큰 응답 문자열을 합치거나 DOMParser를 실행하지 않는다.
var rawText = String(raw || '');
var html = String(body && body.html || '');
var bodyText = String(body && body.text || '');
if (rawText.includes('자동 수집 프로그램인지 확인하고 있습니다') ||
rawText.includes('Automated access, scraping and AI training are not permitted')) {
return { reason: 'captcha-marker' };
}
// CAPTCHA DOM 파싱은 응답에 전용 표식이 있을 때만 수행한다.
var doc = null;
var domSource = html || rawText;
var hasCaptchaDomHint =
(domSource.indexOf('id="bx"') !== -1 || domSource.indexOf("id='bx'") !== -1) &&
(domSource.indexOf('id="ok"') !== -1 || domSource.indexOf("id='ok'") !== -1) &&
(domSource.indexOf('role="status"') !== -1 || domSource.indexOf("role='status'") !== -1);
if (hasCaptchaDomHint) {
try { doc = new DOMParser().parseFromString(domSource, 'text/html'); } catch (e) {}
if (doc && doc.querySelector('main[role="status"] #bx img#im') && doc.querySelector('main[role="status"] #ok')) {
return { reason: 'captcha-dom-marker' };
}
}
// 회차 목록 문구가 실제 추출 텍스트에 있을 때만 제목/링크를 추가 검사한다.
var hasMoreLabel = /다음\\s*회차\\s*더\\s*보기|다음\\s*회차\\s*보기/.test(text);
if (hasMoreLabel) {
var episodeTitles = (String(text || '').match(/(?:^|\\n)\\s*\\d+\\s*화\\s*[^\\n]{1,100}/g) || []).length;
var episodeLinks = 0;
// 제목이 충분히 검출되지 않은 경우에만 HTML을 파싱해 링크 수를 확인한다.
if (episodeTitles < 3 && html) {
if (!doc) {
try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch (e) {}
}
if (doc) {
try {
var links = doc.querySelectorAll('a[href]');
for (var i = 0; i < links.length; i++) {
var href = links[i].getAttribute('href') || '';
if (/\\/\\d+-ep-\\d+|\\/[^/]+-ep-\\d+/i.test(href)) episodeLinks++;
if (episodeLinks >= 2) break;
}
} catch (e) {}
}
}
if (episodeLinks >= 2 || episodeTitles >= 3) {
return { reason: 'episode-list-instead-of-body', episodeLinks: episodeLinks, episodeTitles: episodeTitles, preview: String(text || '').slice(0, 240) };
}
}
return null;
}
function deliver(raw, timing) {
try {
if (window.__novelBodySent) return;
var convertStarted = performance.now();
var parsed = JSON.parse(raw) || {};
var body = parsed.body || {};
var text = bodyToText(body);
var convertMs = Math.round(performance.now() - convertStarted);
var invalid = inspectBodyResponse(raw, body, text);
if (invalid) {
window.__novelBodySent = true;
console.log('[BOOKKOR_BODY_REJECTED]', JSON.stringify(invalid));
notifyCaptcha(invalid.reason, invalid);
return;
}
if (text.length < 80) return;
window.__novelBodySent = true;
var detail = Object.assign({}, timing || {}, { convertMs: convertMs, textLength: text.length, totalMs: Math.round(performance.now() - (timing && timing.startedAt || convertStarted)) });
console.log('[BOOKKOR_BODY_TIMING]', JSON.stringify(detail));
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'reader', text: text, viaEb: true, url: location.href, timing: detail }));
} catch (e) { console.log('[BOOKKOR_BODY_TIMING_ERROR]', String(e && e.message || e)); }
}
function isEb(u) { return /\\/_eb\\/\\d+/.test(String(u || '')); }
var of = window.fetch;
if (of) {
window.fetch = function(input, init) {
var url = typeof input === 'string' ? input : ((input && input.url) || '');
var startedAt = performance.now();
var p = of.apply(this, arguments);
if (isEb(url)) {
window.__ebPending = (window.__ebPending || 0) + 1;
var dec = function() { window.__ebPending = Math.max(0, (window.__ebPending || 1) - 1); };
p.then(function(r) {
var responseAt = performance.now();
if (r.status !== 200) {
console.log('[BOOKKOR_BODY_TIMING]', JSON.stringify({ transport: 'fetch', status: r.status, requestMs: Math.round(responseAt - startedAt) }));
dec(); return;
}
r.clone().text().then(function(t) {
var readAt = performance.now();
dec();
deliver(t, { transport: 'fetch', status: r.status, requestMs: Math.round(responseAt - startedAt), responseReadMs: Math.round(readAt - responseAt), responseLength: t.length, startedAt: startedAt });
}).catch(dec);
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
var startedAt = performance.now();
window.__ebPending = (window.__ebPending || 0) + 1;
x.addEventListener('loadend', function() { window.__ebPending = Math.max(0, (window.__ebPending || 1) - 1); });
x.addEventListener('load', function() {
var responseAt = performance.now();
if (x.status !== 200) {
console.log('[BOOKKOR_BODY_TIMING]', JSON.stringify({ transport: 'xhr', status: x.status, requestMs: Math.round(responseAt - startedAt) }));
return;
}
var t = '';
try { t = typeof x.responseText === 'string' ? x.responseText : ''; } catch (e) {}
deliver(t, { transport: 'xhr', status: x.status, requestMs: Math.round(responseAt - startedAt), responseReadMs: 0, responseLength: t.length, startedAt: startedAt });
});
}
return os.apply(this, arguments);
};
} catch (e) {}
})(); true;
`
export const INJECTED_BEFORE_CONTENT = (enableNetworkLogging: boolean, enableEbIntercept: boolean = false) => `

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
export const EXTRACT_OPENED_SHADOW_JS = `
(function() {
function reportCaptchaDiagnostic(stage, detail) {
try {
if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'captchaDiagnostic', stage: stage, detail: detail || {}, url: location.href }));
}
} catch (e) {}
}
reportCaptchaDiagnostic('extract-start', { readyState: document.readyState, bodyTextLength: (document.body && (document.body.innerText || document.body.textContent) || '').length });
console.log('[CAPTCHA_EXTRACT_START]', location.href);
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
reportCaptchaDiagnostic('reader-message-sending', { textLength: text ? text.trim().length : 0 });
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
if (!window.__captchaExtractContextReported) {
window.__captchaExtractContextReported = true;
var capturedForReport = window.__novelCapturedShadowRoots || [];
reportCaptchaDiagnostic('reader-context-found', {
capturedShadowRootCount: capturedForReport.length,
documentReaderSelectors: !!document.querySelector('#novel_content, article.novel-viewer, .novel-epub-rendered'),
bodyTextLength: (document.body && (document.body.innerText || document.body.textContent) || '').length
});
}
observeCapturedRoots();
var text = getBestText();
if (!window.__captchaExtractResultReported) {
window.__captchaExtractResultReported = true;
reportCaptchaDiagnostic('first-extraction-result', { textLength: text.length, minLength: minLength, checkCount: checkCount });
}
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
} catch (e) {
reportCaptchaDiagnostic('scan-error', { error: String(e && e.message || e), checkCount: checkCount });
}
if (!hasReaderContext() && !window.__captchaExtractNoContextReported) {
window.__captchaExtractNoContextReported = true;
reportCaptchaDiagnostic('reader-context-not-found', {
readyState: document.readyState,
bodyTextLength: (document.body && (document.body.innerText || document.body.textContent) || '').length,
capturedShadowRootCount: (window.__novelCapturedShadowRoots || []).length,
checkCount: checkCount
});
}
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
export const READER_DIAGNOSTIC_JS = `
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
// 에피소드 이어붙이기(append) 추출 스크립트. App.tsx의 onNavigationStateChange에서 분리됨.
export const makeAppendEpisodeJS = (epJson: string) => `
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
`
