import { create } from 'zustand';
import { registerStoreReset } from './resetRegistry';
import { getAuthToken } from '../services/apiClient';
import { getCurrentAuthUserId } from '../utils/workoutStorage';
import type {
    ExerciseItem,
    SessionExerciseItem,
    SessionSetEntry,
    WeeklyScheduleDay
} from '../types/workout';
import {
    createAddedRoutineExercise,
    makeSessionItemId,
    normalizeRestSeconds,
    routineExerciseToSessionItem
} from '../utils/workoutUtils';

export type { SessionExerciseItem, SessionSetEntry } from '../types/workout';

export type WorkoutSessionPhase = 'active' | 'completed';

export const MAX_SETS_PER_EXERCISE = 20;

export interface RestTimerState {
    isRunning: boolean;
    endAt: number | null;
    totalSeconds: number;
    exerciseName?: string;
    exerciseNameVi?: string;
}

export interface WorkoutPreviewDraft {
    routineId: string;
    routineName: string;
    planDetailId?: number;
    dayOfWeek: number;
    planDayIndex: number;
    dayOrder?: number;
    dayTitle: string;
    date: string;
    exercises: SessionExerciseItem[];
}

/** Thông tin xác định ngày tập trên lịch tuần khi mở màn hình chỉnh sửa từ trang kế hoạch. */
export interface WorkoutEditDayTarget {
    date: string;
    dayOfWeek: number;
    weekOffset: number;
    routineId?: string;
}

export interface ActiveWorkoutSession extends WorkoutPreviewDraft {
    ownerUserId?: string | null;
    sessionId: string;
    phase: WorkoutSessionPhase;
    startedAt: number;
    finishedAt: number | null;
    restTimer: RestTimerState;
    savedLogId?: number | null;
    planSynced?: boolean;
}

const SESSION_STORAGE_KEY = 'shwi_active_workout_session_v1';
const MAX_ACTIVE_SESSION_AGE_MS = 24 * 60 * 60 * 1000;
const IDLE_REST_TIMER: RestTimerState = {
    isRunning: false,
    endAt: null,
    totalSeconds: 0
};

/**
 * Tạo state đồng hồ đếm ngược thời gian nghỉ giữa các set.
 * - Input: `seconds` (số giây nghỉ), `exerciseName` (tên tiếng Anh tùy chọn), `exerciseNameVi` (tên tiếng Việt tùy chọn).
 * - Output: Đối tượng `RestTimerState` đang chạy nếu thời gian > 0, hoặc trạng thái nghỉ mặc định.
 */
function createRestTimer(
    seconds: number,
    exerciseName?: string,
    exerciseNameVi?: string
): RestTimerState {
    const total = normalizeRestSeconds(seconds);
    if (total <= 0) return IDLE_REST_TIMER;
    return {
        isRunning: true,
        endAt: Date.now() + total * 1000,
        totalSeconds: total,
        exerciseName,
        exerciseNameVi
    };
}

/**
 * Tạo một dòng dữ liệu `set` mới chưa hoàn thành với ID duy nhất.
 * - Input: `setNumber` (số thứ tự `set`), `reps` (số lần lặp), `weightKg` (mức tạ theo kg).
 * - Output: Đối tượng `SessionSetEntry` mới.
 */
function createSetEntry(setNumber: number, reps: string, weightKg: number): SessionSetEntry {
    return {
        id: makeSessionItemId('set'),
        setNumber,
        reps,
        weightKg,
        completed: false
    };
}

/**
 * Cập nhật số `reps` hoặc mức tạ `kg` cho một `set`, đồng thời giữ mức tạ không âm.
 * - Input: `set` (dữ liệu `set` hiện tại), `patch` (các trường `reps` hoặc `weightKg` cần sửa).
 * - Output: Đối tượng `SessionSetEntry` mới sau khi cập nhật.
 */
function applySetPatch(
    set: SessionSetEntry,
    patch: { reps?: string; weightKg?: number }
): SessionSetEntry {
    return {
        ...set,
        ...(patch.reps !== undefined ? { reps: patch.reps } : {}),
        ...(patch.weightKg !== undefined
            ? { weightKg: Math.max(0, Number(patch.weightKg) || 0) }
            : {})
    };
}

