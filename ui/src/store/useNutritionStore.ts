import { create } from 'zustand';
import { getAuthToken, isOfflineOrNetworkError } from '../services/apiClient';
import {
  broadcastCrossTabEvent,
  isApplyingCrossTabMessage,
  registerCrossTabHandlers,
} from '../services/crossTabSync';
import { nutritionService } from '../services/nutritionService';
import {
  enqueueOfflineMutation,
  flushOfflineQueue,
  getOfflineQueueCount,
  registerOfflineQueueAdapters,
} from '../services/offlineMutationQueue';
import type {
  CreateMealPayload,
  DailyNutritionSummary,
  MealLogItem,
  NutritionTargets,
  UpdateMealPayload,
  WeeklyNutritionPoint,
} from '../types/nutrition';
import { getTodayIso } from '../utils/dateUtils';
import { round1 } from '../utils/numberUtils';
import {
  buildEmptyNutritionWeek,
  computeProfileMacroTargets,
} from '../utils/nutritionEstimator';
import {
  clearNutritionDataFromStorage,
  loadNutritionDataFromStorage,
  saveNutritionDataToStorage,
  type NutritionFilterSlot,
} from '../utils/nutritionStorage';
import { getCurrentAuthUserId } from '../utils/workoutStorage';
import { bumpUserMutationEpoch, useAuthStore } from './useAuthStore';
import { registerStoreReset } from './resetRegistry';

export interface NutritionToast {
  type: 'success' | 'error';
  text: string;
}

interface NutritionStoreState {
  selectedDate: string;
  filterSlot: NutritionFilterSlot;
  dailyByDate: Record<string, DailyNutritionSummary>;
  weeklyHistoryByDate: Record<string, WeeklyNutritionPoint[]>;
  targets: NutritionTargets | null;
  loadingDates: Record<string, boolean>;
  toast: NutritionToast | null;
}

interface NutritionStoreActions {
  setSelectedDate: (dateStr: string) => void;
  setFilterSlot: (slot: NutritionFilterSlot) => void;
  hydrateNutritionFromBootstrap: (
    dateStr: string,
    summary: DailyNutritionSummary,
    weeklyHistory: WeeklyNutritionPoint[],
    epochAtStart: number
  ) => void;
  fetchDailyNutrition: (
    dateStr: string,
    days?: number,
    options?: { force?: boolean }
  ) => Promise<void>;
  syncTargetsLocally: (nextTargets: NutritionTargets) => void;
  logMealOptimistic: (
    payload: CreateMealPayload,
    messages: { success: (name: string) => string; error: string }
  ) => void;
  updateMealOptimistic: (
    mealId: number,
    payload: UpdateMealPayload,
    targetDate: string,
    messages: { success: (name: string) => string; error: string }
  ) => void;
  deleteMealOptimistic: (
    mealId: number,
    targetDate: string,
    messages: { success: string; error: string }
  ) => void;
  saveTargetsOptimistic: (
    payload: {
      targetCalories: number;
      targetProtein: number;
      targetCarbs: number;
      targetFat: number;
    },
    messages: { success: string; error: string }
  ) => void;
  resetTargetsOptimistic: (messages: { success: string; error: string }) => void;
  showToast: (type: 'success' | 'error', text: string) => void;
  resetNutritionStore: () => void;
}

export type NutritionStore = NutritionStoreState & NutritionStoreActions;

let nutritionMutationEpoch = 0;
let resetGeneration = 0;
let isResetting = false;
let toastTimerId: number | null = null;
const inFlightDateFetches = new Map<string, Promise<void>>();
const pendingMealCreates = new Map<
  number,
  Promise<{ serverId: number | null; queuedOffline: boolean }>
>();

let lastBroadcastDaily: Record<string, DailyNutritionSummary> | null = null;
let lastBroadcastWeekly: Record<string, WeeklyNutritionPoint[]> | null = null;
let lastBroadcastTargets: NutritionTargets | null = null;

/**
 * Lấy epoch hiện tại của store Dinh dưỡng để tránh payload bootstrap/GET cũ ghi đè thao tác mới hơn.
 */
export function getNutritionMutationEpoch(): number {
  return nutritionMutationEpoch;
}

