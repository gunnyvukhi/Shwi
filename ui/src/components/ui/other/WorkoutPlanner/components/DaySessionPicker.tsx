/**
 * Popover chọn đổi buổi tập (hoặc chuyển sang ngày nghỉ) cho ngày đang xem.
 * - Đầu vào: Không có (đọc trực tiếp từ `useWorkoutStore`, `useWorkoutPlannerState` và `useDayActions`).
 * - Đầu ra: Nút tiêu đề có mũi tên xổ xuống cùng listbox các tùy chọn ngày nghỉ & buổi tập.
 */
import React, { useMemo, useRef } from 'react';
import { Check, ChevronDown, Moon } from 'lucide-react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { useWorkoutStore } from '../../../../../store/useWorkoutStore';
import {
    getActivePlanWorkoutOptions,
    getOtherPlansWithWorkouts,
    isRoutineDaySelected
} from '../helpers';
import { useDayActions } from '../hooks/useDayActions';
import { useDismissiblePopover } from '../hooks/useDismissiblePopover';
import { useWorkoutPlannerState } from '../hooks/useWorkoutPlannerState';
import { SessionOptionButton } from './SessionOptionButton';

export const DaySessionPicker: React.FC = () => {
    const { t } = useLanguage();
    const routines = useWorkoutStore((s) => s.routines);
    const openPopover = useWorkoutStore((s) => s.openPopover);
    const toggleSessionPicker = useWorkoutStore((s) => s.toggleSessionPicker);
    const closePopovers = useWorkoutStore((s) => s.closePopovers);

    const { activeRoutine, currentDay, selectedDayLabel } = useWorkoutPlannerState();
    const { handleAssignSessionToCurrentDay } = useDayActions();

    const isOpen = openPopover === 'sessionPicker';
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    useDismissiblePopover(isOpen, closePopovers, containerRef, triggerRef);

    const activePlanWorkoutOptions = useMemo(
        () => getActivePlanWorkoutOptions(activeRoutine),
        [activeRoutine]
    );
    const otherPlansWithWorkouts = useMemo(
        () => getOtherPlansWithWorkouts(routines, activeRoutine?.id),
        [routines, activeRoutine?.id]
    );

    return (
        <div className="session-picker-wrap" ref={containerRef}>
            <button
                ref={triggerRef}
                type="button"
                className={`detail-day-title-trigger ${isOpen ? 'is-open' : ''}`}
                onClick={toggleSessionPicker}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-controls="day-session-picker-popover"
                title={t('workout.changeSessionBtn')}
            >
                <span className="detail-day-title" title={selectedDayLabel}>
                    {selectedDayLabel}
                </span>
                <ChevronDown size={18} className="detail-day-title-chevron" aria-hidden="true" />
            </button>

            {isOpen && (
                <div
                    id="day-session-picker-popover"
                    className="session-picker-dropdown"
                    role="listbox"
                    aria-label={t('workout.changeSessionTitle')}
                >
                    <div className="session-picker-title">{t('workout.changeSessionTitle')}</div>
                    <div className="session-picker-scroll">
                        <div className="session-picker-group">
                            {activeRoutine && (
                                <div className="session-picker-group-label">
                                    {t('workout.changeSessionCurrentPlan')} · {activeRoutine.name}
                                </div>
                            )}
                            <button
                                type="button"
                                role="option"
                                aria-selected={currentDay.isRestDay}
                                className={`session-picker-option ${currentDay.isRestDay ? 'is-selected' : ''}`}
                                onClick={() => handleAssignSessionToCurrentDay({ kind: 'REST' })}
                            >
                                <Moon size={14} aria-hidden="true" />
                                <span className="session-picker-option-text">
                                    <span className="session-picker-option-name">
                                        {t('workout.restDayTitle')}
                                    </span>
                                    <span className="session-picker-option-meta">
                                        {t('workout.changeSessionRestDesc')}
                                    </span>
                                </span>
                                {currentDay.isRestDay && (
                                    <Check size={14} className="session-picker-check" aria-hidden="true" />
                                )}
                            </button>
                            {activeRoutine &&
                                activePlanWorkoutOptions.map(({ rDay, idx }) => (
                                    <SessionOptionButton
                                        key={`pick-${activeRoutine.id}-${rDay.detailId ?? idx}`}
                                        routineId={activeRoutine.id}
                                        activeRoutineId={activeRoutine.id}
                                        routineName={activeRoutine.name}
                                        rDay={rDay}
                                        idx={idx}
                                        isSelected={isRoutineDaySelected(
                                            currentDay,
                                            rDay,
                                            idx,
                                            activeRoutine.id
                                        )}
                                        onAssign={handleAssignSessionToCurrentDay}
                                    />
                                ))}
                        </div>

                        {otherPlansWithWorkouts.length > 0 && (
                            <div className="session-picker-group">
                                <div className="session-picker-group-label">
                                    {t('workout.changeSessionOtherPlans')}
                                </div>
                                {otherPlansWithWorkouts.map(({ routine: otherRoutine, workoutDays }) => (
                                    <div key={`other-plan-${otherRoutine.id}`} className="session-picker-subplan">
                                        <div className="session-picker-subplan-name">
                                            {otherRoutine.name}
                                        </div>
                                        {workoutDays.map(({ rDay, idx }) => (
                                            <SessionOptionButton
                                                key={`pick-${otherRoutine.id}-${rDay.detailId ?? idx}`}
                                                routineId={otherRoutine.id}
                                                activeRoutineId={activeRoutine?.id}
                                                routineName={otherRoutine.name}
                                                rDay={rDay}
                                                idx={idx}
                                                isSelected={isRoutineDaySelected(
                                                    currentDay,
                                                    rDay,
                                                    idx,
                                                    otherRoutine.id
                                                )}
                                                onAssign={handleAssignSessionToCurrentDay}
                                            />
                                        ))}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};
