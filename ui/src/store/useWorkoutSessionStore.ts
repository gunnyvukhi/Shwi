import { create } from 'zustand';
import type {
    ExerciseItem,
    MuscleKey,
    RoutineExercise,
    WeeklyScheduleDay
} from '../types/workout';
import { DEFAULT_REST_SECONDS } from '../services/workoutService';

export type WorkoutSessionPhase = 'preview' | 'active' | 'completed';

export interface SessionSetEntry {
    id: string;
    setNumber: number;
    reps: string;
    weightKg: number;
    completed: boolean;
    completedAt?: string;
}

export interface SessionExerciseItem {
    id: string;
    detailExId?: number;
    dbExerciseId?: number;
    slug?: string;
    exerciseOrder: number;
    exerciseId: string;
    name: string;
    nameVi?: string;
    targetMuscle: MuscleKey;
    restSeconds: number;
    sets: SessionSetEntry[];
}

export interface RestTimerState {
    isRunning: boolean;
    endAt: number | null;
    totalSeconds: number;
    exerciseName?: string;
    exerciseNameVi?: string;
}

export interface ActiveWorkoutSession {
    sessionId: string;
    phase: WorkoutSessionPhase;
    routineId: string;
    routineName: string;
    planDetailId?: number;
    dayOfWeek: number;
    dayOrder?: number;
    dayTitle: string;
    date: string;
    startedAt: number | null;
    finishedAt: number | null;
    exercises: SessionExerciseItem[];
    restTimer: RestTimerState;
    savedLogId?: number | null;
    planSynced?: boolean;
}

const SESSION_STORAGE_KEY = 'shwi_active_workout_session_v1';

function clampRestSeconds(value: unknown): number {
    if (value === null || value === undefined || value === '') return DEFAULT_REST_SECONDS;
    const parsed = Math.round(Number(value));
    if (Number.isNaN(parsed)) return DEFAULT_REST_SECONDS;
    return Math.min(600, Math.max(0, parsed));
}

function makeSetId(prefix: string): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function routineExerciseToSessionItem(
    ex: RoutineExercise,
    idx: number
): SessionExerciseItem {
    const setsCount = Math.min(20, Math.max(1, Math.round(Number(ex.sets) || 4)));
    const defaultReps = String(ex.reps || '10').trim() || '10';
    const defaultWeight = Math.max(0, Number(ex.weightKg) || 0);
    const restSeconds = clampRestSeconds(ex.restSeconds);

    return {
        id: ex.id || `session-ex-${idx}-${Date.now()}`,
        detailExId: ex.detailExId,
        dbExerciseId: ex.dbExerciseId,
        slug: ex.slug,
        exerciseOrder: ex.exerciseOrder || idx + 1,
        exerciseId: ex.exerciseId,
        name: ex.name,
        nameVi: ex.nameVi,
        targetMuscle: ex.targetMuscle,
        restSeconds,
        sets: Array.from({ length: setsCount }, (_, sIdx) => ({
            id: makeSetId(`set-${idx}-${sIdx}`),
            setNumber: sIdx + 1,
            reps: defaultReps,
            weightKg: defaultWeight,
            completed: false
        }))
    };
}

function summarizeReps(sets: SessionSetEntry[]): string {
    if (sets.length === 0) return '10';
    const values = sets.map((s) => String(s.reps || '10').trim() || '10');
    if (values.every((v) => v === values[0])) {
        return values[0];
    }
    const nums = values.map((v) => Number(v));
    if (nums.every((n) => Number.isFinite(n) && n > 0)) {
        const min = Math.min(...nums);
        const max = Math.max(...nums);
        return min === max ? String(min) : `${min}-${max}`;
    }
    return values[0];
}

export function summarizeSessionExercises(
    exercises: SessionExerciseItem[]
): RoutineExercise[] {
    return exercises
        .filter((ex) => ex.sets.length > 0)
        .map((ex, idx) => {
            const completedSets = ex.sets.filter((s) => s.completed);
            const effectiveSets = completedSets.length > 0 ? completedSets : ex.sets;
            const maxWeight = Math.max(
                0,
                ...effectiveSets.map((s) => Math.max(0, Number(s.weightKg) || 0))
            );
            return {
                id: ex.id,
                detailExId: ex.detailExId,
                dbExerciseId: ex.dbExerciseId,
                slug: ex.slug,
                exerciseOrder: idx + 1,
                exerciseId: ex.exerciseId,
                name: ex.name,
                nameVi: ex.nameVi,
                targetMuscle: ex.targetMuscle,
                sets: effectiveSets.length,
                reps: summarizeReps(effectiveSets),
                weightKg: maxWeight,
                restSeconds: clampRestSeconds(ex.restSeconds)
            };
        });
}

