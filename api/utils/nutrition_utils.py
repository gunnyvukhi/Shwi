"""
============================================================================
Tiện ích dinh dưỡng: Danh mục món ăn, ước tính Macro & tính mục tiêu ngày
============================================================================

File này làm gì:
- Tải và tìm kiếm danh mục món ăn song ngữ Việt/Anh từ `api/data/foods.json`.
- Phân tích chuỗi mô tả bữa ăn tự do (hỗ trợ nhiều món ghép bằng `+`, `,`, `và`, `với`, `and`,
  tách khối lượng g/kg/ml/lít và đơn vị khẩu phần) để ước tính calo & macro.
- Xác định loại bữa ăn, thời điểm ăn và tính mục tiêu dinh dưỡng hằng ngày theo hồ sơ người dùng.

Đầu vào (Input):
- Thông số cơ thể & mục tiêu (`weight`, `height`, `age`, `gender`, `fitness_goal`, mục tiêu tùy chỉnh).
- Chuỗi tìm kiếm hoặc mô tả bữa ăn (VD: `'1 bát phở bò'`, `'200g ức gà + 150g cơm'`),
  khối lượng `grams` / khẩu phần `servings` tùy chọn.
- Dict dữ liệu bữa ăn từ request (`date`, `timeEaten`, `mealType`, `mealName`).

Đầu ra (Output):
- Loại bữa hợp lệ (`'breakfast' | 'lunch' | 'dinner' | 'snack'`), đối tượng `datetime` lúc ăn.
- Dict mục tiêu calo/macro (`calories`, `protein`, `carbs`, `fat`, `fiber`, `isCustom`, ...).
- Danh sách món tìm thấy (`list[dict]`) hoặc dict kết quả ước tính dinh dưỡng kèm chi tiết từng món (`items`).

Các hàm chính:
- `normalize_meal_type`: Xác định loại bữa ăn từ giá trị gửi lên, tên món hoặc giờ ăn.
- `resolve_meal_datetime`: Gộp ngày/giờ hoặc chuỗi ISO từ request thành `datetime`.
- `compute_nutrition_targets`: Tính mục tiêu calo/macro tự động (Mifflin-St Jeor) hoặc ưu tiên mục tiêu tùy chỉnh.
- `normalize_food_text`: Chuẩn hóa chuỗi món ăn về chữ thường không dấu.
- `load_food_catalog`: Đọc và lưu tạm danh mục món ăn từ `api/data/foods.json`.
- `search_foods`: Tìm kiếm và xếp hạng món ăn theo tên Việt/Anh, alias và nhóm món.
- `estimate_food_macros`: Ước tính calo, protein, carbs, fat, fiber từ mô tả bữa ăn tự do.
============================================================================
"""
from datetime import datetime, timezone
from functools import lru_cache
import json
import math
import os
import re
import unicodedata

from .datetime_utils import parse_date_str, parse_iso_datetime, parse_time_str

VALID_MEAL_TYPES = {'breakfast', 'lunch', 'dinner', 'snack'}

FOODS_DATA_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    'data',
    'foods.json',
)

WEIGHT_UNIT_TO_GRAMS = {
    'kg': 1000.0,
    'g': 1.0,
    'gr': 1.0,
    'gram': 1.0,
    'grams': 1.0,
    'lang': 100.0,
}

VOLUME_UNIT_TO_ML = {
    'l': 1000.0,
    'lit': 1000.0,
    'ml': 1.0,
}

SERVING_WORDS = {
    'to', 'bat', 'chen', 'dia', 'qua', 'trai', 'o', 'mieng', 'lat',
    'muong', 'scoop', 'scoops', 'ly', 'coc', 'hop', 'chai', 'lon',
    'cai', 'cuon', 'phan', 'suat', 'x', 'bowl', 'bowls', 'cup', 'cups',
    'piece', 'pieces', 'slice', 'slices', 'egg', 'eggs', 'serving', 'servings',
    'goi', 'thanh', 'chao', 'met', 'goc', 'bich', 'cay', 'cu',
}

