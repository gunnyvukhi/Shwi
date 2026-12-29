import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const CHUNK_RELOAD_STORAGE_KEY = 'shwi_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;
const CHUNK_ERROR_PATTERN =
  /unable to preload css|failed to fetch dynamically imported module|importing a module script failed|loading chunk|loading css chunk/i;

let isPreloadListenerInstalled = false;

/**
 * Kiểm tra lỗi có xuất phát từ chunk JS hoặc stylesheet CSS đã bị thay thế sau lần build mới hay không.
 */
export function isChunkOrCssPreloadError(error: unknown): boolean {
  if (!error) return false;
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? `${error.name} ${error.message}`
        : typeof error === 'object' && 'message' in error
          ? String((error as { message?: unknown }).message ?? '')
          : '';
  return CHUNK_ERROR_PATTERN.test(message);
}

/**
 * Tải lại trang một lần (có cooldown 15 giây) để lấy `index.html` và manifest asset mới khi chunk cũ 404.
 * Trả về `true` nếu vừa kích hoạt reload, hoặc `false` nếu vừa reload trong 15 giây gần nhất.
 */
export function tryRecoverFromStaleChunk(): boolean {
  if (typeof window === 'undefined') return false;
  const now = Date.now();
  try {
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastReloadAt = raw ? Number(raw) : 0;
    if (Number.isFinite(lastReloadAt) && now - lastReloadAt < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // Bỏ qua lỗi Storage (Safari private mode / quota) nhưng vẫn reload an toàn 1 lần nếu có thể
  }
  window.location.reload();
  return true;
}

/**
 * Đăng ký listener toàn cục cho sự kiện `vite:preloadError` khi Vite không tải được CSS/JS chunk của route.
 */
export function installVitePreloadErrorHandler(): void {
  if (typeof window === 'undefined' || isPreloadListenerInstalled) return;
  isPreloadListenerInstalled = true;

  window.addEventListener('vite:preloadError', (event: Event) => {
    if (tryRecoverFromStaleChunk()) {
      event.preventDefault();
    }
  });
}

/**
 * Bọc `React.lazy` kèm cơ chế tự khôi phục khi route chunk hoặc CSS preload bị cũ sau lần deploy mới.
 */
export function lazyWithChunkRecovery<T extends ComponentType>(
  loader: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await loader();
    } catch (error) {
      if (isChunkOrCssPreloadError(error) && tryRecoverFromStaleChunk()) {
        return new Promise<{ default: T }>(() => {});
      }
      throw error;
    }
  });
}
