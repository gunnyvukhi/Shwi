import { create } from 'zustand';
import { getAuthToken } from '../services/apiClient';
import {
    broadcastCrossTabEvent,
    isApplyingCrossTabMessage,
    registerCrossTabHandlers
} from '../services/crossTabSync';
import {
    flushOfflineQueue,
    getOfflineQueueCount,
    registerOfflineQueueAdapters
} from '../services/offlineMutationQueue';
import { userService, type CompletedWorkoutsPage } from '../services/userService';
import { workoutService, type WorkoutCacheSnapshot } from '../services/workoutService';
import type {
    ApiWorkoutLog,
    ApiWorkoutLogDetail,
    CalendarDayAssignment,
    ExerciseItem,
    PlanCycleProgress,
    RoutineExercise,
    WeeklyScheduleDay,
    WorkoutPlanUpsertPayload,
    WorkoutRoutine
} from '../types/workout';
import { computeMovementSummaryLive } from '../utils/bodyMetricsCalculator';
import { getTodayIso, getTodayWeekdaySlot, formatDateIso, getMondayOfWeek } from '../utils/dateUtils';
import { formatMinutesToHhMm } from '../utils/timeUtils';
import {
    getCurrentAuthUserId,
    loadWorkoutDataFromStorage,
    saveWorkoutDataToStorage
} from '../utils/workoutStorage';
import { registerStoreReset } from './resetRegistry';
import { bumpUserMutationEpoch, useAuthStore } from './useAuthStore';

export type PlannerPopoverType = 'none' | 'dayMenu' | 'sessionPicker';

export interface WorkoutToast {
    type: 'success' | 'error';
    text: string;
}

interface WorkoutStoreState {
    exerciseCatalog: ExerciseItem[];
    hasLoadedExerciseCatalog: boolean;
    hasLoadedPlans: boolean;
    routines: WorkoutRoutine[];
    activeRoutineId: string | null;
    schedulesByWeek: Record<string, WeeklyScheduleDay[]>;
    cycleProgressMap: Record<string, PlanCycleProgress>;
    completedWorkouts: ApiWorkoutLog[];
    completedWorkoutsTotal: number;
    completedWorkoutsHasMore: boolean;
    hasLoadedCompletedWorkouts: boolean;
    isLoadingCompletedWorkouts: boolean;
    isLoadingMoreCompletedWorkouts: boolean;
    weekOffset: number;
    selectedDayIndex: number;
    selectedDayLabel: string;
    previewRoutineId: string | null;
    isInitialLoading: boolean;
    isWeekLoading: boolean;
    openPopover: PlannerPopoverType;
    pendingActivateRoutine: WorkoutRoutine | null;
    isActivatingPlan: boolean;
    isLoggingIdeal: boolean;
    isStartingToday: boolean;
    planModalOpen: boolean;
    editingRoutine: WorkoutRoutine | null;
    toastMessage: string | null;
    toast: WorkoutToast | null;
}

interface WorkoutStoreActions {
    syncInitialData: (overrideWeekOffset?: number) => Promise<void>;
    refreshWorkoutData: () => Promise<void>;
    ensureExerciseCatalog: () => Promise<ExerciseItem[]>;
    fetchCompletedWorkouts: (force?: boolean) => Promise<ApiWorkoutLog[]>;
    fetchMoreCompletedWorkouts: () => Promise<ApiWorkoutLog[]>;
    hydrateCompletedWorkoutsFromBootstrap: (
        page: CompletedWorkoutsPage,
        epochAtStart: number
    ) => void;
    changeWeek: (nextOffset: number) => Promise<void>;
    selectDay: (dayIdx: number) => void;
    setSelectedDayIndex: (dayIdx: number) => void;
    setSelectedDayLabel: (label: string) => void;
    setPreviewRoutineId: (id: string | null) => void;
    toggleDayMenu: () => void;
    toggleSessionPicker: () => void;
    closePopovers: () => void;
    requestActivatePlan: (routine: WorkoutRoutine) => void;
    cancelActivatePlan: () => void;
    setIsActivatingPlan: (val: boolean) => void;
    setIsLoggingIdeal: (val: boolean) => void;
    setIsStartingToday: (val: boolean) => void;
    openNewPlanModal: () => void;
    openEditPlanModal: (routine: WorkoutRoutine) => void;
    closePlanModal: () => void;
    showToast: (msg: string, type?: 'success' | 'error') => void;
    clearToast: () => void;
    applyRouteReturnState: (params: {
        returnWeekOffset?: number;
        returnDayIndex?: number;
        sessionToast?: string;
    }) => void;
    activatePlanOptimistic: (
        routine: WorkoutRoutine,
        messages: { success: string; error: string }
    ) => void;
    createPlanOptimistic: (
        payload: WorkoutPlanUpsertPayload,
        messages: { success: string; error: string },
        options?: { activate?: boolean }
    ) => WorkoutRoutine;
    updatePlanOptimistic: (
        routine: WorkoutRoutine,
        payload: WorkoutPlanUpsertPayload,
        messages: { success: string; error: string }
    ) => WorkoutRoutine;
    duplicatePlanOptimistic: (
        routine: WorkoutRoutine,
        copySuffix: string,
        messages: { success: string; error: string }
    ) => WorkoutRoutine;
    deletePlanOptimistic: (
        routine: WorkoutRoutine,
        messages: { success: string; error: string }
    ) => void;
    saveWeekAsPlanOptimistic: (
        planName: string,
        weekOffset: number,
        messages: { success: (name: string) => string; error: string }
    ) => WorkoutRoutine;
    assignSessionOptimistic: (
        dateStr: string,
        dayOfWeek: number,
        weekOffset: number,
        assignment: CalendarDayAssignment,
        routineId: string | undefined,
        messages: { success: string; error: string }
    ) => void;
    markDayCompleteIdealOptimistic: (
        dayOfWeek: number,
        weekOffset: number,
        routineId: string | undefined,
        messages: { success: (mins: number, count: number) => string; error: string }
    ) => void;
    saveDayExercisesOptimistic: (
        params: {
            date: string;
            dayOfWeek: number;
            weekOffset: number;
            exercises: RoutineExercise[];
            title?: string;
            planDetailId?: number;
            dayOrder?: number;
            planDayIndex?: number;
            routineId?: string;
        },
        messages: { error: string }
    ) => void;
    completeSessionOptimistic: (
        params: {
            routineId?: string;
            dayOfWeek: number;
            planDayIndex?: number;
            planDetailId?: number;
            workoutName: string;
            workoutDate: string;
            durationMinutes: number;
            exercises: RoutineExercise[];
            notes?: string;
        },
        messages: { error: string }
    ) => void;
    applySessionExercisesToPlanOptimistic: (
        routineId: string,
        planDayIndex: number,
        exercises: RoutineExercise[],
        planDetailId: number | undefined,
        messages: { error: string }
    ) => void;
    resetWorkoutStore: () => void;
}

