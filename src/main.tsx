import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/onest';
import '@fontsource-variable/unbounded';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './styles/tokens.css';
import './styles/global.css';
import './styles/platform.css';
import './styles/cosmic.css';
import './styles/obsidian.css';
import './styles/universe.css';
import './styles/guide.css';
import './styles/print.css';
import { App } from './App';
import { bootstrapNativeApiAuth } from './utils/api';
import { getSavedPrivacyScreenPref, setAndroidPrivacyScreen } from './utils/secureTokenVault';
import { isNativeMobile } from './utils/nativeMobile';

const rootEl = document.getElementById('root')!;

const renderApp = () => {
  createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
};

if (isNativeMobile()) {
  void Promise.all([
    bootstrapNativeApiAuth(),
    setAndroidPrivacyScreen(getSavedPrivacyScreenPref()),
  ]).finally(renderApp);
} else {
  renderApp();
}
