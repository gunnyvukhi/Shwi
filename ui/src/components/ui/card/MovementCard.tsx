import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './MovementCard.css';
import { Flame, Dumbbell, ArrowUpRight } from 'lucide-react';
import { PATHS } from '../../../routes/paths';
import { useAuthStore } from '../../../store/useAuthStore';
import { useWorkoutStore } from '../../../store/useWorkoutStore';
import {
    BarChart,
    Bar,
    Cell,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer
} from 'recharts';
import { useLanguage } from '../../../context/LanguageContext';
import { formatDateIso, getMondayOfWeek, getTodayIso, shiftDateStr } from '../../../utils/dateUtils';
import { parseTimeToMinutes, formatMinutesToHhMm } from '../../../utils/timeUtils';
import { computeMovementSummaryLive } from '../../../utils/bodyMetricsCalculator';

interface StepsHourlyData {
    distanceKm: number;
    steps: number;
    timeLabel: string;
    timeWalkedMinutes: number;
}

export interface MovementCardProps {
    className?: string;
}

const WEEKDAY_KEYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

const defaultWorkoutLogs: Record<string, { name: string; time: string }> = {
    Monday: { name: '', time: '0m' },
    Tuesday: { name: '', time: '0m' },
    Wednesday: { name: '', time: '0m' },
    Thursday: { name: '', time: '0m' },
    Friday: { name: '', time: '0m' },
    Saturday: { name: '', time: '0m' },
    Sunday: { name: '', time: '0m' },
};

/**
 * Thẻ tổng hợp hoạt động vận động gồm số bước chân, calo tiêu thụ ước tính và biểu đồ tập gym trong tuần.
 * - Input: props chính gồm className (lớp CSS bổ sung, tùy chọn).
 * - Output: Giao diện thẻ vận động với vòng tiến độ bước chân, phân bổ vùng nhịp tim và biểu đồ buổi tập.
 */
