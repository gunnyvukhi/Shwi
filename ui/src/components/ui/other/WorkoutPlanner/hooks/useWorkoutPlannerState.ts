/**
 * Hook đọc state điều hướng từ `useWorkoutStore` và tính các dữ liệu suy xuất cho WorkoutPlanner.
 * - Đầu vào: `options` (`syncLabel`: bật đồng bộ `selectedDayLabel` vào store).
 * - Đầu ra: Lịch hiển thị, ngày hiện tại, cờ trạng thái đọc/hoàn thành/tương lai và nhãn ngày/tuần.
 */
import { useEffect, useMemo } from 'react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { workoutService } from '../../../../../services/workoutService';
import { useWorkoutStore } from '../../../../../store/useWorkoutStore';
import { formatDateIso, getMondayOfWeek, getTodayIso } from '../../../../../utils/dateUtils';
import { buildEmptyWeekSchedule } from '../../../../../utils/workoutDataConverter';
import {
    createFallbackRestDay,
    formatWeekRangeDisplay,
    getScheduleDayLabel
} from '../helpers';

export function useWorkoutPlannerState(options?: { syncLabel?: boolean }) {
    const { t } = useLanguage();
    const syncLabel = Boolean(options?.syncLabel);

    const routines = useWorkoutStore((s) => s.routines);
    const activeRoutineId = useWorkoutStore((s) => s.activeRoutineId);
    const schedulesByWeek = useWorkoutStore((s) => s.schedulesByWeek);
    const weekOffset = useWorkoutStore((s) => s.weekOffset);
    const selectedDayIndex = useWorkoutStore((s) => s.selectedDayIndex);
    const previewRoutineId = useWorkoutStore((s) => s.previewRoutineId);

    const mondayIso = formatDateIso(getMondayOfWeek(weekOffset));
    const cachedWeek = schedulesByWeek[mondayIso];
    const schedule = useMemo(
        () => cachedWeek ?? buildEmptyWeekSchedule(getMondayOfWeek(weekOffset)),
        [cachedWeek, weekOffset]
    );

    const activeRoutine = routines.find((r) => r.id === activeRoutineId) || null;
    const resolvedViewingId =
        previewRoutineId && routines.some((r) => r.id === previewRoutineId)
            ? previewRoutineId
            : activeRoutineId;
    const isViewingActivePlan = !resolvedViewingId || resolvedViewingId === activeRoutineId;
    const displayedRoutine = routines.find((r) => r.id === resolvedViewingId) || null;
    const isReadOnlyPreview = Boolean(!isViewingActivePlan && displayedRoutine);

    const displayedSchedule = useMemo(() => {
        if (isViewingActivePlan || !displayedRoutine) {
            return schedule;
        }
        return workoutService.getScheduleFromRoutine(displayedRoutine, weekOffset);
    }, [isViewingActivePlan, displayedRoutine, schedule, weekOffset]);

    const todayIso = getTodayIso();
    const safeSelectedDayIndex = displayedSchedule.some((d) => d.dayOfWeek === selectedDayIndex)
        ? selectedDayIndex
        : (displayedSchedule[0]?.dayOfWeek ?? 0);
    const selectedDayPosition = displayedSchedule.findIndex((d) => d.dayOfWeek === safeSelectedDayIndex);
    const currentDay =
        displayedSchedule.find((d) => d.dayOfWeek === safeSelectedDayIndex) ||
        displayedSchedule[0] ||
        createFallbackRestDay(safeSelectedDayIndex, t);

    const isCompletedDay = Boolean(currentDay.completed && !currentDay.isRestDay);
    const isFutureDate = Boolean(currentDay.date && currentDay.date > todayIso);
    const isReadOnlyDay = isReadOnlyPreview || isCompletedDay;

    const selectedDayLabel = getScheduleDayLabel(
        currentDay,
        selectedDayPosition >= 0 ? selectedDayPosition : safeSelectedDayIndex,
        t
    );
    const selectedPlanDayIndex = currentDay.planDayIndex ?? safeSelectedDayIndex;

    useEffect(() => {
        if (!syncLabel) return;
        useWorkoutStore.getState().setSelectedDayLabel(selectedDayLabel);
    }, [syncLabel, selectedDayLabel]);

    const weekRangeDisplay = useMemo(
        () => formatWeekRangeDisplay(displayedSchedule, weekOffset, t),
        [displayedSchedule, weekOffset, t]
    );
    const trainingDaysCount = displayedSchedule.filter((d) => !d.isRestDay).length;

    return {
        schedule,
        activeRoutine,
        resolvedViewingId,
        isViewingActivePlan,
        displayedRoutine,
        isReadOnlyPreview,
        displayedSchedule,
        todayIso,
        safeSelectedDayIndex,
        selectedPlanDayIndex,
        currentDay,
        isCompletedDay,
        isFutureDate,
        isReadOnlyDay,
        selectedDayLabel,
        weekRangeDisplay,
        trainingDaysCount
    };
}
