import type { ProfileTab } from '../../../utils/profileUtils';
import { Skeleton, SkeletonText } from './Skeleton';

/**
 * Khung xương phần thẻ hồ sơ chính (ảnh bìa, ảnh đại diện chồng lấn, thông tin định danh và 3 chỉ số nhanh).
 */
export function ProfileHeroSkeleton() {
  return (
    <div className="shwi-skeleton-card" style={{ padding: 0, overflow: 'hidden' }}>
      <Skeleton height="188px" radius="0" tone="subtle" />
      <div className="shwi-skel-profile-hero-body">
        <div className="shwi-skel-profile-avatar-row">
          <Skeleton width={112} height={112} radius="1.25rem" className="shwi-skel-profile-avatar" />
          <div className="shwi-skel-profile-user-info">
            <div className="shwi-skel-profile-name-row">
              <div className="shwi-skeleton-col">
                <div className="shwi-skel-pills-row" style={{ alignItems: 'center' }}>
                  <Skeleton width="12rem" height="1.75rem" variant="text" />
                  <Skeleton width="4.5rem" height="1.35rem" variant="pill" />
                  <Skeleton width="5.2rem" height="1.35rem" variant="pill" />
                </div>
                <Skeleton width="16.5rem" height="0.9rem" variant="text" />
                <Skeleton width="20rem" height="0.88rem" variant="text" />
              </div>
              <Skeleton width="7.8rem" height="2.5rem" radius="0.75rem" />
            </div>

            <div className="shwi-skel-profile-hero-stats">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="shwi-skel-profile-stat-box">
                  <Skeleton width="2.6rem" height="1.45rem" variant="text" />
                  <Skeleton width="4.5rem" height="0.72rem" variant="text" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Khung xương cho thanh 4 tab điều hướng trong Profile.
 */
export function ProfileTabsSkeleton() {
  return (
    <div className="shwi-skel-profile-tabs" aria-hidden="true">
      <Skeleton width="6.5rem" height="2.4rem" radius="0.75rem" />
      <Skeleton width="6.8rem" height="2.4rem" radius="0.75rem" />
      <Skeleton width="7.4rem" height="2.4rem" radius="0.75rem" />
      <Skeleton width="6.5rem" height="2.4rem" radius="0.75rem" />
    </div>
  );
}

/**
 * Khung xương cho danh sách buổi tập đã hoàn thành ở tab Workouts trên Profile.
 */
export function ProfileWorkoutsListSkeleton() {
  return (
    <div className="shwi-skel-ex-rows" aria-busy="true" aria-label="Loading workout history">
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="shwi-skel-ex-row">
          <div className="shwi-skeleton-row" style={{ flex: 1 }}>
            <Skeleton width={42} height={42} radius="0.65rem" />
            <div className="shwi-skeleton-col">
              <Skeleton width="45%" height="1.05rem" variant="text" />
              <Skeleton width="28%" height="0.8rem" variant="text" />
            </div>
          </div>
          <Skeleton width="10rem" height="2.1rem" />
        </div>
      ))}
    </div>
  );
}

/**
 * Khung xương cho danh sách kỷ lục cá nhân (PR) trên trang Profile.
 */
export function ProfilePrListSkeleton() {
  return (
    <div className="shwi-skel-ex-rows" aria-busy="true" aria-label="Loading personal records">
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="shwi-skel-ex-row">
          <div className="shwi-skeleton-row" style={{ flex: 1 }}>
            <Skeleton width={36} height={36} radius="0.5rem" />
            <div className="shwi-skeleton-col">
              <Skeleton width="58%" height="0.95rem" variant="text" />
              <Skeleton width="38%" height="0.75rem" variant="text" />
            </div>
          </div>
          <Skeleton width="4rem" height="1.4rem" variant="pill" />
        </div>
      ))}
    </div>
  );
}

/**
 * Khung xương cho tab Tổng quan (Overview) trên Profile.
 */
