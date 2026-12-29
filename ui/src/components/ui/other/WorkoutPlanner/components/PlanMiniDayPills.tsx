/**
 * Hàng các nút thu nhỏ (mini pills) biểu diễn từng ngày trong một thẻ kế hoạch.
 * - Đầu vào: Kế hoạch `routine`, trạng thái kích hoạt/đang xem, ngày đang chọn và tiến độ chu kỳ.
 * - Đầu ra: Hàng `.mini-day-pills-row` cho phép click nhảy nhanh tới ngày tương ứng.
 */
import React from 'react';
import { useLanguage } from '../../../../../context/LanguageContext';
import {
    getDayDisplayLabel,
    getDayMeta,
    getDayShortCode,
    hasCustomDayTitle
} from '../../../../../utils/workoutUtils';
import type { PlanCycleProgress, WorkoutRoutine } from '../../../../../types/workout';

interface PlanMiniDayPillsProps {
    routine: WorkoutRoutine;
    isActive: boolean;
    isViewing: boolean;
    selectedPlanDayIndex: number;
    routineProgress: PlanCycleProgress | null;
    onSelectPill: (routine: WorkoutRoutine, dayIndex: number) => void;
}

export const PlanMiniDayPills: React.FC<PlanMiniDayPillsProps> = ({
    routine,
    isActive,
    isViewing,
    selectedPlanDayIndex,
    routineProgress,
    onSelectPill
}) => {
    const { t } = useLanguage();
    const routineSchedule = routine.schedule || [];
    const currentCycleIdx = routineProgress?.currentDayIndex ?? 0;

    return (
        <div className="mini-day-pills-row">
            {routineSchedule.map((rDay, idx) => {
                const dayIndex = idx;
                const meta = getDayMeta(rDay.title || '', rDay.isRestDay, rDay.dayType);
                const dayCode = getDayShortCode(rDay);
                const isPillSelected = isViewing && dayIndex === selectedPlanDayIndex;
                const isCurrentCyclePill = Boolean(
                    isActive && routineProgress && dayIndex === currentCycleIdx
                );
                const dayLabel = getDayDisplayLabel(
                    rDay,
                    t('workout.sessionLabel', { val: idx + 1 })
                );
                const dayTitle = `${
                    hasCustomDayTitle(rDay)
                        ? `${dayLabel}${rDay.isRestDay ? ` · ${t(meta.badgeKey)}` : ` (${dayCode})`}`
                        : `${dayLabel}: ${t(meta.badgeKey)}${rDay.isRestDay ? '' : ` (${dayCode})`}`
                }${isCurrentCyclePill ? ` · ${t('workout.todayTag')}` : ''}`;

                return (
                    <button
                        key={rDay.dayName || `pill-${routine.id}-${dayIndex}-${idx}`}
                        type="button"
                        className={`mini-pill pill-${meta.badgeType} clickable ${isPillSelected ? 'pill-selected' : ''} ${isCurrentCyclePill ? 'pill-current-day' : ''}`}
                        title={dayTitle}
                        aria-label={dayTitle}
                        aria-pressed={isPillSelected}
                        onClick={(e) => {
                            e.stopPropagation();
                            onSelectPill(routine, dayIndex);
                        }}
                    >
                        <span className="pill-symbol" aria-hidden="true">
                            {dayCode}
                        </span>
                    </button>
                );
            })}
        </div>
    );
};
