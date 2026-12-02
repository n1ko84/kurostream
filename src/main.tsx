import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initSakugaTheme } from './components/SakugaControls';
import { installSakugaDirector } from './data/sakugaDirector';
import './styles/hud.css';

initSakugaTheme();
installSakugaDirector();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