COMPOSITE_SPLIT_RE = re.compile(
    r'\s*(?:\+|,|;|\bvà\b|\bva\b|\bvới\b|\bvoi\b|\band\b)\s*',
    re.IGNORECASE,
)
MODIFIER_PHRASES_RE = re.compile(
    r'\b(khong duong|it duong|nhieu duong|unsweetened|zero sugar|less sugar|no sugar|chien|ran|fried)\b'
)
WEIGHT_RE = re.compile(r'\b(\d+(?:[.,]\d+)?)\s*(kg|grams|gram|gr|g|lang)\b')
VOLUME_RE = re.compile(r'\b(\d+(?:[.,]\d+)?)\s*(ml|lit|l)\b')
SERVING_RE = re.compile(
    r'\b(nua|half|\d+(?:[.,]\d+)?)\s*(' + '|'.join(sorted(SERVING_WORDS, key=len, reverse=True)) + r')\b'
)
LEADING_NUM_RE = re.compile(r'^(\d+(?:[.,]\d+)?)\s+(?=[a-z])')


def normalize_meal_type(
    raw_val,
    meal_name: str | None,
    dt_eaten: datetime | None,
    default_when_no_dt: str = 'snack',
) -> str:
    """Xác định loại bữa ăn từ giá trị gửi lên, tên bữa ăn hoặc khung giờ trong ngày.

    Input: raw_val (loại bữa gửi lên), meal_name (tên món), dt_eaten (thời điểm ăn), default_when_no_dt (mặc định).
    Output: chuỗi loại bữa hợp lệ ('breakfast', 'lunch', 'dinner' hoặc 'snack').
    """
    if raw_val:
        val = str(raw_val).strip().lower()
        if val in VALID_MEAL_TYPES:
            return val
    name_low = (meal_name or '').strip().lower()
    if name_low in VALID_MEAL_TYPES:
        return name_low
    if dt_eaten is None:
        return default_when_no_dt
    h = dt_eaten.hour
    if 5 <= h <= 10:
        return 'breakfast'
    if 11 <= h <= 14:
        return 'lunch'
    if 15 <= h <= 17:
        return 'snack'
    return 'dinner'


def resolve_meal_datetime(data: dict, fallback_dt: datetime | None = None) -> datetime:
    """Tạo thời điểm ăn (không gắn múi giờ) từ các trường ngày, giờ hoặc chuỗi ISO trong request.

    Input: data (dict) dữ liệu request gửi lên; fallback_dt (datetime | None) thời điểm dự phòng.
    Output: đối tượng datetime đại diện thời điểm ăn.
    """
    raw_date = data.get('date') or data.get('dateEaten') or data.get('date_eaten')
    raw_time = data.get('timeEaten') or data.get('time_eaten')
    raw_dt = data.get('datetimeEaten') or data.get('datetime_eaten')

    parsed_date = parse_date_str(raw_date)
    parsed_time = parse_time_str(raw_time)

    if parsed_date is not None:
        base_time = parsed_time or (
            fallback_dt.time() if fallback_dt else datetime.now(timezone.utc).time().replace(microsecond=0)
        )
        return datetime(
            parsed_date.year,
            parsed_date.month,
            parsed_date.day,
            base_time.hour,
            base_time.minute,
            base_time.second,
        )

    parsed_dt = parse_iso_datetime(raw_dt)
    if parsed_dt is not None:
        return parsed_dt

    if fallback_dt is not None and parsed_time is not None:
        d = fallback_dt.date()
        return datetime(
            d.year,
            d.month,
            d.day,
            parsed_time.hour,
            parsed_time.minute,
            parsed_time.second,
        )

    return fallback_dt or datetime.now(timezone.utc).replace(tzinfo=None)


