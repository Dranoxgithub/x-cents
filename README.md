# X cents

A personal Chrome side panel for turning your opinion about an individual X post into a reply. It prepares a prompt for your regular ChatGPT conversation and keeps your opinion and style in Chrome’s local extension storage by post.

## Install from GitHub

1. Download and extract one of these ZIPs:
   - [X cents 1.0.6 package](release/x-cents-1.0.6.zip) — use the extracted folder that directly contains `manifest.json`.
   - **Code → Download ZIP** — use the `dist/` folder inside the extracted repository, usually `x-cents-main/dist/`. That folder contains `manifest.json`.
2. In Chrome 116 or newer, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the folder from step 1. Keep the extracted folder in place while using the extension.
3. Open an individual X status page. Click **X cents** in the toolbar or Chrome’s extensions menu to open the side panel. If the X tab was already open when you installed or reloaded the extension, refresh it once.
4. In the panel’s **Settings**, paste the URL of your regular ChatGPT conversation or a Project with default memory. An empty setting opens ChatGPT home. Memory recall depends on your ChatGPT settings.

The toolbar action uses Chrome’s native side panel. Once the panel is open, it follows the active tab in its Chrome window. [Chrome Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)

## Draft a reply

1. Check the detected author and post text. Expand a truncated post on X or use **Enter post text manually**.
2. Write your opinion, select a style and click **Generate draft**. The panel copies the prompt and opens or focuses the configured destination in the same Chrome window. If automatic copy fails, the panel exposes the prompt for manual copying.
3. Paste and submit the prompt in ChatGPT. Use ChatGPT’s Copy button on the plain-text reply.
4. Paste the reply into X, review it and publish manually.

**Regenerate** prepares a fresh prompt with the current opinion and style. **Clear this post’s inputs** removes the current post’s saved inputs. **Reset settings** restores the blank destination and Succinct default.

## Build and test

Requires Node.js 20+ and npm.

```sh
npm ci
npm run build
npm test
```

The build compiles TypeScript and copies the Manifest V3 assets to `dist/`. After rebuilding, use **Reload** on the extension card and refresh X tabs that were already open. The automated tests use DOM fixtures and stubbed browser APIs.

## Manual QA

- Open the [example status](https://x.com/purvapande/status/2130644883421774066) if available, or open a status in a thread with multiple posts. Confirm the displayed context belongs to the URL. Navigate between two statuses in X and verify that their inputs remain independent after returning and after reopening the panel.
- Verify that a blank opinion disables **Generate draft**. Generate with a non-default style and check the clipboard prompt and destination. Submit only when you are ready to send the post and your opinion to ChatGPT.
- Use ChatGPT’s Copy button on the response and verify you can paste only the reply into X.
- Try a login wall, unavailable post, and collapsed text. Check that manual context works and that input survives.

## Data access

The extension reads X status context, uses scoped ChatGPT tab access to reuse the configured URL. It stores settings and per-post inputs locally. The prompt reaches ChatGPT when you paste and submit it. The extension does not read ChatGPT content, request credentials, send telemetry or submit X replies.