function persistNutritionState(state: NutritionStoreState): void {
  if (isResetting || !getAuthToken()) return;
  saveNutritionDataToStorage({
    ownerUserId: getCurrentAuthUserId(),
    savedTodayIso: getTodayIso(),
    selectedDate: state.selectedDate,
    filterSlot: state.filterSlot,
    dailyByDate: state.dailyByDate,
    weeklyHistoryByDate: state.weeklyHistoryByDate,
    targets: state.targets,
    updatedAt: Date.now(),
  });

  const dataChanged =
    state.dailyByDate !== lastBroadcastDaily ||
    state.weeklyHistoryByDate !== lastBroadcastWeekly ||
    state.targets !== lastBroadcastTargets;

  if (dataChanged) {
    const prevDaily = lastBroadcastDaily || {};
    const prevWeekly = lastBroadcastWeekly || {};
    let changedDate: string | undefined;

    if (
      state.dailyByDate[state.selectedDate] !== prevDaily[state.selectedDate] ||
      state.weeklyHistoryByDate[state.selectedDate] !== prevWeekly[state.selectedDate]
    ) {
      changedDate = state.selectedDate;
    } else {
      for (const key of Object.keys(state.dailyByDate)) {
        if (state.dailyByDate[key] !== prevDaily[key]) {
          changedDate = key;
          break;
        }
      }
      if (!changedDate) {
        for (const key of Object.keys(state.weeklyHistoryByDate)) {
          if (state.weeklyHistoryByDate[key] !== prevWeekly[key]) {
            changedDate = key;
            break;
          }
        }
      }
    }
    lastBroadcastDaily = state.dailyByDate;
    lastBroadcastWeekly = state.weeklyHistoryByDate;
    lastBroadcastTargets = state.targets;

    if (!isApplyingCrossTabMessage()) {
      broadcastCrossTabEvent('nutrition:sync', {
        dateStr: changedDate,
        summary: changedDate ? state.dailyByDate[changedDate] : undefined,
        weeklyHistory: changedDate ? state.weeklyHistoryByDate[changedDate] : undefined,
        targets: state.targets,
      });
    }
  }
}

function buildEmptySummary(dateStr: string, targets?: NutritionTargets): DailyNutritionSummary {
  return {
    date: dateStr,
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fiber: 0,
    mealCount: 0,
    targets,
    meals: [],
  };
}

function recomputeSummaryFromMeals(
  dateStr: string,
  meals: MealLogItem[],
  targets?: NutritionTargets
): DailyNutritionSummary {
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let fiber = 0;

  for (const m of meals) {
    calories += Number(m.calories) || 0;
    protein += Number(m.protein) || 0;
    carbs += Number(m.carbs) || 0;
    fat += Number(m.fat) || 0;
    fiber += Number(m.fiber) || 0;
  }

  return {
    date: dateStr,
    calories: round1(calories),
    protein: round1(protein),
    carbs: round1(carbs),
    fat: round1(fat),
    fiber: round1(fiber),
    mealCount: meals.length,
    targets,
    meals,
  };
}

function patchWeeklyMapsForDate(
  weeklyMap: Record<string, WeeklyNutritionPoint[]>,
  summary: DailyNutritionSummary
): Record<string, WeeklyNutritionPoint[]> {
  const nextMap: Record<string, WeeklyNutritionPoint[]> = {};
  const entries = Object.entries(weeklyMap);
  for (const [endDate, points] of entries) {
    nextMap[endDate] = points.map((pt) =>
      pt.date === summary.date
        ? {
            ...pt,
            calories: summary.calories,
            protein: summary.protein,
            carbs: summary.carbs,
            fat: summary.fat,
            fiber: summary.fiber ?? 0,
            mealCount: summary.mealCount,
          }
        : pt
    );
  }
  if (!nextMap[summary.date]) {
    nextMap[summary.date] = buildEmptyNutritionWeek(summary.date).map((pt) =>
      pt.date === summary.date
        ? {
            ...pt,
            calories: summary.calories,
            protein: summary.protein,
            carbs: summary.carbs,
            fat: summary.fat,
            fiber: summary.fiber ?? 0,
            mealCount: summary.mealCount,
          }
        : pt
    );
  }
  return nextMap;
}

function syncSummaryToAuthStoreIfToday(summary: DailyNutritionSummary): void {
  if (summary.date !== getTodayIso()) return;
  const auth = useAuthStore.getState();
  if (!auth.user) return;
  auth.updateUser(
    {
      ...auth.user,
      nutrition: {
        ...auth.user.nutrition,
        date: summary.date,
        calories: summary.calories,
        protein: summary.protein,
        carbs: summary.carbs,
        fat: summary.fat,
        fiber: summary.fiber,
        mealCount: summary.mealCount,
        targets: summary.targets ?? auth.user.nutrition?.targets,
        meals: summary.meals,
      },
    },
    { silentBroadcast: true }
  );
}

