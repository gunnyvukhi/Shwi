import { getAuthToken } from '../services/apiClient';
import { getCurrentAuthUserId } from './workoutStorage';

export const UI_PREFS_STORAGE_KEY = 'shwi_ui_prefs_v1';

export type PrExerciseId = 'Bench Press' | 'Squat' | 'Deadlift' | 'Lat Pulldown';

export interface PersistedUiPrefs {
  ownerUserId: string | null;
  dashboardMuscleView: 0 | 1;
  dashboardSelectedMuscle: number;
  dashboardPrExercise: PrExerciseId;
  profileSavedRhr: number | null;
  updatedAt: number;
}

const VALID_PR_EXERCISES = new Set<PrExerciseId>([
  'Bench Press',
  'Squat',
  'Deadlift',
  'Lat Pulldown',
]);

/**
 * Đọc tùy chọn giao diện người dùng (góc nhìn cơ thể, bài PR đang chọn, RHR đã lưu) từ `sessionStorage`.
 * - Input: Không có.
 * - Output: `PersistedUiPrefs` hợp lệ cho tài khoản hiện tại hoặc `null`.
 */
export function loadUiPrefsFromStorage(): PersistedUiPrefs | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    if (!getAuthToken()) return null;
    const raw = sessionStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<PersistedUiPrefs> | null;
    if (!parsed || typeof parsed !== 'object') {
      sessionStorage.removeItem(UI_PREFS_STORAGE_KEY);
      return null;
    }

    const currentUserId = getCurrentAuthUserId();
    if (parsed.ownerUserId && currentUserId && parsed.ownerUserId !== currentUserId) {
      sessionStorage.removeItem(UI_PREFS_STORAGE_KEY);
      return null;
    }

    const muscleView = parsed.dashboardMuscleView === 1 ? 1 : 0;
    const selectedMuscle =
      typeof parsed.dashboardSelectedMuscle === 'number' &&
      parsed.dashboardSelectedMuscle >= 0 &&
      parsed.dashboardSelectedMuscle < 15
        ? parsed.dashboardSelectedMuscle
        : 2;
    const prExercise =
      parsed.dashboardPrExercise && VALID_PR_EXERCISES.has(parsed.dashboardPrExercise)
        ? parsed.dashboardPrExercise
        : 'Bench Press';
    const savedRhr =
      typeof parsed.profileSavedRhr === 'number' && Number.isFinite(parsed.profileSavedRhr)
        ? parsed.profileSavedRhr
        : null;

    return {
      ownerUserId: typeof parsed.ownerUserId === 'string' ? parsed.ownerUserId : currentUserId,
      dashboardMuscleView: muscleView,
      dashboardSelectedMuscle: selectedMuscle,
      dashboardPrExercise: prExercise,
      profileSavedRhr: savedRhr,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

/**
 * Lưu tùy chọn giao diện người dùng vào `sessionStorage`.
 * - Input: `prefs` (đối tượng `PersistedUiPrefs`).
 * - Output: Không trả về.
 */
export function saveUiPrefsToStorage(prefs: PersistedUiPrefs): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    sessionStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Bỏ qua nếu sessionStorage không khả dụng
  }
}

/**
 * Xóa tùy chọn giao diện người dùng khỏi `sessionStorage`.
 * - Input: Không có.
 * - Output: Không trả về.
 */
export function clearUiPrefsFromStorage(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    sessionStorage.removeItem(UI_PREFS_STORAGE_KEY);
  } catch {
    // Bỏ qua lỗi xóa storage
  }
}
