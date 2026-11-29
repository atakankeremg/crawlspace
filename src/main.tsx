import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/plus-jakarta-sans';
import './styles.css';
import './lib/settings';
import App from './App.tsx';

// After a deploy, an old tab may ask for a chunk that no longer exists: reload to get the new build.
window.addEventListener('vite:preloadError', () => location.reload());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
