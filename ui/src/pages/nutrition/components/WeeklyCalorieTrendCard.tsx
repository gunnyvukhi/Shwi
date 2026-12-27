import { BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '../../../context/LanguageContext';
import type { NutritionTargets, WeeklyNutritionPoint } from '../../../types/nutrition';
import { formatShortDay } from '../../../utils/dateUtils';
import './WeeklyCalorieTrendCard.css';

interface WeeklyCalorieTrendCardProps {
  targets: NutritionTargets;
  weeklyHistory: WeeklyNutritionPoint[];
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
}

interface TrendChartDatum extends WeeklyNutritionPoint {
  shortDay: string;
  displayDate: string;
}

/**
 * Khung chú thích hiển thị calo và macro khi di chuột vào từng cột ngày trên biểu đồ 7 ngày.
 * - Input: Trạng thái active và dữ liệu điểm biểu đồ từ Recharts.
 * - Output: Giao diện chú thích của ngày tương ứng hoặc null khi không có dữ liệu.
 */
function CustomTrendTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: TrendChartDatum }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0].payload;
  return (
    <div className="nutrition-chart-tooltip">
      <div className="nutrition-tooltip-title">{d.displayDate}</div>
      <div className="nutrition-tooltip-val">
        <strong>{Math.round(d.calories)} kcal</strong>
      </div>
      <div className="nutrition-tooltip-val">
        P: {Math.round(d.protein)}g · C: {Math.round(d.carbs)}g · F: {Math.round(d.fat)}g
      </div>
    </div>
  );
}

/**
 * Hiển thị biểu đồ xu hướng calo 7 ngày gần nhất kèm thanh chọn nhanh ngày bằng nút bấm.
 * - Input: Props gồm mục tiêu dinh dưỡng, lịch sử 7 ngày, ngày đang chọn và hàm chọn ngày.
 * - Output: Giao diện biểu đồ cột 7 ngày bấm chọn được.
 */
export default function WeeklyCalorieTrendCard({
  targets,
  weeklyHistory,
  selectedDate,
  onSelectDate,
}: WeeklyCalorieTrendCardProps) {
  const { t, language } = useLanguage();
  const locale = language === 'vi' ? 'vi-VN' : 'en-US';

  const chartData: TrendChartDatum[] = weeklyHistory.map((pt) => {
    const labels = formatShortDay(pt.date, locale);
    return {
      ...pt,
      shortDay: labels.shortDay,
      displayDate: labels.displayDate,
    };
  });

  const getBarColor = (pt: TrendChartDatum): string => {
    if (pt.date === selectedDate) return 'var(--primary)';
    if (pt.calories <= 0) return 'var(--chart-bar-inactive)';
    if (pt.calories > targets.calories * 1.08) return 'var(--accent-amber)';
    if (pt.calories >= targets.calories * 0.85) return 'var(--accent-emerald)';
    return 'var(--chart-bar-inactive)';
  };

  return (
    <section className="nutrition-card-panel trend-card" aria-labelledby="weekly-trend-heading">
      <div className="trend-header">
        <div>
          <div className="trend-title-group">
            <BarChart3 size={18} className="trend-icon" aria-hidden="true" />
            <h2 id="weekly-trend-heading" className="nutrition-panel-title">
              {t('nutrition.trendTitle')}
            </h2>
          </div>
          <p className="nutrition-panel-subtitle">{t('nutrition.trendSubtitle')}</p>
        </div>
        <span className="trend-goal-chip">
          {t('nutrition.trendTargetLine', { val: targets.calories.toLocaleString() })}
        </span>
      </div>

      <div className="trend-chart-wrap">
        <ResponsiveContainer width="100%" height={205}>
          <BarChart data={chartData} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="shortDay"
              stroke="var(--chart-axis)"
              tick={{ fill: 'var(--chart-axis)', fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              stroke="var(--chart-axis)"
              tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--chart-cursor-fill)' }}
              content={<CustomTrendTooltip />}
            />
            <ReferenceLine
              y={targets.calories}
              stroke="var(--primary)"
              strokeDasharray="4 4"
              strokeWidth={1.5}
            />
            <Bar
              dataKey="calories"
              radius={[6, 6, 0, 0]}
              maxBarSize={34}
              isAnimationActive={false}
              onClick={(barData) => {
                const payload = barData?.payload as TrendChartDatum | undefined;
                if (payload?.date) {
                  onSelectDate(payload.date);
                }
              }}
            >
              {chartData.map((entry) => (
                <Cell
                  key={entry.date}
                  fill={getBarColor(entry)}
                  style={{ cursor: 'pointer' }}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="trend-day-pills">
        {chartData.map((d) => {
          const active = d.date === selectedDate;
          return (
            <button
              key={d.date}
              type="button"
              className={`trend-day-pill ${active ? 'active' : ''}`}
              aria-pressed={active}
              onClick={() => onSelectDate(d.date)}
            >
              <span className="trend-pill-day">{d.shortDay}</span>
              <span className="trend-pill-kcal">
                {d.calories > 0 ? Math.round(d.calories) : '—'}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
