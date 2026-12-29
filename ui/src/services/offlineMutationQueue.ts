import type { CreateMealPayload, DailyNutritionSummary, UpdateMealPayload, WeeklyNutritionPoint } from '../types/nutrition';
import type { ApiWorkoutLog } from '../types/workout';
import { getCurrentAuthUserId } from '../utils/workoutStorage';
import { buildAuthHeaders, getAuthToken, isOfflineOrNetworkError, USER_API } from './apiClient';
import { nutritionService } from './nutritionService';
import { userService, type ProfileUpdatePayload } from './userService';

export const OFFLINE_QUEUE_STORAGE_KEY = 'shwi_offline_mutation_queue_v1';
const MAX_QUEUED_MUTATIONS = 60;

export type OfflineMutationItem =
  | {
      id: string;
      kind: 'nutrition.logMeal';
      tempId: number;
      targetDate: string;
      payload: CreateMealPayload;
      coalesceKey?: string;
      createdAt: number;
    }
  | {
      id: string;
      kind: 'nutrition.updateMeal';
      mealId: number;
      targetDate: string;
      payload: UpdateMealPayload;
      coalesceKey?: string;
      createdAt: number;
    }
  | {
      id: string;
      kind: 'nutrition.deleteMeal';
      mealId: number;
      targetDate: string;
      coalesceKey?: string;
      createdAt: number;
    }
  | {
      id: string;
      kind: 'nutrition.saveTargets';
      payload: {
        targetCalories: number;
        targetProtein: number;
        targetCarbs: number;
        targetFat: number;
      };
      coalesceKey: string;
      createdAt: number;
    }
  | {
      id: string;
      kind: 'nutrition.resetTargets';
      coalesceKey: string;
      createdAt: number;
    }
  | {
      id: string;
      kind: 'profile.update';
      payload: ProfileUpdatePayload;
      coalesceKey: string;
      createdAt: number;
    }
  | {
      id: string;
      kind: 'profile.updateTarget';
      payload: { targetWeight?: number; targetSteps?: number; fitnessGoal?: number };
      coalesceKey: string;
      createdAt: number;
    }
  | {
      id: string;
      kind: 'profile.updateBodyCondition';
      payload: { weight?: number; date?: string };
      coalesceKey: string;
      createdAt: number;
    }
  | {
      id: string;
      kind: 'profile.deleteMedia';
      mediaType: 'avatar' | 'wallpaper';
      coalesceKey: string;
      createdAt: number;
    }
  | {
      id: string;
      kind: 'workout.upsertDay';
      dateStr: string;
      payload: Record<string, unknown>;
      coalesceKey: string;
      createdAt: number;
    };

