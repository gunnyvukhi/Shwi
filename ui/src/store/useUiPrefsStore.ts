import { create } from 'zustand';
import { getAuthToken } from '../services/apiClient';
import {
  clearUiPrefsFromStorage,
  loadUiPrefsFromStorage,
  saveUiPrefsToStorage,
  type PrExerciseId,
} from '../utils/uiPrefsStorage';
import { getCurrentAuthUserId } from '../utils/workoutStorage';
import { registerStoreReset } from './resetRegistry';

interface UiPrefsState {
  dashboardMuscleView: 0 | 1;
  dashboardSelectedMuscle: number;
  dashboardPrExercise: PrExerciseId;
  profileSavedRhr: number | null;
}

interface UiPrefsActions {
  setDashboardMuscleView: (view: 0 | 1) => void;
  setDashboardSelectedMuscle: (muscleIdx: number) => void;
  setDashboardPrExercise: (exercise: PrExerciseId) => void;
  setProfileSavedRhr: (rhr: number | null) => void;
  resetUiPrefs: () => void;
}

export type UiPrefsStore = UiPrefsState & UiPrefsActions;

const DEFAULTS: UiPrefsState = {
  dashboardMuscleView: 0,
  dashboardSelectedMuscle: 2,
  dashboardPrExercise: 'Bench Press',
  profileSavedRhr: null,
};

let isResetting = false;

function persistPrefs(state: UiPrefsState): void {
  if (isResetting || !getAuthToken()) return;
  saveUiPrefsToStorage({
    ownerUserId: getCurrentAuthUserId(),
    dashboardMuscleView: state.dashboardMuscleView,
    dashboardSelectedMuscle: state.dashboardSelectedMuscle,
    dashboardPrExercise: state.dashboardPrExercise,
    profileSavedRhr: state.profileSavedRhr,
    updatedAt: Date.now(),
  });
}

const storedPrefs = loadUiPrefsFromStorage();

/**
 * Store Zustand lưu trữ các trạng thái giao diện người dùng (góc nhìn cơ thể, bài PR, RHR lưu gần nhất)
 * đồng bộ trực tiếp vào `sessionStorage` theo từng tài khoản.
 */
export const useUiPrefsStore = create<UiPrefsStore>((set, get) => {
  const setAndPersist = (partial: Partial<UiPrefsState>) => {
    set(partial);
    persistPrefs(get());
  };

  return {
    dashboardMuscleView: storedPrefs?.dashboardMuscleView ?? DEFAULTS.dashboardMuscleView,
    dashboardSelectedMuscle: storedPrefs?.dashboardSelectedMuscle ?? DEFAULTS.dashboardSelectedMuscle,
    dashboardPrExercise: storedPrefs?.dashboardPrExercise ?? DEFAULTS.dashboardPrExercise,
    profileSavedRhr: storedPrefs?.profileSavedRhr ?? DEFAULTS.profileSavedRhr,

    setDashboardMuscleView: (view) => setAndPersist({ dashboardMuscleView: view }),
    setDashboardSelectedMuscle: (muscleIdx) => setAndPersist({ dashboardSelectedMuscle: muscleIdx }),
    setDashboardPrExercise: (exercise) => setAndPersist({ dashboardPrExercise: exercise }),
    setProfileSavedRhr: (rhr) => setAndPersist({ profileSavedRhr: rhr }),

    resetUiPrefs: () => {
      isResetting = true;
      try {
        clearUiPrefsFromStorage();
      } finally {
        isResetting = false;
      }
      set({ ...DEFAULTS });
    },
  };
});

registerStoreReset(() => {
  useUiPrefsStore.getState().resetUiPrefs();
});
