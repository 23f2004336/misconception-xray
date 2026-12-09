import '@fontsource-variable/fraunces';
import '@fontsource-variable/inter';
import './lib/mathlive'; // configure MathLive before any field is created
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { engine } from '../worker/client';

// Warm up the maths engine in the background while the page renders.
void engine.ping().catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
