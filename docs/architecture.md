# PWA only MVP

## Product target

An Android-friendly PWA that turns a public ChatGPT conversation into a colorful, offline-readable EPUB 3. Preserve headings, lists, tables, code and original images. Let monochrome e-readers render source styling in grayscale. Process the content on-device and do not store conversations permanently.

## Why the URL is not enough

The supplied shared page opens and renders in a normal browser. A PWA served from its own origin cannot read the page in another tab or fetch the ChatGPT URL because the browser blocks that cross-origin request (CORS). The share page's “Copy response” control did not provide a usable clipboard payload in the test browser.

## PWA only handoff

The MVP asks the user to save the rendered share page to the device as a single-file web archive (`.mhtml` / `.mht`) and choose that file in the PWA. The app parses the archive locally, extracts conversation turns, packages embedded image assets, and creates the EPUB locally. No conversation is sent to a service.

This preserves the share-link idea with one manual browser step. It depends on the browser saving the rendered conversation and its referenced images in the archive. The saved-file flow must be validated with the exact sample link in desktop Edge/Chrome and Android Chrome; some browsers may offer different save formats or omit assets. If the archive lacks images, the app reports that rather than fetching them from the network.

## Current code

- `index.html` and `styles.css`: Android-first, accessible import screen and preview.
- `app.js`: MHTML/HTML parsing, conversation cleanup, embedded asset mapping, and a local EPUB 3 ZIP writer.
- `sw.js`: offline app-shell cache.

The importer currently targets the public ChatGPT page's rendered transcript attributes. ChatGPT can change those attributes, so parser behavior is version-sensitive.
