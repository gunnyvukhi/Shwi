import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Coffee,
  Cookie,
  Flame,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { QUICK_PICK_FOODS } from '../../../data/foodsData';
import { useLanguage } from '../../../context/LanguageContext';
import { nutritionService } from '../../../services/nutritionService';
import type {
  CreateMealPayload,
  FoodCatalogItem,
  MacroEstimateResult,
  MacroSource,
  MealType,
  NutritionTargets,
} from '../../../types/nutrition';
import {
  estimateFoodLocally,
  getDefaultMealTypeByHour,
  searchLocalFoods,
} from '../../../utils/nutritionEstimator';
import { round1 } from '../../../utils/numberUtils';
import { getCurrentTimeHHMM } from '../../../utils/timeUtils';
import './FoodLoggerCard.css';

interface FoodLoggerCardProps {
  selectedDate: string;
  currentCalories: number;
  targets: NutritionTargets;
  onLogMeal: (payload: CreateMealPayload) => void;
}

const SCALE_MULTIPLIERS = [0.5, 1, 1.5, 2] as const;

/**
 * Biểu mẫu ghi nhận bữa ăn hỗ trợ tìm món từ danh mục, tự ước lượng macro, chọn khẩu phần và chỉnh tay.
 * - Input: Props chính gồm ngày đang chọn, calo hiện tại, mục tiêu dinh dưỡng và hàm onLogMeal.
 * - Output: Giao diện nhập món ăn kèm gợi ý tự động, xem trước macro và nút lưu bữa ăn tức thì.
 */
