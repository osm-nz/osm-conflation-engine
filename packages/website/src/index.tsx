import './util/trusted-types.js'; // must be first
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import 'maplibre-gl/dist/maplibre-gl.css';
import '@mantine/core/styles.css';
import './index.css';

const root = createRoot(document.querySelector('main')!);
root.render(<App />);
