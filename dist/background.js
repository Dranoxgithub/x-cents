import { chatDestination } from './shared/types.js';
function configurePanel() {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
}
chrome.runtime.onInstalled.addListener(configurePanel);
chrome.runtime.onStartup.addListener(configurePanel);
configurePanel();
async function openChat(destination, windowId) {
    const url = chatDestination(destination);
    const tabs = await chrome.tabs.query({ windowId });
    const existing = tabs.find(tab => tab.url === url || tab.pendingUrl === url);
    if (existing?.id !== undefined) {
        try {
            await chrome.tabs.update(existing.id, { active: true });
            return { ok: true };
        }
        catch {
            // The original tab may have closed after the query.
        }
    }
    await chrome.tabs.create({ windowId, url });
    return { ok: true };
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('panel.html') ||
        !message || typeof message !== 'object' || !('type' in message) || message.type !== 'open-chat' ||
        !('destination' in message) || typeof message.destination !== 'string' ||
        !('windowId' in message) || typeof message.windowId !== 'number' ||
        !Number.isInteger(message.windowId) || message.windowId < 0)
        return;
    void openChat(message.destination, message.windowId).then(respond, () => respond({ ok: false, error: 'Could not open the ChatGPT tab.' }));
    return true;
});
