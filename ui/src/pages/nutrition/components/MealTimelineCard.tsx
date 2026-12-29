import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Coffee,
  Cookie,
  Moon,
  Pencil,
  Sun,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';
import { useNutritionStore } from '../../../store/useNutritionStore';
import type { MealLogItem, MealType, UpdateMealPayload } from '../../../types/nutrition';
import type { NutritionFilterSlot } from '../../../utils/nutritionStorage';
import { formatTimeShort } from '../../../utils/timeUtils';
import './MealTimelineCard.css';

interface MealTimelineCardProps {
  meals: MealLogItem[];
  onUpdateMeal: (mealId: number, payload: UpdateMealPayload) => void;
  onDeleteMeal: (mealId: number) => void;
}

const SLOT_ICON: Record<MealType, typeof Coffee> = {
  breakfast: Coffee,
  lunch: Sun,
  dinner: Moon,
  snack: Cookie,
};

/**
 * Danh sách các bữa ăn đã ghi nhận trong ngày theo giao diện đơn sắc sạch,
 * hỗ trợ lọc theo buổi (lưu vào sessionStorage), sửa trực tiếp và xác nhận xóa.
 */
export default function MealTimelineCard({
  meals,
  onUpdateMeal,
  onDeleteMeal,
}: MealTimelineCardProps) {
  const { t } = useLanguage();

  const filterSlot = useNutritionStore((s) => s.filterSlot);
  const setFilterSlot = useNutritionStore((s) => s.setFilterSlot);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const [editDraft, setEditDraft] = useState<{
    mealName: string;
    mealType: MealType;
    servingDesc: string;
    calories: string;
    protein: string;
    carbs: string;
    fat: string;
  } | null>(null);

  const counts = useMemo(() => {
    const map: Record<NutritionFilterSlot, number> = {
      all: meals.length,
      breakfast: 0,
      lunch: 0,
      dinner: 0,
      snack: 0,
    };
    for (const m of meals) {
      const slot = (m.mealType || 'snack') as MealType;
      if (slot in map) map[slot] += 1;
    }
    return map;
  }, [meals]);

  const filteredMeals = useMemo(() => {
    if (filterSlot === 'all') return meals;
    return meals.filter((m) => (m.mealType || 'snack') === filterSlot);
  }, [meals, filterSlot]);

  const startEdit = (meal: MealLogItem) => {
    setConfirmDeleteId(null);
    setEditingId(meal.id);
    setEditDraft({
      mealName: meal.mealName,
      mealType: (meal.mealType || 'snack') as MealType,
      servingDesc: meal.servingDesc || '',
      calories: String(meal.calories ?? 0),
      protein: String(meal.protein ?? 0),
      carbs: String(meal.carbs ?? 0),
      fat: String(meal.fat ?? 0),
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditDraft(null);
  };

  const handleSaveEdit = (e: React.FormEvent, mealId: number) => {
    e.preventDefault();
    if (!editDraft || !editDraft.mealName.trim()) return;
    onUpdateMeal(mealId, {
      mealName: editDraft.mealName.trim(),
      mealType: editDraft.mealType,
      servingDesc: editDraft.servingDesc.trim() || null,
      calories: Math.max(0, Number(editDraft.calories) || 0),
      protein: Math.max(0, Number(editDraft.protein) || 0),
      carbs: Math.max(0, Number(editDraft.carbs) || 0),
      fat: Math.max(0, Number(editDraft.fat) || 0),
      source: 'custom',
    });
    setEditingId(null);
    setEditDraft(null);
  };

  const handleConfirmDelete = (mealId: number) => {
    onDeleteMeal(mealId);
    setConfirmDeleteId(null);
  };

  const filterTabs: Array<{ id: NutritionFilterSlot; label: string }> = [
    { id: 'all', label: t('nutrition.slotAll') },
    { id: 'breakfast', label: t('nutrition.slotBreakfast') },
    { id: 'lunch', label: t('nutrition.slotLunch') },
    { id: 'dinner', label: t('nutrition.slotDinner') },
    { id: 'snack', label: t('nutrition.slotSnack') },
  ];

  const getSlotLabel = (slot: MealType): string => {
    if (slot === 'breakfast') return t('nutrition.slotBreakfast');
    if (slot === 'lunch') return t('nutrition.slotLunch');
    if (slot === 'dinner') return t('nutrition.slotDinner');
    return t('nutrition.slotSnack');
  };

  return (
    <section className="nutrition-card-panel meal-timeline-card" aria-labelledby="meal-timeline-heading">
      <div className="timeline-header">
        <div className="timeline-title-row">
          <h2 id="meal-timeline-heading" className="nutrition-panel-title">
            {t('nutrition.timelineTitle')}
          </h2>
          <span className="timeline-count-pill">
            {t('nutrition.mealsCountLabel', { val: meals.length })}
          </span>
        </div>

        <div className="timeline-filter-bar" role="tablist" aria-label={t('nutrition.mealSlotLabel')}>
          {filterTabs.map((tab) => {
            const active = filterSlot === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`timeline-filter-pill ${active ? 'active' : ''}`}
                onClick={() => setFilterSlot(tab.id)}
              >
                <span>{tab.label}</span>
                <span className="timeline-filter-count">{counts[tab.id]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {filteredMeals.length === 0 ? (
        <div className="timeline-empty-state">
          <div className="timeline-empty-icon" aria-hidden="true">
            <Utensils size={24} />
          </div>
          <h3 className="timeline-empty-title">{t('nutrition.timelineEmptyTitle')}</h3>
          <p className="timeline-empty-sub">{t('nutrition.timelineEmptySubtitle')}</p>
        </div>
      ) : (
        <ul className="timeline-list">
          {filteredMeals.map((meal) => {
            const slot = (meal.mealType || 'snack') as MealType;
            const SlotIcon = SLOT_ICON[slot] || Cookie;
            const isEditing = editingId === meal.id && editDraft !== null;
            const isDeleting = confirmDeleteId === meal.id;

            if (isEditing && editDraft) {
              return (
                <li key={meal.id} className="timeline-row timeline-row-editing">
                  <form className="timeline-edit-form" onSubmit={(e) => handleSaveEdit(e, meal.id)}>
                    <div className="timeline-edit-top">
                      <input
                        type="text"
                        className="timeline-edit-input timeline-edit-name"
                        value={editDraft.mealName}
                        onChange={(e) => setEditDraft({ ...editDraft, mealName: e.target.value })}
                        required
                        aria-label={t('nutrition.foodInputLabel')}
                      />
                      <select
                        className="timeline-edit-input timeline-edit-select"
                        value={editDraft.mealType}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, mealType: e.target.value as MealType })
                        }
                        aria-label={t('nutrition.mealSlotLabel')}
                      >
                        <option value="breakfast">{t('nutrition.slotBreakfast')}</option>
                        <option value="lunch">{t('nutrition.slotLunch')}</option>
                        <option value="dinner">{t('nutrition.slotDinner')}</option>
                        <option value="snack">{t('nutrition.slotSnack')}</option>
                      </select>
                      <input
                        type="text"
                        className="timeline-edit-input timeline-edit-serving"
                        placeholder={t('nutrition.servingPlaceholder')}
                        aria-label={t('nutrition.servingPlaceholder')}
                        value={editDraft.servingDesc}
                        onChange={(e) => setEditDraft({ ...editDraft, servingDesc: e.target.value })}
                      />
                    </div>

                    <div className="timeline-edit-macros">
                      <label className="timeline-edit-macro-field">
                        <span>{t('nutrition.caloriesLabel')}</span>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={editDraft.calories}
                          onChange={(e) => setEditDraft({ ...editDraft, calories: e.target.value })}
                        />
                      </label>
                      <label className="timeline-edit-macro-field">
                        <span>{t('nutrition.proteinLabel')} (g)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={editDraft.protein}
                          onChange={(e) => setEditDraft({ ...editDraft, protein: e.target.value })}
                        />
                      </label>
                      <label className="timeline-edit-macro-field">
                        <span>{t('nutrition.carbsLabel')} (g)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={editDraft.carbs}
                          onChange={(e) => setEditDraft({ ...editDraft, carbs: e.target.value })}
                        />
                      </label>
                      <label className="timeline-edit-macro-field">
                        <span>{t('nutrition.fatLabel')} (g)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={editDraft.fat}
                          onChange={(e) => setEditDraft({ ...editDraft, fat: e.target.value })}
                        />
                      </label>
                    </div>

                    <div className="timeline-edit-actions">
                      <button
                        type="button"
                        className="timeline-btn-secondary"
                        onClick={cancelEdit}
                      >
                        <X size={14} aria-hidden="true" />
                        <span>{t('nutrition.cancelEditBtn')}</span>
                      </button>
                      <button type="submit" className="timeline-btn-primary">
                        <Check size={14} aria-hidden="true" />
                        <span>{t('nutrition.saveEditBtn')}</span>
                      </button>
                    </div>
                  </form>
                </li>
              );
            }

            return (
              <li key={meal.id} className="timeline-row">
                <div className="timeline-row-left">
                  <div className="timeline-slot-badge" aria-hidden="true">
                    <SlotIcon size={16} />
                  </div>
                  <div className="timeline-meal-info">
                    <div className="timeline-meal-name-line">
                      <span className="timeline-meal-name">{meal.mealName}</span>
                      {meal.servingDesc && (
                        <span className="timeline-meal-serving">· {meal.servingDesc}</span>
                      )}
                    </div>
                    <div className="timeline-meal-meta">
                      <span className="timeline-meta-slot">{getSlotLabel(slot)}</span>
                      {meal.timeEaten && (
                        <span className="timeline-meta-time">
                          <Clock size={11} aria-hidden="true" />
                          {formatTimeShort(meal.timeEaten)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="timeline-row-right">
                  <div className="timeline-macro-pills">
                    <span className="timeline-kcal-val">{Math.round(meal.calories || 0)} kcal</span>
                    <div className="timeline-pcf-row">
                      <span className="pcf-chip">P: {Math.round(meal.protein || 0)}g</span>
                      <span className="pcf-chip">C: {Math.round(meal.carbs || 0)}g</span>
                      <span className="pcf-chip">F: {Math.round(meal.fat || 0)}g</span>
                    </div>
                  </div>

                  {isDeleting ? (
                    <div className="timeline-delete-confirm">
                      <span className="delete-confirm-label">{t('nutrition.confirmDeletePrompt')}</span>
                      <button
                        type="button"
                        className="delete-confirm-yes"
                        onClick={() => handleConfirmDelete(meal.id)}
                      >
                        {t('nutrition.confirmDeleteYes')}
                      </button>
                      <button
                        type="button"
                        className="delete-confirm-no"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        {t('nutrition.confirmDeleteNo')}
                      </button>
                    </div>
                  ) : (
                    <div className="timeline-row-actions">
                      <button
                        type="button"
                        className="timeline-icon-btn"
                        aria-label={`${t('nutrition.editMealLabel')}: ${meal.mealName}`}
                        onClick={() => startEdit(meal)}
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="timeline-icon-btn btn-danger-hover"
                        aria-label={`${t('nutrition.deleteMealLabel')}: ${meal.mealName}`}
                        onClick={() => {
                          setEditingId(null);
                          setConfirmDeleteId(meal.id);
                        }}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
