import type {
    ApiExercise,
    ApiWorkoutLog,
    ApiWorkoutPlan,
    ApiWorkoutScheduleResponse,
    CalendarDayAssignment,
    ExerciseItem,
    MuscleStatusData,
    PendingDaySavePayload,
    PlanCycleProgress,
    RoutineExercise,
    WeeklyScheduleDay,
    WorkoutPlanDetailInput,
    WorkoutPlanUpsertPayload,
    WorkoutRoutine
} from '../types/workout';
import { EXERCISES_LIBRARY } from '../data/exercisesData';
import {
    diffCalendarDays,
    formatDateIso,
    getDateForWeekSlot,
    getMondayOfWeek,
    getTodayIso,
    getTodayWeekdaySlot,
    getWeekMondayIsoForDate
} from '../utils/dateUtils';
import {
    getTotalSets,
    inferDayType,
    normalizeRestSeconds,
    resolveCatalogExercise
} from '../utils/workoutUtils';
import {
    buildEmptyScheduleDay,
    buildEmptyWeekSchedule,
    buildLogDetailPayloads,
    buildPendingPayloadForDay,
    buildPlanUpsertPayload,
    buildScheduleFromRoutine,
    cloneDefaultMuscleMetrics,
    computeMuscleAnalysis,
    mapApiExerciseToExerciseItem,
    mapApiLogToScheduleDay,
    mapApiPlanToRoutine,
    mapApiScheduleToWeekDays,
    routineToUpsertPayload
} from '../utils/workoutDataConverter';
import {
    clearWorkoutDataFromStorage,
    loadExerciseCatalogFromStorage,
    loadWorkoutDataFromStorage,
    saveExerciseCatalogToStorage
} from '../utils/workoutStorage';
import { buildAuthHeaders, createHttpError, getAuthToken, isOfflineOrNetworkError, USER_API } from './apiClient';
import { enqueueOfflineMutation, registerOfflineQueueAdapters } from './offlineMutationQueue';

const LEGACY_WORKOUT_STORAGE_KEYS = [
    'shwi_workout_date_overrides_v2',
    'shwi_workout_calendar_history_v1',
    'shwi_workout_active_plan_from_v1',
    'shwi_workout_logs_cache_v1',
    'shwi_workout_custom_routines_v2',
    'shwi_workout_active_routine_id_v2',
    'shwi_workout_cycle_progress_v1',
    'shwi_workout_muscle_status_v2',
    'shwi_exercise_catalog_v1'
];

/**
 * Xóa các khóa lưu trữ lịch tập và kế hoạch cũ trong `localStorage` để tránh xung đột dữ liệu.
 * - Input: Không có.
 * - Output: Không trả về; xóa trực tiếp các khóa cũ trong `localStorage`.
 */
function purgeLegacyWorkoutStorage(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
        for (const key of LEGACY_WORKOUT_STORAGE_KEYS) {
            localStorage.removeItem(key);
        }
        const scheduleKeys: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith('shwi_workout_weekly_schedule_')) {
                scheduleKeys.push(k);
            }
        }
        for (const k of scheduleKeys) {
            localStorage.removeItem(k);
        }
    } catch {
        // Bỏ qua lỗi đọc hoặc xóa bộ nhớ trình duyệt
    }
}

purgeLegacyWorkoutStorage();

interface PendingDaySaveEntry {
    weekMondayIso: string;
    payload: PendingDaySavePayload;
    previousDay?: WeeklyScheduleDay;
    onError?: (err: Error) => void;
}

export interface WorkoutCacheSnapshot {
    exerciseCatalog: ExerciseItem[];
    hasLoadedExerciseCatalog: boolean;
    routines: WorkoutRoutine[];
    activeRoutineId: string | null;
    schedulesByWeek: Record<string, WeeklyScheduleDay[]>;
    cycleProgressMap: Record<string, PlanCycleProgress>;
    hasLoadedPlans: boolean;
}

let exerciseCatalogCache: ExerciseItem[] | null = loadExerciseCatalogFromStorage();
const initialStoredWorkout = loadWorkoutDataFromStorage();
let routinesCache: WorkoutRoutine[] = initialStoredWorkout?.routines ?? [];
let activeRoutineIdCache: string | null = initialStoredWorkout?.activeRoutineId ?? null;
let hasLoadedPlansCache: boolean = Boolean(initialStoredWorkout && initialStoredWorkout.routines.length > 0);
const weekScheduleCache = new Map<string, WeeklyScheduleDay[]>(
    initialStoredWorkout ? Object.entries(initialStoredWorkout.schedulesByWeek) : []
);
const DEFAULT_MUSCLE_METRICS = cloneDefaultMuscleMetrics();
const pendingDaySaveTimers = new Map<string, number>();
const pendingDaySaveSnapshots = new Map<string, PendingDaySaveEntry>();
const inFlightDaySaves = new Map<string, Promise<void>>();
const cacheListeners = new Set<(snapshot: WorkoutCacheSnapshot) => void>();
const syncErrorListeners = new Set<(message: string) => void>();

let inFlightExercises: Promise<ExerciseItem[]> | null = null;
let inFlightPlans: Promise<{ routines: WorkoutRoutine[]; activeRoutineId: string | null }> | null = null;
const inFlightWeekFetches = new Map<string, Promise<WeeklyScheduleDay[]>>();
const tempPlanIdMap = new Map<number, number>();
let planMutationChain: Promise<void> = Promise.resolve();
let workoutCacheGeneration = 0;
let planMutationEpoch = 0;
let scheduleMutationEpoch = 0;

/**
 * Thông báo lỗi đồng bộ nền cho UI/store (khi thao tác lạc quan thất bại và vừa hoàn tác).
 */
function emitSyncError(err: unknown, fallbackMessage: string): void {
    const message = err instanceof Error && err.message ? err.message : fallbackMessage;
    for (const listener of syncErrorListeners) {
        listener(message);
    }
}

function enqueuePlanMutation(task: () => Promise<void>): Promise<void> {
    const next = planMutationChain.catch(() => {}).then(task);
    planMutationChain = next.catch(() => {});
    return next;
}

function resolveServerPlanId(planId?: number): number | undefined {
    if (planId === undefined) return undefined;
    if (planId >= 0) return planId;
    return tempPlanIdMap.get(planId);
}

/**
 * Tính tiến độ chu kỳ hiện tại từ danh sách kế hoạch đang kích hoạt trong cache.
 */
function computeAllCycleProgressFromCache(): Record<string, PlanCycleProgress> {
    const todayIso = getTodayIso();
    const result: Record<string, PlanCycleProgress> = {};

    for (const routine of routinesCache) {
        const totalDays = routine.schedule?.length || 0;
        if (totalDays === 0) continue;

        const isActive = routine.id === activeRoutineIdCache || Boolean(routine.isActive);
        if (!isActive) continue;

        const anchor = routine.activatedAt || todayIso;
        const elapsed = Math.max(0, diffCalendarDays(anchor, todayIso));
        result[routine.id] = {
            routineId: routine.id,
            currentDayIndex: elapsed % totalDays,
            cycleCount: Math.floor(elapsed / totalDays) + 1,
            anchorDate: anchor,
            completedDaysInCycle: [],
            skippedDaysInCycle: []
        };
    }

    return result;
}

function buildCacheSnapshot(): WorkoutCacheSnapshot {
    return {
        exerciseCatalog: getCachedExerciseCatalog(),
        hasLoadedExerciseCatalog: Boolean(exerciseCatalogCache && exerciseCatalogCache.length > 0),
        routines: routinesCache,
        activeRoutineId: activeRoutineIdCache,
        schedulesByWeek: Object.fromEntries(weekScheduleCache.entries()),
        cycleProgressMap: computeAllCycleProgressFromCache(),
        hasLoadedPlans: hasLoadedPlansCache
    };
}

function notifyCacheListeners(options?: { persistCatalog?: boolean }): void {
    if (options?.persistCatalog && exerciseCatalogCache && exerciseCatalogCache.length > 0) {
        saveExerciseCatalogToStorage(exerciseCatalogCache);
    }
    if (cacheListeners.size === 0) return;
    const snapshot = buildCacheSnapshot();
    for (const listener of cacheListeners) {
        listener(snapshot);
    }
}

function getCachedExerciseCatalog(): ExerciseItem[] {
    if (exerciseCatalogCache && exerciseCatalogCache.length > 0) {
        return exerciseCatalogCache;
    }
    return EXERCISES_LIBRARY;
}