def compute_nutrition_targets(
    weight,
    height,
    age: int | None,
    gender: int | None,
    fitness_goal: int | None,
    target_calories: int | None = None,
    target_protein: int | None = None,
    target_carbs: int | None = None,
    target_fat: int | None = None,
) -> dict:
    """Tính mục tiêu calo và macro hằng ngày (ưu tiên mục tiêu tùy chỉnh, mặc định dùng công thức Mifflin-St Jeor).

    Input: weight, height, age, gender, fitness_goal và các mục tiêu tùy chỉnh (target_calories, target_protein, target_carbs, target_fat).
    Output: dict chứa mục tiêu ngày (calories, protein, carbs, fat, fiber, isCustom và các giá trị tự động).
    """
    safe_age = age if age and 10 <= age <= 100 else 25
    gender_offset = 5 if gender == 0 else (-161 if gender == 1 else -78)

    if weight and height and float(weight) > 0 and float(height) > 0:
        w = float(weight)
        h = float(height)
        bmr = 10.0 * w + 6.25 * h - 5.0 * safe_age + gender_offset
        tdee = bmr * 1.45
        goal_delta = -400.0 if fitness_goal == 0 else (300.0 if fitness_goal == 1 else 0.0)
        auto_calories = max(1200, min(5000, int(round(tdee + goal_delta))))
        raw_protein = w * 2.0
        if raw_protein * 4.0 > auto_calories * 0.42:
            raw_protein = (auto_calories * 0.30) / 4.0
        auto_protein = max(60, int(round(raw_protein)))
        auto_fat = max(35, int(round((auto_calories * 0.25) / 9.0)))
        remaining_kcal = max(200, auto_calories - auto_protein * 4 - auto_fat * 9)
        auto_carbs = max(50, int(round(remaining_kcal / 4.0)))
    else:
        auto_calories = 2200
        auto_protein = 160
        auto_carbs = 230
        auto_fat = 65

    has_custom = any(
        val is not None and val > 0
        for val in (target_calories, target_protein, target_carbs, target_fat)
    )

    return {
        'calories': int(target_calories) if target_calories and target_calories > 0 else auto_calories,
        'protein': int(target_protein) if target_protein and target_protein > 0 else auto_protein,
        'carbs': int(target_carbs) if target_carbs and target_carbs > 0 else auto_carbs,
        'fat': int(target_fat) if target_fat and target_fat > 0 else auto_fat,
        'fiber': 30,
        'isCustom': has_custom,
        'autoCalories': auto_calories,
        'autoProtein': auto_protein,
        'autoCarbs': auto_carbs,
        'autoFat': auto_fat,
    }


def normalize_food_text(text: str) -> str:
    """Chuẩn hóa tên món ăn tiếng Việt/Anh về chữ thường không dấu để dễ so khớp.

    Input: text (str) là chuỗi tên hoặc mô tả món ăn.
    Output: chuỗi chữ thường không dấu, đã gọn khoảng trắng và ký tự thừa.
    """
    if not text:
        return ''
    replaced = str(text).replace('đ', 'd').replace('Đ', 'd').lower()
    decomposed = unicodedata.normalize('NFD', replaced)
    stripped = ''.join(ch for ch in decomposed if unicodedata.category(ch) != 'Mn')
    cleaned = re.sub(r'[^a-z0-9\s.,/+]', ' ', stripped)
    return re.sub(r'\s+', ' ', cleaned).strip()


@lru_cache(maxsize=1)
def load_food_catalog() -> list[dict]:
    """Đọc và lưu tạm danh mục món ăn song ngữ từ tệp api/data/foods.json.

    Input: Không có.
    Output: danh sách dict món ăn (trả về danh sách rỗng nếu đọc tệp lỗi).
    """
    try:
        with open(FOODS_DATA_PATH, 'r', encoding='utf-8') as f:
            items = json.load(f)
            if isinstance(items, list):
                return items
    except Exception:
        pass
    return []


def _score_food_entry(norm_query: str, query_tokens: set[str], food: dict) -> int:
    """Chấm điểm mức độ khớp giữa truy vấn tìm kiếm và một món ăn trong danh mục.

    Input: norm_query (chuỗi tìm kiếm đã chuẩn hóa), query_tokens (tập từ khóa), food (dict thông tin món).
    Output: điểm tương đồng (int, điểm càng cao càng khớp).
    """
    if not norm_query:
        return 0

    candidates = [
        normalize_food_text(food.get('nameVi', '')),
        normalize_food_text(food.get('nameEn', '')),
        *(normalize_food_text(alias) for alias in (food.get('aliases') or [])),
    ]
    candidates = [c for c in candidates if c]

    best = 0
    for idx, cand in enumerate(candidates):
        is_primary = idx < 2
        if norm_query == cand:
            score = 120 if is_primary else 112
        elif cand.startswith(norm_query):
            score = 100 if is_primary else 92
        elif norm_query in cand:
            score = 86 if is_primary else 80
        elif cand in norm_query and len(cand) >= 4:
            score = 72 if is_primary else 68
        else:
            cand_tokens = set(cand.split())
            if not query_tokens or not cand_tokens:
                score = 0
            else:
                overlap = len(query_tokens & cand_tokens)
                if overlap == 0:
                    score = 0
                else:
                    ratio_q = overlap / len(query_tokens)
                    ratio_c = overlap / len(cand_tokens)
                    score = int(round(45 * ratio_q + 25 * ratio_c))
                    if overlap == len(query_tokens):
                        score += 18
        if score > best:
            best = score

    return best


