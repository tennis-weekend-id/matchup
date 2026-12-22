import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { markPwaNeedsRefresh, setPwaUpdater } from './lib/pwaUpdate';
import './index.css';

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh: markPwaNeedsRefresh,
});
setPwaUpdater(updateSW);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data as { type?: string; hash?: string } | null;
    if (data?.type === 'MATCHUP_NAVIGATE' && typeof data.hash === 'string') {
      window.location.hash = data.hash;
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
