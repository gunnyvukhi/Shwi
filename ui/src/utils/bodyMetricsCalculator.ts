/**
 * ============================================================================
 * Bộ tính toán chỉ số cơ thể (Cân nặng, BMI, BMR & Tiến độ mục tiêu)
 * ============================================================================
 *
 * File này làm gì:
 * - Phân tích chuỗi cân nặng người dùng nhập tay (hỗ trợ cả dấu chấm `.` và dấu phẩy `,`).
 * - Phân loại chỉ số BMI kèm màu sắc/vị trí trên thanh đo.
 * - Tính tỷ lệ trao đổi chất cơ bản (BMR) theo công thức Mifflin-St Jeor.
 * - Tính phần trăm tiến độ và khoảng cách còn lại để đạt cân nặng mục tiêu.
 *
 * Đầu vào (Input):
 * - Chuỗi cân nặng người dùng nhập (VD: `'68,5'`, `'70.2'`), giá trị BMI (`number | null`).
 * - Thông số cơ thể (`weight`, `height`, `age`, `gender`), mục tiêu thể hình (`fitnessGoal`: 0 giảm / 1 tăng / 2 giữ cân),
 *   cân nặng mục tiêu (`targetWeight`), và lịch sử cân nặng (`weightHistory`).
 *
 * Đầu ra (Output):
 * - Số cân nặng hợp lệ làm tròn 1 chữ số thập phân (hoặc `null` nếu không hợp lệ).
 * - Object `BmiInfo` (`categoryKey`, `tone`, `spectrumPercent`) hoặc `null`.
 * - Chỉ số BMR (kcal/ngày) dạng `number | null`.
 * - Object `WeightGoalProgress` (`pct`, `reached`, `remainingKg`, `mode`) hoặc `null`.
 *
 * Các hàm chính:
 * - `parseKg`: Phân tích và kiểm tra khoảng hợp lệ cân nặng nhập tay.
 * - `getBmiInfo`: Phân loại BMI và tính vị trí phần trăm trên thanh đo 15-35.
 * - `computeBmr`: Tính BMR theo công thức Mifflin-St Jeor.
 * - `computeWeightGoalProgress`: Tính tiến độ đạt mục tiêu giảm/tăng/giữ cân.
 * ============================================================================
 */

/**
 * Đọc chuỗi cân nặng (hỗ trợ cả dấu chấm và dấu phẩy), kiểm tra khoảng hợp lệ [min, max]
 * và làm tròn đến 1 chữ số thập phân.
 * - Input: `raw` (chuỗi cân nặng người dùng nhập, ví dụ '65', '70.5', '68,2'), `min` (mặc định 20kg), `max` (mặc định 300kg).
 * - Output: Số cân nặng hợp lệ đã làm tròn 1 chữ số thập phân, hoặc `null` nếu không hợp lệ.
 */
export const parseKg = (raw: string, min: number = 20, max: number = 300): number | null => {
    if (!raw || !raw.trim()) return null;
    const n = parseFloat(raw.replace(',', '.'));
    if (isNaN(n) || n < min || n > max) return null;
    return +n.toFixed(1);
};

export interface BmiInfo {
    categoryKey: 'bmiUnderweight' | 'bmiNormal' | 'bmiOverweight' | 'bmiObese';
    tone: 'primary' | 'emerald' | 'amber' | 'rose';
    spectrumPercent: number;
}

/**
 * Phân loại chỉ số BMI kèm mã màu và vị trí phần trăm trên thanh đo (0-100).
 * - Input: `bmi` (chỉ số BMI dạng số hoặc `null`).
 * - Output: Đối tượng `BmiInfo` (`categoryKey`, `tone`, `spectrumPercent`), hoặc `null` nếu BMI không hợp lệ.
 */
export function getBmiInfo(bmi: number | null): BmiInfo | null {
    if (bmi === null || !Number.isFinite(bmi) || bmi <= 0) return null;
    const clamped = Math.min(35, Math.max(15, bmi));
    const spectrumPercent = Math.round(((clamped - 15) / 20) * 100);

    if (bmi < 18.5) {
        return { categoryKey: 'bmiUnderweight', tone: 'primary', spectrumPercent };
    }
    if (bmi < 25) {
        return { categoryKey: 'bmiNormal', tone: 'emerald', spectrumPercent };
    }
    if (bmi < 30) {
        return { categoryKey: 'bmiOverweight', tone: 'amber', spectrumPercent };
    }
    return { categoryKey: 'bmiObese', tone: 'rose', spectrumPercent };
}

