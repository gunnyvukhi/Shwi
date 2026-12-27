/**
 * ============================================================================
 * Tiện ích tính toán, lọc bài tập, phiên tập (Session) & thống kê thành tích
 * ============================================================================
 *
 * File này làm gì:
 * - Tính toán, chuẩn hóa thông số bài tập/ngày tập (thời gian nghỉ, tổng hiệp, số reps).
 * - Định dạng nhãn/mã viết tắt ngày tập, lọc thư viện bài tập, chuẩn hóa bài tập trong
 *   buổi tập đang diễn ra (workout session) và thống kê thành tích tập luyện
 *   (chuỗi ngày tập, kỷ lục cá nhân PR, tổng khối lượng tạ).
 * - Khác với `workoutDataConverter.ts` (chuyên chuyển đổi qua lại giữa API và UI).
 *
 * Đầu vào (Input):
 * - Thông tin bài tập/ngày tập (`RoutineExercise`, `ExerciseItem`, `SessionExerciseItem`, `SessionSetEntry`).
 * - Chuỗi số reps/thời gian nghỉ, từ khóa tìm kiếm & bộ lọc nhóm cơ/thiết bị.
 * - Danh sách nhật ký tập luyện (`ApiWorkoutLog[]`).
 *
 * Đầu ra (Output):
 * - Chuỗi nhãn/mã viết tắt ngày tập (`T2..CN`, `Push/Pull/Legs/...`), thời gian nghỉ hợp lệ (0-600 giây).
 * - Danh sách bài tập đã lọc (`ExerciseItem[]`), đối tượng bài tập dùng trong buổi tập (`SessionExerciseItem`).
 * - Số chuỗi ngày tập liên tiếp (streak), số buổi hoàn thành trong tuần, kỷ lục (`PersonalRecordItem[]`),
 *   và tổng khối lượng tạ ước tính (kg).
 *
 * Các hàm chính:
 * - `normalizeRestSeconds`: Giới hạn và chuẩn hóa thời gian nghỉ trong khoảng `[0, 600]` giây.
 * - `getTotalSets`: Tính tổng số hiệp (set) của danh sách bài tập.
 * - `inferDayType`: Xác định loại ngày `'WORKOUT'` hoặc `'REST'`.
 * - `hasCustomDayTitle`: Kiểm tra ngày tập có tên tùy chỉnh khác tên mặc định hay không.
 * - `getDayDisplayLabel`: Lấy tên hiển thị của ngày tập (hoặc dùng nhãn dự phòng).
 * - `getDayMeta`: Lấy thông tin nhãn và loại hiển thị của ngày tập.
 * - `stepRepsValue`: Tăng/giảm chuỗi số reps thêm `delta` đơn vị.
 * - `getDayShortCode`: Rút gọn tiêu đề hoặc nhóm cơ ngày tập thành mã ngắn (VD: `'Push'`, `'Pull'`, `'Legs'`).
 * - `createAddedRoutineExercise`: Tạo `RoutineExercise` mới từ bài tập trong thư viện hoặc tên tự nhập.
 * - `resolveCatalogExercise`: Tìm bài tập khớp trong thư viện theo ID hoặc tên.
 * - `filterExerciseCatalog`: Lọc thư viện bài tập theo từ khóa, nhóm cơ và thiết bị.
 * - `makeSessionItemId`: Tạo ID duy nhất tạm thời cho phần tử trong phiên tập.
 * - `routineExerciseToSessionItem`: Chuyển `RoutineExercise` thành `SessionExerciseItem` kèm mảng từng hiệp.
 * - `summarizeReps`: Tóm tắt chuỗi reps từ các hiệp trong phiên tập.
 * - `summarizeSessionExercises`: Gom tóm tắt bài tập trong buổi tập thành `RoutineExercise[]` để lưu nhật ký.
 * - `parseRepNumber`: Tách giá trị số reps đại diện từ chuỗi reps (VD: `'8-12'` -> `8`).
 * - `computeWorkoutStreak`: Tính chuỗi ngày tập liên tiếp (streak) tới hiện tại.
 * - `computeThisWeekCompletedCount`: Đếm số buổi tập đã hoàn thành trong tuần hiện tại.
 * - `extractPersonalRecords`: Trích xuất kỷ lục cá nhân (PR) mức tạ nặng nhất theo từng bài tập.
 * - `estimateSessionVolume`: Ước tính tổng khối lượng tạ (kg) của một buổi tập.
 * ============================================================================
 */

