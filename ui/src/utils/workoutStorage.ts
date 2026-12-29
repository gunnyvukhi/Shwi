import type {
    ApiWorkoutLog,
    ExerciseItem,
    PlanCycleProgress,
    WeeklyScheduleDay,
    WorkoutRoutine
} from '../types/workout';
import { AUTH_USER_SESSION_KEY, getAuthToken } from '../services/apiClient';
import { formatDateIso, getMondayOfWeek, getTodayWeekdaySlot } from './dateUtils';

export const WORKOUT_DATA_STORAGE_KEY = 'shwi_workout_store_v1';
export const EXERCISE_CATALOG_STORAGE_KEY = 'shwi_exercise_catalog_v2';

const MAX_PERSISTED_WEEKS = 8;
const MAX_PERSISTED_COMPLETED_WORKOUTS = 150;
const EXERCISE_CATALOG_TTL_MS = 24 * 60 * 60 * 1000;

export interface PersistedWorkoutData {
    ownerUserId: string | null;
    savedTodayIso: string;
    routines: WorkoutRoutine[];
    activeRoutineId: string | null;
    schedulesByWeek: Record<string, WeeklyScheduleDay[]>;
    cycleProgressMap: Record<string, PlanCycleProgress>;
    completedWorkouts: ApiWorkoutLog[];
    completedWorkoutsTotal?: number;
    completedWorkoutsHasMore?: boolean;
    hasLoadedCompletedWorkouts: boolean;
    weekOffset: number;
    selectedDayIndex: number;
    selectedDayLabel: string;
    previewRoutineId: string | null;
    updatedAt: number;
}

interface PersistedExerciseCatalog {
    exercises: ExerciseItem[];
    updatedAt: number;
}

/**
 * Đọc ID người dùng hiện tại từ `sessionStorage` (`shwi_auth_user`) để cô lập dữ liệu theo tài khoản.
 * - Input: Không có.
 * - Output: Chuỗi ID người dùng hiện tại hoặc `null` nếu chưa có phiên đăng nhập.
 */
export function getCurrentAuthUserId(): string | null {
    if (typeof window === 'undefined') return null;
    try {
        if (window.sessionStorage) {
            const raw = sessionStorage.getItem(AUTH_USER_SESSION_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as { id?: string | number } | null;
                if (parsed && parsed.id !== undefined && parsed.id !== null) {
                    return String(parsed.id);
                }
            }
        }
    } catch {
        // Bỏ qua lỗi đọc hoặc parse JSON từ sessionStorage
    }
    try {
        const token = getAuthToken();
        if (!token) return null;
        const parts = token.split('.');
        if (parts.length < 2) return null;
        const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
        const payload = JSON.parse(atob(padded)) as { user_id?: string | number } | null;
        if (payload && payload.user_id !== undefined && payload.user_id !== null) {
            return String(payload.user_id);
        }
    } catch {
        // Bỏ qua lỗi giải mã token JWT dự phòng
    }
    return null;
}

/**
 * Giới hạn số tuần lịch tập lưu trong `sessionStorage` (tối đa 8 tuần), luôn giữ tuần hiện tại và tuần đang xem.
 * - Input: `schedulesByWeek` (bản đồ lịch theo ngày thứ Hai) và `activeWeekOffset` (độ lệch tuần đang xem).
 * - Output: Bản đồ `Record<string, WeeklyScheduleDay[]>` đã cắt gọn.
 */
function trimSchedulesByWeek(
    schedulesByWeek: Record<string, WeeklyScheduleDay[]>,
    activeWeekOffset: number
): Record<string, WeeklyScheduleDay[]> {
    const keys = Object.keys(schedulesByWeek);
    if (keys.length <= MAX_PERSISTED_WEEKS) {
        return schedulesByWeek;
    }

    const pinnedKeys = new Set<string>([
        formatDateIso(getMondayOfWeek(0)),
        formatDateIso(getMondayOfWeek(activeWeekOffset))
    ]);

    const kept: Record<string, WeeklyScheduleDay[]> = {};
    for (const key of pinnedKeys) {
        if (key in schedulesByWeek) {
            kept[key] = schedulesByWeek[key];
        }
    }

    const otherKeys = keys
        .filter((k) => !pinnedKeys.has(k))
        .sort()
        .reverse();

    for (const key of otherKeys) {
        if (Object.keys(kept).length >= MAX_PERSISTED_WEEKS) break;
        kept[key] = schedulesByWeek[key];
    }

    return kept;
}

/**
 * Đọc toàn bộ dữ liệu kế hoạch, lịch tuần và trạng thái Planner đã lưu trong `sessionStorage`.
 * - Input: Không có.
 * - Output: Đối tượng `PersistedWorkoutData` hợp lệ cho tài khoản hiện tại, hoặc `null` nếu chưa có/hết hiệu lực.
 */
