import { useAuthStore } from '../store/useAuthStore';
import { useNutritionStore } from '../store/useNutritionStore';
import { useRealtimeBiometricsStore } from '../store/useRealtimeBiometricsStore';
import { useSyncQueueStore } from '../store/useSyncQueueStore';
import { useWorkoutStore } from '../store/useWorkoutStore';
import { registerStoreReset } from '../store/resetRegistry';
import { getTodayIso } from '../utils/dateUtils';
import { buildAuthHeaders, CLIENT_SYNC_ID, getAuthToken, USER_API } from './apiClient';
import { getOfflineQueueCount } from './offlineMutationQueue';
import { workoutService } from './workoutService';

export interface ServerSyncEvent {
  seq: number;
  domain: 'nutrition' | 'workout' | 'profile' | 'body' | 'steps' | 'sleep' | 'biometrics' | string;
  action: string;
  ts: number;
  date?: string;
  data?: Record<string, unknown>;
  clientId?: string;
}

const INITIAL_BACKOFF_MS = 1_500;
const MAX_BACKOFF_MS = 20_000;
const DOMAIN_DEBOUNCE_MS = 250;
const HIDDEN_PAUSE_DELAY_MS = 30_000;

let isRunning = false;
let streamGeneration = 0;
let lastSeq = 0;
let backoffMs = INITIAL_BACKOFF_MS;
let pausedForHidden = false;
let listenersAttached = false;

let activeController: AbortController | null = null;
let reconnectTimer: number | null = null;
let hiddenPauseTimer: number | null = null;

const domainTimers = new Map<string, number>();
const pendingNutritionDates = new Set<string>();
let pendingProfileRhr: number | null = null;

