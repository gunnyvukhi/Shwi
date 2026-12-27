import type {
  DailyNutritionSummary,
  MealType,
  NutritionTargets,
  WeeklyNutritionPoint,
} from '../types/nutrition';
import { getAuthToken } from '../services/apiClient';
import { getTodayIso } from './dateUtils';
import { getCurrentAuthUserId } from './workoutStorage';

export const NUTRITION_DATA_STORAGE_KEY = 'shwi_nutrition_store_v1';
const MAX_PERSISTED_DATES = 14;

export type NutritionFilterSlot = 'all' | MealType;

export interface PersistedNutritionData {
  ownerUserId: string | null;
  savedTodayIso: string;
  selectedDate: string;
  filterSlot: NutritionFilterSlot;
  dailyByDate: Record<string, DailyNutritionSummary>;
  weeklyHistoryByDate: Record<string, WeeklyNutritionPoint[]>;
  targets: NutritionTargets | null;
  updatedAt: number;
}

function trimDateRecord<T>(
  record: Record<string, T>,
  selectedDate: string
): Record<string, T> {
  const keys = Object.keys(record);
  if (keys.length <= MAX_PERSISTED_DATES) {
    return record;
  }

  const pinned = new Set<string>([getTodayIso(), selectedDate]);
  const kept: Record<string, T> = {};
  for (const key of pinned) {
    if (key in record) {
      kept[key] = record[key];
    }
  }

  const remainingKeys = keys
    .filter((k) => !pinned.has(k))
    .sort()
    .reverse();

  for (const key of remainingKeys) {
    if (Object.keys(kept).length >= MAX_PERSISTED_DATES) break;
    kept[key] = record[key];
  }

  return kept;
}

/**
 * Đọc dữ liệu dinh dưỡng (tổng hợp từng ngày, xu hướng 7 ngày, mục tiêu và ngày đang chọn) từ `sessionStorage`.
 * - Input: Không có.
 * - Output: `PersistedNutritionData` hợp lệ cho tài khoản hiện tại hoặc `null`.
 */
export function loadNutritionDataFromStorage(): PersistedNutritionData | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    if (!getAuthToken()) return null;

    const raw = sessionStorage.getItem(NUTRITION_DATA_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<PersistedNutritionData> | null;
    if (!parsed || typeof parsed !== 'object') {
      sessionStorage.removeItem(NUTRITION_DATA_STORAGE_KEY);
      return null;
    }

    const currentUserId = getCurrentAuthUserId();
    if (parsed.ownerUserId && currentUserId && parsed.ownerUserId !== currentUserId) {
      sessionStorage.removeItem(NUTRITION_DATA_STORAGE_KEY);
      return null;
    }

    const todayIso = getTodayIso();
    const isSameDay = parsed.savedTodayIso === todayIso;
    const validFilterSlots = new Set<NutritionFilterSlot>([
      'all',
      'breakfast',
      'lunch',
      'dinner',
      'snack',
    ]);

    return {
      ownerUserId: typeof parsed.ownerUserId === 'string' ? parsed.ownerUserId : currentUserId,
      savedTodayIso: typeof parsed.savedTodayIso === 'string' ? parsed.savedTodayIso : todayIso,
      selectedDate:
        isSameDay && typeof parsed.selectedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.selectedDate)
          ? parsed.selectedDate
          : todayIso,
      filterSlot:
        parsed.filterSlot && validFilterSlots.has(parsed.filterSlot)
          ? parsed.filterSlot
          : 'all',
      dailyByDate:
        parsed.dailyByDate &&
        typeof parsed.dailyByDate === 'object' &&
        !Array.isArray(parsed.dailyByDate)
          ? parsed.dailyByDate
          : {},
      weeklyHistoryByDate:
        parsed.weeklyHistoryByDate &&
        typeof parsed.weeklyHistoryByDate === 'object' &&
        !Array.isArray(parsed.weeklyHistoryByDate)
          ? parsed.weeklyHistoryByDate
          : {},
      targets:
        parsed.targets && typeof parsed.targets === 'object' && !Array.isArray(parsed.targets)
          ? parsed.targets
          : null,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

/**
 * Lưu dữ liệu dinh dưỡng vào `sessionStorage`, giữ tối đa 14 ngày gần nhất.
 * - Input: `data` (`PersistedNutritionData`).
 * - Output: Không trả về.
 */
export function saveNutritionDataToStorage(data: PersistedNutritionData): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    const sanitized: PersistedNutritionData = {
      ...data,
      dailyByDate: trimDateRecord(data.dailyByDate, data.selectedDate),
      weeklyHistoryByDate: trimDateRecord(data.weeklyHistoryByDate, data.selectedDate),
    };
    sessionStorage.setItem(NUTRITION_DATA_STORAGE_KEY, JSON.stringify(sanitized));
  } catch (err) {
    console.warn('Failed to persist nutrition state to sessionStorage:', err);
  }
}

/**
 * Xóa dữ liệu dinh dưỡng khỏi `sessionStorage` khi đăng xuất hoặc đổi tài khoản.
 * - Input: Không có.
 * - Output: Không trả về.
 */
export function clearNutritionDataFromStorage(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    sessionStorage.removeItem(NUTRITION_DATA_STORAGE_KEY);
  } catch {
    // Bỏ qua lỗi xóa sessionStorage
  }
}
