/**
 * ============================================================================
 * Bộ phân tích gói tin nhịp tim thời gian thực từ Firebase RTDB (SSE)
 * ============================================================================
 *
 * File này làm gì:
 * - Phân tích chuỗi JSON thô nhận được từ luồng Server-Sent Events (SSE) của
 *   Firebase Realtime Database để trích xuất dữ liệu nhịp tim mới nhất.
 *
 * Đầu vào (Input):
 * - `rawPayload`: Chuỗi JSON thô từ sự kiện `put` / `patch` / `message` (chứa
 *   `path` và `data`, ví dụ `{"path":"/","data":{"bpm":78,...}}` hoặc `{"path":"/bpm","data":82}`).
 *
 * Đầu ra (Output):
 * - Object `ParsedRealtimeHeartRateEvent` gồm:
 *   + `hasValue`: `true` nếu sự kiện mang dữ liệu nhịp tim mới (hoặc bị xóa về `null`), `false` nếu bỏ qua.
 *   + `data`: Object `RealtimeHeartRateData` (`bpm`, `recordedAt`, `updatedAt`) hoặc `null`.
 *
 * Các hàm chính:
 * - `parseRealtimeHeartRateEvent`: Đọc gói tin JSON từ luồng SSE của Firebase thành kết quả nhịp tim có cấu trúc.
 * ============================================================================
 */

import type { RealtimeHeartRateData } from '../services/firebaseRealtime';

export interface ParsedRealtimeHeartRateEvent {
    hasValue: boolean;
    data: RealtimeHeartRateData | null;
}

/**
 * Đọc chuỗi JSON từ luồng Server-Sent Events của Firebase RTDB (`put` / `patch` / `message`)
 * thành kết quả cập nhật nhịp tim có cấu trúc.
 * - Input: `rawPayload` (chuỗi JSON thô nhận từ sự kiện SSE).
 * - Output: Đối tượng `ParsedRealtimeHeartRateEvent` gồm `hasValue` và `data` (`RealtimeHeartRateData | null`).
 */
export function parseRealtimeHeartRateEvent(rawPayload: string): ParsedRealtimeHeartRateEvent {
    try {
        const parsed = JSON.parse(rawPayload);
        if (!parsed) return { hasValue: false, data: null };

        if (parsed.path === '/' || !parsed.path) {
            if (parsed.data && typeof parsed.data === 'object' && 'bpm' in parsed.data) {
                const bpm = Number(parsed.data.bpm);
                if (!Number.isFinite(bpm) || bpm <= 0 || bpm > 300) {
                    return { hasValue: false, data: null };
                }
                return {
                    hasValue: true,
                    data: {
                        bpm,
                        recordedAt: parsed.data.recordedAt,
                        updatedAt: parsed.data.updatedAt
                    }
                };
            }
            if (parsed.data === null) {
                return { hasValue: true, data: null };
            }
        } else if (parsed.path === '/bpm' && parsed.data !== undefined) {
            const bpm = Number(parsed.data);
            if (!Number.isFinite(bpm) || bpm <= 0 || bpm > 300) {
                return { hasValue: false, data: null };
            }
            return {
                hasValue: true,
                data: { bpm }
            };
        }
    } catch (err) {
        console.warn('[Firebase Realtime] Failed to parse heart rate stream event:', err);
    }
    return { hasValue: false, data: null };
}