function syncTargetsToAuthStore(nextTargets: NutritionTargets): void {
  const auth = useAuthStore.getState();
  if (!auth.user) return;
  auth.updateUser(
    {
      ...auth.user,
      profile: {
        ...auth.user.profile,
        targetCalories: nextTargets.isCustom ? nextTargets.calories : null,
        targetProtein: nextTargets.isCustom ? nextTargets.protein : null,
        targetCarbs: nextTargets.isCustom ? nextTargets.carbs : null,
        targetFat: nextTargets.isCustom ? nextTargets.fat : null,
      },
      nutrition: {
        ...auth.user.nutrition,
        targets: nextTargets,
      },
    },
    { silentBroadcast: true }
  );
}

function createInitialState(): NutritionStoreState {
  const todayIso = getTodayIso();
  const stored = loadNutritionDataFromStorage();
  const authUser = useAuthStore.getState().user;

  const dailyByDate: Record<string, DailyNutritionSummary> = stored?.dailyByDate
    ? { ...stored.dailyByDate }
    : {};
  const weeklyHistoryByDate: Record<string, WeeklyNutritionPoint[]> = stored?.weeklyHistoryByDate
    ? { ...stored.weeklyHistoryByDate }
    : {};

  let targets: NutritionTargets | null = stored?.targets ?? null;

  if (!dailyByDate[todayIso] && authUser?.nutrition?.date === todayIso) {
    const authNut = authUser.nutrition;
    const seedTargets = authNut.targets ?? computeProfileMacroTargets(authUser);
    dailyByDate[todayIso] = {
      date: authNut.date,
      calories: authNut.calories || 0,
      protein: authNut.protein || 0,
      carbs: authNut.carbs || 0,
      fat: authNut.fat || 0,
      fiber: authNut.fiber || 0,
      mealCount: authNut.mealCount || 0,
      targets: seedTargets,
      meals: Array.isArray(authNut.meals) ? authNut.meals : [],
    };
    if (!targets && seedTargets) {
      targets = seedTargets;
    }
  }

  return {
    selectedDate: stored?.selectedDate || todayIso,
    filterSlot: stored?.filterSlot || 'all',
    dailyByDate,
    weeklyHistoryByDate,
    targets,
    loadingDates: {},
    toast: null,
  };
}

/**
 * Store Zustand quản lý toàn bộ dữ liệu dinh dưỡng theo ngày, lịch sử 7 ngày, mục tiêu macro
 * và đồng bộ tự động xuống `sessionStorage` kết hợp cập nhật lạc quan (optimistic update).
 */
