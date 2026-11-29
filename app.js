const form = document.querySelector('#inspect-form');
const input = document.querySelector('#share-url');
const statusBox = document.querySelector('#status');
const submit = document.querySelector('#submit');

function showStatus(message, kind = 'info') {
  statusBox.hidden = false;
  statusBox.dataset.kind = kind;
  statusBox.textContent = message;
}

function isChatGPTShare(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ['chatgpt.com', 'chat.openai.com'].includes(url.hostname) && /^\/(s|share)\//.test(url.pathname);
  } catch {
    return false;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = input.value.trim();
  if (!isChatGPTShare(url)) {
    showStatus('Enter a public ChatGPT shared link, such as https://chatgpt.com/share/…', 'error');
    return;
  }

  submit.disabled = true;
  showStatus('Checking whether this browser can read the shared conversation…');
  try {
    const response = await fetch(url, { credentials: 'omit', redirect: 'follow' });
    if (!response.ok) throw new Error(`The share returned HTTP ${response.status}.`);
    const html = await response.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const title = doc.querySelector('title')?.textContent?.trim() || 'Shared ChatGPT conversation';
    const messageCount = doc.querySelectorAll('[data-message-author-role], article').length;
    showStatus(`Browser fetch succeeded for “${title}” (${messageCount} message-like elements). Next, we can extract the conversation and package its images into the EPUB.`, 'success');
  } catch (error) {
    const detail = error instanceof TypeError
      ? 'The browser blocked the cross-site request (CORS). A PWA cannot read the ChatGPT page directly from its own origin. We can still keep the app server-free, but the import step needs a browser-mediated handoff, such as selecting/saving the shared page from the browser, or we would need to revisit a small fetch service.'
      : (error?.message || 'Unknown request error.');
    showStatus(`Could not fetch the share from this PWA. ${detail}`, 'error');
  } finally {
    submit.disabled = false;
  }
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
