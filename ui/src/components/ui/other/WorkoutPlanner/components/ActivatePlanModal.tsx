/**
 * Hộp thoại xác nhận trước khi kích hoạt một kế hoạch tập luyện khác làm kế hoạch chính.
 * - Đầu vào: Không có (đọc trực tiếp từ `useWorkoutStore` và `usePlanActions`).
 * - Đầu ra: Modal `.switch-plan-modal-backdrop` (hoặc `null` nếu không có kế hoạch chờ).
 */
import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { useWorkoutStore } from '../../../../../store/useWorkoutStore';
import { usePlanActions } from '../hooks/usePlanActions';

export const ActivatePlanModal: React.FC = () => {
    const { t } = useLanguage();
    const routine = useWorkoutStore((s) => s.pendingActivateRoutine);
    const isActivating = useWorkoutStore((s) => s.isActivatingPlan);
    const { handleCancelActivatePlan, handleConfirmActivatePlan } = usePlanActions();

    useEffect(() => {
        if (!routine) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                handleCancelActivatePlan();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [routine, handleCancelActivatePlan]);

    if (!routine) return null;

    return (
        <div className="switch-plan-modal-backdrop" onClick={handleCancelActivatePlan}>
            <div
                className="switch-plan-modal-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="switch-plan-modal-title"
                aria-describedby="switch-plan-modal-desc"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="switch-plan-modal-header">
                    <h4 id="switch-plan-modal-title">{t('workout.activatePlanModalTitle')}</h4>
                    <button
                        type="button"
                        className="btn-switch-modal-close"
                        onClick={handleCancelActivatePlan}
                        aria-label={t('common.cancel')}
                    >
                        <X size={16} aria-hidden="true" />
                    </button>
                </div>

                <p id="switch-plan-modal-desc" className="switch-plan-modal-desc">
                    {t('workout.activatePlanModalDesc', { target: routine.name })}
                </p>

                <div className="switch-plan-modal-footer">
                    <button
                        type="button"
                        className="btn-switch-cancel"
                        onClick={handleCancelActivatePlan}
                        disabled={isActivating}
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        className="btn-switch-confirm"
                        onClick={() => {
                            void handleConfirmActivatePlan();
                        }}
                        disabled={isActivating}
                        aria-busy={isActivating}
                        autoFocus
                    >
                        <span>{t('workout.confirmActivatePlanBtn')}</span>
                    </button>
                </div>
            </div>
        </div>
    );
};
