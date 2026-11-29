# First milestone: extraction feasibility

## Product target

An Android-friendly PWA that turns a public ChatGPT conversation link into a colorful, offline-readable EPUB 3. Preserve the conversation's structure and original images. Let a grayscale e-reader render the same source styling naturally. Do not permanently store conversations.

## What was verified

- The supplied shared conversation opens in a normal browser without a ChatGPT login.
- Its rendered page contains the conversation response, headings, a table, and original images. The Login controls are outside the conversation content.
- A PWA served from `http://localhost:8000` cannot `fetch()` the same `https://chatgpt.com/s/...` URL. The browser reports a cross-origin CORS failure.

Therefore, “paste URL into a pure PWA and automatically retrieve the page and image bytes” is blocked by browser same-origin policy unless ChatGPT grants cross-origin access. A PWA cannot inspect another tab's DOM.

## Options

1. **PWA-only with user handoff:** The user saves or copies the rendered conversation and imports the resulting HTML/content into the PWA. This keeps extraction local, but introduces a manual step and needs a separate fidelity test for formatting and images.
2. **PWA plus a small fetch service:** The PWA sends the public URL to a service that fetches and parses the page, downloads permitted image assets, and returns structured content. This preserves the simple link-to-book flow, but conversation content and the public URL pass through that service.
3. **PWA plus browser extension/bookmarklet:** Code running on the ChatGPT share page extracts the rendered DOM and sends it to the PWA. This avoids a server but is no longer a pure PWA and adds browser-specific setup.

## Current code

`index.html`, `styles.css`, and `app.js` form a visual PWA shell and a link-fetch probe. The service worker caches the shell. EPUB generation and the content handoff are intentionally not implemented until the extraction route is chosen.