def search_foods(query: str = '', category: str | None = None, limit: int = 12) -> list[dict]:
    """Tìm kiếm và xếp hạng món ăn trong danh mục theo tên Việt/Anh và tên gọi khác.

    Input: query (từ khóa tìm kiếm), category (nhóm món tùy chọn), limit (số kết quả tối đa).
    Output: danh sách dict món ăn phù hợp đã sắp xếp theo độ khớp giảm dần.
    """
    catalog = load_food_catalog()
    safe_limit = max(1, min(50, int(limit or 12)))
    cat_norm = (category or '').strip().lower()
    if cat_norm in ('all', ''):
        cat_norm = ''

    filtered = [f for f in catalog if not cat_norm or str(f.get('category', '')).lower() == cat_norm]
    norm_q = normalize_food_text(query)

    if not norm_q:
        return filtered[:safe_limit]

    q_tokens = set(norm_q.split())
    scored: list[tuple[int, dict]] = []
    for food in filtered:
        s = _score_food_entry(norm_q, q_tokens, food)
        if s > 0:
            scored.append((s, food))

    scored.sort(key=lambda pair: (-pair[0], len(pair[1].get('nameVi', ''))))
    return [item for _, item in scored[:safe_limit]]


def _parse_num(raw: str) -> float:
    """Đọc chuỗi số lượng (hỗ trợ 'nua', 'half' và dấu phẩy thập phân) thành số thực.

    Input: raw (str) là chuỗi số lượng trích xuất được.
    Output: giá trị số thực tương ứng (mặc định 1.0 nếu không đọc được).
    """
    if raw in ('nua', 'half'):
        return 0.5
    try:
        return float(raw.replace(',', '.'))
    except ValueError:
        return 1.0


def _extract_quantity_and_clean_query(norm_text: str) -> dict:
    """Tách khối lượng (g), thể tích (ml) hoặc số khẩu phần khỏi chuỗi món ăn đã chuẩn hóa.

    Input: norm_text (str) là chuỗi mô tả món ăn đã chuẩn hóa.
    Output: dict chứa clean_query, grams_amount, volume_ml, servings_count và explicit_unit_label.
    """
    cleaned = norm_text
    grams_amount: float | None = None
    volume_ml: float | None = None
    servings_count: float | None = None
    explicit_unit_label: str | None = None

    m_weight = WEIGHT_RE.search(cleaned)
    if m_weight:
        val = min(20000.0, max(0.0, _parse_num(m_weight.group(1))))
        unit = m_weight.group(2)
        grams_amount = min(20000.0, max(1.0, val * WEIGHT_UNIT_TO_GRAMS.get(unit, 1.0)))
        explicit_unit_label = f"{int(round(grams_amount))}g" if unit != 'kg' else f"{grams_amount / 1000.0:g}kg"
        cleaned = (cleaned[:m_weight.start()] + ' ' + cleaned[m_weight.end():]).strip()

    if grams_amount is None:
        m_vol = VOLUME_RE.search(cleaned)
        if m_vol:
            val = min(20000.0, max(0.0, _parse_num(m_vol.group(1))))
            unit = m_vol.group(2)
            volume_ml = min(20000.0, max(1.0, val * VOLUME_UNIT_TO_ML.get(unit, 1.0)))
            explicit_unit_label = f"{int(round(volume_ml))}ml"
            cleaned = (cleaned[:m_vol.start()] + ' ' + cleaned[m_vol.end():]).strip()

    if grams_amount is None and volume_ml is None:
        m_serv = SERVING_RE.search(cleaned)
        if m_serv:
            val = min(100.0, max(0.25, _parse_num(m_serv.group(1))))
            unit = m_serv.group(2)
            servings_count = val
            explicit_unit_label = f"{val:g} {unit}".strip()
            cleaned = (cleaned[:m_serv.start()] + ' ' + cleaned[m_serv.end():]).strip()
        else:
            m_lead = LEADING_NUM_RE.match(cleaned)
            if m_lead:
                val = min(100.0, max(0.25, _parse_num(m_lead.group(1))))
                servings_count = val
                explicit_unit_label = f"{val:g}x"
                cleaned = cleaned[m_lead.end():].strip()

    cleaned = re.sub(r'\s+', ' ', cleaned).strip()
    return {
        'clean_query': cleaned or norm_text,
        'grams_amount': grams_amount,
        'volume_ml': volume_ml,
        'servings_count': servings_count,
        'explicit_unit_label': explicit_unit_label,
    }


