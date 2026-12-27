// Local runs use the backend that serves this page. Other hosts (e.g. Vercel) use the Render service.
window.KRIKBUZZ_API_BASE_URL = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  ? ''
  : 'https://krikbuzz-1-38wh.onrender.com';
