/**
 * Hàng lịch tập 7 ngày kèm thanh hiển thị khoảng ngày trong tuần và nút chuyển tuần trước/sau.
 * - Đầu vào: Không có (đọc lịch hiển thị và trạng thái tuần từ `useWorkoutStore` và `useWorkoutPlannerState`).
 * - Đầu ra: Khối `.weekly-schedule-section` chứa điều hướng tuần và lưới 7 `DayColumnCard` hoặc Skeleton khi đang tải tuần chưa cache.
 */
import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { useWorkoutStore } from '../../../../../store/useWorkoutStore';
import { formatDateIso, getMondayOfWeek } from '../../../../../utils/dateUtils';
import { WorkoutWeekGridSkeleton } from '../../../../ui/skeleton/PageSkeletons';
import { useWorkoutPlannerState } from '../hooks/useWorkoutPlannerState';
import { DayColumnCard } from './DayColumnCard';

export const WeeklyScheduleGrid: React.FC = () => {
    const { t } = useLanguage();
    const weekOffset = useWorkoutStore((s) => s.weekOffset);
    const isInitialLoading = useWorkoutStore((s) => s.isInitialLoading);
    const isWeekLoading = useWorkoutStore((s) => s.isWeekLoading);
    const schedulesByWeek = useWorkoutStore((s) => s.schedulesByWeek);
    const changeWeek = useWorkoutStore((s) => s.changeWeek);
    const selectDay = useWorkoutStore((s) => s.selectDay);

    const {
        displayedSchedule,
        weekRangeDisplay,
        safeSelectedDayIndex,
        todayIso,
        isViewingActivePlan
    } = useWorkoutPlannerState();

    const currentMondayIso = formatDateIso(getMondayOfWeek(weekOffset));
    const hasCachedWeek = Boolean(schedulesByWeek[currentMondayIso]);
    const isLoading = isInitialLoading || isWeekLoading;
    const showWeekSkeleton = isLoading && !hasCachedWeek && isViewingActivePlan;

    return (
        <div className="weekly-schedule-section">
            <div className="week-range-bar">
                <span className="week-range-label">{weekRangeDisplay}</span>
                {weekOffset !== 0 && (
                    <button
                        type="button"
                        className="btn-back-current-week"
                        onClick={() => {
                            void changeWeek(0);
                        }}
                    >
                        {t('workout.currentWeekBtn')}
                    </button>
                )}
            </div>

            <div className="weekly-schedule-nav-row">
                <button
                    type="button"
                    className="btn-week-nav"
                    onClick={() => {
                        void changeWeek(weekOffset - 1);
                    }}
                    title={t('workout.prevWeekLabel')}
                    aria-label={t('workout.prevWeekLabel')}
                >
                    <ChevronLeft size={16} aria-hidden="true" />
                </button>

                {showWeekSkeleton ? (
                    <WorkoutWeekGridSkeleton />
                ) : (
                    <div
                        className={`weekly-schedule-grid-7 ${isLoading ? 'is-loading' : ''}`}
                        aria-busy={isLoading}
                    >
                        {displayedSchedule.map((day, idx) => {
                            const dayIndex = day.dayOfWeek ?? idx;
                            const isToday = Boolean(weekOffset === 0 && day.date === todayIso);
                            const isCurrentCycleDay = Boolean(isToday && isViewingActivePlan);

                            return (
                                <DayColumnCard
                                    key={day.date || `day-${dayIndex}-${idx}`}
                                    day={day}
                                    index={idx}
                                    isDayActive={dayIndex === safeSelectedDayIndex}
                                    isToday={isToday}
                                    isCurrentCycleDay={isCurrentCycleDay}
                                    onSelect={selectDay}
                                />
                            );
                        })}
                    </div>
                )}

                <button
                    type="button"
                    className="btn-week-nav"
                    onClick={() => {
                        void changeWeek(weekOffset + 1);
                    }}
                    title={t('workout.nextWeekLabel')}
                    aria-label={t('workout.nextWeekLabel')}
                >
                    <ChevronRight size={16} aria-hidden="true" />
                </button>
            </div>
        </div>
    );
};
