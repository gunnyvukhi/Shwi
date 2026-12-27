import type {
  DailyNutritionSummary,
  NutritionTargets,
  WeeklyNutritionPoint,
} from '../types/nutrition';
import type { User } from '../types/user';
import type { ApiWorkoutLog, WeeklyScheduleDay, WorkoutRoutine } from '../types/workout';
import { getCurrentAuthUserId } from '../utils/workoutStorage';
import { CLIENT_SYNC_ID } from './apiClient';

export const CROSS_TAB_CHANNEL_NAME = 'shwi_realtime_sync_v1';
export const CROSS_TAB_STORAGE_KEY = 'shwi_cross_tab_event_v1';

const TAB_ID = CLIENT_SYNC_ID;

export interface NutritionSyncPayload {
  dateStr?: string;
  summary?: DailyNutritionSummary;
  weeklyHistory?: WeeklyNutritionPoint[];
  targets?: NutritionTargets | null;
}

export interface WorkoutSyncPayload {
  routines: WorkoutRoutine[];
  activeRoutineId: string | null;
  schedulesByWeek: Record<string, WeeklyScheduleDay[]>;
  completedWorkouts: ApiWorkoutLog[];
  completedWorkoutsTotal: number;
  completedWorkoutsHasMore: boolean;
  hasLoadedPlans: boolean;
  hasLoadedCompletedWorkouts: boolean;
}

export interface CrossTabPayloads {
  'nutrition:sync': NutritionSyncPayload;
  'auth:user-sync': { user: User };
  'workout:sync': WorkoutSyncPayload;
  'biometrics:rhr-sync': { rhr: number | null };
  'auth:logout': Record<string, never>;
}

export type CrossTabEventType = keyof CrossTabPayloads;

interface CrossTabEnvelope<T extends CrossTabEventType = CrossTabEventType> {
  tabId: string;
  ownerUserId: string | null;
  type: T;
  payload: CrossTabPayloads[T];
  ts: number;
}

type HandlerMap = {
  [K in CrossTabEventType]?: Set<(payload: CrossTabPayloads[K]) => void>;
};

const handlers: HandlerMap = {};
let channel: BroadcastChannel | null = null;
let initialized = false;
let applyingDepth = 0;

/**
 * Cho biết store hiện tại đang áp dụng thông điệp đồng bộ từ tab khác để tránh lặp vòng broadcast.
 */
export function isApplyingCrossTabMessage(): boolean {
  return applyingDepth > 0;
}

/**
 * Đăng ký hàm xử lý cho từng loại sự kiện đồng bộ giữa các tab trình duyệt (tách rời theo chủ đề để tránh import vòng).
 */
export function registerCrossTabHandlers<T extends CrossTabEventType>(
  type: T,
  handler: (payload: CrossTabPayloads[T]) => void
): () => void {
  let set = handlers[type] as Set<(payload: CrossTabPayloads[T]) => void> | undefined;
  if (!set) {
    set = new Set();
    (handlers as Record<CrossTabEventType, unknown>)[type] = set;
  }
  set.add(handler);
  return () => {
    set?.delete(handler);
  };
}

function handleIncomingEnvelope(envelope: CrossTabEnvelope | null | undefined): void {
  if (!envelope || typeof envelope !== 'object') return;
  if (envelope.tabId === TAB_ID) return;
  if (envelope.payload === null || typeof envelope.payload !== 'object') return;

  const currentUserId = getCurrentAuthUserId();
  if (envelope.type !== 'auth:logout') {
    if (!envelope.ownerUserId || !currentUserId || envelope.ownerUserId !== currentUserId) {
      return;
    }
  }

  const eventType = envelope.type;
  const targetHandlers = handlers[eventType] as
    | Set<(payload: CrossTabPayloads[typeof eventType]) => void>
    | undefined;
  if (!targetHandlers || targetHandlers.size === 0) return;

  applyingDepth += 1;
  try {
    for (const fn of targetHandlers) {
      fn(envelope.payload);
    }
  } finally {
    applyingDepth -= 1;
  }
}

/**
 * Phát sự kiện thay đổi dữ liệu thời gian thực tới mọi tab khác cùng phiên đăng nhập.
 */
export function broadcastCrossTabEvent<T extends CrossTabEventType>(
  type: T,
  payload: CrossTabPayloads[T]
): void {
  if (applyingDepth > 0 || typeof window === 'undefined') return;

  const envelope: CrossTabEnvelope<T> = {
    tabId: TAB_ID,
    ownerUserId: getCurrentAuthUserId(),
    type,
    payload,
    ts: Date.now(),
  };

  if (channel) {
    try {
      channel.postMessage(envelope);
      return;
    } catch {
      // Dự phòng qua localStorage nếu BroadcastChannel bị đóng hoặc lỗi
    }
  }

  if (window.localStorage) {
    try {
      localStorage.setItem(CROSS_TAB_STORAGE_KEY, JSON.stringify(envelope));
      localStorage.removeItem(CROSS_TAB_STORAGE_KEY);
    } catch {
      // Bỏ qua lỗi bộ nhớ cục bộ
    }
  }
}

/**
 * Khởi tạo kênh đồng bộ giữa các tab trình duyệt (`BroadcastChannel` kết hợp dự phòng sự kiện `storage`).
 */
export function initCrossTabSync(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(CROSS_TAB_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<CrossTabEnvelope>) => {
        handleIncomingEnvelope(event.data);
      };
    } catch {
      channel = null;
    }
  }

  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key !== CROSS_TAB_STORAGE_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue) as CrossTabEnvelope;
      handleIncomingEnvelope(parsed);
    } catch {
      // Bỏ qua JSON hỏng
    }
  });
}