export type OfflineMutationDraft =
  | Omit<Extract<OfflineMutationItem, { kind: 'nutrition.logMeal' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineMutationItem, { kind: 'nutrition.updateMeal' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineMutationItem, { kind: 'nutrition.deleteMeal' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineMutationItem, { kind: 'nutrition.saveTargets' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineMutationItem, { kind: 'nutrition.resetTargets' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineMutationItem, { kind: 'profile.update' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineMutationItem, { kind: 'profile.updateTarget' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineMutationItem, { kind: 'profile.updateBodyCondition' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineMutationItem, { kind: 'profile.deleteMedia' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineMutationItem, { kind: 'workout.upsertDay' }>, 'id' | 'createdAt'>;

interface StoredQueueEnvelope {
  ownerUserId: string | null;
  items: OfflineMutationItem[];
}

export interface OfflineQueueSyncAdapters {
  onTempMealResolved?: (
    targetDate: string,
    tempId: number,
    realId: number,
    todayNutrition?: DailyNutritionSummary,
    weeklyHistory?: WeeklyNutritionPoint[]
  ) => void;
  onWorkoutDaySynced?: (log?: ApiWorkoutLog, thisWeekWorkouts?: Record<string, { name: string; time: string }>) => void;
  onUnauthorized?: () => void;
  onAfterNutritionDrain?: () => Promise<void> | void;
  onAfterProfileDrain?: () => Promise<void> | void;
  onAfterWorkoutDrain?: () => Promise<void> | void;
  onPermanentError?: (message: string) => void;
}

const adapters: OfflineQueueSyncAdapters = {};
const queueListeners = new Set<(count: number) => void>();
let inFlightFlush: Promise<{ drained: number; remaining: number }> | null = null;

export function registerOfflineQueueAdapters(partial: OfflineQueueSyncAdapters): void {
  Object.assign(adapters, partial);
}

export function subscribeOfflineQueueCount(listener: (count: number) => void): () => void {
  queueListeners.add(listener);
  return () => {
    queueListeners.delete(listener);
  };
}

function notifyQueueListeners(count: number): void {
  for (const listener of queueListeners) {
    listener(count);
  }
}

function readQueueItems(): OfflineMutationItem[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<StoredQueueEnvelope> | null;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
      localStorage.removeItem(OFFLINE_QUEUE_STORAGE_KEY);
      return [];
    }
    const currentUserId = getCurrentAuthUserId();
    if (!currentUserId) {
      if (!getAuthToken()) {
        localStorage.removeItem(OFFLINE_QUEUE_STORAGE_KEY);
      }
      return [];
    }
    if (!parsed.ownerUserId || parsed.ownerUserId !== currentUserId) {
      localStorage.removeItem(OFFLINE_QUEUE_STORAGE_KEY);
      return [];
    }
    return parsed.items;
  } catch {
    return [];
  }
}

function writeQueueItems(items: OfflineMutationItem[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const trimmed = items.slice(-MAX_QUEUED_MUTATIONS);
    if (trimmed.length === 0) {
      localStorage.removeItem(OFFLINE_QUEUE_STORAGE_KEY);
    } else {
      const envelope: StoredQueueEnvelope = {
        ownerUserId: getCurrentAuthUserId(),
        items: trimmed,
      };
      localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(envelope));
    }
    notifyQueueListeners(trimmed.length);
  } catch {
    // Bỏ qua lỗi bộ nhớ cục bộ
  }
}

export function getOfflineQueueCount(): number {
  return readQueueItems().length;
}

export function clearOfflineQueue(): void {
  writeQueueItems([]);
}

/**
 * Đưa thao tác đột biến thất bại do rớt mạng vào hàng đợi `localStorage` kèm gộp thông minh để tránh trùng lặp.
 */
export function enqueueOfflineMutation(draft: OfflineMutationDraft): number {
  if (!getAuthToken()) return 0;
  let items = readQueueItems();
  const nextEntry = {
    ...draft,
    id: `mq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  } as OfflineMutationItem;

  // Xử lý gộp cặp thêm/sửa/xóa trên cùng món ăn offline (ID âm)
  if (nextEntry.kind === 'nutrition.updateMeal') {
    const pendingCreateIdx = items.findIndex(
      (i) => i.kind === 'nutrition.logMeal' && i.tempId === nextEntry.mealId
    );
    if (pendingCreateIdx >= 0) {
      const createItem = items[pendingCreateIdx] as Extract<OfflineMutationItem, { kind: 'nutrition.logMeal' }>;
      const { servingDesc, ...restUpdate } = nextEntry.payload;
      items[pendingCreateIdx] = {
        ...createItem,
        payload: {
          ...createItem.payload,
          ...restUpdate,
          ...(servingDesc !== undefined
            ? { servingDesc: servingDesc === null ? undefined : servingDesc }
            : {}),
        },
        createdAt: nextEntry.createdAt,
      };
      writeQueueItems(items);
      return items.length;
    }
    items = items.filter(
      (i) => !(i.kind === 'nutrition.updateMeal' && i.mealId === nextEntry.mealId)
    );
  } else if (nextEntry.kind === 'nutrition.deleteMeal') {
    const hadPendingCreate = items.some(
      (i) => i.kind === 'nutrition.logMeal' && i.tempId === nextEntry.mealId
    );
    if (hadPendingCreate) {
      items = items.filter(
        (i) =>
          !(
            (i.kind === 'nutrition.logMeal' && i.tempId === nextEntry.mealId) ||
            (i.kind === 'nutrition.updateMeal' && i.mealId === nextEntry.mealId)
          )
      );
      writeQueueItems(items);
      return items.length;
    }
    items = items.filter(
      (i) =>
        !(
          (i.kind === 'nutrition.updateMeal' && i.mealId === nextEntry.mealId) ||
          (i.kind === 'nutrition.deleteMeal' && i.mealId === nextEntry.mealId)
        )
    );
  } else if (nextEntry.kind === 'profile.update') {
    const existingIdx = items.findIndex((i) => i.kind === 'profile.update');
    if (existingIdx >= 0) {
      const prev = items[existingIdx] as Extract<OfflineMutationItem, { kind: 'profile.update' }>;
      items[existingIdx] = {
        ...nextEntry,
        payload: { ...prev.payload, ...nextEntry.payload },
      };
      writeQueueItems(items);
      return items.length;
    }
  } else if (nextEntry.kind === 'profile.updateTarget') {
    const existingIdx = items.findIndex((i) => i.kind === 'profile.updateTarget');
    if (existingIdx >= 0) {
      const prev = items[existingIdx] as Extract<OfflineMutationItem, { kind: 'profile.updateTarget' }>;
      items[existingIdx] = {
        ...nextEntry,
        payload: { ...prev.payload, ...nextEntry.payload },
      };
      writeQueueItems(items);
      return items.length;
    }
  } else if (nextEntry.coalesceKey) {
    items = items.filter((i) => i.coalesceKey !== nextEntry.coalesceKey);
  }

  items.push(nextEntry);
  writeQueueItems(items);
  return items.length;
}

async function executeQueuedMutation(item: OfflineMutationItem): Promise<number | null> {
  switch (item.kind) {
    case 'nutrition.logMeal': {
      const res = await nutritionService.logMeal(item.payload);
      if (res.log?.id) {
        adapters.onTempMealResolved?.(
          item.targetDate,
          item.tempId,
          res.log.id,
          res.todayNutrition,
          res.weeklyHistory
        );
        return res.log.id;
      }
      return null;
    }
    case 'nutrition.updateMeal':
      await nutritionService.updateMeal(item.mealId, item.payload);
      return null;
    case 'nutrition.deleteMeal':
      await nutritionService.deleteMeal(item.mealId);
      return null;
    case 'nutrition.saveTargets':
      await nutritionService.saveMacroTargets(item.payload);
      return null;
    case 'nutrition.resetTargets':
      await nutritionService.saveMacroTargets({ resetNutritionTargets: true });
      return null;
    case 'profile.update':
      await userService.updateProfile(item.payload);
      return null;
    case 'profile.updateTarget':
      await userService.updateTarget(item.payload);
      return null;
    case 'profile.updateBodyCondition':
      await userService.updateBodyCondition(item.payload);
      return null;
    case 'profile.deleteMedia':
      await userService.deleteMedia(item.mediaType);
      return null;
    case 'workout.upsertDay': {
      const res = await fetch(`${USER_API}/workout/by-date/${encodeURIComponent(item.dateStr)}`, {
        method: 'PUT',
        headers: buildAuthHeaders(),
        body: JSON.stringify(item.payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || `Request failed (${res.status})`) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }
      adapters.onWorkoutDaySynced?.(data.log, data.thisWeekWorkouts);
      return null;
    }
  }
}

/**
 * Tuần tự đồng bộ lại toàn bộ hàng đợi thay đổi khi có kết nối mạng trở lại.
 */
export async function flushOfflineQueue(): Promise<{ drained: number; remaining: number }> {
  if (!getAuthToken()) {
    return { drained: 0, remaining: 0 };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { drained: 0, remaining: getOfflineQueueCount() };
  }
  if (inFlightFlush) {
    return inFlightFlush;
  }
  if (readQueueItems().length === 0) {
    return { drained: 0, remaining: 0 };
  }

  let task: Promise<{ drained: number; remaining: number }> | null = null;
  task = (async () => {
    let drained = 0;
    const touched = { nutrition: false, profile: false, workout: false };

    while (true) {
      const items = readQueueItems();
      if (items.length === 0) break;

      const current = items[0];
      try {
        const resolvedId = await executeQueuedMutation(current);
        drained += 1;
        if (current.kind.startsWith('nutrition.')) touched.nutrition = true;
        if (current.kind.startsWith('profile.')) touched.profile = true;
        if (current.kind.startsWith('workout.')) touched.workout = true;

        let remaining = readQueueItems().filter((i) => i.id !== current.id);
        if (current.kind === 'nutrition.logMeal' && resolvedId !== null) {
          remaining = remaining.map((i) => {
            if ((i.kind === 'nutrition.updateMeal' || i.kind === 'nutrition.deleteMeal') && i.mealId === current.tempId) {
              return { ...i, mealId: resolvedId };
            }
            return i;
          });
        }
        writeQueueItems(remaining);
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          break;
        }
        const status =
          typeof err === 'object' && err !== null && 'status' in err
            ? (err as { status?: number }).status
            : undefined;
        if (status === 401) {
          clearOfflineQueue();
          adapters.onUnauthorized?.();
          return { drained, remaining: 0 };
        }
        // Lỗi nghiệp vụ cố định -> gỡ item lỗi khỏi hàng đợi để không kẹt các thay đổi tiếp theo
        writeQueueItems(readQueueItems().filter((i) => i.id !== current.id));
        const msg = err instanceof Error ? err.message : 'Failed to sync offline change';
        adapters.onPermanentError?.(msg);
      }
    }

    const remaining = readQueueItems().length;
    if (task && inFlightFlush === task) {
      inFlightFlush = null;
    }

    if (drained > 0 && remaining === 0) {
      await Promise.allSettled([
        touched.nutrition ? Promise.resolve(adapters.onAfterNutritionDrain?.()) : Promise.resolve(),
        touched.profile ? Promise.resolve(adapters.onAfterProfileDrain?.()) : Promise.resolve(),
        touched.workout ? Promise.resolve(adapters.onAfterWorkoutDrain?.()) : Promise.resolve(),
      ]);
    }

    return { drained, remaining: readQueueItems().length };
  })();

  inFlightFlush = task;
  task.finally(() => {
    if (task && inFlightFlush === task) {
      inFlightFlush = null;
    }
  }).catch(() => {});
  return task;
}
