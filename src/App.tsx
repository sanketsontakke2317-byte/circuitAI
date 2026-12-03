import MainLayout from './components/layout/MainLayout';
import { AppProvider } from './context/AppContext';
import '@xyflow/react/dist/style.css';
import './index.css';

function App() {
  return (
    <AppProvider>
      <div className="w-full h-screen bg-gray-50 flex flex-col text-gray-900 font-sans overflow-hidden">
        <MainLayout />
      </div>
    </AppProvider>
  );
}

export default App;
