import React from 'react';
import { createRoot } from 'react-dom/client';
import './pilot.css';
import PilotApp from './PilotApp.jsx';
import { startRouter } from './router.js';

startRouter();
// After a deployment the files of the previous version are gone. Load the new
// version once instead of leaving the person on a screen that cannot open.
window.addEventListener('vite:preloadError', (event) => {
  const KEY = 'operix.reloadedAt';
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY)) < 30_000) return;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <PilotApp />
  </React.StrictMode>,
);
