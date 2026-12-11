import { postRoute } from '../shared/types.js';
import { extractPost, findPost } from './extract.js';
let routeKey = '';
let loadingSince = Date.now();
let lastSignature = '';
let debounce;
let loadingTimer;
function detect() {
    const route = postRoute(location.href);
    const key = route?.id ?? '';
    if (key !== routeKey) {
        routeKey = key;
        loadingSince = Date.now();
        clearTimeout(loadingTimer);
        loadingTimer = key ? window.setTimeout(publishChange, 4100) : undefined;
    }
    if (!route)
        return { state: 'other' };
    const article = findPost(document, route);
    if (article) {
        const post = extractPost(article, route);
        if (post.text || post.hasMedia || post.quotedText || post.truncated)
            return { state: 'found', post };
    }
    if (Date.now() - loadingSince < 4000)
        return { state: 'loading' };
    return { state: article ? 'no-text' : 'unavailable' };
}
function publishChange() {
    const info = detect();
    const signature = JSON.stringify([routeKey, info.state, info.post && { ...info.post, extractedAt: 0 }]);
    if (signature === lastSignature)
        return;
    lastSignature = signature;
    void chrome.runtime.sendMessage({ type: 'x-context-changed' }).catch(() => { });
}
function schedule() {
    debounce ??= window.setTimeout(() => {
        debounce = undefined;
        publishChange();
    }, 180);
}
const observer = new MutationObserver(schedule);
function start() {
    observer.observe(document.documentElement, {
        subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ['href', 'hidden', 'aria-hidden', 'data-testid', 'data-tweet-id', 'data-status-id', 'lang', 'dir']
    });
    window.addEventListener('popstate', schedule);
    publishChange();
}
window.addEventListener('pagehide', () => {
    observer.disconnect();
    clearTimeout(debounce);
    debounce = undefined;
    clearTimeout(loadingTimer);
    window.removeEventListener('popstate', schedule);
});
window.addEventListener('pageshow', event => {
    if (event.persisted) {
        lastSignature = '';
        routeKey = '';
        start();
    }
});
chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('panel.html') ||
        !message || typeof message !== 'object' || !('type' in message))
        return;
    if (message.type === 'detect')
        respond(detect());
});
start();
