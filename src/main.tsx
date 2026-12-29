import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ClientSignoffView } from './components/ClientSignoffView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { resolveSignoffTokenFromLocation } from './signoffStore.ts';
import './index.css';

function RootRouter() {
  const [signoffToken, setSignoffToken] = useState<string | null>(() =>
    resolveSignoffTokenFromLocation()
  );

  useEffect(() => {
    const syncRoute = () => {
      setSignoffToken(resolveSignoffTokenFromLocation());
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  if (signoffToken) {
    return <ClientSignoffView token={signoffToken} />;
  }
  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <RootRouter />
  </ErrorBoundary>
);