/**
 * Tạo bản nháp xem trước buổi tập từ một ngày trong lịch kế hoạch (chưa lưu thành phiên tập đang chạy).
 * - Input: `params` gồm `routineId`, `routineName`, dữ liệu ngày `day` và tiêu đề `dayTitle`.
 * - Output: Đối tượng `WorkoutPreviewDraft` chứa danh sách bài tập đã chuyển đổi.
 */
export function createPreviewDraftFromDay(params: {
    routineId: string;
    routineName: string;
    day: WeeklyScheduleDay;
    dayTitle: string;
}): WorkoutPreviewDraft {
    const { routineId, routineName, day, dayTitle } = params;
    const exercises = (day.exercises || []).map((ex, idx) =>
        routineExerciseToSessionItem(ex, idx)
    );
    return {
        routineId,
        routineName,
        planDetailId: day.planDetailId,
        dayOfWeek: day.dayOfWeek,
        planDayIndex: day.planDayIndex ?? (day.dayOrder ? day.dayOrder - 1 : day.dayOfWeek),
        dayOrder: day.dayOrder,
        dayTitle,
        date: day.date || '',
        exercises
    };
}

/**
 * Chuyển một bài tập mẫu từ thư viện thành dữ liệu bài tập dùng trong phiên tập.
 * - Input: `template` (bài tập mẫu từ thư viện), `exerciseOrder` (thứ tự bài tập trong buổi).
 * - Output: Đối tượng `SessionExerciseItem` kèm các `set` khởi tạo.
 */
export function createSessionExerciseFromTemplate(
    template: ExerciseItem,
    exerciseOrder: number
): SessionExerciseItem {
    const routineEx = createAddedRoutineExercise(template, exerciseOrder, {
        id: makeSessionItemId('session-ex')
    });
    return routineExerciseToSessionItem(routineEx, exerciseOrder - 1);
}

/**
 * Cập nhật hàng loạt số `set`, `reps`, mức tạ `kg` hoặc thời gian nghỉ cho một bài tập trong bản nháp xem trước.
 * - Input: `draft` (bản nháp hiện tại), `exId` (ID bài tập), `patch` (các thông số cần thay đổi).
 * - Output: `WorkoutPreviewDraft` mới nếu có thay đổi, hoặc giữ nguyên `draft` cũ nếu không tìm thấy bài tập.
 */
export function updateDraftExercise(
    draft: WorkoutPreviewDraft,
    exId: string,
    patch: {
        setsCount?: number;
        reps?: string;
        weightKg?: number;
        restSeconds?: number;
    }
): WorkoutPreviewDraft {
    let changed = false;
    const exercises = draft.exercises.map((ex) => {
        if (ex.id !== exId) return ex;
        changed = true;
        let nextSets = [...ex.sets];

        if (patch.setsCount !== undefined) {
            const targetCount = Math.min(
                MAX_SETS_PER_EXERCISE,
                Math.max(1, Math.round(patch.setsCount) || 1)
            );
            if (targetCount < nextSets.length) {
                nextSets = nextSets.slice(0, targetCount);
            } else if (targetCount > nextSets.length) {
                const templateSet = nextSets[nextSets.length - 1] || {
                    reps: '10',
                    weightKg: 0
                };
                while (nextSets.length < targetCount) {
                    nextSets.push(
                        createSetEntry(
                            nextSets.length + 1,
                            templateSet.reps,
                            templateSet.weightKg
                        )
                    );
                }
            }
        }

        if (patch.reps !== undefined || patch.weightKg !== undefined) {
            nextSets = nextSets.map((s) => applySetPatch(s, patch));
        }

        nextSets = nextSets.map((s, idx) => ({ ...s, setNumber: idx + 1 }));

        return {
            ...ex,
            restSeconds:
                patch.restSeconds !== undefined
                    ? normalizeRestSeconds(patch.restSeconds)
                    : ex.restSeconds,
            sets: nextSets
        };
    });

    return changed ? { ...draft, exercises } : draft;
}