function clearReconnectTimer(): void {
  if (reconnectTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function clearHiddenPauseTimer(): void {
  if (hiddenPauseTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(hiddenPauseTimer);
    hiddenPauseTimer = null;
  }
}

function clearDomainTimers(): void {
  if (typeof window !== 'undefined') {
    for (const timerId of domainTimers.values()) {
      window.clearTimeout(timerId);
    }
  }
  domainTimers.clear();
  pendingNutritionDates.clear();
  pendingProfileRhr = null;
}

function abortActiveStream(): void {
  if (activeController) {
    activeController.abort();
    activeController = null;
  }
}

function scheduleReconnect(expectedGen: number): void {
  if (typeof window === 'undefined') return;
  if (!isRunning || pausedForHidden || expectedGen !== streamGeneration) return;
  if (!getAuthToken()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  clearReconnectTimer();
  const delay = backoffMs;
  backoffMs = Math.min(MAX_BACKOFF_MS, Math.round(backoffMs * 1.7));

  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    if (isRunning && !pausedForHidden && expectedGen === streamGeneration && getAuthToken()) {
      void runStreamLoop(expectedGen);
    }
  }, delay);
}

function scheduleDomainRefresh(ev: ServerSyncEvent): void {
  if (typeof window === 'undefined') return;

  if (getOfflineQueueCount() > 0) {
    void useSyncQueueStore.getState().triggerFlush();
    return;
  }

  const domain = ev.domain;

  if (domain === 'nutrition') {
    const todayIso = getTodayIso();
    const selectedDate = useNutritionStore.getState().selectedDate;
    const prevDate = typeof ev.data?.prevDate === 'string' ? ev.data.prevDate : undefined;

    if (ev.date) pendingNutritionDates.add(ev.date);
    if (prevDate) pendingNutritionDates.add(prevDate);
    if (!ev.date && !prevDate) {
      pendingNutritionDates.add(selectedDate || todayIso);
    } else if (selectedDate === ev.date || selectedDate === prevDate) {
      pendingNutritionDates.add(selectedDate);
    }

    const existing = domainTimers.get('nutrition');
    if (existing !== undefined) window.clearTimeout(existing);

    const timer = window.setTimeout(() => {
      domainTimers.delete('nutrition');
      if (getOfflineQueueCount() > 0) {
        void useSyncQueueStore.getState().triggerFlush();
        return;
      }
      const dates = Array.from(pendingNutritionDates);
      pendingNutritionDates.clear();
      if (dates.length === 0) return;

      const store = useNutritionStore.getState();
      void Promise.allSettled(
        dates.map((d) => store.fetchDailyNutrition(d, 7, { force: true }))
      );
    }, DOMAIN_DEBOUNCE_MS);
    domainTimers.set('nutrition', timer);
    return;
  }

  if (domain === 'workout') {
    const existing = domainTimers.get('workout');
    if (existing !== undefined) window.clearTimeout(existing);

    const timer = window.setTimeout(() => {
      domainTimers.delete('workout');
      if (getOfflineQueueCount() > 0) {
        void useSyncQueueStore.getState().triggerFlush();
        return;
      }
      const workoutStore = useWorkoutStore.getState();
      const weekOffset = workoutStore.weekOffset;
      void Promise.allSettled([
        workoutStore.fetchCompletedWorkouts(true),
        workoutService.fetchPlansFromApi(),
        workoutService.fetchWeekSchedule(weekOffset),
        ...(weekOffset !== 0 ? [workoutService.fetchWeekSchedule(0)] : []),
        useAuthStore.getState().refreshUserSilent(),
      ]);
    }, DOMAIN_DEBOUNCE_MS);
    domainTimers.set('workout', timer);
    return;
  }

  if (domain === 'profile' || domain === 'body') {
    if (typeof ev.data?.rhr === 'number' && ev.data.rhr > 0) {
      pendingProfileRhr = ev.data.rhr;
    }
    const existing = domainTimers.get('profile_body');
    if (existing !== undefined) window.clearTimeout(existing);

    const timer = window.setTimeout(() => {
      domainTimers.delete('profile_body');
      const rhrToApply = pendingProfileRhr;
      pendingProfileRhr = null;
      if (getOfflineQueueCount() > 0) {
        void useSyncQueueStore.getState().triggerFlush();
        return;
      }
      if (rhrToApply !== null) {
        useRealtimeBiometricsStore.getState().setOptimisticRhr(rhrToApply, { broadcast: true });
      }
      void useAuthStore
        .getState()
        .refreshUserSilent()
        .then((fresh) => {
          if (fresh?.nutrition?.targets) {
            useNutritionStore.getState().syncTargetsLocally(fresh.nutrition.targets);
          }
        });
    }, DOMAIN_DEBOUNCE_MS);
    domainTimers.set('profile_body', timer);
    return;
  }

  if (domain === 'steps' || domain === 'sleep') {
    const existing = domainTimers.get('user_metrics');
    if (existing !== undefined) window.clearTimeout(existing);

    const timer = window.setTimeout(() => {
      domainTimers.delete('user_metrics');
      if (getOfflineQueueCount() > 0) {
        void useSyncQueueStore.getState().triggerFlush();
        return;
      }
      void useAuthStore.getState().refreshUserSilent();
    }, DOMAIN_DEBOUNCE_MS);
    domainTimers.set('user_metrics', timer);
    return;
  }

  if (domain === 'biometrics') {
    if (ev.action === 'rhr.logged' && typeof ev.data?.bpm === 'number' && ev.data.bpm > 0) {
      useRealtimeBiometricsStore.getState().setOptimisticRhr(ev.data.bpm, { broadcast: true });
    }
  }
}

function processRawSseFrame(rawFrame: string, expectedGen: number): void {
  if (!isRunning || expectedGen !== streamGeneration) return;
  const trimmed = rawFrame.trim();
  if (!trimmed || trimmed.startsWith(':')) return;

  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of rawFrame.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    const colonIdx = line.indexOf(':');
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    const rawValue = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
    const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;

    if (field === 'event') {
      eventName = value;
    } else if (field === 'data') {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0) return;

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
  } catch {
    return;
  }

  if (!isRunning || expectedGen !== streamGeneration) return;

  if (eventName === 'connected') {
    backoffMs = INITIAL_BACKOFF_MS;
    if (parsed.resyncRequired === true) {
      lastSeq = typeof parsed.seq === 'number' ? parsed.seq : 0;
      if (getOfflineQueueCount() > 0) {
        void useSyncQueueStore.getState().triggerFlush();
      } else {
        const todayIso = getTodayIso();
        const selectedDate = useNutritionStore.getState().selectedDate || todayIso;
        const workoutStore = useWorkoutStore.getState();
        const weekOffset = workoutStore.weekOffset;
        void Promise.allSettled([
          useAuthStore
            .getState()
            .refreshUserSilent()
            .then((fresh) => {
              if (fresh?.nutrition?.targets) {
                useNutritionStore.getState().syncTargetsLocally(fresh.nutrition.targets);
              }
            }),
          useNutritionStore.getState().fetchDailyNutrition(selectedDate, 7, { force: true }),
          workoutStore.fetchCompletedWorkouts(true),
          workoutService.fetchPlansFromApi(),
          workoutService.fetchWeekSchedule(weekOffset),
          ...(weekOffset !== 0 ? [workoutService.fetchWeekSchedule(0)] : []),
        ]);
      }
      return;
    }
    if (typeof parsed.seq === 'number' && parsed.seq > lastSeq) {
      lastSeq = parsed.seq;
    }
    return;
  }

  if (eventName === 'sync') {
    backoffMs = INITIAL_BACKOFF_MS;
    const seq = typeof parsed.seq === 'number' ? parsed.seq : 0;
    if (seq > lastSeq) {
      lastSeq = seq;
    }
    const clientId = typeof parsed.clientId === 'string' ? parsed.clientId : undefined;
    if (clientId && clientId === CLIENT_SYNC_ID) {
      return;
    }

    const syncEvent: ServerSyncEvent = {
      seq,
      domain: String(parsed.domain || ''),
      action: String(parsed.action || ''),
      ts: typeof parsed.ts === 'number' ? parsed.ts : Date.now(),
      date: typeof parsed.date === 'string' ? parsed.date : undefined,
      data:
        parsed.data && typeof parsed.data === 'object'
          ? (parsed.data as Record<string, unknown>)
          : undefined,
      clientId,
    };
    scheduleDomainRefresh(syncEvent);
  }
}

