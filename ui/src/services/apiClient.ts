export const AUTH_TOKEN_STORAGE_KEY = 'shwi_auth_token';
export const AUTH_USER_SESSION_KEY = 'shwi_auth_user';

/**
 * Mã định danh duy nhất của tab/thiết bị hiện tại để lọc sự kiện tự phát (self-echo)
 * khi đồng bộ đa tab (`BroadcastChannel`) và đa thiết bị (`SSE`).
 */
export const CLIENT_SYNC_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `cli-${crypto.randomUUID()}`
    : `cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const ROOT_API = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
export const USER_API = `${ROOT_API}/user`;
export const AUTH_API = `${ROOT_API}/auth`;

export type HttpError = Error & {
  status?: number;
  code?: string;
  isNetworkError?: boolean;
};

/**
 * Phân tích JSON an toàn từ `Response` HTTP, trả về object rỗng nếu body không phải JSON hợp lệ.
 */
export async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * Tạo đối tượng lỗi HTTP chuẩn hóa có đính kèm HTTP status và mã lỗi nghiệp vụ.
 */
export function createHttpError(message: string, status?: number, code?: string): HttpError {
  const err: HttpError = new Error(message);
  if (typeof status === 'number') {
    err.status = status;
  }
  if (code) {
    err.code = code;
  }
  return err;
}

/**
 * Phân biệt lỗi mất mạng / timeout / gateway tạm thời với lỗi nghiệp vụ từ server (`4xx`, `500`).
 * Chỉ trả về `true` cho các lỗi đường truyền để tránh đưa yêu cầu sai dữ liệu hoặc 401 vào hàng đợi offline.
 */
export function isOfflineOrNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (err instanceof TypeError) {
    return true;
  }
  if (typeof err === 'object' && err !== null) {
    const httpErr = err as HttpError;
    if (httpErr.isNetworkError) return true;
    if (httpErr.name === 'AbortError') return false;
    if (typeof httpErr.status === 'number') {
      return httpErr.status === 0 || httpErr.status === 408 || httpErr.status === 502 || httpErr.status === 503 || httpErr.status === 504;
    }
    const msg = typeof httpErr.message === 'string' ? httpErr.message.toLowerCase() : '';
    if (
      msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('network request failed') ||
      msg.includes('load failed')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Đọc JWT token đang lưu trong `localStorage` (ghi nhớ đăng nhập) hoặc `sessionStorage` (chỉ phiên hiện tại).
 */
export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const persisted = window.localStorage?.getItem(AUTH_TOKEN_STORAGE_KEY);
    if (persisted) return persisted;
    return window.sessionStorage?.getItem(AUTH_TOKEN_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

/**
 * Kiểm tra token hiện tại có đang được lưu lâu dài trong `localStorage` hay không.
 */
export function hasRememberedSessionToken(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return true;
  try {
    return Boolean(window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY));
  } catch {
    return true;
  }
}

/**
 * Lưu JWT token theo lựa chọn ghi nhớ đăng nhập (`localStorage` khi bật, `sessionStorage` khi tắt).
 */
export function setAuthToken(token: string, rememberMe: boolean = true): void {
  if (typeof window === 'undefined') return;
  try {
    if (rememberMe) {
      window.localStorage?.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      window.sessionStorage?.removeItem(AUTH_TOKEN_STORAGE_KEY);
    } else {
      window.sessionStorage?.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      window.localStorage?.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Bỏ qua nếu bộ nhớ trình duyệt bị khóa
  }
}

/**
 * Xóa JWT token khỏi cả `localStorage` và `sessionStorage`.
 */
export function clearAuthToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.removeItem(AUTH_TOKEN_STORAGE_KEY);
    window.sessionStorage?.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Bỏ qua lỗi xóa bộ nhớ
  }
}

/**
 * Tạo HTTP headers chuẩn kèm `Authorization: Bearer <token>` nếu người dùng đã đăng nhập.
 */
export function buildAuthHeaders(includeJsonContentType: boolean = true): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Shwi-Client-Id': CLIENT_SYNC_ID,
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  const token = getAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}
