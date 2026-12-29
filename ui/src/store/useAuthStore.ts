import { create } from 'zustand';
import {
  AUTH_USER_SESSION_KEY,
  clearAuthToken,
  getAuthToken,
  hasRememberedSessionToken,
  setAuthToken,
} from '../services/apiClient';
import {
  broadcastCrossTabEvent,
  isApplyingCrossTabMessage,
  registerCrossTabHandlers,
} from '../services/crossTabSync';
import {
  flushOfflineQueue,
  getOfflineQueueCount,
  registerOfflineQueueAdapters,
} from '../services/offlineMutationQueue';
import { userService } from '../services/userService';
import type { User } from '../types/user';
import { runAllStoreResets } from './resetRegistry';

let userMutationEpoch = 0;
let inFlightCheckAuth: Promise<void> | null = null;
let inFlightSilentRefresh: Promise<User | null> | null = null;

/**
 * Tăng mốc phiên bản thay đổi hồ sơ phía client để chặn dữ liệu GET cũ ghi đè thay đổi vừa thực hiện.
 * - Input: Không có.
 * - Output: Giá trị epoch mới nhất.
 */
export function bumpUserMutationEpoch(): number {
  userMutationEpoch += 1;
  return userMutationEpoch;
}

/**
 * Lấy giá trị mốc phiên bản thay đổi hồ sơ hiện tại.
 * - Input: Không có.
 * - Output: Số nguyên `userMutationEpoch`.
 */
export function getUserMutationEpoch(): number {
  return userMutationEpoch;
}

/**
 * Đọc thông tin người dùng đã lưu trong `sessionStorage` khi khởi tạo store.
 * - Input: Không có.
 * - Output: Đối tượng `User` nếu dữ liệu JSON hợp lệ, hoặc `null` nếu chưa có/lỗi.
 */
const getInitialUser = (): User | null => {
  if (typeof window === 'undefined') return null;
  try {
    if (!window.sessionStorage) return null;
    const savedUser = sessionStorage.getItem(AUTH_USER_SESSION_KEY);
    if (savedUser) {
      return JSON.parse(savedUser) as User;
    }
  } catch {
    return null;
  }
  return null;
};

const savedToken = getAuthToken();
const initialUser = savedToken ? getInitialUser() : null;
const hasSavedSession = Boolean(savedToken);

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  setAuth: (user: User, token: string, options?: { rememberMe?: boolean }) => void;
  updateAuthToken: (token: string) => void;
  updateUser: (user: User, options?: { silentBroadcast?: boolean }) => void;
  hydrateUserFromBootstrap: (user: User, epochAtStart: number) => void;
  logout: () => void;
  checkAuth: () => Promise<void>;
  refreshUserSilent: () => Promise<User | null>;
}

/**
 * Store Zustand quản lý trạng thái đăng nhập, thông tin người dùng và token xác thực.
 * - Input: Không có (tự khởi tạo từ `localStorage` và `sessionStorage`).
 * - Output: Hook Zustand cung cấp `user`, `token`, `isAuthenticated`, `isInitializing` và các hàm thao tác xác thực.
 */
