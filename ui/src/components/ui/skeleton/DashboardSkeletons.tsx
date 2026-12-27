import { Skeleton, SkeletonText } from './Skeleton';

const HOUR_BAR_HEIGHTS = ['0.45rem', '0.9rem', '1.35rem', '0.65rem', '1.55rem', '1.1rem', '0.8rem', '1.45rem', '0.6rem', '1.05rem'];
const GYM_BAR_HEIGHTS = ['42%', '0%', '68%', '52%', '0%', '84%', '60%'];

/**
 * Khung xương riêng cho thẻ MovementCard (bước chân, calo đốt cháy và biểu đồ buổi tập tuần).
 */
export function MovementCardSkeleton() {
  return (
    <div className="shwi-skeleton-card shwi-skel-movement" aria-busy="true" aria-label="Loading movement summary">
      <div className="shwi-skeleton-between">
        <Skeleton width="7.5rem" height="1.15rem" variant="text" />
        <Skeleton width="4.4rem" height="1.45rem" variant="pill" />
      </div>

      <div className="shwi-skel-move-metrics">
        {/* Khối bước chân + vòng tròn tiến độ + thanh theo giờ */}
        <div className="shwi-skel-move-box">
          <div className="shwi-skeleton-row">
            <Skeleton width={56} height={56} variant="circle" />
            <div className="shwi-skeleton-col" style={{ gap: '0.35rem' }}>
              <Skeleton width="4.5rem" height="0.78rem" variant="text" />
              <Skeleton width="6.2rem" height="1.75rem" variant="text" />
              <Skeleton width="7.5rem" height="0.75rem" variant="text" />
            </div>
          </div>
          <div className="shwi-skel-move-hours" aria-hidden="true">
            {HOUR_BAR_HEIGHTS.map((barH, idx) => (
              <div key={idx} className="shwi-skel-move-hour-col">
                <Skeleton width="100%" height={barH} radius="0.25rem" />
              </div>
            ))}
          </div>
        </div>

        {/* Khối calo tiêu thụ + phân bổ 3 vùng nhịp tim */}
        <div className="shwi-skel-move-box">
          <div className="shwi-skeleton-row">
            <Skeleton width={46} height={46} radius="0.75rem" />
            <div className="shwi-skeleton-col" style={{ gap: '0.35rem' }}>
              <Skeleton width="6.5rem" height="0.78rem" variant="text" />
              <Skeleton width="7rem" height="1.75rem" variant="text" />
              <Skeleton width="8.5rem" height="0.75rem" variant="text" />
            </div>
          </div>
          <div className="shwi-skeleton-col" style={{ gap: '0.45rem' }}>
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="shwi-skel-zone-row">
                <Skeleton width="3.8rem" height="0.7rem" variant="text" />
                <Skeleton width="100%" height="0.45rem" variant="pill" />
                <Skeleton width="2.1rem" height="0.7rem" variant="text" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Biểu đồ thời lượng tập gym 7 ngày */}
      <div className="shwi-skel-gym-box">
        <div className="shwi-skeleton-between">
          <div className="shwi-skeleton-row">
            <Skeleton width={32} height={32} radius="0.55rem" />
            <div className="shwi-skeleton-col" style={{ gap: '0.28rem' }}>
              <Skeleton width="6.5rem" height="0.9rem" variant="text" />
              <Skeleton width="9rem" height="0.72rem" variant="text" />
            </div>
          </div>
          <div className="shwi-skeleton-row" style={{ gap: '0.5rem' }}>
            <Skeleton width="5.5rem" height="1.45rem" variant="pill" />
            <Skeleton width={28} height={28} radius="0.5rem" />
          </div>
        </div>
        <div className="shwi-skel-bar-plot" style={{ height: '9.5rem' }} aria-hidden="true">
          {GYM_BAR_HEIGHTS.map((height, idx) => (
            <div key={idx} className="shwi-skel-bar-col">
              <div className="shwi-skel-bar-track">
                {height !== '0%' && <Skeleton width="100%" height={height} radius="0.3rem 0.3rem 0 0" />}
              </div>
              <Skeleton width="1.75rem" height="0.65rem" variant="text" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Khung xương riêng cho thẻ HeartRateCard (BPM, vùng nhịp tim và sóng ECG).
 */
export function HeartRateCardSkeleton() {
  return (
    <div className="shwi-skeleton-card shwi-skel-side-card" aria-busy="true" aria-label="Loading heart rate">
      <div className="shwi-skeleton-between">
        <div className="shwi-skeleton-row">
          <Skeleton width={38} height={38} radius="0.75rem" />
          <div className="shwi-skeleton-col" style={{ gap: '0.28rem' }}>
            <Skeleton width="5.5rem" height="0.95rem" variant="text" />
            <Skeleton width="7.2rem" height="0.72rem" variant="text" />
          </div>
        </div>
        <Skeleton width="3.5rem" height="1.35rem" variant="pill" />
      </div>

      <div className="shwi-skeleton-between">
        <div className="shwi-skeleton-row" style={{ alignItems: 'baseline', gap: '0.45rem' }}>
          <Skeleton width="4.2rem" height="2.2rem" />
          <Skeleton width="2rem" height="0.85rem" variant="text" />
        </div>
        <Skeleton width="4.5rem" height="1.45rem" variant="pill" />
      </div>

      <Skeleton height="3.2rem" radius="0.65rem" />

      <div className="shwi-skeleton-between">
        <Skeleton width="6.5rem" height="0.78rem" variant="text" />
        <Skeleton width="3.5rem" height="0.78rem" variant="text" />
      </div>
    </div>
  );
}

/**
 * Khung xương riêng cho thẻ SleepCard (thời lượng ngủ, hiệu suất và thanh giai đoạn giấc ngủ).
 */
export function SleepCardSkeleton() {
  return (
    <div className="shwi-skeleton-card shwi-skel-side-card" aria-busy="true" aria-label="Loading sleep summary">
      <div className="shwi-skeleton-between">
        <div className="shwi-skeleton-row">
          <Skeleton width={38} height={38} radius="0.75rem" />
          <Skeleton width="5rem" height="1rem" variant="text" />
        </div>
        <Skeleton width="4.5rem" height="1.35rem" variant="pill" />
      </div>

      <div className="shwi-skeleton-between">
        <Skeleton width="6.8rem" height="2.05rem" />
        <Skeleton width="6.2rem" height="1.45rem" variant="pill" />
      </div>

      <Skeleton height="0.65rem" variant="pill" />

      <div className="shwi-skel-sleep-pills">
        <Skeleton width="4.4rem" height="1.3rem" variant="pill" />
        <Skeleton width="4.4rem" height="1.3rem" variant="pill" />
        <Skeleton width="4.4rem" height="1.3rem" variant="pill" />
        <Skeleton width="4.4rem" height="1.3rem" variant="pill" />
      </div>
    </div>
  );
}

/**
 * Khung xương riêng cho thẻ NutritionMiniCard trên Dashboard.
 */
export function NutritionMiniCardSkeleton() {
  return (
    <div className="shwi-skeleton-card shwi-skel-side-card" aria-busy="true" aria-label="Loading nutrition summary">
      <div className="shwi-skeleton-between">
        <div className="shwi-skeleton-row">
          <Skeleton width={38} height={38} radius="0.75rem" />
          <Skeleton width="6rem" height="1rem" variant="text" />
        </div>
        <div className="shwi-skeleton-row" style={{ gap: '0.45rem' }}>
          <Skeleton width="5.5rem" height="1.45rem" variant="pill" />
          <Skeleton width={28} height={28} radius="0.5rem" />
        </div>
      </div>

      <Skeleton width="9.5rem" height="2rem" />

      <div className="shwi-skel-3col">
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="shwi-skel-macro-mini">
            <div className="shwi-skeleton-between">
              <Skeleton width="3.2rem" height="0.72rem" variant="text" />
              <Skeleton width="2.2rem" height="0.72rem" variant="text" />
            </div>
            <Skeleton width="3rem" height="1.25rem" variant="text" />
            <Skeleton height="0.35rem" variant="pill" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Khung xương riêng cho biểu đồ PRChart trên Dashboard.
 */
export function PRChartSkeleton() {
  return (
    <div className="shwi-skeleton-card" aria-busy="true" aria-label="Loading PR chart">
      <div className="shwi-skel-pr-head">
        <div className="shwi-skeleton-col" style={{ gap: '0.45rem' }}>
          <Skeleton width="12.5rem" height="1.45rem" variant="text" />
          <Skeleton width="15.5rem" height="0.9rem" variant="text" />
        </div>
        <div className="shwi-skel-pills-row">
          <Skeleton width="4.8rem" height="2rem" radius="0.5rem" />
          <Skeleton width="3.6rem" height="2rem" radius="0.5rem" />
          <Skeleton width="4.1rem" height="2rem" radius="0.5rem" />
          <Skeleton width="5rem" height="2rem" radius="0.5rem" />
        </div>
      </div>
      <div className="shwi-skel-chart-area" style={{ height: '14.5rem' }} aria-hidden="true">
        <Skeleton width="100%" height="100%" radius="0.85rem" tone="subtle" />
      </div>
    </div>
  );
}

/**
 * Khung xương riêng cho thẻ theo dõi cân nặng WeightCard trên Dashboard.
 */
export function WeightCardSkeleton() {
  return (
    <div className="shwi-skeleton-card" aria-busy="true" aria-label="Loading weight card">
      <div className="shwi-skeleton-between">
        <div className="shwi-skeleton-col" style={{ gap: '0.35rem' }}>
          <Skeleton width="9.5rem" height="1.35rem" variant="text" />
          <Skeleton width="12rem" height="0.85rem" variant="text" />
        </div>
        <Skeleton width="5.2rem" height="2.05rem" radius="0.6rem" />
      </div>
      <div className="shwi-skel-weight-body">
        <div className="shwi-skel-weight-ring-col">
          <Skeleton width={98} height={98} variant="circle" />
          <SkeletonText lines={2} widths={['5.5rem', '4rem']} lineHeight="0.82rem" />
        </div>
        <Skeleton width="100%" height="12.5rem" radius="0.85rem" tone="subtle" />
      </div>
    </div>
  );
}

/**
 * Khung xương riêng cho mô hình cơ thể FullBodyMuscles và StatusBox.
 */
export function FullBodyMusclesSkeleton() {
  return (
    <div className="shwi-skeleton-card shwi-skel-body-card" aria-busy="true" aria-label="Loading muscle condition">
      <Skeleton width="11.5rem" height="1.45rem" variant="text" style={{ margin: '0 auto' }} />

      <div className="shwi-skel-body-stage">
        <Skeleton width={32} height={32} variant="circle" />
        <Skeleton width="10.5rem" height="17.5rem" radius="1.5rem" tone="subtle" />
        <Skeleton width={32} height={32} variant="circle" />
      </div>

      <div className="shwi-skel-2col">
        <Skeleton height="2.35rem" radius="0.65rem" />
        <Skeleton height="2.35rem" radius="0.65rem" />
      </div>

      <div className="shwi-skel-status-box">
        <Skeleton width="8rem" height="1rem" variant="text" />
        <div className="shwi-skel-3col">
          <Skeleton height="2.75rem" radius="0.6rem" />
          <Skeleton height="2.75rem" radius="0.6rem" />
          <Skeleton height="2.75rem" radius="0.6rem" />
        </div>
      </div>
    </div>
  );
}

/**
 * Khung xương toàn trang Dashboard khớp bố cục header + stats grid (3fr/2fr) + charts & body grid (2fr/1fr).
 */
export function DashboardSkeleton() {
  return (
    <div className="shwi-skel-dashboard" aria-busy="true" aria-label="Loading dashboard">
      <div className="shwi-skeleton-between shwi-skel-dash-header">
        <Skeleton width="18rem" height="2.4rem" radius="0.65rem" />
        <Skeleton width="9.5rem" height="1.1rem" variant="text" />
      </div>

      <div className="shwi-skel-dash-stats">
        <div className="shwi-skel-dash-movement">
          <MovementCardSkeleton />
        </div>

        <div className="shwi-skel-dash-side">
          <HeartRateCardSkeleton />
          <SleepCardSkeleton />
          <NutritionMiniCardSkeleton />
        </div>
      </div>

      <div className="shwi-skel-dash-main">
        <div className="shwi-skel-dash-charts">
          <PRChartSkeleton />
          <WeightCardSkeleton />
        </div>

        <FullBodyMusclesSkeleton />
      </div>
    </div>
  );
}