function loadInitialSession(): ActiveWorkoutSession | null {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
        const raw = localStorage.getItem(SESSION_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as ActiveWorkoutSession | null;
        if (
            parsed &&
            typeof parsed === 'object' &&
            typeof parsed.sessionId === 'string' &&
            Array.isArray(parsed.exercises)
        ) {
            return parsed;
        }
        return null;
    } catch {
        return null;
    }
}

function persistSession(session: ActiveWorkoutSession | null): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
        if (!session) {
            localStorage.removeItem(SESSION_STORAGE_KEY);
        } else {
            localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
        }
    } catch (err) {
        console.warn('Failed to persist active workout session:', err);
    }
}

interface WorkoutSessionStore {
    session: ActiveWorkoutSession | null;
    startPreviewFromDay: (params: {
        routineId: string;
        routineName: string;
        day: WeeklyScheduleDay;
        dayTitle: string;
    }) => void;
    beginActiveSession: () => void;
    updatePreviewExercise: (
        exId: string,
        patch: {
            setsCount?: number;
            reps?: string;
            weightKg?: number;
            restSeconds?: number;
        }
    ) => void;
    updateExerciseRestSeconds: (exId: string, restSeconds: number) => void;
    updateSetField: (
        exId: string,
        setId: string,
        patch: { reps?: string; weightKg?: number }
    ) => void;
    toggleSetComplete: (exId: string, setId: string) => void;
    addSetToExercise: (exId: string) => void;
    removeSetFromExercise: (exId: string, setId: string) => void;
    addExerciseToSession: (template: ExerciseItem) => void;
    removeExerciseFromSession: (exId: string) => void;
    startRestTimer: (seconds: number, exerciseName?: string, exerciseNameVi?: string) => void;
    adjustRestTimer: (deltaSeconds: number) => void;
    clearRestTimer: () => void;
    markSessionCompleted: (savedLogId?: number | null) => void;
    markPlanSynced: () => void;
    clearSession: () => void;
}