export type WorkoutStore = WorkoutStoreState & WorkoutStoreActions;

let toastTimerId: number | null = null;
let syncVersion = 0;
let completedMutationEpoch = 0;
let isResetting = false;
let inFlightCompletedFetch: Promise<ApiWorkoutLog[]> | null = null;
let inFlightCompletedMoreFetch: Promise<ApiWorkoutLog[]> | null = null;

let lastBroadcastRoutines: WorkoutRoutine[] | null = null;
let lastBroadcastActiveId: string | null | undefined;
let lastBroadcastSchedules: Record<string, WeeklyScheduleDay[]> | null = null;
let lastBroadcastCompleted: ApiWorkoutLog[] | null = null;
let lastBroadcastHasPlans: boolean | undefined;
let lastBroadcastHasCompleted: boolean | undefined;

/**
 * Lấy epoch hiện tại của danh sách buổi tập đã hoàn thành.
 */
export function getCompletedMutationEpoch(): number {
    return completedMutationEpoch;
}

function persistPlannerState(state: WorkoutStoreState): void {
    if (isResetting || !getAuthToken()) return;
    saveWorkoutDataToStorage({
        ownerUserId: getCurrentAuthUserId(),
        savedTodayIso: getTodayIso(),
        routines: state.routines,
        activeRoutineId: state.activeRoutineId,
        schedulesByWeek: state.schedulesByWeek,
        cycleProgressMap: state.cycleProgressMap,
        completedWorkouts: state.completedWorkouts,
        completedWorkoutsTotal: state.completedWorkoutsTotal,
        completedWorkoutsHasMore: state.completedWorkoutsHasMore,
        hasLoadedCompletedWorkouts: state.hasLoadedCompletedWorkouts,
        weekOffset: state.weekOffset,
        selectedDayIndex: state.selectedDayIndex,
        selectedDayLabel: state.selectedDayLabel,
        previewRoutineId: state.previewRoutineId,
        updatedAt: Date.now()
    });

    const dataChanged =
        state.routines !== lastBroadcastRoutines ||
        state.activeRoutineId !== lastBroadcastActiveId ||
        state.schedulesByWeek !== lastBroadcastSchedules ||
        state.completedWorkouts !== lastBroadcastCompleted ||
        state.hasLoadedPlans !== lastBroadcastHasPlans ||
        state.hasLoadedCompletedWorkouts !== lastBroadcastHasCompleted;

    if (dataChanged) {
        lastBroadcastRoutines = state.routines;
        lastBroadcastActiveId = state.activeRoutineId;
        lastBroadcastSchedules = state.schedulesByWeek;
        lastBroadcastCompleted = state.completedWorkouts;
        lastBroadcastHasPlans = state.hasLoadedPlans;
        lastBroadcastHasCompleted = state.hasLoadedCompletedWorkouts;

        if (!isApplyingCrossTabMessage()) {
            broadcastCrossTabEvent('workout:sync', {
                routines: state.routines,
                activeRoutineId: state.activeRoutineId,
                schedulesByWeek: state.schedulesByWeek,
                completedWorkouts: state.completedWorkouts,
                completedWorkoutsTotal: state.completedWorkoutsTotal,
                completedWorkoutsHasMore: state.completedWorkoutsHasMore,
                hasLoadedPlans: state.hasLoadedPlans,
                hasLoadedCompletedWorkouts: state.hasLoadedCompletedWorkouts,
            });
        }
    }
}

