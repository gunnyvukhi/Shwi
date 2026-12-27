/**
 * Hook xử lý các hành động cấp kế hoạch trực tiếp qua `useWorkoutStore` với cập nhật lạc quan tức thì.
 * - Đầu vào: Không có (tự đọc dữ liệu và actions từ store).
 * - Đầu ra: Các handler tương tác kế hoạch (tạo mới, xem trước, chọn pill ngày, kích hoạt, lưu tuần).
 */
import { useCallback } from 'react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { useWorkoutStore } from '../../../../../store/useWorkoutStore';
import type { WorkoutRoutine } from '../../../../../types/workout';
import { getTodayWeekdaySlot } from '../../../../../utils/dateUtils';
import { resolvePlanPillTarget } from '../helpers';
import { useWorkoutPlannerState } from './useWorkoutPlannerState';

export function usePlanActions() {
    const { t } = useLanguage();
    const routines = useWorkoutStore((s) => s.routines);
    const activeRoutineId = useWorkoutStore((s) => s.activeRoutineId);
    const weekOffset = useWorkoutStore((s) => s.weekOffset);
    const pendingActivateRoutine = useWorkoutStore((s) => s.pendingActivateRoutine);
    const isActivatingPlan = useWorkoutStore((s) => s.isActivatingPlan);
    const openNewPlanModal = useWorkoutStore((s) => s.openNewPlanModal);
    const closePopovers = useWorkoutStore((s) => s.closePopovers);
    const setPreviewRoutineId = useWorkoutStore((s) => s.setPreviewRoutineId);
    const setSelectedDayIndex = useWorkoutStore((s) => s.setSelectedDayIndex);
    const selectDay = useWorkoutStore((s) => s.selectDay);
    const changeWeek = useWorkoutStore((s) => s.changeWeek);
    const requestActivatePlan = useWorkoutStore((s) => s.requestActivatePlan);
    const cancelActivatePlan = useWorkoutStore((s) => s.cancelActivatePlan);
    const activatePlanOptimistic = useWorkoutStore((s) => s.activatePlanOptimistic);
    const saveWeekAsPlanOptimistic = useWorkoutStore((s) => s.saveWeekAsPlanOptimistic);

    const { schedule, todayIso } = useWorkoutPlannerState();

    const handleOpenNewPlanClick = useCallback(() => {
        openNewPlanModal();
    }, [openNewPlanModal]);

    const handlePreviewPlan = useCallback(
        (routine: WorkoutRoutine) => {
            closePopovers();
            setPreviewRoutineId(routine.id === activeRoutineId ? null : routine.id);
            setSelectedDayIndex(getTodayWeekdaySlot());
        },
        [closePopovers, activeRoutineId, setPreviewRoutineId, setSelectedDayIndex]
    );

    const handleSelectPlanPill = useCallback(
        (routine: WorkoutRoutine, dayIndex: number) => {
            setPreviewRoutineId(routine.id === activeRoutineId ? null : routine.id);
            const target = resolvePlanPillTarget(
                routine,
                dayIndex,
                activeRoutineId,
                schedule,
                weekOffset,
                todayIso
            );
            if (target.nextWeekOffset !== undefined) {
                void changeWeek(target.nextWeekOffset);
            }
            selectDay(target.dayOfWeek);
        },
        [activeRoutineId, schedule, weekOffset, todayIso, setPreviewRoutineId, changeWeek, selectDay]
    );

    const handleActivatePlan = (routine: WorkoutRoutine) => {
        if (isActivatingPlan) return;
        const totalDays = routine.schedule?.length || 1;
        activatePlanOptimistic(routine, {
            success: t('workout.toastPlanActivated', {
                name: routine.name,
                day: 1,
                total: totalDays
            }),
            error: t('workout.toastActionError')
        });
    };

    const handleRequestActivatePlan = useCallback(
        (routine: WorkoutRoutine) => {
            requestActivatePlan(routine);
        },
        [requestActivatePlan]
    );

    const handleCancelActivatePlan = useCallback(() => {
        cancelActivatePlan();
    }, [cancelActivatePlan]);

    const handleConfirmActivatePlan = () => {
        if (!pendingActivateRoutine || isActivatingPlan) return;
        handleActivatePlan(pendingActivateRoutine);
        cancelActivatePlan();
    };

    const handleSaveWeekAsPlan = () => {
        const planName = `${t('workout.customPlanFromWeekName')} ${routines.length + 1}`;
        saveWeekAsPlanOptimistic(planName, weekOffset, {
            success: (createdName) => t('workout.toastWeekSavedAsPlan', { name: createdName }),
            error: t('workout.toastActionError')
        });
    };

    return {
        handleOpenNewPlanClick,
        handlePreviewPlan,
        handleSelectPlanPill,
        handleRequestActivatePlan,
        handleCancelActivatePlan,
        handleConfirmActivatePlan,
        handleSaveWeekAsPlan
    };
}