/**
 * Thêm một bài tập từ thư viện vào cuối bản nháp xem trước buổi tập.
 * - Input: `draft` (bản nháp hiện tại), `template` (bài tập mẫu cần thêm).
 * - Output: `WorkoutPreviewDraft` mới đã bổ sung bài tập.
 */
export function addExerciseToDraft(
    draft: WorkoutPreviewDraft,
    template: ExerciseItem
): WorkoutPreviewDraft {
    const nextItem = createSessionExerciseFromTemplate(template, draft.exercises.length + 1);
    return { ...draft, exercises: [...draft.exercises, nextItem] };
}

/**
 * Xóa một bài tập khỏi bản nháp xem trước và đánh số lại thứ tự bài tập (`exerciseOrder`).
 * - Input: `draft` (bản nháp hiện tại), `exId` (ID bài tập cần xóa).
 * - Output: `WorkoutPreviewDraft` mới sau khi xóa, hoặc giữ nguyên nếu không có thay đổi.
 */
export function removeExerciseFromDraft(
    draft: WorkoutPreviewDraft,
    exId: string
): WorkoutPreviewDraft {
    const remaining = draft.exercises
        .filter((ex) => ex.id !== exId)
        .map((ex, idx) => ({ ...ex, exerciseOrder: idx + 1 }));
    return remaining.length === draft.exercises.length
        ? draft
        : { ...draft, exercises: remaining };
}

/**
 * Nạp lại dữ liệu phiên tập đang diễn ra từ `localStorage`, tự xóa nếu dữ liệu hỏng hoặc quá hạn 24 giờ.
 * - Input: Không có.
 * - Output: Đối tượng `ActiveWorkoutSession` hợp lệ hoặc `null`.
 */