async function fetchBackendJson<T>(path: string, init: RequestInit = {}): Promise<T | null> {
    if (!getAuthToken()) return null;

    const res = await fetch(`${USER_API}${path}`, {
        ...init,
        headers: {
            ...buildAuthHeaders(),
            ...(init.headers || {})
        }
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw createHttpError(
            data.error || `Request failed (${res.status})`,
            res.status,
            typeof data.code === 'string' ? data.code : undefined
        );
    }
    return data as T;
}

function updateCachedDayFromApiLog(log: ApiWorkoutLog): void {
    const dateStr = (log.workoutDate || log.createdAt?.slice(0, 10) || '').slice(0, 10);
    if (!dateStr) return;
    const mondayIso = getWeekMondayIsoForDate(dateStr);
    if (!mondayIso) return;
    const cachedWeek = weekScheduleCache.get(mondayIso);
    if (!cachedWeek) return;

    const catalog = getCachedExerciseCatalog();
    const updatedWeek = cachedWeek.map((item) => {
        if (item.date !== dateStr) return item;
        return mapApiLogToScheduleDay(log, dateStr, item.dayOfWeek, catalog);
    });
    weekScheduleCache.set(mondayIso, updatedWeek);
    notifyCacheListeners();
}

function restoreCachedDayIfStillPresent(
    dateStr: string,
    weekMondayIso: string,
    previousDay?: WeeklyScheduleDay
): void {
    if (!previousDay) return;
    const cachedWeek = weekScheduleCache.get(weekMondayIso);
    if (!cachedWeek) return;
    const nextWeek = cachedWeek.map((d) =>
        d.date === dateStr || d.dayOfWeek === previousDay.dayOfWeek ? previousDay : d
    );
    weekScheduleCache.set(weekMondayIso, nextWeek);
    notifyCacheListeners();
}

function executeDaySaveToBackend(dateStr: string, entry: PendingDaySaveEntry): Promise<void> {
    const genAtStart = workoutCacheGeneration;
    const prevInFlight = inFlightDaySaves.get(dateStr) || Promise.resolve();
    const run = prevInFlight
        .catch(() => {})
        .then(async () => {
            try {
                const resp = await fetchBackendJson<{ log?: ApiWorkoutLog }>(
                    `/workout/by-date/${encodeURIComponent(dateStr)}`,
                    {
                        method: 'PUT',
                        body: JSON.stringify(entry.payload)
                    }
                );
                if (genAtStart !== workoutCacheGeneration) return;
                if (resp?.log && !pendingDaySaveTimers.has(dateStr)) {
                    updateCachedDayFromApiLog(resp.log);
                }
            } catch (err) {
                if (genAtStart !== workoutCacheGeneration) return;
                if (isOfflineOrNetworkError(err)) {
                    enqueueOfflineMutation({
                        kind: 'workout.upsertDay',
                        dateStr,
                        payload: entry.payload as unknown as Record<string, unknown>,
                        coalesceKey: `workout.day:${dateStr}`,
                    });
                    return;
                }
                if (!pendingDaySaveTimers.has(dateStr)) {
                    restoreCachedDayIfStillPresent(dateStr, entry.weekMondayIso, entry.previousDay);
                }
                if (entry.onError) {
                    entry.onError(err instanceof Error ? err : new Error('Failed to save workout day'));
                } else {
                    emitSyncError(err, 'Failed to save workout day');
                }
            }
        });

    const tracked = run.finally(() => {
        if (inFlightDaySaves.get(dateStr) === tracked) {
            inFlightDaySaves.delete(dateStr);
        }
    });
    inFlightDaySaves.set(dateStr, tracked);
    return tracked;
}

function scheduleDaySave(
    dateStr: string,
    weekMondayIso: string,
    day: WeeklyScheduleDay,
    immediate: boolean,
    previousDay?: WeeklyScheduleDay,
    onError?: (err: Error) => void
): void {
    const existingTimer = pendingDaySaveTimers.get(dateStr);
    if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        pendingDaySaveTimers.delete(dateStr);
    }

    const entry: PendingDaySaveEntry = {
        weekMondayIso,
        payload: buildPendingPayloadForDay(day, getCachedExerciseCatalog()),
        previousDay,
        onError
    };

    if (immediate) {
        pendingDaySaveSnapshots.delete(dateStr);
        void executeDaySaveToBackend(dateStr, entry);
        return;
    }

    pendingDaySaveSnapshots.set(dateStr, entry);
    const timerId = window.setTimeout(() => {
        pendingDaySaveTimers.delete(dateStr);
        const snapshot = pendingDaySaveSnapshots.get(dateStr);
        pendingDaySaveSnapshots.delete(dateStr);
        if (snapshot) {
            void executeDaySaveToBackend(dateStr, snapshot);
        }
    }, 350);
    pendingDaySaveTimers.set(dateStr, timerId);
}

function cancelAllPendingDaySaves(): void {
    for (const timerId of pendingDaySaveTimers.values()) {
        window.clearTimeout(timerId);
    }
    pendingDaySaveTimers.clear();
    pendingDaySaveSnapshots.clear();
}

/**
 * Chiếu lịch từ kế hoạch đang bật lên danh sách ngày trong tuần (giữ nguyên các ngày đã hoàn thành hoặc ngày quá khứ).
 */
function projectActiveRoutineOntoWeek(
    routine: WorkoutRoutine,
    weekOffset: number,
    existingDays: WeeklyScheduleDay[]
): WeeklyScheduleDay[] {
    const todayIso = getTodayIso();
    const anchorIso = routine.activatedAt || todayIso;
    const projected = buildScheduleFromRoutine(
        { ...routine, activatedAt: anchorIso },
        weekOffset
    );

    return existingDays.map((prevDay, idx) => {
        const dayDate = prevDay.date || projected[idx]?.date || '';
        const isPastOrDone =
            Boolean(prevDay.completed && !prevDay.isRestDay) ||
            Boolean(dayDate && dayDate < todayIso);
        if (isPastOrDone) {
            return prevDay;
        }
        if (dayDate && dayDate < anchorIso) {
            return prevDay;
        }
        return projected[idx] || prevDay;
    });
}

function buildRoutineFromPayload(
    tempPlanId: number,
    payload: WorkoutPlanUpsertPayload,
    catalog: ExerciseItem[],
    flags: { isActive: boolean; activatedAt: string | null; priority?: number }
): WorkoutRoutine {
    const sortedDetails = [...payload.details].sort((a, b) => a.dayOrder - b.dayOrder);
    const schedule = sortedDetails.map((d, idx) => {
        const isRestDay = d.dayType === 'REST';
        const exercises: RoutineExercise[] = isRestDay
            ? []
            : d.exercises.map((ex, exIdx) => {
                  const matched = resolveCatalogExercise(
                      { dbExerciseId: ex.exerciseId, slug: ex.slug },
                      catalog
                  );
                  return {
                      id: `plan-ex-opt-${tempPlanId}-${idx}-${exIdx}`,
                      dbExerciseId: ex.exerciseId ?? matched?.dbId,
                      slug: ex.slug || matched?.slug,
                      exerciseOrder: ex.exerciseOrder ?? exIdx + 1,
                      exerciseId: ex.slug || matched?.id || String(ex.exerciseId ?? exIdx),
                      name: matched?.name || ex.slug || `Exercise #${ex.exerciseId ?? exIdx + 1}`,
                      nameVi: matched?.nameVi || matched?.name || ex.slug,
                      targetMuscle: matched?.targetMuscle || 'chest',
                      sets: ex.sets,
                      reps: ex.reps,
                      weightKg: ex.weightKg,
                      restSeconds: normalizeRestSeconds(ex.restSeconds)
                  };
              });
        const targetMuscleGroups = Array.from(new Set(exercises.map((e) => e.targetMuscle)));
        return {
            detailId: d.id,
            dayOrder: d.dayOrder,
            dayOfWeek: idx,
            dayName: `Day ${idx + 1}`,
            title: d.title || '',
            dayType: (isRestDay ? 'REST' : 'WORKOUT') as 'REST' | 'WORKOUT',
            targetMuscleGroups,
            exercises,
            isRestDay,
            estimatedDuration: isRestDay ? 0 : Math.max(45, exercises.length * 15)
        };
    });

    return {
        id: String(tempPlanId),
        planId: tempPlanId,
        priority: flags.priority ?? payload.priority ?? routinesCache.length + 1,
        length: sortedDetails.length || 1,
        name: payload.name,
        goal: 'hypertrophy',
        difficulty: 'intermediate',
        daysPerWeek: schedule.filter((d) => !d.isRestDay).length,
        schedule,
        isActive: flags.isActive,
        activatedAt: flags.activatedAt,
        isDefault: false,
        createdAt: new Date().toISOString()
    };
}

/**
 * Dịch vụ quản lý lịch tập luyện, kế hoạch tập, thư viện bài tập và phân tích nhóm cơ qua API kết hợp bộ nhớ tạm.
 */
