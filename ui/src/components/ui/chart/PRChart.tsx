import { useMemo } from 'react';
import { Dumbbell } from 'lucide-react';
import {
    AreaChart,
    Area,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
} from 'recharts';
import './PRChart.css';
import { useLanguage } from '../../../context/LanguageContext';
import { useUiPrefsStore } from '../../../store/useUiPrefsStore';
import { useWorkoutStore } from '../../../store/useWorkoutStore';
import type { PrExerciseId } from '../../../utils/uiPrefsStorage';
import { formatShortDayMonth } from '../../../utils/dateUtils';
import type { ApiWorkoutLog } from '../../../types/workout';

type Exercise = PrExerciseId;

interface PRDataPoint {
    date: string;
    isoDate: string;
    weight: number;
    isPR?: boolean;
}

const EXERCISES: { id: Exercise; key: string }[] = [
    { id: 'Bench Press', key: 'exerciseBenchPress' },
    { id: 'Squat', key: 'exerciseSquat' },
    { id: 'Deadlift', key: 'exerciseDeadlift' },
    { id: 'Lat Pulldown', key: 'exerciseLatPulldown' },
];

/**
 * Kiểm tra xem tên/slug bài tập từ nhật ký có khớp với một trong 4 bài chính theo dõi PR hay không.
 */
function matchesTrackedExercise(target: Exercise, name: string, slug: string): boolean {
    const haystack = `${name} ${slug}`.toLowerCase().replace(/[_-]+/g, ' ');
    switch (target) {
        case 'Bench Press':
            return haystack.includes('bench press') && !haystack.includes('dumbbell') && !haystack.includes('decline');
        case 'Squat':
            return haystack.includes('squat') && !haystack.includes('split') && !haystack.includes('jump');
        case 'Deadlift':
            return haystack.includes('deadlift') && !haystack.includes('romanian') && !haystack.includes('stiff');
        case 'Lat Pulldown':
            return haystack.includes('lat pulldown') || haystack.includes('pulldown');
        default:
            return false;
    }
}

/**
 * Trích xuất chuỗi điểm tiến độ mức tạ cao nhất theo từng ngày cho bài tập đang chọn từ lịch sử buổi tập.
 */
function buildExercisePrSeries(
    logs: ApiWorkoutLog[],
    target: Exercise
): { points: PRDataPoint[]; currentPR: number; prDelta: number } {
    const bestByDate = new Map<string, number>();

    for (const log of logs) {
        const rawDate = (log.workoutDate || log.createdAt || '').slice(0, 10);
        if (!rawDate || !/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) continue;
        const details = Array.isArray(log.details) ? log.details : [];

        for (const d of details) {
            const weight = typeof d.weightKg === 'number' ? d.weightKg : 0;
            if (!Number.isFinite(weight) || weight <= 0) continue;
            const exName = d.exercise?.name || '';
            const exSlug = d.exercise?.slug || '';
            if (!matchesTrackedExercise(target, exName, exSlug)) continue;

            const prev = bestByDate.get(rawDate);
            if (prev === undefined || weight > prev) {
                bestByDate.set(rawDate, Number(weight.toFixed(1)));
            }
        }
    }

    const sortedDates = Array.from(bestByDate.keys()).sort();
    if (sortedDates.length === 0) {
        return { points: [], currentPR: 0, prDelta: 0 };
    }

    const rawPoints: PRDataPoint[] = sortedDates.slice(-12).map((iso) => ({
        isoDate: iso,
        date: formatShortDayMonth(iso),
        weight: bestByDate.get(iso)!,
    }));

    const maxWeight = Math.max(...rawPoints.map((p) => p.weight));
    const prIndex = rawPoints.findIndex((p) => p.weight === maxWeight);
    const points = rawPoints.map((item, idx) => ({
        ...item,
        isPR: idx === prIndex,
    }));

    let prDelta = 0;
    if (prIndex > 0) {
        const prevMax = Math.max(...rawPoints.slice(0, prIndex).map((p) => p.weight));
        prDelta = Number((maxWeight - prevMax).toFixed(1));
    }

    return {
        points,
        currentPR: maxWeight,
        prDelta,
    };
}

interface CustomTooltipProps {
    active?: boolean;
    payload?: { value: number; payload: PRDataPoint }[];
    label?: string;
}

/**
 * Tooltip hiển thị ngày, mức tạ và huy hiệu kỷ lục cá nhân tại điểm dữ liệu đang xem.
 * - Input: props tooltip từ Recharts gồm trạng thái hiển thị, dữ liệu điểm đo và nhãn ngày.
 * - Output: Giao diện tooltip chi tiết hoặc null khi không trỏ chuột vào điểm nào.
 */
