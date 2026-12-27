import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { router } from './routes';
import { initCrossTabSync } from './services/crossTabSync';
import { startServerEventSync, stopServerEventSync } from './services/serverEventSync';
import { useAuthStore } from './store/useAuthStore';
import { useSyncQueueStore } from './store/useSyncQueueStore';
import { LanguageProvider } from './context/LanguageProvider';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || 'dummy_client_id';

/**
 * Component gốc của ứng dụng, kiểm tra trạng thái đăng nhập khi khởi chạy và bọc các provider toàn cục.
 * - Input: Không có
 * - Output: Giao diện gốc kèm LanguageProvider, GoogleOAuthProvider và RouterProvider
 */
function App() {
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const token = useAuthStore((state) => state.token);
  const initSyncListeners = useSyncQueueStore((state) => state.initSyncListeners);

  useEffect(() => {
    initCrossTabSync();
    initSyncListeners();
    void checkAuth();
  }, [checkAuth, initSyncListeners]);

  useEffect(() => {
    if (isAuthenticated && token) {
      startServerEventSync();
      return () => {
        stopServerEventSync();
      };
    }
    stopServerEventSync();
    return undefined;
  }, [isAuthenticated, token]);

  return (
    <LanguageProvider>
      <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
        <RouterProvider router={router} />
      </GoogleOAuthProvider>
    </LanguageProvider>
  );
}

export default App;