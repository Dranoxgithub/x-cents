import {
  chatDestination, isStyle, postRoute, styles, type Detection,
  type PostContext, type ReplySession, type Result, type Route,
  type Settings, type Style, type Target
} from '../shared/types.js';
import { chatGPTHandoff } from '../providers/chatgpt-handoff.js';
import { generationBlocker, sameTarget, sessionFrom } from './state.js';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('Missing panel element: ' + id);
  return node as T;
}

const ui = {
  detection: element('detection'), postDetail: element('post-detail'),
  author: element('author'), url: element<HTMLAnchorElement>('post-url'),
  text: element('post-text'), toggle: element<HTMLButtonElement>('toggle-text'),
  quote: element('quote'), warning: element('post-warning'),
  manual: element<HTMLDetailsElement>('manual'), manualContext: element<HTMLTextAreaElement>('manual-context'),
  workflow: element('workflow'), opinion: element<HTMLTextAreaElement>('opinion'),
  style: element<HTMLSelectElement>('style'),
  returnToPost: element<HTMLAnchorElement>('return-to-post'),
  generate: element<HTMLButtonElement>('generate'), generationHint: element('generation-hint'),
  regenerate: element<HTMLButtonElement>('regenerate'),
  clear: element<HTMLButtonElement>('clear'),
  fallback: element('prompt-fallback'), prompt: element<HTMLTextAreaElement>('prompt'),
  copyPrompt: element<HTMLButtonElement>('copy-prompt'), openChat: element<HTMLButtonElement>('open-chat'),
  settings: element<HTMLFormElement>('settings'), settingsButton: element<HTMLButtonElement>('settings-button'),
  destination: element<HTMLInputElement>('destination'), defaultStyle: element<HTMLSelectElement>('default-style'),
  settingsStatus: element('settings-status'), resetSettings: element<HTMLButtonElement>('reset-settings'),
  status: element('status'), storageError: element('storage-error'),
  confirmation: element<HTMLDialogElement>('confirmation'), confirmationText: element('confirmation-text'),
  confirmAction: element<HTMLButtonElement>('confirm-action')
};

const defaults: Settings = { destination: '', defaultStyle: 'succinct' };
const emptyDetection: Detection = { state: 'loading' };
let settings = { ...defaults };
let windowId: number;
let target: Target | null = null;
let route: Route | null = null;
let draftRoute: Route | null = null;
let detection = emptyDetection;
let session: ReplySession | null = null;
let transition = false;
let expanded = false;
let busy = false;
let pageVersion = 0;
let refreshId = 0;
let fallbackChat: string | null = null;
let retry: number | undefined;
const writes = new Map<string, Promise<void>>();
let settingsSaving = false;

function say(message: string) {
  ui.status.textContent = message;
}

function confirmAction(message: string, label: string): Promise<boolean> {
  if (ui.confirmation.open) return Promise.resolve(false);
  ui.confirmationText.textContent = message;
  ui.confirmAction.textContent = label;
  ui.confirmation.returnValue = 'cancel';
  ui.confirmation.showModal();
  return new Promise(resolve => ui.confirmation.addEventListener('close', () =>
    resolve(ui.confirmation.returnValue === 'confirm'), { once: true }));
}

function storageError() {
  ui.storageError.hidden = false;
  ui.storageError.textContent = 'Local storage failed. Copy any text you want to keep before closing the panel.';
}

function saveSession(value: ReplySession | null, postId: string) {
  const key = 'session:' + postId;
  const previous = writes.get(key) ?? Promise.resolve();
  const write = previous.catch(() => {}).then(() => value ?
    chrome.storage.local.set({ [key]: value }) : chrome.storage.local.remove(key));
  writes.set(key, write);
  void write.catch(storageError).finally(() => {
    if (writes.get(key) === write) writes.delete(key);
  });
}

function edit(patch: Partial<ReplySession>) {
  if (!session || transition) return;
  session = { ...session, ...patch, updatedAt: Date.now() };
  saveSession(session, session.postId);
  renderControls();
}

function populateSession() {
  ui.opinion.value = session?.opinion ?? '';
  ui.style.value = session?.style ?? settings.defaultStyle;
  ui.manualContext.value = session?.manualContext ?? '';
  ui.manual.open = Boolean(session?.manualContext);
  renderControls();
}

function contextForPrompt(): PostContext | null {
  if (!route || !target || session?.postId !== route.id || transition) return null;
  const post = detection.post;
  const manualText = session.manualContext;
  if (manualText.trim()) {
    return { ...route, ...post, text: manualText, hasMedia: post?.hasMedia ?? false, extractedAt: Date.now() };
  }
  return post && !post.truncated ? post : null;
}