def _heuristic_estimate(clean_query: str) -> dict:
    """Ước tính dinh dưỡng mặc định theo nhóm từ khóa khi không khớp món nào trong danh mục.

    Input: clean_query (str) là tên món đã tách phần đơn vị/số lượng.
    Output: dict chứa các chỉ số mặc định (calories, protein, carbs, fat, fiber, grams).
    """
    tokens = set(clean_query.split())
    q = clean_query

    def has_any(words: tuple[str, ...]) -> bool:
        return any((w in q if ' ' in w else w in tokens) for w in words)

    if has_any(('uc ga', 'chicken', 'ga', 'thit bo', 'beef', 'thit heo', 'pork', 'vit', 'duck', 'suon')):
        base = {'calories': 210.0, 'protein': 26.0, 'carbs': 2.0, 'fat': 10.5, 'fiber': 0.0, 'grams': 120.0}
    elif has_any(('ca', 'fish', 'tom', 'shrimp', 'muc', 'squid', 'hai san', 'seafood', 'cua', 'crab')):
        base = {'calories': 160.0, 'protein': 22.0, 'carbs': 2.0, 'fat': 6.5, 'fiber': 0.0, 'grams': 120.0}
    elif has_any(('trung', 'egg', 'omelet')):
        base = {'calories': 155.0, 'protein': 12.5, 'carbs': 1.5, 'fat': 11.0, 'fiber': 0.0, 'grams': 100.0}
    elif has_any(('com', 'rice', 'xoi', 'chao', 'sticky')):
        base = {'calories': 320.0, 'protein': 10.0, 'carbs': 56.0, 'fat': 5.5, 'fiber': 1.8, 'grams': 220.0}
    elif has_any(('pho', 'bun', 'mi', 'noodle', 'pasta', 'hu tieu', 'banh canh', 'mien')):
        base = {'calories': 420.0, 'protein': 20.0, 'carbs': 56.0, 'fat': 12.0, 'fiber': 2.2, 'grams': 400.0}
    elif has_any(('banh mi', 'sandwich', 'burger', 'toast', 'bread', 'pizza')):
        base = {'calories': 410.0, 'protein': 17.0, 'carbs': 48.0, 'fat': 16.0, 'fiber': 2.5, 'grams': 190.0}
    elif has_any(('salad', 'rau', 'soup', 'canh', 'luoc', 'vegetable')):
        base = {'calories': 115.0, 'protein': 5.0, 'carbs': 14.0, 'fat': 4.0, 'fiber': 4.0, 'grams': 200.0}
    elif has_any(('trai cay', 'fruit', 'chuoi', 'tao', 'cam', 'xoai', 'dua', 'oi', 'nho')):
        base = {'calories': 90.0, 'protein': 1.2, 'carbs': 22.0, 'fat': 0.4, 'fiber': 3.0, 'grams': 150.0}
    elif has_any(('tra sua', 'milk tea', 'sinh to', 'smoothie', 'che', 'kem', 'cake', 'banh ngot')):
        base = {'calories': 340.0, 'protein': 5.0, 'carbs': 54.0, 'fat': 11.5, 'fiber': 1.0, 'grams': 320.0}
    elif has_any(('ca phe', 'cafe', 'coffee', 'latte', 'tra', 'tea', 'nuoc')):
        base = {'calories': 120.0, 'protein': 2.5, 'carbs': 19.0, 'fat': 3.5, 'fiber': 0.0, 'grams': 250.0}
    elif has_any(('hat', 'nut', 'almond', 'peanut', 'bo', 'oil', 'dau')):
        base = {'calories': 185.0, 'protein': 6.0, 'carbs': 6.5, 'fat': 16.0, 'fiber': 2.8, 'grams': 35.0}
    else:
        base = {'calories': 320.0, 'protein': 16.0, 'carbs': 38.0, 'fat': 11.0, 'fiber': 2.5, 'grams': 220.0}

    return base


