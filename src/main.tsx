import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {initPWAInstallListeners} from './hooks/usePWAInstall.ts';
import './index.css';

initPWAInstallListeners();
if ('serviceWorker' in navigator) {
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(<App />);