/**
 * Tính chỉ số BMI làm tròn 1 chữ số thập phân từ cân nặng (kg) và chiều cao (cm).
 * - Input: `weight` (kg), `height` (cm).
 * - Output: Chỉ số BMI hợp lệ hoặc `null` nếu thiếu thông số.
 */
export function computeBmiValue(
    weight: number | null | undefined,
    height: number | null | undefined
): number | null {
    if (!weight || !height || weight <= 0 || height <= 0) return null;
    const meters = height / 100;
    return Number((weight / (meters * meters)).toFixed(1));
}

/**
 * Tính tỷ lệ trao đổi chất cơ bản (BMR) theo công thức Mifflin-St Jeor.
 * - Input: `weight` (kg), `height` (cm), `age` (tuổi, mặc định 26 nếu thiếu), `gender` (0 nam, 1 nữ), `roundResult` (có làm tròn không, mặc định `true`).
 * - Output: Chỉ số BMR (kcal/ngày) dạng số, hoặc `null` nếu thiếu cân nặng hoặc chiều cao hợp lệ.
 */
export function computeBmr(
    weight: number | null | undefined,
    height: number | null | undefined,
    age: number | null | undefined,
    gender: number | null | undefined,
    roundResult: boolean = true
): number | null {
    if (!weight || !height || weight <= 0 || height <= 0) return null;
    const safeAge = age && age > 0 ? age : 26;
    const base = 10 * weight + 6.25 * height - 5 * safeAge;
    const offset = gender === 1 ? -161 : gender === 0 ? 5 : -78;
    const raw = base + offset;
    return roundResult ? Math.round(raw) : raw;
}

export interface WeightGoalProgress {
    pct: number;
    reached: boolean;
    remainingKg: number;
    mode: 'lose' | 'gain' | 'maintain';
}

/**
 * Tính phần trăm tiến độ và số kg còn lại để đạt cân nặng mục tiêu.
 * - Input: `params` gồm `currentWeight`, `targetWeight`, `fitnessGoal` (0 giảm, 1 tăng, 2 giữ cân) và `weightHistory` (tùy chọn).
 * - Output: Đối tượng `WeightGoalProgress` (`pct`, `reached`, `remainingKg`, `mode`), hoặc `null` nếu thiếu cân nặng hiện tại hoặc mục tiêu.
 */
export function computeWeightGoalProgress(params: {
    currentWeight: number | null | undefined;
    targetWeight: number | null | undefined;
    fitnessGoal: number | null | undefined;
    weightHistory?: Array<{ month: string; weight: number }>;
}): WeightGoalProgress | null {
    const { currentWeight, targetWeight, fitnessGoal, weightHistory = [] } = params;
    if (!currentWeight || !targetWeight || currentWeight <= 0 || targetWeight <= 0) {
        return null;
    }

    const diff = Number(Math.abs(currentWeight - targetWeight).toFixed(1));
    const firstHistoryWeight =
        weightHistory.find((p) => Number.isFinite(p.weight) && p.weight > 0)?.weight ?? null;

    if (fitnessGoal === 2) {
        const withinZone = diff <= 1.5;
        const pct = withinZone ? 100 : Math.max(12, Math.round(Math.max(0, 1 - diff / 15) * 100));
        return {
            pct,
            reached: withinZone,
            remainingKg: diff,
            mode: 'maintain'
        };
    }

    if (fitnessGoal === 1 || targetWeight > currentWeight) {
        const reached = currentWeight >= targetWeight - 0.1;
        if (reached) {
            return { pct: 100, reached: true, remainingKg: 0, mode: 'gain' };
        }
        const startWeight =
            firstHistoryWeight !== null && firstHistoryWeight < targetWeight
                ? Math.min(firstHistoryWeight, currentWeight)
                : Math.max(20, targetWeight - Math.max(diff, 5));
        const totalSpan = Math.max(1, targetWeight - startWeight);
        const gained = Math.max(0, currentWeight - startWeight);
        const pct = Math.min(99, Math.max(8, Math.round((gained / totalSpan) * 100)));
        return { pct, reached: false, remainingKg: diff, mode: 'gain' };
    }

    // Chế độ giảm cân (mục tiêu === 0 hoặc cân nặng mục tiêu < cân nặng hiện tại)
    const reached = currentWeight <= targetWeight + 0.1;
    if (reached) {
        return { pct: 100, reached: true, remainingKg: 0, mode: 'lose' };
    }
    const startWeight =
        firstHistoryWeight !== null && firstHistoryWeight > targetWeight
            ? Math.max(firstHistoryWeight, currentWeight)
            : currentWeight + Math.max(5, Math.round(diff * 0.5));
    const totalSpan = Math.max(1, startWeight - targetWeight);
    const lost = Math.max(0, startWeight - currentWeight);
    const pct = Math.min(99, Math.max(8, Math.round((lost / totalSpan) * 100)));
    return { pct, reached: false, remainingKg: diff, mode: 'lose' };
}

