import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {optionalAssets} from './utils/optionalAssets';

if (optionalAssets.mrRobotFontUrl && typeof document !== 'undefined') {
  const fontStyle = document.createElement('style');
  fontStyle.textContent = `@font-face {
  font-family: "MrRobot";
  src: url("${optionalAssets.mrRobotFontUrl}") format("truetype");
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}`;
  document.head.appendChild(fontStyle);
}

createRoot(document.getElementById('root')!).render(<App />);
