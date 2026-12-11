import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';

test('reopening the panel on ChatGPT restores the handoff and the link back to X', async () => {
  const { window, document } = parseHTML(readFileSync(new URL('../dist/panel.html', import.meta.url), 'utf8'));
  const post = 'https://x.com/target/status/401';
  let activeUrl = 'https://chatgpt.com/g/project';
  let onActivated;
  const local = { 'session:401': { postId: '401', opinion: 'My take', draft: '', style: 'succinct' } };
  const emptyEvent = { addListener() {}, removeListener() {} };
  for (const select of document.querySelectorAll('select')) {
    select.add = option => select.append(option);
    Object.defineProperty(select, 'value', { value: '', writable: true });
  }
  const globals = {
    window, document,
    Option: function Option(label, value) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      return option;
    },
    chrome: {
      windows: { async getCurrent() { return { id: 5 }; } },
      tabs: {
        async query() { return [{ id: 9, windowId: 5, url: activeUrl, active: true }]; },
        async sendMessage() { return { state: 'loading' }; },
        onActivated: { addListener(fn) { onActivated = fn; }, removeListener() {} },
        onUpdated: emptyEvent, onRemoved: emptyEvent
      },
      runtime: { onMessage: emptyEvent },
      storage: {
        local: {
          async get(key) { return { [key]: local[key] }; },
          async set(values) { Object.assign(local, values); }
        },
        session: { async get() { return { 'handoff:5': post }; } }
      }
    }
  };
  const descriptors = new Map();
  for (const [key, value] of Object.entries(globals)) {
    descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const get = id => document.getElementById(id);
  try {
    await import('../dist/sidepanel/panel.js');
    await setImmediate();
    assert.equal(get('workflow').hidden, false);
    assert.equal(get('return-to-post').href, post);
    assert.equal(get('copy-reply'), null);
    assert.equal(get('reply-fallback'), null);
    assert.match(get('detection').textContent, /Copy the reply in ChatGPT/);
    activeUrl = 'https://x.com/other/status/402';
    onActivated({ windowId: 5 });
    await setImmediate();
    assert.equal(get('opinion').value, '');
  } finally {
    window.dispatchEvent(new window.Event('pagehide'));
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
