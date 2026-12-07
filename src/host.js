// Bridge to the native window shell (WebView2). In a plain browser the same
// page simply runs without window controls.
const wv = typeof window !== 'undefined' && window.chrome && window.chrome.webview ? window.chrome.webview : null;

export const host = {
  isHost: !!wv,
  send(msg) { if (wv) { try { wv.postMessage(JSON.stringify(msg)); } catch (e) { /* ignore */ } } },
  onMessage(fn) {
    if (!wv) return;
    wv.addEventListener('message', (e) => {
      try { fn(typeof e.data === 'string' ? JSON.parse(e.data) : e.data); } catch (err) { /* ignore */ }
    });
  },
};