export default function MovementCard({
    className = ''
}: MovementCardProps) {
    const navigate = useNavigate();
    const { t } = useLanguage();
    const [hoveredStepIndex, setHoveredStepIndex] = useState<number | null>(null);

    const user = useAuthStore((state) => state.user);
    const currentMondayIso = formatDateIso(getMondayOfWeek(0));
    const todayIso = getTodayIso();
    const cachedWeek = useWorkoutStore((s) => s.schedulesByWeek[currentMondayIso]);
    const completedWorkouts = useWorkoutStore((s) => s.completedWorkouts);
    const hasLoadedCompletedWorkouts = useWorkoutStore((s) => s.hasLoadedCompletedWorkouts);

    const stepsGoal = user?.profile?.targetSteps || 0;
    const stepsCurrent = user?.steps?.totalSteps || 0;

    const stepsPct = stepsGoal > 0 ? Math.min(100, Math.round((stepsCurrent / stepsGoal) * 100)) : 0;
    const stepsData: StepsHourlyData[] = user?.steps?.intervals ?? [];
    const maxSteps = stepsData.length > 0 ? Math.max(...stepsData.map(b => b.steps), 1) : 1;

    const weekDates = useMemo(
        () => WEEKDAY_KEYS.map((_, idx) => shiftDateStr(currentMondayIso, idx)),
        [currentMondayIso]
    );

    const completedByDate = useMemo(() => {
        const map: Record<string, { names: string[]; totalMins: number }> = {};
        for (const w of completedWorkouts || []) {
            const dateKey = (w.workoutDate || w.createdAt || '').slice(0, 10);
            if (!dateKey || !weekDates.includes(dateKey)) continue;
            if (!map[dateKey]) {
                map[dateKey] = { names: [], totalMins: 0 };
            }
            const focus = (w.workoutName || '').trim();
            if (focus && !map[dateKey].names.includes(focus)) {
                map[dateKey].names.push(focus);
            }
            map[dateKey].totalMins += Math.max(0, Math.round(Number(w.durationMinutes) || 0));
        }
        return map;
    }, [completedWorkouts, weekDates]);

    // Ưu tiên dữ liệu hoàn thành / lịch tập live từ useWorkoutStore, chỉ fallback về user.workoutLogs khi store chưa tải
    const rawWorkoutLogs: Record<string, { name: string; time: string }> = useMemo(() => {
        return WEEKDAY_KEYS.reduce((acc, dayKey, idx) => {
            const dateIso = weekDates[idx];
            const completedEntry = completedByDate[dateIso];
            const scheduledDay = Array.isArray(cachedWeek)
                ? cachedWeek.find((d) => d.date === dateIso || d.dayOfWeek === idx)
                : undefined;

            if (completedEntry && (completedEntry.totalMins > 0 || completedEntry.names.length > 0)) {
                acc[dayKey] = {
                    name: completedEntry.names.join(' + '),
                    time: formatMinutesToHhMm(completedEntry.totalMins) || `${completedEntry.totalMins}m`,
                };
            } else if (scheduledDay) {
                if (!scheduledDay.isRestDay && !scheduledDay.skipped && scheduledDay.completed && scheduledDay.durationMinutes > 0) {
                    acc[dayKey] = {
                        name: scheduledDay.title || '',
                        time: formatMinutesToHhMm(scheduledDay.durationMinutes) || `${scheduledDay.durationMinutes}m`,
                    };
                } else {
                    acc[dayKey] = defaultWorkoutLogs[dayKey];
                }
            } else {
                acc[dayKey] = user?.workoutLogs?.[dayKey] || defaultWorkoutLogs[dayKey];
            }
            return acc;
        }, {} as Record<string, { name: string; time: string }>);
    }, [cachedWeek, completedByDate, user?.workoutLogs, weekDates]);

    const workoutChartData = Object.entries(rawWorkoutLogs).map(([fieldKey, item]) => {
        const mins = parseTimeToMinutes(item?.time || '');
        return {
            day: t(`common.${fieldKey.toLowerCase()}`),
            name: item?.name || '',
            time: item?.time ? (formatMinutesToHhMm(mins) || item.time) : formatMinutesToHhMm(mins),
            mins,
        };
    });

    const totalGymMinutes = workoutChartData.reduce((acc, curr) => acc + curr.mins, 0);
    const activeSessions = workoutChartData.filter(d => d.mins > 0).length;

    const todayCompletedLogs = useMemo(
        () =>
            (completedWorkouts || []).filter(
                (w) => (w.workoutDate || w.createdAt || '').slice(0, 10) === todayIso
            ),
        [completedWorkouts, todayIso]
    );

    const todayEnglishDay = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date().getDay()];
    const todayWorkoutMins = parseTimeToMinutes(rawWorkoutLogs[todayEnglishDay]?.time || '');
    const movement =
        hasLoadedCompletedWorkouts || Boolean(cachedWeek) || !user?.movement
            ? computeMovementSummaryLive({
                  weightKg: user?.metrics?.weight,
                  age: user?.profile?.age,
                  stepsBreakdown: user?.steps,
                  todayCompletedLogs,
                  todayWorkoutMinutes: todayWorkoutMins,
              })
            : user.movement;
    const dateLocale = t('dashboard.dateLocale') || 'vi-VN';

    const zoneColorClasses: Record<string, string> = {
        peak: 'movement-zone-peak',
        cardio: 'movement-zone-cardio',
        fatBurn: 'movement-zone-fatburn',
    };

    const hrZones = movement.hrZones.map((z) => ({
        ...z,
        colorClass: zoneColorClasses[z.key] || 'movement-zone-fatburn',
    }));

    return (
        <div className={`movement-card ${className}`}>
            {/* Phần đầu thẻ */}
            <div className="movement-header">
                <span className="movement-title">{t('dashboard.movement')}</span>
                <span className="movement-today-tag">{t('common.today')}</span>
            </div>

            {/* Số bước chân và thời gian vận động đặt cạnh nhau */}
            <div className="movement-metrics-row">
                {/* Ô hiển thị số bước chân */}
                <div className="movement-metric-box">
                    <div className="movement-metric-main">
                        <div className="movement-ring-wrapper">
                            <svg viewBox="0 0 56 56" className="movement-ring-svg">
                                <circle cx="28" cy="28" r="23" className="movement-ring-bg" />
                                <circle
                                    cx="28" cy="28" r="23"
                                    className="movement-ring-progress"
                                    strokeDasharray={`${2 * Math.PI * 23}`}
                                    strokeDashoffset={`${2 * Math.PI * 23 * (1 - stepsPct / 100)}`}
                                />
                            </svg>
                            <div className="movement-ring-center">
                                <span className="movement-ring-text">{stepsPct || '--'}%</span>
                            </div>
                        </div>
                        <div className="movement-metric-details">
                            <p className="movement-metric-label">{t('dashboard.steps')}</p>
                            <p className="movement-metric-value">{stepsCurrent.toLocaleString()}</p>
                            <p className="movement-metric-sub">{t('dashboard.stepGoal', { val: stepsGoal.toLocaleString() })}</p>
                        </div>
                    </div>

                    {/* Biểu đồ cột bước chân theo từng khung giờ */}
                    <div className="movement-metric-footer">
                        <div className="movement-hour-bars-wrap">
                            <div className="movement-hour-bars">
                                {stepsData.map((b, index) => {
                                    const heightPx = Math.max(3, Math.round((b.steps / maxSteps) * 28));
                                    const isHovered = hoveredStepIndex === index;
                                    return (
                                        <div
                                            key={b.timeLabel || index}
                                            className={`movement-hour-col ${isHovered ? 'hovered' : ''}`}
                                            onMouseEnter={() => setHoveredStepIndex(index)}
                                            onMouseLeave={() => setHoveredStepIndex(null)}
                                        >
                                            <div
                                                className="movement-hour-bar"
                                                style={{ height: `${heightPx}px` }}
                                            />
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Tooltip hiển thị chi tiết khi di chuột vào cột */}
                            {hoveredStepIndex !== null && stepsData[hoveredStepIndex] && (
                                <div
                                    className="movement-hour-tooltip"
                                    style={{
                                        left: `${((hoveredStepIndex + 0.5) / stepsData.length) * 100}%`,
                                        transform:
                                            hoveredStepIndex === 0
                                                ? 'translate(-15%, -100%)'
                                                : hoveredStepIndex === stepsData.length - 1
                                                    ? 'translate(-85%, -100%)'
                                                    : 'translate(-50%, -100%)',
                                    }}
                                >
                                    <div className="movement-hour-tooltip-time">
                                        {stepsData[hoveredStepIndex].timeLabel}
                                    </div>
                                    <div className="movement-hour-tooltip-body">
                                        <div className="movement-hour-tooltip-row">
                                            <span className="tooltip-label">{t('dashboard.steps')}:</span>
                                            <span className="tooltip-val highlight-steps">
                                                {stepsData[hoveredStepIndex].steps.toLocaleString()}
                                            </span>
                                        </div>
                                        <div className="movement-hour-tooltip-row">
                                            <span className="tooltip-label">{t('common.distance')}:</span>
                                            <span className="tooltip-val">
                                                {stepsData[hoveredStepIndex].distanceKm ?? '--'} km
                                            </span>
                                        </div>
                                        <div className="movement-hour-tooltip-row">
                                            <span className="tooltip-label">{t('common.time')}:</span>
                                            <span className="tooltip-val highlight-time">
                                                {stepsData[hoveredStepIndex].timeWalkedMinutes
                                                    ? formatMinutesToHhMm(stepsData[hoveredStepIndex].timeWalkedMinutes)
                                                    : '--'}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="movement-hour-labels">
                            {stepsData.map((b, idx) => (
                                <span
                                    key={b.timeLabel || idx}
                                    className={`movement-hour-label ${hoveredStepIndex === idx ? 'active' : ''}`}
                                >
                                    {b.timeLabel || '--'}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Ô hiển thị calo tiêu thụ và vùng nhịp tim */}
                <div className="movement-metric-box">
                    <div className="movement-metric-main">
                        <div className="movement-active-icon-wrapper">
                            <Flame size={22} strokeWidth={2.2} className="movement-flame-icon" aria-hidden="true" />
                        </div>
                        <div className="movement-metric-details">
                            <p className="movement-metric-label">{t('dashboard.estCaloriesBurnt')}</p>
                            <p className="movement-metric-value">
                                {movement.estimatedCaloriesBurnt > 0
                                    ? `${movement.estimatedCaloriesBurnt.toLocaleString(dateLocale)} Kcal`
                                    : '---- Kcal'}
                            </p>
                            <p className="movement-metric-sub">
                                {movement.estimatedCaloriesBurnt > 0
                                    ? t('dashboard.caloriesBreakdownSub', {
                                          steps: movement.stepsCalories.toLocaleString(dateLocale),
                                          workout: movement.workoutCalories.toLocaleString(dateLocale),
                                      })
                                    : t('dashboard.endOfTheDay')}
                            </p>
                        </div>
                    </div>

                    {/* Thanh phân bổ theo các vùng nhịp tim */}
                    <div className="movement-metric-footer">
                        <div className="movement-zones-list">
                            {hrZones.map(z => (
                                <div
                                    key={z.key}
                                    className="movement-zone-row"
                                    title={`${z.label} (${z.minBpm}–${z.maxBpm} bpm)`}
                                >
                                    <span className="movement-zone-label">{z.label}</span>
                                    <div className="movement-zone-track">
                                        <div
                                            className={`movement-zone-fill ${z.colorClass}`}
                                            style={{ width: `${z.pct}%` }}
                                        />
                                    </div>
                                    <span className="movement-zone-pct">{`${z.pct > 0 ? z.pct : '--'}%`}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Khối biểu đồ buổi tập gym trong tuần */}
            <div className="movement-gym-box">
                <div className="movement-gym-header">
                    <div className="movement-gym-title-group">
                        <div className="movement-gym-icon-wrapper">
                            <Dumbbell size={15} strokeWidth={2.2} className="movement-dumbbell-icon" aria-hidden="true" />
                        </div>
                        <div className="movement-gym-titles">
                            <span className="movement-gym-title">{t('dashboard.gymWorkouts')}</span>
                            <span className="movement-gym-total">{t('dashboard.totalGymTime', { val: formatMinutesToHhMm(totalGymMinutes) })}</span>
                        </div>
                    </div>
                    <div className="movement-gym-actions">
                        <span className="movement-gym-badge">
                            {t('dashboard.thisWeekSessions', { val: activeSessions })}
                        </span>
                        <button
                            type="button"
                            className="movement-planner-btn"
                            onClick={() => navigate(PATHS.WORKOUTS)}
                            aria-label={t('dashboard.openWorkoutsAria')}
                            title={t('dashboard.openWorkoutsAria')}
                        >
                            <ArrowUpRight size={14} strokeWidth={2.2} aria-hidden="true" />
                        </button>
                    </div>
                </div>

                <div className="movement-gym-chart-container">
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={workoutChartData} barSize={22} margin={{ top: 8, right: 6, left: -14, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid, #27272a)" vertical={false} />
                            <XAxis dataKey="day" stroke="var(--chart-axis, #52525b)" fontSize={11} tickLine={false} axisLine={false} />
                            <YAxis
                                stroke="var(--chart-axis, #52525b)"
                                fontSize={10}
                                tickLine={false}
                                axisLine={false}
                                width={44}
                                tickFormatter={formatMinutesToHhMm}
                            />
                            <Tooltip
                                content={<CustomWorkoutTooltip />}
                                cursor={{ fill: 'var(--chart-cursor-fill, rgba(39, 39, 42, 0.35))', radius: 4 }}
                            />
                            <Bar dataKey="mins" radius={[4, 4, 0, 0]}>
                                {workoutChartData.map((entry, i) => (
                                    <Cell
                                        key={i}
                                        fill={entry.mins >= 60 ? 'var(--chart-bar-primary, #52a8d8)' : entry.mins > 0 ? 'var(--chart-bar-secondary, #366f91)' : 'var(--chart-bar-inactive, #27272a)'}
                                    />
                                ))}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            </div>
        </div>
    );
}


interface CustomTooltipProps {
    active?: boolean;
    payload?: Array<{ payload: { name?: string; time?: string } }>;
    label?: string;
}

/**
 * Tooltip tùy chỉnh hiển thị tên buổi tập và thời lượng khi di chuột vào cột biểu đồ.
 * - Input: props tooltip từ Recharts gồm trạng thái hiển thị, dữ liệu buổi tập của cột và nhãn ngày.
 * - Output: Giao diện tooltip chi tiết buổi tập hoặc null khi chưa kích hoạt.
 */
const CustomWorkoutTooltip = ({ active, payload, label }: CustomTooltipProps) => {
    const { t } = useLanguage();
    if (active && payload && payload.length) {
        const data = payload[0].payload;
        return (
            <div style={{
                backgroundColor: 'var(--bg-card-solid, #18181b)',
                border: '1px solid var(--border-color, #27272a)',
                borderRadius: '8px',
                padding: '8px 12px',
                fontSize: '12px',
                color: 'var(--text-main, #fafafa)',
                boxShadow: 'var(--popover-shadow, 0 4px 12px rgba(0, 0, 0, 0.4))',
                maxWidth: '220px'
            }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted, #a1a1aa)', marginBottom: '4px', fontWeight: 600 }}>
                    {label}
                </div>
                <div style={{ fontWeight: 600, color: 'var(--text-main, #f4f4f6)', marginBottom: '4px', wordBreak: 'break-word' }}>
                    {data.name || t('dashboard.Resting')}
                </div>
                {
                    data.time && data.time !== '0m' && (
                        <div style={{ color: 'var(--text-main, #fafafa)', fontSize: '11px' }}>
                            {t('common.time')}: <span style={{ fontWeight: 600, color: 'var(--primary, #38bdf8)' }}>{data.time}</span>
                        </div>
                    )
                }
            </div>
        );
    }
    return null;
};