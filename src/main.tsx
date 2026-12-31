import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { startUpdates } from './updates.ts';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

startUpdates();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