export default function FoodLoggerCard({
  selectedDate,
  currentCalories,
  targets,
  onLogMeal,
}: FoodLoggerCardProps) {
  const { t, language } = useLanguage();
  const baseId = useId();
  const listboxId = `${baseId}-food-listbox`;
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const comboboxWrapRef = useRef<HTMLDivElement>(null);
  const foodInputRef = useRef<HTMLInputElement>(null);

  const [mealType, setMealType] = useState<MealType>(() => getDefaultMealTypeByHour());
  const [foodQuery, setFoodQuery] = useState('');
  const [selectedCatalogFood, setSelectedCatalogFood] = useState<FoodCatalogItem | null>(null);
  const [scaleMultiplier, setScaleMultiplier] = useState<number>(1);
  const [customGrams, setCustomGrams] = useState<string>('');
  const [timeEaten, setTimeEaten] = useState<string>(() => getCurrentTimeHHMM());

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeOptionIdx, setActiveOptionIdx] = useState<number>(-1);
  const [remoteSuggestions, setRemoteSuggestions] = useState<FoodCatalogItem[] | null>(null);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [manualMacros, setManualMacros] = useState<{
    calories: string;
    protein: string;
    carbs: string;
    fat: string;
  } | null>(null);

  const [formErrors, setFormErrors] = useState<{
    food?: string;
    grams?: string;
    calories?: string;
    protein?: string;
    carbs?: string;
    fat?: string;
  }>({});

  // Đóng danh sách gợi ý khi người dùng bấm chuột ra ngoài khung nhập món
  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (comboboxWrapRef.current && !comboboxWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [dropdownOpen]);

  // Trì hoãn gom nhiều lần gọi để tra cứu danh mục trên máy chủ rồi gộp với kết quả có sẵn ở máy
  useEffect(() => {
    const trimmed = foodQuery.trim();
    if (!trimmed) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const apiFoods = await nutritionService.searchFoods(trimmed, 8);
      if (!cancelled) {
        setRemoteSuggestions(apiFoods);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [foodQuery]);

  const suggestions = useMemo<FoodCatalogItem[]>(() => {
    const trimmed = foodQuery.trim();
    if (!trimmed) return [];
    const local = searchLocalFoods(trimmed, 8);
    if (!remoteSuggestions || remoteSuggestions.length === 0) return local;
    const seen = new Set<string>();
    const merged: FoodCatalogItem[] = [];
    for (const item of [...local, ...remoteSuggestions]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
      if (merged.length >= 8) break;
    }
    return merged;
  }, [foodQuery, remoteSuggestions]);

  // Tính nhanh calo và macro theo món đã chọn từ danh mục hoặc tách từ tên món tự nhập
  const liveEstimate = useMemo<MacroEstimateResult | null>(() => {
    const trimmed = foodQuery.trim();
    if (!trimmed) return null;

    const parsedGrams = customGrams.trim() ? Number(customGrams) : undefined;
    const validGrams =
      parsedGrams !== undefined && Number.isFinite(parsedGrams) && parsedGrams >= 1 && parsedGrams <= 20000
        ? parsedGrams
        : undefined;

    if (selectedCatalogFood) {
      const baseGrams = selectedCatalogFood.gramsPerServing || 100;
      const scale = validGrams ? validGrams / baseGrams : scaleMultiplier;
      const actualGrams = round1(baseGrams * scale);
      const isLiquid = selectedCatalogFood.servingLabelEn.toLowerCase().includes('ml');
      const displayName = language === 'vi' ? selectedCatalogFood.nameVi : selectedCatalogFood.nameEn;
      const baseLabel = language === 'vi' ? selectedCatalogFood.servingLabelVi : selectedCatalogFood.servingLabelEn;
      const servingDesc = validGrams
        ? `${Math.round(actualGrams)}${isLiquid ? 'ml' : 'g'}`
        : scaleMultiplier === 1
          ? baseLabel
          : `${scaleMultiplier}x ${baseLabel}`;

      return {
        query: trimmed,
        foodName: displayName,
        servingDesc,
        grams: actualGrams,
        calories: round1(selectedCatalogFood.calories * scale),
        protein: round1(selectedCatalogFood.protein * scale),
        carbs: round1(selectedCatalogFood.carbs * scale),
        fat: round1(selectedCatalogFood.fat * scale),
        fiber: round1(selectedCatalogFood.fiber * scale),
        confidence: 'catalog',
        matchedFoodId: selectedCatalogFood.id,
        items: [
          {
            foodName: selectedCatalogFood.nameVi,
            nameEn: selectedCatalogFood.nameEn,
            servingDesc,
            grams: actualGrams,
            calories: round1(selectedCatalogFood.calories * scale),
            protein: round1(selectedCatalogFood.protein * scale),
            carbs: round1(selectedCatalogFood.carbs * scale),
            fat: round1(selectedCatalogFood.fat * scale),
            fiber: round1(selectedCatalogFood.fiber * scale),
            confidence: 'catalog',
            matchedFoodId: selectedCatalogFood.id,
          },
        ],
      };
    }

    const baseEst = estimateFoodLocally(trimmed, {
      grams: validGrams,
    });
    if (!validGrams && scaleMultiplier !== 1) {
      return {
        ...baseEst,
        servingDesc: `${scaleMultiplier}× ${baseEst.servingDesc}`,
        grams: round1(baseEst.grams * scaleMultiplier),
        calories: round1(baseEst.calories * scaleMultiplier),
        protein: round1(baseEst.protein * scaleMultiplier),
        carbs: round1(baseEst.carbs * scaleMultiplier),
        fat: round1(baseEst.fat * scaleMultiplier),
        fiber: round1(baseEst.fiber * scaleMultiplier),
        items: baseEst.items.map((it) => ({
          ...it,
          grams: round1(it.grams * scaleMultiplier),
          calories: round1(it.calories * scaleMultiplier),
          protein: round1(it.protein * scaleMultiplier),
          carbs: round1(it.carbs * scaleMultiplier),
          fat: round1(it.fat * scaleMultiplier),
          fiber: round1(it.fiber * scaleMultiplier),
        })),
      };
    }
    return baseEst;
  }, [foodQuery, selectedCatalogFood, customGrams, scaleMultiplier, language]);

  const effectiveMacros = useMemo(() => {
    if (manualMacros) {
      return {
        calories: Math.max(0, Number(manualMacros.calories) || 0),
        protein: Math.max(0, Number(manualMacros.protein) || 0),
        carbs: Math.max(0, Number(manualMacros.carbs) || 0),
        fat: Math.max(0, Number(manualMacros.fat) || 0),
        fiber: liveEstimate?.fiber ?? 0,
        source: 'custom' as MacroSource,
      };
    }
    return {
      calories: liveEstimate?.calories ?? 0,
      protein: liveEstimate?.protein ?? 0,
      carbs: liveEstimate?.carbs ?? 0,
      fat: liveEstimate?.fat ?? 0,
      fiber: liveEstimate?.fiber ?? 0,
      source: (liveEstimate?.confidence ?? 'estimated') as MacroSource,
    };
  }, [manualMacros, liveEstimate]);

  /**
   * Điền thông tin món ăn được chọn từ danh sách gợi ý vào biểu mẫu và đặt lại khẩu phần chuẩn.
   * - Input: Món ăn từ danh mục (food).
   * - Output: Không trả về; cập nhật món đang chọn, khối lượng chuẩn và đóng danh sách gợi ý.
   */
  const handleSelectSuggestion = (food: FoodCatalogItem) => {
    const label = language === 'vi' ? food.nameVi : food.nameEn;
    setSelectedCatalogFood(food);
    setFoodQuery(label);
    setScaleMultiplier(1);
    setCustomGrams(String(food.gramsPerServing));
    setManualMacros(null);
    setAdjustOpen(false);
    setDropdownOpen(false);
    setActiveOptionIdx(-1);
    setFormErrors((prev) => ({ ...prev, food: undefined, grams: undefined }));
  };

  /**
   * Chuyển sang chế độ tự ước lượng macro từ tên món người dùng tự gõ.
   * - Input: Không có.
   * - Output: Không trả về; bỏ chọn món danh mục, đóng danh sách gợi ý và xóa lỗi nhập món.
   */
  const handleSelectAutoEstimate = () => {
    setSelectedCatalogFood(null);
    setDropdownOpen(false);
    setActiveOptionIdx(-1);
    setFormErrors((prev) => ({ ...prev, food: undefined, grams: undefined }));
  };

  /**
   * Chọn nhanh một món phổ biến, điền vào ô tìm kiếm và đưa con trỏ về ô nhập.
   * - Input: Chuỗi tên món gợi ý nhanh (queryText).
   * - Output: Không trả về; đặt lại khẩu phần/chỉnh tay và đặt trỏ chuột vào ô nhập món ăn.
   */
  const handleQuickPick = (queryText: string) => {
    setSelectedCatalogFood(null);
    setFoodQuery(queryText);
    setScaleMultiplier(1);
    setCustomGrams('');
    setManualMacros(null);
    setAdjustOpen(false);
    setDropdownOpen(false);
    setFormErrors({});
    foodInputRef.current?.focus();
  };

  /**
   * Đổi hệ số khẩu phần (0.5x, 1x, 1.5x, 2x) và tính lại số gam tương ứng nếu có món danh mục.
   * - Input: Hệ số nhân khẩu phần (mult).
   * - Output: Không trả về; cập nhật hệ số, khối lượng gam và xóa số liệu chỉnh tay cũ.
   */
  const handleMultiplierChange = (mult: number) => {
    setScaleMultiplier(mult);
    if (selectedCatalogFood) {
      setCustomGrams(String(Math.round(selectedCatalogFood.gramsPerServing * mult)));
    } else {
      setCustomGrams('');
    }
    setFormErrors((prev) => ({ ...prev, grams: undefined }));
    setManualMacros(null);
  };

  const handleGramsInputChange = (val: string) => {
    setCustomGrams(val);
    setManualMacros(null);
    if (formErrors.grams) {
      const nextErr = validateGramsField(val);
      setFormErrors((prev) => ({ ...prev, grams: nextErr }));
    }
  };

  const validateGramsField = (rawVal: string): string | undefined => {
    const trimmed = rawVal.trim();
    if (!trimmed) {
      setFormErrors((prev) => ({ ...prev, grams: undefined }));
      return undefined;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 20000) {
      return t('nutrition.errGramsRange');
    }
    setFormErrors((prev) => ({ ...prev, grams: undefined }));
    return undefined;
  };

  /**
   * Bật hoặc tắt khung chỉnh tay calo/macro dựa trên giá trị ước lượng hiện có.
   * - Input: Không có.
   * - Output: Không trả về; nạp sẵn số liệu hiện tại khi mở hoặc xóa dữ liệu/lỗi chỉnh tay khi đóng.
   */
  const handleToggleAdjust = () => {
    if (!adjustOpen) {
      setManualMacros({
        calories: String(liveEstimate?.calories ?? 0),
        protein: String(liveEstimate?.protein ?? 0),
        carbs: String(liveEstimate?.carbs ?? 0),
        fat: String(liveEstimate?.fat ?? 0),
      });
      setAdjustOpen(true);
    } else {
      setManualMacros(null);
      setAdjustOpen(false);
      setFormErrors((prev) => ({
        ...prev,
        calories: undefined,
        protein: undefined,
        carbs: undefined,
        fat: undefined,
      }));
    }
  };

  /**
   * Kiểm tra giá trị nhập vào của một ô macro chỉnh tay phải là số không âm hợp lệ.
   * - Input: Tên trường cần kiểm tra (field) và chuỗi người dùng nhập (rawVal).
   * - Output: Chuỗi thông báo lỗi nếu không hợp lệ, hoặc undefined nếu hợp lệ.
   */
  const validateNumericField = (field: 'calories' | 'protein' | 'carbs' | 'fat', rawVal: string): string | undefined => {
    const parsed = Number(rawVal);
    if (rawVal.trim() === '' || !Number.isFinite(parsed) || parsed < 0) {
      return t('nutrition.errNonNegativeNumber');
    }
    setFormErrors((prev) => ({ ...prev, [field]: undefined }));
    return undefined;
  };

  /**
   * Xử lý phím mũi tên lên/xuống, Enter và Escape để điều hướng danh sách gợi ý món ăn.
   * - Input: Sự kiện bàn phím từ ô nhập tên món ăn.
   * - Output: Không trả về; mở/đóng danh sách gợi ý hoặc chọn mục đang được trỏ tới.
   */
  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const totalOptions = suggestions.length > 0 ? suggestions.length : foodQuery.trim() ? 1 : 0;
    if (!dropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && totalOptions > 0) {
      e.preventDefault();
      setDropdownOpen(true);
      setActiveOptionIdx(0);
      return;
    }

    if (e.key === 'Escape') {
      setDropdownOpen(false);
      setActiveOptionIdx(-1);
      return;
    }

    if (!dropdownOpen || totalOptions === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveOptionIdx((prev) => (prev + 1) % totalOptions);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveOptionIdx((prev) => (prev <= 0 ? totalOptions - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeOptionIdx >= 0) {
      e.preventDefault();
      if (suggestions.length > 0 && suggestions[activeOptionIdx]) {
        handleSelectSuggestion(suggestions[activeOptionIdx]);
      } else {
        handleSelectAutoEstimate();
      }
    }
  };

  /**
   * Kiểm tra dữ liệu hợp lệ, ghi nhận bữa ăn lạc quan ngay lập tức và đưa biểu mẫu về trạng thái trống ban đầu.
   * - Input: Sự kiện gửi biểu mẫu.
   * - Output: Không trả về; gọi onLogMeal khi hợp lệ hoặc hiện khung tóm tắt lỗi nếu dữ liệu sai/thiếu.
   */
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = foodQuery.trim();
    const nextErrors: typeof formErrors = {};

    if (!trimmed) {
      nextErrors.food = t('nutrition.errFoodRequired');
    }

    const gramsErr = validateGramsField(customGrams);
    if (gramsErr) {
      nextErrors.grams = gramsErr;
    }

    if (manualMacros) {
      (['calories', 'protein', 'carbs', 'fat'] as const).forEach((field) => {
        const val = Number(manualMacros[field]);
        if (manualMacros[field].trim() === '' || !Number.isFinite(val) || val < 0) {
          nextErrors[field] = t('nutrition.errNonNegativeNumber');
        }
      });
    }

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      window.requestAnimationFrame(() => errorSummaryRef.current?.focus());
      return;
    }

    const mealName = selectedCatalogFood
      ? (language === 'vi' ? selectedCatalogFood.nameVi : selectedCatalogFood.nameEn)
      : (liveEstimate?.foodName || trimmed);

    onLogMeal({
      mealName,
      mealType,
      servingDesc: liveEstimate?.servingDesc || undefined,
      calories: effectiveMacros.calories,
      protein: effectiveMacros.protein,
      carbs: effectiveMacros.carbs,
      fat: effectiveMacros.fat,
      fiber: effectiveMacros.fiber,
      source: effectiveMacros.source,
      date: selectedDate,
      timeEaten: timeEaten || getCurrentTimeHHMM(),
      autoEstimate: !manualMacros && !selectedCatalogFood,
    });

    setFoodQuery('');
    setSelectedCatalogFood(null);
    setScaleMultiplier(1);
    setCustomGrams('');
    setManualMacros(null);
    setAdjustOpen(false);
    setDropdownOpen(false);
    setFormErrors({});
    setTimeEaten(getCurrentTimeHHMM());
  };

  const mealSlots: Array<{ id: MealType; label: string; icon: React.ReactNode }> = [
    { id: 'breakfast', label: t('nutrition.slotBreakfast'), icon: <Coffee size={15} aria-hidden="true" /> },
    { id: 'lunch', label: t('nutrition.slotLunch'), icon: <Sun size={15} aria-hidden="true" /> },
    { id: 'dinner', label: t('nutrition.slotDinner'), icon: <Moon size={15} aria-hidden="true" /> },
    { id: 'snack', label: t('nutrition.slotSnack'), icon: <Cookie size={15} aria-hidden="true" /> },
  ];

  const projectedCalories = Math.round(currentCalories + effectiveMacros.calories);
  const projectedPct = Math.round((projectedCalories / Math.max(1, targets.calories)) * 100);
  const hasErrors = Object.values(formErrors).some(Boolean);
  const showOptionFallback = dropdownOpen && foodQuery.trim().length > 0 && suggestions.length === 0;
  const isListboxOpen = dropdownOpen && (suggestions.length > 0 || showOptionFallback);

  return (
    <section className="nutrition-card-panel food-logger-card" aria-labelledby={`${baseId}-logger-title`}>
      <div className="food-logger-header">
        <div>
          <h2 id={`${baseId}-logger-title`} className="nutrition-panel-title">
            {t('nutrition.loggerTitle')}
          </h2>
          <p className="nutrition-panel-subtitle">{t('nutrition.loggerHint')}</p>
        </div>
      </div>

      {hasErrors && (
        <div
          ref={errorSummaryRef}
          tabIndex={-1}
          role="alert"
          className="nutrition-error-summary"
          aria-labelledby={`${baseId}-err-summary-title`}
        >
          <p id={`${baseId}-err-summary-title`} className="nutrition-error-summary-title">
            {t('nutrition.errorSummaryTitle')}
          </p>
          <ul className="nutrition-error-summary-list">
            {formErrors.food && (
              <li>
                <a href={`#${baseId}-food-input`}>{formErrors.food}</a>
              </li>
            )}
            {formErrors.grams && (
              <li>
                <a href={`#${baseId}-grams-input`}>{formErrors.grams}</a>
              </li>
            )}
            {formErrors.calories && (
              <li>
                <a href={`#${baseId}-cal-input`}>{formErrors.calories}</a>
              </li>
            )}
            {formErrors.protein && (
              <li>
                <a href={`#${baseId}-pro-input`}>{formErrors.protein}</a>
              </li>
            )}
            {formErrors.carbs && (
              <li>
                <a href={`#${baseId}-carb-input`}>{formErrors.carbs}</a>
              </li>
            )}
            {formErrors.fat && (
              <li>
                <a href={`#${baseId}-fat-input`}>{formErrors.fat}</a>
              </li>
            )}
          </ul>
        </div>
      )}

      <form onSubmit={handleSubmit} className="food-logger-form" noValidate>
        {/* Chọn buổi ăn trong ngày */}
        <div className="meal-slot-row" role="radiogroup" aria-label={t('nutrition.mealSlotLabel')}>
          {mealSlots.map((slot) => {
            const active = mealType === slot.id;
            return (
              <button
                key={slot.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`meal-slot-pill ${active ? 'active' : ''}`}
                onClick={() => setMealType(slot.id)}
              >
                {slot.icon}
                <span>{slot.label}</span>
              </button>
            );
          })}
        </div>

        {/* Ô nhập món ăn kèm gợi ý tự động */}
        <div className="food-input-group" ref={comboboxWrapRef}>
          <label htmlFor={`${baseId}-food-input`} className="nutrition-field-label">
            {t('nutrition.foodInputLabel')}
          </label>
          <div className="food-combobox-wrap">
            <Search size={17} className="food-combobox-icon" aria-hidden="true" />
            <input
              ref={foodInputRef}
              id={`${baseId}-food-input`}
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={isListboxOpen}
              aria-controls={listboxId}
              aria-activedescendant={
                activeOptionIdx >= 0 ? `${baseId}-opt-${activeOptionIdx}` : undefined
              }
              aria-invalid={Boolean(formErrors.food)}
              aria-describedby={formErrors.food ? `${baseId}-food-err` : undefined}
              className={`food-combobox-input ${formErrors.food ? 'input-invalid' : ''}`}
              placeholder={t('nutrition.foodInputPlaceholder')}
              value={foodQuery}
              onFocus={() => {
                if (foodQuery.trim()) setDropdownOpen(true);
              }}
              onChange={(e) => {
                const next = e.target.value;
                setFoodQuery(next);
                setSelectedCatalogFood(null);
                setCustomGrams('');
                setScaleMultiplier(1);
                setManualMacros(null);
                if (!next.trim()) {
                  setRemoteSuggestions(null);
                }
                setDropdownOpen(next.trim().length > 0);
                setActiveOptionIdx(-1);
                if (next.trim()) {
                  setFormErrors((prev) => ({ ...prev, food: undefined }));
                }
              }}
              onKeyDown={handleInputKeyDown}
            />
            {foodQuery && (
              <button
                type="button"
                className="food-clear-btn"
                aria-label={t('nutrition.clearInputBtn')}
                onClick={() => {
                  setFoodQuery('');
                  setSelectedCatalogFood(null);
                  setCustomGrams('');
                  setManualMacros(null);
                  setRemoteSuggestions(null);
                  setDropdownOpen(false);
                  foodInputRef.current?.focus();
                }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}

            {isListboxOpen && (
              <ul id={listboxId} role="listbox" className="food-autocomplete-listbox">
                {suggestions.length > 0 ? (
                  suggestions.map((food, idx) => {
                    const primaryName = language === 'vi' ? food.nameVi : food.nameEn;
                    const secondaryName = language === 'vi' ? food.nameEn : food.nameVi;
                    const servingLabel = language === 'vi' ? food.servingLabelVi : food.servingLabelEn;
                    const isOptActive = idx === activeOptionIdx;
                    return (
                      <li
                        key={food.id}
                        id={`${baseId}-opt-${idx}`}
                        role="option"
                        aria-selected={isOptActive}
                        className={`food-autocomplete-option ${isOptActive ? 'option-active' : ''}`}
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          handleSelectSuggestion(food);
                        }}
                      >
                        <div className="food-option-main">
                          <span className="food-option-title">{primaryName}</span>
                          <span className="food-option-sub">
                            {secondaryName} · {servingLabel}
                          </span>
                        </div>
                        <div className="food-option-macros">
                          <span className="food-option-kcal">{food.calories} kcal</span>
                          <span className="food-option-pcf">
                            P:{food.protein}g · C:{food.carbs}g · F:{food.fat}g
                          </span>
                        </div>
                      </li>
                    );
                  })
                ) : (
                  <li
                    id={`${baseId}-opt-0`}
                    role="option"
                    aria-selected={activeOptionIdx === 0}
                    className={`food-autocomplete-option option-fallback ${activeOptionIdx === 0 ? 'option-active' : ''}`}
                    onMouseDown={(ev) => {
                      ev.preventDefault();
                      handleSelectAutoEstimate();
                    }}
                  >
                    <div className="food-option-main">
                      <span className="food-option-title">
                        <Sparkles size={14} aria-hidden="true" />{' '}
                        {t('nutrition.autoEstimateOption', { query: foodQuery.trim() })}
                      </span>
                      <span className="food-option-sub">{t('nutrition.autoEstimateOptionHint')}</span>
                    </div>
                    <div className="food-option-macros">
                      <span className="food-option-kcal">{liveEstimate?.calories ?? 0} kcal</span>
                    </div>
                  </li>
                )}
              </ul>
            )}
          </div>
          {formErrors.food && (
            <p id={`${baseId}-food-err`} className="nutrition-field-error">
              {formErrors.food}
            </p>
          )}
        </div>

        {/* Nhóm món ăn chọn nhanh */}
        <div className="quick-picks-wrap">
          <span className="quick-picks-label">{t('nutrition.quickPicksLabel')}</span>
          <div className="quick-picks-list">
            {QUICK_PICK_FOODS.map((qp) => (
              <button
                key={qp.id}
                type="button"
                className="quick-pick-chip"
                onClick={() => handleQuickPick(language === 'vi' ? qp.labelVi : qp.query)}
              >
                <span>{language === 'vi' ? qp.labelVi : qp.labelEn}</span>
                <span className="quick-pick-kcal">{qp.calories}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Khung xem trước calo và macro ước lượng theo thời gian thực */}
        {liveEstimate && (
          <div className="macro-preview-well">
            <div className="macro-preview-head">
              <div className="macro-preview-title-wrap">
                <span className="macro-preview-name">{liveEstimate.foodName}</span>
                <span className="macro-preview-serving">{liveEstimate.servingDesc}</span>
              </div>
              <span
                className={`nutrition-source-badge ${
                  effectiveMacros.source === 'catalog'
                    ? 'badge-catalog'
                    : effectiveMacros.source === 'custom'
                      ? 'badge-custom'
                      : 'badge-estimated'
                }`}
              >
                {effectiveMacros.source === 'catalog' ? (
                  <CheckCircle2 size={12} aria-hidden="true" />
                ) : (
                  <Sparkles size={12} aria-hidden="true" />
                )}
                <span>
                  {effectiveMacros.source === 'catalog'
                    ? t('nutrition.badgeCatalog')
                    : effectiveMacros.source === 'custom'
                      ? t('nutrition.badgeCustom')
                      : t('nutrition.badgeEstimated')}
                </span>
              </span>
            </div>

            {liveEstimate.confidence === 'estimated' && effectiveMacros.source !== 'custom' && (
              <p className="macro-preview-note">{t('nutrition.noCatalogMatchHint')}</p>
            )}

            {liveEstimate.items.length > 1 && (
              <ul className="combo-breakdown-list">
                {liveEstimate.items.map((item, i) => (
                  <li key={`${item.foodName}-${i}`} className="combo-breakdown-item">
                    <span>
                      {item.foodName} ({item.servingDesc})
                    </span>
                    <span className="tabular-nums">
                      {item.calories} kcal · P:{item.protein}g C:{item.carbs}g F:{item.fat}g
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {/* Điều chỉnh khẩu phần, khối lượng và giờ ăn */}
            <div className="portion-controls-row">
              <div className="portion-multipliers">
                <span className="portion-mini-label">{t('nutrition.portionLabel')}</span>
                <div className="portion-btn-group">
                  {SCALE_MULTIPLIERS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`portion-scale-btn ${scaleMultiplier === m && !customGrams ? 'active' : ''}`}
                      onClick={() => handleMultiplierChange(m)}
                    >
                      {m}×
                    </button>
                  ))}
                </div>
              </div>

              <div className="portion-inline-inputs">
                <div className="portion-inline-field">
                  <label htmlFor={`${baseId}-grams-input`}>
                    <span>{t('nutrition.gramsLabel')} (g)</span>
                  </label>
                  <input
                    id={`${baseId}-grams-input`}
                    type="number"
                    min="1"
                    max="20000"
                    step="1"
                    placeholder={String(Math.round(liveEstimate.grams || 100))}
                    value={customGrams}
                    aria-invalid={Boolean(formErrors.grams)}
                    aria-describedby={formErrors.grams ? `${baseId}-grams-err` : undefined}
                    onChange={(e) => handleGramsInputChange(e.target.value)}
                    onBlur={(e) => {
                      const err = validateGramsField(e.target.value);
                      if (err) setFormErrors((prev) => ({ ...prev, grams: err }));
                    }}
                  />
                  {formErrors.grams && (
                    <span id={`${baseId}-grams-err`} className="nutrition-field-error">
                      {formErrors.grams}
                    </span>
                  )}
                </div>

                <label className="portion-inline-field">
                  <span>{t('nutrition.timeLabel')}</span>
                  <input
                    type="time"
                    value={timeEaten}
                    onChange={(e) => setTimeEaten(e.target.value)}
                  />
                </label>
              </div>
            </div>

            {/* 4 ô hiển thị calo, protein, carbs và fat dự kiến */}
            <div className="preview-macros-grid">
              <div className="preview-macro-tile tile-cal">
                <span className="preview-tile-label">{t('nutrition.caloriesLabel')}</span>
                <span className="preview-tile-val">
                  {Math.round(effectiveMacros.calories)} <small>kcal</small>
                </span>
              </div>
              <div className="preview-macro-tile tile-protein">
                <span className="preview-tile-label">{t('nutrition.proteinLabel')}</span>
                <span className="preview-tile-val">
                  {round1(effectiveMacros.protein)} <small>g</small>
                </span>
              </div>
              <div className="preview-macro-tile tile-carbs">
                <span className="preview-tile-label">{t('nutrition.carbsLabel')}</span>
                <span className="preview-tile-val">
                  {round1(effectiveMacros.carbs)} <small>g</small>
                </span>
              </div>
              <div className="preview-macro-tile tile-fat">
                <span className="preview-tile-label">{t('nutrition.fatLabel')}</span>
                <span className="preview-tile-val">
                  {round1(effectiveMacros.fat)} <small>g</small>
                </span>
              </div>
            </div>

            {/* Thanh bật/tắt chỉnh tay macro và xem mức tác động tới mục tiêu ngày */}
            <div className="preview-adjust-bar">
              <button type="button" className="adjust-toggle-btn" onClick={handleToggleAdjust}>
                <SlidersHorizontal size={14} aria-hidden="true" />
                <span>{adjustOpen ? t('nutrition.hideAdjustBtn') : t('nutrition.adjustMacrosBtn')}</span>
              </button>

              <span className="impact-preview-text">
                <Flame size={13} aria-hidden="true" />
                {t('nutrition.impactPreview', {
                  next: projectedCalories.toLocaleString(),
                  target: targets.calories.toLocaleString(),
                  pct: projectedPct,
                })}
              </span>
            </div>

            {adjustOpen && manualMacros && (
              <div className="manual-macros-grid">
                <div className="manual-macro-field">
                  <label htmlFor={`${baseId}-cal-input`}>{t('nutrition.caloriesLabel')} (kcal)</label>
                  <input
                    id={`${baseId}-cal-input`}
                    type="number"
                    min="0"
                    step="0.5"
                    value={manualMacros.calories}
                    aria-invalid={Boolean(formErrors.calories)}
                    aria-describedby={formErrors.calories ? `${baseId}-cal-err` : undefined}
                    onChange={(e) => setManualMacros({ ...manualMacros, calories: e.target.value })}
                    onBlur={(e) => {
                      const err = validateNumericField('calories', e.target.value);
                      if (err) setFormErrors((prev) => ({ ...prev, calories: err }));
                    }}
                  />
                  {formErrors.calories && (
                    <span id={`${baseId}-cal-err`} className="nutrition-field-error">
                      {formErrors.calories}
                    </span>
                  )}
                </div>

                <div className="manual-macro-field">
                  <label htmlFor={`${baseId}-pro-input`}>{t('nutrition.proteinLabel')} (g)</label>
                  <input
                    id={`${baseId}-pro-input`}
                    type="number"
                    min="0"
                    step="0.1"
                    value={manualMacros.protein}
                    aria-invalid={Boolean(formErrors.protein)}
                    aria-describedby={formErrors.protein ? `${baseId}-pro-err` : undefined}
                    onChange={(e) => setManualMacros({ ...manualMacros, protein: e.target.value })}
                    onBlur={(e) => {
                      const err = validateNumericField('protein', e.target.value);
                      if (err) setFormErrors((prev) => ({ ...prev, protein: err }));
                    }}
                  />
                  {formErrors.protein && (
                    <span id={`${baseId}-pro-err`} className="nutrition-field-error">
                      {formErrors.protein}
                    </span>
                  )}
                </div>

                <div className="manual-macro-field">
                  <label htmlFor={`${baseId}-carb-input`}>{t('nutrition.carbsLabel')} (g)</label>
                  <input
                    id={`${baseId}-carb-input`}
                    type="number"
                    min="0"
                    step="0.1"
                    value={manualMacros.carbs}
                    aria-invalid={Boolean(formErrors.carbs)}
                    aria-describedby={formErrors.carbs ? `${baseId}-carb-err` : undefined}
                    onChange={(e) => setManualMacros({ ...manualMacros, carbs: e.target.value })}
                    onBlur={(e) => {
                      const err = validateNumericField('carbs', e.target.value);
                      if (err) setFormErrors((prev) => ({ ...prev, carbs: err }));
                    }}
                  />
                  {formErrors.carbs && (
                    <span id={`${baseId}-carb-err`} className="nutrition-field-error">
                      {formErrors.carbs}
                    </span>
                  )}
                </div>

                <div className="manual-macro-field">
                  <label htmlFor={`${baseId}-fat-input`}>{t('nutrition.fatLabel')} (g)</label>
                  <input
                    id={`${baseId}-fat-input`}
                    type="number"
                    min="0"
                    step="0.1"
                    value={manualMacros.fat}
                    aria-invalid={Boolean(formErrors.fat)}
                    aria-describedby={formErrors.fat ? `${baseId}-fat-err` : undefined}
                    onChange={(e) => setManualMacros({ ...manualMacros, fat: e.target.value })}
                    onBlur={(e) => {
                      const err = validateNumericField('fat', e.target.value);
                      if (err) setFormErrors((prev) => ({ ...prev, fat: err }));
                    }}
                  />
                  {formErrors.fat && (
                    <span id={`${baseId}-fat-err`} className="nutrition-field-error">
                      {formErrors.fat}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="food-logger-footer">
          <button
            type="submit"
            className="btn-nutrition-primary"
          >
            <Plus size={17} aria-hidden="true" />
            <span>{t('nutrition.logMealBtn')}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
