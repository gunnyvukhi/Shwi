import { useWorkoutSessionStore } from '../../../store/useWorkoutSessionStore';
import { Skeleton } from './Skeleton';

/**
 * Khung xương chế độ xem trước / chỉnh sửa ngày tập trong WorkoutSession.
 */
export function WorkoutSessionPreviewSkeleton() {
  return (
    <div className="shwi-skel-session" aria-busy="true" aria-label="Loading workout session preview">
      <div className="shwi-skeleton-card">
        <div className="shwi-skeleton-between">
          <div className="shwi-skeleton-row" style={{ flex: 1 }}>
            <Skeleton width={38} height={38} radius="0.65rem" />
            <div className="shwi-skeleton-col">
              <Skeleton width="13.5rem" height="1.55rem" variant="text" />
              <Skeleton width="8.5rem" height="0.85rem" variant="text" />
            </div>
          </div>
          <Skeleton width="9rem" height="2.6rem" radius="0.65rem" />
        </div>
      </div>

      <div className="shwi-skel-ex-rows">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="shwi-skel-session-preview-row">
            <div className="shwi-skeleton-row" style={{ flex: 1 }}>
              <Skeleton width={30} height={30} radius="0.5rem" />
              <div className="shwi-skeleton-col">
                <Skeleton width="52%" height="1rem" variant="text" />
                <Skeleton width="28%" height="0.78rem" variant="text" />
              </div>
            </div>
            <div className="shwi-skel-session-steppers">
              <Skeleton width="5.5rem" height="2.1rem" radius="0.55rem" />
              <Skeleton width="5.5rem" height="2.1rem" radius="0.55rem" />
              <Skeleton width="5rem" height="2.1rem" radius="0.55rem" />
              <Skeleton width="5.5rem" height="2.1rem" radius="0.55rem" />
              <Skeleton width={32} height={32} radius="0.5rem" />
            </div>
          </div>
        ))}
      </div>

      <div className="shwi-skeleton-between" style={{ paddingTop: '0.25rem' }}>
        <Skeleton width="8.5rem" height="2.5rem" radius="0.75rem" />
        <Skeleton width="6.5rem" height="2.5rem" radius="0.75rem" />
      </div>
    </div>
  );
}

/**
 * Khung xương chế độ đang tập trực tiếp trong WorkoutSession (đồng hồ, thanh tiến độ và bảng từng set).
 */
export function WorkoutSessionActiveSkeleton() {
  return (
    <div className="shwi-skel-session" aria-busy="true" aria-label="Loading active workout session">
      <div className="shwi-skeleton-card">
        <div className="shwi-skeleton-between" style={{ flexWrap: 'wrap' }}>
          <Skeleton width="5.5rem" height="2.1rem" variant="pill" />
          <div className="shwi-skeleton-col" style={{ minWidth: '12rem' }}>
            <Skeleton width="100%" height="0.55rem" variant="pill" />
          </div>
          <Skeleton width="6.5rem" height="0.9rem" variant="text" />
        </div>
      </div>

      {[0, 1].map((cardIdx) => (
        <div key={cardIdx} className="shwi-skeleton-card">
          <div className="shwi-skeleton-between" style={{ flexWrap: 'wrap' }}>
            <div className="shwi-skeleton-row">
              <Skeleton width={30} height={30} radius="0.5rem" />
              <div className="shwi-skeleton-col" style={{ gap: '0.3rem' }}>
                <Skeleton width="11rem" height="1.05rem" variant="text" />
                <Skeleton width="5.5rem" height="0.78rem" variant="text" />
              </div>
            </div>
            <div className="shwi-skeleton-row">
              <Skeleton width="4.8rem" height="1.65rem" variant="pill" />
              <Skeleton width="6.2rem" height="2rem" radius="0.55rem" />
              <Skeleton width="5rem" height="2rem" radius="0.55rem" />
            </div>
          </div>

          <div className="shwi-skel-ex-rows">
            {[0, 1, 2].map((setIdx) => (
              <div key={setIdx} className="shwi-skel-set-row">
                <Skeleton width="2rem" height="1rem" variant="text" />
                <Skeleton width="100%" height="2.2rem" radius="0.5rem" />
                <Skeleton width="100%" height="2.2rem" radius="0.5rem" />
                <Skeleton width={34} height={34} radius="0.55rem" />
                <Skeleton width={30} height={30} radius="0.5rem" />
              </div>
            ))}
          </div>

          <Skeleton width="7.5rem" height="2rem" radius="0.55rem" />
        </div>
      ))}

      <div className="shwi-skeleton-between" style={{ flexWrap: 'wrap' }}>
        <Skeleton width="8.5rem" height="2.55rem" radius="0.75rem" />
        <div className="shwi-skeleton-row">
          <Skeleton width="6.5rem" height="2.55rem" radius="0.75rem" />
          <Skeleton width="9.5rem" height="2.55rem" radius="0.75rem" />
        </div>
      </div>
    </div>
  );
}

/**
 * Khung xương toàn trang WorkoutSession tự nhận biết phiên đang tập (nếu có) hoặc màn xem trước.
 */
export function WorkoutSessionPageSkeleton() {
  const phase = useWorkoutSessionStore((s) => s.session?.phase);
  if (phase === 'active') {
    return <WorkoutSessionActiveSkeleton />;
  }
  return <WorkoutSessionPreviewSkeleton />;
}
