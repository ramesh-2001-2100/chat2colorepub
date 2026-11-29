const form = document.querySelector('#import-form');
const fileInput = document.querySelector('#page-file');
const statusBox = document.querySelector('#status');
const submit = document.querySelector('#import-submit');
const exportButton = document.querySelector('#export-epub');
const preview = document.querySelector('#preview');
const previewBody = document.querySelector('#preview-body');
const previewTitle = document.querySelector('#preview-title');
const previewMeta = document.querySelector('#preview-meta');

let importedBook = null;
let previewUrls = [];

function status(message, kind = 'info') {
  statusBox.hidden = false;
  statusBox.dataset.kind = kind;
  statusBox.textContent = message;
}

function normalizeLocation(value, base) {
  try {
    const url = new URL(value, base);
    url.hash = '';
    return url.href;
  } catch {
    return value;
  }
}

function parseHeaders(raw) {
  const headers = {};
  const unfolded = raw.replace(/\r?\n[ \t]+/g, ' ');
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon < 1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    headers[key] = line.slice(colon + 1).trim();
  }
  return headers;
}

function decodeQuotedPrintable(value) {
  const bytes = [];
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] === '=' && value[i + 1] === '\r' && value[i + 2] === '\n') { i += 2; continue; }
    if (value[i] === '=' && value[i + 1] === '\n') { i += 1; continue; }
    if (value[i] === '=' && /^[0-9a-f]{2}$/i.test(value.slice(i + 1, i + 3))) {
      bytes.push(parseInt(value.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(value.charCodeAt(i) & 255);
    }
  }
  return new Uint8Array(bytes);
}

function decodePartBody(body, encoding = '') {
  if (/base64/i.test(encoding)) {
    const clean = body.replace(/\s/g, '');
    const binary = atob(clean);
    return Uint8Array.from(binary, char => char.charCodeAt(0));
  }
  if (/quoted-printable/i.test(encoding)) return decodeQuotedPrintable(body);
  return new TextEncoder().encode(body);
}

function parseMhtml(raw) {
  const topHeaderEnd = raw.search(/\r?\n\r?\n/);
  if (topHeaderEnd < 0) throw new Error('This does not look like a single-file web archive.');
  const topHeaders = parseHeaders(raw.slice(0, topHeaderEnd));
  const contentType = topHeaders['content-type'] || '';
  const boundaryMatch = contentType.match(/boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) throw new Error('No MIME boundary was found in this web archive. Try saving as “Webpage, Single File” (.mhtml).');
  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const chunks = raw.split(`--${boundary}`).slice(1);
  const parts = [];
  for (let chunk of chunks) {
    if (/^--/.test(chunk.trimStart())) break;
    chunk = chunk.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
    const splitAt = chunk.search(/\r?\n\r?\n/);
    if (splitAt < 0) continue;
    const headers = parseHeaders(chunk.slice(0, splitAt));
    const body = chunk.slice(splitAt).replace(/^\r?\n\r?\n/, '');
    const type = (headers['content-type'] || 'text/plain').split(';')[0].trim().toLowerCase();
    const charset = (headers['content-type'] || '').match(/charset\s*=\s*"?([^;"\s]+)/i)?.[1] || 'utf-8';
    try {
      parts.push({
        type,
        charset,
        location: headers['content-location'] || headers['content-id'] || '',
        bytes: decodePartBody(body, headers['content-transfer-encoding'] || ''),
      });
    } catch {
      // A malformed non-HTML part should not prevent importing the rest of the archive.
    }
  }
  const htmlPart = parts.find(part => part.type === 'text/html');
  if (!htmlPart) throw new Error('The archive has no HTML page to import.');
  htmlPart.html = new TextDecoder(htmlPart.charset, { fatal: false }).decode(htmlPart.bytes);
  return { html: htmlPart.html, baseUrl: htmlPart.location, parts };
}

function dataUrlResource(value) {
  const match = value.match(/^data:([^;,]+)?(;base64)?,(.*)$/is);
  if (!match) return null;
  const type = (match[1] || 'application/octet-stream').toLowerCase();
  const bytes = match[2]
    ? Uint8Array.from(atob(match[3].replace(/\s/g, '')), char => char.charCodeAt(0))
    : new TextEncoder().encode(decodeURIComponent(match[3]));
  return { type, bytes };
}

function safeFileName(type, index) {
  const ext = ({
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/svg+xml': 'svg',
    'image/webp': 'webp', 'image/avif': 'avif', 'text/css': 'css',
    'font/woff': 'woff', 'font/woff2': 'woff2', 'application/font-woff': 'woff',
    'application/vnd.ms-fontobject': 'eot', 'application/octet-stream': 'bin',
  })[type] || (type.startsWith('image/') ? 'img' : 'bin');
  return `asset-${String(index).padStart(3, '0')}.${ext}`;
}

