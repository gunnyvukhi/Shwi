export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type MacroSource = 'catalog' | 'estimated' | 'custom';

export type FoodCategory =
  | 'vietnamese'
  | 'protein'
  | 'carbs'
  | 'vegetables'
  | 'fruits'
  | 'fats'
  | 'drinks'
  | 'snacks';

export interface FoodCatalogItem {
  id: string;
  nameVi: string;
  nameEn: string;
  aliases: string[];
  category: FoodCategory;
  servingLabelVi: string;
  servingLabelEn: string;
  gramsPerServing: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface QuickPickFood {
  id: string;
  query: string;
  labelVi: string;
  labelEn: string;
  calories: number;
}

export interface EstimateBreakdownItem {
  foodName: string;
  nameEn: string;
  servingDesc: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  confidence: 'catalog' | 'estimated';
  matchedFoodId: string | null;
}

export interface MacroEstimateResult {
  query: string;
  foodName: string;
  servingDesc: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  confidence: 'catalog' | 'estimated';
  matchedFoodId: string | null;
  items: EstimateBreakdownItem[];
}

export interface NutritionTargets {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  isCustom: boolean;
  autoCalories?: number;
  autoProtein?: number;
  autoCarbs?: number;
  autoFat?: number;
}

export interface MealLogItem {
  id: number;
  userId?: string;
  mealName: string;
  mealType: MealType;
  servingDesc?: string | null;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  source?: MacroSource | string;
  timeEaten?: string;
  dateEaten?: string;
  createdAt?: string | null;
}

export interface DailyNutritionSummary {
  date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  mealCount: number;
  targets?: NutritionTargets;
  meals: MealLogItem[];
}

export interface WeeklyNutritionPoint {
  date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  mealCount: number;
}

export interface CreateMealPayload {
  mealName: string;
  mealType: MealType;
  servingDesc?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
  source?: MacroSource;
  date?: string;
  timeEaten?: string;
  autoEstimate?: boolean;
  grams?: number;
  servings?: number;
}

export interface UpdateMealPayload {
  mealName?: string;
  mealType?: MealType;
  servingDesc?: string | null;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
  source?: MacroSource;
  date?: string;
  timeEaten?: string;
}
