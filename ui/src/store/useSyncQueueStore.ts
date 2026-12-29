import { create } from 'zustand';
import { getAuthToken } from '../services/apiClient';
import {
  clearOfflineQueue,
  flushOfflineQueue,
  getOfflineQueueCount,
  registerOfflineQueueAdapters,
  subscribeOfflineQueueCount,
} from '../services/offlineMutationQueue';
import { registerStoreReset } from './resetRegistry';

interface SyncQueueState {
  isOnline: boolean;
  pendingCount: number;
  isSyncing: boolean;
  lastSyncError: string | null;
  initSyncListeners: () => void;
  triggerFlush: () => Promise<void>;
  setLastSyncError: (msg: string | null) => void;
  resetSyncQueueState: () => void;
}

let listenersAttached = false;

/**
 * Store theo dõi trạng thái trực tuyến/ngoại tuyến và số lượng thay đổi đang chờ đồng bộ trong `localStorage`.
 */
export const useSyncQueueStore = create<SyncQueueState>((set, get) => {
  subscribeOfflineQueueCount((count) => {
    set({ pendingCount: count });
  });

  const triggerFlush = async () => {
    if (!getAuthToken() || get().isSyncing || getOfflineQueueCount() === 0) {
      set({ pendingCount: getOfflineQueueCount() });
      return;
    }
    set({ isSyncing: true, lastSyncError: null });
    try {
      const result = await flushOfflineQueue();
      set({ pendingCount: result.remaining });
    } finally {
      set({ isSyncing: false });
    }
  };

  return {
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    pendingCount: getOfflineQueueCount(),
    isSyncing: false,
    lastSyncError: null,

    triggerFlush,

    setLastSyncError: (msg) => set({ lastSyncError: msg }),

    initSyncListeners: () => {
      if (listenersAttached || typeof window === 'undefined') return;
      listenersAttached = true;

      const handleOnline = () => {
        set({ isOnline: true });
        void get().triggerFlush();
      };
      const handleOffline = () => {
        set({ isOnline: false });
      };
      const handleVisibility = () => {
        if (document.visibilityState === 'visible' && navigator.onLine !== false) {
          void get().triggerFlush();
        }
      };

      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      document.addEventListener('visibilitychange', handleVisibility);

      if (navigator.onLine !== false && getOfflineQueueCount() > 0 && getAuthToken()) {
        void triggerFlush();
      }
    },

    resetSyncQueueState: () => {
      clearOfflineQueue();
      set({ pendingCount: 0, isSyncing: false, lastSyncError: null });
    },
  };
});

registerOfflineQueueAdapters({
  onPermanentError: (msg) => {
    useSyncQueueStore.getState().setLastSyncError(msg);
  },
});

registerStoreReset(() => {
  useSyncQueueStore.getState().resetSyncQueueState();
});
