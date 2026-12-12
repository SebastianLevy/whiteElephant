import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/fraunces/full-italic.css';
import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/base.css';
import './styles/motion.css';
import './styles/utilities.css';
import { App } from './app/App';
import { ErrorBoundary } from './app/ErrorBoundary';
import { emitPwaEvent } from './app/pwaEvents';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

createRoot(container).render(
  <StrictMode>
    {/* A render error (e.g. damaged saved data) shows a way out instead of a blank page. */}
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// PWA (P2): register the service worker in production builds only. registerType 'prompt': a new version
// waits until the host taps Reload in App's toast, so code never changes under a running game.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void import('virtual:pwa-register').then(({ registerSW }) => {
    const update = registerSW({
      onNeedRefresh: () => emitPwaEvent({ kind: 'needRefresh', reload: () => void update(true) }),
      onOfflineReady: () => emitPwaEvent({ kind: 'offlineReady' }),
    });
  });
}