import type {
    ApiWorkoutLog,
    ExerciseItem,
    MuscleKey,
    RoutineExercise,
    SessionExerciseItem,
    SessionSetEntry,
    WorkoutDayType
} from '../types/workout';
import { formatDateIso } from './dateUtils';

export const DEFAULT_REST_SECONDS = 90;
export const DAY_LABELS_VI = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

export const MIN_PLAN_DAYS = 1;
export const MAX_PLAN_DAYS = 14;
export const DEFAULT_PLAN_DAYS = 7;

export type DayBadgeType = 'workout' | 'rest';

export const DAY_TYPE_META_MAP: Record<
    WorkoutDayType,
    { badgeKey: string; badgeType: DayBadgeType }
> = {
    WORKOUT: { badgeKey: 'workout.dayTypeWorkoutLabel', badgeType: 'workout' },
    REST: { badgeKey: 'workout.dayTypeRestLabel', badgeType: 'rest' }
};

const PUSH_MUSCLES = new Set<MuscleKey>(['chest', 'frontShoulder', 'triceps']);
const PULL_MUSCLES = new Set<MuscleKey>(['back', 'rearShoulder', 'traps', 'lowerBack', 'biceps']);
const LEG_MUSCLES = new Set<MuscleKey>(['quads', 'hamstrings', 'glutes', 'calves']);
const ARM_MUSCLES = new Set<MuscleKey>(['biceps', 'triceps', 'forearms']);
const SHOULDER_MUSCLES = new Set<MuscleKey>(['frontShoulder', 'rearShoulder']);

const GENERIC_WORKOUT_TITLE_RE =
    /^(?:workout(?:\s+session)?|tập|buổi(?:\s*tập)?|session|day|ngày)\s*\d*$/i;

const GENERIC_REST_TITLE_RE =
    /^(?:rest(?:\s+day)?|ngày\s*nghỉ(?:\s*\(rest\))?|nghỉ(?:\s*ngơi(?:\s*phục\s*hồi)?)?)\s*\d*$/i;

/**
 * Chuẩn hóa thời gian nghỉ (giây) và giới hạn trong khoảng `[0, 600]`, dùng `DEFAULT_REST_SECONDS` nếu không hợp lệ.
 * - Input: `val` (giá trị thời gian nghỉ đầu vào, có thể là số, chuỗi hoặc `null`/`undefined`).
 * - Output: Số nguyên giây hợp lệ trong khoảng `[0, 600]`.
 */
export function normalizeRestSeconds(val: unknown): number {
    if (val === null || val === undefined || val === '') return DEFAULT_REST_SECONDS;
    const parsed = Math.round(Number(val));
    if (Number.isNaN(parsed)) return DEFAULT_REST_SECONDS;
    return Math.min(600, Math.max(0, parsed));
}

/**
 * Tính tổng số hiệp tập (set) của một danh sách bài tập.
 * - Input: `exercises` (mảng bài tập có trường `sets` dạng số hoặc mảng hiệp, có thể `null`/`undefined`).
 * - Output: Tổng số hiệp tập hợp lệ (số nguyên không âm).
 */
export function getTotalSets(
    exercises?: Array<{ sets?: number | unknown[] }> | null
): number {
    if (!Array.isArray(exercises)) return 0;
    return exercises.reduce((sum, ex) => {
        if (Array.isArray(ex.sets)) {
            return sum + ex.sets.length;
        }
        const parsed = Number(ex.sets);
        return sum + (Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0);
    }, 0);
}

/**
 * Xác định loại ngày `'REST'` hoặc `'WORKOUT'` dựa trên cờ ngày nghỉ và loại chỉ định sẵn.
 * - Input: `_title` (tiêu đề ngày, không bắt buộc), `isRestDay` (cờ ngày nghỉ), `explicitType` (loại ngày chỉ định sẵn).
 * - Output: Giá trị `'REST'` hoặc `'WORKOUT'`.
 */
export function inferDayType(
    _title?: string,
    isRestDay?: boolean,
    explicitType?: WorkoutDayType
): WorkoutDayType {
    if (isRestDay) return 'REST';
    if (explicitType === 'REST') return 'REST';
    return 'WORKOUT';
}

