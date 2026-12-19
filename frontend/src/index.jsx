import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { Buffer } from 'buffer';

// Import CSS
import './index.css';

// Import App Component
import App from './App';

// Providers
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import { InventoryProvider } from './context/InventoryContext';

// --- POLYFILLS (Must run AFTER imports) ---
window.Buffer = Buffer;

const root = createRoot(document.getElementById('root'));

root.render(
  <React.StrictMode>
    <HelmetProvider>
      <ThemeProvider>
        <AuthProvider>
          <InventoryProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </InventoryProvider>
        </AuthProvider>
      </ThemeProvider>
    </HelmetProvider>
  </React.StrictMode>
);

// Dispatch custom event for pre-rendering (help Puppeteer know when to capture)
setTimeout(() => {
  document.dispatchEvent(new Event('custom-render-trigger'));
}, 1000);

