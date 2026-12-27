/**
 * Hook xử lý các hành động trên từng ngày tập trực tiếp qua `useWorkoutStore`, `useWorkoutSessionStore` và `workoutService`.
 * - Đầu vào: Không có.
 * - Đầu ra: Trạng thái phiên tập và các handler đổi buổi, đánh dấu hoàn thành, bắt đầu và chỉnh sửa buổi.
 */
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../../../../context/LanguageContext';
import { PATHS } from '../../../../../routes/paths';
import { workoutService } from '../../../../../services/workoutService';
import {
    createPreviewDraftFromDay,
    useWorkoutSessionStore
} from '../../../../../store/useWorkoutSessionStore';
import { useWorkoutStore } from '../../../../../store/useWorkoutStore';
import type { CalendarDayAssignment } from '../../../../../types/workout';
import { getDayDisplayLabel } from '../../../../../utils/workoutUtils';
import { useWorkoutPlannerState } from './useWorkoutPlannerState';

export function useDayActions() {
    const { t } = useLanguage();
    const navigate = useNavigate();

    const routines = useWorkoutStore((s) => s.routines);
    const weekOffset = useWorkoutStore((s) => s.weekOffset);
    const isLoggingIdeal = useWorkoutStore((s) => s.isLoggingIdeal);
    const isStartingToday = useWorkoutStore((s) => s.isStartingToday);
    const closePopovers = useWorkoutStore((s) => s.closePopovers);
    const showToast = useWorkoutStore((s) => s.showToast);
    const setIsStartingToday = useWorkoutStore((s) => s.setIsStartingToday);
    const markDayCompleteIdealOptimistic = useWorkoutStore((s) => s.markDayCompleteIdealOptimistic);
    const assignSessionOptimistic = useWorkoutStore((s) => s.assignSessionOptimistic);

    const {
        activeRoutine,
        displayedRoutine,
        resolvedViewingId,
        isReadOnlyDay,
        isFutureDate,
        currentDay,
        safeSelectedDayIndex,
        selectedDayLabel,
        todayIso
    } = useWorkoutPlannerState();

    const activeSession = useWorkoutSessionStore((s) => s.session);
    const clearSession = useWorkoutSessionStore((s) => s.clearSession);
    const hasInProgressSession = Boolean(activeSession && activeSession.phase === 'active');

    const handleMarkCompletedIdeal = () => {
        if (isReadOnlyDay || currentDay.isRestDay || currentDay.completed || isFutureDate || isLoggingIdeal) {
            return;
        }
        markDayCompleteIdealOptimistic(
            safeSelectedDayIndex,
            weekOffset,
            resolvedViewingId || undefined,
            {
                success: (mins, count) =>
                    t('workout.toastIdealWorkoutLogged', {
                        title: selectedDayLabel,
                        mins,
                        count
                    }),
                error: t('workout.toastActionError')
            }
        );
    };

    const handleAssignSessionToCurrentDay = (
        assignment: CalendarDayAssignment,
        labelForToast?: string
    ) => {
        if (isReadOnlyDay || !currentDay.date) return;
        const successMsg =
            assignment.kind === 'REST'
                ? t('workout.toastDayChangedToRest')
                : t('workout.toastDaySessionChanged', {
                      session:
                          labelForToast ||
                          assignment.routineDay.title ||
                          t('workout.dayTypeWorkoutLabel')
                  });
        assignSessionOptimistic(
            currentDay.date,
            safeSelectedDayIndex,
            weekOffset,
            assignment,
            resolvedViewingId || undefined,
            {
                success: successMsg,
                error: t('workout.toastActionError')
            }
        );
        closePopovers();
    };

    const handleStartTodayWorkout = async () => {
        if (isStartingToday) return;
        if (hasInProgressSession) {
            navigate(PATHS.WORKOUT_SESSION);
            return;
        }
        setIsStartingToday(true);
        try {
            await workoutService.flushPendingDaySaves(todayIso);
            const todayDay = await workoutService.fetchTodayScheduleDay();

            if (!todayDay || todayDay.isRestDay) {
                showToast(
                    activeRoutine ? t('workout.toastRestDayAlert') : t('workout.toastNoActivePlan')
                );
                return;
            }

            const resolvedRoutine =
                routines.find((r) => r.id === todayDay.sourceRoutineId) || activeRoutine;
            const fallbackLabel = t('workout.sessionLabel', {
                val: todayDay.dayOrder ?? todayDay.dayOfWeek + 1
            });
            const previewDraft = createPreviewDraftFromDay({
                routineId: resolvedRoutine?.id || '',
                routineName: resolvedRoutine?.name || '',
                day: todayDay,
                dayTitle: getDayDisplayLabel(todayDay, fallbackLabel)
            });
            if (activeSession) {
                clearSession();
            }
            navigate(PATHS.WORKOUT_SESSION, { state: { previewDraft } });
        } finally {
            setIsStartingToday(false);
        }
    };

    const handleEditCurrentDay = async () => {
        if (isReadOnlyDay || currentDay.isRestDay || !currentDay.date) return;
        await workoutService.flushPendingDaySaves(currentDay.date);
        const resolvedRoutine =
            routines.find((r) => r.id === currentDay.sourceRoutineId) || displayedRoutine;
        const previewDraft = createPreviewDraftFromDay({
            routineId: resolvedRoutine?.id || '',
            routineName: resolvedRoutine?.name || '',
            day: currentDay,
            dayTitle: selectedDayLabel
        });
        navigate(PATHS.WORKOUT_SESSION, {
            state: {
                previewDraft,
                editDayTarget: {
                    date: currentDay.date,
                    dayOfWeek: safeSelectedDayIndex,
                    weekOffset,
                    routineId: resolvedViewingId || undefined
                }
            }
        });
    };

    return {
        hasInProgressSession,
        handleMarkCompletedIdeal,
        handleAssignSessionToCurrentDay,
        handleStartTodayWorkout,
        handleEditCurrentDay
    };
}
