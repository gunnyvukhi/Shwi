/**
 * Phần thân chi tiết ngày tập: hiển thị trạng thái ngày nghỉ hoặc danh sách bài tập kèm tổng số hiệp.
 * - Đầu vào: Dữ liệu ngày hiện tại `currentDay` và cờ chỉ đọc/xem trước.
 * - Đầu ra: Khối `.rest-empty-state` hoặc `.workout-day-content` chứa danh sách bài tập.
 */
import React from 'react';
import { Timer } from 'lucide-react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { DEFAULT_REST_SECONDS, getTotalSets } from '../../../../../utils/workoutUtils';
import type { WeeklyScheduleDay } from '../../../../../types/workout';

interface DayExercisesListProps {
    currentDay: WeeklyScheduleDay;
    isReadOnlyDay: boolean;
    isReadOnlyPreview: boolean;
}

export const DayExercisesList: React.FC<DayExercisesListProps> = ({
    currentDay,
    isReadOnlyDay,
    isReadOnlyPreview
}) => {
    const { t, language } = useLanguage();

    if (currentDay.isRestDay) {
        return (
            <div className="rest-empty-state">
                <div className="rest-icon-box">
                    <svg
                        width="28"
                        height="28"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="crossed-dumbbell-svg"
                        aria-hidden="true"
                    >
                        <line
                            x1="2"
                            y1="2"
                            x2="22"
                            y2="22"
                            stroke="var(--accent-rose, #f43f5e)"
                            strokeWidth="2.5"
                        />
                        <path d="M6.5 6.5h11" opacity="0.4" />
                        <rect x="3" y="8" width="4" height="8" rx="1" opacity="0.4" />
                        <rect x="17" y="8" width="4" height="8" rx="1" opacity="0.4" />
                    </svg>
                </div>
                <h4 className="rest-title">{t('workout.restEmptyTitle')}</h4>
                <p className="rest-subtitle">{t('workout.restEmptySubtitle')}</p>
            </div>
        );
    }

    return (
        <div className="workout-day-content">
            {currentDay.exercises.length === 0 ? (
                <div className="workout-day-empty-hint">{t('workout.emptyWorkoutDayHint')}</div>
            ) : (
                <div className="workout-exercises-list">
                    {currentDay.exercises.map((ex, exIdx) => (
                        <div key={ex.id || exIdx} className="modern-ex-row">
                            <div className="ex-left-col">
                                <span className="ex-index-num">{exIdx + 1}</span>
                                <div className="ex-text-wrap">
                                    <span className="ex-primary-name">
                                        {language === 'vi' ? ex.nameVi || ex.name : ex.name}
                                    </span>
                                    <span className="ex-target-muscle">
                                        {t(`muscles.${ex.targetMuscle}`) || ex.targetMuscle}
                                    </span>
                                </div>
                            </div>

                            <div className="ex-readonly-metrics">
                                <span className="ex-metric-chip">
                                    <span className="ex-metric-val">{ex.sets}</span> {t('workout.setsUnit')}
                                </span>
                                <span className="ex-metric-sep" aria-hidden="true">×</span>
                                <span className="ex-metric-chip">
                                    <span className="ex-metric-val">{ex.reps}</span> {t('workout.repsUnit')}
                                </span>
                                <span className="ex-metric-chip">
                                    <span className="ex-metric-val">{ex.weightKg ?? 0}</span>{' '}
                                    {t('workout.kgUnit')}
                                </span>
                                <span className="ex-metric-chip" title={t('workout.restTimeLabel')}>
                                    <Timer size={12} aria-hidden="true" />
                                    <span className="ex-metric-val">
                                        {ex.restSeconds ?? DEFAULT_REST_SECONDS}
                                    </span>
                                    {t('workout.restUnit')}
                                </span>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <div className="day-detail-bottom-actions">
                {isReadOnlyDay && (
                    <span className="preview-readonly-hint">
                        {isReadOnlyPreview
                            ? t('workout.previewReadOnlyHint')
                            : t('workout.completedDayReadOnlyHint')}
                    </span>
                )}
                <span className="detail-ex-count">
                    {t('workout.setsCount', { val: getTotalSets(currentDay.exercises) })}
                </span>
            </div>
        </div>
    );
};
