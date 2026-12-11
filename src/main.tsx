import {createRoot} from 'react-dom/client';
import {initAppUpdateManager} from './game/appUpdate';
import App from './App.tsx';
import './index.css';

initAppUpdateManager();

createRoot(document.getElementById('root')!).render(<App />);
