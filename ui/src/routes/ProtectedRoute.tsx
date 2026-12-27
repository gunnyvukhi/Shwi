import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { PATHS } from './paths';
import { useAuthStore } from '../store/useAuthStore';
import { AppShellSkeleton } from '../components/ui/skeleton/PageSkeletons';
import { resolveAppSkeletonVariant } from '../components/ui/skeleton/skeletonVariant';
import { FloatingWorkoutResumeBox } from '../components/ui/other/WorkoutSessionBanner/FloatingWorkoutResumeBox';
import { parseProfileTab } from '../utils/profileUtils';

/**
 * Route bảo vệ các trang yêu cầu đăng nhập, tự động chuyển về trang đăng nhập nếu chưa xác thực.
 * - Input: Không có (đọc trạng thái xác thực từ useAuthStore và route hiện tại từ useLocation)
 * - Output: Outlet kèm FloatingWorkoutResumeBox nếu đã đăng nhập, Navigate về trang đăng nhập nếu chưa, hoặc AppShellSkeleton khớp route khi đang khởi tạo
 */
export const ProtectedRoute = () => {
  const location = useLocation();
  const { isAuthenticated, isInitializing } = useAuthStore();

  if (isInitializing && !isAuthenticated) {
    const variant = resolveAppSkeletonVariant(location.pathname);
    const profileTab =
      variant === 'profile'
        ? parseProfileTab(new URLSearchParams(location.search).get('tab'))
        : 'overview';
    return <AppShellSkeleton variant={variant} profileTab={profileTab} />;
  }

  if (!isAuthenticated) {
    return <Navigate to={PATHS.LOGIN} replace />;
  }

  return (
    <>
      <Outlet />
      <FloatingWorkoutResumeBox />
    </>
  );
};