function getEnglishWeekdayFromIso(dateIso: string): string | null {
    if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return null;
    const d = new Date(`${dateIso}T00:00:00`);
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return names[d.getDay()] || null;
}

function buildOptimisticWorkoutLog(params: {
    tempLogId: number;
    dateIso: string;
    workoutName: string;
    durationMinutes: number;
    planDetailId?: number;
    exercises: RoutineExercise[];
    catalog: ExerciseItem[];
}): ApiWorkoutLog {
    const { tempLogId, dateIso, workoutName, durationMinutes, planDetailId, exercises, catalog } = params;
    const userId = getCurrentAuthUserId() || '0';
    const nowIso = new Date().toISOString();

    const details: ApiWorkoutLogDetail[] = exercises.map((ex, idx) => {
        const matched = catalog.find(
            (c) =>
                (ex.dbExerciseId !== undefined && c.dbId === ex.dbExerciseId) ||
                (ex.slug && c.slug === ex.slug) ||
                c.name.toLowerCase() === ex.name.toLowerCase()
        );
        const resolvedDbId = ex.dbExerciseId ?? matched?.dbId ?? 0;
        const resolvedSlug = ex.slug || matched?.slug || ex.exerciseId;
        return {
            id: -(Date.now() + idx + 1),
            workoutLogId: tempLogId,
            planDetailExId: ex.detailExId ?? null,
            exerciseId: resolvedDbId,
            exerciseOrder: ex.exerciseOrder ?? idx + 1,
            sets: ex.sets,
            reps: ex.reps,
            weightKg: ex.weightKg ?? 0,
            restSeconds: ex.restSeconds,
            exercise: {
                id: resolvedDbId,
                slug: resolvedSlug,
                name: matched?.name || ex.name,
                force: matched?.force ?? null,
                level: matched?.level ?? null,
                mechanic: matched?.mechanic ?? null,
                equipment: matched?.equipment ?? null,
                category: matched?.category ?? null,
                primaryMuscles: [ex.targetMuscle],
                secondaryMuscles: matched?.secondaryMuscles ?? [],
                instructions: []
            }
        };
    });

    return {
        id: tempLogId,
        userId,
        planDetailId: planDetailId ?? null,
        planId: null,
        workoutDate: dateIso,
        workoutName,
        durationMinutes,
        status: 'COMPLETED',
        isCustomized: false,
        createdAt: nowIso,
        details
    };
}

function syncCompletedDayIntoAuthWorkoutLogs(
    dateIso: string,
    workoutName: string,
    durationMinutes: number,
    allCompletedLogs?: ApiWorkoutLog[]
): void {
    const auth = useAuthStore.getState();
    if (!auth.user) return;
    const weekday = getEnglishWeekdayFromIso(dateIso);
    if (!weekday) return;

    const todayIso = getTodayIso();
    const prevLogs = auth.user.workoutLogs || {};
    const nextWorkoutLogs = {
        ...prevLogs,
        [weekday]: {
            name: workoutName,
            time: formatMinutesToHhMm(durationMinutes) || `${durationMinutes}m`
        }
    };
    const todayLogs = (allCompletedLogs || []).filter(
        (l) => (l.workoutDate || l.createdAt || '').slice(0, 10) === todayIso
    );
    const nextMovement =
        dateIso === todayIso
            ? computeMovementSummaryLive({
                  weightKg: auth.user.metrics?.weight,
                  age: auth.user.profile?.age,
                  stepsBreakdown: auth.user.steps,
                  todayCompletedLogs: todayLogs,
                  todayWorkoutMinutes: durationMinutes,
              })
            : auth.user.movement;

    auth.updateUser({
        ...auth.user,
        workoutLogs: nextWorkoutLogs,
        ...(nextMovement ? { movement: nextMovement } : {}),
    });
}

function applyThisWeekWorkoutsFromServer(
    thisWeekWorkouts?: Record<string, { name: string; time: string }>
): void {
    if (!thisWeekWorkouts) return;
    const auth = useAuthStore.getState();
    if (!auth.user) return;
    auth.updateUser({
        ...auth.user,
        workoutLogs: thisWeekWorkouts
    });
}

const initialCache: WorkoutCacheSnapshot = workoutService.getCacheSnapshot();
const initialStored = loadWorkoutDataFromStorage();
const isSameDayAsStored = Boolean(initialStored && initialStored.savedTodayIso === getTodayIso());
const initialWeekOffset = isSameDayAsStored ? initialStored!.weekOffset : 0;
const initialSelectedDayIndex = isSameDayAsStored
    ? initialStored!.selectedDayIndex
    : getTodayWeekdaySlot();
