/**
 * Thẻ tóm tắt kế hoạch đang xem và nút hành động chính (Kích hoạt hoặc Bắt đầu buổi tập hôm nay).
 * - Đầu vào: Không có (đọc trực tiếp từ `useWorkoutStore`, `useWorkoutPlannerState`, `usePlanActions` và `useDayActions`).
 * - Đầu ra: Khối `.planner-card.top-summary-card`.
 */
import React from 'react';
import { Play } from 'lucide-react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { useWorkoutStore } from '../../../../../store/useWorkoutStore';
import { formatDateIso, getMondayOfWeek } from '../../../../../utils/dateUtils';
import { PlanSummaryCardSkeleton } from '../../../../ui/skeleton/PageSkeletons';
import { useDayActions } from '../hooks/useDayActions';
import { usePlanActions } from '../hooks/usePlanActions';
import { useWorkoutPlannerState } from '../hooks/useWorkoutPlannerState';

export const PlanSummaryCard: React.FC = () => {
    const { t } = useLanguage();
    const isInitialLoading = useWorkoutStore((s) => s.isInitialLoading);
    const hasLoadedPlans = useWorkoutStore((s) => s.hasLoadedPlans);
    const isStartingToday = useWorkoutStore((s) => s.isStartingToday);
    const currentMondayIso = formatDateIso(getMondayOfWeek(0));
    const currentWeekDays = useWorkoutStore((s) => s.schedulesByWeek[currentMondayIso]);

    const {
        schedule,
        activeRoutine,
        displayedRoutine,
        isViewingActivePlan,
        todayIso
    } = useWorkoutPlannerState();

    const { handleRequestActivatePlan } = usePlanActions();
    const { hasInProgressSession, handleStartTodayWorkout } = useDayActions();

    const canStartToday = Boolean(
        activeRoutine ||
            hasInProgressSession ||
            (currentWeekDays || schedule).some((d) => d.date === todayIso && !d.isRestDay)
    );

    if (isInitialLoading && !hasLoadedPlans && !displayedRoutine) {
        return <PlanSummaryCardSkeleton />;
    }

    return (
        <div className="planner-card top-summary-card">
            <div className="summary-left">
                <h2 className="summary-plan-title">
                    {displayedRoutine
                        ? displayedRoutine.name.toUpperCase()
                        : t('workout.noPlanSelected')}
                </h2>
            </div>

            <div className="summary-right">
                {!isViewingActivePlan && displayedRoutine ? (
                    <button
                        type="button"
                        className="btn-activate-plan-primary"
                        onClick={() => handleRequestActivatePlan(displayedRoutine)}
                    >
                        <span>{t('workout.activatePlanBtn')}</span>
                    </button>
                ) : (
                    <button
                        type="button"
                        className="btn-start-workout"
                        onClick={() => {
                            void handleStartTodayWorkout();
                        }}
                        disabled={isStartingToday || !canStartToday}
                        aria-busy={isStartingToday}
                    >
                        <Play
                            size={14}
                            strokeWidth={2.4}
                            className="play-icon-cyan"
                            aria-hidden="true"
                        />
                        <span>
                            {hasInProgressSession
                                ? t('workout.resumeTodayWorkout')
                                : t('workout.startTodayWorkout')}
                        </span>
                    </button>
                )}
            </div>
        </div>
    );
};
