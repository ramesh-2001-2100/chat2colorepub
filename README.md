# Chat2ColorEPUB

An Android-friendly PWA for turning a public ChatGPT shared conversation into a colourful, offline-ready EPUB 3. Preserve the conversation's structure and original images for Kobo colour and other EPUB readers; monochrome readers can render the same styles in grayscale.

## Current milestone

The PWA shell is in place and the exact sample link was checked in a real browser. The shared page renders its conversation, tables, headings, and original images without signing in. However, when the PWA tried to fetch that same URL from `http://localhost:8000`, the browser blocked the request with CORS. Opening a link in a browser does not let a separate PWA read that page's content.

This is the main architecture decision for the next milestone:

- **Keep it PWA-only:** the user must transfer rendered content to the PWA, for example by saving/copying the page. This adds a manual step, and the HTML/image fidelity of that handoff still needs validation.
- **Keep “paste link → EPUB” automatic:** add a small fetch service (or a browser extension/bookmarklet that runs on the shared page and transfers its rendered content). A browser extension is no longer a pure PWA.

The current link form is a feasibility probe only. It does not generate an EPUB yet. No conversation content is stored by the app.

## Run locally

Serve this folder over HTTP (service workers require localhost or HTTPS), then open the local address in a modern browser. For example:

```powershell
cd C:\Users\lrame\code\chat2colorepub
python -m http.server 8000
```

Open `http://localhost:8000` and paste a public ChatGPT shared URL to see the browser-side fetch limitation. The current prototype does not yet generate an EPUB.

## Product principles

- PWA-first, Android-friendly and client-side where browser security allows.
- EPUB 3 output, independent of any one e-reader brand.
- Preserve source formatting and images; do not add colour that was not in the conversation.
- Do not store conversations permanently.
- Keep the project independent of ChatPress.
