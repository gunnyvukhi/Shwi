import { create } from 'zustand';
import {
  broadcastCrossTabEvent,
  registerCrossTabHandlers,
} from '../services/crossTabSync';
import {
  subscribeToHeartRate,
  subscribeToRestingHeartRate,
  type RealtimeHeartRateData,
} from '../services/firebaseRealtime';
import { registerStoreReset } from './resetRegistry';
import { useUiPrefsStore } from './useUiPrefsStore';

interface RealtimeBiometricsState {
  heartRate: RealtimeHeartRateData | null;
  restingHeartRate: RealtimeHeartRateData | null;
  optimisticRhr: number | null;
  retainStreams: (userId: string | number) => () => void;
  setOptimisticRhr: (bpm: number | null, options?: { broadcast?: boolean }) => void;
  resetRealtimeBiometrics: () => void;
}

let activeConsumerCount = 0;
let subscribedUserId: string | null = null;
let streamGeneration = 0;
let unsubHr: (() => void) | null = null;
let unsubRhr: (() => void) | null = null;

function teardownStreams(): void {
  streamGeneration += 1;
  if (unsubHr) {
    unsubHr();
    unsubHr = null;
  }
  if (unsubRhr) {
    unsubRhr();
    unsubRhr = null;
  }
  subscribedUserId = null;
}

/**
 * Store dùng chung quản lý kết nối Firebase RTDB cho nhịp tim và nhịp tim nghỉ (đếm tham chiếu),
 * giúp `HeartRateCard` trên Dashboard và trang `Profile` dùng chung 1 luồng trực tiếp duy nhất.
 */
export const useRealtimeBiometricsStore = create<RealtimeBiometricsState>((set) => ({
  heartRate: null,
  restingHeartRate: null,
  optimisticRhr: useUiPrefsStore.getState().profileSavedRhr,

  retainStreams: (rawUserId) => {
    const uid = String(rawUserId || '').trim();
    if (!uid) return () => {};

    if (subscribedUserId && subscribedUserId !== uid) {
      teardownStreams();
      activeConsumerCount = 0;
      set({
        heartRate: null,
        restingHeartRate: null,
        optimisticRhr: useUiPrefsStore.getState().profileSavedRhr,
      });
    }

    const myGen = streamGeneration;
    activeConsumerCount += 1;

    if (subscribedUserId !== uid) {
      subscribedUserId = uid;

      unsubHr = subscribeToHeartRate(uid, (data) => {
        if (subscribedUserId !== uid || myGen !== streamGeneration) return;
        set({ heartRate: data && data.bpm > 0 ? data : null });
      });

      unsubRhr = subscribeToRestingHeartRate(uid, (data) => {
        if (subscribedUserId !== uid || myGen !== streamGeneration) return;
        const valid = data && data.bpm > 0 ? data : null;
        set({ restingHeartRate: valid });
        if (valid) {
          useUiPrefsStore.getState().setProfileSavedRhr(valid.bpm);
          set({ optimisticRhr: valid.bpm });
        }
      });
    }

    let released = false;
    return () => {
      if (released || myGen !== streamGeneration || subscribedUserId !== uid) return;
      released = true;
      activeConsumerCount = Math.max(0, activeConsumerCount - 1);
      if (activeConsumerCount === 0) {
        teardownStreams();
      }
    };
  },

  setOptimisticRhr: (bpm, options) => {
    useUiPrefsStore.getState().setProfileSavedRhr(bpm);
    set((state) => ({
      optimisticRhr: bpm,
      restingHeartRate:
        state.restingHeartRate && bpm !== null
          ? { ...state.restingHeartRate, bpm }
          : state.restingHeartRate,
    }));
    if (options?.broadcast !== false) {
      broadcastCrossTabEvent('biometrics:rhr-sync', { rhr: bpm });
    }
  },

  resetRealtimeBiometrics: () => {
    activeConsumerCount = 0;
    teardownStreams();
    set({
      heartRate: null,
      restingHeartRate: null,
      optimisticRhr: null,
    });
  },
}));

registerStoreReset(() => {
  useRealtimeBiometricsStore.getState().resetRealtimeBiometrics();
});

registerCrossTabHandlers('biometrics:rhr-sync', ({ rhr }) => {
  useRealtimeBiometricsStore.getState().setOptimisticRhr(rhr, { broadcast: false });
});
