import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import Header from '../../components/layout/Header';
import MobileNav from '../../components/layout/MobileNav';
import {
  NutritionSummarySkeleton,
  NutritionTimelineSkeleton,
  NutritionTrendSkeleton,
} from '../../components/ui/skeleton/PageSkeletons';
import { getThemeStyles } from '../../config/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useAuthStore } from '../../store/useAuthStore';
import { useNutritionStore } from '../../store/useNutritionStore';
import { useThemeStore } from '../../store/useThemeStore';
import type {
  CreateMealPayload,
  DailyNutritionSummary,
  NutritionTargets,
  UpdateMealPayload,
} from '../../types/nutrition';
import DatePicker from '../../utils/DatePicker';
import { formatDateDisplay, getTodayIso, shiftDateStr } from '../../utils/dateUtils';
import {
  buildEmptyNutritionWeek,
  computeDailyMacroStatus,
  computeProfileMacroTargets,
} from '../../utils/nutritionEstimator';
import DailySummaryCard from './components/DailySummaryCard';
import FoodLoggerCard from './components/FoodLoggerCard';
import MacroTargetsModal from './components/MacroTargetsModal';
import MealTimelineCard from './components/MealTimelineCard';
import WeeklyCalorieTrendCard from './components/WeeklyCalorieTrendCard';
import './Nutrition.css';

/**
 * Trang Dinh dưỡng hiển thị tổng quan calo/macro, nhập bữa ăn, danh sách món đã ăn (đơn sắc)
 * và biểu đồ xu hướng 7 ngày, đồng bộ dữ liệu qua `useNutritionStore` + `sessionStorage`.
 * - Input: Không có.
 * - Output: Giao diện trang Dinh dưỡng kèm Skeleton khi tải ngày chưa có trong bộ nhớ tạm.
 */