export function ProfileOverviewTabSkeleton() {
  return (
    <div className="shwi-skel-profile-grid">
      <div className="shwi-skeleton-col" style={{ gap: '1.25rem' }}>
        <div className="shwi-skeleton-card">
          <div className="shwi-skeleton-between">
            <Skeleton width="10rem" height="1.3rem" variant="text" />
            <Skeleton width="6.5rem" height="1rem" variant="text" />
          </div>
          <div className="shwi-skel-metrics-4grid">
            <Skeleton height="5.4rem" radius="0.75rem" />
            <Skeleton height="5.4rem" radius="0.75rem" />
            <Skeleton height="5.4rem" radius="0.75rem" />
            <Skeleton height="5.4rem" radius="0.75rem" />
          </div>
          <Skeleton height="0.75rem" variant="pill" />
        </div>

        <div className="shwi-skeleton-card">
          <div className="shwi-skeleton-between">
            <Skeleton width="11rem" height="1.3rem" variant="text" />
            <Skeleton width="5.5rem" height="1rem" variant="text" />
          </div>
          <Skeleton height="0.65rem" variant="pill" />
          <div className="shwi-skel-3col">
            <Skeleton height="3.6rem" radius="0.75rem" />
            <Skeleton height="3.6rem" radius="0.75rem" />
            <Skeleton height="3.6rem" radius="0.75rem" />
          </div>
        </div>

        <div className="shwi-skeleton-card">
          <Skeleton width="9.5rem" height="1.3rem" variant="text" />
          <SkeletonText lines={3} widths={['100%', '100%', '100%']} lineHeight="1.2rem" gap="0.85rem" />
        </div>
      </div>

      <div className="shwi-skeleton-col" style={{ gap: '1.25rem' }}>
        <div className="shwi-skeleton-card">
          <Skeleton width="10.5rem" height="1.3rem" variant="text" />
          <ProfilePrListSkeleton />
        </div>
        <div className="shwi-skeleton-card">
          <Skeleton width="9.5rem" height="1.3rem" variant="text" />
          <div className="shwi-skel-ex-rows">
            {Array.from({ length: 6 }, (_, idx) => (
              <div key={idx} className="shwi-skeleton-between">
                <Skeleton width="42%" height="0.9rem" variant="text" />
                <Skeleton width="34%" height="0.9rem" variant="text" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Khung xương cho tab Buổi tập (Workouts) trên Profile.
 */
export function ProfileWorkoutsTabSkeleton() {
  return (
    <div className="shwi-skeleton-col" style={{ gap: '1.25rem' }}>
      <div className="shwi-skeleton-card">
        <div className="shwi-skeleton-between">
          <div className="shwi-skeleton-col" style={{ gap: '0.35rem' }}>
            <Skeleton width="11.5rem" height="1.35rem" variant="text" />
            <Skeleton width="14rem" height="0.82rem" variant="text" />
          </div>
          <Skeleton width="7.5rem" height="1rem" variant="text" />
        </div>
        <div className="shwi-skel-metrics-4grid">
          <Skeleton height="4.8rem" radius="0.75rem" />
          <Skeleton height="4.8rem" radius="0.75rem" />
          <Skeleton height="4.8rem" radius="0.75rem" />
          <Skeleton height="4.8rem" radius="0.75rem" />
        </div>
        <ProfileWorkoutsListSkeleton />
      </div>
    </div>
  );
}

/**
 * Khung xương cho tab Chỉ số cơ thể (Metrics) trên Profile.
 */
export function ProfileMetricsTabSkeleton() {
  return (
    <div className="shwi-skeleton-col" style={{ gap: '1.25rem' }}>
      <div className="shwi-skeleton-card">
        <div className="shwi-skeleton-between">
          <div className="shwi-skeleton-col" style={{ gap: '0.35rem' }}>
            <Skeleton width="11rem" height="1.35rem" variant="text" />
            <Skeleton width="15rem" height="0.82rem" variant="text" />
          </div>
          <div className="shwi-skeleton-row">
            <Skeleton width="6rem" height="1.55rem" variant="pill" />
            <Skeleton width="5.2rem" height="1.55rem" variant="pill" />
          </div>
        </div>
        <Skeleton height="280px" radius="0.85rem" tone="subtle" />
      </div>

      <div className="shwi-skeleton-card">
        <div className="shwi-skeleton-between">
          <Skeleton width="12rem" height="1.35rem" variant="text" />
          <Skeleton width="5.5rem" height="1rem" variant="text" />
        </div>
        <div className="shwi-skel-metrics-4grid">
          {Array.from({ length: 8 }, (_, idx) => (
            <Skeleton key={idx} height="5.2rem" radius="0.75rem" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Khung xương cho tab Cài đặt & Bảo mật (Settings) trên Profile.
 */
export function ProfileSettingsTabSkeleton() {
  return (
    <div className="shwi-skel-settings-grid">
      <div className="shwi-skeleton-card">
        <Skeleton width="11rem" height="1.35rem" variant="text" />
        <SkeletonText lines={4} widths={['90%', '85%', '78%', '82%']} lineHeight="1rem" gap="0.85rem" />
      </div>
      <div className="shwi-skeleton-card">
        <Skeleton width="10.5rem" height="1.35rem" variant="text" />
        <Skeleton height="2.6rem" radius="0.65rem" />
        <Skeleton height="2.6rem" radius="0.65rem" />
      </div>
      <div className="shwi-skeleton-card">
        <Skeleton width="11.5rem" height="1.35rem" variant="text" />
        <Skeleton height="2.65rem" radius="0.75rem" />
        <div className="shwi-skel-2col">
          <Skeleton height="2.65rem" radius="0.75rem" />
          <Skeleton height="2.65rem" radius="0.75rem" />
        </div>
      </div>
      <div className="shwi-skeleton-card">
        <Skeleton width="10rem" height="1.35rem" variant="text" />
        <Skeleton height="2.65rem" radius="0.75rem" />
        <div className="shwi-skel-2col">
          <Skeleton height="2.65rem" radius="0.75rem" />
          <Skeleton height="2.65rem" radius="0.75rem" />
        </div>
      </div>
    </div>
  );
}

/**
 * Khung xương toàn trang Profile hỗ trợ hiển thị khớp đúng tab đang mở (`overview` | `workouts` | `metrics` | `settings`).
 */
export function ProfilePageSkeleton({ tab = 'overview' }: { tab?: ProfileTab }) {
  return (
    <div className="shwi-skel-profile" aria-busy="true" aria-label="Loading profile">
      <ProfileHeroSkeleton />
      <ProfileTabsSkeleton />
      {tab === 'workouts' ? (
        <ProfileWorkoutsTabSkeleton />
      ) : tab === 'metrics' ? (
        <ProfileMetricsTabSkeleton />
      ) : tab === 'settings' ? (
        <ProfileSettingsTabSkeleton />
      ) : (
        <ProfileOverviewTabSkeleton />
      )}
    </div>
  );
}