function renderControls() {
  const ready = Boolean(session && !transition);
  const reason = generationBlocker({
    busy, onPost: Boolean(target), opinion: session?.opinion ?? '',
    hasContext: Boolean(contextForPrompt()), detection
  });
  if (ui.generationHint.textContent !== reason) ui.generationHint.textContent = reason;
  ui.generationHint.hidden = !reason;
  ui.workflow.hidden = !ready;
  ui.generate.disabled = ui.regenerate.disabled = !ready || Boolean(reason);
  ui.openChat.disabled = busy;
  ui.clear.disabled = busy;
}

function renderDetection() {
  ui.postDetail.hidden = !route;
  ui.returnToPost.hidden = Boolean(route || !draftRoute || draftRoute.id !== session?.postId);
  if (!ui.returnToPost.hidden && draftRoute) {
    ui.returnToPost.href = draftRoute.url;
    ui.returnToPost.textContent = draftRoute.authorHandle
      ? `Open ${draftRoute.authorHandle}’s post` : 'Open the original X post';
  }
  ui.manualContext.disabled = transition;
  if (!route) {
    ui.detection.textContent = session
      ? 'Copy the reply in ChatGPT, then return to the X post to paste it.'
      : 'Open an individual X post to get started.';
    renderControls();
    return;
  }
  const post = detection.post;
  ui.author.textContent = post?.authorHandle || route.authorHandle || 'Author unavailable';
  ui.url.href = route.url;
  ui.url.textContent = route.url;
  ui.detection.textContent = {
    found: post?.text ? 'Post detected.' : 'Post matched. No original post text was detected.',
    disconnected: 'Extension could not connect to this X tab. Refresh the tab if it was already open at installation.',
    unavailable: 'Could not match a visible X post to this status URL.',
    'no-text': 'Post matched, but X cents could not read its text.',
    loading: 'Waiting for X to load the post…',
    other: 'Post context unavailable.'
  }[detection.state];
  const text = post?.text ?? '';
  const characters = Array.from(text);
  const long = characters.length > 250;
  ui.text.textContent = long && !expanded ? characters.slice(0, 250).join('') + '…' : text;
  ui.text.hidden = !text;
  ui.toggle.hidden = !long;
  ui.toggle.textContent = expanded ? 'Show excerpt' : 'Show full text';
  ui.toggle.setAttribute('aria-expanded', String(expanded));
  ui.quote.hidden = !post?.quotedText;
  ui.quote.textContent = post?.quotedText ? 'Quoted post\n' + post.quotedText : '';
  const warnings = [];
  if (post?.truncated) warnings.push('Expand the post on X or enter the full text manually.');
  if (post?.hasMedia) warnings.push('Media detected. The prompt does not include image or video content.');
  if (post && !post.text) warnings.push('No original post text detected. You can add context manually.');
  ui.warning.hidden = !warnings.length;
  ui.warning.textContent = warnings.join(' ');
  renderControls();
}

async function readActive() {
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  const url = tab?.pendingUrl || tab?.url || '';
  const currentRoute = postRoute(url);
  const currentTarget = currentRoute && tab?.id !== undefined
    ? { tabId: tab.id, windowId, postId: currentRoute.id }
    : null;
  return { route: currentRoute, target: currentTarget, inChat: url.startsWith('https://chatgpt.com/') };
}

async function loadSession(postId: string) {
  if (writes.has('session:' + postId)) await writes.get('session:' + postId)?.catch(() => {});
  const key = 'session:' + postId;
  try {
    return sessionFrom(postId, settings.defaultStyle, (await chrome.storage.local.get(key))[key]);
  } catch {
    storageError();
    return sessionFrom(postId, settings.defaultStyle);
  }
}

function hideFallback() {
  ui.fallback.hidden = true;
  ui.prompt.value = '';
  fallbackChat = null;
}

const handoffKey = () => 'handoff:' + windowId;

async function readHandoff(): Promise<Route | null> {
  try {
    const key = handoffKey();
    const value = (await chrome.storage.session.get(key))[key];
    return typeof value === 'string' ? postRoute(value) : null;
  } catch {
    return null;
  }
}

