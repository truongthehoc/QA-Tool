import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { BundlesPage } from './pages/BundlesPage';
import { LoginPage } from './pages/LoginPage';
import { LogsPage } from './pages/LogsPage';
import { ReleasesPage } from './pages/ReleasesPage';
import { SoftwaresPage } from './pages/SoftwaresPage';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route path="/" element={<Navigate to="/softwares" replace />} />
              <Route path="/softwares" element={<SoftwaresPage />} />
              <Route path="/bundles" element={<BundlesPage />} />
              <Route path="/releases" element={<ReleasesPage />} />
              <Route path="/logs" element={<LogsPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/softwares" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
