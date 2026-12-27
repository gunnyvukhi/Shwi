/**
 * Menu "..." cho ngày đang xem (Chỉnh sửa buổi tập, Đánh dấu hoàn thành, Bỏ qua).
 * - Đầu vào: Không có (đọc trực tiếp từ `useWorkoutStore`, `useWorkoutPlannerState` và `useDayActions`).
 * - Đầu ra: Nút `MoreVertical` cùng danh sách hành động `role="menu"`.
 */
import React, { useRef } from 'react';
import { CheckCircle2, MoreVertical, Pencil, SkipForward } from 'lucide-react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { useWorkoutStore } from '../../../../../store/useWorkoutStore';
import { useDayActions } from '../hooks/useDayActions';
import { useDismissiblePopover } from '../hooks/useDismissiblePopover';
import { useWorkoutPlannerState } from '../hooks/useWorkoutPlannerState';

export const DayActionsMenu: React.FC = () => {
    const { t } = useLanguage();
    const openPopover = useWorkoutStore((s) => s.openPopover);
    const isLoggingIdeal = useWorkoutStore((s) => s.isLoggingIdeal);
    const toggleDayMenu = useWorkoutStore((s) => s.toggleDayMenu);
    const closePopovers = useWorkoutStore((s) => s.closePopovers);

    const { currentDay, isFutureDate } = useWorkoutPlannerState();
    const { handleEditCurrentDay, handleMarkCompletedIdeal } = useDayActions();

    const isOpen = openPopover === 'dayMenu';
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    useDismissiblePopover(isOpen, closePopovers, containerRef, triggerRef);

    return (
        <div className="day-actions-menu-wrap" ref={containerRef}>
            <button
                ref={triggerRef}
                type="button"
                className={`btn-day-more ${isOpen ? 'is-open' : ''}`}
                onClick={toggleDayMenu}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                aria-label={t('workout.dayActionsMenuLabel')}
                title={t('workout.dayActionsMenuLabel')}
            >
                <MoreVertical size={16} aria-hidden="true" />
            </button>

            {isOpen && (
                <div
                    className="day-actions-dropdown"
                    role="menu"
                    aria-label={t('workout.dayActionsMenuLabel')}
                >
                    <button
                        type="button"
                        role="menuitem"
                        className="day-actions-item is-edit"
                        onClick={() => {
                            closePopovers();
                            void handleEditCurrentDay();
                        }}
                        disabled={currentDay.isRestDay || currentDay.completed}
                    >
                        <Pencil size={15} aria-hidden="true" />
                        <span className="day-actions-item-label">{t('workout.editDayBtn')}</span>
                    </button>

                    <button
                        type="button"
                        role="menuitem"
                        className={`day-actions-item ${currentDay.completed && !currentDay.isRestDay ? 'is-completed' : ''}`}
                        onClick={() => {
                            closePopovers();
                            void handleMarkCompletedIdeal();
                        }}
                        disabled={
                            currentDay.isRestDay ||
                            currentDay.completed ||
                            isFutureDate ||
                            isLoggingIdeal
                        }
                        aria-busy={isLoggingIdeal}
                    >
                        <CheckCircle2 size={15} aria-hidden="true" />
                        <span className="day-actions-item-label">
                            {t('workout.markCompletedBtn')}
                        </span>
                    </button>

                    <button
                        type="button"
                        role="menuitem"
                        className="day-actions-item is-coming-soon"
                        disabled
                        aria-disabled="true"
                    >
                        <SkipForward size={15} aria-hidden="true" />
                        <span className="day-actions-item-label">{t('workout.skipBtn')}</span>
                        <span className="day-actions-soon-tag">{t('workout.comingSoonTag')}</span>
                    </button>
                </div>
            )}
        </div>
    );
};
