# Future work

Notes captured on 29 November 2026. Keep the first iteration PWA-only; revisit the architecture if implementation shows a backend is necessary.

## Mobile import (Android and iOS)

The current workflow depends on saving a chat page as an MHTML file in a desktop browser. The mobile browsers tested do not offer a comparable “Save page as MHTML” workflow, so the current app is effectively desktop-only.

Explore a mobile-friendly way to get a chat into the PWA without desktop MHTML saving. Consider the browser or operating-system share sheet and shared-chat links, while accounting for authentication, CORS, and whether the page’s images and formatting can be preserved without a backend.

## Support colorful chats from other AI services

The importer currently recognizes ChatGPT’s saved-page structure. A Qwen MHTML archive that displays correctly in the browser was rejected by the PWA. The importer will need to recognize other providers’ page structures and extract their messages, formatting, colors, and images.

Aim for a provider-independent import experience for colorful AI chats. Provider-specific adapters may be needed where each service structures its saved HTML differently. Preserve the existing ChatGPT import while adding providers incrementally.

## Product focus observed today

Among the services tried so far, ChatGPT and Indus by Sarvam AI are the colorful chat experiences of interest. The other chats tried were not colorful, so prioritize services where carrying visual formatting into an EPUB adds value.

## Current working baseline

- The desktop PWA imports a ChatGPT Edge `.mhtml` archive and creates an EPUB with embedded images.
- Run it from a local web server (`http://localhost` or `http://127.0.0.1`); opening `index.html` as a `file://` page does not provide the intended PWA experience.
- Import and EPUB creation happen locally in the browser.