function removeUnsafeMarkup(root) {
  root.querySelectorAll('script, noscript, iframe, object, embed, form, button, input, textarea, select, dialog, template, [hidden], [aria-hidden="true"]').forEach(node => node.remove());
  root.querySelectorAll('[data-testid*="action"], [aria-label*="Copy"], [aria-label*="Share"], [aria-label*="Report"], nav, footer').forEach(node => node.remove());
  root.querySelectorAll('*').forEach(node => {
    for (const attr of [...node.attributes]) {
      if (/^on/i.test(attr.name) || attr.name === 'srcdoc') node.removeAttribute(attr.name);
    }
    if (node.matches('a') && /^\s*javascript:/i.test(node.getAttribute('href') || '')) node.removeAttribute('href');
  });
}

function createResourceIndex(parts, baseUrl) {
  const byLocation = new Map();
  for (const part of parts) {
    if (!part.location) continue;
    byLocation.set(normalizeLocation(part.location, baseUrl), part);
    if (part.location.startsWith('cid:')) byLocation.set(part.location, part);
  }
  return byLocation;
}

function findResource(source, baseUrl, byLocation) {
  if (!source) return null;
  const data = dataUrlResource(source);
  if (data) return data;
  const candidates = [normalizeLocation(source, baseUrl), source];
  for (const candidate of candidates) if (byLocation.has(candidate)) return byLocation.get(candidate);
  return null;
}

function makeBook(imported) {
  const { html, baseUrl, parts } = imported;
  const sourceDoc = new DOMParser().parseFromString(html, 'text/html');
  const transcript = sourceDoc.querySelector('[data-conversation-transcript]');
  let messages = transcript
    ? [...transcript.querySelectorAll(':scope > li[data-message-role]')].map(node => ({
        node,
        role: node.getAttribute('data-message-role') || 'assistant',
        body: node.querySelector('[data-assistant-markdown-root], [data-user-query-root]') || node,
      }))
    : [];

  // Current ChatGPT shared-page archives use a turn wrapper, a hidden role label,
  // and a response body instead of the older transcript/message-role attributes.
  if (!messages.length) {
    for (const turn of sourceDoc.querySelectorAll('[data-turn-key]')) {
      const roleMarkers = [...turn.querySelectorAll('[data-conversation-role], [data-message-role], [data-message-author-role]')];
      for (const marker of roleMarkers) {
        const role = marker.getAttribute('data-conversation-role')
          || marker.getAttribute('data-message-role')
          || marker.getAttribute('data-message-author-role');
        if (!role) continue;
        let body;
        if (role === 'assistant') body = turn.querySelector('[data-response-body]') || turn.querySelector('[data-markdown-copy="contents"]');
        else body = turn.querySelector('[data-user-query-root], [data-message-author-role="user"], [data-message-role="user"]');
        if (!body) body = marker.parentElement || turn;
        messages.push({ node: turn, role, body });
      }
    }
  }
  if (!messages.length) throw new Error('I could not find a conversation in that saved page. Save the public ChatGPT conversation page itself as a single-file web archive.');

  const title = sourceDoc.title?.trim() || 'ChatGPT conversation';
  const content = document.createElement('main');
  content.className = 'book-content';
  for (const [index, message] of messages.entries()) {
    const role = message.role;
    const article = document.createElement('article');
    article.className = `chat-turn ${role === 'user' ? 'user-turn' : 'assistant-turn'}`;
    article.setAttribute('epub:type', role === 'user' ? 'z3998:conversation' : 'z3998:conversation');
    const label = document.createElement('p');
    label.className = 'turn-label';
    label.textContent = role === 'user' ? 'You' : 'ChatGPT';
    article.append(label);
    const body = message.body;
    for (const child of [...body.children]) article.append(document.importNode(child, true));
    if (!article.querySelector('p, h1, h2, h3, h4, ul, ol, pre, table, img, blockquote')) {
      article.append(document.importNode(body, true));
    }
    article.id = `turn-${index + 1}`;
    content.append(article);
  }
  removeUnsafeMarkup(content);

  const byLocation = createResourceIndex(parts, baseUrl);
  const assets = [];
  const resourcePaths = new Map();
  let missingImages = 0;
  const packageAsset = (resource, key = '') => {
    if (key && resourcePaths.has(key)) return resourcePaths.get(key);
    const path = `assets/${safeFileName(resource.type, assets.length + 1)}`;
    assets.push({ path, type: resource.type, bytes: resource.bytes });
    if (key) resourcePaths.set(key, path);
    return path;
  };

  content.querySelectorAll('img').forEach(image => {
    const source = image.getAttribute('src') || image.getAttribute('data-src') || '';
    const resource = findResource(source, baseUrl, byLocation);
    if (resource && resource.type.startsWith('image/')) {
      const key = normalizeLocation(source, baseUrl);
      image.setAttribute('src', packageAsset(resource, key));
      image.removeAttribute('srcset');
    } else {
      missingImages += 1;
      image.remove();
    }
  });
  content.querySelectorAll('picture, video, audio, source').forEach(node => node.remove());

  const styleAssets = [];
  for (const part of parts.filter(item => item.type === 'text/css')) {
    const css = new TextDecoder(part.charset || 'utf-8', { fatal: false }).decode(part.bytes);
    if (!css.trim()) continue;
    const rewritten = css.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (match, quote, target) => {
      const value = target.trim();
      if (!value || value.startsWith('#')) return match;
      const resource = findResource(value, part.location || baseUrl, byLocation);
      if (!resource || !/^(image\/|font\/|application\/font|application\/vnd\.ms-fontobject)/i.test(resource.type)) return 'url("")';
      const key = normalizeLocation(value, part.location || baseUrl);
      return `url("../${packageAsset(resource, key)}")`;
    }).replace(/@import\s+[^;]+;?/gi, '');
    styleAssets.push({ path: `assets/source-style-${styleAssets.length + 1}.css`, type: 'text/css', text: rewritten });
  }

  const inlineStyles = [...sourceDoc.querySelectorAll('style')].map(style => style.textContent || '').filter(Boolean).join('\n')
    .replace(/@import\s+[^;]+;?/gi, '')
    .replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, 'none');
  const headings = [...content.querySelectorAll('h1, h2, h3')];
  const toc = headings.map((heading, index) => {
    if (!heading.id) heading.id = `section-${index + 1}`;
    return { id: heading.id, label: heading.textContent.trim().slice(0, 120) || 'Section' };
  });
  const finalXhtml = buildXhtml(title, content, inlineStyles, styleAssets, true);
  return { title, xhtml: finalXhtml, toc, assets, styles: styleAssets, missingImages, messageCount: messages.length };
}