export default function Nutrition() {
  const isDarkTheme = useThemeStore((state) => state.isDarkTheme);
  const user = useAuthStore((state) => state.user);
  const { t, language } = useLanguage();

  const selectedDate = useNutritionStore((s) => s.selectedDate);
  const setSelectedDate = useNutritionStore((s) => s.setSelectedDate);
  const dailyByDate = useNutritionStore((s) => s.dailyByDate);
  const weeklyHistoryByDate = useNutritionStore((s) => s.weeklyHistoryByDate);
  const storeTargets = useNutritionStore((s) => s.targets);
  const loadingDates = useNutritionStore((s) => s.loadingDates);
  const toast = useNutritionStore((s) => s.toast);
  const fetchDailyNutrition = useNutritionStore((s) => s.fetchDailyNutrition);
  const logMealOptimistic = useNutritionStore((s) => s.logMealOptimistic);
  const updateMealOptimistic = useNutritionStore((s) => s.updateMealOptimistic);
  const deleteMealOptimistic = useNutritionStore((s) => s.deleteMealOptimistic);
  const saveTargetsOptimistic = useNutritionStore((s) => s.saveTargetsOptimistic);
  const resetTargetsOptimistic = useNutritionStore((s) => s.resetTargetsOptimistic);

  const [targetsModalOpen, setTargetsModalOpen] = useState(false);

  const todayStr = getTodayIso();
  const fallbackTargets = useMemo(() => computeProfileMacroTargets(user), [user]);

  useEffect(() => {
    const hasCached = Boolean(useNutritionStore.getState().dailyByDate[selectedDate]);
    void fetchDailyNutrition(selectedDate, 7, { force: hasCached });
  }, [selectedDate, fetchDailyNutrition]);

  const cachedSummary = dailyByDate[selectedDate];
  const isLoadingSelectedDate = Boolean(loadingDates[selectedDate]) && !cachedSummary;

  const summary: DailyNutritionSummary = useMemo(() => {
    if (cachedSummary) return cachedSummary;
    return {
      date: selectedDate,
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      fiber: 0,
      mealCount: 0,
      targets: storeTargets ?? fallbackTargets,
      meals: [],
    };
  }, [cachedSummary, selectedDate, storeTargets, fallbackTargets]);

  const cachedWeekly = weeklyHistoryByDate[selectedDate];
  const weeklyHistory = useMemo(
    () => (cachedWeekly && cachedWeekly.length > 0 ? cachedWeekly : buildEmptyNutritionWeek(selectedDate)),
    [cachedWeekly, selectedDate]
  );

  const activeTargets: NutritionTargets = storeTargets || summary.targets || fallbackTargets;

  const macroStatus = useMemo(
    () => computeDailyMacroStatus(summary, activeTargets),
    [summary, activeTargets]
  );

  const selectedDateLabel = useMemo(() => {
    if (selectedDate === todayStr) {
      return `${t('nutrition.todayBtn')} · ${formatDateDisplay(selectedDate)}`;
    }
    const locale = language === 'vi' ? 'vi-VN' : 'en-US';
    const d = new Date(`${selectedDate}T00:00:00`);
    return new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(d);
  }, [selectedDate, todayStr, t, language]);

  const handleLogMeal = (payload: CreateMealPayload) => {
    logMealOptimistic(payload, {
      success: (name) => t('nutrition.toastLogged', { name }),
      error: t('nutrition.toastError'),
    });
  };

  const handleUpdateMeal = (mealId: number, payload: UpdateMealPayload) => {
    updateMealOptimistic(mealId, payload, selectedDate, {
      success: (name) => t('nutrition.toastUpdated', { name }),
      error: t('nutrition.toastError'),
    });
  };

  const handleDeleteMeal = (mealId: number) => {
    deleteMealOptimistic(mealId, selectedDate, {
      success: t('nutrition.toastDeleted'),
      error: t('nutrition.toastError'),
    });
  };

  const handleSaveTargets = (payload: {
    targetCalories: number;
    targetProtein: number;
    targetCarbs: number;
    targetFat: number;
  }) => {
    saveTargetsOptimistic(payload, {
      success: t('nutrition.toastTargetsSaved'),
      error: t('nutrition.toastError'),
    });
  };

  const handleResetTargets = () => {
    resetTargetsOptimistic({
      success: t('nutrition.toastTargetsReset'),
      error: t('nutrition.toastError'),
    });
  };

  const canGoNext = selectedDate < todayStr;

  return (
    <div
      className={`app-wrapper nutrition-app-wrapper ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
      style={getThemeStyles(isDarkTheme)}
    >
      <Header activeNav="nutrition" />

      {toast && (
        <div
          className={`nutrition-toast ${toast.type === 'error' ? 'toast-error' : 'toast-success'}`}
          role={toast.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {toast.type === 'error' ? (
            <AlertCircle size={18} aria-hidden="true" />
          ) : (
            <CheckCircle2 size={18} aria-hidden="true" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      <main className="nutrition-main-content">
        {/* Tiêu đề trang và thanh điều hướng ngày */}
        <div className="nutrition-top-header">
          <div className="nutrition-title-block">
            <h1 className="nutrition-page-title">
              <span>{t('nutrition.pageTitle')}</span>{' '}
              <span className="nutrition-title-accent">{t('nutrition.pageHighlight')}</span>
            </h1>
            <p className="nutrition-page-subtitle">{t('nutrition.pageSubtitle')}</p>
          </div>

          <div className="nutrition-toolbar">
            <div className="nutrition-date-nav">
              <button
                type="button"
                className="nutrition-nav-icon-btn"
                aria-label={t('nutrition.prevDay')}
                onClick={() => setSelectedDate(shiftDateStr(selectedDate, -1))}
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>

              <div className="nutrition-datepicker-wrap">
                <DatePicker
                  value={selectedDate}
                  onChange={(d) => setSelectedDate(d)}
                  max={todayStr}
                  ariaLabel={t('calendar.selectDate')}
                />
              </div>

              <button
                type="button"
                className="nutrition-nav-icon-btn"
                aria-label={t('nutrition.nextDay')}
                disabled={!canGoNext}
                onClick={() => canGoNext && setSelectedDate(shiftDateStr(selectedDate, 1))}
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>

              {selectedDate !== todayStr && (
                <button
                  type="button"
                  className="nutrition-today-pill"
                  onClick={() => setSelectedDate(todayStr)}
                >
                  {t('nutrition.todayBtn')}
                </button>
              )}
            </div>

            <button
              type="button"
              className="nutrition-targets-btn"
              onClick={() => setTargetsModalOpen(true)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span>{t('nutrition.targetsBtn')}</span>
            </button>
          </div>
        </div>

        {/* Bố cục lưới 2 cột */}
        <div className="nutrition-bento-grid">
          <div className="nutrition-col-primary">
            <FoodLoggerCard
              selectedDate={selectedDate}
              currentCalories={summary.calories}
              targets={activeTargets}
              onLogMeal={handleLogMeal}
            />

            {isLoadingSelectedDate ? (
              <NutritionTimelineSkeleton />
            ) : (
              <MealTimelineCard
                meals={summary.meals || []}
                onUpdateMeal={handleUpdateMeal}
                onDeleteMeal={handleDeleteMeal}
              />
            )}
          </div>

          <div className="nutrition-col-secondary">
            {isLoadingSelectedDate ? (
              <>
                <NutritionSummarySkeleton />
                <NutritionTrendSkeleton />
              </>
            ) : (
              <>
                <DailySummaryCard
                  summary={summary}
                  targets={activeTargets}
                  status={macroStatus.status}
                  proteinPct={macroStatus.proteinPct}
                  carbsPct={macroStatus.carbsPct}
                  fatPct={macroStatus.fatPct}
                  selectedDateLabel={selectedDateLabel}
                />

                <WeeklyCalorieTrendCard
                  targets={activeTargets}
                  weeklyHistory={weeklyHistory}
                  selectedDate={selectedDate}
                  onSelectDate={(d) => setSelectedDate(d)}
                />
              </>
            )}
          </div>
        </div>
      </main>

      <MacroTargetsModal
        isOpen={targetsModalOpen}
        targets={activeTargets}
        onClose={() => setTargetsModalOpen(false)}
        onSave={handleSaveTargets}
        onResetAuto={handleResetTargets}
      />

      <MobileNav activeNav="nutrition" />
    </div>
  );
}
