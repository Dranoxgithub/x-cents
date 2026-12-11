import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';

test('content script reports the current status only to the extension panel', async () => {
  const html = readFileSync(new URL('./fixtures/thread.html', import.meta.url), 'utf8');
  const { window, document } = parseHTML(html);
  const page = { href: 'https://x.com/target/status/401' };
  let listener;
  const extensionURL = file => 'chrome-extension://fixture/' + file;
  const globals = {
    chrome: { runtime: {
      id: 'fixture',
      getURL: extensionURL,
      sendMessage: async () => {},
      onMessage: { addListener(fn) { listener = fn; } }
    }},
    document, window, location: page, MutationObserver: window.MutationObserver
  };
  for (const [key, value] of Object.entries(globals)) globalThis[key] = value;
  try {
    await import('../dist/content/x.js');
    const sender = { id: 'fixture', url: extensionURL('panel.html') };
    const detect = () => new Promise(resolve => listener({ type: 'detect' }, sender, resolve));
    listener({ type: 'detect' }, { id: 'fixture', url: extensionURL('other.html') },
      () => assert.fail('Unexpected response'));
    assert.equal((await detect()).post.id, '401');
    page.href = 'https://x.com/other/status/402';
    assert.equal((await detect()).post.id, '402');
    const now = Date.now;
    try {
      Date.now = () => now() + 5000;
      const reply = document.querySelectorAll('article')[2];
      reply.querySelector('[data-testid="tweetText"]').remove();
      assert.equal((await detect()).state, 'no-text');
      reply.remove();
      assert.equal((await detect()).state, 'unavailable');
    } finally {
      Date.now = now;
    }
  } finally {
    window.dispatchEvent(new window.Event('pagehide'));
    for (const key of Object.keys(globals)) delete globalThis[key];
  }
});