export const useWorkoutSessionStore = create<WorkoutSessionStore>((set) => ({
    session: loadInitialSession(),

    startPreviewFromDay: ({ routineId, routineName, day, dayTitle }) => {
        const exercises = (day.exercises || []).map((ex, idx) =>
            routineExerciseToSessionItem(ex, idx)
        );
        const next: ActiveWorkoutSession = {
            sessionId: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            phase: 'preview',
            routineId,
            routineName,
            planDetailId: day.planDetailId,
            dayOfWeek: day.dayOfWeek,
            dayOrder: day.dayOrder,
            dayTitle,
            date: day.date || '',
            startedAt: null,
            finishedAt: null,
            exercises,
            restTimer: { isRunning: false, endAt: null, totalSeconds: 0 },
            savedLogId: null,
            planSynced: false
        };
        persistSession(next);
        set({ session: next });
    },

    beginActiveSession: () => {
        set((state) => {
            if (!state.session) return state;
            const next: ActiveWorkoutSession = {
                ...state.session,
                phase: 'active',
                startedAt: state.session.startedAt ?? Date.now(),
                finishedAt: null,
                restTimer: { isRunning: false, endAt: null, totalSeconds: 0 }
            };
            persistSession(next);
            return { session: next };
        });
    },

    updatePreviewExercise: (exId, patch) => {
        set((state) => {
            if (!state.session) return state;
            const exercises = state.session.exercises.map((ex) => {
                if (ex.id !== exId) return ex;
                let nextSets = [...ex.sets];

                if (patch.setsCount !== undefined) {
                    const targetCount = Math.min(20, Math.max(1, Math.round(patch.setsCount) || 1));
                    if (targetCount < nextSets.length) {
                        nextSets = nextSets.slice(0, targetCount);
                    } else if (targetCount > nextSets.length) {
                        const templateSet = nextSets[nextSets.length - 1] || {
                            reps: '10',
                            weightKg: 0
                        };
                        while (nextSets.length < targetCount) {
                            nextSets.push({
                                id: makeSetId('set'),
                                setNumber: nextSets.length + 1,
                                reps: templateSet.reps,
                                weightKg: templateSet.weightKg,
                                completed: false
                            });
                        }
                    }
                }

                if (patch.reps !== undefined || patch.weightKg !== undefined) {
                    nextSets = nextSets.map((s) => ({
                        ...s,
                        ...(patch.reps !== undefined ? { reps: patch.reps } : {}),
                        ...(patch.weightKg !== undefined
                            ? { weightKg: Math.max(0, Number(patch.weightKg) || 0) }
                            : {})
                    }));
                }

                nextSets = nextSets.map((s, idx) => ({ ...s, setNumber: idx + 1 }));

                return {
                    ...ex,
                    restSeconds:
                        patch.restSeconds !== undefined
                            ? clampRestSeconds(patch.restSeconds)
                            : ex.restSeconds,
                    sets: nextSets
                };
            });

            const next: ActiveWorkoutSession = { ...state.session, exercises };
            persistSession(next);
            return { session: next };
        });
    },

    updateExerciseRestSeconds: (exId, restSeconds) => {
        set((state) => {
            if (!state.session) return state;
            const clamped = clampRestSeconds(restSeconds);
            const exercises = state.session.exercises.map((ex) =>
                ex.id === exId ? { ...ex, restSeconds: clamped } : ex
            );
            const next: ActiveWorkoutSession = { ...state.session, exercises };
            persistSession(next);
            return { session: next };
        });
    },

    updateSetField: (exId, setId, patch) => {
        set((state) => {
            if (!state.session) return state;
            const exercises = state.session.exercises.map((ex) => {
                if (ex.id !== exId) return ex;
                return {
                    ...ex,
                    sets: ex.sets.map((s) =>
                        s.id === setId
                            ? {
                                  ...s,
                                  ...(patch.reps !== undefined ? { reps: patch.reps } : {}),
                                  ...(patch.weightKg !== undefined
                                      ? { weightKg: Math.max(0, Number(patch.weightKg) || 0) }
                                      : {})
                              }
                            : s
                    )
                };
            });
            const next: ActiveWorkoutSession = { ...state.session, exercises };
            persistSession(next);
            return { session: next };
        });
    },

    toggleSetComplete: (exId, setId) => {
        set((state) => {
            if (!state.session) return state;
            let triggeredRest: RestTimerState | null = null;

            const exercises = state.session.exercises.map((ex) => {
                if (ex.id !== exId) return ex;
                const sets = ex.sets.map((s) => {
                    if (s.id !== setId) return s;
                    const nextCompleted = !s.completed;
                    if (nextCompleted && ex.restSeconds > 0) {
                        triggeredRest = {
                            isRunning: true,
                            endAt: Date.now() + ex.restSeconds * 1000,
                            totalSeconds: ex.restSeconds,
                            exerciseName: ex.name,
                            exerciseNameVi: ex.nameVi
                        };
                    }
                    return {
                        ...s,
                        completed: nextCompleted,
                        completedAt: nextCompleted ? new Date().toISOString() : undefined
                    };
                });
                return { ...ex, sets };
            });

            const next: ActiveWorkoutSession = {
                ...state.session,
                exercises,
                restTimer: triggeredRest || state.session.restTimer
            };
            persistSession(next);
            return { session: next };
        });
    },

    addSetToExercise: (exId) => {
        set((state) => {
            if (!state.session) return state;
            const exercises = state.session.exercises.map((ex) => {
                if (ex.id !== exId || ex.sets.length >= 20) return ex;
                const last = ex.sets[ex.sets.length - 1];
                const nextSet: SessionSetEntry = {
                    id: makeSetId('set'),
                    setNumber: ex.sets.length + 1,
                    reps: last?.reps || '10',
                    weightKg: last?.weightKg ?? 0,
                    completed: false
                };
                return { ...ex, sets: [...ex.sets, nextSet] };
            });
            const next: ActiveWorkoutSession = { ...state.session, exercises };
            persistSession(next);
            return { session: next };
        });
    },

    removeSetFromExercise: (exId, setId) => {
        set((state) => {
            if (!state.session) return state;
            const exercises = state.session.exercises.map((ex) => {
                if (ex.id !== exId || ex.sets.length <= 1) return ex;
                const remaining = ex.sets
                    .filter((s) => s.id !== setId)
                    .map((s, idx) => ({ ...s, setNumber: idx + 1 }));
                return { ...ex, sets: remaining };
            });
            const next: ActiveWorkoutSession = { ...state.session, exercises };
            persistSession(next);
            return { session: next };
        });
    },

    addExerciseToSession: (template) => {
        set((state) => {
            if (!state.session) return state;
            const setsCount = Math.min(20, Math.max(1, template.defaultSets || 4));
            const newItem: SessionExerciseItem = {
                id: `session-ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                dbExerciseId: template.dbId,
                slug: template.slug || template.id,
                exerciseOrder: state.session.exercises.length + 1,
                exerciseId: template.id,
                name: template.name,
                nameVi: template.nameVi,
                targetMuscle: template.targetMuscle,
                restSeconds: DEFAULT_REST_SECONDS,
                sets: Array.from({ length: setsCount }, (_, idx) => ({
                    id: makeSetId(`set-add-${idx}`),
                    setNumber: idx + 1,
                    reps: template.defaultReps || '10',
                    weightKg: 0,
                    completed: false
                }))
            };
            const next: ActiveWorkoutSession = {
                ...state.session,
                exercises: [...state.session.exercises, newItem]
            };
            persistSession(next);
            return { session: next };
        });
    },

    removeExerciseFromSession: (exId) => {
        set((state) => {
            if (!state.session) return state;
            const remaining = state.session.exercises
                .filter((ex) => ex.id !== exId)
                .map((ex, idx) => ({ ...ex, exerciseOrder: idx + 1 }));
            const next: ActiveWorkoutSession = { ...state.session, exercises: remaining };
            persistSession(next);
            return { session: next };
        });
    },

    startRestTimer: (seconds, exerciseName, exerciseNameVi) => {
        set((state) => {
            if (!state.session) return state;
            const total = clampRestSeconds(seconds);
            if (total <= 0) {
                const cleared: ActiveWorkoutSession = {
                    ...state.session,
                    restTimer: { isRunning: false, endAt: null, totalSeconds: 0 }
                };
                persistSession(cleared);
                return { session: cleared };
            }
            const next: ActiveWorkoutSession = {
                ...state.session,
                restTimer: {
                    isRunning: true,
                    endAt: Date.now() + total * 1000,
                    totalSeconds: total,
                    exerciseName,
                    exerciseNameVi
                }
            };
            persistSession(next);
            return { session: next };
        });
    },

    adjustRestTimer: (deltaSeconds) => {
        set((state) => {
            if (!state.session || !state.session.restTimer.isRunning || !state.session.restTimer.endAt) {
                return state;
            }
            const currentRemainingMs = Math.max(0, state.session.restTimer.endAt - Date.now());
            const nextRemainingMs = currentRemainingMs + deltaSeconds * 1000;
            if (nextRemainingMs <= 0) {
                const cleared: ActiveWorkoutSession = {
                    ...state.session,
                    restTimer: { isRunning: false, endAt: null, totalSeconds: 0 }
                };
                persistSession(cleared);
                return { session: cleared };
            }
            const nextTotal = Math.max(
                state.session.restTimer.totalSeconds,
                Math.ceil(nextRemainingMs / 1000)
            );
            const next: ActiveWorkoutSession = {
                ...state.session,
                restTimer: {
                    ...state.session.restTimer,
                    endAt: Date.now() + nextRemainingMs,
                    totalSeconds: nextTotal
                }
            };
            persistSession(next);
            return { session: next };
        });
    },

    clearRestTimer: () => {
        set((state) => {
            if (!state.session) return state;
            const next: ActiveWorkoutSession = {
                ...state.session,
                restTimer: { isRunning: false, endAt: null, totalSeconds: 0 }
            };
            persistSession(next);
            return { session: next };
        });
    },

    markSessionCompleted: (savedLogId = null) => {
        set((state) => {
            if (!state.session) return state;
            const next: ActiveWorkoutSession = {
                ...state.session,
                phase: 'completed',
                finishedAt: Date.now(),
                restTimer: { isRunning: false, endAt: null, totalSeconds: 0 },
                savedLogId
            };
            persistSession(next);
            return { session: next };
        });
    },

    markPlanSynced: () => {
        set((state) => {
            if (!state.session) return state;
            const next: ActiveWorkoutSession = { ...state.session, planSynced: true };
            persistSession(next);
            return { session: next };
        });
    },

    clearSession: () => {
        persistSession(null);
        set({ session: null });
    }
}));
