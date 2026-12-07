import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { ProfileProvider } from './context/ProfileContext';
import { RewardFeedbackProvider } from './ui/RewardFeedbackProvider';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    const key = 'slop_royale_chunk_reload';
    try {
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  const loadedAt = performance.now();
  let reloaded = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    if (performance.now() - loadedAt <= 8000) {
      reloaded = true;
      window.location.reload();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProfileProvider>
      <RewardFeedbackProvider>
        <App />
      </RewardFeedbackProvider>
    </ProfileProvider>
  </StrictMode>
);