async function refresh() {
  const request = ++refreshId;
  const current = await readActive();
  if (request !== refreshId) return;
  if (!sameTarget(target, current.target) && (target || current.target)) {
    target = current.target;
    detection = emptyDetection;
    expanded = false;
  }
  route = current.route;
  if (route) draftRoute = route;
  const wanted = route ?? (!session && current.inChat ? await readHandoff() : null);
  if (request !== refreshId) return;
  if (wanted && wanted.id !== session?.postId) {
    transition = true;
    hideFallback();
    say('');
    renderDetection();
    const stored = await loadSession(wanted.id);
    if (request !== refreshId) return;
    session = stored;
    draftRoute = wanted;
    transition = false;
    populateSession();
  } else {
    transition = false;
  }
  renderDetection();
  if (!target) return;
  const checked = target;
  try {
    const result = await chrome.tabs.sendMessage(checked.tabId, { type: 'detect' }, { frameId: 0 }) as Detection;
    if (request !== refreshId || !sameTarget(checked, target)) return;
    if (result?.post && result.post.id !== checked.postId) return;
    detection = !result || result.state === 'other' ? { state: 'disconnected' } : result;
  } catch {
    if (request !== refreshId) return;
    detection = { state: 'disconnected' };
  }
  renderDetection();
}

function refreshSoon() {
  void refresh().catch(() => {
    ui.detection.textContent = 'Could not read the active tab. Refresh the X tab and reopen the side panel.';
  });
}

function activeChanged() {
  pageVersion++;
  if (ui.confirmation.open) ui.confirmation.close('cancel');
  target = null;
  renderControls();
  refreshSoon();
  clearTimeout(retry);
  retry = window.setTimeout(refreshSoon, 550);
}

function pageUpdated(tabId: number, change: { url?: string; status?: string }, tab: BrowserTab) {
  if (!tab.active || tab.windowId !== windowId) return;
  if (change.url || change.status === 'loading') activeChanged();
  else if (change.status === 'complete' && (!target || target.tabId === tabId)) refreshSoon();
}

function tabActivated(event: { windowId: number }) {
  if (event.windowId === windowId) activeChanged();
}

function tabRemoved(tabId: number, info: { windowId: number }) {
  if (info.windowId === windowId && target?.tabId === tabId) activeChanged();
}

function contextChanged(message: unknown, sender: MessageSender) {
  if (sender.id === chrome.runtime.id && sender.frameId === 0 && sender.tab?.id === target?.tabId &&
      target && sender.tab?.windowId === windowId && postRoute(sender.url ?? '')?.id === target.postId &&
      message && typeof message === 'object' && 'type' in message && message.type === 'x-context-changed') {
    refreshSoon();
  }
}

function listen() {
  chrome.tabs.onActivated.addListener(tabActivated);
  chrome.tabs.onUpdated.addListener(pageUpdated);
  chrome.tabs.onRemoved.addListener(tabRemoved);
  chrome.runtime.onMessage.addListener(contextChanged);
  activeChanged();
}

window.addEventListener('pagehide', () => {
  chrome.tabs.onActivated.removeListener(tabActivated);
  chrome.tabs.onUpdated.removeListener(pageUpdated);
  chrome.tabs.onRemoved.removeListener(tabRemoved);
  chrome.runtime.onMessage.removeListener(contextChanged);
  clearTimeout(retry);
});
window.addEventListener('pageshow', event => { if (event.persisted) listen(); });

async function verifyActive(checked: Target, version: number) {
  const current = await readActive();
  return version === pageVersion && sameTarget(current.target, checked) && session?.postId === checked.postId;
}

async function rememberHandoff(source: Route) {
  // Remember the X draft if Chrome tears down the side panel during the tab switch.
  await chrome.storage.session.set({ [handoffKey()]: source.url }).catch(() => {});
}

async function openChat(destination: string) {
  const result = await chrome.runtime.sendMessage({ type: 'open-chat', destination, windowId }) as Result;
  if (!result?.ok) throw new Error(result?.error || 'Could not open ChatGPT.');
}

async function generate() {
  const post = contextForPrompt();
  if (!post || !target || !session?.opinion.trim() || busy) return;
  const checked = target;
  const version = pageVersion;
  const { opinion, style } = session;
  busy = true;
  hideFallback();
  renderControls();
  try {
    const prepared = await chatGPTHandoff(settings.destination).prepare({ post, opinion, style });
    if (!await verifyActive(checked, version)) return;
    let copied = false;
    try {
      await navigator.clipboard.writeText(prepared.prompt);
      copied = true;
    } catch {
      // The selectable prompt stays available when the clipboard is unavailable.
    }
    if (!await verifyActive(checked, version)) return;
    ui.prompt.value = prepared.prompt;
    fallbackChat = prepared.destination;
    if (!copied) {
      ui.fallback.hidden = false;
      say('Clipboard unavailable. Select and copy the prepared prompt, then open ChatGPT.');
      ui.prompt.focus();
      ui.prompt.select();
      return;
    }
    try {
      await rememberHandoff(post);
      if (!await verifyActive(checked, version)) return;
      await openChat(prepared.destination);
      if (session?.postId === checked.postId) say('Prompt copied. Paste and submit it in ChatGPT, then use ChatGPT’s Copy button.');
    } catch {
      ui.fallback.hidden = false;
      say('Prompt copied. ChatGPT could not open. Use Open ChatGPT to retry.');
    }
  } catch {
    if (session?.postId === checked.postId) say('Could not prepare the prompt. Your inputs are saved.');
  } finally {
    busy = false;
    renderControls();
  }
}

