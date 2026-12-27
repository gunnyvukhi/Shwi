/**
 * ============================================================================
 * Bộ ước tính dinh dưỡng cục bộ, tìm kiếm món ăn & tính mục tiêu Macro
 * ============================================================================
 *
 * File này làm gì:
 * - Chuẩn hóa tên món ăn (hỗ trợ tiếng Việt có/không dấu & tiếng Anh) và tìm kiếm trong danh mục cục bộ.
 * - Ước tính nhanh lượng calo, protein, carbs, fat, fiber từ câu mô tả bữa ăn tự do.
 * - Tính mục tiêu calo/macro hằng ngày theo hồ sơ cá nhân, gợi ý loại bữa theo giờ,
 *   tạo tóm tắt đánh giá/lời khuyên dinh dưỡng trong ngày và tạo dữ liệu biểu đồ 7 ngày rỗng.
 *
 * Đầu vào (Input):
 * - Chuỗi tên món ăn hoặc mô tả bữa ăn tự do (VD: `'2 quả trứng + 150g ức gà'`), kèm `grams`/`servings` tùy chọn.
 * - Giờ trong ngày (`hour`), đối tượng `User`, tổng macro đã ăn trong ngày, mục tiêu `NutritionTargets`,
 *   hàm dịch `t`, và ngày kết thúc `endDate` (`YYYY-MM-DD`).
 *
 * Đầu ra (Output):
 * - Chuỗi tên món ăn đã chuẩn hóa, danh sách món khớp (`FoodCatalogItem[]`).
 * - Kết quả ước tính dinh dưỡng (`MacroEstimateResult` gồm tổng calo/macro và chi tiết từng món `items`).
 * - Loại bữa mặc định (`MealType`), mục tiêu ngày (`NutritionTargets`),
 *   nhận xét tư vấn trong ngày (`DailyCoachingSummary`), hoặc mảng 7 điểm biểu đồ rỗng (`WeeklyNutritionPoint[]`).
 *
 * Các hàm chính:
 * - `normalizeFoodText`: Chuẩn hóa chuỗi món ăn về chữ thường không dấu để so khớp nhanh.
 * - `searchLocalFoods`: Tìm kiếm và xếp hạng món ăn trong `FOODS_CATALOG`.
 * - `estimateFoodLocally`: Phân tích số lượng/đơn vị/món ghép và ước tính calo + macro cục bộ.
 * - `getDefaultMealTypeByHour`: Gợi ý loại bữa (`breakfast` / `lunch` / `snack` / `dinner`) theo giờ.
 * - `computeProfileMacroTargets`: Tính mục tiêu calo/macro tự động (Mifflin-St Jeor) hoặc ưu tiên mục tiêu tùy chỉnh.
 * - `buildDailyCoachingSummary`: Tạo tỷ lệ hoàn thành mục tiêu, % macro và thông điệp tư vấn hằng ngày.
 * - `buildEmptyNutritionWeek`: Tạo mảng 7 ngày liên tiếp với giá trị dinh dưỡng bằng 0.
 * ============================================================================
 */

import { FOODS_CATALOG } from '../data/foodsData';
import type {
  EstimateBreakdownItem,
  FoodCatalogItem,
  MacroEstimateResult,
  MealType,
  NutritionTargets,
  WeeklyNutritionPoint,
} from '../types/nutrition';
import type { User } from '../types/user';
import { shiftDateStr } from './dateUtils';
import { round1 } from './numberUtils';
import { computeBmr } from './bodyMetricsCalculator';

const WEIGHT_UNIT_TO_GRAMS: Record<string, number> = {
  kg: 1000,
  g: 1,
  gr: 1,
  gram: 1,
  grams: 1,
  lang: 100,
};

const VOLUME_UNIT_TO_ML: Record<string, number> = {
  l: 1000,
  lit: 1000,
  ml: 1,
};

const SERVING_WORDS = [
  'servings', 'serving', 'pieces', 'piece', 'slices', 'slice', 'scoops', 'scoop',
  'bowls', 'bowl', 'cups', 'cup', 'eggs', 'egg',
  'muong', 'mieng', 'cuon', 'phan', 'suat', 'bich', 'chao', 'trai', 'chen',
  'qua', 'dia', 'hop', 'chai', 'goi', 'thanh', 'cay', 'goc', 'met', 'lat',
  'bat', 'coc', 'lon', 'cai', 'to', 'ly', 'cu', 'o', 'x',
];