function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
    const { t } = useLanguage();
    if (!active || !payload?.length) return null;
    const point = payload[0].payload;
    return (
        <div className="prc-tooltip">
            <p className="prc-tooltip-date">{label}</p>
            <p className="prc-tooltip-val">
                <span className="prc-tooltip-dot" />
                {payload[0].value} kg
            </p>
            {point.isPR && (
                <div className="prc-tooltip-pr-wrapper">
                    <span className="prc-tooltip-pr">{t('dashboard.prPersonalRecord')}</span>
                </div>
            )}
        </div>
    );
}

/**
 * Biểu đồ vùng theo dõi tiến độ mức tạ cao nhất (PR) theo thời gian dựa trên nhật ký tập thực tế.
 * - Input: Không có.
 * - Output: Giao diện biểu đồ PR kèm thanh chọn bài tập và mức kỷ lục hiện tại.
 */
export default function PRChart() {
    const { t } = useLanguage();
    const activeExercise = useUiPrefsStore((s) => s.dashboardPrExercise);
    const setActiveExercise = useUiPrefsStore((s) => s.setDashboardPrExercise);
    const completedWorkouts = useWorkoutStore((s) => s.completedWorkouts);

    const { points: chartData, currentPR, prDelta } = useMemo(
        () => buildExercisePrSeries(completedWorkouts, activeExercise),
        [completedWorkouts, activeExercise]
    );

    const deltaSign = prDelta >= 0 ? '+' : '';

    return (
        <div className="prc-panel card-panel">
            {/* ── Phần đầu biểu đồ ── */}
            <div className="prc-header">
                {/* Bên trái: Tiêu đề và mức kỷ lục hiện tại */}
                <div className="prc-header-left">
                    <h2 className="prc-title">
                        {t('dashboard.prProgressTitle')}{' '}
                        <span className="prc-title-accent">{t('dashboard.prProgressHighlight')}</span>
                    </h2>
                    <p className="prc-subtitle">
                        {t('dashboard.prEstimated1RM')}
                        <span className="prc-subtitle-sep">•</span>
                        {t('dashboard.prCurrentRecord')}:&nbsp;
                        <span className="prc-pr-badge">
                            {currentPR > 0 ? `${currentPR} kg` : '--'}
                            {currentPR > 0 && prDelta !== 0 && (
                                <span className="prc-pr-delta">&nbsp;({deltaSign}{prDelta}kg)</span>
                            )}
                        </span>
                    </p>
                </div>

                {/* Bên phải: Thanh chọn bài tập */}
                <div className="prc-seg-control" role="tablist" aria-label={t('dashboard.prSelectExercise')}>
                    {EXERCISES.map((ex) => (
                        <button
                            key={ex.id}
                            type="button"
                            role="tab"
                            aria-selected={activeExercise === ex.id}
                            className={`prc-seg-btn${activeExercise === ex.id ? ' prc-seg-btn--active' : ''}`}
                            onClick={() => setActiveExercise(ex.id)}
                        >
                            {t(`dashboard.${ex.key}`)}
                        </button>
                    ))}
                </div>
            </div>

            {/* ── Khu vực vẽ biểu đồ ── */}
            <div className="prc-chart-wrap">
                {chartData.length === 0 ? (
                    <div className="prc-empty-state">
                        <Dumbbell size={26} aria-hidden="true" />
                        <p>{t('dashboard.prNoData')}</p>
                    </div>
                ) : (
                    <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartData} margin={{ top: 18, right: 12, left: -18, bottom: 0 }}>
                            <defs>
                                <linearGradient id="prcGrad" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.22} />
                                    <stop offset="90%" stopColor="var(--primary)" stopOpacity={0} />
                                </linearGradient>
                            </defs>

                            <CartesianGrid
                                strokeDasharray="3 3"
                                stroke="var(--grid-line)"
                                vertical={false}
                            />
                            <XAxis
                                dataKey="date"
                                stroke="var(--chart-text)"
                                fontSize={11}
                                tickLine={false}
                                axisLine={false}
                            />
                            <YAxis
                                stroke="var(--chart-text)"
                                fontSize={11}
                                tickLine={false}
                                axisLine={false}
                                domain={['dataMin - 5', 'dataMax + 5']}
                                tickFormatter={(v: number) => `${v}`}
                            />
                            <Tooltip
                                content={<CustomTooltip />}
                                cursor={{ stroke: 'var(--primary)', strokeWidth: 1, strokeDasharray: '4 4' }}
                            />
                            <Area
                                type="monotone"
                                dataKey="weight"
                                stroke="var(--primary)"
                                strokeWidth={3}
                                fill="url(#prcGrad)"
                                fillOpacity={1}
                                dot={{
                                    fill: 'var(--primary)',
                                    stroke: 'none',
                                    strokeWidth: 0,
                                    r: 3,
                                }}
                                activeDot={{
                                    r: 6,
                                    fill: 'var(--primary)',
                                    stroke: 'var(--bg-card-solid)',
                                    strokeWidth: 2.5,
                                }}
                                isAnimationActive={true}
                                animationDuration={500}
                                animationEasing="ease-out"
                            />
                        </AreaChart>
                    </ResponsiveContainer>
                )}
            </div>
        </div>
    );
}