async function copyText(text: string, field: HTMLTextAreaElement, success: string) {
  const version = pageVersion;
  const postId = session?.postId;
  try {
    await navigator.clipboard.writeText(text);
    if (version === pageVersion && session?.postId === postId) say(success);
  } catch {
    if (version !== pageVersion || session?.postId !== postId) return;
    field.focus();
    field.select();
    say('Automatic copy failed. Use your keyboard’s copy shortcut.');
  }
}

function showSettings() {
  ui.destination.value = settings.destination;
  ui.defaultStyle.value = settings.defaultStyle;
}

async function saveSettings(reset = false) {
  if (settingsSaving) return;
  settingsSaving = true;
  try {
    const input = ui.destination.value.trim();
    const defaultStyle = ui.defaultStyle.value;
    if (!isStyle(defaultStyle)) return;
    const next = reset ? { ...defaults } : { destination: input ? chatDestination(input) : '', defaultStyle };
    if (reset) await chrome.storage.local.remove('settings');
    else await chrome.storage.local.set({ settings: next });
    settings = next;
    showSettings();
    ui.settingsStatus.textContent = reset ? 'Settings reset.' : 'Settings saved.';
  } catch {
    ui.settingsStatus.textContent = 'Could not save. Check that the URL starts with https://chatgpt.com/.';
  } finally {
    settingsSaving = false;
  }
}

for (const style of styles) {
  const label = style[0].toUpperCase() + style.slice(1);
  ui.style.add(new Option(label, style));
  ui.defaultStyle.add(new Option(label, style));
}
ui.settingsButton.onclick = () => {
  ui.settings.hidden = !ui.settings.hidden;
  ui.settingsButton.setAttribute('aria-expanded', String(!ui.settings.hidden));
  if (!ui.settings.hidden) ui.destination.focus();
};
ui.settings.onsubmit = event => { event.preventDefault(); void saveSettings(); };
ui.resetSettings.onclick = () => { void saveSettings(true); };
ui.toggle.onclick = () => { expanded = !expanded; renderDetection(); };
ui.opinion.oninput = () => edit({ opinion: ui.opinion.value });
ui.style.onchange = () => edit({ style: ui.style.value as Style });
ui.manualContext.oninput = () => edit({ manualContext: ui.manualContext.value });
ui.generate.onclick = ui.regenerate.onclick = () => { void generate(); };
ui.copyPrompt.onclick = () => { void copyText(ui.prompt.value, ui.prompt, 'Prompt copied.'); };
ui.openChat.onclick = async () => {
  if (!fallbackChat || !draftRoute || draftRoute.id !== session?.postId || busy) return;
  const postId = session.postId;
  const version = pageVersion;
  const destination = fallbackChat;
  busy = true;
  renderControls();
  try {
    await rememberHandoff(draftRoute);
    if (version !== pageVersion || session?.postId !== postId) return;
    await openChat(destination);
    if (session?.postId === postId) say('Paste and submit the prompt in ChatGPT, then use ChatGPT’s Copy button.');
  } catch {
    if (session?.postId === postId) say('Could not open the ChatGPT tab.');
  } finally {
    busy = false;
    renderControls();
  }
};
ui.clear.onclick = async () => {
  const current = session;
  if (!current || !await confirmAction('Clear the opinion, manual context, style and draft for this post?', 'Clear inputs') ||
      session !== current) return;
  saveSession(null, session.postId);
  session = sessionFrom(session.postId, settings.defaultStyle);
  hideFallback();
  populateSession();
  say('Inputs cleared.');
};

async function initialize() {
  try {
    const stored = (await chrome.storage.local.get('settings')).settings as Partial<Settings> | undefined;
    settings = {
      destination: typeof stored?.destination === 'string' && stored.destination ? chatDestination(stored.destination) : '',
      defaultStyle: isStyle(stored?.defaultStyle) ? stored.defaultStyle : defaults.defaultStyle
    };
  } catch {
    storageError();
  }
  showSettings();
  const currentWindow = await chrome.windows.getCurrent();
  if (currentWindow.id === undefined) throw new Error('No browser window');
  windowId = currentWindow.id;
  listen();
}
void initialize().catch(() => {
  ui.detection.textContent = 'Could not connect to this browser window. Reopen the side panel from the X tab.';
});
