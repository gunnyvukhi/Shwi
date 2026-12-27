/**
 * Khung chi tiết của ngày đang chọn: gồm tiêu đề đổi buổi, badge trạng thái, menu thao tác và danh sách bài tập.
 * - Đầu vào: Không có (đọc dữ liệu ngày và cờ hiển thị từ `useWorkoutPlannerState`).
 * - Đầu ra: Card `.planner-card.day-detail-card` hoàn chỉnh hoặc Skeleton khi chưa có dữ liệu tuần.
 */
import React from 'react';
import { Check } from 'lucide-react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { useWorkoutStore } from '../../../../../store/useWorkoutStore';
import { formatDateIso, getMondayOfWeek } from '../../../../../utils/dateUtils';
import { WorkoutDayDetailSkeleton } from '../../../../ui/skeleton/PageSkeletons';
import { useWorkoutPlannerState } from '../hooks/useWorkoutPlannerState';
import { DayActionsMenu } from './DayActionsMenu';
import { DayExercisesList } from './DayExercisesList';
import { DaySessionPicker } from './DaySessionPicker';

export const DayDetailCard: React.FC = () => {
    const { t } = useLanguage();
    const weekOffset = useWorkoutStore((s) => s.weekOffset);
    const isInitialLoading = useWorkoutStore((s) => s.isInitialLoading);
    const isWeekLoading = useWorkoutStore((s) => s.isWeekLoading);
    const schedulesByWeek = useWorkoutStore((s) => s.schedulesByWeek);

    const {
        displayedRoutine,
        displayedSchedule,
        currentDay,
        selectedDayLabel,
        isReadOnlyDay,
        isReadOnlyPreview,
        isCompletedDay,
        isViewingActivePlan
    } = useWorkoutPlannerState();

    const currentMondayIso = formatDateIso(getMondayOfWeek(weekOffset));
    const hasCachedWeek = Boolean(schedulesByWeek[currentMondayIso]);
    const showDetailSkeleton =
        (isInitialLoading || isWeekLoading) && !hasCachedWeek && isViewingActivePlan;

    if (showDetailSkeleton) {
        return <WorkoutDayDetailSkeleton />;
    }

    const hasScheduleDays = displayedSchedule.length > 0;
    const canEditDay = Boolean(!isReadOnlyDay && displayedRoutine && hasScheduleDays);

    return (
        <div className="planner-card day-detail-card">
            <div className="day-detail-header-bar">
                <div className="detail-header-left">
                    {canEditDay ? (
                        <DaySessionPicker />
                    ) : (
                        <span className="detail-day-title" title={selectedDayLabel}>
                            {selectedDayLabel}
                        </span>
                    )}
                    {!isReadOnlyDay && currentDay.customized && (
                        <span className="day-customized-badge">
                            {t('workout.dayCustomizedBadge')}
                        </span>
                    )}
                </div>

                <div className="detail-header-right">
                    {isCompletedDay && !isReadOnlyPreview && (
                        <span className="day-completed-badge">
                            <Check size={12} aria-hidden="true" />
                            <span>{t('workout.completedDayBadge')}</span>
                        </span>
                    )}

                    {canEditDay && <DayActionsMenu />}
                </div>
            </div>

            <div className="day-detail-body">
                <DayExercisesList
                    currentDay={currentDay}
                    isReadOnlyDay={isReadOnlyDay}
                    isReadOnlyPreview={isReadOnlyPreview}
                />
            </div>
        </div>
    );
};
