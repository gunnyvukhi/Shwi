import { getThemeStyles } from '../../../config/theme';
import { useThemeStore } from '../../../store/useThemeStore';
import type { ProfileTab } from '../../../utils/profileUtils';
import { DashboardSkeleton } from './DashboardSkeletons';
import { NutritionPageSkeleton } from './NutritionSkeletons';
import { ProfilePageSkeleton } from './ProfileSkeletons';
import { Skeleton } from './Skeleton';
import type { AppShellSkeletonVariant } from './skeletonVariant';
import { WorkoutsPageSkeleton } from './WorkoutsSkeletons';
import { WorkoutSessionPageSkeleton } from './WorkoutSessionSkeletons';

export type { AppShellSkeletonVariant };

/**
 * Khung xương cho thanh Header cố định phía trên trong khu vực ứng dụng.
 */
export function HeaderSkeleton() {
  return (
    <div className="shwi-skel-header-bar" aria-hidden="true">
      <div className="shwi-skel-header-inner">
        <Skeleton width={32} height={32} radius="0.6rem" />
        <div className="shwi-skel-header-nav">
          <Skeleton width={82} height={22} variant="pill" />
          <Skeleton width={82} height={22} variant="pill" />
          <Skeleton width={82} height={22} variant="pill" />
          <Skeleton width={82} height={22} variant="pill" />
        </div>
        <div className="shwi-skeleton-row" style={{ gap: '0.55rem' }}>
          <Skeleton width={34} height={34} radius="0.55rem" />
          <Skeleton width={34} height={34} radius="0.55rem" />
          <Skeleton width={36} height={36} variant="circle" />
        </div>
      </div>
    </div>
  );
}

/**
 * Khung xương cho thanh điều hướng dưới cùng trên thiết bị di động (`< 768px`).
 */
export function MobileNavSkeleton() {
  return (
    <div className="shwi-skel-mobile-nav" aria-hidden="true">
      <div className="shwi-skel-mobile-nav-inner">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="shwi-skel-mobile-nav-item">
            <Skeleton width={20} height={20} radius="0.35rem" />
            <Skeleton width={40} height={9} variant="text" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Khung xương toàn trang khớp bố cục từng route (`dashboard`, `workouts`, `session`, `nutrition`, `profile`) khi khôi phục phiên hoặc tải chunk.
 */
export function AppShellSkeleton({
  variant = 'dashboard',
  profileTab = 'overview',
}: {
  variant?: AppShellSkeletonVariant;
  profileTab?: ProfileTab;
}) {
  const isDarkTheme = useThemeStore((s) => s.isDarkTheme);
  const mainClass =
    variant === 'session'
      ? 'shwi-skel-shell-main shwi-skel-shell-main--session'
      : 'shwi-skel-shell-main';

  return (
    <div
      className={`app-wrapper ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
      style={getThemeStyles(isDarkTheme)}
      aria-busy="true"
      aria-label={`Loading ${variant} view`}
    >
      <HeaderSkeleton />

      <div className={mainClass}>
        {variant === 'profile' ? (
          <ProfilePageSkeleton tab={profileTab} />
        ) : variant === 'session' ? (
          <WorkoutSessionPageSkeleton />
        ) : variant === 'workouts' ? (
          <WorkoutsPageSkeleton />
        ) : variant === 'nutrition' ? (
          <NutritionPageSkeleton />
        ) : (
          <DashboardSkeleton />
        )}
      </div>

      <MobileNavSkeleton />
    </div>
  );
}
