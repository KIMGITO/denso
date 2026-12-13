import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import PayReturnPage from './app/PayReturnPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installCrashHandlers } from './services/crashReporter';
import './index.css';

installCrashHandlers();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fullScreen>
      {window.location.pathname === '/pay-return' ? <PayReturnPage /> : <App />}
    </ErrorBoundary>
  </StrictMode>,
);
