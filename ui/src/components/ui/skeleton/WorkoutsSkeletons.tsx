import { Skeleton } from './Skeleton';

/**
 * Khung xương danh sách thẻ kế hoạch tập (PlanCard) trong thanh bên trái.
 */
export function WorkoutPlanCardsSkeleton() {
  return (
    <div className="plans-loading-skeleton shwi-skel-ex-rows" aria-busy="true" aria-label="Loading workout plans">
      {[0, 1].map((idx) => (
        <div key={idx} className="shwi-skeleton-card shwi-skel-plan-item">
          <div className="shwi-skeleton-between">
            <Skeleton width="62%" height="1.15rem" variant="text" />
            <Skeleton width="4.2rem" height="1.35rem" variant="pill" />
          </div>
          <Skeleton width="100%" height="0.35rem" variant="pill" tone="subtle" />
          <div className="shwi-skel-pills-row">
            <Skeleton width="2.2rem" height="1.5rem" variant="pill" />
            <Skeleton width="2.2rem" height="1.5rem" variant="pill" />
            <Skeleton width="2.2rem" height="1.5rem" variant="pill" />
            <Skeleton width="2.2rem" height="1.5rem" variant="pill" />
            <Skeleton width="2.2rem" height="1.5rem" variant="pill" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Khung xương cho thanh bên trái PlansSidebar trong trang Workouts.
 */
export function PlansSidebarSkeleton() {
  return (
    <div className="shwi-skeleton-card shwi-skel-plans-sidebar" aria-busy="true" aria-label="Loading workout plans sidebar">
      <div className="shwi-skeleton-between">
        <Skeleton width="6.5rem" height="0.85rem" variant="text" />
      </div>
      <WorkoutPlanCardsSkeleton />
      <Skeleton height="2.75rem" radius="0.75rem" tone="subtle" />
    </div>
  );
}

/**
 * Khung xương cho thẻ PlanSummaryCard phía trên lịch tuần.
 */
export function PlanSummaryCardSkeleton() {
  return (
    <div className="shwi-skeleton-card shwi-skel-plan-summary" aria-busy="true" aria-label="Loading plan summary">
      <div className="shwi-skeleton-between">
        <Skeleton width="13.5rem" height="1.6rem" variant="text" />
        <Skeleton width="11.5rem" height="2.5rem" radius="0.65rem" />
      </div>
    </div>
  );
}

/**
 * Khung xương cho lưới 7 ngày tập trong WeeklyScheduleGrid khi đang tải tuần chưa cache.
 */
export function WorkoutWeekGridSkeleton() {
  return (
    <div className="weekly-schedule-grid-7 shwi-skel-week-grid" aria-busy="true" aria-label="Loading weekly schedule">
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="shwi-skel-week-day">
          <Skeleton width="2.2rem" height="0.85rem" variant="text" />
          <Skeleton width="3rem" height="0.75rem" variant="text" />
          <Skeleton width="78%" height="1.1rem" variant="text" />
          <Skeleton width="55%" height="0.8rem" variant="text" />
        </div>
      ))}
    </div>
  );
}

/**
 * Khung xương đầy đủ cho khu vực lịch tuần gồm thanh chọn khoảng ngày và hai nút điều hướng tuần.
 */
export function WorkoutWeekSectionSkeleton() {
  return (
    <div className="shwi-skel-week-section" aria-busy="true" aria-label="Loading weekly schedule section">
      <div className="shwi-skeleton-between">
        <Skeleton width="11rem" height="0.95rem" variant="text" />
        <Skeleton width="7rem" height="1.75rem" variant="pill" />
      </div>
      <div className="shwi-skel-week-nav-row">
        <Skeleton width="2.25rem" height="2.25rem" radius="0.6rem" />
        <WorkoutWeekGridSkeleton />
        <Skeleton width="2.25rem" height="2.25rem" radius="0.6rem" />
      </div>
    </div>
  );
}

/**
 * Khung xương cho thẻ chi tiết ngày tập DayDetailCard trong WorkoutPlanner.
 */
export function WorkoutDayDetailSkeleton() {
  return (
    <div className="shwi-skeleton-card shwi-skel-day-detail" aria-busy="true" aria-label="Loading workout day details">
      <div className="shwi-skeleton-between">
        <div className="shwi-skeleton-row">
          <Skeleton width="13.5rem" height="1.65rem" />
          <Skeleton width="5.5rem" height="1.4rem" variant="pill" />
        </div>
        <Skeleton width="2.1rem" height="2.1rem" radius="0.55rem" />
      </div>
      <div className="shwi-skel-ex-rows">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="shwi-skel-ex-row">
            <div className="shwi-skeleton-row" style={{ flex: 1 }}>
              <Skeleton width={28} height={28} radius="0.45rem" />
              <div className="shwi-skeleton-col">
                <Skeleton width="48%" height="1rem" variant="text" />
                <Skeleton width="26%" height="0.78rem" variant="text" />
              </div>
            </div>
            <Skeleton width="9rem" height="1.65rem" variant="pill" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Khung xương danh sách chọn bài tập dùng chung trong hộp thoại tìm bài tập (NewPlanModal & WorkoutSession).
 */
export function ExercisePickerSkeleton() {
  return (
    <div className="shwi-skel-ex-rows" aria-busy="true" aria-label="Loading exercises">
      {[0, 1, 2, 3, 4].map((idx) => (
        <div key={idx} className="shwi-skel-ex-row">
          <div className="shwi-skeleton-col">
            <Skeleton width="56%" height="0.95rem" variant="text" />
            <Skeleton width="34%" height="0.75rem" variant="text" />
          </div>
          <Skeleton width={20} height={20} variant="circle" />
        </div>
      ))}
    </div>
  );
}

/**
 * Khung xương toàn trang Workouts khớp bố cục đầu trang + lưới 2 cột (252px | 4fr) của ModernWorkoutPlanner.
 */
export function WorkoutsPageSkeleton() {
  return (
    <div className="shwi-skel-workouts-route" aria-busy="true" aria-label="Loading workout planner">
      <div className="shwi-skeleton-between shwi-skel-dash-header">
        <div className="shwi-skeleton-col" style={{ gap: '0.45rem', maxWidth: '100%' }}>
          <Skeleton width="min(17.5rem, 72vw)" height="2.25rem" radius="0.65rem" />
          <Skeleton width="min(23rem, 86vw)" height="0.95rem" variant="text" />
        </div>
        <Skeleton width="10.5rem" height="2rem" variant="pill" />
      </div>
      <div className="shwi-skel-workouts-grid">
        <PlansSidebarSkeleton />
        <div className="shwi-skel-workouts-right">
          <PlanSummaryCardSkeleton />
          <WorkoutWeekSectionSkeleton />
          <WorkoutDayDetailSkeleton />
        </div>
      </div>
    </div>
  );
}
