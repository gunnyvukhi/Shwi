import { preloadAppRouteChunks } from '../routes/routeLoaders';
import { registerStoreReset } from '../store/resetRegistry';
import { getUserMutationEpoch, useAuthStore } from '../store/useAuthStore';
import { getNutritionMutationEpoch, useNutritionStore } from '../store/useNutritionStore';
import { getCompletedMutationEpoch, useWorkoutStore } from '../store/useWorkoutStore';
import { formatDateIso, getMondayOfWeek, getTodayIso } from '../utils/dateUtils';
import { getAuthToken } from './apiClient';
import { flushOfflineQueue, getOfflineQueueCount } from './offlineMutationQueue';
import { userService } from './userService';
import { workoutService } from './workoutService';

const PREFETCH_COOLDOWN_MS = 20_000;

let prefetchGeneration = 0;
let lastPrefetchAt = 0;
let inFlightBootstrap: Promise<void> | null = null;
let inFlightBackground: Promise<void> | null = null;

/**
 * Tải gộp toàn bộ dữ liệu khởi tạo cho Dashboard và các trang khác theo 2 pha:
 * - Pha 1: Gọi duy nhất endpoint `/api/user/bootstrap` để nhận và hydrate đồng thời hồ sơ (`user` + `movement`),
 *   lịch tập tuần hiện tại, danh sách kế hoạch tập, trang 1 lịch sử buổi tập và dữ liệu dinh dưỡng 7 ngày.
 * - Pha 2 (Chạy ngầm): Nạp thư viện bài tập (`localStorage` 24h) và tải sẵn JS chunk của các route còn lại.
 */
export function prefetchFromDashboard(options?: { force?: boolean }): Promise<void> {
  if (!getAuthToken()) return Promise.resolve();

  const force = Boolean(options?.force);
  const now = Date.now();
  const workoutState = useWorkoutStore.getState();
  const nutritionState = useNutritionStore.getState();
  const authState = useAuthStore.getState();
  const todayIso = getTodayIso();

  const hasWarmCache = Boolean(
    authState.user &&
      workoutService.hasCachedWeekSchedule(0) &&
      workoutState.hasLoadedCompletedWorkouts &&
      workoutState.hasLoadedPlans &&
      nutritionState.dailyByDate[todayIso]
  );

  // Pha 2: luôn đảm bảo danh mục bài tập (localStorage 24h) & mã JS các route khác được tải sẵn khi rảnh
  if (!inFlightBackground) {
    preloadAppRouteChunks();
    const bgTask = Promise.allSettled([useWorkoutStore.getState().ensureExerciseCatalog()])
      .then(() => undefined)
      .finally(() => {
        if (inFlightBackground === bgTask) {
          inFlightBackground = null;
        }
      });
    inFlightBackground = bgTask;
  }

  if (!force && hasWarmCache && now - lastPrefetchAt < PREFETCH_COOLDOWN_MS) {
    return Promise.resolve();
  }

  if (inFlightBootstrap) {
    return hasWarmCache ? Promise.resolve() : inFlightBootstrap;
  }

  const monday = getMondayOfWeek(0);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const mondayIso = formatDateIso(monday);
  const sundayIso = formatDateIso(sunday);

  const genAtStart = prefetchGeneration;
  const userEpochAtStart = getUserMutationEpoch();
  const weekEpochAtStart = workoutService.getScheduleMutationEpoch();
  const planEpochAtStart = workoutService.getPlanMutationEpoch();
  const completedEpochAtStart = getCompletedMutationEpoch();
  const nutritionEpochAtStart = getNutritionMutationEpoch();

  lastPrefetchAt = now;

  const task = (async () => {
    try {
      if (getOfflineQueueCount() > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        await flushOfflineQueue();
      }
      const boot = await userService.getBootstrap({
        today: todayIso,
        startDate: mondayIso,
        endDate: sundayIso,
        nutritionDays: 7,
        completedLimit: 50,
      });
      if (genAtStart !== prefetchGeneration) return;

      useAuthStore.getState().hydrateUserFromBootstrap(boot.user, userEpochAtStart);
      if (boot.workoutPlans?.plans) {
        workoutService.hydratePlansFromBootstrap(
          boot.workoutPlans.plans,
          boot.workoutPlans.activePlanId,
          planEpochAtStart
        );
      }
      if (boot.workoutSchedule) {
        workoutService.hydrateScheduleFromBootstrap(
          monday,
          boot.workoutSchedule,
          weekEpochAtStart,
          planEpochAtStart
        );
      }
      if (boot.completedWorkouts) {
        useWorkoutStore
          .getState()
          .hydrateCompletedWorkoutsFromBootstrap(boot.completedWorkouts, completedEpochAtStart);
      }
      if (boot.nutrition?.summary) {
        useNutritionStore
          .getState()
          .hydrateNutritionFromBootstrap(
            boot.today || todayIso,
            boot.nutrition.summary,
            boot.nutrition.weeklyHistory || [],
            nutritionEpochAtStart
          );
      }
    } catch (err: unknown) {
      if (genAtStart !== prefetchGeneration) return;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? (err as { status?: number }).status
          : undefined;
      if (status === 401) {
        useAuthStore.getState().logout();
      }
    }
  })();

  inFlightBootstrap = task;
  task.finally(() => {
    if (inFlightBootstrap === task) {
      inFlightBootstrap = null;
    }
  }).catch(() => {});

  // Nếu đã có cache đầy đủ trong sessionStorage, hiển thị Dashboard ngay và để bootstrap tự cập nhật nền
  return hasWarmCache ? Promise.resolve() : task;
}

registerStoreReset(() => {
  prefetchGeneration += 1;
  lastPrefetchAt = 0;
  inFlightBootstrap = null;
  inFlightBackground = null;
});
