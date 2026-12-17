import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import StudioPage from './pages/StudioPage';
import HistoryPage from './pages/HistoryPage';
import AdminPage from './pages/AdminPage';
import AdminGenerationHistoryPage from './pages/AdminGenerationHistoryPage';
import AdminStudioPage from './pages/AdminStudioPage';
import ChatPage from './pages/ChatPage';
import CreditsPage from './pages/CreditsPage';
import PricingPage from './pages/PricingPage';
import BillingPage from './pages/BillingPage';
import TemplatesPage from './pages/TemplatesPage';
import ConversationsPage from './pages/ConversationsPage';
import ProfilePage from './pages/ProfilePage';

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center bg-[var(--canvas)] text-[var(--muted)]" role="status">
        Loading AdCraft AI…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        path="/"
        element={
          <Protected>
            <AppLayout />
          </Protected>
        }
      >
        <Route index element={<ChatPage />} />
        <Route path="studio" element={<StudioPage />} />
        <Route path="images" element={<ChatPage />} />
        <Route path="videos" element={<ChatPage />} />
        <Route path="edit" element={<ChatPage />} />
        <Route path="audio" element={<ChatPage />} />
        <Route path="documents" element={<ChatPage />} />
        <Route path="templates" element={<TemplatesPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="conversations" element={<ConversationsPage />} />
        <Route path="credits" element={<CreditsPage />} />
        <Route path="pricing" element={<PricingPage />} />
        <Route path="billing" element={<BillingPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="admin/studio" element={<AdminStudioPage />} />
        <Route path="admin/history" element={<AdminGenerationHistoryPage />} />
        <Route path="admin" element={<AdminPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