export const useNutritionStore = create<NutritionStore>((set, get) => {
  const setAndPersist = (partial: Partial<NutritionStoreState>) => {
    set(partial);
    persistNutritionState(get());
  };

  const showToast = (type: 'success' | 'error', text: string) => {
    set({ toast: { type, text } });
    if (typeof window === 'undefined') return;
    if (toastTimerId !== null) {
      window.clearTimeout(toastTimerId);
    }
    toastTimerId = window.setTimeout(() => {
      set({ toast: null });
      toastTimerId = null;
    }, 3500);
  };

  return {
    ...createInitialState(),

    showToast,

    setSelectedDate: (dateStr) => {
      if (!dateStr) return;
      setAndPersist({ selectedDate: dateStr });
      if (!get().dailyByDate[dateStr]) {
        void get().fetchDailyNutrition(dateStr, 7);
      } else {
        // Làm mới ngầm để đồng bộ dữ liệu mới nhất nếu mở lại ngày đã cache
        void get().fetchDailyNutrition(dateStr, 7, { force: true });
      }
    },

    setFilterSlot: (slot) => {
      setAndPersist({ filterSlot: slot });
    },

    hydrateNutritionFromBootstrap: (dateStr, summary, weeklyHistory, epochAtStart) => {
      if (!dateStr || !summary) return;
      const resolvedHistory =
        weeklyHistory.length > 0 ? weeklyHistory : buildEmptyNutritionWeek(dateStr);

      if (nutritionMutationEpoch === epochAtStart) {
        setAndPersist({
          dailyByDate: { ...get().dailyByDate, [dateStr]: summary },
          weeklyHistoryByDate: { ...get().weeklyHistoryByDate, [dateStr]: resolvedHistory },
          targets: summary.targets ?? get().targets,
        });
      } else if (!get().dailyByDate[dateStr]) {
        setAndPersist({
          dailyByDate: { ...get().dailyByDate, [dateStr]: summary },
          weeklyHistoryByDate: { ...get().weeklyHistoryByDate, [dateStr]: resolvedHistory },
        });
      }
    },

    syncTargetsLocally: (nextTargets) => {
      const prevDaily = get().dailyByDate;
      const nextDaily: Record<string, DailyNutritionSummary> = {};
      for (const [d, summary] of Object.entries(prevDaily)) {
        nextDaily[d] = { ...summary, targets: nextTargets };
      }
      setAndPersist({
        targets: nextTargets,
        dailyByDate: nextDaily,
      });
    },

    fetchDailyNutrition: async (dateStr, days = 7, options) => {
      if (!getAuthToken()) return;
      const force = Boolean(options?.force);
      const existing = inFlightDateFetches.get(dateStr);
      if (existing) return existing;

      if (!force && get().dailyByDate[dateStr] && get().weeklyHistoryByDate[dateStr]) {
        return;
      }

      const genAtStart = resetGeneration;
      const epochAtStart = nutritionMutationEpoch;

      if (!get().dailyByDate[dateStr]) {
        set((state) => ({
          loadingDates: { ...state.loadingDates, [dateStr]: true },
        }));
      }

      const task = (async () => {
        try {
          if (force && getOfflineQueueCount() > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
            await flushOfflineQueue();
          }
          const res = await nutritionService.getDailyNutrition(dateStr, days);
          if (genAtStart !== resetGeneration) return;

          const resolvedHistory =
            res.weeklyHistory.length > 0 ? res.weeklyHistory : buildEmptyNutritionWeek(dateStr);

          if (nutritionMutationEpoch === epochAtStart) {
            const nextDaily = {
              ...get().dailyByDate,
              [dateStr]: res.nutrition,
            };
            const nextWeekly = {
              ...get().weeklyHistoryByDate,
              [dateStr]: resolvedHistory,
            };
            const nextTargets = res.nutrition?.targets ?? get().targets;
            setAndPersist({
              dailyByDate: nextDaily,
              weeklyHistoryByDate: nextWeekly,
              targets: nextTargets,
            });
            syncSummaryToAuthStoreIfToday(res.nutrition);
          } else if (!get().dailyByDate[dateStr]) {
            const nextDaily = { ...get().dailyByDate, [dateStr]: res.nutrition };
            const nextWeekly = { ...get().weeklyHistoryByDate, [dateStr]: resolvedHistory };
            setAndPersist({ dailyByDate: nextDaily, weeklyHistoryByDate: nextWeekly });
          }
        } catch {
          if (genAtStart !== resetGeneration) return;
          if (!get().dailyByDate[dateStr]) {
            const fallbackTargets =
              get().targets ?? computeProfileMacroTargets(useAuthStore.getState().user);
            setAndPersist({
              dailyByDate: {
                ...get().dailyByDate,
                [dateStr]: buildEmptySummary(dateStr, fallbackTargets),
              },
              weeklyHistoryByDate: {
                ...get().weeklyHistoryByDate,
                [dateStr]: get().weeklyHistoryByDate[dateStr] ?? buildEmptyNutritionWeek(dateStr),
              },
            });
          }
        } finally {
          inFlightDateFetches.delete(dateStr);
          if (genAtStart === resetGeneration) {
            set((state) => {
              const nextLoading = { ...state.loadingDates };
              delete nextLoading[dateStr];
              return { loadingDates: nextLoading };
            });
          }
        }
      })();

      inFlightDateFetches.set(dateStr, task);
      return task;
    },

    logMealOptimistic: (payload, messages) => {
      const genAtStart = resetGeneration;
      nutritionMutationEpoch += 1;
      bumpUserMutationEpoch();
      const epochAtCall = nutritionMutationEpoch;

      const targetDate = payload.date || get().selectedDate || getTodayIso();
      const snapshotDaily = get().dailyByDate;
      const snapshotWeekly = get().weeklyHistoryByDate;
      const snapshotTargets = get().targets;
      const snapshotUser = useAuthStore.getState().user;

      const resolvedTargets =
        snapshotTargets ??
        snapshotDaily[targetDate]?.targets ??
        computeProfileMacroTargets(snapshotUser);

      const tempId = -(Date.now() * 1000 + Math.floor(Math.random() * 1000));
      const optimisticMeal: MealLogItem = {
        id: tempId,
        mealName: payload.mealName,
        mealType: payload.mealType,
        servingDesc: payload.servingDesc ?? null,
        calories: round1(Number(payload.calories) || 0),
        protein: round1(Number(payload.protein) || 0),
        carbs: round1(Number(payload.carbs) || 0),
        fat: round1(Number(payload.fat) || 0),
        fiber: round1(Number(payload.fiber) || 0),
        source: payload.source || 'catalog',
        timeEaten: payload.timeEaten || '',
        dateEaten: targetDate,
      };

      const prevSummary = snapshotDaily[targetDate] ?? buildEmptySummary(targetDate, resolvedTargets);
      const nextMeals = [...prevSummary.meals, optimisticMeal];
      const nextSummary = recomputeSummaryFromMeals(targetDate, nextMeals, resolvedTargets);

      setAndPersist({
        dailyByDate: { ...snapshotDaily, [targetDate]: nextSummary },
        weeklyHistoryByDate: patchWeeklyMapsForDate(snapshotWeekly, nextSummary),
        targets: resolvedTargets,
      });
      syncSummaryToAuthStoreIfToday(nextSummary);
      showToast('success', messages.success(payload.mealName));

      const createPromise: Promise<{ serverId: number | null; queuedOffline: boolean }> = (async () => {
        try {
          const res = await nutritionService.logMeal(payload);
          if (genAtStart !== resetGeneration) return { serverId: null, queuedOffline: false };

          const realId = res.log?.id ?? null;
          if (nutritionMutationEpoch === epochAtCall && res.todayNutrition) {
            setAndPersist({
              dailyByDate: {
                ...get().dailyByDate,
                [targetDate]: res.todayNutrition,
              },
              weeklyHistoryByDate:
                res.weeklyHistory.length > 0
                  ? { ...get().weeklyHistoryByDate, [targetDate]: res.weeklyHistory }
                  : get().weeklyHistoryByDate,
              targets: res.todayNutrition.targets ?? get().targets,
            });
            syncSummaryToAuthStoreIfToday(res.todayNutrition);
          } else if (realId !== null) {
            // Có thao tác mới hơn diễn ra trong lúc đang lưu: chỉ thay tempId bằng ID thật của server
            const curSummary = get().dailyByDate[targetDate];
            if (curSummary) {
              const swappedMeals = curSummary.meals.map((m) =>
                m.id === tempId ? { ...m, id: realId } : m
              );
              const updatedSummary = { ...curSummary, meals: swappedMeals };
              setAndPersist({
                dailyByDate: { ...get().dailyByDate, [targetDate]: updatedSummary },
              });
              syncSummaryToAuthStoreIfToday(updatedSummary);
            }
          }
          return { serverId: realId, queuedOffline: false };
        } catch (err) {
          if (genAtStart !== resetGeneration) return { serverId: null, queuedOffline: false };
          if (isOfflineOrNetworkError(err)) {
            enqueueOfflineMutation({
              kind: 'nutrition.logMeal',
              tempId,
              targetDate,
              payload,
            });
            return { serverId: null, queuedOffline: true };
          }
          setAndPersist({
            dailyByDate: snapshotDaily,
            weeklyHistoryByDate: snapshotWeekly,
            targets: snapshotTargets,
          });
          if (snapshotUser) {
            useAuthStore.getState().updateUser(snapshotUser);
          }
          showToast('error', messages.error);
          return { serverId: null, queuedOffline: false };
        } finally {
          pendingMealCreates.delete(tempId);
        }
      })();

      pendingMealCreates.set(tempId, createPromise);
    },

    updateMealOptimistic: (mealId, payload, targetDate, messages) => {
      const genAtStart = resetGeneration;
      nutritionMutationEpoch += 1;
      bumpUserMutationEpoch();
      const epochAtCall = nutritionMutationEpoch;

      const snapshotDaily = get().dailyByDate;
      const snapshotWeekly = get().weeklyHistoryByDate;
      const snapshotTargets = get().targets;
      const snapshotUser = useAuthStore.getState().user;

      const prevSummary = snapshotDaily[targetDate];
      if (!prevSummary) return;

      const targetMeal = prevSummary.meals.find((m) => m.id === mealId);
      const nextMeals = prevSummary.meals.map((m) =>
        m.id === mealId
          ? {
              ...m,
              ...(payload.mealName !== undefined ? { mealName: payload.mealName } : {}),
              ...(payload.mealType !== undefined ? { mealType: payload.mealType } : {}),
              ...(payload.servingDesc !== undefined ? { servingDesc: payload.servingDesc } : {}),
              ...(payload.calories !== undefined ? { calories: round1(payload.calories) } : {}),
              ...(payload.protein !== undefined ? { protein: round1(payload.protein) } : {}),
              ...(payload.carbs !== undefined ? { carbs: round1(payload.carbs) } : {}),
              ...(payload.fat !== undefined ? { fat: round1(payload.fat) } : {}),
              ...(payload.fiber !== undefined ? { fiber: round1(payload.fiber) } : {}),
              ...(payload.source !== undefined ? { source: payload.source } : {}),
            }
          : m
      );
      const resolvedTargets = snapshotTargets ?? prevSummary.targets;
      const nextSummary = recomputeSummaryFromMeals(targetDate, nextMeals, resolvedTargets);

      setAndPersist({
        dailyByDate: { ...snapshotDaily, [targetDate]: nextSummary },
        weeklyHistoryByDate: patchWeeklyMapsForDate(snapshotWeekly, nextSummary),
      });
      syncSummaryToAuthStoreIfToday(nextSummary);
      showToast('success', messages.success(payload.mealName || targetMeal?.mealName || ''));

      void (async () => {
        let resolvedId = mealId;
        try {
          if (mealId < 0) {
            const pendingCreate = pendingMealCreates.get(mealId);
            if (pendingCreate) {
              const createRes = await pendingCreate;
              if (createRes.queuedOffline) {
                enqueueOfflineMutation({
                  kind: 'nutrition.updateMeal',
                  mealId,
                  targetDate,
                  payload,
                });
                return;
              }
              if (createRes.serverId === null) return;
              resolvedId = createRes.serverId;
            } else {
              enqueueOfflineMutation({
                kind: 'nutrition.updateMeal',
                mealId,
                targetDate,
                payload,
              });
              return;
            }
          }

          const res = await nutritionService.updateMeal(resolvedId, payload);
          if (genAtStart !== resetGeneration) return;

          if (nutritionMutationEpoch === epochAtCall && res.todayNutrition) {
            setAndPersist({
              dailyByDate: {
                ...get().dailyByDate,
                [targetDate]: res.todayNutrition,
              },
              weeklyHistoryByDate:
                res.weeklyHistory.length > 0
                  ? { ...get().weeklyHistoryByDate, [targetDate]: res.weeklyHistory }
                  : get().weeklyHistoryByDate,
            });
            syncSummaryToAuthStoreIfToday(res.todayNutrition);
          }
        } catch (err) {
          if (genAtStart !== resetGeneration) return;
          if (isOfflineOrNetworkError(err)) {
            enqueueOfflineMutation({
              kind: 'nutrition.updateMeal',
              mealId: resolvedId,
              targetDate,
              payload,
            });
            return;
          }
          setAndPersist({
            dailyByDate: snapshotDaily,
            weeklyHistoryByDate: snapshotWeekly,
            targets: snapshotTargets,
          });
          if (snapshotUser) {
            useAuthStore.getState().updateUser(snapshotUser);
          }
          showToast('error', messages.error);
        }
      })();
    },

    deleteMealOptimistic: (mealId, targetDate, messages) => {
      const genAtStart = resetGeneration;
      nutritionMutationEpoch += 1;
      bumpUserMutationEpoch();
      const epochAtCall = nutritionMutationEpoch;

      const snapshotDaily = get().dailyByDate;
      const snapshotWeekly = get().weeklyHistoryByDate;
      const snapshotTargets = get().targets;
      const snapshotUser = useAuthStore.getState().user;

      const prevSummary = snapshotDaily[targetDate];
      if (!prevSummary) return;

      const nextMeals = prevSummary.meals.filter((m) => m.id !== mealId);
      const nextSummary = recomputeSummaryFromMeals(
        targetDate,
        nextMeals,
        snapshotTargets ?? prevSummary.targets
      );

      setAndPersist({
        dailyByDate: { ...snapshotDaily, [targetDate]: nextSummary },
        weeklyHistoryByDate: patchWeeklyMapsForDate(snapshotWeekly, nextSummary),
      });
      syncSummaryToAuthStoreIfToday(nextSummary);
      showToast('success', messages.success);

      void (async () => {
        let resolvedId = mealId;
        try {
          if (mealId < 0) {
            const pendingCreate = pendingMealCreates.get(mealId);
            if (pendingCreate) {
              const createRes = await pendingCreate;
              if (createRes.queuedOffline) {
                enqueueOfflineMutation({
                  kind: 'nutrition.deleteMeal',
                  mealId,
                  targetDate,
                });
                return;
              }
              if (createRes.serverId === null) return;
              resolvedId = createRes.serverId;
            } else {
              enqueueOfflineMutation({
                kind: 'nutrition.deleteMeal',
                mealId,
                targetDate,
              });
              return;
            }
          }

          const res = await nutritionService.deleteMeal(resolvedId);
          if (genAtStart !== resetGeneration) return;

          if (nutritionMutationEpoch === epochAtCall && res.todayNutrition) {
            setAndPersist({
              dailyByDate: {
                ...get().dailyByDate,
                [targetDate]: res.todayNutrition,
              },
              weeklyHistoryByDate:
                res.weeklyHistory.length > 0
                  ? { ...get().weeklyHistoryByDate, [targetDate]: res.weeklyHistory }
                  : get().weeklyHistoryByDate,
            });
            syncSummaryToAuthStoreIfToday(res.todayNutrition);
          }
        } catch (err) {
          if (genAtStart !== resetGeneration) return;
          if (isOfflineOrNetworkError(err)) {
            enqueueOfflineMutation({
              kind: 'nutrition.deleteMeal',
              mealId: resolvedId,
              targetDate,
            });
            return;
          }
          setAndPersist({
            dailyByDate: snapshotDaily,
            weeklyHistoryByDate: snapshotWeekly,
            targets: snapshotTargets,
          });
          if (snapshotUser) {
            useAuthStore.getState().updateUser(snapshotUser);
          }
          showToast('error', messages.error);
        }
      })();
    },

    saveTargetsOptimistic: (payload, messages) => {
      const genAtStart = resetGeneration;
      nutritionMutationEpoch += 1;
      bumpUserMutationEpoch();
      const epochAtCall = nutritionMutationEpoch;

      const snapshotDaily = get().dailyByDate;
      const snapshotTargets = get().targets;
      const snapshotUser = useAuthStore.getState().user;
      const fallback = computeProfileMacroTargets(snapshotUser);

      const optimisticTargets: NutritionTargets = {
        calories: payload.targetCalories,
        protein: payload.targetProtein,
        carbs: payload.targetCarbs,
        fat: payload.targetFat,
        fiber: snapshotTargets?.fiber ?? fallback.fiber ?? 30,
        isCustom: true,
        autoCalories: snapshotTargets?.autoCalories ?? fallback.autoCalories,
        autoProtein: snapshotTargets?.autoProtein ?? fallback.autoProtein,
        autoCarbs: snapshotTargets?.autoCarbs ?? fallback.autoCarbs,
        autoFat: snapshotTargets?.autoFat ?? fallback.autoFat,
      };

      const nextDaily: Record<string, DailyNutritionSummary> = {};
      for (const [d, s] of Object.entries(snapshotDaily)) {
        nextDaily[d] = { ...s, targets: optimisticTargets };
      }

      setAndPersist({
        targets: optimisticTargets,
        dailyByDate: nextDaily,
      });
      syncTargetsToAuthStore(optimisticTargets);
      showToast('success', messages.success);

      void (async () => {
        try {
          const res = await nutritionService.saveMacroTargets(payload);
          if (genAtStart !== resetGeneration) return;
          if (nutritionMutationEpoch === epochAtCall && res.targets) {
            get().syncTargetsLocally(res.targets);
            syncTargetsToAuthStore(res.targets);
          }
        } catch (err) {
          if (genAtStart !== resetGeneration) return;
          if (isOfflineOrNetworkError(err)) {
            enqueueOfflineMutation({
              kind: 'nutrition.saveTargets',
              payload,
              coalesceKey: 'nutrition.targets',
            });
            return;
          }
          setAndPersist({
            dailyByDate: snapshotDaily,
            targets: snapshotTargets,
          });
          if (snapshotUser) {
            useAuthStore.getState().updateUser(snapshotUser);
          }
          showToast('error', messages.error);
        }
      })();
    },

    resetTargetsOptimistic: (messages) => {
      const genAtStart = resetGeneration;
      nutritionMutationEpoch += 1;
      bumpUserMutationEpoch();
      const epochAtCall = nutritionMutationEpoch;

      const snapshotDaily = get().dailyByDate;
      const snapshotTargets = get().targets;
      const snapshotUser = useAuthStore.getState().user;

      const userWithoutCustom = snapshotUser
        ? {
            ...snapshotUser,
            profile: {
              ...snapshotUser.profile,
              targetCalories: null,
              targetProtein: null,
              targetCarbs: null,
              targetFat: null,
            },
            nutrition: {
              ...snapshotUser.nutrition,
              targets: undefined,
            },
          }
        : null;
      const autoTargets = computeProfileMacroTargets(userWithoutCustom);
      const optimisticTargets: NutritionTargets = {
        ...autoTargets,
        isCustom: false,
      };

      const nextDaily: Record<string, DailyNutritionSummary> = {};
      for (const [d, s] of Object.entries(snapshotDaily)) {
        nextDaily[d] = { ...s, targets: optimisticTargets };
      }

      setAndPersist({
        targets: optimisticTargets,
        dailyByDate: nextDaily,
      });
      syncTargetsToAuthStore(optimisticTargets);
      showToast('success', messages.success);

      void (async () => {
        try {
          const res = await nutritionService.saveMacroTargets({ resetNutritionTargets: true });
          if (genAtStart !== resetGeneration) return;
          if (nutritionMutationEpoch === epochAtCall && res.targets) {
            get().syncTargetsLocally(res.targets);
            syncTargetsToAuthStore(res.targets);
          }
        } catch (err) {
          if (genAtStart !== resetGeneration) return;
          if (isOfflineOrNetworkError(err)) {
            enqueueOfflineMutation({
              kind: 'nutrition.resetTargets',
              coalesceKey: 'nutrition.targets',
            });
            return;
          }
          setAndPersist({
            dailyByDate: snapshotDaily,
            targets: snapshotTargets,
          });
          if (snapshotUser) {
            useAuthStore.getState().updateUser(snapshotUser);
          }
          showToast('error', messages.error);
        }
      })();
    },

    resetNutritionStore: () => {
      resetGeneration += 1;
      nutritionMutationEpoch = 0;
      lastBroadcastDaily = null;
      lastBroadcastWeekly = null;
      lastBroadcastTargets = null;
      inFlightDateFetches.clear();
      pendingMealCreates.clear();
      if (typeof window !== 'undefined' && toastTimerId !== null) {
        window.clearTimeout(toastTimerId);
        toastTimerId = null;
      }
      isResetting = true;
      try {
        clearNutritionDataFromStorage();
      } finally {
        isResetting = false;
      }
      const todayIso = getTodayIso();
      set({
        selectedDate: todayIso,
        filterSlot: 'all',
        dailyByDate: {},
        weeklyHistoryByDate: {},
        targets: null,
        loadingDates: {},
        toast: null,
      });
    },
  };
});

