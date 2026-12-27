/**
 * ============================================================================
 * Âm thanh thông báo kết thúc đồng hồ đếm giờ nghỉ (Web Audio API)
 * ============================================================================
 *
 * File này làm gì:
 * - Tạo và phát âm thanh chuông báo nhẹ (2 nốt nhạc nối tiếp) trực tiếp bằng
 *   Web Audio API của trình duyệt khi hết thời gian nghỉ giữa các hiệp tập.
 *
 * Đầu vào (Input):
 * - Không nhận tham số đầu vào.
 *
 * Đầu ra (Output):
 * - Không trả về giá trị (`void`); phát âm thanh trực tiếp qua loa thiết bị
 *   (tự bỏ qua an toàn nếu trình duyệt không hỗ trợ hoặc chặn phát âm thanh).
 *
 * Các hàm chính:
 * - `playRestChime`: Phát chuỗi âm báo 2 nốt (880Hz -> 1046.5Hz) bằng AudioContext.
 * ============================================================================
 */

/**
 * Phát âm thanh chuông báo nhẹ gồm 2 nốt khi đồng hồ đếm giờ nghỉ kết thúc.
 * - Input: Không có.
 * - Output: Không trả về; phát âm thanh qua Web Audio API (bỏ qua an toàn nếu bị chặn).
 */
export function playRestChime(): void {
    try {
        const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const notes = [880, 1046.5];
        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + idx * 0.16);
            gain.gain.setValueAtTime(0.001, now + idx * 0.16);
            gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.16 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.24);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + idx * 0.16);
            osc.stop(now + idx * 0.16 + 0.26);
        });
        window.setTimeout(() => {
            void ctx.close().catch(() => {});
        }, 700);
    } catch {
        // Trình duyệt không hỗ trợ hoặc đã chặn phát âm thanh
    }
}
