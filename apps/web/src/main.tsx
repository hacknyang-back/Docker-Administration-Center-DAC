import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { applyTheme } from './lib/state';
import { getLang } from './lib/i18n';
import { signIn } from './lib/session';

applyTheme();
document.documentElement.lang = getLang();
signIn().finally(() => createRoot(document.getElementById('root')!).render(<App />));
