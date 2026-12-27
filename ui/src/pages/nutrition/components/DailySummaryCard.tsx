import { AlertTriangle, CheckCircle2, Flame, Leaf, Target, Utensils } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useLanguage } from '../../../context/LanguageContext';
import type { DailyNutritionSummary, NutritionTargets } from '../../../types/nutrition';
import type { DailyGoalStatus } from '../../../utils/nutritionEstimator';
import './DailySummaryCard.css';

interface DailySummaryCardProps {
  summary: DailyNutritionSummary;
  targets: NutritionTargets;
  status: DailyGoalStatus;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
  selectedDateLabel: string;
}

interface MacroSliceDatum {
  name: string;
  kcal: number;
  grams: number;
  pct: number;
  color: string;
}

/**
 * Khung chú thích hiển thị khối lượng (g), calo và tỷ lệ phần trăm của từng nhóm macro trên biểu đồ tròn.
 * - Input: Trạng thái active và dữ liệu lát cắt biểu đồ từ Recharts.
 * - Output: Giao diện chú thích chi tiết cho nhóm macro hoặc null nếu chưa có dữ liệu.
 */
function MacroSplitTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: MacroSliceDatum }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  if (item.kcal <= 0) return null;
  return (
    <div className="nutrition-chart-tooltip">
      <div className="nutrition-tooltip-title">{item.name}</div>
      <div className="nutrition-tooltip-val">
        {Math.round(item.grams)}g · {Math.round(item.kcal)} kcal ({item.pct}%)
      </div>
    </div>
  );
}

/**
 * Thẻ tóm tắt dinh dưỡng trong ngày gồm vòng tròn tiến độ calo, 3 thanh macro và biểu đồ tỷ lệ năng lượng.
 * - Input: Props chính gồm tổng hợp ngày, mục tiêu, trạng thái, tỷ lệ % macro và nhãn ngày đang chọn.
 * - Output: Giao diện tổng quan lượng calo đã nạp, phần còn lại và phân bố protein/carbs/fat.
 */