/**
 * Kiểm tra xem ngày tập có tiêu đề tùy chỉnh khác các tên mặc định hay không.
 * - Input: `day` (đối tượng chứa `title` và cờ `isRestDay`).
 * - Output: `true` nếu có tiêu đề riêng, `false` nếu trống hoặc là tên mặc định.
 */
export function hasCustomDayTitle(day: {
    title?: string;
    isRestDay?: boolean;
}): boolean {
    const trimmed = (day.title || '').trim();
    if (!trimmed) return false;
    if (day.isRestDay) {
        return !GENERIC_REST_TITLE_RE.test(trimmed);
    }
    return !GENERIC_WORKOUT_TITLE_RE.test(trimmed);
}

/**
 * Lấy tiêu đề tùy chỉnh đã cắt khoảng trắng của ngày tập, hoặc dùng nhãn dự phòng nếu chưa đặt tên riêng.
 * - Input: `day` (thông tin ngày gồm `title`, `isRestDay`), `fallbackLabel` (nhãn mặc định khi không có tên riêng).
 * - Output: Chuỗi tên hiển thị của ngày tập.
 */
export function getDayDisplayLabel(
    day: { title?: string; isRestDay?: boolean },
    fallbackLabel: string
): string {
    if (hasCustomDayTitle(day)) {
        return (day.title || '').trim();
    }
    return fallbackLabel;
}

/**
 * Lấy khóa dịch và loại nhãn hiển thị cho ngày tập hoặc ngày nghỉ.
 * - Input: `title` (tiêu đề ngày), `isRestDay` (cờ ngày nghỉ), `explicitType` (loại ngày chỉ định sẵn).
 * - Output: Đối tượng gồm `badgeKey` và `badgeType` (`'workout'` hoặc `'rest'`).
 */
export function getDayMeta(title: string, isRestDay: boolean, explicitType?: WorkoutDayType) {
    const resolvedType = inferDayType(title, isRestDay, explicitType);
    return DAY_TYPE_META_MAP[resolvedType] || DAY_TYPE_META_MAP.WORKOUT;
}

/**
 * Tăng hoặc giảm giá trị số `reps` đơn lẻ hoặc dạng khoảng (VD: `'10'`, `'8-12'`) trong giới hạn `[1, 100]`.
 * - Input: `current` (chuỗi số `reps` hiện tại), `delta` (bước thay đổi âm hoặc dương).
 * - Output: Chuỗi số `reps` mới sau khi điều chỉnh.
 */
export function stepRepsValue(current: string, delta: number): string {
    const trimmed = (current || '').trim();
    const rangeMatch = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
        const low = Math.min(100, Math.max(1, Number(rangeMatch[1]) + delta));
        const high = Math.min(100, Math.max(low, Number(rangeMatch[2]) + delta));
        return `${low}-${high}`;
    }
    const numMatch = trimmed.match(/^(\d+)$/);
    if (numMatch) {
        const next = Math.min(100, Math.max(1, Number(numMatch[1]) + delta));
        return String(next);
    }
    return String(Math.min(100, Math.max(1, 10 + delta)));
}

/**
 * Rút gọn tiêu đề hoặc các nhóm cơ chính của ngày tập thành mã viết tắt 1–2 ký tự (VD: `PS`, `PL`, `LG`, `AR`).
 * - Input: `day` (thông tin ngày tập gồm `title`, `isRestDay`, `targetMuscleGroups`, `exercises`).
 * - Output: Mã viết tắt ngắn gọn (`'—'` nếu là ngày nghỉ, `'WK'` nếu không xác định được).
 */
