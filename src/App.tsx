import { useState } from 'react';
import MainLayout from './components/layout/MainLayout';
import AuthPage, { type AuthMode } from './components/pages/AuthPage';
import LandingPage from './components/pages/LandingPage';
import { AppProvider } from './context/AppContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import '@xyflow/react/dist/style.css';
import './index.css';

type AppView = 'landing' | 'login' | 'signup' | 'workspace';

function AppRouter() {
  const { isAuthenticated } = useAuth();
  const [view, setView] = useState<AppView>(() => (isAuthenticated ? 'workspace' : 'landing'));

  // Protect workspace route without cascading setState inside useEffect
  const effectiveView: AppView = !isAuthenticated && view === 'workspace' ? 'login' : view;

  if (effectiveView === 'workspace') {
    return (
      <AppProvider>
        <div className="w-full h-screen bg-gray-50 flex flex-col text-gray-900 font-sans overflow-hidden">
          <MainLayout />
        </div>
      </AppProvider>
    );
  }

  if (effectiveView === 'login' || effectiveView === 'signup') {
    const initialMode: AuthMode = effectiveView === 'signup' ? 'signup' : 'login';
    return (
      <AuthPage
        key={effectiveView}
        initialMode={initialMode}
        onSuccess={() => setView('workspace')}
        onBackHome={() => setView('landing')}
      />
    );
  }

  return (
    <LandingPage
      isAuthenticated={isAuthenticated}
      onGetStarted={() => setView(isAuthenticated ? 'workspace' : 'login')}
      onLoginClick={() => setView('login')}
    />
  );
}

function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}

export default App;
