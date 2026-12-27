/**
 * firebaseRealtime.ts
 * Dịch vụ nhận dữ liệu thời gian thực từ Firebase Realtime Database (RTDB).
 * Dùng Server-Sent Events (EventSource) sẵn có trên trình duyệt để theo dõi thay đổi trực tiếp mà không cần thư viện ngoài.
 *
 * Luồng hoạt động:
 * - Phía client đọc trực tiếp từ Firebase RTDB theo thời gian thực.
 * - Các thao tác ghi dữ liệu đi qua máy chủ (Flask API).
 */

import { parseRealtimeHeartRateEvent } from '../utils/heartRateStreamParser';

const FIREBASE_DB_URL = (
  import.meta.env.VITE_FIREBASE_DATABASE_URL ||
  'https://shwi-f683d-default-rtdb.asia-southeast1.firebasedatabase.app'
).replace(/\/$/, '');

export interface RealtimeHeartRateData {
  bpm: number;
  recordedAt?: string;
  updatedAt?: string;
}

/**
 * Đăng ký nhận cập nhật nhịp tim theo thời gian thực cho một người dùng.
 * Kết nối trực tiếp tới đường dẫn Firebase RTDB: users/{userId}/heart_rate.json
 * - Input: userId (ID người dùng cần theo dõi), onUpdate (hàm gọi lại mỗi khi có dữ liệu nhịp tim mới)
 * - Output: Hàm dọn dẹp để đóng kết nối theo dõi dữ liệu
 */
const VALID_USER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function subscribeToHeartRate(
  userId: string | number,
  onUpdate: (data: RealtimeHeartRateData | null) => void
): () => void {
  const uid = String(userId ?? '').trim();
  if (!VALID_USER_ID_RE.test(uid)) return () => {};

  const streamUrl = `${FIREBASE_DB_URL}/users/${encodeURIComponent(uid)}/heart_rate.json`;
  let eventSource: EventSource | null = null;

  try {
    eventSource = new EventSource(streamUrl);

    /**
     * Đọc dữ liệu nhịp tim thô từ sự kiện và chuyển cho hàm onUpdate nếu hợp lệ.
     * - Input: rawPayload (chuỗi JSON thô nhận từ EventSource)
     * - Output: Không trả về
     */
    const handlePayload = (rawPayload: string) => {
      const result = parseRealtimeHeartRateEvent(rawPayload);
      if (result.hasValue) {
        onUpdate(result.data);
      }
    };

    eventSource.addEventListener('put', (event: MessageEvent) => {
      handlePayload(event.data);
    });

    eventSource.addEventListener('patch', (event: MessageEvent) => {
      handlePayload(event.data);
    });

    eventSource.onmessage = (event: MessageEvent) => {
      handlePayload(event.data);
    };

    eventSource.onerror = (err) => {
      // EventSource tự động thử kết nối lại với thời gian giãn cách tăng dần
      console.debug('[Firebase Realtime] Heart rate stream reconnecting...', err);
    };
  } catch (err) {
    console.error('[Firebase Realtime] Could not establish heart rate stream:', err);
  }

  return () => {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };
}

/**
 * Đăng ký nhận cập nhật nhịp tim lúc nghỉ theo thời gian thực cho một người dùng.
 * Kết nối trực tiếp tới đường dẫn Firebase RTDB: users/{userId}/resting_heart_rate.json
 * - Input: userId (ID người dùng cần theo dõi), onUpdate (hàm gọi lại mỗi khi có dữ liệu nhịp tim lúc nghỉ mới)
 * - Output: Hàm dọn dẹp để đóng kết nối theo dõi dữ liệu
 */
export function subscribeToRestingHeartRate(
  userId: string | number,
  onUpdate: (data: RealtimeHeartRateData | null) => void
): () => void {
  const uid = String(userId ?? '').trim();
  if (!VALID_USER_ID_RE.test(uid)) return () => {};

  const streamUrl = `${FIREBASE_DB_URL}/users/${encodeURIComponent(uid)}/resting_heart_rate.json`;
  let eventSource: EventSource | null = null;

  try {
    eventSource = new EventSource(streamUrl);

    /**
     * Đọc dữ liệu nhịp tim lúc nghỉ thô từ sự kiện và chuyển cho hàm onUpdate nếu hợp lệ.
     * - Input: rawPayload (chuỗi JSON thô nhận từ EventSource)
     * - Output: Không trả về
     */
    const handlePayload = (rawPayload: string) => {
      const result = parseRealtimeHeartRateEvent(rawPayload);
      if (result.hasValue) {
        onUpdate(result.data);
      }
    };

    eventSource.addEventListener('put', (event: MessageEvent) => {
      handlePayload(event.data);
    });

    eventSource.addEventListener('patch', (event: MessageEvent) => {
      handlePayload(event.data);
    });

    eventSource.onmessage = (event: MessageEvent) => {
      handlePayload(event.data);
    };

    eventSource.onerror = (err) => {
      console.debug('[Firebase Realtime] Resting heart rate stream reconnecting...', err);
    };
  } catch (err) {
    console.error('[Firebase Realtime] Could not establish resting heart rate stream:', err);
  }

  return () => {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };
}
