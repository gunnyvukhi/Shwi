/**
 * Các hàm thuần túy hỗ trợ tính nhãn ngày, khoảng tuần, danh sách buổi tập và nhảy pill.
 * - Đầu vào: Lịch tuần, danh sách kế hoạch, ngày hiện tại và hàm dịch `t`.
 * - Đầu ra: Dữ liệu đã tính toán sẵn để các hook và component hiển thị.
 */
import { workoutService } from '../../../../services/workoutService';
import { formatShortDayMonth, getTodayWeekdaySlot } from '../../../../utils/dateUtils';
import { getDayDisplayLabel, hasCustomDayTitle } from '../../../../utils/workoutUtils';
import type { WeeklyScheduleDay, WorkoutDayType, WorkoutRoutine } from '../../../../types/workout';
import type { PlanPillTarget, PlanWithWorkouts, TranslateFn, WorkoutDayOption } from './types';

export function createFallbackRestDay(dayOfWeek: number, t: TranslateFn): WeeklyScheduleDay {
    return {
        date: '',
        dayOfWeek,
        dayLabel: t('workout.sessionLabel', { val: dayOfWeek + 1 }),
        title: '',
        dayType: 'REST' as WorkoutDayType,
        isRestDay: true,
        completed: false,
        durationMinutes: 0,
        targetMuscleGroups: [],
        exercises: []
    };
}

export function getScheduleDayLabel(
    day: WeeklyScheduleDay,
    fallbackPosition: number,
    t: TranslateFn
): string {
    if (day.isRestDay && !hasCustomDayTitle(day)) {
        return t('workout.restDayTitle');
    }
    const fallbackLabel = t('workout.sessionLabel', {
        val:
            day.dayOrder ??
            (day.planDayIndex !== undefined ? day.planDayIndex + 1 : fallbackPosition + 1)
    });
    return getDayDisplayLabel(day, fallbackLabel);
}

export function formatWeekRangeDisplay(
    displayedSchedule: WeeklyScheduleDay[],
    weekOffset: number,
    t: TranslateFn
): string {
    const firstDate = formatShortDayMonth(displayedSchedule[0]?.date);
    const lastDate = formatShortDayMonth(displayedSchedule[displayedSchedule.length - 1]?.date);
    const rangeSpan =
        firstDate && lastDate
            ? firstDate === lastDate
                ? firstDate
                : `${firstDate} – ${lastDate}`
            : '';
    const weekPrefix =
        weekOffset === 0
            ? t('workout.thisWeekLabel')
            : weekOffset === -1
                ? t('workout.prevWeekLabel')
                : weekOffset === 1
                    ? t('workout.nextWeekLabel')
                    : '';
    if (weekPrefix && rangeSpan) {
        return `${weekPrefix} (${rangeSpan})`;
    }
    return rangeSpan || weekPrefix;
}

export function getActivePlanWorkoutOptions(activeRoutine: WorkoutRoutine | null): WorkoutDayOption[] {
    if (!activeRoutine) return [];
    return (activeRoutine.schedule || [])
        .map((rDay, idx) => ({ rDay, idx }))
        .filter(({ rDay }) => !rDay.isRestDay);
}

export function getOtherPlansWithWorkouts(
    routines: WorkoutRoutine[],
    activeRoutineId?: string
): PlanWithWorkouts[] {
    return routines
        .filter((r) => r.id !== activeRoutineId)
        .map((r) => ({
            routine: r,
            workoutDays: (r.schedule || [])
                .map((rDay, idx) => ({ rDay, idx }))
                .filter(({ rDay }) => !rDay.isRestDay)
        }))
        .filter((item) => item.workoutDays.length > 0);
}

export function isRoutineDaySelected(
    currentDay: WeeklyScheduleDay,
    rDay: WorkoutRoutine['schedule'][number],
    idx: number,
    routineId: string
): boolean {
    if (currentDay.isRestDay) return false;
    if (currentDay.sourceRoutineId && currentDay.sourceRoutineId !== routineId) {
        return false;
    }
    if (currentDay.planDetailId !== undefined && rDay.detailId !== undefined) {
        return currentDay.planDetailId === rDay.detailId;
    }
    return (currentDay.planDayIndex ?? -1) === idx;
}

export function resolvePlanPillTarget(
    routine: WorkoutRoutine,
    dayIndex: number,
    activeRoutineId: string | null,
    schedule: WeeklyScheduleDay[],
    weekOffset: number,
    todayIso: string
): PlanPillTarget {
    const targetWeek =
        routine.id === activeRoutineId
            ? schedule
            : workoutService.getScheduleFromRoutine(routine, weekOffset);

    const matchInWeek =
        targetWeek.find(
            (d) =>
                (d.planDayIndex ?? d.dayOfWeek) === dayIndex &&
                (!d.date || d.date >= todayIso)
        ) || targetWeek.find((d) => (d.planDayIndex ?? d.dayOfWeek) === dayIndex);

    if (matchInWeek) {
        return { dayOfWeek: matchInWeek.dayOfWeek };
    }

    const nextWeekOffset = weekOffset + 1;
    const nextWeek = workoutService.getScheduleFromRoutine(routine, nextWeekOffset);
    const matchNext = nextWeek.find((d) => (d.planDayIndex ?? d.dayOfWeek) === dayIndex);
    if (matchNext) {
        return { dayOfWeek: matchNext.dayOfWeek, nextWeekOffset };
    }

    return { dayOfWeek: getTodayWeekdaySlot() };
}