function loadInitialSession(): ActiveWorkoutSession | null {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
        if (!getAuthToken()) return null;
        const currentUserId = getCurrentAuthUserId();
        if (!currentUserId) return null;
        const raw = localStorage.getItem(SESSION_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as ActiveWorkoutSession | null;
        if (
            !parsed ||
            typeof parsed !== 'object' ||
            typeof parsed.sessionId !== 'string' ||
            !Array.isArray(parsed.exercises) ||
            parsed.phase !== 'active' ||
            typeof parsed.startedAt !== 'number' ||
            Date.now() - parsed.startedAt > MAX_ACTIVE_SESSION_AGE_MS ||
            !parsed.ownerUserId ||
            parsed.ownerUserId !== currentUserId
        ) {
            localStorage.removeItem(SESSION_STORAGE_KEY);
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

/**
 * Lưu lại phiên tập đang diễn ra vào `localStorage`, hoặc xóa khóa lưu trữ nếu phiên đã kết thúc/hủy.
 * - Input: `session` (phiên tập hiện tại hoặc `null`).
 * - Output: Không trả về; ghi hoặc xóa dữ liệu trong `localStorage`.
 */
function persistSession(session: ActiveWorkoutSession | null): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
        if (!session || session.phase !== 'active') {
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
    startActiveSession: (draft: WorkoutPreviewDraft) => void;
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

/**
 * Store Zustand quản lý phiên tập luyện trực tiếp, danh sách bài tập/`set` và đồng hồ đếm giờ nghỉ.
 * - Input: Không có (tự khôi phục phiên đang dở từ `localStorage` nếu còn hạn).
 * - Output: Hook Zustand cung cấp `session` và các hàm điều khiển phiên tập.
 */
export const useWorkoutSessionStore = create<WorkoutSessionStore>((set) => {
    /**
     * Hàm nội bộ cập nhật state của phiên tập hiện tại và lưu lại xuống `localStorage` nếu có thay đổi.
     * - Input: `updater` (hàm nhận phiên hiện tại và trả về phiên mới).
     * - Output: Không trả về; cập nhật state của store.
     */
    const updateSession = (
        updater: (session: ActiveWorkoutSession) => ActiveWorkoutSession
    ) => {
        set((state) => {
            if (!state.session) return state;
            const next = updater(state.session);
            if (next === state.session) return state;
            persistSession(next);
            return { session: next };
        });
    };

    /**
     * Hàm nội bộ tìm và cập nhật một bài tập cụ thể theo ID trong phiên tập hiện tại.
     * - Input: `exId` (ID bài tập cần sửa), `updater` (hàm biến đổi bài tập đó).
     * - Output: Không trả về; gọi `updateSession` để ghi nhận thay đổi.
     */
    const updateExercise = (
        exId: string,
        updater: (ex: SessionExerciseItem) => SessionExerciseItem
    ) => {
        updateSession((session) => {
            let changed = false;
            const exercises = session.exercises.map((ex) => {
                if (ex.id !== exId) return ex;
                const nextEx = updater(ex);
                if (nextEx !== ex) changed = true;
                return nextEx;
            });
            return changed ? { ...session, exercises } : session;
        });
    };

    return {
        session: loadInitialSession(),

        /**
         * Khởi tạo một phiên tập đang chạy mới từ bản nháp xem trước và lưu vào `localStorage`.
         * - Input: `draft` (bản nháp buổi tập đã chuẩn bị).
         * - Output: Không trả về; đặt `session` mới vào state với trạng thái `active`.
         */
        startActiveSession: (draft) => {
            const next: ActiveWorkoutSession = {
                ...draft,
                ownerUserId: getCurrentAuthUserId(),
                sessionId: makeSessionItemId('ws'),
                phase: 'active',
                startedAt: Date.now(),
                finishedAt: null,
                restTimer: IDLE_REST_TIMER,
                savedLogId: null,
                planSynced: false
            };
            persistSession(next);
            set({ session: next });
        },

        updateExerciseRestSeconds: (exId, restSeconds) =>
            updateExercise(exId, (ex) => ({
                ...ex,
                restSeconds: normalizeRestSeconds(restSeconds)
            })),

        updateSetField: (exId, setId, patch) =>
            updateExercise(exId, (ex) => ({
                ...ex,
                sets: ex.sets.map((s) => (s.id === setId ? applySetPatch(s, patch) : s))
            })),

        /**
         * Đảo trạng thái hoàn thành của một `set` và tự bật đồng hồ nghỉ nếu vừa đánh dấu xong và bài có thời gian nghỉ.
         * - Input: `exId` (ID bài tập), `setId` (ID của `set`).
         * - Output: Không trả về; cập nhật trạng thái `set` và `restTimer` trong state.
         */
        toggleSetComplete: (exId, setId) =>
            updateSession((session) => {
                const targetEx = session.exercises.find((ex) => ex.id === exId);
                const targetSet = targetEx?.sets.find((s) => s.id === setId);
                if (!targetEx || !targetSet) return session;

                const nextCompleted = !targetSet.completed;
                const nextRestTimer =
                    nextCompleted && targetEx.restSeconds > 0
                        ? createRestTimer(
                            targetEx.restSeconds,
                            targetEx.name,
                            targetEx.nameVi
                        )
                        : session.restTimer;

                const exercises = session.exercises.map((ex) =>
                    ex.id !== exId
                        ? ex
                        : {
                            ...ex,
                            sets: ex.sets.map((s) =>
                                s.id !== setId
                                    ? s
                                    : {
                                        ...s,
                                        completed: nextCompleted,
                                        completedAt: nextCompleted
                                            ? new Date().toISOString()
                                            : undefined
                                    }
                            )
                        }
                );

                return { ...session, exercises, restTimer: nextRestTimer };
            }),

        /**
         * Thêm một `set` mới vào cuối bài tập (tối đa `MAX_SETS_PER_EXERCISE`), sao chép `reps` và mức tạ từ `set` cuối.
         * - Input: `exId` (ID bài tập).
         * - Output: Không trả về; cập nhật danh sách `sets` của bài tập.
         */
        addSetToExercise: (exId) =>
            updateExercise(exId, (ex) => {
                if (ex.sets.length >= MAX_SETS_PER_EXERCISE) return ex;
                const last = ex.sets[ex.sets.length - 1];
                return {
                    ...ex,
                    sets: [
                        ...ex.sets,
                        createSetEntry(
                            ex.sets.length + 1,
                            last?.reps || '10',
                            last?.weightKg ?? 0
                        )
                    ]
                };
            }),

        /**
         * Xóa một `set` khỏi bài tập (giữ lại ít nhất 1 `set`) và đánh số lại `setNumber`.
         * - Input: `exId` (ID bài tập), `setId` (ID của `set` cần xóa).
         * - Output: Không trả về; cập nhật danh sách `sets` nếu xóa thành công.
         */
        removeSetFromExercise: (exId, setId) =>
            updateExercise(exId, (ex) => {
                if (ex.sets.length <= 1) return ex;
                const remaining = ex.sets
                    .filter((s) => s.id !== setId)
                    .map((s, idx) => ({ ...s, setNumber: idx + 1 }));
                return remaining.length === ex.sets.length ? ex : { ...ex, sets: remaining };
            }),

        /**
         * Thêm một bài tập từ thư viện vào cuối phiên tập đang diễn ra.
         * - Input: `template` (bài tập mẫu từ thư viện).
         * - Output: Không trả về; nối thêm bài tập mới vào `session.exercises`.
         */
        addExerciseToSession: (template) =>
            updateSession((session) => ({
                ...session,
                exercises: [
                    ...session.exercises,
                    createSessionExerciseFromTemplate(template, session.exercises.length + 1)
                ]
            })),

        /**
         * Xóa một bài tập khỏi phiên tập đang diễn ra và đánh số lại `exerciseOrder`.
         * - Input: `exId` (ID bài tập cần xóa).
         * - Output: Không trả về; cập nhật `session.exercises`.
         */
        removeExerciseFromSession: (exId) =>
            updateSession((session) => {
                const remaining = session.exercises
                    .filter((ex) => ex.id !== exId)
                    .map((ex, idx) => ({ ...ex, exerciseOrder: idx + 1 }));
                return remaining.length === session.exercises.length
                    ? session
                    : { ...session, exercises: remaining };
            }),

        startRestTimer: (seconds, exerciseName, exerciseNameVi) =>
            updateSession((session) => ({
                ...session,
                restTimer: createRestTimer(seconds, exerciseName, exerciseNameVi)
            })),

        /**
         * Tăng hoặc giảm thời gian còn lại của đồng hồ nghỉ đang chạy; tự tắt đồng hồ nếu thời gian về 0 hoặc âm.
         * - Input: `deltaSeconds` (số giây cộng thêm hoặc trừ bớt).
         * - Output: Không trả về; cập nhật `restTimer` trong state.
         */
        adjustRestTimer: (deltaSeconds) =>
            updateSession((session) => {
                if (!session.restTimer.isRunning || !session.restTimer.endAt) {
                    return session;
                }
                const currentRemainingMs = Math.max(0, session.restTimer.endAt - Date.now());
                const nextRemainingMs = currentRemainingMs + deltaSeconds * 1000;
                if (nextRemainingMs <= 0) {
                    return { ...session, restTimer: IDLE_REST_TIMER };
                }
                const nextTotal = Math.max(
                    session.restTimer.totalSeconds,
                    Math.ceil(nextRemainingMs / 1000)
                );
                return {
                    ...session,
                    restTimer: {
                        ...session.restTimer,
                        endAt: Date.now() + nextRemainingMs,
                        totalSeconds: nextTotal
                    }
                };
            }),

        clearRestTimer: () =>
            updateSession((session) => ({
                ...session,
                restTimer: IDLE_REST_TIMER
            })),

        /**
         * Đánh dấu phiên tập đã hoàn thành, dừng đồng hồ nghỉ và xóa phiên đang chạy khỏi `localStorage`.
         * - Input: `savedLogId` (ID nhật ký tập đã lưu trên máy chủ, mặc định `null`).
         * - Output: Không trả về; chuyển `phase` sang `completed` và lưu thời điểm kết thúc.
         */
        markSessionCompleted: (savedLogId = null) =>
            updateSession((session) => ({
                ...session,
                phase: 'completed',
                finishedAt: Date.now(),
                restTimer: IDLE_REST_TIMER,
                savedLogId
            })),

        markPlanSynced: () =>
            updateSession((session) => ({
                ...session,
                planSynced: true
            })),

        clearSession: () => {
            persistSession(null);
            set({ session: null });
        }
    };
});

registerStoreReset(() => {
    useWorkoutSessionStore.getState().clearSession();
});