const initialSelectedDayLabel = isSameDayAsStored ? initialStored!.selectedDayLabel : '';
const initialPreviewRoutineId = isSameDayAsStored ? initialStored!.previewRoutineId : null;

/**
 * Store Zustand quản lý toàn bộ dữ liệu tập luyện lấy từ API, lịch sử hoàn thành và trạng thái Planner,
 * đồng bộ tự động xuống `sessionStorage`/`localStorage` với cập nhật lạc quan tức thì.
 */
export const useWorkoutStore = create<WorkoutStore>((set, get) => {
    const syncSnapshot = (snap: WorkoutCacheSnapshot) => {
        const currentMondayIso = formatDateIso(getMondayOfWeek(get().weekOffset));
        const hasCurrentWeek = Boolean(snap.schedulesByWeek[currentMondayIso]);
        set({
            exerciseCatalog: snap.exerciseCatalog,
            hasLoadedExerciseCatalog: snap.hasLoadedExerciseCatalog,
            hasLoadedPlans: snap.hasLoadedPlans,
            routines: snap.routines,
            activeRoutineId: snap.activeRoutineId,
            schedulesByWeek: snap.schedulesByWeek,
            cycleProgressMap: snap.cycleProgressMap,
            ...(hasCurrentWeek && snap.hasLoadedPlans ? { isInitialLoading: false } : {})
        });
        persistPlannerState(get());
    };

    const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
        set({ toastMessage: msg, toast: { type, text: msg } });
        if (typeof window === 'undefined') return;
        if (toastTimerId !== null) {
            window.clearTimeout(toastTimerId);
        }
        toastTimerId = window.setTimeout(() => {
            set({ toastMessage: null, toast: null });
            toastTimerId = null;
        }, 3400);
    };

    workoutService.subscribeCache(syncSnapshot);
    workoutService.subscribeSyncError((message) => {
        showToast(message, 'error');
    });

    const setAndPersist = (partial: Partial<WorkoutStoreState>) => {
        set(partial);
        persistPlannerState(get());
    };

    return {
        exerciseCatalog: initialCache.exerciseCatalog,
        hasLoadedExerciseCatalog: initialCache.hasLoadedExerciseCatalog,
        hasLoadedPlans: initialCache.hasLoadedPlans,
        routines: initialCache.routines,
        activeRoutineId: initialCache.activeRoutineId,
        schedulesByWeek: initialCache.schedulesByWeek,
        cycleProgressMap: initialCache.cycleProgressMap,
        completedWorkouts: initialStored?.completedWorkouts ?? [],
        completedWorkoutsTotal:
            initialStored?.completedWorkoutsTotal ?? (initialStored?.completedWorkouts?.length ?? 0),
        completedWorkoutsHasMore: Boolean(initialStored?.completedWorkoutsHasMore),
        hasLoadedCompletedWorkouts: Boolean(initialStored?.hasLoadedCompletedWorkouts),
        isLoadingCompletedWorkouts: false,
        isLoadingMoreCompletedWorkouts: false,
        weekOffset: initialWeekOffset,
        selectedDayIndex: initialSelectedDayIndex,
        selectedDayLabel: initialSelectedDayLabel,
        previewRoutineId: initialPreviewRoutineId,
        isInitialLoading: !workoutService.hasCachedWeekSchedule(initialWeekOffset),
        isWeekLoading: false,
        openPopover: 'none',
        pendingActivateRoutine: null,
        isActivatingPlan: false,
        isLoggingIdeal: false,
        isStartingToday: false,
        planModalOpen: false,
        editingRoutine: null,
        toastMessage: null,
        toast: null,

        syncInitialData: async (overrideWeekOffset?: number) => {
            const myVersion = syncVersion;
            const targetOffset =
                typeof overrideWeekOffset === 'number' ? overrideWeekOffset : get().weekOffset;
            if (!workoutService.hasCachedWeekSchedule(targetOffset)) {
                set({ isInitialLoading: true });
            }
            try {
                await Promise.all([
                    workoutService.fetchExercisesFromApi(),
                    workoutService.fetchPlansFromApi(),
                    workoutService.fetchWeekSchedule(targetOffset)
                ]);
            } finally {
                if (myVersion === syncVersion) {
                    set({ isInitialLoading: false });
                }
            }
        },

        refreshWorkoutData: async () => {
            const targetOffset = get().weekOffset;
            await Promise.all([
                workoutService.fetchPlansFromApi(),
                workoutService.fetchWeekSchedule(targetOffset)
            ]);
        },

        ensureExerciseCatalog: async () => {
            if (workoutService.hasLoadedExerciseCatalog()) {
                return get().exerciseCatalog;
            }
            return workoutService.fetchExercisesFromApi();
        },

        hydrateCompletedWorkoutsFromBootstrap: (page, epochAtStart) => {
            if (!page || !Array.isArray(page.workoutLogs)) return;
            if (completedMutationEpoch === epochAtStart || !get().hasLoadedCompletedWorkouts) {
                setAndPersist({
                    completedWorkouts: page.workoutLogs,
                    completedWorkoutsTotal: Math.max(page.total, page.workoutLogs.length),
                    completedWorkoutsHasMore: page.hasMore,
                    hasLoadedCompletedWorkouts: true,
                    isLoadingCompletedWorkouts: false,
                });
            } else {
                setAndPersist({
                    completedWorkoutsTotal: Math.max(page.total, get().completedWorkouts.length),
                    completedWorkoutsHasMore: page.hasMore,
                    hasLoadedCompletedWorkouts: true,
                    isLoadingCompletedWorkouts: false,
                });
            }
        },

        fetchCompletedWorkouts: async (force = false) => {
            if (!getAuthToken()) return get().completedWorkouts;
            if (!force && get().hasLoadedCompletedWorkouts && !inFlightCompletedFetch) {
                return get().completedWorkouts;
            }
            if (inFlightCompletedFetch) return inFlightCompletedFetch;

            const myVersion = syncVersion;
            const epochAtStart = completedMutationEpoch;
            if (!get().hasLoadedCompletedWorkouts) {
                set({ isLoadingCompletedWorkouts: true });
            }

            const task = (async () => {
                try {
                    if (force && getOfflineQueueCount() > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
                        await flushOfflineQueue();
                    }
                    const page = await userService.getCompletedWorkoutsPage(50, 0);
                    if (myVersion !== syncVersion) return get().completedWorkouts;
                    if (completedMutationEpoch === epochAtStart || !get().hasLoadedCompletedWorkouts) {
                        setAndPersist({
                            completedWorkouts: page.workoutLogs,
                            completedWorkoutsTotal: Math.max(page.total, page.workoutLogs.length),
                            completedWorkoutsHasMore: page.hasMore,
                            hasLoadedCompletedWorkouts: true,
                            isLoadingCompletedWorkouts: false
                        });
                    } else {
                        setAndPersist({
                            completedWorkoutsTotal: Math.max(page.total, get().completedWorkouts.length),
                            completedWorkoutsHasMore: page.hasMore,
                            hasLoadedCompletedWorkouts: true,
                            isLoadingCompletedWorkouts: false
                        });
                    }
                    return get().completedWorkouts;
                } catch {
                    if (myVersion === syncVersion) {
                        set({ isLoadingCompletedWorkouts: false });
                    }
                    return get().completedWorkouts;
                }
            })();

            inFlightCompletedFetch = task;
            task.finally(() => {
                if (inFlightCompletedFetch === task) {
                    inFlightCompletedFetch = null;
                }
            }).catch(() => {});
            return task;
        },

        fetchMoreCompletedWorkouts: async () => {
            if (!getAuthToken()) return get().completedWorkouts;
            if (!get().completedWorkoutsHasMore && get().hasLoadedCompletedWorkouts) {
                return get().completedWorkouts;
            }
            if (inFlightCompletedMoreFetch) return inFlightCompletedMoreFetch;

            const myVersion = syncVersion;
            const offset = get().completedWorkouts.length;
            set({ isLoadingMoreCompletedWorkouts: true });

            const task = (async () => {
                try {
                    const page = await userService.getCompletedWorkoutsPage(50, offset);
                    if (myVersion !== syncVersion) return get().completedWorkouts;
                    const existingIds = new Set(get().completedWorkouts.map((w) => w.id));
                    const nextItems = page.workoutLogs.filter((w) => !existingIds.has(w.id));
                    const merged = [...get().completedWorkouts, ...nextItems];
                    setAndPersist({
                        completedWorkouts: merged,
                        completedWorkoutsTotal: Math.max(page.total, merged.length),
                        completedWorkoutsHasMore: page.hasMore,
                        hasLoadedCompletedWorkouts: true,
                        isLoadingMoreCompletedWorkouts: false,
                    });
                    return merged;
                } catch {
                    if (myVersion === syncVersion) {
                        set({ isLoadingMoreCompletedWorkouts: false });
                    }
                    return get().completedWorkouts;
                }
            })();

            inFlightCompletedMoreFetch = task;
            task.finally(() => {
                if (inFlightCompletedMoreFetch === task) {
                    inFlightCompletedMoreFetch = null;
                }
            }).catch(() => {});
            return task;
        },

        changeWeek: async (nextOffset: number) => {
            const myVersion = syncVersion;
            setAndPersist({
                openPopover: 'none',
                weekOffset: nextOffset
            });
            if (!workoutService.hasCachedWeekSchedule(nextOffset)) {
                set({ isWeekLoading: true });
            }
            try {
                await workoutService.fetchWeekSchedule(nextOffset);
            } finally {
                if (myVersion === syncVersion && get().weekOffset === nextOffset) {
                    set({ isWeekLoading: false });
                }
            }
        },

        selectDay: (dayIdx: number) => {
            setAndPersist({
                openPopover: 'none',
                selectedDayIndex: dayIdx
            });
        },

        setSelectedDayIndex: (dayIdx: number) => {
            setAndPersist({ selectedDayIndex: dayIdx });
        },

        setSelectedDayLabel: (label: string) => {
            if (get().selectedDayLabel === label) return;
            setAndPersist({ selectedDayLabel: label });
        },

        setPreviewRoutineId: (id: string | null) => {
            setAndPersist({ previewRoutineId: id });
        },

        toggleDayMenu: () => {
            set((state) => ({
                openPopover: state.openPopover === 'dayMenu' ? 'none' : 'dayMenu'
            }));
        },

        toggleSessionPicker: () => {
            set((state) => ({
                openPopover: state.openPopover === 'sessionPicker' ? 'none' : 'sessionPicker'
            }));
        },

        closePopovers: () => {
            if (get().openPopover === 'none') return;
            set({ openPopover: 'none' });
        },

        requestActivatePlan: (routine: WorkoutRoutine) => {
            if (routine.id === get().activeRoutineId) return;
            set({ pendingActivateRoutine: routine });
        },

        cancelActivatePlan: () => {
            set({ pendingActivateRoutine: null });
        },

        setIsActivatingPlan: (val: boolean) => set({ isActivatingPlan: val }),

        setIsLoggingIdeal: (val: boolean) => set({ isLoggingIdeal: val }),

        setIsStartingToday: (val: boolean) => set({ isStartingToday: val }),

        openNewPlanModal: () => {
            setAndPersist({
                openPopover: 'none',
                previewRoutineId: null,
                editingRoutine: null,
                planModalOpen: true
            });
        },

        openEditPlanModal: (routine: WorkoutRoutine) => {
            set({
                openPopover: 'none',
                editingRoutine: routine,
                planModalOpen: true
            });
        },

        closePlanModal: () => {
            set({
                planModalOpen: false,
                editingRoutine: null
            });
        },

        showToast,

        clearToast: () => {
            if (typeof window !== 'undefined' && toastTimerId !== null) {
                window.clearTimeout(toastTimerId);
                toastTimerId = null;
            }
            set({ toastMessage: null, toast: null });
        },

        applyRouteReturnState: (params) => {
            const patch: Partial<WorkoutStoreState> = { openPopover: 'none' };
            if (typeof params.returnWeekOffset === 'number') {
                patch.weekOffset = params.returnWeekOffset;
            }
            if (typeof params.returnDayIndex === 'number') {
                patch.selectedDayIndex = params.returnDayIndex;
            }
            setAndPersist(patch);
            if (params.sessionToast) {
                showToast(params.sessionToast, 'success');
            }
        },

        activatePlanOptimistic: (routine, messages) => {
            const prevPreview = get().previewRoutineId;
            const prevSelectedDay = get().selectedDayIndex;
            const prevWeekOffset = get().weekOffset;

            setAndPersist({
                previewRoutineId: null,
                selectedDayIndex: getTodayWeekdaySlot(),
                weekOffset: 0,
                pendingActivateRoutine: null,
                openPopover: 'none'
            });
            showToast(messages.success, 'success');

            workoutService.activateRoutineOptimistic(routine.id, 0, {
                onRollback: (err) => {
                    setAndPersist({
                        previewRoutineId: prevPreview,
                        selectedDayIndex: prevSelectedDay,
                        weekOffset: prevWeekOffset
                    });
                    showToast(err.message || messages.error, 'error');
                }
            });
        },

        createPlanOptimistic: (payload, messages, options) => {
            showToast(messages.success, 'success');
            return workoutService.createPlanOptimistic(payload, {
                activate: options?.activate,
                onRollback: (err) => {
                    showToast(err.message || messages.error, 'error');
                }
            });
        },

        updatePlanOptimistic: (routine, payload, messages) => {
            showToast(messages.success, 'success');
            return workoutService.updatePlanOptimistic(routine, payload, {
                onRollback: (err) => {
                    showToast(err.message || messages.error, 'error');
                }
            });
        },

        duplicatePlanOptimistic: (routine, copySuffix, messages) => {
            showToast(messages.success, 'success');
            return workoutService.duplicatePlanOptimistic(routine, copySuffix, {
                onRollback: (err) => {
                    showToast(err.message || messages.error, 'error');
                }
            });
        },

        deletePlanOptimistic: (routine, messages) => {
            showToast(messages.success, 'success');
            workoutService.deletePlanOptimistic(routine, {
                onRollback: (err) => {
                    showToast(err.message || messages.error, 'error');
                }
            });
        },

        saveWeekAsPlanOptimistic: (planName, weekOffset, messages) => {
            const prevPreview = get().previewRoutineId;
            const prevSelected = get().selectedDayIndex;
            const created = workoutService.saveCurrentWeekAsPlanOptimistic(planName, weekOffset, {
                onRollback: (err) => {
                    setAndPersist({
                        previewRoutineId: prevPreview,
                        selectedDayIndex: prevSelected
                    });
                    showToast(err.message || messages.error, 'error');
                }
            });
            setAndPersist({
                previewRoutineId: null,
                selectedDayIndex: 0
            });
            showToast(messages.success(created.name), 'success');
            return created;
        },

        assignSessionOptimistic: (
            dateStr,
            dayOfWeek,
            weekOffset,
            assignment,
            routineId,
            messages
        ) => {
            showToast(messages.success, 'success');
            workoutService.assignSessionToDate(
                dateStr,
                dayOfWeek,
                weekOffset,
                assignment,
                routineId,
                (err) => {
                    showToast(err.message || messages.error, 'error');
                }
            );
        },

        markDayCompleteIdealOptimistic: (dayOfWeek, weekOffset, routineId, messages) => {
            const myVersion = syncVersion;
            let epochAtCall = completedMutationEpoch + 1;

            const snapshotCompleted = get().completedWorkouts;
            const snapshotCompletedTotal = get().completedWorkoutsTotal;
            const snapshotAuthUser = useAuthStore.getState().user;
            const tempLogId = -(Date.now() * 1000 + Math.floor(Math.random() * 1000));

            const result = workoutService.markDayCompleteIdealOptimistic(
                dayOfWeek,
                weekOffset,
                routineId,
                {
                    onServerLog: (serverLog, thisWeekWorkouts) => {
                        if (myVersion !== syncVersion) return;
                        if (serverLog) {
                            const updated = get().completedWorkouts.map((item) =>
                                item.id === tempLogId ? serverLog : item
                            );
                            const exists = updated.some((item) => item.id === serverLog.id);
                            setAndPersist({
                                completedWorkouts: exists ? updated : [serverLog, ...updated],
                                hasLoadedCompletedWorkouts: true
                            });
                        }
                        if (completedMutationEpoch === epochAtCall && thisWeekWorkouts) {
                            applyThisWeekWorkoutsFromServer(thisWeekWorkouts);
                        }
                    },
                    onRollback: (err) => {
                        if (myVersion !== syncVersion) return;
                        setAndPersist({
                            completedWorkouts: snapshotCompleted,
                            completedWorkoutsTotal: snapshotCompletedTotal
                        });
                        if (snapshotAuthUser) {
                            useAuthStore.getState().updateUser(snapshotAuthUser);
                        }
                        showToast(err.message || messages.error, 'error');
                    }
                }
            );

            if (!result.synced || !result.targetDate) return;

            completedMutationEpoch += 1;
            bumpUserMutationEpoch();
            epochAtCall = completedMutationEpoch;

            const optimisticLog = buildOptimisticWorkoutLog({
                tempLogId,
                dateIso: result.targetDate,
                workoutName: result.workoutName,
                durationMinutes: result.durationMinutes,
                planDetailId: result.planDetailId,
                exercises: result.exercises,
                catalog: get().exerciseCatalog
            });

            const nextCompleted = [
                optimisticLog,
                ...snapshotCompleted.filter(
                    (item) => (item.workoutDate || '').slice(0, 10) !== result.targetDate
                )
            ];
            const hadDateBefore = snapshotCompleted.some(
                (item) => (item.workoutDate || '').slice(0, 10) === result.targetDate
            );
            setAndPersist({
                completedWorkouts: nextCompleted,
                completedWorkoutsTotal: hadDateBefore
                    ? Math.max(get().completedWorkoutsTotal, nextCompleted.length)
                    : Math.max(get().completedWorkoutsTotal + 1, nextCompleted.length),
                hasLoadedCompletedWorkouts: true
            });
            syncCompletedDayIntoAuthWorkoutLogs(
                result.targetDate,
                result.workoutName,
                result.durationMinutes,
                nextCompleted
            );
            showToast(messages.success(result.durationMinutes, result.totalSets), 'success');
        },

        saveDayExercisesOptimistic: (params, messages) => {
            workoutService.saveDayExercisesOptimistic(params, {
                onRollback: (err) => {
                    showToast(err.message || messages.error, 'error');
                }
            });
        },

        completeSessionOptimistic: (params, messages) => {
            const myVersion = syncVersion;
            completedMutationEpoch += 1;
            bumpUserMutationEpoch();
            const epochAtCall = completedMutationEpoch;

            const snapshotCompleted = get().completedWorkouts;
            const snapshotCompletedTotal = get().completedWorkoutsTotal;
            const snapshotAuthUser = useAuthStore.getState().user;
            const tempLogId = -(Date.now() * 1000 + Math.floor(Math.random() * 1000));
            const targetDate = params.workoutDate || getTodayIso();

            const result = workoutService.completeWorkoutSessionOptimistic(params, {
                onServerLog: (serverLog, thisWeekWorkouts) => {
                    if (myVersion !== syncVersion) return;
                    if (serverLog) {
                        const updated = get().completedWorkouts.map((item) =>
                            item.id === tempLogId ? serverLog : item
                        );
                        const exists = updated.some((item) => item.id === serverLog.id);
                        setAndPersist({
                            completedWorkouts: exists ? updated : [serverLog, ...updated],
                            hasLoadedCompletedWorkouts: true
                        });
                    }
                    if (completedMutationEpoch === epochAtCall && thisWeekWorkouts) {
                        applyThisWeekWorkoutsFromServer(thisWeekWorkouts);
                    }
                },
                onRollback: (err) => {
                    if (myVersion !== syncVersion) return;
                    setAndPersist({
                        completedWorkouts: snapshotCompleted,
                        completedWorkoutsTotal: snapshotCompletedTotal
                    });
                    if (snapshotAuthUser) {
                        useAuthStore.getState().updateUser(snapshotAuthUser);
                    }
                    showToast(err.message || messages.error, 'error');
                }
            });

            const optimisticLog = buildOptimisticWorkoutLog({
                tempLogId,
                dateIso: targetDate,
                workoutName: params.workoutName,
                durationMinutes: result.durationMinutes,
                planDetailId: params.planDetailId,
                exercises: params.exercises,
                catalog: get().exerciseCatalog
            });

            const nextCompleted = [
                optimisticLog,
                ...snapshotCompleted.filter(
                    (item) => (item.workoutDate || '').slice(0, 10) !== targetDate
                )
            ];
            const hadDateBefore = snapshotCompleted.some(
                (item) => (item.workoutDate || '').slice(0, 10) === targetDate
            );
            setAndPersist({
                completedWorkouts: nextCompleted,
                completedWorkoutsTotal: hadDateBefore
                    ? Math.max(get().completedWorkoutsTotal, nextCompleted.length)
                    : Math.max(get().completedWorkoutsTotal + 1, nextCompleted.length),
                hasLoadedCompletedWorkouts: true
            });
            syncCompletedDayIntoAuthWorkoutLogs(
                targetDate,
                params.workoutName,
                result.durationMinutes,
                nextCompleted
            );
        },

        applySessionExercisesToPlanOptimistic: (
            routineId,
            planDayIndex,
            exercises,
            planDetailId,
            messages
        ) => {
            workoutService.applySessionExercisesToPlanOptimistic(
                routineId,
                planDayIndex,
                exercises,
                planDetailId,
                {
                    onRollback: (err) => {
                        showToast(err.message || messages.error, 'error');
                    }
                }
            );
        },

        resetWorkoutStore: () => {
            syncVersion += 1;
            completedMutationEpoch = 0;
            inFlightCompletedFetch = null;
            inFlightCompletedMoreFetch = null;
            if (typeof window !== 'undefined' && toastTimerId !== null) {
                window.clearTimeout(toastTimerId);
                toastTimerId = null;
            }
            isResetting = true;
            try {
                workoutService.clearClientCache();
            } finally {
                isResetting = false;
            }
            set({
                exerciseCatalog: workoutService.getExerciseLibrary(),
                hasLoadedExerciseCatalog: false,
                hasLoadedPlans: false,
                routines: [],
                activeRoutineId: null,
                schedulesByWeek: {},
                cycleProgressMap: {},
                completedWorkouts: [],
                completedWorkoutsTotal: 0,
                completedWorkoutsHasMore: false,
                hasLoadedCompletedWorkouts: false,
                isLoadingCompletedWorkouts: false,
                isLoadingMoreCompletedWorkouts: false,
                weekOffset: 0,
                selectedDayIndex: getTodayWeekdaySlot(),
                selectedDayLabel: '',
                previewRoutineId: null,
                isInitialLoading: true,
                isWeekLoading: false,
                openPopover: 'none',
                pendingActivateRoutine: null,
                isActivatingPlan: false,
                isLoggingIdeal: false,
                isStartingToday: false,
                planModalOpen: false,
                editingRoutine: null,
                toastMessage: null,
                toast: null
            });
        }
    };
});

registerStoreReset(() => {
    useWorkoutStore.getState().resetWorkoutStore();
});

registerOfflineQueueAdapters({
    onAfterWorkoutDrain: async () => {
        const store = useWorkoutStore.getState();
        await Promise.allSettled([
            store.fetchCompletedWorkouts(true),
            workoutService.fetchWeekSchedule(store.weekOffset),
            useAuthStore.getState().refreshUserSilent(),
        ]);
    },
});

registerCrossTabHandlers('workout:sync', (payload) => {
    completedMutationEpoch += 1;
    workoutService.applyRemoteWorkoutSync({
        routines: payload.routines,
        activeRoutineId: payload.activeRoutineId,
        schedulesByWeek: payload.schedulesByWeek,
        hasLoadedPlans: payload.hasLoadedPlans,
    });
    useWorkoutStore.setState({
        completedWorkouts: payload.completedWorkouts,
        completedWorkoutsTotal: payload.completedWorkoutsTotal,
        completedWorkoutsHasMore: payload.completedWorkoutsHasMore,
        hasLoadedCompletedWorkouts: payload.hasLoadedCompletedWorkouts,
    });
    persistPlannerState(useWorkoutStore.getState());
});