def _apply_modifiers(macros: dict, norm_segment: str, matched_name_norm: str, scale: float) -> dict:
    """Điều chỉnh lượng chất béo hoặc đường/carbs theo ghi chú cách chế biến (chiên, ít đường, không đường).

    Input: macros (dict chỉ số gốc), norm_segment (đoạn mô tả chuẩn hóa), matched_name_norm (tên món khớp), scale (hệ số khẩu phần).
    Output: dict các chỉ số dinh dưỡng đã điều chỉnh và làm tròn 1 chữ số thập phân.
    """
    cal = macros['calories']
    pro = macros['protein']
    carbs = macros['carbs']
    fat = macros['fat']
    fiber = macros['fiber']

    is_fried_query = any(k in norm_segment for k in ('chien', 'ran', 'fried', 'xao'))
    is_fried_base = any(k in matched_name_norm for k in ('chien', 'ran', 'fried', 'xao'))
    if is_fried_query and not is_fried_base:
        added_fat = round(6.0 * scale, 1)
        fat += added_fat
        cal += round(added_fat * 9.0, 1)

    if 'khong duong' in norm_segment or 'unsweetened' in norm_segment or 'zero sugar' in norm_segment:
        if 'khong duong' not in matched_name_norm and 'unsweetened' not in matched_name_norm and carbs > 2.0:
            reduced_carbs = round(carbs * 0.65, 1)
            carbs = max(0.0, round(carbs - reduced_carbs, 1))
            cal = max(0.0, round(cal - reduced_carbs * 4.0, 1))
    elif 'it duong' in norm_segment or 'less sugar' in norm_segment:
        if carbs > 4.0:
            reduced_carbs = round(carbs * 0.35, 1)
            carbs = max(0.0, round(carbs - reduced_carbs, 1))
            cal = max(0.0, round(cal - reduced_carbs * 4.0, 1))

    return {
        'calories': round(cal, 1),
        'protein': round(pro, 1),
        'carbs': round(carbs, 1),
        'fat': round(fat, 1),
        'fiber': round(fiber, 1),
    }


def _resolve_serving_scale(
    base_grams: float,
    parsed: dict,
    override_grams: float | None,
    override_servings: float | None,
    default_desc: str,
    override_servings_desc: str | None = None,
    is_liquid: bool = False,
) -> tuple[float, float, str]:
    """Tính hệ số quy đổi khẩu phần, khối lượng thực tế và mô tả khẩu phần hiển thị.

    Input: base_grams, parsed (từ _extract_quantity_and_clean_query), override_grams, override_servings,
           default_desc, override_servings_desc (tùy chọn) và is_liquid.
    Output: Bộ (scale, actual_grams, serving_desc).
    """
    if override_grams is not None and override_grams > 0:
        unit_suffix = 'ml' if is_liquid else 'g'
        return override_grams / base_grams, override_grams, f"{int(round(override_grams))}{unit_suffix}"
    if override_servings is not None and override_servings > 0:
        desc = override_servings_desc if override_servings_desc is not None else f"{override_servings:g} serving"
        return override_servings, base_grams * override_servings, desc
    if parsed['grams_amount'] is not None:
        actual_grams = parsed['grams_amount']
        return actual_grams / base_grams, actual_grams, parsed['explicit_unit_label'] or f"{int(round(actual_grams))}g"
    if parsed['volume_ml'] is not None:
        actual_grams = parsed['volume_ml']
        return actual_grams / base_grams, actual_grams, parsed['explicit_unit_label'] or f"{int(round(actual_grams))}ml"
    if parsed['servings_count'] is not None:
        scale = parsed['servings_count']
        return scale, base_grams * scale, parsed['explicit_unit_label'] or f"{scale:g} serving"
    return 1.0, base_grams, default_desc


