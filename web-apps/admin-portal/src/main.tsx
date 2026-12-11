import React from 'react';
import ReactDOM from 'react-dom/client';
import { initMartI18n } from '@mart/i18n';
import App from './App';

initMartI18n();

const rootElement = document.getElementById('root');
if (rootElement === null) {
  throw new Error('Root element #root not found in document');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