export const workoutService = {
    getCacheSnapshot(): WorkoutCacheSnapshot {
        return buildCacheSnapshot();
    },

    subscribeCache(listener: (snapshot: WorkoutCacheSnapshot) => void): () => void {
        cacheListeners.add(listener);
        return () => {
            cacheListeners.delete(listener);
        };
    },

    subscribeSyncError(listener: (message: string) => void): () => void {
        syncErrorListeners.add(listener);
        return () => {
            syncErrorListeners.delete(listener);
        };
    },

    getAllCycleProgress(): Record<string, PlanCycleProgress> {
        return computeAllCycleProgressFromCache();
    },

    getScheduleFromRoutine(routine: WorkoutRoutine, weekOffset: number = 0): WeeklyScheduleDay[] {
        return buildScheduleFromRoutine(routine, weekOffset);
    },

    hasCachedWeekSchedule(weekOffset: number = 0): boolean {
        const mondayIso = formatDateIso(getMondayOfWeek(weekOffset));
        return weekScheduleCache.has(mondayIso);
    },

    getWeeklySchedule(weekOffset: number = 0): WeeklyScheduleDay[] {
        const monday = getMondayOfWeek(weekOffset);
        const mondayIso = formatDateIso(monday);
        const cached = weekScheduleCache.get(mondayIso);
        if (cached) {
            return cached;
        }
        return buildEmptyWeekSchedule(monday);
    },

    async fetchWeekSchedule(weekOffset: number = 0): Promise<WeeklyScheduleDay[]> {
        const monday = getMondayOfWeek(weekOffset);
        const mondayIso = formatDateIso(monday);
        const existingInFlight = inFlightWeekFetches.get(mondayIso);
        if (existingInFlight) return existingInFlight;

        const sunday = new Date(monday);
        sunday.setDate(monday.getDate() + 6);
        const sundayIso = formatDateIso(sunday);
        const todayIso = getTodayIso();

        if (!getAuthToken()) {
            const empty = buildEmptyWeekSchedule(monday);
            weekScheduleCache.set(mondayIso, empty);
            notifyCacheListeners();
            return empty;
        }

        const genAtStart = workoutCacheGeneration;
        const weekEpochAtStart = scheduleMutationEpoch;
        const planEpochAtStart = planMutationEpoch;

        const task = (async () => {
            try {
                const resp = await fetchBackendJson<ApiWorkoutScheduleResponse>(
                    `/workout/schedule?startDate=${encodeURIComponent(mondayIso)}&endDate=${encodeURIComponent(sundayIso)}&today=${encodeURIComponent(todayIso)}`
                );
                if (genAtStart !== workoutCacheGeneration) {
                    return weekScheduleCache.get(mondayIso) || buildEmptyWeekSchedule(monday);
                }
                if (!resp || !Array.isArray(resp.logs)) {
                    return weekScheduleCache.get(mondayIso) || buildEmptyWeekSchedule(monday);
                }

                if (planMutationEpoch === planEpochAtStart && resp.activePlanId !== undefined) {
                    activeRoutineIdCache = resp.activePlanId !== null ? String(resp.activePlanId) : null;
                    if (resp.activePlanId !== null) {
                        routinesCache = routinesCache.map((r) => ({
                            ...r,
                            isActive: r.planId === resp.activePlanId,
                            activatedAt:
                                r.planId === resp.activePlanId
                                    ? (resp.activePlanActivatedAt ?? r.activatedAt)
                                    : r.activatedAt
                        }));
                    }
                }

                const catalog = getCachedExerciseCatalog();
                const days = mapApiScheduleToWeekDays(monday, resp.logs, catalog);
                if (scheduleMutationEpoch === weekEpochAtStart || !weekScheduleCache.has(mondayIso)) {
                    weekScheduleCache.set(mondayIso, days);
                    notifyCacheListeners();
                    return days;
                }
                return weekScheduleCache.get(mondayIso) || days;
            } catch (err) {
                console.warn('Failed to fetch workout schedule from API:', err);
                return weekScheduleCache.get(mondayIso) || buildEmptyWeekSchedule(monday);
            }
        })();

        inFlightWeekFetches.set(mondayIso, task);
        task.finally(() => {
            if (inFlightWeekFetches.get(mondayIso) === task) {
                inFlightWeekFetches.delete(mondayIso);
            }
        }).catch(() => {});
        return task;
    },

    getScheduleMutationEpoch(): number {
        return scheduleMutationEpoch;
    },

    getPlanMutationEpoch(): number {
        return planMutationEpoch;
    },

    hydrateScheduleFromBootstrap(
        monday: Date,
        resp: ApiWorkoutScheduleResponse,
        weekEpochAtStart: number,
        planEpochAtStart: number
    ): WeeklyScheduleDay[] {
        const mondayIso = formatDateIso(monday);
        if (!resp || !Array.isArray(resp.logs)) {
            return weekScheduleCache.get(mondayIso) || buildEmptyWeekSchedule(monday);
        }

        if (planMutationEpoch === planEpochAtStart && resp.activePlanId !== undefined) {
            activeRoutineIdCache = resp.activePlanId !== null ? String(resp.activePlanId) : null;
        }

        const catalog = getCachedExerciseCatalog();
        const days = mapApiScheduleToWeekDays(monday, resp.logs, catalog);
        if (scheduleMutationEpoch === weekEpochAtStart || !weekScheduleCache.has(mondayIso)) {
            weekScheduleCache.set(mondayIso, days);
            notifyCacheListeners();
            return days;
        }
        return weekScheduleCache.get(mondayIso) || days;
    },

    hydratePlansFromBootstrap(
        plans: ApiWorkoutPlan[],
        activePlanId: number | null | undefined,
        planEpochAtStart: number
    ): void {
        if (!Array.isArray(plans) || planMutationEpoch !== planEpochAtStart) {
            return;
        }
        const catalog = getCachedExerciseCatalog();
        const mapped = plans.map((p) => mapApiPlanToRoutine(p, catalog));
        routinesCache = mapped;

        const activeFromResp =
            activePlanId !== undefined && activePlanId !== null ? String(activePlanId) : null;
        const activeFromFlags = mapped.find((r) => r.isActive)?.id || null;
        activeRoutineIdCache = activeFromResp || activeFromFlags || (mapped[0]?.id ?? null);
        hasLoadedPlansCache = true;
        notifyCacheListeners();
    },

    async fetchTodayScheduleDay(): Promise<WeeklyScheduleDay> {
        const todayIso = getTodayIso();
        const todaySlot = getTodayWeekdaySlot();

        if (!getAuthToken()) {
            return buildEmptyScheduleDay(todayIso, todaySlot);
        }

        const genAtStart = workoutCacheGeneration;
        const weekEpochAtStart = scheduleMutationEpoch;

        try {
            const resp = await fetchBackendJson<ApiWorkoutScheduleResponse>(
                `/workout/schedule?startDate=${encodeURIComponent(todayIso)}&endDate=${encodeURIComponent(todayIso)}&today=${encodeURIComponent(todayIso)}`
            );
            if (genAtStart !== workoutCacheGeneration || !resp || !Array.isArray(resp.logs)) {
                const currentWeek = this.getWeeklySchedule(0);
                return currentWeek.find((d) => d.date === todayIso) || buildEmptyScheduleDay(todayIso, todaySlot);
            }

            if (resp.activePlanId !== undefined) {
                activeRoutineIdCache = resp.activePlanId !== null ? String(resp.activePlanId) : null;
            }

            const matchedLog = resp.logs.find(
                (l) => (l.workoutDate || '').slice(0, 10) === todayIso
            );
            const catalog = getCachedExerciseCatalog();
            const resolvedDay = matchedLog
                ? mapApiLogToScheduleDay(matchedLog, todayIso, todaySlot, catalog)
                : buildEmptyScheduleDay(todayIso, todaySlot);

            const mondayIso = formatDateIso(getMondayOfWeek(0));
            const currentWeek = weekScheduleCache.get(mondayIso);
            if (currentWeek && scheduleMutationEpoch === weekEpochAtStart) {
                weekScheduleCache.set(
                    mondayIso,
                    currentWeek.map((d) => (d.date === todayIso ? resolvedDay : d))
                );
                notifyCacheListeners();
            }
            return resolvedDay;
        } catch (err) {
            console.warn('Failed to fetch today workout log from API:', err);
            const currentWeek = this.getWeeklySchedule(0);
            return currentWeek.find((d) => d.date === todayIso) || buildEmptyScheduleDay(todayIso, todaySlot);
        }
    },

    async flushPendingDaySaves(dateStr?: string): Promise<void> {
        if (dateStr) {
            const timerId = pendingDaySaveTimers.get(dateStr);
            if (timerId !== undefined) {
                window.clearTimeout(timerId);
                pendingDaySaveTimers.delete(dateStr);
            }
            const snapshot = pendingDaySaveSnapshots.get(dateStr);
            pendingDaySaveSnapshots.delete(dateStr);
            if (snapshot) {
                await executeDaySaveToBackend(dateStr, snapshot);
            }
            const inflight = inFlightDaySaves.get(dateStr);
            if (inflight) {
                await inflight;
            }
            return;
        }

        const pendingKeys = Array.from(pendingDaySaveSnapshots.keys());
        for (const key of pendingKeys) {
            const timerId = pendingDaySaveTimers.get(key);
            if (timerId !== undefined) {
                window.clearTimeout(timerId);
                pendingDaySaveTimers.delete(key);
            }
            const snapshot = pendingDaySaveSnapshots.get(key);
            pendingDaySaveSnapshots.delete(key);
            if (snapshot) {
                void executeDaySaveToBackend(key, snapshot);
            }
        }
        await Promise.all(Array.from(inFlightDaySaves.values()));
    },

    /**
     * Kích hoạt kế hoạch tập theo chế độ lạc quan (cập nhật ngay store & storage, đồng bộ ngầm & rollback nếu lỗi).
     */
    activateRoutineOptimistic(
        routineId: string,
        weekOffset: number = 0,
        callbacks?: {
            onSuccess?: () => void;
            onRollback?: (err: Error) => void;
        }
    ): {
        routines: WorkoutRoutine[];
        activeRoutineId: string | null;
        schedule: WeeklyScheduleDay[];
        progress: PlanCycleProgress | null;
    } {
        const target = routinesCache.find((r) => r.id === routineId);
        if (!target || target.planId === undefined) {
            return {
                routines: routinesCache,
                activeRoutineId: activeRoutineIdCache,
                schedule: this.getWeeklySchedule(weekOffset),
                progress: null
            };
        }

        const genAtStart = workoutCacheGeneration;
        planMutationEpoch += 1;
        scheduleMutationEpoch += 1;
        const planEpochAtCall = planMutationEpoch;

        const snapshotRoutines = routinesCache;
        const snapshotActiveId = activeRoutineIdCache;
        const snapshotWeeks = new Map(weekScheduleCache.entries());

        cancelAllPendingDaySaves();
        const todayIso = getTodayIso();
        const monday = getMondayOfWeek(weekOffset);
        const mondayIso = formatDateIso(monday);
        const sunday = new Date(monday);
        sunday.setDate(monday.getDate() + 6);
        const sundayIso = formatDateIso(sunday);

        const nextRoutines = routinesCache.map((r) =>
            r.id === routineId
                ? { ...r, isActive: true, activatedAt: todayIso }
                : { ...r, isActive: false }
        );
        const activatedTarget = nextRoutines.find((r) => r.id === routineId) || target;
        const existingTargetWeek = weekScheduleCache.get(mondayIso) || buildEmptyWeekSchedule(monday);
        const optimisticWeek = projectActiveRoutineOntoWeek(activatedTarget, weekOffset, existingTargetWeek);

        routinesCache = nextRoutines;
        activeRoutineIdCache = routineId;
        hasLoadedPlansCache = true;
        weekScheduleCache.clear();
        weekScheduleCache.set(mondayIso, optimisticWeek);
        notifyCacheListeners();

        const progressMap = this.getAllCycleProgress();

        const localPlanId = target.planId;
        void enqueuePlanMutation(async () => {
            try {
                const resolvedPlanId = resolveServerPlanId(localPlanId);
                if (resolvedPlanId === undefined) {
                    throw new Error('Workout plan is not persisted on server');
                }
                const resp = await fetchBackendJson<{
                    plan: ApiWorkoutPlan;
                    plans: ApiWorkoutPlan[];
                    activePlanId: number | null;
                    activePlanActivatedAt: string | null;
                    logs: ApiWorkoutLog[];
                }>(`/workout-plans/${resolvedPlanId}/activate`, {
                    method: 'POST',
                    body: JSON.stringify({
                        today: todayIso,
                        startDate: mondayIso,
                        endDate: sundayIso
                    })
                });
                if (genAtStart !== workoutCacheGeneration || !resp) return;

                if (planMutationEpoch === planEpochAtCall) {
                    const catalog = getCachedExerciseCatalog();
                    routinesCache = Array.isArray(resp.plans)
                        ? resp.plans.map((p) => mapApiPlanToRoutine(p, catalog))
                        : routinesCache;
                    activeRoutineIdCache =
                        resp.activePlanId !== null && resp.activePlanId !== undefined
                            ? String(resp.activePlanId)
                            : String(resolvedPlanId);
                    weekScheduleCache.clear();
                    weekScheduleCache.set(
                        mondayIso,
                        mapApiScheduleToWeekDays(monday, resp.logs || [], catalog)
                    );
                    notifyCacheListeners();
                }
                callbacks?.onSuccess?.();
            } catch (err) {
                if (genAtStart !== workoutCacheGeneration) return;
                routinesCache = snapshotRoutines;
                activeRoutineIdCache = snapshotActiveId;
                weekScheduleCache.clear();
                for (const [k, v] of snapshotWeeks.entries()) {
                    weekScheduleCache.set(k, v);
                }
                notifyCacheListeners();
                const error = err instanceof Error ? err : new Error('Failed to activate workout plan');
                callbacks?.onRollback?.(error);
                if (!callbacks?.onRollback) {
                    emitSyncError(error, 'Failed to activate workout plan');
                }
            }
        });

        return {
            routines: routinesCache,
            activeRoutineId: activeRoutineIdCache,
            schedule: optimisticWeek,
            progress: activeRoutineIdCache ? progressMap[activeRoutineIdCache] || null : null
        };
    },

    /**
     * Đánh dấu hoàn thành buổi tập trong điều kiện lý tưởng (cập nhật lạc quan ngay lập tức, đồng bộ ngầm).
     */
    markDayCompleteIdealOptimistic(
        dayOfWeek: number,
        weekOffset: number = 0,
        routineId?: string,
        callbacks?: {
            onServerLog?: (log: ApiWorkoutLog | undefined, thisWeekWorkouts?: Record<string, { name: string; time: string }>, tempDate?: string) => void;
            onRollback?: (err: Error) => void;
        }
    ): {
        schedule: WeeklyScheduleDay[];
        durationMinutes: number;
        exerciseCount: number;
        totalSets: number;
        synced: boolean;
        targetDate: string;
        workoutName: string;
        exercises: RoutineExercise[];
        planDetailId?: number;
    } {
        if (routineId && activeRoutineIdCache && routineId !== activeRoutineIdCache) {
            return {
                schedule: this.getWeeklySchedule(weekOffset),
                durationMinutes: 0,
                exerciseCount: 0,
                totalSets: 0,
                synced: false,
                targetDate: '',
                workoutName: '',
                exercises: []
            };
        }

        const days = this.getWeeklySchedule(weekOffset);
        const day = days.find((d) => d.dayOfWeek === dayOfWeek);
        const todayIso = getTodayIso();

        if (!day || day.isRestDay || day.completed || (day.date && day.date > todayIso)) {
            return {
                schedule: days,
                durationMinutes: 0,
                exerciseCount: 0,
                totalSets: 0,
                synced: false,
                targetDate: '',
                workoutName: '',
                exercises: []
            };
        }

        const genAtStart = workoutCacheGeneration;
        scheduleMutationEpoch += 1;

        const targetDate = day.date || getDateForWeekSlot(weekOffset, dayOfWeek);
        const estimatedDuration =
            day.durationMinutes > 0
                ? day.durationMinutes
                : Math.max(45, day.exercises.length * 15);
        const workoutName =
            (day.title || '').trim() ||
            `Day ${day.dayOrder ?? (day.planDayIndex !== undefined ? day.planDayIndex + 1 : day.dayOfWeek + 1)}`;

        const mondayIso = formatDateIso(getMondayOfWeek(weekOffset));
        const snapshotDays = weekScheduleCache.get(mondayIso) || days;

        const optimisticSchedule = snapshotDays.map((item) =>
            item.dayOfWeek === dayOfWeek
                ? {
                      ...item,
                      completed: true,
                      skipped: false,
                      durationMinutes: estimatedDuration,
                      loggedAt: new Date().toISOString()
                  }
                : item
        );
        weekScheduleCache.set(mondayIso, optimisticSchedule);
        notifyCacheListeners();

        const catalog = getCachedExerciseCatalog();
        const logDetails = buildLogDetailPayloads(day.exercises, catalog);
        const dayPayload: Record<string, unknown> = {
            status: 'COMPLETED',
            workoutName,
            durationMinutes: estimatedDuration,
            planDetailId: day.planDetailId ?? null,
            isCustomized: Boolean(day.customized),
            ...(logDetails.length > 0 || day.exercises.length === 0 ? { details: logDetails } : {}),
            note: 'Hoàn thành toàn bộ bài tập theo kế hoạch (điều kiện lý tưởng)'
        };

        void (async () => {
            try {
                await this.flushPendingDaySaves(targetDate);
                const resp = await fetchBackendJson<{
                    log?: ApiWorkoutLog;
                    thisWeekWorkouts?: Record<string, { name: string; time: string }>;
                }>(
                    `/workout/by-date/${encodeURIComponent(targetDate)}`,
                    {
                        method: 'PUT',
                        body: JSON.stringify(dayPayload)
                    }
                );
                if (genAtStart !== workoutCacheGeneration) return;
                if (resp?.log) {
                    updateCachedDayFromApiLog(resp.log);
                }
                callbacks?.onServerLog?.(resp?.log, resp?.thisWeekWorkouts, targetDate);
            } catch (err) {
                if (genAtStart !== workoutCacheGeneration) return;
                if (isOfflineOrNetworkError(err)) {
                    enqueueOfflineMutation({
                        kind: 'workout.upsertDay',
                        dateStr: targetDate,
                        payload: dayPayload,
                        coalesceKey: `workout.day:${targetDate}`,
                    });
                    return;
                }
                weekScheduleCache.set(mondayIso, snapshotDays);
                notifyCacheListeners();
                const error = err instanceof Error ? err : new Error('Failed to log completed workout');
                callbacks?.onRollback?.(error);
                if (!callbacks?.onRollback) {
                    emitSyncError(error, 'Failed to log completed workout');
                }
            }
        })();

        return {
            schedule: optimisticSchedule,
            durationMinutes: estimatedDuration,
            exerciseCount: day.exercises.length,
            totalSets: getTotalSets(day.exercises),
            synced: true,
            targetDate,
            workoutName,
            exercises: day.exercises,
            planDetailId: day.planDetailId
        };
    },

    /**
     * Đổi buổi tập hoặc chuyển thành ngày nghỉ cho đúng ngày lịch đã chọn và đồng bộ ngầm (có rollback nếu API lỗi).
     */
    assignSessionToDate(
        dateStr: string,
        dayOfWeek: number,
        weekOffset: number,
        assignment: CalendarDayAssignment,
        routineId?: string,
        onError?: (err: Error) => void
    ): WeeklyScheduleDay[] {
        if (routineId && activeRoutineIdCache && routineId !== activeRoutineIdCache) {
            const matchedRoutine =
                routinesCache.find((r) => r.id === routineId) || routinesCache[0];
            return matchedRoutine
                ? this.getScheduleFromRoutine(matchedRoutine, weekOffset)
                : [];
        }

        const monday = getMondayOfWeek(weekOffset);
        const mondayIso = formatDateIso(monday);
        const baseDays = this.getWeeklySchedule(weekOffset);
        const targetDay = baseDays.find(
            (d) => (dateStr && d.date === dateStr) || d.dayOfWeek === dayOfWeek
        );
        if (!targetDay || (targetDay.completed && !targetDay.isRestDay)) {
            return baseDays;
        }

        scheduleMutationEpoch += 1;
        const resolvedDate = targetDay.date || dateStr || getDateForWeekSlot(weekOffset, dayOfWeek);
        let updatedTarget: WeeklyScheduleDay;

        if (assignment.kind === 'REST') {
            updatedTarget = {
                ...targetDay,
                planDetailId: undefined,
                dayOrder: undefined,
                planDayIndex: undefined,
                sourceRoutineId: undefined,
                title: '',
                dayType: 'REST',
                isRestDay: true,
                skipped: false,
                customized: true,
                completed: false,
                durationMinutes: 0,
                targetMuscleGroups: [],
                exercises: []
            };
        } else {
            const srcDay = assignment.routineDay;
            const clonedExercises: RoutineExercise[] = (srcDay.exercises || []).map((ex, exIdx) => ({
                ...JSON.parse(JSON.stringify(ex)),
                id: `ex-sched-${Date.now()}-${exIdx}-${Math.random().toString(36).slice(2, 5)}`,
                exerciseOrder: ex.exerciseOrder ?? exIdx + 1
            }));
            const muscles = Array.from(
                new Set(
                    (srcDay.targetMuscleGroups && srcDay.targetMuscleGroups.length > 0
                        ? srcDay.targetMuscleGroups
                        : clonedExercises.map((e) => e.targetMuscle)
                    ).filter(Boolean)
                )
            );
            updatedTarget = {
                ...targetDay,
                planDetailId: srcDay.detailId,
                dayOrder: srcDay.dayOrder ?? srcDay.dayOfWeek + 1,
                planDayIndex: srcDay.dayOfWeek,
                sourceRoutineId: assignment.sourceRoutineId,
                title: (srcDay.title || '').trim() || (assignment.displayTitle || '').trim(),
                dayType: 'WORKOUT',
                isRestDay: false,
                skipped: false,
                customized: true,
                completed: false,
                durationMinutes: srcDay.estimatedDuration || Math.max(45, clonedExercises.length * 15),
                targetMuscleGroups: muscles,
                exercises: clonedExercises
            };
        }

        const nextDays = baseDays.map((d) =>
            d.dayOfWeek === targetDay.dayOfWeek ? updatedTarget : d
        );
        weekScheduleCache.set(mondayIso, nextDays);
        notifyCacheListeners();
        scheduleDaySave(resolvedDate, mondayIso, updatedTarget, true, targetDay, onError);
        return nextDays;
    },

    /**
     * Lưu danh sách bài tập vừa chỉnh sửa của một ngày trên lịch tuần theo chế độ lạc quan.
     */
    saveDayExercisesOptimistic(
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
        callbacks?: {
            onRollback?: (err: Error) => void;
        }
    ): WeeklyScheduleDay[] {
        const resolvedDate = params.date || getDateForWeekSlot(params.weekOffset, params.dayOfWeek);
        const mondayIso = formatDateIso(getMondayOfWeek(params.weekOffset));
        const baseDays = this.getWeeklySchedule(params.weekOffset);
        if (params.routineId && activeRoutineIdCache && params.routineId !== activeRoutineIdCache) {
            return baseDays;
        }

        const existingDay = baseDays.find(
            (d) => (resolvedDate && d.date === resolvedDate) || d.dayOfWeek === params.dayOfWeek
        );
        if (existingDay && existingDay.completed && !existingDay.isRestDay) {
            return baseDays;
        }

        const genAtStart = workoutCacheGeneration;
        scheduleMutationEpoch += 1;

        const pendingTimer = pendingDaySaveTimers.get(resolvedDate);
        if (pendingTimer !== undefined) {
            window.clearTimeout(pendingTimer);
            pendingDaySaveTimers.delete(resolvedDate);
        }
        pendingDaySaveSnapshots.delete(resolvedDate);

        const normalizedExercises: RoutineExercise[] = params.exercises.map((ex, idx) => ({
            ...ex,
            exerciseOrder: idx + 1
        }));
        const targetMuscleGroups = Array.from(
            new Set(normalizedExercises.map((e) => e.targetMuscle).filter(Boolean))
        );
        const updatedDay: WeeklyScheduleDay = {
            ...(existingDay || {}),
            date: resolvedDate,
            dayOfWeek: params.dayOfWeek,
            dayLabel: existingDay?.dayLabel || params.title || '',
            title: existingDay?.title || params.title || '',
            planDetailId: existingDay?.planDetailId ?? params.planDetailId,
            dayOrder: existingDay?.dayOrder ?? params.dayOrder,
            planDayIndex: existingDay?.planDayIndex ?? params.planDayIndex,
            sourceRoutineId: existingDay?.sourceRoutineId ?? params.routineId,
            dayType: 'WORKOUT',
            isRestDay: false,
            completed: false,
            skipped: false,
            customized: true,
            durationMinutes:
                normalizedExercises.length > 0 ? Math.max(30, normalizedExercises.length * 15) : 0,
            targetMuscleGroups,
            exercises: normalizedExercises
        };

        const snapshotDays = baseDays;
        const nextDays = baseDays.map((item) =>
            (resolvedDate && item.date === resolvedDate) || item.dayOfWeek === params.dayOfWeek
                ? updatedDay
                : item
        );
        weekScheduleCache.set(mondayIso, nextDays);
        notifyCacheListeners();

        const catalog = getCachedExerciseCatalog();
        const payload = buildPendingPayloadForDay(updatedDay, catalog);

        void (async () => {
            try {
                await this.flushPendingDaySaves(resolvedDate);
                const resp = await fetchBackendJson<{ log?: ApiWorkoutLog }>(
                    `/workout/by-date/${encodeURIComponent(resolvedDate)}`,
                    {
                        method: 'PUT',
                        body: JSON.stringify(payload)
                    }
                );
                if (genAtStart !== workoutCacheGeneration) return;
                if (resp?.log) {
                    updateCachedDayFromApiLog(resp.log);
                }
            } catch (err) {
                if (genAtStart !== workoutCacheGeneration) return;
                if (isOfflineOrNetworkError(err)) {
                    enqueueOfflineMutation({
                        kind: 'workout.upsertDay',
                        dateStr: resolvedDate,
                        payload: payload as unknown as Record<string, unknown>,
                        coalesceKey: `workout.day:${resolvedDate}`,
                    });
                    return;
                }
                weekScheduleCache.set(mondayIso, snapshotDays);
                notifyCacheListeners();
                const error = err instanceof Error ? err : new Error('Failed to save workout day');
                callbacks?.onRollback?.(error);
                if (!callbacks?.onRollback) {
                    emitSyncError(error, 'Failed to save workout day');
                }
            }
        })();

        return nextDays;
    },

    // ----------------------------------------------------
    // 2. Quản Lý Kế Hoạch & Danh Mục Bài Tập (Gọi API, Lưu Bộ Nhớ Tạm)
    // ----------------------------------------------------

    hasLoadedExerciseCatalog(): boolean {
        return Boolean(exerciseCatalogCache && exerciseCatalogCache.length > 0);
    },

    getExerciseLibrary(): ExerciseItem[] {
        return getCachedExerciseCatalog();
    },

    async fetchExercisesFromApi(force: boolean = false): Promise<ExerciseItem[]> {
        if (!force && exerciseCatalogCache && exerciseCatalogCache.length > 0) {
            return exerciseCatalogCache;
        }
        if (inFlightExercises) return inFlightExercises;

        const genAtStart = workoutCacheGeneration;
        const task = (async () => {
            try {
                const resp = await fetchBackendJson<{ exercises: ApiExercise[] }>('/exercises?limit=1500');
                if (genAtStart !== workoutCacheGeneration) {
                    return getCachedExerciseCatalog();
                }
                if (!resp || !Array.isArray(resp.exercises) || resp.exercises.length === 0) {
                    return getCachedExerciseCatalog();
                }
                const mapped = resp.exercises.map(mapApiExerciseToExerciseItem);
                exerciseCatalogCache = mapped;
                notifyCacheListeners({ persistCatalog: true });
                return mapped;
            } catch (err) {
                console.warn('Failed to fetch exercises from API:', err);
                return getCachedExerciseCatalog();
            }
        })();

        inFlightExercises = task;
        task.finally(() => {
            if (inFlightExercises === task) {
                inFlightExercises = null;
            }
        }).catch(() => {});
        return task;
    },

    async fetchPlansFromApi(): Promise<{
        routines: WorkoutRoutine[];
        activeRoutineId: string | null;
    }> {
        if (!getAuthToken()) {
            return { routines: routinesCache, activeRoutineId: activeRoutineIdCache };
        }
        if (inFlightPlans) return inFlightPlans;

        const genAtStart = workoutCacheGeneration;
        const planEpochAtStart = planMutationEpoch;

        const task = (async () => {
            try {
                const todayIso = getTodayIso();
                const resp = await fetchBackendJson<{
                    plans: ApiWorkoutPlan[];
                    activePlanId?: number | null;
                }>(`/workout-plans?today=${encodeURIComponent(todayIso)}`);
                if (genAtStart !== workoutCacheGeneration || !resp || !Array.isArray(resp.plans)) {
                    return { routines: routinesCache, activeRoutineId: activeRoutineIdCache };
                }

                if (planMutationEpoch === planEpochAtStart) {
                    const catalog = getCachedExerciseCatalog();
                    const mapped = resp.plans.map((p) => mapApiPlanToRoutine(p, catalog));
                    routinesCache = mapped;

                    const activeFromResp =
                        resp.activePlanId !== undefined && resp.activePlanId !== null
                            ? String(resp.activePlanId)
                            : null;
                    const activeFromFlags = mapped.find((r) => r.isActive)?.id || null;
                    activeRoutineIdCache = activeFromResp || activeFromFlags || (mapped[0]?.id ?? null);
                    hasLoadedPlansCache = true;
                    notifyCacheListeners();
                }

                return { routines: routinesCache, activeRoutineId: activeRoutineIdCache };
            } catch (err) {
                console.warn('Failed to fetch workout plans from API:', err);
                return { routines: routinesCache, activeRoutineId: activeRoutineIdCache };
            }
        })();

        inFlightPlans = task;
        task.finally(() => {
            if (inFlightPlans === task) {
                inFlightPlans = null;
            }
        }).catch(() => {});
        return task;
    },

    /**
     * Tạo kế hoạch mới theo chế độ lạc quan và đồng bộ nền về máy chủ.
     */
    createPlanOptimistic(
        payload: WorkoutPlanUpsertPayload,
        options: { activate?: boolean; onRollback?: (err: Error) => void } = {}
    ): WorkoutRoutine {
        const genAtStart = workoutCacheGeneration;
        planMutationEpoch += 1;
        const planEpochAtCall = planMutationEpoch;

        const todayIso = getTodayIso();
        const shouldActivate =
            options.activate !== undefined ? options.activate : routinesCache.length === 0;

        const snapshotRoutines = routinesCache;
        const snapshotActiveId = activeRoutineIdCache;
        const snapshotWeeks = new Map(weekScheduleCache.entries());

        const tempPlanId = -Date.now() - Math.floor(Math.random() * 1000);
        const catalog = getCachedExerciseCatalog();
        const optimisticRoutine = buildRoutineFromPayload(tempPlanId, payload, catalog, {
            isActive: shouldActivate,
            activatedAt: shouldActivate ? todayIso : null
        });

        const baseList = shouldActivate
            ? routinesCache.map((r) => ({ ...r, isActive: false }))
            : routinesCache;
        routinesCache = [...baseList, optimisticRoutine];
        hasLoadedPlansCache = true;

        if (shouldActivate) {
            cancelAllPendingDaySaves();
            activeRoutineIdCache = optimisticRoutine.id;
            const monday = getMondayOfWeek(0);
            const mondayIso = formatDateIso(monday);
            const existingWeek0 = weekScheduleCache.get(mondayIso) || buildEmptyWeekSchedule(monday);
            const nextWeek0 = projectActiveRoutineOntoWeek(optimisticRoutine, 0, existingWeek0);
            weekScheduleCache.clear();
            weekScheduleCache.set(mondayIso, nextWeek0);
            scheduleMutationEpoch += 1;
        }
        notifyCacheListeners();

        void enqueuePlanMutation(async () => {
            try {
                const apiResp = await fetchBackendJson<{ plan: ApiWorkoutPlan }>('/workout-plans', {
                    method: 'POST',
                    body: JSON.stringify({
                        ...payload,
                        activate: shouldActivate,
                        today: todayIso
                    })
                });
                if (genAtStart !== workoutCacheGeneration) return;

                if (apiResp?.plan) {
                    tempPlanIdMap.set(tempPlanId, apiResp.plan.id);
                    const realRoutine = mapApiPlanToRoutine(apiResp.plan, getCachedExerciseCatalog());
                    if (planMutationEpoch === planEpochAtCall) {
                        routinesCache = routinesCache.map((r) =>
                            r.id === optimisticRoutine.id ? realRoutine : r
                        );
                        if (activeRoutineIdCache === optimisticRoutine.id) {
                            activeRoutineIdCache = realRoutine.id;
                        }
                        notifyCacheListeners();
                        await this.fetchPlansFromApi();
                        if (shouldActivate) {
                            await this.fetchWeekSchedule(0);
                        }
                    } else {
                        // Có chỉnh sửa mới hơn -> chỉ thay temp ID thành ID thật từ server
                        routinesCache = routinesCache.map((r) =>
                            r.planId === tempPlanId
                                ? { ...r, id: String(realRoutine.planId), planId: realRoutine.planId }
                                : r
                        );
                        if (activeRoutineIdCache === String(tempPlanId)) {
                            activeRoutineIdCache = String(realRoutine.planId);
                        }
                        notifyCacheListeners();
                    }
                }
            } catch (err) {
                if (genAtStart !== workoutCacheGeneration) return;
                routinesCache = snapshotRoutines;
                activeRoutineIdCache = snapshotActiveId;
                weekScheduleCache.clear();
                for (const [k, v] of snapshotWeeks.entries()) {
                    weekScheduleCache.set(k, v);
                }
                notifyCacheListeners();
                const error = err instanceof Error ? err : new Error('Failed to create workout plan');
                options.onRollback?.(error);
                if (!options.onRollback) {
                    emitSyncError(error, 'Failed to create workout plan');
                }
            }
        });

        return optimisticRoutine;
    },

    /**
     * Cập nhật kế hoạch tập theo chế độ lạc quan và đồng bộ nền về máy chủ.
     */
    updatePlanOptimistic(
        routine: WorkoutRoutine,
        payload: WorkoutPlanUpsertPayload,
        callbacks?: { onRollback?: (err: Error) => void }
    ): WorkoutRoutine {
        const genAtStart = workoutCacheGeneration;
        planMutationEpoch += 1;
        const planEpochAtCall = planMutationEpoch;

        const todayIso = getTodayIso();
        const snapshotRoutines = routinesCache;
        const snapshotActiveId = activeRoutineIdCache;
        const snapshotWeeks = new Map(weekScheduleCache.entries());

        const tempId = routine.planId ?? -Date.now();
        const catalog = getCachedExerciseCatalog();
        const isActive = routine.id === activeRoutineIdCache || Boolean(routine.isActive);
        const updatedRoutine = buildRoutineFromPayload(tempId, payload, catalog, {
            isActive,
            activatedAt: routine.activatedAt ?? (isActive ? todayIso : null),
            priority: routine.priority
        });
        const optimisticResult: WorkoutRoutine = {
            ...updatedRoutine,
            id: routine.id,
            planId: routine.planId
        };

        routinesCache = routinesCache.map((r) =>
            r.id === routine.id ? optimisticResult : r
        );

        if (isActive) {
            cancelAllPendingDaySaves();
            const monday = getMondayOfWeek(0);
            const mondayIso = formatDateIso(monday);
            const existingWeek0 = weekScheduleCache.get(mondayIso) || buildEmptyWeekSchedule(monday);
            const nextWeek0 = projectActiveRoutineOntoWeek(optimisticResult, 0, existingWeek0);
            weekScheduleCache.clear();
            weekScheduleCache.set(mondayIso, nextWeek0);
            scheduleMutationEpoch += 1;
        }
        notifyCacheListeners();

        const originalPlanId = routine.planId;
        void enqueuePlanMutation(async () => {
            try {
                const resolvedPlanId = resolveServerPlanId(originalPlanId);
                const path = resolvedPlanId !== undefined ? `/workout-plans/${resolvedPlanId}` : '/workout-plans';
                const method = resolvedPlanId !== undefined ? 'PUT' : 'POST';

                const apiResp = await fetchBackendJson<{ plan: ApiWorkoutPlan }>(path, {
                    method,
                    body: JSON.stringify({
                        ...payload,
                        today: todayIso
                    })
                });
                if (genAtStart !== workoutCacheGeneration) return;
                if (apiResp?.plan && originalPlanId !== undefined && originalPlanId < 0) {
                    tempPlanIdMap.set(originalPlanId, apiResp.plan.id);
                }
                if (planMutationEpoch === planEpochAtCall) {
                    await this.fetchPlansFromApi();
                    if (isActive) {
                        await this.fetchWeekSchedule(0);
                    }
                }
            } catch (err) {
                if (genAtStart !== workoutCacheGeneration) return;
                routinesCache = snapshotRoutines;
                activeRoutineIdCache = snapshotActiveId;
                weekScheduleCache.clear();
                for (const [k, v] of snapshotWeeks.entries()) {
                    weekScheduleCache.set(k, v);
                }
                notifyCacheListeners();
                const error = err instanceof Error ? err : new Error('Failed to update workout plan');
                callbacks?.onRollback?.(error);
                if (!callbacks?.onRollback) {
                    emitSyncError(error, 'Failed to update workout plan');
                }
            }
        });

        return optimisticResult;
    },

    /**
     * Xóa kế hoạch tập theo chế độ lạc quan và đồng bộ nền về máy chủ.
     */
    deletePlanOptimistic(
        routine: WorkoutRoutine,
        callbacks?: { onRollback?: (err: Error) => void }
    ): WorkoutRoutine[] {
        const genAtStart = workoutCacheGeneration;
        planMutationEpoch += 1;
        const planEpochAtCall = planMutationEpoch;

        const todayIso = getTodayIso();
        const snapshotRoutines = routinesCache;
        const snapshotActiveId = activeRoutineIdCache;
        const snapshotWeeks = new Map(weekScheduleCache.entries());

        const remaining = routinesCache.filter((r) => r.id !== routine.id);
        const deletedWasActive = routine.id === activeRoutineIdCache || Boolean(routine.isActive);

        if (deletedWasActive && remaining.length > 0) {
            const promoted = { ...remaining[0], isActive: true, activatedAt: remaining[0].activatedAt || todayIso };
            routinesCache = remaining.map((r, idx) => (idx === 0 ? promoted : r));
            activeRoutineIdCache = promoted.id;
            const monday = getMondayOfWeek(0);
            const mondayIso = formatDateIso(monday);
            const existingWeek0 = weekScheduleCache.get(mondayIso) || buildEmptyWeekSchedule(monday);
            weekScheduleCache.clear();
            weekScheduleCache.set(mondayIso, projectActiveRoutineOntoWeek(promoted, 0, existingWeek0));
            scheduleMutationEpoch += 1;
        } else {
            routinesCache = remaining;
            if (deletedWasActive) {
                activeRoutineIdCache = null;
                weekScheduleCache.clear();
                scheduleMutationEpoch += 1;
            }
        }
        cancelAllPendingDaySaves();
        notifyCacheListeners();

        const targetPlanId = routine.planId;
        void enqueuePlanMutation(async () => {
            try {
                const resolvedPlanId = resolveServerPlanId(targetPlanId);
                if (resolvedPlanId !== undefined) {
                    await fetchBackendJson(
                        `/workout-plans/${resolvedPlanId}?today=${encodeURIComponent(todayIso)}`,
                        { method: 'DELETE' }
                    );
                }
                if (genAtStart !== workoutCacheGeneration) return;
                if (planMutationEpoch === planEpochAtCall) {
                    await this.fetchPlansFromApi();
                    if (deletedWasActive) {
                        await this.fetchWeekSchedule(0);
                    }
                }
            } catch (err) {
                if (genAtStart !== workoutCacheGeneration) return;
                routinesCache = snapshotRoutines;
                activeRoutineIdCache = snapshotActiveId;
                weekScheduleCache.clear();
                for (const [k, v] of snapshotWeeks.entries()) {
                    weekScheduleCache.set(k, v);
                }
                notifyCacheListeners();
                const error = err instanceof Error ? err : new Error('Failed to delete workout plan');
                callbacks?.onRollback?.(error);
                if (!callbacks?.onRollback) {
                    emitSyncError(error, 'Failed to delete workout plan');
                }
            }
        });

        return routinesCache;
    },

    duplicatePlanOptimistic(
        routine: WorkoutRoutine,
        copySuffix: string = '(Copy)',
        callbacks?: { onRollback?: (err: Error) => void }
    ): WorkoutRoutine {
        const basePayload = routineToUpsertPayload(routine, getCachedExerciseCatalog());
        const clonedPayload: WorkoutPlanUpsertPayload = {
            ...basePayload,
            name: `${routine.name} ${copySuffix}`.trim(),
            priority: undefined,
            details: basePayload.details.map((d) => ({
                dayOrder: d.dayOrder,
                title: d.title,
                dayType: d.dayType,
                exercises: d.exercises.map((ex) => ({
                    ...(ex.exerciseId !== undefined ? { exerciseId: ex.exerciseId } : {}),
                    ...(ex.slug ? { slug: ex.slug } : {}),
                    exerciseOrder: ex.exerciseOrder,
                    sets: ex.sets,
                    reps: ex.reps,
                    weightKg: ex.weightKg,
                    restSeconds: normalizeRestSeconds(ex.restSeconds)
                }))
            }))
        };
        return this.createPlanOptimistic(clonedPayload, {
            activate: false,
            onRollback: callbacks?.onRollback
        });
    },

    saveCurrentWeekAsPlanOptimistic(
        planName: string,
        weekOffset: number = 0,
        callbacks?: { onRollback?: (err: Error) => void }
    ): WorkoutRoutine {
        const days = this.getWeeklySchedule(weekOffset);
        const catalog = getCachedExerciseCatalog();
        const details: WorkoutPlanDetailInput[] = days.map((d, idx) => {
            const dayType = inferDayType(d.title, d.isRestDay, d.dayType);
            return {
                dayOrder: idx + 1,
                title: (d.title || '').trim(),
                dayType,
                exercises:
                    dayType === 'REST'
                        ? []
                        : (d.exercises || []).map((ex, exIdx) => {
                              const matched = resolveCatalogExercise(
                                  {
                                      dbExerciseId: ex.dbExerciseId,
                                      exerciseId: ex.exerciseId,
                                      slug: ex.slug,
                                      name: ex.name
                                  },
                                  catalog
                              );
                              const resolvedDbId = ex.dbExerciseId ?? matched?.dbId;
                              const resolvedSlug = ex.slug || matched?.slug;
                              return {
                                  ...(resolvedDbId !== undefined ? { exerciseId: resolvedDbId } : {}),
                                  ...(resolvedSlug ? { slug: resolvedSlug } : {}),
                                  exerciseOrder: ex.exerciseOrder ?? exIdx + 1,
                                  sets: Math.max(1, Math.round(Number(ex.sets) || 4)),
                                  reps: String(ex.reps || '10').trim() || '10',
                                  weightKg: Math.max(0, Number(ex.weightKg) || 0),
                                  restSeconds: normalizeRestSeconds(ex.restSeconds)
                              };
                          })
            };
        });

        const payload = buildPlanUpsertPayload({
            name: planName.trim() || 'Weekly Plan',
            details
        });
        return this.createPlanOptimistic(payload, {
            activate: true,
            onRollback: callbacks?.onRollback
        });
    },

    getActiveRoutineId(): string | null {
        return activeRoutineIdCache;
    },

    /**
     * Hoàn tất buổi tập từ WorkoutSession theo chế độ lạc quan, cập nhật lịch tuần ngay và gửi API nền.
     */
    completeWorkoutSessionOptimistic(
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
        callbacks?: {
            onServerLog?: (log: ApiWorkoutLog | undefined, thisWeekWorkouts?: Record<string, { name: string; time: string }>) => void;
            onRollback?: (err: Error) => void;
        }
    ): { schedule: WeeklyScheduleDay[]; durationMinutes: number } {
        const genAtStart = workoutCacheGeneration;
        scheduleMutationEpoch += 1;

        const durationMinutes = Math.max(1, Math.round(params.durationMinutes || 1));
        const targetDate = params.workoutDate || getTodayIso();
        const cycleDayIdx = params.planDayIndex ?? params.dayOfWeek;
        const workoutName = params.workoutName || `Day ${cycleDayIdx + 1}`;
        const mondayIso = getWeekMondayIsoForDate(targetDate) || formatDateIso(getMondayOfWeek(0));
        const snapshotDays = weekScheduleCache.get(mondayIso);

        if (snapshotDays) {
            const optimisticDays = snapshotDays.map((item) => {
                const match = targetDate
                    ? item.date === targetDate
                    : item.dayOfWeek === params.dayOfWeek;
                if (!match) return item;
                return {
                    ...item,
                    isRestDay: false,
                    dayType: 'WORKOUT' as const,
                    title: workoutName,
                    completed: true,
                    skipped: false,
                    durationMinutes,
                    loggedAt: new Date().toISOString(),
                    exercises: params.exercises,
                    targetMuscleGroups: Array.from(
                        new Set(params.exercises.map((e) => e.targetMuscle).filter(Boolean))
                    )
                };
            });
            weekScheduleCache.set(mondayIso, optimisticDays);
            notifyCacheListeners();
        }

        const catalog = getCachedExerciseCatalog();
        const logDetails = buildLogDetailPayloads(params.exercises, catalog);
        const shouldSendDetails = logDetails.length > 0 || params.exercises.length === 0;
        const sessionPayload: Record<string, unknown> = {
            status: 'COMPLETED',
            workoutName,
            durationMinutes,
            planDetailId: params.planDetailId ?? null,
            ...(shouldSendDetails ? { details: logDetails } : {}),
            note:
                params.notes ||
                `Hoàn thành buổi tập (${getTotalSets(params.exercises)} hiệp · ${durationMinutes} phút)`
        };

        void (async () => {
            try {
                await this.flushPendingDaySaves(targetDate);
                const resp = await fetchBackendJson<{
                    log?: ApiWorkoutLog;
                    thisWeekWorkouts?: Record<string, { name: string; time: string }>;
                }>(
                    `/workout/by-date/${encodeURIComponent(targetDate)}`,
                    {
                        method: 'PUT',
                        body: JSON.stringify(sessionPayload)
                    }
                );
                if (genAtStart !== workoutCacheGeneration) return;
                if (resp?.log) {
                    updateCachedDayFromApiLog(resp.log);
                }
                callbacks?.onServerLog?.(resp?.log, resp?.thisWeekWorkouts);
            } catch (err) {
                if (genAtStart !== workoutCacheGeneration) return;
                if (isOfflineOrNetworkError(err)) {
                    enqueueOfflineMutation({
                        kind: 'workout.upsertDay',
                        dateStr: targetDate,
                        payload: sessionPayload,
                        coalesceKey: `workout.day:${targetDate}`,
                    });
                    return;
                }
                if (snapshotDays) {
                    weekScheduleCache.set(mondayIso, snapshotDays);
                    notifyCacheListeners();
                }
                const error = err instanceof Error ? err : new Error('Failed to finish workout session');
                callbacks?.onRollback?.(error);
                if (!callbacks?.onRollback) {
                    emitSyncError(error, 'Failed to finish workout session');
                }
            }
        })();

        return { schedule: this.getWeeklySchedule(0), durationMinutes };
    },

    applySessionExercisesToPlanOptimistic(
        routineId: string,
        planDayIndex: number,
        exercises: RoutineExercise[],
        planDetailId?: number,
        callbacks?: { onRollback?: (err: Error) => void }
    ): WorkoutRoutine | null {
        const routine = routinesCache.find((r) => r.id === routineId);
        if (!routine) return null;

        const catalog = getCachedExerciseCatalog();
        const basePayload = routineToUpsertPayload(routine, catalog);
        const hasMatchedDetailId =
            planDetailId !== undefined &&
            basePayload.details.some((d) => d.id === planDetailId);

        const nextDetails: WorkoutPlanDetailInput[] = basePayload.details.map((day, idx) => {
            const isTargetDay = hasMatchedDetailId ? day.id === planDetailId : idx === planDayIndex;
            if (!isTargetDay) {
                return day;
            }
            return {
                ...day,
                dayType: 'WORKOUT',
                exercises: exercises.map((ex, exIdx) => {
                    const matched = resolveCatalogExercise(
                        {
                            dbExerciseId: ex.dbExerciseId,
                            exerciseId: ex.exerciseId,
                            slug: ex.slug,
                            name: ex.name
                        },
                        catalog
                    );
                    const resolvedDbId = ex.dbExerciseId ?? matched?.dbId;
                    const resolvedSlug = ex.slug || matched?.slug || ex.exerciseId;
                    return {
                        ...(resolvedDbId !== undefined ? { exerciseId: resolvedDbId } : {}),
                        ...(resolvedSlug ? { slug: resolvedSlug } : {}),
                        exerciseOrder: exIdx + 1,
                        sets: Math.max(1, Math.round(Number(ex.sets) || 4)),
                        reps: String(ex.reps || '10').trim() || '10',
                        weightKg: Math.max(0, Number(ex.weightKg) || 0),
                        restSeconds: normalizeRestSeconds(ex.restSeconds)
                    };
                })
            };
        });

        const updatedPayload = buildPlanUpsertPayload({
            name: basePayload.name,
            priority: basePayload.priority,
            details: nextDetails
        });

        return this.updatePlanOptimistic(routine, updatedPayload, callbacks);
    },

    // ----------------------------------------------------
    // 3. Phân Tích Nhóm Cơ & Nhận Diện Cơ Yếu (Lưu Bộ Nhớ Tạm)
    // ----------------------------------------------------

    getMuscleAnalysis(
        weekSchedule?: WeeklyScheduleDay[],
        completedWorkouts?: ApiWorkoutLog[]
    ): MuscleStatusData[] {
        const schedule = weekSchedule || this.getWeeklySchedule(0);
        return computeMuscleAnalysis(
            schedule,
            DEFAULT_MUSCLE_METRICS,
            getCachedExerciseCatalog(),
            completedWorkouts || []
        );
    },

    applyRemoteWorkoutSync(snapshot: {
        routines: WorkoutRoutine[];
        activeRoutineId: string | null;
        schedulesByWeek: Record<string, WeeklyScheduleDay[]>;
        hasLoadedPlans: boolean;
    }): void {
        routinesCache = Array.isArray(snapshot.routines) ? snapshot.routines : [];
        activeRoutineIdCache = snapshot.activeRoutineId ?? null;
        hasLoadedPlansCache = Boolean(snapshot.hasLoadedPlans);
        weekScheduleCache.clear();
        for (const [k, v] of Object.entries(snapshot.schedulesByWeek || {})) {
            if (Array.isArray(v)) {
                weekScheduleCache.set(k, v);
            }
        }
        notifyCacheListeners();
    },

    clearClientCache(): void {
        workoutCacheGeneration += 1;
        planMutationEpoch = 0;
        scheduleMutationEpoch = 0;
        inFlightExercises = null;
        inFlightPlans = null;
        inFlightWeekFetches.clear();
        tempPlanIdMap.clear();
        cancelAllPendingDaySaves();
        exerciseCatalogCache = null;
        routinesCache = [];
        activeRoutineIdCache = null;
        hasLoadedPlansCache = false;
        weekScheduleCache.clear();
        purgeLegacyWorkoutStorage();
        clearWorkoutDataFromStorage();
        notifyCacheListeners();
    }
};

registerOfflineQueueAdapters({
    onWorkoutDaySynced: (log) => {
        if (log) {
            updateCachedDayFromApiLog(log);
        }
    },
});
