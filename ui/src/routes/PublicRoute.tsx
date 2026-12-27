import { Navigate, Outlet } from 'react-router-dom';
import { PATHS } from './paths';
import { useAuthStore } from '../store/useAuthStore';

/**
 * Route dành cho trang công khai (đăng nhập/đăng ký), chuyển hướng vào bảng điều khiển nếu đã đăng nhập.
 * - Input: Không có (đọc isAuthenticated từ useAuthStore)
 * - Output: Navigate tới trang chủ bảng điều khiển nếu đã đăng nhập, hoặc Outlet nếu chưa
 */
export const PublicRoute = () => {
  const { isAuthenticated } = useAuthStore();

  if (isAuthenticated) {
    return <Navigate to={PATHS.DASHBOARD} replace />;
  }

  return <Outlet />;
};