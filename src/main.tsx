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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