const COMPOSITE_SPLIT_RE = /\s*(?:\+|,|;|\bvà\b|\bva\b|\bvới\b|\bvoi\b|\band\b)\s*/i;
const MODIFIER_PHRASES_RE = /\b(khong duong|it duong|nhieu duong|unsweetened|zero sugar|less sugar|no sugar|chien|ran|fried)\b/g;
const WEIGHT_RE = /\b(\d+(?:[.,]\d+)?)\s*(kg|grams|gram|gr|g|lang)\b/;
const VOLUME_RE = /\b(\d+(?:[.,]\d+)?)\s*(ml|lit|l)\b/;
const SERVING_RE = new RegExp(`\\b(nua|half|\\d+(?:[.,]\\d+)?)\\s*(${SERVING_WORDS.join('|')})\\b`);
const LEADING_NUM_RE = /^(\d+(?:[.,]\d+)?)\s+(?=[a-z])/;

/**
 * Chuẩn hóa chuỗi tên món ăn về chữ thường không dấu để so khớp nhanh.
 * - Input: `text` (chuỗi tên hoặc mô tả món ăn gốc).
 * - Output: Chuỗi chữ thường không dấu đã bỏ ký tự thừa và khoảng trắng dư.
 */
export function normalizeFoodText(text: string): string {
  if (!text) return '';
  return String(text)
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s.,/+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chấm điểm mức độ khớp giữa từ khóa tìm kiếm đã chuẩn hóa và một món trong danh mục.
 * - Input: `normQuery` (chuỗi tìm kiếm chuẩn hóa), `queryTokens` (tập từ khóa tách ra), `food` (món cần chấm điểm).
 * - Output: Điểm khớp dạng số (càng cao càng khớp, 0 nếu không khớp).
 */
function scoreFoodEntry(normQuery: string, queryTokens: Set<string>, food: FoodCatalogItem): number {
  if (!normQuery) return 0;

  const candidates = [
    normalizeFoodText(food.nameVi),
    normalizeFoodText(food.nameEn),
    ...(food.aliases || []).map((a) => normalizeFoodText(a)),
  ].filter(Boolean);

  let best = 0;
  candidates.forEach((cand, idx) => {
    const isPrimary = idx < 2;
    let score = 0;
    if (normQuery === cand) {
      score = isPrimary ? 120 : 112;
    } else if (cand.startsWith(normQuery)) {
      score = isPrimary ? 100 : 92;
    } else if (normQuery.includes(cand)) {
      score = isPrimary ? 86 : 80;
    } else if (cand.includes(normQuery) && cand.length >= 4) {
      score = isPrimary ? 72 : 68;
    } else if (queryTokens.size > 0) {
      const candTokens = new Set(cand.split(' '));
      let overlap = 0;
      queryTokens.forEach((tok) => {
        if (candTokens.has(tok)) overlap += 1;
      });
      if (overlap > 0) {
        const ratioQ = overlap / queryTokens.size;
        const ratioC = overlap / candTokens.size;
        score = Math.round(45 * ratioQ + 25 * ratioC);
        if (overlap === queryTokens.size) {
          score += 18;
        }
      }
    }
    if (score > best) best = score;
  });

  return best;
}

/**
 * Tìm kiếm và xếp hạng các món ăn phù hợp trong danh mục cục bộ.
 * - Input: `query` (từ khóa hoặc mô tả món ăn), `limit` (số kết quả tối đa, mặc định `10`).
 * - Output: Mảng `FoodCatalogItem[]` sắp xếp theo độ khớp giảm dần.
 */
export function searchLocalFoods(query: string, limit = 10): FoodCatalogItem[] {
  const safeLimit = Math.max(1, Math.min(50, limit));
  const normQ = normalizeFoodText(query);
  if (!normQ) {
    return FOODS_CATALOG.slice(0, safeLimit);
  }

  const parsed = extractQuantityAndCleanQuery(normQ);
  const searchQ = parsed.cleanQuery || normQ;
  const qTokens = new Set(searchQ.split(' ').filter(Boolean));
  const baseQ = searchQ.replace(MODIFIER_PHRASES_RE, ' ').replace(/\s+/g, ' ').trim();
  const baseTokens = new Set(baseQ.split(' ').filter(Boolean));

  const scored: Array<{ score: number; food: FoodCatalogItem }> = [];
  for (const food of FOODS_CATALOG) {
    let score = scoreFoodEntry(searchQ, qTokens, food);
    if (baseQ && baseQ !== searchQ) {
      const baseScore = scoreFoodEntry(baseQ, baseTokens, food);
      if (baseScore >= 50) {
        score = Math.max(score, baseScore - 2);
      }
    }
    if (score > 0) {
      scored.push({ score, food });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.food.nameVi.length - b.food.nameVi.length);
  return scored.slice(0, safeLimit).map((item) => item.food);
}

/**
 * Đọc giá trị số lượng từ chuỗi số hoặc từ khóa nửa phần (`nua`, `half`).
 * - Input: `raw` (chuỗi số lượng thô tách được từ câu mô tả).
 * - Output: Giá trị số dương hợp lệ (mặc định `1` nếu không đọc được).
 */
function parseNumericToken(raw: string): number {
  if (raw === 'nua' || raw === 'half') return 0.5;
  const parsed = parseFloat(raw.replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

/**
 * Tách thông tin khối lượng, thể tích hoặc số phần ăn khỏi chuỗi mô tả món.
 * - Input: `normText` (chuỗi mô tả món ăn đã chuẩn hóa).
 * - Output: Đối tượng gồm tên món đã làm sạch (`cleanQuery`) và các giá trị định lượng tách được.
 */
function extractQuantityAndCleanQuery(normText: string): {
  cleanQuery: string;
  gramsAmount: number | null;
  volumeMl: number | null;
  servingsCount: number | null;
  explicitUnitLabel: string | null;
} {
  let cleaned = normText;
  let gramsAmount: number | null = null;
  let volumeMl: number | null = null;
  let servingsCount: number | null = null;
  let explicitUnitLabel: string | null = null;

  const mWeight = WEIGHT_RE.exec(cleaned);
  if (mWeight) {
    const val = parseNumericToken(mWeight[1]);
    const unit = mWeight[2];
    gramsAmount = Math.max(1, val * (WEIGHT_UNIT_TO_GRAMS[unit] || 1));
    explicitUnitLabel = unit === 'kg' ? `${val}kg` : `${Math.round(gramsAmount)}g`;
    cleaned = `${cleaned.slice(0, mWeight.index)} ${cleaned.slice(mWeight.index + mWeight[0].length)}`.trim();
  }

  if (gramsAmount === null) {
    const mVol = VOLUME_RE.exec(cleaned);
    if (mVol) {
      const val = parseNumericToken(mVol[1]);
      const unit = mVol[2];
      volumeMl = Math.max(1, val * (VOLUME_UNIT_TO_ML[unit] || 1));
      explicitUnitLabel = `${Math.round(volumeMl)}ml`;
      cleaned = `${cleaned.slice(0, mVol.index)} ${cleaned.slice(mVol.index + mVol[0].length)}`.trim();
    }
  }

  if (gramsAmount === null && volumeMl === null) {
    const mServ = SERVING_RE.exec(cleaned);
    if (mServ) {
      const val = parseNumericToken(mServ[1]);
      const unit = mServ[2];
      servingsCount = Math.max(0.25, val);
      explicitUnitLabel = `${val} ${unit}`.trim();
      cleaned = `${cleaned.slice(0, mServ.index)} ${cleaned.slice(mServ.index + mServ[0].length)}`.trim();
    } else {
      const mLead = LEADING_NUM_RE.exec(cleaned);
      if (mLead) {
        const val = parseNumericToken(mLead[1]);
        servingsCount = Math.max(0.25, val);
        explicitUnitLabel = `${val}x`;
        cleaned = cleaned.slice(mLead[0].length).trim();
      }
    }
  }

  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  return {
    cleanQuery: cleaned || normText,
    gramsAmount,
    volumeMl,
    servingsCount,
    explicitUnitLabel,
  };
}

/**
 * Ước tính dinh dưỡng theo nhóm món phổ biến khi không tìm thấy món khớp trong danh mục.
 * - Input: `cleanQuery` (tên món ăn đã làm sạch và bỏ đơn vị định lượng).
 * - Output: Khối lượng mặc định (`grams`) và các chỉ số calo, protein, carbs, fat, fiber ước tính.
 */
function heuristicEstimate(cleanQuery: string): {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  grams: number;
} {
  const tokens = new Set(cleanQuery.split(' '));
  const hasAny = (words: string[]) => words.some((w) => cleanQuery.includes(w) || tokens.has(w));

  if (hasAny(['uc ga', 'chicken', 'ga', 'thit bo', 'beef', 'thit heo', 'pork', 'vit', 'duck', 'suon'])) {
    return { calories: 210, protein: 26, carbs: 2, fat: 10.5, fiber: 0, grams: 120 };
  }
  if (hasAny(['ca', 'fish', 'tom', 'shrimp', 'muc', 'squid', 'hai san', 'seafood', 'cua', 'crab'])) {
    return { calories: 160, protein: 22, carbs: 2, fat: 6.5, fiber: 0, grams: 120 };
  }
  if (hasAny(['trung', 'egg', 'omelet'])) {
    return { calories: 155, protein: 12.5, carbs: 1.5, fat: 11, fiber: 0, grams: 100 };
  }
  if (hasAny(['com', 'rice', 'xoi', 'chao', 'sticky'])) {
    return { calories: 320, protein: 10, carbs: 56, fat: 5.5, fiber: 1.8, grams: 220 };
  }
  if (hasAny(['pho', 'bun', 'mi', 'noodle', 'pasta', 'hu tieu', 'banh canh', 'mien'])) {
    return { calories: 420, protein: 20, carbs: 56, fat: 12, fiber: 2.2, grams: 400 };
  }
  if (hasAny(['banh mi', 'sandwich', 'burger', 'toast', 'bread', 'pizza'])) {
    return { calories: 410, protein: 17, carbs: 48, fat: 16, fiber: 2.5, grams: 190 };
  }
  if (hasAny(['salad', 'rau', 'soup', 'canh', 'luoc', 'vegetable'])) {
    return { calories: 115, protein: 5, carbs: 14, fat: 4, fiber: 4, grams: 200 };
  }
  if (hasAny(['trai cay', 'fruit', 'chuoi', 'tao', 'cam', 'xoai', 'dua', 'oi', 'nho'])) {
    return { calories: 90, protein: 1.2, carbs: 22, fat: 0.4, fiber: 3, grams: 150 };
  }
  if (hasAny(['tra sua', 'milk tea', 'sinh to', 'smoothie', 'che', 'kem', 'cake', 'banh ngot'])) {
    return { calories: 340, protein: 5, carbs: 54, fat: 11.5, fiber: 1, grams: 320 };
  }
  if (hasAny(['ca phe', 'cafe', 'coffee', 'latte', 'tra', 'tea', 'nuoc'])) {
    return { calories: 120, protein: 2.5, carbs: 19, fat: 3.5, fiber: 0, grams: 250 };
  }
  if (hasAny(['hat', 'nut', 'almond', 'peanut', 'bo', 'oil', 'dau'])) {
    return { calories: 185, protein: 6, carbs: 6.5, fat: 16, fiber: 2.8, grams: 35 };
  }
  return { calories: 320, protein: 16, carbs: 38, fat: 11, fiber: 2.5, grams: 220 };
}

/**
 * Điều chỉnh calo, chất béo và tinh bột theo từ khóa chế biến hoặc lượng đường (chiên, ít đường, không đường).
 * - Input: `macros` (chỉ số dinh dưỡng ban đầu), `normSegment` (đoạn mô tả đã chuẩn hóa), `matchedNameNorm` (tên món khớp chuẩn hóa), `scale` (hệ số khẩu phần).
 * - Output: Chỉ số calo và macro sau khi điều chỉnh và làm tròn 1 chữ số thập phân.
 */
function applyModifiers(
  macros: { calories: number; protein: number; carbs: number; fat: number; fiber: number },
  normSegment: string,
  matchedNameNorm: string,
  scale: number
) {
  const { protein, fiber } = macros;
  let { calories, carbs, fat } = macros;

  const isFriedQuery = ['chien', 'ran', 'fried', 'xao'].some((k) => normSegment.includes(k));
  const isFriedBase = ['chien', 'ran', 'fried', 'xao'].some((k) => matchedNameNorm.includes(k));
  if (isFriedQuery && !isFriedBase) {
    const addedFat = round1(6 * scale);
    fat += addedFat;
    calories += round1(addedFat * 9);
  }

  if (
    normSegment.includes('khong duong') ||
    normSegment.includes('unsweetened') ||
    normSegment.includes('zero sugar')
  ) {
    if (!matchedNameNorm.includes('khong duong') && !matchedNameNorm.includes('unsweetened') && carbs > 2) {
      const reduced = round1(carbs * 0.65);
      carbs = Math.max(0, round1(carbs - reduced));
      calories = Math.max(0, round1(calories - reduced * 4));
    }
  } else if (normSegment.includes('it duong') || normSegment.includes('less sugar')) {
    if (carbs > 4) {
      const reduced = round1(carbs * 0.35);
      carbs = Math.max(0, round1(carbs - reduced));
      calories = Math.max(0, round1(calories - reduced * 4));
    }
  }

  return {
    calories: round1(calories),
    protein: round1(protein),
    carbs: round1(carbs),
    fat: round1(fat),
    fiber: round1(fiber),
  };
}

/**
 * Ước tính dinh dưỡng cho một món đơn lẻ bằng cách so khớp danh mục hoặc suy đoán theo nhóm món.
 * - Input: `segment` (chuỗi mô tả một món ăn), `opts` (khối lượng `grams` hoặc số phần `servings` tùy chọn).
 * - Output: Chi tiết ước tính dinh dưỡng (`EstimateBreakdownItem`) kèm mức độ tin cậy.
 */
function estimateSingleSegment(
  segment: string,
  opts?: { grams?: number; servings?: number }
): EstimateBreakdownItem {
  const rawSeg = segment.trim();
  const normSeg = normalizeFoodText(rawSeg);
  const parsed = extractQuantityAndCleanQuery(normSeg);
  const cleanQ = parsed.cleanQuery;
  const qTokens = new Set(cleanQ.split(' ').filter(Boolean));
  const baseQ = cleanQ.replace(MODIFIER_PHRASES_RE, ' ').replace(/\s+/g, ' ').trim();
  const baseTokens = new Set(baseQ.split(' ').filter(Boolean));

  let bestFood: FoodCatalogItem | null = null;
  let bestScore = 0;
  for (const food of FOODS_CATALOG) {
    let score = scoreFoodEntry(cleanQ, qTokens, food);
    if (baseQ && baseQ !== cleanQ) {
      const baseScore = scoreFoodEntry(baseQ, baseTokens, food);
      if (baseScore >= 50) {
        score = Math.max(score, baseScore - 2);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestFood = food;
    }
  }

  const overrideGrams = opts?.grams && opts.grams > 0 ? opts.grams : undefined;
  const overrideServings = opts?.servings && opts.servings > 0 ? opts.servings : undefined;

  if (bestFood && bestScore >= 50) {
    const baseGrams = bestFood.gramsPerServing || 100;
    let scale = 1;
    let actualGrams = baseGrams;
    let servingDesc = bestFood.servingLabelVi || `${Math.round(baseGrams)}g`;

    if (overrideGrams) {
      scale = overrideGrams / baseGrams;
      actualGrams = overrideGrams;
      const isLiquid = bestFood.servingLabelEn.toLowerCase().includes('ml');
      servingDesc = `${Math.round(actualGrams)}${isLiquid ? 'ml' : 'g'}`;
    } else if (overrideServings) {
      scale = overrideServings;
      actualGrams = baseGrams * scale;
      servingDesc = `${overrideServings} x ${bestFood.servingLabelVi}`;
    } else if (parsed.gramsAmount !== null) {
      scale = parsed.gramsAmount / baseGrams;
      actualGrams = parsed.gramsAmount;
      servingDesc = parsed.explicitUnitLabel || `${Math.round(actualGrams)}g`;
    } else if (parsed.volumeMl !== null) {
      scale = parsed.volumeMl / baseGrams;
      actualGrams = parsed.volumeMl;
      servingDesc = parsed.explicitUnitLabel || `${Math.round(actualGrams)}ml`;
    } else if (parsed.servingsCount !== null) {
      scale = parsed.servingsCount;
      actualGrams = baseGrams * scale;
      servingDesc = parsed.explicitUnitLabel || `${scale} serving`;
    }

    const matchedNorm = normalizeFoodText(`${bestFood.nameVi} ${bestFood.nameEn}`);
    const adjusted = applyModifiers(
      {
        calories: bestFood.calories * scale,
        protein: bestFood.protein * scale,
        carbs: bestFood.carbs * scale,
        fat: bestFood.fat * scale,
        fiber: bestFood.fiber * scale,
      },
      normSeg,
      matchedNorm,
      scale
    );

    return {
      foodName: bestFood.nameVi,
      nameEn: bestFood.nameEn,
      servingDesc,
      grams: round1(actualGrams),
      calories: adjusted.calories,
      protein: adjusted.protein,
      carbs: adjusted.carbs,
      fat: adjusted.fat,
      fiber: adjusted.fiber,
      confidence: 'catalog',
      matchedFoodId: bestFood.id,
    };
  }

  const heur = heuristicEstimate(cleanQ);
  const baseGrams = heur.grams;
  let scale = 1;
  let actualGrams = baseGrams;
  let servingDesc = `~${Math.round(baseGrams)}g`;

  if (overrideGrams) {
    scale = overrideGrams / baseGrams;
    actualGrams = overrideGrams;
    servingDesc = `${Math.round(actualGrams)}g`;
  } else if (overrideServings) {
    scale = overrideServings;
    actualGrams = baseGrams * scale;
    servingDesc = `${overrideServings} serving`;
  } else if (parsed.gramsAmount !== null) {
    scale = parsed.gramsAmount / baseGrams;
    actualGrams = parsed.gramsAmount;
    servingDesc = parsed.explicitUnitLabel || `${Math.round(actualGrams)}g`;
  } else if (parsed.volumeMl !== null) {
    scale = parsed.volumeMl / baseGrams;
    actualGrams = parsed.volumeMl;
    servingDesc = parsed.explicitUnitLabel || `${Math.round(actualGrams)}ml`;
  } else if (parsed.servingsCount !== null) {
    scale = parsed.servingsCount;
    actualGrams = baseGrams * scale;
    servingDesc = parsed.explicitUnitLabel || `${scale} serving`;
  }

  const adjusted = applyModifiers(
    {
      calories: heur.calories * scale,
      protein: heur.protein * scale,
      carbs: heur.carbs * scale,
      fat: heur.fat * scale,
      fiber: heur.fiber * scale,
    },
    normSeg,
    '',
    scale
  );

  const displayName = rawSeg ? rawSeg.charAt(0).toUpperCase() + rawSeg.slice(1) : 'Meal';
  return {
    foodName: displayName,
    nameEn: displayName,
    servingDesc,
    grams: round1(actualGrams),
    calories: adjusted.calories,
    protein: adjusted.protein,
    carbs: adjusted.carbs,
    fat: adjusted.fat,
    fiber: adjusted.fiber,
    confidence: 'estimated',
    matchedFoodId: null,
  };
}

/**
 * Tách bữa ăn gồm nhiều món (nếu có) và ước tính tổng lượng calo cùng macro cục bộ.
 * - Input: `query` (mô tả bữa ăn tự do), `opts` (tùy chọn ghi đè tổng `grams` hoặc `servings`).
 * - Output: `MacroEstimateResult` chứa tổng dinh dưỡng và danh sách chi tiết từng món `items`.
 */
export function estimateFoodLocally(
  query: string,
  opts?: { grams?: number; servings?: number }
): MacroEstimateResult {
  const rawQuery = (query || '').trim();
  if (!rawQuery) {
    return {
      query: '',
      foodName: '',
      servingDesc: '',
      grams: 0,
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      fiber: 0,
      confidence: 'estimated',
      matchedFoodId: null,
      items: [],
    };
  }

  const parts = rawQuery
    .split(COMPOSITE_SPLIT_RE)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length <= 1) {
    const item = estimateSingleSegment(rawQuery, opts);
    return {
      query: rawQuery,
      foodName: item.foodName,
      servingDesc: item.servingDesc,
      grams: item.grams,
      calories: item.calories,
      protein: item.protein,
      carbs: item.carbs,
      fat: item.fat,
      fiber: item.fiber,
      confidence: item.confidence,
      matchedFoodId: item.matchedFoodId,
      items: [item],
    };
  }

  const items = parts.map((p) => estimateSingleSegment(p));
  let totalGrams = items.reduce((acc, i) => acc + i.grams, 0);
  let totalCal = items.reduce((acc, i) => acc + i.calories, 0);
  let totalPro = items.reduce((acc, i) => acc + i.protein, 0);
  let totalCarbs = items.reduce((acc, i) => acc + i.carbs, 0);
  let totalFat = items.reduce((acc, i) => acc + i.fat, 0);
  let totalFiber = items.reduce((acc, i) => acc + i.fiber, 0);

  let scale = 1;
  if (opts?.grams && opts.grams > 0 && totalGrams > 0) {
    scale = opts.grams / totalGrams;
  } else if (opts?.servings && opts.servings > 0) {
    scale = opts.servings;
  }

  if (scale !== 1) {
    for (const item of items) {
      item.grams = round1(item.grams * scale);
      item.calories = round1(item.calories * scale);
      item.protein = round1(item.protein * scale);
      item.carbs = round1(item.carbs * scale);
      item.fat = round1(item.fat * scale);
      item.fiber = round1(item.fiber * scale);
    }
    totalGrams *= scale;
    totalCal *= scale;
    totalPro *= scale;
    totalCarbs *= scale;
    totalFat *= scale;
    totalFiber *= scale;
  }

  const allCatalog = items.every((i) => i.confidence === 'catalog');
  let combinedName = items.map((i) => i.foodName).join(' + ');
  if (combinedName.length > 140) {
    combinedName = `${combinedName.slice(0, 137).trimEnd()}...`;
  }

  return {
    query: rawQuery,
    foodName: combinedName,
    servingDesc: `${items.length} items (${Math.round(totalGrams)}g)`,
    grams: round1(totalGrams),
    calories: round1(totalCal),
    protein: round1(totalPro),
    carbs: round1(totalCarbs),
    fat: round1(totalFat),
    fiber: round1(totalFiber),
    confidence: allCatalog ? 'catalog' : 'estimated',
    matchedFoodId: null,
    items,
  };
}

/**
 * Gợi ý loại bữa ăn mặc định theo giờ trong ngày.
 * - Input: `hour` (giờ hiện tại từ 0–23, mặc định lấy giờ hệ thống).
 * - Output: Loại bữa `MealType` (`'breakfast'`, `'lunch'`, `'snack'` hoặc `'dinner'`).
 */
export function getDefaultMealTypeByHour(hour = new Date().getHours()): MealType {
  if (hour >= 5 && hour <= 10) return 'breakfast';
  if (hour >= 11 && hour <= 14) return 'lunch';
  if (hour >= 15 && hour <= 17) return 'snack';
  return 'dinner';
}

/**
 * Tính mục tiêu calo và macro hằng ngày dựa trên hồ sơ người dùng, ưu tiên mục tiêu tùy chỉnh nếu có.
 * - Input: `user` (thông tin hồ sơ và chỉ số cơ thể `User`, có thể `null`/`undefined`).
 * - Output: Đối tượng `NutritionTargets` gồm mục tiêu thực tế và các mức tính tự động tham chiếu.
 */
export function computeProfileMacroTargets(user: User | null | undefined): NutritionTargets {
  const serverTargets = user?.nutrition?.targets;
  const weight = user?.metrics?.weight;
  const height = user?.metrics?.height;
  const age = user?.profile?.age && user.profile.age >= 10 && user.profile.age <= 100 ? user.profile.age : 25;
  const gender = user?.profile?.gender;
  const fitnessGoal = user?.profile?.fitnessGoal;

  let autoCalories = 2200;
  let autoProtein = 160;
  let autoCarbs = 230;
  let autoFat = 65;

  if (weight && height && weight > 0 && height > 0) {
    const bmr = computeBmr(weight, height, age, gender, false) ?? 0;
    const tdee = bmr * 1.45;
    const goalDelta = fitnessGoal === 0 ? -400 : fitnessGoal === 1 ? 300 : 0;
    autoCalories = Math.max(1200, Math.min(5000, Math.round(tdee + goalDelta)));
    let rawProtein = weight * 2.0;
    if (rawProtein * 4 > autoCalories * 0.42) {
      rawProtein = (autoCalories * 0.3) / 4;
    }
    autoProtein = Math.max(60, Math.round(rawProtein));
    autoFat = Math.max(35, Math.round((autoCalories * 0.25) / 9));
    const remainingKcal = Math.max(200, autoCalories - autoProtein * 4 - autoFat * 9);
    autoCarbs = Math.max(50, Math.round(remainingKcal / 4));
  }

  const customCal = user?.profile?.targetCalories ?? serverTargets?.calories;
  const customPro = user?.profile?.targetProtein ?? serverTargets?.protein;
  const customCarbs = user?.profile?.targetCarbs ?? serverTargets?.carbs;
  const customFat = user?.profile?.targetFat ?? serverTargets?.fat;

  const hasProfileCustom = Boolean(
    (user?.profile?.targetCalories && user.profile.targetCalories > 0) ||
      (user?.profile?.targetProtein && user.profile.targetProtein > 0) ||
      (user?.profile?.targetCarbs && user.profile.targetCarbs > 0) ||
      (user?.profile?.targetFat && user.profile.targetFat > 0) ||
      serverTargets?.isCustom
  );

  return {
    calories: customCal && customCal > 0 ? Math.round(customCal) : autoCalories,
    protein: customPro && customPro > 0 ? Math.round(customPro) : autoProtein,
    carbs: customCarbs && customCarbs > 0 ? Math.round(customCarbs) : autoCarbs,
    fat: customFat && customFat > 0 ? Math.round(customFat) : autoFat,
    fiber: serverTargets?.fiber ?? 30,
    isCustom: hasProfileCustom,
    autoCalories: serverTargets?.autoCalories ?? autoCalories,
    autoProtein: serverTargets?.autoProtein ?? autoProtein,
    autoCarbs: serverTargets?.autoCarbs ?? autoCarbs,
    autoFat: serverTargets?.autoFat ?? autoFat,
  };
}

export type DailyGoalStatus = 'onTrack' | 'nearTarget' | 'underTarget' | 'surplus';

export interface DailyMacroStatusSummary {
  status: DailyGoalStatus;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
}

/**
 * Tính trạng thái hoàn thành mục tiêu calo và tỷ lệ % năng lượng giữa Protein, Carbs và Fat trong ngày.
 * - Input: `summary` (tổng calo/macro đã nạp trong ngày), `targets` (mục tiêu dinh dưỡng).
 * - Output: Đối tượng `DailyMacroStatusSummary` gồm trạng thái và phần trăm P/C/F.
 */
export function computeDailyMacroStatus(
  summary: { calories: number; protein: number; carbs: number; fat: number },
  targets: NutritionTargets
): DailyMacroStatusSummary {
  const cal = Math.max(0, summary.calories || 0);
  const targetCal = Math.max(1, targets.calories || 2200);

  const proKcal = Math.max(0, summary.protein || 0) * 4;
  const carbKcal = Math.max(0, summary.carbs || 0) * 4;
  const fatKcal = Math.max(0, summary.fat || 0) * 9;
  const macroSumKcal = proKcal + carbKcal + fatKcal;

  const proteinPct = macroSumKcal > 0 ? Math.round((proKcal / macroSumKcal) * 100) : 0;
  const carbsPct = macroSumKcal > 0 ? Math.round((carbKcal / macroSumKcal) * 100) : 0;
  const fatPct = macroSumKcal > 0 ? Math.max(0, 100 - proteinPct - carbsPct) : 0;

  let status: DailyGoalStatus = 'underTarget';
  if (cal > targetCal * 1.08) {
    status = 'surplus';
  } else if (cal >= targetCal * 0.85 && cal <= targetCal * 1.08) {
    status = 'onTrack';
  } else if (cal >= targetCal * 0.5) {
    status = 'nearTarget';
  }

  return {
    status,
    proteinPct,
    carbsPct,
    fatPct,
  };
}

/**
 * Tạo chuỗi dữ liệu dinh dưỡng 7 ngày liên tiếp với giá trị bằng 0, kết thúc ở `endDate`.
 * - Input: `endDate` (ngày kết thúc định dạng `YYYY-MM-DD`).
 * - Output: Mảng 7 phần tử `WeeklyNutritionPoint[]` với toàn bộ chỉ số bằng 0.
 */
export function buildEmptyNutritionWeek(endDate: string): WeeklyNutritionPoint[] {
  const points: WeeklyNutritionPoint[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    points.push({
      date: shiftDateStr(endDate, offset),
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      fiber: 0,
      mealCount: 0,
    });
  }
  return points;
}