export function getDayShortCode(day: {
    title?: string;
    isRestDay?: boolean;
    targetMuscleGroups?: MuscleKey[];
    exercises?: RoutineExercise[];
}): string {
    if (day.isRestDay) return '—';

    const titleLower = (day.title || '').trim().toLowerCase();

    if (titleLower) {
        if (/\bpush\b|đẩy/.test(titleLower)) return 'PS';
        if (/\bpull\b|kéo/.test(titleLower)) return 'PL';
        if (/\bupper\b|thân trên/.test(titleLower)) return 'UP';
        if (/\blower\b|thân dưới/.test(titleLower)) return 'LW';
        if (/\bfull\b|toàn thân/.test(titleLower)) return 'FB';
        if (/\bcardio\b|\bhiit\b|\brun\b|chạy/.test(titleLower)) return 'CD';

        const hasChest = /\bchest\b|ngực/.test(titleLower);
        const hasBack = /\bback\b|\blats?\b|lưng|xô/.test(titleLower);
        const hasTricepOrShoulder = /\btriceps?\b|\bshoulders?\b|\bdelts?\b|tay sau|vai/.test(titleLower);
        const hasBicep = /\bbiceps?\b|tay trước/.test(titleLower);

        if (hasChest && hasTricepOrShoulder && !hasBack) return 'PS';
        if (hasBack && hasBicep && !hasChest) return 'PL';
        if (/\blegs?\b|\bquads?\b|\bhamstrings?\b|\bglutes?\b|\bcalves?\b|chân|đùi|mông/.test(titleLower)) return 'LG';
        if (hasChest) return 'CH';
        if (hasBack) return 'BK';
        if (/\bshoulders?\b|\bdelts?\b|vai/.test(titleLower)) return 'SH';
        if (/\barms?\b|\bbiceps?\b|\btriceps?\b|\bforearms?\b|tay/.test(titleLower)) return 'AR';
        if (/\babs\b|\bcore\b|bụng/.test(titleLower)) return 'AB';
    }

    const muscles = new Set<MuscleKey>();
    for (const ex of day.exercises || []) {
        if (ex.targetMuscle && ex.targetMuscle !== 'head') {
            muscles.add(ex.targetMuscle);
        }
    }
    if (muscles.size === 0) {
        for (const m of day.targetMuscleGroups || []) {
            if (m && m !== 'head') {
                muscles.add(m);
            }
        }
    }

    if (muscles.size > 0) {
        const list = Array.from(muscles);
        const nonAbs = list.filter((m) => m !== 'abs');

        if (nonAbs.length === 0) return 'AB';
        if (nonAbs.every((m) => ARM_MUSCLES.has(m))) return 'AR';
        if (nonAbs.every((m) => LEG_MUSCLES.has(m))) return 'LG';
        if (nonAbs.length === 1) {
            const single = nonAbs[0];
            if (single === 'chest') return 'CH';
            if (single === 'back' || single === 'lowerBack' || single === 'traps') return 'BK';
            if (SHOULDER_MUSCLES.has(single)) return 'SH';
        }

        const hasLeg = nonAbs.some((m) => LEG_MUSCLES.has(m));
        const hasUpper = nonAbs.some((m) => !LEG_MUSCLES.has(m));
        if (hasLeg && hasUpper) return 'FB';

        if (nonAbs.every((m) => PUSH_MUSCLES.has(m))) return 'PS';
        if (nonAbs.every((m) => PULL_MUSCLES.has(m))) return 'PL';
        return 'UP';
    }

    const isGenericTitle =
        !titleLower ||
        /^(workout|day|buổi(?:\s*tập)?|ngày)\s*\d*$/i.test(titleLower);
    if (!isGenericTitle) {
        const letters = titleLower.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase();
        if (letters) return letters;
    }

    return 'WK';
}

/**
 * Tạo mới một mục bài tập `RoutineExercise` từ mẫu bài tập trong thư viện.
 * - Input: `exTemplate` (bài tập mẫu `ExerciseItem`), `order` (thứ tự bài tập trong buổi), `overrides` (các trường ghi đè tùy chọn).
 * - Output: Đối tượng `RoutineExercise` hoàn chỉnh sẵn sàng thêm vào ngày tập.
 */
