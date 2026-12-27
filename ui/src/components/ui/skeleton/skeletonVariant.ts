import { PATHS } from '../../../routes/paths';

export type AppShellSkeletonVariant = 'dashboard' | 'workouts' | 'nutrition' | 'profile' | 'session';

/**
 * Xác định biến thể khung xương toàn trang khớp với đường dẫn URL hiện tại trong vùng đăng nhập.
 */
export function resolveAppSkeletonVariant(pathname: string): AppShellSkeletonVariant {
  if (pathname.startsWith(PATHS.WORKOUT_SESSION)) return 'session';
  if (pathname.startsWith(PATHS.WORKOUTS)) return 'workouts';
  if (pathname.startsWith(PATHS.NUTRITION)) return 'nutrition';
  if (pathname.startsWith(PATHS.PROFILE)) return 'profile';
  return 'dashboard';
}