function largestRemainderPercentages(values: number[]): number[] {
    const total = values.reduce((acc, v) => acc + v, 0);
    if (total <= 0) return values.map(() => 0);
    const raw = values.map((v) => (v / total) * 100);
    const floored = raw.map((x) => Math.floor(x));
    let remainder = 100 - floored.reduce((a, b) => a + b, 0);
    if (remainder > 0) {
        const order = raw
            .map((v, i) => ({ idx: i, frac: v - floored[i], val: v }))
            .sort((a, b) => (b.frac - a.frac) || (b.val - a.val));
        for (const item of order) {
            if (remainder <= 0) break;
            floored[item.idx] += 1;
            remainder -= 1;
        }
    }
    return floored;
}

import type { ApiWorkoutLog } from '../types/workout';

/**
 * Thêm mới hoặc cập nhật điểm cân nặng theo tháng (`MM/YY`) theo đúng thứ tự thời gian,
 * giúp việc ghi nhận cân nặng quá khứ không làm đảo lộn trục X trên biểu đồ 6 tháng.
 */
export function upsertMonthlyWeightHistory(
    history: Array<{ month: string; weight: number }> | undefined,
    dateIso: string,
    weight: number
): Array<{ month: string; weight: number }> {
    const base = Array.isArray(history) ? [...history] : [];
    const parts = dateIso.split('-');
    if (parts.length < 2) return base;

    const year = Number(parts[0]);
    const month = Number(parts[1]);
    if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
        return base;
    }

    const mKey = `${String(month).padStart(2, '0')}/${String(year).slice(-2)}`;
    const parsedEntries = new Map<string, { sortVal: number; month: string; weight: number }>();

    const toSortVal = (mmYy: string, fallbackIdx: number): number => {
        const m = /^(\d{2})\/(\d{2})$/.exec(mmYy.trim());
        if (!m) return fallbackIdx;
        const mm = Number(m[1]);
        const yy = 2000 + Number(m[2]);
        return yy * 12 + mm;
    };

    base.forEach((item, idx) => {
        if (!item?.month) return;
        parsedEntries.set(item.month, {
            sortVal: toSortVal(item.month, idx),
            month: item.month,
            weight: item.weight,
        });
    });

    parsedEntries.set(mKey, {
        sortVal: year * 12 + month,
        month: mKey,
        weight: Number(weight.toFixed(1)),
    });

    return Array.from(parsedEntries.values())
        .sort((a, b) => a.sortVal - b.sortVal)
        .slice(-6)
        .map((item) => ({ month: item.month, weight: item.weight }));
}

/**
 * Tính calo tiêu thụ ước tính và phân bổ 3 vùng nhịp tim theo thời gian thực trên client,
 * khớp công thức backend (`compute_movement_summary` trong `health_metrics_utils.py`).
 */