export default function DailySummaryCard({
  summary,
  targets,
  status,
  proteinPct,
  carbsPct,
  fatPct,
  selectedDateLabel,
}: DailySummaryCardProps) {
  const { t } = useLanguage();

  const consumedCal = Math.round(summary.calories || 0);
  const targetCal = Math.max(1, Math.round(targets.calories || 2200));
  const remainingCal = targetCal - consumedCal;
  const rawPct = Math.round((consumedCal / targetCal) * 100);
  const ringPct = Math.min(100, Math.max(0, (consumedCal / targetCal) * 100));

  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ringPct / 100);

  const ringStroke =
    status === 'onTrack'
      ? 'var(--accent-emerald)'
      : status === 'surplus'
        ? 'var(--accent-amber)'
        : 'var(--primary)';

  const statusMeta: Record<DailyGoalStatus, { label: string; cls: string; icon: typeof CheckCircle2 }> = {
    onTrack: { label: t('nutrition.statusOnTrack'), cls: 'status-ontrack', icon: CheckCircle2 },
    nearTarget: { label: t('nutrition.statusNearTarget'), cls: 'status-near', icon: Target },
    underTarget: { label: t('nutrition.statusUnderTarget'), cls: 'status-under', icon: Utensils },
    surplus: { label: t('nutrition.statusSurplus'), cls: 'status-surplus', icon: AlertTriangle },
  };
  const StatusIcon = statusMeta[status].icon;

  const macroCards = [
    {
      id: 'protein',
      label: t('nutrition.proteinLabel'),
      current: Math.round(summary.protein || 0),
      target: Math.max(1, targets.protein),
      dotCls: 'dot-protein',
      barCls: 'bar-protein',
    },
    {
      id: 'carbs',
      label: t('nutrition.carbsLabel'),
      current: Math.round(summary.carbs || 0),
      target: Math.max(1, targets.carbs),
      dotCls: 'dot-carbs',
      barCls: 'bar-carbs',
    },
    {
      id: 'fat',
      label: t('nutrition.fatLabel'),
      current: Math.round(summary.fat || 0),
      target: Math.max(1, targets.fat),
      dotCls: 'dot-fat',
      barCls: 'bar-fat',
    },
  ];

  const donutData: MacroSliceDatum[] = [
    {
      name: t('nutrition.proteinLabel'),
      kcal: Math.max(0, (summary.protein || 0) * 4),
      grams: summary.protein || 0,
      pct: proteinPct,
      color: 'var(--accent-emerald)',
    },
    {
      name: t('nutrition.carbsLabel'),
      kcal: Math.max(0, (summary.carbs || 0) * 4),
      grams: summary.carbs || 0,
      pct: carbsPct,
      color: 'var(--primary)',
    },
    {
      name: t('nutrition.fatLabel'),
      kcal: Math.max(0, (summary.fat || 0) * 9),
      grams: summary.fat || 0,
      pct: fatPct,
      color: 'var(--accent-amber)',
    },
  ];

  const hasMacroEnergy = donutData.some((d) => d.kcal > 0);
  const chartSlices = hasMacroEnergy
    ? donutData
    : [{ name: 'Empty', kcal: 1, grams: 0, pct: 0, color: 'var(--track-bg)' }];

  return (
    <section className="nutrition-card-panel daily-summary-card" aria-labelledby="daily-summary-heading">
      <div className="daily-summary-header">
        <div>
          <h2 id="daily-summary-heading" className="nutrition-panel-title">
            {t('nutrition.summaryTitle')}
          </h2>
          <p className="nutrition-panel-subtitle">
            {selectedDateLabel} · {t('nutrition.summaryTargetSub', { val: targetCal.toLocaleString() })}
          </p>
        </div>

        <span className={`summary-status-pill ${statusMeta[status].cls}`}>
          <StatusIcon size={14} aria-hidden="true" />
          <span>{statusMeta[status].label}</span>
        </span>
      </div>

      {/* Vòng tròn tiến độ và tổng calo trong ngày */}
      <div className="summary-hero-row">
        <div className="calorie-ring-wrap" aria-label={`${consumedCal} / ${targetCal} kcal (${rawPct}%)`}>
          <svg viewBox="0 0 124 124" className="calorie-ring-svg" aria-hidden="true">
            <circle
              cx="62"
              cy="62"
              r={radius}
              fill="none"
              stroke="var(--track-bg)"
              strokeWidth="10"
            />
            <circle
              cx="62"
              cy="62"
              r={radius}
              fill="none"
              stroke={ringStroke}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 62 62)"
              className="calorie-ring-progress"
            />
          </svg>
          <div className="calorie-ring-center">
            <span className="calorie-ring-pct">{rawPct}%</span>
            <span className="calorie-ring-sub">kcal</span>
          </div>
        </div>

        <div className="summary-hero-stats">
          <div className="summary-kcal-line">
            <span className="summary-kcal-main">{consumedCal.toLocaleString()}</span>
            <span className="summary-kcal-target">/ {targetCal.toLocaleString()} kcal</span>
          </div>

          <div className={`summary-remaining-pill ${remainingCal < 0 ? 'pill-over' : ''}`}>
            <Flame size={13} aria-hidden="true" />
            <span>
              {remainingCal >= 0
                ? t('nutrition.kcalRemaining', { val: remainingCal.toLocaleString() })
                : t('nutrition.kcalOver', { val: Math.abs(remainingCal).toLocaleString() })}
            </span>
          </div>

          <div className="summary-meta-badges">
            <span className="summary-meta-chip">
              <Utensils size={13} aria-hidden="true" />
              {t('nutrition.mealsCountLabel', { val: summary.mealCount || 0 })}
            </span>
            <span className="summary-meta-chip">
              <Leaf size={13} aria-hidden="true" />
              {t('nutrition.fiberTotalLabel', { val: Math.round(summary.fiber || 0) })}
            </span>
          </div>
        </div>
      </div>

      {/* 3 thẻ tiến độ Protein, Carbs và Fat */}
      <div className="summary-macros-grid">
        {macroCards.map((m) => {
          const pct = Math.min(100, Math.round((m.current / m.target) * 100));
          const left = m.target - m.current;
          const isOver = left < 0;
          return (
            <div key={m.id} className="summary-macro-well">
              <div className="summary-macro-head">
                <span className="summary-macro-label-group">
                  <span className={`summary-macro-dot ${m.dotCls}`} aria-hidden="true" />
                  <span>{m.label}</span>
                </span>
                <span className="summary-macro-goal">/{m.target}g</span>
              </div>

              <div className="summary-macro-value">
                <span>{m.current}</span>
                <small>g</small>
              </div>

              <div className="summary-macro-track" aria-hidden="true">
                <div
                  className={`summary-macro-fill ${m.barCls} ${isOver ? 'bar-over' : ''}`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <span className={`summary-macro-left ${isOver ? 'text-over' : ''}`}>
                {isOver
                  ? t('nutrition.macroOver', { val: Math.abs(left) })
                  : t('nutrition.macroLeft', { val: left })}
              </span>
            </div>
          );
        })}
      </div>

      {/* Biểu đồ tròn tỷ lệ năng lượng macro và danh sách chú thích dễ đọc */}
      <div className="macro-split-section">
        <div className="macro-split-header">
          <h3 className="macro-split-title">{t('nutrition.macroSplitTitle')}</h3>
        </div>

        <div className="macro-split-body">
          <div className="macro-donut-box">
            <ResponsiveContainer width="100%" height={128}>
              <PieChart>
                <Pie
                  data={chartSlices}
                  dataKey="kcal"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={36}
                  outerRadius={54}
                  paddingAngle={hasMacroEnergy ? 3 : 0}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {chartSlices.map((entry, idx) => (
                    <Cell key={`${entry.name}-${idx}`} fill={entry.color} />
                  ))}
                </Pie>
                {hasMacroEnergy && <Tooltip content={<MacroSplitTooltip />} />}
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="macro-split-legend">
            {hasMacroEnergy ? (
              donutData.map((item) => (
                <div key={item.name} className="macro-legend-row">
                  <span className="macro-legend-left">
                    <span
                      className="macro-legend-swatch"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="macro-legend-name">{item.name}</span>
                  </span>
                  <span className="macro-legend-stats">
                    {Math.round(item.grams)}g · {item.pct}%
                  </span>
                </div>
              ))
            ) : (
              <p className="macro-split-empty">{t('nutrition.macroSplitEmpty')}</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
