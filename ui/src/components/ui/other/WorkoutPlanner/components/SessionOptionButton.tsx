/**
 * Một dòng lựa chọn buổi tập mẫu bên trong danh sách chọn buổi (DaySessionPicker).
 * - Đầu vào: ID kế hoạch, thông tin buổi mẫu `rDay`, vị trí `idx`, cờ `isSelected` và callback `onAssign`.
 * - Đầu ra: Phần tử `<button role="option">` gán buổi tập đó cho ngày đang xem.
 */
import React from 'react';
import { Check, Dumbbell } from 'lucide-react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { getDayDisplayLabel, getTotalSets, hasCustomDayTitle } from '../../../../../utils/workoutUtils';
import type { CalendarDayAssignment, WorkoutRoutine } from '../../../../../types/workout';

interface SessionOptionButtonProps {
    routineId: string;
    activeRoutineId?: string;
    routineName?: string;
    rDay: WorkoutRoutine['schedule'][number];
    idx: number;
    isSelected: boolean;
    onAssign: (assignment: CalendarDayAssignment, labelForToast?: string) => void;
}

export const SessionOptionButton: React.FC<SessionOptionButtonProps> = ({
    routineId,
    activeRoutineId,
    routineName,
    rDay,
    idx,
    isSelected,
    onAssign
}) => {
    const { t } = useLanguage();
    const optLabel = getDayDisplayLabel(rDay, t('workout.sessionLabel', { val: idx + 1 }));
    const needsDisplayTitle = Boolean(
        routineName && routineId !== activeRoutineId && !hasCustomDayTitle(rDay)
    );

    return (
        <button
            type="button"
            role="option"
            aria-selected={isSelected}
            className={`session-picker-option ${isSelected ? 'is-selected' : ''}`}
            onClick={() =>
                onAssign(
                    {
                        kind: 'SESSION',
                        routineDay: rDay,
                        sourceRoutineId: routineId,
                        displayTitle: needsDisplayTitle ? `${routineName} · ${optLabel}` : undefined
                    },
                    optLabel
                )
            }
        >
            <Dumbbell size={14} aria-hidden="true" />
            <span className="session-picker-option-text">
                <span className="session-picker-option-name">{optLabel}</span>
                <span className="session-picker-option-meta">
                    {t('workout.setsShort', { val: getTotalSets(rDay.exercises) })}
                </span>
            </span>
            {isSelected && (
                <Check size={14} className="session-picker-check" aria-hidden="true" />
            )}
        </button>
    );
};
