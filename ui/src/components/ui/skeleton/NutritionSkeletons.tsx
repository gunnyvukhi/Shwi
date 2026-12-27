import { Skeleton } from './Skeleton';

const TREND_BAR_HEIGHTS = ['64%', '82%', '55%', '90%', '72%', '45%', '76%'];

/**
 * Khung xương cho biểu mẫu thêm món ăn FoodLoggerCard trên trang Nutrition.
 */
export function FoodLoggerCardSkeleton() {
  return (
    <section className="shwi-skeleton-card" aria-busy="true" aria-label="Loading food logger">
      <div className="shwi-skeleton-col" style={{ gap: '0.35rem' }}>
        <Skeleton width="10.5rem" height="1.35rem" variant="text" />
        <Skeleton width="15rem" height="0.85rem" variant="text" />
      </div>

      <div className="shwi-skel-4col">
        <Skeleton height="2.45rem" radius="0.65rem" />
        <Skeleton height="2.45rem" radius="0.65rem" />
        <Skeleton height="2.45rem" radius="0.65rem" />
        <Skeleton height="2.45rem" radius="0.65rem" />
      </div>

      <Skeleton height="2.85rem" radius="0.75rem" />

      <div className="shwi-skel-pills-row">
        <Skeleton width="5.2rem" height="1.75rem" variant="pill" />
        <Skeleton width="5.6rem" height="1.75rem" variant="pill" />
        <Skeleton width="4.8rem" height="1.75rem" variant="pill" />
        <Skeleton width="5.4rem" height="1.75rem" variant="pill" />
      </div>

      <div className="shwi-skel-2col">
        <Skeleton height="2.45rem" radius="0.65rem" />
        <Skeleton height="2.45rem" radius="0.65rem" />
      </div>

      <Skeleton height="2.85rem" radius="0.75rem" />
    </section>
  );
}

/**
 * Khung xương cho danh sách món đã ăn MealTimelineCard.
 */
export function NutritionTimelineSkeleton() {
  return (
    <section className="shwi-skeleton-card" aria-busy="true" aria-label="Loading daily food log">
      <div className="shwi-skeleton-between">
        <Skeleton width="11rem" height="1.35rem" variant="text" />
        <Skeleton width="4.5rem" height="1.5rem" variant="pill" />
      </div>

      <div className="shwi-skel-pills-row">
        <Skeleton width="4rem" height="1.9rem" variant="pill" />
        <Skeleton width="4.5rem" height="1.9rem" variant="pill" />
        <Skeleton width="4.5rem" height="1.9rem" variant="pill" />
        <Skeleton width="4.5rem" height="1.9rem" variant="pill" />
        <Skeleton width="4.5rem" height="1.9rem" variant="pill" />
      </div>

      <div className="shwi-skel-ex-rows">
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="shwi-skel-ex-row">
            <div className="shwi-skeleton-row" style={{ flex: 1 }}>
              <Skeleton width={36} height={36} radius="0.5rem" />
              <div className="shwi-skeleton-col">
                <Skeleton width="54%" height="1rem" variant="text" />
                <Skeleton width="34%" height="0.78rem" variant="text" />
              </div>
            </div>
            <Skeleton width="7.5rem" height="2rem" />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Khung xương cho thẻ tổng kết dinh dưỡng ngày DailySummaryCard.
 */
export function NutritionSummarySkeleton() {
  return (
    <section className="shwi-skeleton-card" aria-busy="true" aria-label="Loading daily nutrition summary">
      <div className="shwi-skeleton-between">
        <div className="shwi-skeleton-col" style={{ gap: '0.35rem' }}>
          <Skeleton width="9rem" height="1.35rem" variant="text" />
          <Skeleton width="11.5rem" height="0.85rem" variant="text" />
        </div>
        <Skeleton width="5.5rem" height="1.65rem" variant="pill" />
      </div>

      <div className="shwi-skeleton-row" style={{ gap: '1.25rem' }}>
        <Skeleton width="7.5rem" height="7.5rem" variant="circle" />
        <div className="shwi-skeleton-col">
          <Skeleton width="10rem" height="2.2rem" />
          <Skeleton width="7.5rem" height="1.5rem" variant="pill" />
          <div className="shwi-skeleton-row">
            <Skeleton width="4.8rem" height="1.4rem" />
            <Skeleton width="5.2rem" height="1.4rem" />
          </div>
        </div>
      </div>

      <div className="shwi-skel-3col">
        <Skeleton height="5.5rem" />
        <Skeleton height="5.5rem" />
        <Skeleton height="5.5rem" />
      </div>

      <Skeleton height="7.8rem" tone="subtle" />
    </section>
  );
}

/**
 * Khung xương cho biểu đồ xu hướng calo 7 ngày WeeklyCalorieTrendCard.
 */
export function NutritionTrendSkeleton() {
  return (
    <section className="shwi-skeleton-card" aria-busy="true" aria-label="Loading weekly calorie trend">
      <div className="shwi-skeleton-between">
        <div className="shwi-skeleton-col" style={{ gap: '0.35rem' }}>
          <Skeleton width="10.5rem" height="1.35rem" variant="text" />
          <Skeleton width="13rem" height="0.85rem" variant="text" />
        </div>
        <Skeleton width="6rem" height="1.55rem" variant="pill" />
      </div>

      <div className="shwi-skel-bar-plot" style={{ height: '12.5rem' }} aria-hidden="true">
        {TREND_BAR_HEIGHTS.map((height, idx) => (
          <div key={idx} className="shwi-skel-bar-col">
            <div className="shwi-skel-bar-track">
              <Skeleton width="75%" height={height} radius="0.35rem 0.35rem 0 0" />
            </div>
            <Skeleton width="1.8rem" height="0.68rem" variant="text" />
          </div>
        ))}
      </div>

      <div className="shwi-skel-7col">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} height="2.75rem" radius="0.65rem" />
        ))}
      </div>
    </section>
  );
}

/**
 * Khung xương toàn trang Nutrition khớp 1:1 thanh điều hướng ngày và bố cục 2 cột (1.22fr | 1fr).
 */
export function NutritionPageSkeleton() {
  return (
    <div className="shwi-skel-nutrition-page" aria-busy="true" aria-label="Loading nutrition page">
      <div className="shwi-skel-nutrition-top">
        <div className="shwi-skeleton-col" style={{ gap: '0.45rem' }}>
          <Skeleton width="15rem" height="2.35rem" radius="0.6rem" />
          <Skeleton width="21rem" height="0.9rem" variant="text" />
        </div>
        <div className="shwi-skeleton-row" style={{ flexWrap: 'wrap' }}>
          <Skeleton width="2.4rem" height="2.4rem" radius="0.5rem" />
          <Skeleton width="9.5rem" height="2.4rem" radius="0.5rem" />
          <Skeleton width="2.4rem" height="2.4rem" radius="0.5rem" />
          <Skeleton width="8.2rem" height="2.4rem" radius="0.75rem" />
        </div>
      </div>

      <div className="shwi-skel-nutrition-grid">
        <div className="shwi-skel-nutrition-col">
          <FoodLoggerCardSkeleton />
          <NutritionTimelineSkeleton />
        </div>
        <div className="shwi-skel-nutrition-col">
          <NutritionSummarySkeleton />
          <NutritionTrendSkeleton />
        </div>
      </div>
    </div>
  );
}
