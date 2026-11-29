# Chat2ColorEPUB

An Android-friendly PWA for turning a public ChatGPT conversation into a colourful, offline-readable EPUB 3. Preserve conversation structure and original images for Kobo colour and other EPUB readers; monochrome readers can render the same styling in grayscale.

## PWA-only MVP flow

1. Open the public ChatGPT conversation in a browser.
2. Save the rendered page as a **single-file web archive** (`.mhtml` or `.mht`). In Edge/Chrome, use the page menu or Save Page As and choose **Webpage, Single File** when available.
3. Open Chat2ColorEPUB, choose that saved file, review the extracted conversation, and download the EPUB.

The PWA processes the saved archive locally. It does not upload or permanently store the conversation. A plain shared URL cannot be fetched directly by a PWA because the browser enforces cross-origin restrictions. HTML imports are accepted as a fallback, though separate image files may be missing from a plain HTML export.

## Run locally

Serve this folder over HTTP (service workers require localhost or HTTPS), then open `http://localhost:8000`:

```powershell
cd C:\Users\lrame\code\chat2colorepub
python -m http.server 8000
```

## Current limits

- The importer looks for the rendered ChatGPT transcript in the saved page. ChatGPT may change its page structure.
- The archive must contain the images for them to appear offline in the EPUB.
- The first MVP targets one public ChatGPT share at a time.
- No backend, account, or permanent conversation storage.
