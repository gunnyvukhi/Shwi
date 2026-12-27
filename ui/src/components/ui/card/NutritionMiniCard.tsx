import './NutritionMiniCard.css';
import { Utensils, Flame, ArrowUpRight } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';

export interface NutritionData {
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
}

export interface NutritionMiniCardProps {
    className?: string;
    nutrition?: NutritionData | null;
    caloriesGoal?: number;
    proteinGoal?: number;
    carbsGoal?: number;
    fatGoal?: number;
    onOpenNutrition?: () => void;
}

/**
 * Thẻ tóm tắt dinh dưỡng hằng ngày gồm lượng calo nạp vào và tiến độ từng nhóm chất (protein, carbs, fat).
 * - Input: props chính gồm nutrition (dữ liệu calo và macro hiện tại), các mục tiêu dinh dưỡng và className.
 * - Output: Giao diện thẻ dinh dưỡng với lượng calo còn lại/vượt mức và thanh tiến độ cho từng nhóm chất.
 */
export default function NutritionMiniCard({
    className = '',
    nutrition,
    caloriesGoal = 2400,
    proteinGoal = 160,
    carbsGoal = 250,
    fatGoal = 45,
    onOpenNutrition,
}: NutritionMiniCardProps) {
    const { t } = useLanguage();

    // Chỉ số calo chính
    const currentCal = Math.max(0, Math.round(nutrition?.calories || 0));
    const targetCal = Math.max(1, caloriesGoal);
    const remainingCal = targetCal - currentCal;

    // Giá trị các nhóm chất chính
    const proteinVal = Math.max(0, Math.round(nutrition?.protein ?? 0));
    const carbsVal = Math.max(0, Math.round(nutrition?.carbs ?? 0));
    const fatVal = Math.max(0, Math.round(nutrition?.fat ?? 0));

    const macros = [
        {
            id: 'protein',
            label: t('dashboard.proteinLabel') || 'Protein',
            current: proteinVal,
            goal: proteinGoal,
            remaining: proteinGoal - proteinVal,
            pct: Math.min(100, Math.round((proteinVal / Math.max(1, proteinGoal)) * 100)),
            dotClass: 'dot-protein',
            barClass: 'bar-protein',
        },
        {
            id: 'carbs',
            label: t('dashboard.carbsLabel') || 'Carbs',
            current: carbsVal,
            goal: carbsGoal,
            remaining: carbsGoal - carbsVal,
            pct: Math.min(100, Math.round((carbsVal / Math.max(1, carbsGoal)) * 100)),
            dotClass: 'dot-carbs',
            barClass: 'bar-carbs',
        },
        {
            id: 'fat',
            label: t('dashboard.fatLabel') || 'Fat',
            current: fatVal,
            goal: fatGoal,
            remaining: fatGoal - fatVal,
            pct: Math.min(100, Math.round((fatVal / Math.max(1, fatGoal)) * 100)),
            dotClass: 'dot-fat',
            barClass: 'bar-fat',
        },
    ];

    return (
        <div className={`nutrition-card ${className}`}>
            {/* Phần đầu thẻ */}
            <div className="nutrition-header">
                <div className="nutrition-header-main">
                    <div className="nutrition-icon-badge">
                        <Utensils size={20} strokeWidth={2.2} className="nutrition-icon-utensils" aria-hidden="true" />
                    </div>
                    <div className="nutrition-title-wrap">
                        <span className="nutrition-title">{t('dashboard.nutritionTitle')}</span>
                    </div>
                </div>

                <div className="nutrition-header-actions">
                    {/* Nhãn hiển thị lượng calo còn lại hoặc vượt mức ở phần đầu thẻ */}
                    <div className={`nutrition-remaining-pill ${remainingCal < 0 ? 'pill-surplus' : ''}`}>
                        <Flame size={13} className="nutrition-flame-icon" aria-hidden="true" />
                        <span>
                            {remainingCal >= 0
                                ? t('dashboard.caloriesRemaining', { val: remainingCal.toLocaleString() })
                                : t('dashboard.caloriesOver', { val: Math.abs(remainingCal).toLocaleString() })
                            }
                        </span>
                    </div>
                    {onOpenNutrition && (
                        <button
                            type="button"
                            className="nutrition-drilldown-btn"
                            onClick={onOpenNutrition}
                            aria-label={t('dashboard.openNutritionAria')}
                            title={t('dashboard.openNutritionAria')}
                        >
                            <ArrowUpRight size={15} strokeWidth={2.2} aria-hidden="true" />
                        </button>
                    )}
                </div>
            </div>

            {/* Hàng chỉ số chính: lượng calo đã nạp và mục tiêu calo */}
            <div className="nutrition-metric-row">
                <div className="nutrition-value-group">
                    <span className="nutrition-calories-number">
                        {currentCal.toLocaleString()}
                    </span>
                    <span className="nutrition-unit-label">kcal</span>
                    <span className="nutrition-target-label">
                        / {targetCal.toLocaleString()} kcal
                    </span>
                </div>
            </div>

            {/* Các thẻ nhóm chất: lượng đã nạp hôm nay so với mục tiêu */}
            <div className="nutrition-macro-cards-grid">
                {macros.map(m => {
                    const isOver = m.remaining < 0;

                    return (
                        <div key={m.id} className="nutrition-macro-card">
                            {/* Phần đầu thẻ nhóm chất: chấm màu, tên nhóm chất và mục tiêu */}
                            <div className="macro-card-header">
                                <div className="macro-card-title-group">
                                    <span className={`macro-card-dot ${m.dotClass}`} />
                                    <span className="macro-card-label">{m.label}</span>
                                </div>
                                <span className="macro-card-goal">/{m.goal}g</span>
                            </div>

                            {/* Lượng chất đã tiêu thụ */}
                            <div className="macro-card-main">
                                <span className="macro-card-current">{m.current}</span>
                                <span className="macro-card-unit">g</span>
                            </div>

                            {/* Thanh tiến độ */}
                            <div className="macro-card-track" aria-hidden="true">
                                <div
                                    className={`macro-card-bar ${m.barClass} ${isOver ? 'bar-over' : ''}`}
                                    style={{ width: `${m.pct}%` }}
                                />
                            </div>

                            {/* Trạng thái còn thiếu hoặc đã vượt mức */}
                            <div className="macro-card-footer">
                                <span className={`macro-card-remaining ${isOver ? 'text-over' : 'text-left'}`}>
                                    {isOver
                                        ? t('dashboard.macroOver', { val: `${Math.abs(m.remaining)}` })
                                        : t('dashboard.macroLeft', { val: `${m.remaining}` })
                                    }
                                </span>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
