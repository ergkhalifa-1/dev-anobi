import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppProvider } from './state.jsx';
import App from './App.jsx';
import './styles.css';
import './github.css';
import { registerPWA } from './pwa.js';

registerPWA(); // installable app + offline support (service worker in production builds)

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppProvider>
        <App />
      </AppProvider>
    </BrowserRouter>
  </React.StrictMode>
);