export const useAuthStore = create<AuthState>((set, get) => ({
  user: initialUser,
  token: savedToken,
  isAuthenticated: hasSavedSession,
  isInitializing: hasSavedSession,

  setAuth: (user, token, options) => {
    const prevUserId = get().user?.id;
    bumpUserMutationEpoch();
    if (!prevUserId || prevUserId !== user.id) {
      runAllStoreResets();
    }
    try {
      sessionStorage.setItem(AUTH_USER_SESSION_KEY, JSON.stringify(user));
    } catch {
      // Bỏ qua nếu trình duyệt chặn hoặc đầy dung lượng storage
    }
    setAuthToken(token, options?.rememberMe ?? true);
    set({ user, token, isAuthenticated: true, isInitializing: false });
  },

  updateAuthToken: (token) => {
    setAuthToken(token, hasRememberedSessionToken());
    set({ token });
  },

  updateUser: (userData, options) => {
    try {
      sessionStorage.setItem(AUTH_USER_SESSION_KEY, JSON.stringify(userData));
    } catch {
      // Bỏ qua nếu trình duyệt đầy dung lượng storage
    }
    set({ user: userData });
    if (!options?.silentBroadcast && !isApplyingCrossTabMessage()) {
      broadcastCrossTabEvent('auth:user-sync', { user: userData });
    }
  },

  hydrateUserFromBootstrap: (user, epochAtStart) => {
    const token = getAuthToken();
    const prevUserId = get().user?.id;
    if (prevUserId && prevUserId !== user.id) {
      runAllStoreResets();
    }
    if (userMutationEpoch === epochAtStart || !get().user) {
      try {
        sessionStorage.setItem(AUTH_USER_SESSION_KEY, JSON.stringify(user));
      } catch {
        // Bỏ qua lỗi dung lượng sessionStorage
      }
      set({
        user,
        token,
        isAuthenticated: Boolean(token),
        isInitializing: false,
      });
    } else {
      set({
        token,
        isAuthenticated: Boolean(token),
        isInitializing: false,
      });
    }
  },

  logout: () => {
    const fromRemote = isApplyingCrossTabMessage();
    bumpUserMutationEpoch();
    clearAuthToken();
    try {
      sessionStorage.removeItem(AUTH_USER_SESSION_KEY);
    } catch {
      // Bỏ qua lỗi truy cập sessionStorage khi đăng xuất
    }
    runAllStoreResets();
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      isInitializing: false,
    });
    if (!fromRemote) {
      broadcastCrossTabEvent('auth:logout', {});
    }
  },

  checkAuth: async () => {
    const token = getAuthToken();
    if (!token) {
      set({ isInitializing: false, isAuthenticated: false, user: null, token: null });
      return;
    }

    if (inFlightCheckAuth) {
      return inFlightCheckAuth;
    }

    const epochAtStart = userMutationEpoch;
    const task = (async () => {
      try {
        const prevUserId = get().user?.id;
        const user = await userService.getMe();
        if (prevUserId && prevUserId !== user.id) {
          runAllStoreResets();
        }
        if (userMutationEpoch === epochAtStart || !get().user) {
          try {
            sessionStorage.setItem(AUTH_USER_SESSION_KEY, JSON.stringify(user));
          } catch {
            // Bỏ qua lỗi dung lượng sessionStorage
          }
          set({
            user,
            token,
            isAuthenticated: true,
            isInitializing: false,
          });
        } else {
          set({ token, isAuthenticated: true, isInitializing: false });
        }
      } catch (err: unknown) {
        const errStatus =
          typeof err === 'object' && err !== null && 'status' in err
            ? (err as { status?: number }).status
            : undefined;
        if (errStatus === 401 || errStatus === 403) {
          get().logout();
        } else {
          // Lỗi mạng tạm thời -> giữ nguyên phiên đã lưu trong storage
          set({ isInitializing: false });
        }
      }
    })();

    inFlightCheckAuth = task;
    task.finally(() => {
      if (inFlightCheckAuth === task) {
        inFlightCheckAuth = null;
      }
    }).catch(() => {});
    return task;
  },

  refreshUserSilent: async () => {
    const token = getAuthToken();
    if (!token) return null;
    if (inFlightSilentRefresh) {
      return inFlightSilentRefresh;
    }

    const epochAtStart = userMutationEpoch;
    const task = (async (): Promise<User | null> => {
      try {
        if (getOfflineQueueCount() > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          await flushOfflineQueue();
        }
        const prevUserId = get().user?.id;
        const user = await userService.getMe();
        if (prevUserId && prevUserId !== user.id) {
          runAllStoreResets();
        }
        if (userMutationEpoch === epochAtStart) {
          try {
            sessionStorage.setItem(AUTH_USER_SESSION_KEY, JSON.stringify(user));
          } catch {
            // Bỏ qua lỗi dung lượng sessionStorage
          }
          set({ user, token, isAuthenticated: true, isInitializing: false });
        }
        return user;
      } catch (err: unknown) {
        const errStatus =
          typeof err === 'object' && err !== null && 'status' in err
            ? (err as { status?: number }).status
            : undefined;
        if (errStatus === 401) {
          get().logout();
        }
        return null;
      }
    })();

    inFlightSilentRefresh = task;
    task.finally(() => {
      if (inFlightSilentRefresh === task) {
        inFlightSilentRefresh = null;
      }
    }).catch(() => {});
    return task;
  },
}));

registerOfflineQueueAdapters({
  onUnauthorized: () => {
    useAuthStore.getState().logout();
  },
  onAfterProfileDrain: async () => {
    await useAuthStore.getState().refreshUserSilent();
  },
});

registerCrossTabHandlers('auth:user-sync', ({ user }) => {
  if (!user) return;
  bumpUserMutationEpoch();
  useAuthStore.getState().updateUser(user, { silentBroadcast: true });
});

registerCrossTabHandlers('auth:logout', () => {
  useAuthStore.getState().logout();
});