def _estimate_single_segment(segment: str, override_grams: float | None = None, override_servings: float | None = None) -> dict:
    """Ước tính calo và macro cho một món ăn đơn lẻ từ danh mục hoặc từ khóa dự phòng.

    Input: segment (chuỗi mô tả 1 món), override_grams (số gram ghi đè), override_servings (số khẩu phần ghi đè).
    Output: dict thông tin món đã khớp/ước tính kèm calories, macro, khối lượng và độ tin cậy.
    """
    raw_seg = segment.strip()
    norm_seg = normalize_food_text(raw_seg)
    parsed = _extract_quantity_and_clean_query(norm_seg)
    clean_q = parsed['clean_query']
    q_tokens = set(clean_q.split())
    base_q = re.sub(r'\s+', ' ', MODIFIER_PHRASES_RE.sub(' ', clean_q)).strip()
    base_tokens = set(base_q.split()) if base_q else set()

    catalog = load_food_catalog()
    best_food = None
    best_score = 0
    for food in catalog:
        s = _score_food_entry(clean_q, q_tokens, food)
        if base_q and base_q != clean_q:
            s_base = _score_food_entry(base_q, base_tokens, food)
            if s_base >= 50:
                s = max(s, s_base - 2)
        if s > best_score:
            best_score = s
            best_food = food

    if best_food is not None and best_score >= 50:
        base_grams = float(best_food.get('gramsPerServing') or 100.0)
        is_liquid = 'ml' in str(best_food.get('servingLabelEn', '')).lower()
        override_desc = (
            f"{override_servings:g} x {best_food.get('servingLabelVi', '')}".strip()
            if override_servings is not None and override_servings > 0
            else None
        )
        scale, actual_grams, serving_desc = _resolve_serving_scale(
            base_grams,
            parsed,
            override_grams,
            override_servings,
            default_desc=best_food.get('servingLabelVi') or f"{int(round(base_grams))}g",
            override_servings_desc=override_desc,
            is_liquid=is_liquid,
        )

        raw_macros = {
            'calories': float(best_food.get('calories') or 0.0) * scale,
            'protein': float(best_food.get('protein') or 0.0) * scale,
            'carbs': float(best_food.get('carbs') or 0.0) * scale,
            'fat': float(best_food.get('fat') or 0.0) * scale,
            'fiber': float(best_food.get('fiber') or 0.0) * scale,
        }
        matched_norm = normalize_food_text(f"{best_food.get('nameVi', '')} {best_food.get('nameEn', '')}")
        adjusted = _apply_modifiers(raw_macros, norm_seg, matched_norm, scale)
        return {
            'foodName': best_food.get('nameVi') or raw_seg,
            'nameEn': best_food.get('nameEn') or raw_seg,
            'servingDesc': serving_desc,
            'grams': round(actual_grams, 1),
            'calories': adjusted['calories'],
            'protein': adjusted['protein'],
            'carbs': adjusted['carbs'],
            'fat': adjusted['fat'],
            'fiber': adjusted['fiber'],
            'confidence': 'catalog',
            'matchedFoodId': best_food.get('id'),
        }

    # Giá trị ước tính dự phòng theo từ khóa
    heur = _heuristic_estimate(clean_q)
    base_grams = heur['grams']
    scale, actual_grams, serving_desc = _resolve_serving_scale(
        base_grams,
        parsed,
        override_grams,
        override_servings,
        default_desc=f"~{int(round(base_grams))}g",
    )

    raw_macros = {
        'calories': heur['calories'] * scale,
        'protein': heur['protein'] * scale,
        'carbs': heur['carbs'] * scale,
        'fat': heur['fat'] * scale,
        'fiber': heur['fiber'] * scale,
    }
    adjusted = _apply_modifiers(raw_macros, norm_seg, '', scale)
    display_name = raw_seg[:1].upper() + raw_seg[1:] if raw_seg else 'Meal'
    return {
        'foodName': display_name,
        'nameEn': display_name,
        'servingDesc': serving_desc,
        'grams': round(actual_grams, 1),
        'calories': adjusted['calories'],
        'protein': adjusted['protein'],
        'carbs': adjusted['carbs'],
        'fat': adjusted['fat'],
        'fiber': adjusted['fiber'],
        'confidence': 'estimated',
        'matchedFoodId': None,
    }


