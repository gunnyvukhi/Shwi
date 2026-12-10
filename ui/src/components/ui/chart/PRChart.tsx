import { useState, useMemo } from 'react';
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

// ─── Types ───────────────────────────────────────────────────────────────────

type Exercise = 'Bench Press' | 'Squat' | 'Deadlift' | 'Lat Pulldown';

interface PRDataPoint {
    date: string;    // Nhãn trục X
    weight: number;  // Khối lượng tạ (kg)
    isPR?: boolean;  // Điểm phá kỷ lục (tự động tính toán)
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const PR_DATA: Record<Exercise, { data: PRDataPoint[]; currentPR: number; prDelta: number }> = {
    'Bench Press': {
        currentPR: 105,
        prDelta: 5,
        data: [
            { date: '01/06', weight: 80 },
            { date: '15/06', weight: 85 },
            { date: '01/07', weight: 82 },
            { date: '20/07', weight: 90 },
            { date: '05/08', weight: 90 },
            { date: '25/08', weight: 95 },
            { date: '10/09', weight: 95 },
            { date: '01/10', weight: 100 },
            { date: '15/10', weight: 100 },
            { date: '28/10', weight: 105 },
        ],
    },
    'Squat': {
        currentPR: 140,
        prDelta: 10,
        data: [
            { date: '01/06', weight: 100 },
            { date: '18/06', weight: 110 },
            { date: '05/07', weight: 110 },
            { date: '22/07', weight: 120 },
            { date: '08/08', weight: 120 },
            { date: '28/08', weight: 130 },
            { date: '15/09', weight: 130 },
            { date: '05/10', weight: 140 },
            { date: '20/10', weight: 140 },
            { date: '28/10', weight: 140 },
        ],
    },
    'Deadlift': {
        currentPR: 160,
        prDelta: 7.5,
        data: [
            { date: '01/06', weight: 120 },
            { date: '10/06', weight: 130 },
            { date: '02/07', weight: 130 },
            { date: '18/07', weight: 140 },
            { date: '05/08', weight: 140 },
            { date: '20/08', weight: 147.5 },
            { date: '08/09', weight: 147.5 },
            { date: '25/09', weight: 152.5 },
            { date: '12/10', weight: 152.5 },
            { date: '28/10', weight: 160 },
        ],
    },
    'Lat Pulldown': {
        currentPR: 85,
        prDelta: 2.5,
        data: [
            { date: '01/06', weight: 65 },
            { date: '20/06', weight: 70 },
            { date: '08/07', weight: 70 },
            { date: '28/07', weight: 75 },
            { date: '15/08', weight: 75 },
            { date: '03/09', weight: 80 },
            { date: '22/09', weight: 80 },
            { date: '10/10', weight: 82.5 },
            { date: '22/10', weight: 82.5 },
            { date: '28/10', weight: 85 },
        ],
    },
};

const EXERCISES: { id: Exercise; key: string }[] = [
    { id: 'Bench Press', key: 'exerciseBenchPress' },
    { id: 'Squat', key: 'exerciseSquat' },
    { id: 'Deadlift', key: 'exerciseDeadlift' },
    { id: 'Lat Pulldown', key: 'exerciseLatPulldown' },
];

// ─── Custom Tooltip ───────────────────────────────────────────────────────────

interface CustomTooltipProps {
    active?: boolean;
    payload?: { value: number; payload: PRDataPoint }[];
    label?: string;
}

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

// ─── PRChart Component ────────────────────────────────────────────────────────

export default function PRChart() {
    const { t } = useLanguage();
    const [activeExercise, setActiveExercise] = useState<Exercise>('Bench Press');

    const exerciseConfig = PR_DATA[activeExercise];
    const { currentPR, prDelta } = exerciseConfig;
    const deltaSign = prDelta >= 0 ? '+' : '';

    // Tự động tính toán điểm kỷ lục (isPR) duy nhất cho bài tập đang chọn
    const chartData = useMemo<PRDataPoint[]>(() => {
        const rawData = exerciseConfig.data;
        if (!rawData.length) return [];

        // Tìm mức tạ cao nhất trong toàn bộ lịch sử
        const maxWeight = Math.max(...rawData.map((d) => d.weight));

        // Điểm đầu tiên đạt mức tạ cao nhất này là kỷ lục (chỉ duy nhất 1 điểm isPR)
        const prIndex = rawData.findIndex((d) => d.weight === maxWeight);

        return rawData.map((item, index) => ({
            ...item,
            isPR: index === prIndex,
        }));
    }, [exerciseConfig.data]);

    return (
        <div className="prc-panel card-panel">
            {/* ── Header ── */}
            <div className="prc-header">
                {/* Left: Title + subtitle */}
                <div className="prc-header-left">
                    <h2 className="prc-title">
                        {t('dashboard.prProgressTitle')} <span className="prc-title-accent">{t('dashboard.prProgressHighlight')}</span>
                    </h2>
                    <p className="prc-subtitle">
                        {t('dashboard.prEstimated1RM')}
                        <span className="prc-subtitle-sep">•</span>
                        {t('dashboard.prCurrentRecord')}:&nbsp;
                        <span className="prc-pr-badge">
                            {currentPR} kg
                            <span className="prc-pr-delta">&nbsp;({deltaSign}{prDelta}kg)</span>
                        </span>
                    </p>
                </div>

                {/* Right: Segmented Control */}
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

            {/* ── Chart ── */}
            <div className="prc-chart-wrap">
                <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 18, right: 12, left: -18, bottom: 0 }}>
                        <defs>
                            <linearGradient id="prcGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} />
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
            </div>
        </div>
    );
}

