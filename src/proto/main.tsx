import React from 'react';
import { createRoot } from 'react-dom/client';
import './proto.css';
import { StellarProtoApp } from './StellarProtoApp';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <StellarProtoApp />
    </React.StrictMode>
  );
}