def estimate_food_macros(
    query: str,
    grams: float | None = None,
    servings: float | None = None,
) -> dict:
    """Ước tính calories, protein, carbs, fat và fiber từ chuỗi mô tả bữa ăn tự do.

    Hỗ trợ tiếng Việt/Anh không dấu, tách đơn vị/khối lượng và bữa gồm nhiều món ghép bởi '+', ',', 'và', 'với', 'and'.
    Input: query (chuỗi mô tả bữa ăn), grams (tổng gram ghi đè), servings (số khẩu phần ghi đè).
    Output: dict tổng hợp dinh dưỡng toàn bữa kèm danh sách chi tiết từng món trong items.
    """
    raw_query = (query or '').strip()[:300]
    if grams is not None:
        grams = min(20000.0, grams) if math.isfinite(grams) and grams > 0 else None
    if servings is not None:
        servings = min(100.0, servings) if math.isfinite(servings) and servings > 0 else None

    if not raw_query:
        return {
            'query': '',
            'foodName': '',
            'servingDesc': '',
            'grams': 0.0,
            'calories': 0.0,
            'protein': 0.0,
            'carbs': 0.0,
            'fat': 0.0,
            'fiber': 0.0,
            'confidence': 'estimated',
            'matchedFoodId': None,
            'items': [],
        }

    parts = [p.strip() for p in COMPOSITE_SPLIT_RE.split(raw_query) if p and p.strip()][:20]
    if len(parts) <= 1:
        item = _estimate_single_segment(raw_query, override_grams=grams, override_servings=servings)
        return {
            'query': raw_query,
            'foodName': item['foodName'],
            'servingDesc': item['servingDesc'],
            'grams': item['grams'],
            'calories': item['calories'],
            'protein': item['protein'],
            'carbs': item['carbs'],
            'fat': item['fat'],
            'fiber': item['fiber'],
            'confidence': item['confidence'],
            'matchedFoodId': item['matchedFoodId'],
            'items': [item],
        }

    items = [_estimate_single_segment(part) for part in parts]
    total_grams = sum(i['grams'] for i in items)
    total_cal = sum(i['calories'] for i in items)
    total_pro = sum(i['protein'] for i in items)
    total_carbs = sum(i['carbs'] for i in items)
    total_fat = sum(i['fat'] for i in items)
    total_fiber = sum(i['fiber'] for i in items)

    scale = 1.0
    if grams is not None and grams > 0 and total_grams > 0:
        scale = grams / total_grams
    elif servings is not None and servings > 0:
        scale = servings

    if scale != 1.0:
        for item in items:
            item['grams'] = round(item['grams'] * scale, 1)
            item['calories'] = round(item['calories'] * scale, 1)
            item['protein'] = round(item['protein'] * scale, 1)
            item['carbs'] = round(item['carbs'] * scale, 1)
            item['fat'] = round(item['fat'] * scale, 1)
            item['fiber'] = round(item['fiber'] * scale, 1)
        total_grams *= scale
        total_cal *= scale
        total_pro *= scale
        total_carbs *= scale
        total_fat *= scale
        total_fiber *= scale

    all_catalog = all(i['confidence'] == 'catalog' for i in items)
    combined_name = ' + '.join(i['foodName'] for i in items)
    if len(combined_name) > 140:
        combined_name = combined_name[:137].rstrip() + '...'

    return {
        'query': raw_query,
        'foodName': combined_name,
        'servingDesc': f"{len(items)} items ({int(round(total_grams))}g)",
        'grams': round(total_grams, 1),
        'calories': round(total_cal, 1),
        'protein': round(total_pro, 1),
        'carbs': round(total_carbs, 1),
        'fat': round(total_fat, 1),
        'fiber': round(total_fiber, 1),
        'confidence': 'catalog' if all_catalog else 'estimated',
        'matchedFoodId': None,
        'items': items,
    }