export function loadWorkoutDataFromStorage(): PersistedWorkoutData | null {
    if (typeof window === 'undefined' || !window.sessionStorage || !window.localStorage) {
        return null;
    }
    try {
        if (!getAuthToken()) return null;

        const raw = sessionStorage.getItem(WORKOUT_DATA_STORAGE_KEY);
        if (!raw) return null;

        const parsed = JSON.parse(raw) as Partial<PersistedWorkoutData> | null;
        if (
            !parsed ||
            typeof parsed !== 'object' ||
            !Array.isArray(parsed.routines) ||
            !parsed.schedulesByWeek ||
            typeof parsed.schedulesByWeek !== 'object' ||
            Array.isArray(parsed.schedulesByWeek)
        ) {
            sessionStorage.removeItem(WORKOUT_DATA_STORAGE_KEY);
            return null;
        }

        const currentUserId = getCurrentAuthUserId();
        if (parsed.ownerUserId && currentUserId && parsed.ownerUserId !== currentUserId) {
            sessionStorage.removeItem(WORKOUT_DATA_STORAGE_KEY);
            return null;
        }

        return {
            ownerUserId: typeof parsed.ownerUserId === 'string' ? parsed.ownerUserId : currentUserId,
            savedTodayIso: typeof parsed.savedTodayIso === 'string' ? parsed.savedTodayIso : '',
            routines: parsed.routines,
            activeRoutineId:
                typeof parsed.activeRoutineId === 'string' ? parsed.activeRoutineId : null,
            schedulesByWeek: parsed.schedulesByWeek,
            cycleProgressMap:
                parsed.cycleProgressMap &&
                typeof parsed.cycleProgressMap === 'object' &&
                !Array.isArray(parsed.cycleProgressMap)
                    ? parsed.cycleProgressMap
                    : {},
            completedWorkouts: Array.isArray(parsed.completedWorkouts)
                ? parsed.completedWorkouts.slice(0, MAX_PERSISTED_COMPLETED_WORKOUTS)
                : [],
            completedWorkoutsTotal:
                typeof parsed.completedWorkoutsTotal === 'number'
                    ? parsed.completedWorkoutsTotal
                    : Array.isArray(parsed.completedWorkouts)
                        ? parsed.completedWorkouts.length
                        : 0,
            completedWorkoutsHasMore: Boolean(parsed.completedWorkoutsHasMore),
            hasLoadedCompletedWorkouts: Boolean(parsed.hasLoadedCompletedWorkouts),
            weekOffset: typeof parsed.weekOffset === 'number' ? parsed.weekOffset : 0,
            selectedDayIndex:
                typeof parsed.selectedDayIndex === 'number'
                    ? parsed.selectedDayIndex
                    : getTodayWeekdaySlot(),
            selectedDayLabel:
                typeof parsed.selectedDayLabel === 'string' ? parsed.selectedDayLabel : '',
            previewRoutineId:
                typeof parsed.previewRoutineId === 'string' ? parsed.previewRoutineId : null,
            updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now()
        };
    } catch {
        return null;
    }
}

/**
 * Lưu dữ liệu kế hoạch, lịch tuần và trạng thái điều hướng Planner xuống `sessionStorage`.
 * - Input: `data` (bản ghi `PersistedWorkoutData` cần lưu).
 * - Output: Không trả về; tự cắt gọn lịch tuần tối đa 8 tuần và bỏ qua nếu gặp lỗi bộ nhớ.
 */
export function saveWorkoutDataToStorage(data: PersistedWorkoutData): void {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    try {
        const sanitized: PersistedWorkoutData = {
            ...data,
            schedulesByWeek: trimSchedulesByWeek(data.schedulesByWeek, data.weekOffset),
            completedWorkouts: Array.isArray(data.completedWorkouts)
                ? data.completedWorkouts.slice(0, MAX_PERSISTED_COMPLETED_WORKOUTS)
                : []
        };
        sessionStorage.setItem(WORKOUT_DATA_STORAGE_KEY, JSON.stringify(sanitized));
    } catch (err) {
        console.warn('Failed to persist workout state to sessionStorage:', err);
    }
}

/**
 * Xóa dữ liệu workout đang lưu trong `sessionStorage` khi đăng xuất hoặc đổi tài khoản.
 * - Input: Không có.
 * - Output: Không trả về.
 */
export function clearWorkoutDataFromStorage(): void {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    try {
        sessionStorage.removeItem(WORKOUT_DATA_STORAGE_KEY);
    } catch {
        // Bỏ qua lỗi xóa sessionStorage
    }
}

/**
 * Đọc danh mục bài tập đã lưu trong `localStorage` nếu chưa quá hạn 24 giờ.
 * - Input: Không có.
 * - Output: Mảng `ExerciseItem[]` hợp lệ hoặc `null` nếu chưa lưu/đã hết hạn.
 */
export function loadExerciseCatalogFromStorage(): ExerciseItem[] | null {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
        const raw = localStorage.getItem(EXERCISE_CATALOG_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<PersistedExerciseCatalog> | null;
        if (
            !parsed ||
            typeof parsed !== 'object' ||
            !Array.isArray(parsed.exercises) ||
            parsed.exercises.length === 0 ||
            typeof parsed.updatedAt !== 'number' ||
            Date.now() - parsed.updatedAt > EXERCISE_CATALOG_TTL_MS
        ) {
            localStorage.removeItem(EXERCISE_CATALOG_STORAGE_KEY);
            return null;
        }
        return parsed.exercises;
    } catch {
        return null;
    }
}

/**
 * Lưu danh mục bài tập từ API xuống `localStorage` để dùng lại giữa các phiên trong 24 giờ.
 * - Input: `exercises` (mảng `ExerciseItem[]` đã chuẩn hóa).
 * - Output: Không trả về.
 */
export function saveExerciseCatalogToStorage(exercises: ExerciseItem[]): void {
    if (typeof window === 'undefined' || !window.localStorage || exercises.length === 0) return;
    try {
        const payload: PersistedExerciseCatalog = {
            exercises,
            updatedAt: Date.now()
        };
        localStorage.setItem(EXERCISE_CATALOG_STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
        console.warn('Failed to persist exercise catalog to localStorage:', err);
    }
}