registerStoreReset(() => {
  useNutritionStore.getState().resetNutritionStore();
});

registerOfflineQueueAdapters({
  onTempMealResolved: (targetDate, tempId, realId, todayNutrition, weeklyHistory) => {
    const state = useNutritionStore.getState();
    const curSummary = state.dailyByDate[targetDate];
    const nextSummary = todayNutrition ?? (
      curSummary
        ? {
            ...curSummary,
            meals: curSummary.meals.map((m) => (m.id === tempId ? { ...m, id: realId } : m)),
          }
        : undefined
    );
    if (nextSummary) {
      state.hydrateNutritionFromBootstrap(
        targetDate,
        nextSummary,
        weeklyHistory ?? state.weeklyHistoryByDate[targetDate] ?? [],
        getNutritionMutationEpoch()
      );
      syncSummaryToAuthStoreIfToday(nextSummary);
    }
  },
  onAfterNutritionDrain: async () => {
    const selected = useNutritionStore.getState().selectedDate;
    await useNutritionStore.getState().fetchDailyNutrition(selected, 7, { force: true });
  },
});

registerCrossTabHandlers('nutrition:sync', ({ dateStr, summary, weeklyHistory, targets }) => {
  const state = useNutritionStore.getState();
  nutritionMutationEpoch += 1;

  if (targets) {
    state.syncTargetsLocally(targets);
    syncTargetsToAuthStore(targets);
  }
  if (dateStr && summary) {
    state.hydrateNutritionFromBootstrap(
      dateStr,
      summary,
      weeklyHistory ?? state.weeklyHistoryByDate[dateStr] ?? [],
      nutritionMutationEpoch
    );
    syncSummaryToAuthStoreIfToday(summary);
  }
});