export function createAddedRoutineExercise(
    exTemplate: ExerciseItem,
    order: number,
    overrides?: Partial<RoutineExercise>
): RoutineExercise {
    return {
        id: `ex-added-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dbExerciseId: exTemplate.dbId,
        slug: exTemplate.slug || exTemplate.id,
        exerciseOrder: order,
        exerciseId: exTemplate.id,
        name: exTemplate.name,
        nameVi: exTemplate.nameVi,
        targetMuscle: exTemplate.targetMuscle,
        sets: exTemplate.defaultSets || 4,
        reps: exTemplate.defaultReps || '10',
        weightKg: 0,
        restSeconds: DEFAULT_REST_SECONDS,
        ...overrides
    };
}

/**
 * Tìm bài tập khớp trong thư viện theo thứ tự ưu tiên: ID cơ sở dữ liệu, slug/ID hoặc tên bài tập.
 * - Input: `ref` (thông tin tham chiếu bài tập gồm `dbExerciseId`, `exerciseId`, `slug`, `name`), `catalog` (thư viện bài tập `ExerciseItem[]`).
 * - Output: Đối tượng `ExerciseItem` khớp đầu tiên hoặc `undefined` nếu không tìm thấy.
 */
export function resolveCatalogExercise(
    ref: { dbExerciseId?: number; exerciseId?: string | number; slug?: string; name?: string },
    catalog: ExerciseItem[]
): ExerciseItem | undefined {
    if (typeof ref.dbExerciseId === 'number') {
        const byDbId = catalog.find((item) => item.dbId === ref.dbExerciseId);
        if (byDbId) return byDbId;
    }
    if (typeof ref.exerciseId === 'number') {
        const byNumericId = catalog.find((item) => item.dbId === ref.exerciseId);
        if (byNumericId) return byNumericId;
    }
    const slugKey = (ref.slug || (typeof ref.exerciseId === 'string' ? ref.exerciseId : '')).trim();
    if (slugKey) {
        const bySlug = catalog.find((item) => item.slug === slugKey || item.id === slugKey);
        if (bySlug) return bySlug;
    }
    const nameKey = (ref.name || '').trim().toLowerCase();
    if (nameKey) {
        return catalog.find(
            (item) =>
                item.name.trim().toLowerCase() === nameKey ||
                item.nameVi.trim().toLowerCase() === nameKey
        );
    }
    return undefined;
}

/**
 * Lọc thư viện bài tập theo từ khóa tìm kiếm trên tên, slug, thiết bị, nhóm cơ và phân loại.
 * - Input: `catalog` (danh sách bài tập gốc), `query` (từ khóa tìm kiếm), `getMuscleLabel` (hàm lấy tên nhóm cơ hiển thị), `options` (giới hạn số lượng `limit` và cờ tìm theo danh mục `includeCategory`).
 * - Output: Mảng `ExerciseItem[]` khớp từ khóa, giới hạn tối đa theo `limit` (mặc định 80).
 */
export function filterExerciseCatalog(
    catalog: ExerciseItem[],
    query: string,
    getMuscleLabel?: (muscle: MuscleKey) => string,
    options?: { limit?: number; includeCategory?: boolean }
): ExerciseItem[] {
    const q = query.trim().toLowerCase();
    const limit = options?.limit ?? 80;
    const includeCategory = options?.includeCategory ?? true;

    const matches = !q
        ? catalog
        : catalog.filter((ex) => {
              const muscleLabel = getMuscleLabel
                  ? (getMuscleLabel(ex.targetMuscle) || '').toLowerCase()
                  : '';
              return (
                  ex.name.toLowerCase().includes(q) ||
                  ex.nameVi.toLowerCase().includes(q) ||
                  (ex.slug || '').toLowerCase().includes(q) ||
                  String(ex.equipment || '').toLowerCase().includes(q) ||
                  ex.targetMuscle.toLowerCase().includes(q) ||
                  (muscleLabel ? muscleLabel.includes(q) : false) ||
                  (includeCategory ? String(ex.category || '').toLowerCase().includes(q) : false)
              );
          });

    return matches.slice(0, limit);
}

/**
 * Tạo ID duy nhất tạm thời phía giao diện cho bài tập và các hiệp trong buổi tập.
 * - Input: `prefix` (tiền tố phân loại ID).
 * - Output: Chuỗi ID duy nhất kèm dấu thời gian và hậu tố ngẫu nhiên.
 */
export function makeSessionItemId(prefix: string): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Chuyển bài tập trong kế hoạch (`RoutineExercise`) thành `SessionExerciseItem` kèm danh sách từng hiệp chi tiết.
 * - Input: `ex` (bài tập từ kế hoạch), `idx` (vị trí bài tập trong buổi).
 * - Output: Đối tượng `SessionExerciseItem` với các hiệp khởi tạo chưa hoàn thành.
 */
export function routineExerciseToSessionItem(
    ex: RoutineExercise,
    idx: number
): SessionExerciseItem {
    const setsCount = Math.min(20, Math.max(1, Math.round(Number(ex.sets) || 4)));
    const defaultReps = String(ex.reps || '10').trim() || '10';
    const defaultWeight = Math.max(0, Number(ex.weightKg) || 0);
    const restSeconds = normalizeRestSeconds(ex.restSeconds);

    return {
        id: ex.id || `session-ex-${idx}-${Date.now()}`,
        detailExId: ex.detailExId,
        dbExerciseId: ex.dbExerciseId,
        slug: ex.slug,
        exerciseOrder: ex.exerciseOrder || idx + 1,
        exerciseId: ex.exerciseId,
        name: ex.name,
        nameVi: ex.nameVi,
        targetMuscle: ex.targetMuscle,
        restSeconds,
        sets: Array.from({ length: setsCount }, (_, sIdx) => ({
            id: makeSessionItemId(`set-${idx}-${sIdx}`),
            setNumber: sIdx + 1,
            reps: defaultReps,
            weightKg: defaultWeight,
            completed: false
        }))
    };
}

/**
 * Tóm tắt số `reps` của các hiệp tập thành một số hoặc một khoảng (VD: `"8-12"`).
 * - Input: `sets` (mảng các hiệp `SessionSetEntry[]` của bài tập).
 * - Output: Chuỗi `reps` đại diện (mặc định `'10'` nếu chưa có hiệp nào).
 */
export function summarizeReps(sets: SessionSetEntry[]): string {
    if (sets.length === 0) return '10';
    const values = sets.map((s) => String(s.reps || '10').trim() || '10');
    if (values.every((v) => v === values[0])) {
        return values[0];
    }
    const nums = values.map((v) => Number(v));
    if (nums.every((n) => Number.isFinite(n) && n > 0)) {
        const min = Math.min(...nums);
        const max = Math.max(...nums);
        return min === max ? String(min) : `${min}-${max}`;
    }
    return values[0];
}

/**
 * Gom kết quả các bài tập đang tập trong phiên thành mảng `RoutineExercise[]` tóm tắt để lưu nhật ký.
 * - Input: `exercises` (danh sách bài tập `SessionExerciseItem[]` trong buổi tập).
 * - Output: Mảng `RoutineExercise[]` với số hiệp hiệu lực, chuỗi `reps` và mức tạ cao nhất.
 */
export function summarizeSessionExercises(
    exercises: SessionExerciseItem[]
): RoutineExercise[] {
    return exercises
        .filter((ex) => ex.sets.length > 0)
        .map((ex, idx) => {
            const completedSets = ex.sets.filter((s) => s.completed);
            const effectiveSets = completedSets.length > 0 ? completedSets : ex.sets;
            const maxWeight = Math.max(
                0,
                ...effectiveSets.map((s) => Math.max(0, Number(s.weightKg) || 0))
            );
            return {
                id: ex.id,
                detailExId: ex.detailExId,
                dbExerciseId: ex.dbExerciseId,
                slug: ex.slug,
                exerciseOrder: idx + 1,
                exerciseId: ex.exerciseId,
                name: ex.name,
                nameVi: ex.nameVi,
                targetMuscle: ex.targetMuscle,
                sets: effectiveSets.length,
                reps: summarizeReps(effectiveSets),
                weightKg: maxWeight,
                restSeconds: normalizeRestSeconds(ex.restSeconds)
            };
        });
}

/**
 * Tách số nguyên `reps` đầu tiên từ chuỗi `reps` (mặc định trả về `10` nếu không đọc được).
 * - Input: `repsRaw` (chuỗi `reps` gốc, có thể `undefined`).
 * - Output: Số `reps` nguyên dương đại diện.
 */
export function parseRepNumber(repsRaw: string | undefined): number {
    if (!repsRaw) return 10;
    const nums = repsRaw.match(/\d+/g);
    if (!nums || nums.length === 0) return 10;
    const parsed = Number(nums[0]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 10;
}

/**
 * Tính chuỗi số ngày tập luyện liên tiếp kéo dài đến hôm nay hoặc hôm qua.
 * - Input: `logs` (danh sách nhật ký tập luyện `ApiWorkoutLog[]`).
 * - Output: Số ngày tập liên tiếp (trả về `0` nếu không có buổi tập gần đây).
 */
export function computeWorkoutStreak(logs: ApiWorkoutLog[]): number {
    const dates = new Set<string>();
    for (const log of logs) {
        if (log.workoutDate && /^\d{4}-\d{2}-\d{2}/.test(log.workoutDate)) {
            dates.add(log.workoutDate.slice(0, 10));
        }
    }
    if (dates.size === 0) return 0;

    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    const todayIso = formatDateIso(cursor);

    if (!dates.has(todayIso)) {
        cursor.setDate(cursor.getDate() - 1);
        if (!dates.has(formatDateIso(cursor))) {
            return 0;
        }
    }

    let streak = 0;
    while (dates.has(formatDateIso(cursor))) {
        streak += 1;
        cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
}

/**
 * Đếm số buổi tập nằm trong tuần hiện tại (tính từ thứ Hai đến Chủ nhật).
 * - Input: `logs` (danh sách nhật ký tập luyện `ApiWorkoutLog[]`).
 * - Output: Số lượng buổi tập trong tuần hiện tại.
 */
export function computeThisWeekCompletedCount(logs: ApiWorkoutLog[]): number {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const dayOfWeek = now.getDay(); // 0=Chủ nhật..6=Thứ bảy
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

    const monday = new Date(now);
    monday.setDate(now.getDate() + diffToMonday);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const mondayIso = formatDateIso(monday);
    const sundayIso = formatDateIso(sunday);

    return logs.filter((log) => {
        if (!log.workoutDate) return false;
        const d = log.workoutDate.slice(0, 10);
        return d >= mondayIso && d <= sundayIso;
    }).length;
}

export interface PersonalRecordItem {
    id: string;
    name: string;
    weightKg: number;
    sets: number;
    reps: string;
    date: string | null;
}

/**
 * Trích xuất danh sách kỷ lục cá nhân (PR) theo mức tạ nặng nhất của từng bài tập.
 * - Input: `logs` (danh sách nhật ký tập luyện `ApiWorkoutLog[]`), `limit` (số kỷ lục tối đa trả về, mặc định `6`).
 * - Output: Mảng `PersonalRecordItem[]` sắp xếp theo mức tạ giảm dần.
 */
export function extractPersonalRecords(
    logs: ApiWorkoutLog[],
    limit = 6
): PersonalRecordItem[] {
    const byName = new Map<string, PersonalRecordItem>();

    for (const log of logs) {
        const details = Array.isArray(log.details) ? log.details : [];
        const logDate = log.workoutDate || log.createdAt || null;

        for (const detail of details) {
            const weight = typeof detail.weightKg === 'number' ? detail.weightKg : 0;
            const exName = detail.exercise?.name?.trim();
            if (!exName || !Number.isFinite(weight) || weight <= 0) continue;

            const key = exName.toLowerCase();
            const existing = byName.get(key);
            if (
                !existing ||
                weight > existing.weightKg ||
                (weight === existing.weightKg && (logDate || '') > (existing.date || ''))
            ) {
                byName.set(key, {
                    id: `${key}-${detail.exerciseId}`,
                    name: exName,
                    weightKg: Number(weight.toFixed(1)),
                    sets: detail.sets || 1,
                    reps: detail.reps || '10',
                    date: logDate
                });
            }
        }
    }

    return Array.from(byName.values())
        .sort((a, b) => b.weightKg - a.weightKg)
        .slice(0, limit);
}

/**
 * Ước tính tổng khối lượng tạ đã nâng (kg) trong một buổi tập.
 * - Input: `log` (bản ghi buổi tập `ApiWorkoutLog`).
 * - Output: Tổng khối lượng tạ làm tròn theo kg (`sets * reps * weightKg`).
 */
export function estimateSessionVolume(log: ApiWorkoutLog): number {
    const details = Array.isArray(log.details) ? log.details : [];
    let total = 0;
    for (const detail of details) {
        const weight =
            typeof detail.weightKg === 'number' && detail.weightKg > 0 ? detail.weightKg : 0;
        const sets = detail.sets > 0 ? detail.sets : 0;
        const reps = parseRepNumber(detail.reps);
        total += sets * reps * weight;
    }
    return Math.round(total);
}
