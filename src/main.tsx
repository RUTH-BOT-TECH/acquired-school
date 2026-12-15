import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';

// Build stamp — changes the bundle hash on every release so browsers never
// keep an old cached bundle after a deploy.
const AEC_BUILD = '2026-12-14.18';
(window as unknown as { __AEC_BUILD__?: string }).__AEC_BUILD__ = AEC_BUILD;
document.documentElement.dataset.build = AEC_BUILD;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
