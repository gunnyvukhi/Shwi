/**
 * Thẻ đại diện cho một ngày trong lưới lịch tập 7 ngày.
 * - Đầu vào: Dữ liệu `day`, vị trí `index`, trạng thái đang chọn/hôm nay/chu kỳ và callback chọn ngày.
 * - Đầu ra: Card `.day-column-card` hiển thị tên buổi, ngày tháng, badge loại ngày và số bài tập.
 */
import React from 'react';
import { Check } from 'lucide-react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { formatShortDayMonth, WEEKDAY_KEYS } from '../../../../../utils/dateUtils';
import { getDayMeta } from '../../../../../utils/workoutUtils';
import type { WeeklyScheduleDay } from '../../../../../types/workout';
import { getScheduleDayLabel } from '../helpers';

interface DayColumnCardProps {
    day: WeeklyScheduleDay;
    index: number;
    isDayActive: boolean;
    isToday: boolean;
    isCurrentCycleDay: boolean;
    onSelect: (dayIndex: number) => void;
}

export const DayColumnCard: React.FC<DayColumnCardProps> = ({
    day,
    index,
    isDayActive,
    isToday,
    isCurrentCycleDay,
    onSelect
}) => {
    const { t } = useLanguage();
    const dayIndex = day.dayOfWeek ?? index;
    const isRest = day.isRestDay;
    const exCount = day.exercises?.length || 0;
    const meta = getDayMeta(day.title || '', isRest, day.dayType);
    const isDayDone = Boolean(day.completed && !day.isRestDay);
    const dayDisplayLabel = getScheduleDayLabel(day, index, t);
    const weekdayShort = t(WEEKDAY_KEYS[dayIndex] || 'calendar.weekdayMon');

    return (
        <button
            type="button"
            className={`day-column-card ${isDayActive ? 'active-day-glow' : ''} ${isDayDone ? 'day-done' : ''} ${isToday ? 'is-today' : ''} ${isCurrentCycleDay ? 'is-cycle-current' : ''}`}
            aria-pressed={isDayActive}
            onClick={() => onSelect(dayIndex)}
        >
            {isCurrentCycleDay && (
                <span className="col-current-tag">{t('workout.todayTag')}</span>
            )}
            {isDayDone && (
                <Check
                    size={13}
                    strokeWidth={3}
                    className="col-done-icon"
                    aria-hidden="true"
                />
            )}
            <span className="col-day-header">
                <span className="col-day-name" title={dayDisplayLabel}>
                    {dayDisplayLabel}
                </span>
            </span>
            <span className="col-day-date">
                {day.date ? `${weekdayShort} · ${formatShortDayMonth(day.date)}` : weekdayShort}
            </span>
            <span className={`col-badge badge-${meta.badgeType}`}>{t(meta.badgeKey)}</span>
            <span className="col-ex-count">
                {isRest ? '-' : t('workout.exShort', { val: exCount })}
            </span>
        </button>
    );
};