export function computeMovementSummaryLive(params: {
    weightKg?: number | null;
    age?: number | null;
    stepsBreakdown?: {
        totalSteps?: number;
        totalDistanceKm?: number;
        intervals?: Array<{ steps?: number; timeWalkedMinutes?: number }>;
    } | null;
    todayCompletedLogs?: ApiWorkoutLog[];
    todayWorkoutMinutes?: number;
}) {
    const w = params.weightKg && params.weightKg > 0 ? params.weightKg : 70;
    const safeAge = params.age && params.age >= 10 && params.age <= 100 ? Math.round(params.age) : 25;
    const maxHr = Math.max(150, 220 - safeAge);

    const totalSteps = params.stepsBreakdown?.totalSteps ?? 0;
    const totalDistKm = params.stepsBreakdown?.totalDistanceKm ?? 0;
    const intervals = params.stepsBreakdown?.intervals ?? [];

    const stepsKcal =
        totalDistKm > 0
            ? totalDistKm * w * 0.72
            : totalSteps > 0
              ? totalSteps * 0.04 * (w / 70)
              : 0;

    let peakMins = 0;
    let cardioMins = 0;
    let fatBurnMins = 0;

    for (const iv of intervals) {
        const ivSteps = iv?.steps ?? 0;
        if (ivSteps <= 0) continue;
        const walkMins = Math.max(1, Math.round(iv?.timeWalkedMinutes || Math.floor(ivSteps / 100) || 1));
        const cadence = ivSteps / walkMins;
        if (cadence >= 120) {
            cardioMins += walkMins * 0.6;
            fatBurnMins += walkMins * 0.4;
        } else if (cadence >= 95) {
            cardioMins += walkMins * 0.2;
            fatBurnMins += walkMins * 0.8;
        } else {
            fatBurnMins += walkMins;
        }
    }

    let workoutKcal = 0;
    const completedLogs = Array.isArray(params.todayCompletedLogs) ? params.todayCompletedLogs : [];

    if (completedLogs.length > 0) {
        for (const log of completedLogs) {
            const dur = Math.max(0, Math.round(Number(log?.durationMinutes) || 0));
            if (dur <= 0) continue;
            const details = Array.isArray(log.details) ? log.details : [];
            const detailCount = details.length;
            let cardioCount = 0;
            let compoundCount = 0;
            let heavyCount = 0;

            for (const d of details) {
                const cat = (d.exercise?.category || '').trim().toLowerCase();
                const mech = (d.exercise?.mechanic || '').trim().toLowerCase();
                const dWeight = Number(d.weightKg) || 0;
                if (cat === 'cardio' || cat === 'plyometrics') cardioCount += 1;
                if (mech === 'compound') compoundCount += 1;
                if (dWeight >= 0.6 * w) heavyCount += 1;
            }

            const cardioRatio = detailCount > 0 ? cardioCount / detailCount : 0;
            const compoundRatio = detailCount > 0 ? compoundCount / detailCount : 0.4;
            const heavyRatio = detailCount > 0 ? heavyCount / detailCount : 0.3;

            const met = Math.max(
                4.5,
                Math.min(8.5, 5.0 + 1.5 * compoundRatio + 1.0 * heavyRatio + 2.0 * cardioRatio)
            );
            workoutKcal += ((met * 3.5 * w) / 200) * dur;

            if (cardioRatio >= 0.5) {
                peakMins += dur * 0.25;
                cardioMins += dur * 0.55;
                fatBurnMins += dur * 0.2;
            } else if (compoundRatio >= 0.5 || heavyRatio >= 0.4) {
                peakMins += dur * 0.22;
                cardioMins += dur * 0.48;
                fatBurnMins += dur * 0.3;
            } else {
                peakMins += dur * 0.1;
                cardioMins += dur * 0.45;
                fatBurnMins += dur * 0.45;
            }
        }
    } else {
        const dur = Math.max(0, Math.round(params.todayWorkoutMinutes ?? 0));
        if (dur > 0) {
            workoutKcal = ((5.8 * 3.5 * w) / 200) * dur;
            peakMins += dur * 0.16;
            cardioMins += dur * 0.46;
            fatBurnMins += dur * 0.38;
        }
    }

    const totalActiveMinutes = Math.round(peakMins + cardioMins + fatBurnMins);
    const [peakPct, cardioPct, fatBurnPct] = largestRemainderPercentages([
        peakMins,
        cardioMins,
        fatBurnMins,
    ]);
    const stepsCalories = Math.round(stepsKcal);
    const workoutCalories = Math.round(workoutKcal);

    return {
        estimatedCaloriesBurnt: stepsCalories + workoutCalories,
        stepsCalories,
        workoutCalories,
        totalActiveMinutes,
        maxHr,
        hrZones: [
            {
                key: 'peak',
                label: 'Peak',
                pct: peakPct,
                minutes: Math.round(peakMins),
                minBpm: Math.round(maxHr * 0.85),
                maxBpm: maxHr,
            },
            {
                key: 'cardio',
                label: 'Cardio',
                pct: cardioPct,
                minutes: Math.round(cardioMins),
                minBpm: Math.round(maxHr * 0.7),
                maxBpm: Math.round(maxHr * 0.84),
            },
            {
                key: 'fatBurn',
                label: 'Fat Burn',
                pct: fatBurnPct,
                minutes: Math.round(fatBurnMins),
                minBpm: Math.round(maxHr * 0.5),
                maxBpm: Math.round(maxHr * 0.69),
            },
        ],
    };
}


