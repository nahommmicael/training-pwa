import { createRoot } from 'react-dom/client';
import '../src/index.css';
import './styles/lab.css';
import './styles/materials.css';
import './styles/motion.css';
import './styles/dashboard.css';
import { PreviewApp } from './PreviewApp';

const root = document.getElementById('root')!;
if (location.port === '5180' && !navigator.serviceWorker?.controller) {
  createRoot(root).render(<PreviewApp />);
} else {
  root.textContent = 'Bitte öffne die Vorschau auf ihrer eigenen Adresse (Port 5180).';
}
