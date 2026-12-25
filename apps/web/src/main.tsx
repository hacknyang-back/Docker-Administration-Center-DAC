import { createRoot } from 'react-dom/client';
import './dac.brand.css';
import './styles.css';
import App from './App';
import { startLook } from './lib/look';
import { getLang } from './lib/i18n';
import { signIn } from './lib/session';

startLook();
document.documentElement.lang = getLang();
signIn().finally(() => createRoot(document.getElementById('root')!).render(<App />));