async function runStreamLoop(expectedGen: number): Promise<void> {
  if (!isRunning || pausedForHidden || expectedGen !== streamGeneration) return;
  if (!getAuthToken()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  abortActiveStream();
  const controller = new AbortController();
  activeController = controller;

  const headers = buildAuthHeaders(false);
  headers['Accept'] = 'text/event-stream';
  if (lastSeq > 0) {
    headers['Last-Event-ID'] = String(lastSeq);
  }

  const url = `${USER_API}/events${lastSeq > 0 ? `?since=${lastSeq}` : ''}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!isRunning || expectedGen !== streamGeneration || controller.signal.aborted) {
      return;
    }

    if (res.status === 401) {
      stopServerEventSync();
      useAuthStore.getState().logout();
      return;
    }

    if (!res.ok || !res.body) {
      scheduleReconnect(expectedGen);
      return;
    }

    backoffMs = INITIAL_BACKOFF_MS;
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (isRunning && expectedGen === streamGeneration && !controller.signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, '\n');
        let sepIdx = buffer.indexOf('\n\n');
        while (sepIdx !== -1) {
          const rawFrame = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);
          processRawSseFrame(rawFrame, expectedGen);
          sepIdx = buffer.indexOf('\n\n');
        }
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      processRawSseFrame(buffer.replace(/\r\n/g, '\n'), expectedGen);
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      return;
    }
  } finally {
    if (activeController === controller) {
      activeController = null;
    }
  }

  scheduleReconnect(expectedGen);
}

function attachLifecycleListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  window.addEventListener('online', () => {
    if (!isRunning || pausedForHidden || !getAuthToken()) return;
    clearReconnectTimer();
    backoffMs = INITIAL_BACKOFF_MS;
    void runStreamLoop(streamGeneration);
  });

  window.addEventListener('offline', () => {
    clearReconnectTimer();
    abortActiveStream();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (isRunning && hiddenPauseTimer === null) {
        hiddenPauseTimer = window.setTimeout(() => {
          hiddenPauseTimer = null;
          pausedForHidden = true;
          clearReconnectTimer();
          abortActiveStream();
        }, HIDDEN_PAUSE_DELAY_MS);
      }
      return;
    }

    clearHiddenPauseTimer();
    if (isRunning && pausedForHidden) {
      pausedForHidden = false;
      backoffMs = INITIAL_BACKOFF_MS;
      if (getAuthToken()) {
        void runStreamLoop(streamGeneration);
      }
    }
  });
}

/**
 * Mở luồng Server-Sent Events (`/api/user/events`) nhận thông báo cập nhật đa thiết bị theo thời gian thực.
 */
export function startServerEventSync(): void {
  if (typeof window === 'undefined') return;
  if (!getAuthToken()) return;

  attachLifecycleListeners();

  if (isRunning && activeController) {
    return;
  }

  isRunning = true;
  pausedForHidden = document.visibilityState === 'hidden';
  backoffMs = INITIAL_BACKOFF_MS;
  streamGeneration += 1;
  const myGen = streamGeneration;

  if (!pausedForHidden) {
    void runStreamLoop(myGen);
  }
}

/**
 * Đóng luồng SSE đa thiết bị và dọn dẹp timer đang chờ.
 */
export function stopServerEventSync(): void {
  isRunning = false;
  pausedForHidden = false;
  streamGeneration += 1;
  clearReconnectTimer();
  clearHiddenPauseTimer();
  clearDomainTimers();
  abortActiveStream();
}

registerStoreReset(() => {
  stopServerEventSync();
  lastSeq = 0;
});