function escapeXml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function buildXhtml(title, content, inlineStyles, styleAssets, includeNav = false) {
  const cssLinks = styleAssets.map(style => `<link rel="stylesheet" type="text/css" href="${escapeXml(style.path)}"/>`).join('');
  const serialized = new XMLSerializer().serializeToString(content);
  const styleBlock = inlineStyles ? `<style type="text/css">${inlineStyles.replace(/<\/style/gi, '<\\/style')}</style>` : '';
  return `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xmlns:z3998="http://www.daisy.org/z3998/2012/vocab/structure/#" lang="en" xml:lang="en"><head><title>${escapeXml(title)}</title><meta charset="utf-8"/><link rel="stylesheet" type="text/css" href="styles.css"/>${cssLinks}${styleBlock}</head><body>${serialized}</body></html>`;
}

function epubStyles() {
  return `@charset "utf-8";\nbody{font-family:serif;line-height:1.55;margin:5%;color:#222;background:#fff}h1,h2,h3,h4{line-height:1.2;page-break-after:avoid}p{orphans:2;widows:2}img,svg{max-width:100%;height:auto;display:block;margin:1em auto}table{border-collapse:collapse;width:100%;display:block;overflow-wrap:anywhere}th,td{border:1px solid #aaa;padding:.4em;vertical-align:top}pre{white-space:pre-wrap;overflow-wrap:anywhere;border-left:.25em solid #c59456;padding:.6em;background:#f5f3ee}code{font-family:monospace;overflow-wrap:anywhere}blockquote{border-left:.22em solid #709381;margin-left:0;padding-left:1em;color:#394e44}.chat-turn{margin:0 0 2em;padding:.2em 0 1.3em;border-bottom:1px solid #ccc}.turn-label{font:700 .72em sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#486c5d}.user-turn .turn-label{color:#9b5b38}a{color:#345f7d}hr{border:0;border-top:1px solid #bbb;margin:1.8em 0}@media(prefers-color-scheme:dark){body{background:#fff;color:#111}}`;
}

function makeNav(title, toc) {
  const links = toc.length ? toc.map(item => `<li><a href="chapter.xhtml#${escapeXml(item.id)}">${escapeXml(item.label)}</a></li>`).join('') : '<li><a href="chapter.xhtml">Conversation</a></li>';
  return `<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en"><head><title>Contents</title><meta charset="utf-8"/></head><body><nav epub:type="toc" id="toc"><h1>${escapeXml(title)}</h1><ol>${links}</ol></nav></body></html>`;
}

