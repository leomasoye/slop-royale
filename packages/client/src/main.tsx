import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { ProfileProvider } from './context/ProfileContext';
import { applyGraphicsQualityAttribute } from './storage/graphicsStorage';
import { RewardFeedbackProvider } from './ui/RewardFeedbackProvider';

if (typeof window !== 'undefined') {
  applyGraphicsQualityAttribute();

  // Synchronise la hauteur réelle visible (corrige 100dvh trop grand sur Firefox Android / S10)
  const syncViewportHeight = () => {
    const vv = window.visualViewport;
    const rawH = vv ? vv.height : window.innerHeight;
    const height = Math.max(320, Math.round(rawH || window.innerHeight));
    document.documentElement.style.setProperty('--app-height', `${height}px`);
  };
  syncViewportHeight();
  window.addEventListener('resize', syncViewportHeight, { passive: true });
  window.addEventListener('orientationchange', () => {
    syncViewportHeight();
    window.setTimeout(syncViewportHeight, 120);
    window.setTimeout(syncViewportHeight, 320);
  }, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewportHeight, { passive: true });
    window.visualViewport.addEventListener('scroll', syncViewportHeight, { passive: true });
  }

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

if (typeof window !== 'undefined') {
  window.requestAnimationFrame(() => {
    const splash = document.getElementById('boot-splash');
    if (splash) {
      splash.style.opacity = '0';
      splash.style.pointerEvents = 'none';
      window.setTimeout(() => splash.remove(), 200);
    }
  });
}
