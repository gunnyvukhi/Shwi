import React, { useEffect, useId, useRef, useState } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';
import type { NutritionTargets } from '../../../types/nutrition';
import './MacroTargetsModal.css';

interface MacroTargetsModalProps {
  isOpen: boolean;
  targets: NutritionTargets;
  onClose: () => void;
  onSave: (payload: {
    targetCalories: number;
    targetProtein: number;
    targetCarbs: number;
    targetFat: number;
  }) => void;
  onResetAuto: () => void;
}

interface MacroTargetsFormProps {
  targets: NutritionTargets;
  titleId: string;
  onClose: () => void;
  onSave: MacroTargetsModalProps['onSave'];
  onResetAuto: MacroTargetsModalProps['onResetAuto'];
}

/**
 * Biểu mẫu bên trong hộp thoại để nhập mục tiêu calo/macro hoặc khôi phục theo hồ sơ cá nhân.
 */
function MacroTargetsForm({
  targets,
  titleId,
  onClose,
  onSave,
  onResetAuto,
}: MacroTargetsFormProps) {
  const { t } = useLanguage();
  const caloriesInputRef = useRef<HTMLInputElement | null>(null);
  const errorId = useId();

  const [calories, setCalories] = useState(String(targets.calories));
  const [protein, setProtein] = useState(String(targets.protein));
  const [carbs, setCarbs] = useState(String(targets.carbs));
  const [fat, setFat] = useState(String(targets.fat));
  const [error, setError] = useState('');

  useEffect(() => {
    caloriesInputRef.current?.focus();
  }, []);

  const macroEnergySum = Math.round(
    (Number(protein) || 0) * 4 + (Number(carbs) || 0) * 4 + (Number(fat) || 0) * 9
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const calNum = Math.round(Number(calories));
    const proNum = Math.round(Number(protein));
    const carbNum = Math.round(Number(carbs));
    const fatNum = Math.round(Number(fat));

    if (
      !Number.isFinite(calNum) || calNum <= 0 ||
      !Number.isFinite(proNum) || proNum <= 0 ||
      !Number.isFinite(carbNum) || carbNum <= 0 ||
      !Number.isFinite(fatNum) || fatNum <= 0
    ) {
      setError(t('nutrition.modalValidationError'));
      return;
    }

    if (
      calNum < 500 || calNum > 10000 ||
      proNum < 10 || proNum > 1000 ||
      carbNum < 10 || carbNum > 1500 ||
      fatNum < 10 || fatNum > 500
    ) {
      setError(t('nutrition.modalBoundsError'));
      return;
    }

    setError('');
    onSave({
      targetCalories: calNum,
      targetProtein: proNum,
      targetCarbs: carbNum,
      targetFat: fatNum,
    });
    onClose();
  };

  const handleReset = () => {
    setError('');
    onResetAuto();
    onClose();
  };

  return (
    <div
      className="nutrition-modal-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="nutrition-modal-header">
        <div className="nutrition-modal-title-wrap">
          <SlidersHorizontal size={18} className="nutrition-modal-icon" aria-hidden="true" />
          <h2 id={titleId} className="nutrition-modal-title">
            {t('nutrition.modalTitle')}
          </h2>
        </div>
        <button
          type="button"
          className="nutrition-modal-close"
          onClick={onClose}
          aria-label={t('common.cancel')}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="nutrition-modal-body" noValidate>
        <div className="nutrition-modal-auto-banner">
          {t('nutrition.modalAutoHint', {
            cal: targets.autoCalories ?? targets.calories,
            p: targets.autoProtein ?? targets.protein,
            c: targets.autoCarbs ?? targets.carbs,
            f: targets.autoFat ?? targets.fat,
          })}
        </div>

        {error && (
          <div id={errorId} role="alert" className="nutrition-modal-error">
            {error}
          </div>
        )}

        <div className="nutrition-modal-fields">
          <label className="nutrition-modal-field">
            <span>{t('nutrition.caloriesLabel')} (kcal)</span>
            <input
              ref={caloriesInputRef}
              type="number"
              min="500"
              max="10000"
              value={calories}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              onChange={(e) => setCalories(e.target.value)}
            />
          </label>

          <label className="nutrition-modal-field">
            <span>{t('nutrition.proteinLabel')} (g)</span>
            <input
              type="number"
              min="10"
              max="1000"
              value={protein}
              onChange={(e) => setProtein(e.target.value)}
            />
          </label>

          <label className="nutrition-modal-field">
            <span>{t('nutrition.carbsLabel')} (g)</span>
            <input
              type="number"
              min="10"
              max="1500"
              value={carbs}
              onChange={(e) => setCarbs(e.target.value)}
            />
          </label>

          <label className="nutrition-modal-field">
            <span>{t('nutrition.fatLabel')} (g)</span>
            <input
              type="number"
              min="10"
              max="500"
              value={fat}
              onChange={(e) => setFat(e.target.value)}
            />
          </label>
        </div>

        <p className="nutrition-modal-sum">
          {t('nutrition.modalMacroSum', { sum: macroEnergySum.toLocaleString() })}
        </p>

        <div className="nutrition-modal-footer">
          <button
            type="button"
            className="nutrition-modal-reset"
            onClick={handleReset}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>{t('nutrition.modalResetAuto')}</span>
          </button>

          <div className="nutrition-modal-actions">
            <button
              type="button"
              className="nutrition-modal-cancel"
              onClick={onClose}
            >
              {t('common.cancel')}
            </button>
            <button type="submit" className="nutrition-modal-save">
              {t('nutrition.modalSaveBtn')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

/**
 * Hộp thoại nền tối cho phép người dùng tùy chỉnh mục tiêu calo và macro hằng ngày.
 */
export default function MacroTargetsModal({
  isOpen,
  targets,
  onClose,
  onSave,
  onResetAuto,
}: MacroTargetsModalProps) {
  const titleId = useId();
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('keydown', handleEsc);
      previousFocusRef.current?.focus?.();
      previousFocusRef.current = null;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="nutrition-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <MacroTargetsForm
        key={`${targets.calories}-${targets.protein}-${targets.carbs}-${targets.fat}`}
        targets={targets}
        titleId={titleId}
        onClose={onClose}
        onSave={onSave}
        onResetAuto={onResetAuto}
      />
    </div>
  );
}