function makeOpf(book) {
  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/>',
    '<item id="css" href="styles.css" media-type="text/css"/>',
    ...book.styles.map((item, index) => `<item id="source-style-${index + 1}" href="${escapeXml(item.path)}" media-type="text/css"/>`),
    ...book.assets.map((item, index) => `<item id="asset-${index + 1}" href="${escapeXml(item.path)}" media-type="${escapeXml(item.type)}"/>`),
  ].join('');
  const modified = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  return `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="en"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book-id">urn:uuid:${crypto.randomUUID()}</dc:identifier><dc:title>${escapeXml(book.title)}</dc:title><dc:creator>Chat2ColorEPUB</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">${modified}</meta></metadata><manifest>${manifest}</manifest><spine><itemref idref="chapter"/></spine></package>`;
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(entries) {
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const data = typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data;
    const checksum = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true);
    lv.setUint32(14, checksum, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30);
    chunks.push(local, data);

    const record = new Uint8Array(46 + name.length);
    const cv = new DataView(record.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true);
    cv.setUint32(16, checksum, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true);
    record.set(name, 46); central.push(record);
    offset += local.length + data.length;
  }
  const centralOffset = offset;
  const centralSize = central.reduce((sum, item) => sum + item.length, 0);
  chunks.push(...central);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true); ev.setUint32(16, centralOffset, true); ev.setUint16(20, 0, true);
  chunks.push(end);
  return new Blob(chunks, { type: 'application/epub+zip' });
}

function buildEpub(book) {
  const container = '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';
  const entries = [
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: container },
    { name: 'OEBPS/content.opf', data: makeOpf(book) },
    { name: 'OEBPS/nav.xhtml', data: makeNav(book.title, book.toc) },
    { name: 'OEBPS/chapter.xhtml', data: book.xhtml },
    { name: 'OEBPS/styles.css', data: epubStyles() },
    ...book.styles.map(item => ({ name: `OEBPS/${item.path}`, data: item.text })),
    ...book.assets.map(item => ({ name: `OEBPS/${item.path}`, data: item.bytes })),
  ];
  return zipStored(entries);
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const file = fileInput.files?.[0];
  if (!file) {
    status('Choose a saved ChatGPT page first.', 'error');
    return;
  }
  submit.disabled = true;
  exportButton.disabled = true;
  preview.hidden = true;
  status(`Reading ${file.name} locally…`);
  try {
    const extension = file.name.toLowerCase().split('.').pop();
    let imported;
    if (['mhtml', 'mht'].includes(extension)) {
      imported = parseMhtml(await file.text());
    } else if (['html', 'htm'].includes(extension)) {
      imported = { html: await file.text(), baseUrl: file.name, parts: [] };
    } else {
      throw new Error('Choose a .mhtml, .mht, .html or .htm saved page.');
    }
    importedBook = makeBook(imported);
    previewTitle.textContent = importedBook.title;
    previewMeta.textContent = `${importedBook.messageCount} message${importedBook.messageCount === 1 ? '' : 's'} · ${importedBook.assets.filter(asset => asset.type.startsWith('image/')).length} embedded image${importedBook.assets.filter(asset => asset.type.startsWith('image/')).length === 1 ? '' : 's'}`;
    previewUrls.forEach(url => URL.revokeObjectURL(url));
    previewUrls = [];
    const previewDoc = new DOMParser().parseFromString(importedBook.xhtml, 'application/xhtml+xml');
    const previewChildren = [...previewDoc.querySelector('body').children].map(node => document.importNode(node, true));
    previewBody.replaceChildren(...previewChildren);
    previewBody.querySelectorAll('img[src^="assets/"]').forEach(image => {
      const asset = importedBook.assets.find(item => item.path === image.getAttribute('src'));
      if (!asset) return;
      const objectUrl = URL.createObjectURL(new Blob([asset.bytes], { type: asset.type }));
      previewUrls.push(objectUrl);
      image.src = objectUrl;
    });
    preview.hidden = false;
    exportButton.disabled = false;
    const imageNote = importedBook.missingImages ? ` ${importedBook.missingImages} image(s) were not present in the saved file; use the browser's single-file/MHTML save option to carry images offline.` : '';
    status(`Conversation ready to package as EPUB.${imageNote}`, importedBook.missingImages ? 'warning' : 'success');
  } catch (error) {
    importedBook = null;
    status(error?.message || 'Could not read that saved page.', 'error');
  } finally {
    submit.disabled = false;
  }
});

exportButton.addEventListener('click', () => {
  if (!importedBook) return;
  try {
    const blob = buildEpub(importedBook);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${(importedBook.title || 'chatgpt-conversation').replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '').slice(0, 70) || 'chatgpt-conversation'}.epub`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    status('EPUB created in this browser. It includes the images found in the saved page.', 'success');
  } catch (error) {
    status(error?.message || 'Could not create the EPUB.', 'error');
  }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
