"""
============================================================================
Tiện ích chuẩn hóa bài tập, thông số tập luyện & chọn nhật ký buổi tập chính
============================================================================

File này làm gì:
- Chuẩn hóa các thông số bài tập (thứ tự, số hiệp, reps, mức tạ, thời gian nghỉ 0-600s).
- Chuẩn hóa bản ghi từ dataset bài tập trước khi nạp (seed) vào database.
- Kiểm tra tính hợp lệ của dữ liệu bài tập / trạng thái buổi tập từ request API
  và chọn ra nhật ký tập chính đại diện cho một ngày khi có nhiều bản ghi.

Đầu vào (Input):
- Dict tham số bài tập (`kwargs`, item từ request JSON, hoặc bản ghi thô từ dataset bài tập).
- Chuỗi trạng thái buổi tập (`raw_value`), hoặc danh sách các đối tượng `WorkoutLog` trong cùng 1 ngày.

Đầu ra (Output):
- Dict dữ liệu bài tập đã chuẩn hóa (hoặc sửa trực tiếp `kwargs`).
- Bộ `(metrics_dict | None, error_message | None)` và `(status_str | None, error_message | None)`
  thuộc `'PLANNED' | 'COMPLETED' | 'REST'`.
- Đối tượng `WorkoutLog` ưu tiên nhất trong ngày (ưu tiên `COMPLETED > PLANNED > REST`, mới nhất nếu hòa).

Các hàm chính:
- `normalize_exercise_prescription`: Chuẩn hóa trực tiếp các trường bài tập mặc định trong `kwargs`.
- `normalize_exercise_record`: Làm sạch bản ghi bài tập từ bộ dữ liệu mẫu (không gồm ảnh).
- `parse_exercise_metrics`: Kiểm tra hợp lệ `exerciseOrder`, `sets`, `reps`, `weightKg`, `restSeconds`.
- `parse_workout_status`: Chuẩn hóa trạng thái buổi tập (`PLANNED` | `COMPLETED` | `REST`).
- `select_primary_log`: Chọn bản ghi `WorkoutLog` đại diện cho một ngày.
============================================================================
"""
import math
from .input_validation import clean_optional_str, clean_str_list

VALID_WORKOUT_STATUSES = {'PLANNED', 'COMPLETED', 'REST'}
WORKOUT_STATUS_PRIORITY = {'COMPLETED': 3, 'PLANNED': 2, 'REST': 1}


def normalize_exercise_prescription(kwargs: dict) -> None:
    """Chuẩn hóa các thông số bài tập mặc định trực tiếp trong dict kwargs.

    Input: kwargs (dict) chứa exercise_order, sets, reps, weight_kg và rest_seconds.
    Output: Không trả về; sửa trực tiếp các giá trị trong kwargs (thời gian nghỉ giới hạn trong khoảng 0-600 giây).
    """
    if kwargs.get('exercise_order') is None:
        kwargs['exercise_order'] = 1
    if kwargs.get('sets') is None:
        kwargs['sets'] = 4

    reps = kwargs.get('reps')
    if reps is None or str(reps).strip() == '':
        kwargs['reps'] = '10'
    else:
        kwargs['reps'] = str(reps).strip()[:20]

    if 'weight_kg' not in kwargs:
        kwargs['weight_kg'] = 0.0
    elif kwargs.get('weight_kg') is not None:
        try:
            w_val = float(kwargs['weight_kg'])
            kwargs['weight_kg'] = w_val if (math.isfinite(w_val) and 0.0 <= w_val <= 2000.0) else 0.0
        except (ValueError, TypeError, OverflowError):
            kwargs['weight_kg'] = 0.0

    raw_rest = kwargs.get('rest_seconds')
    if raw_rest is None or raw_rest == '' or isinstance(raw_rest, bool):
        kwargs['rest_seconds'] = 90
    else:
        try:
            rest_f = float(raw_rest)
            kwargs['rest_seconds'] = min(600, max(0, int(rest_f))) if math.isfinite(rest_f) else 90
        except (ValueError, TypeError, OverflowError):
            kwargs['rest_seconds'] = 90


def normalize_exercise_record(raw: dict) -> dict:
    """Chuẩn hóa và làm sạch một bản ghi bài tập từ dữ liệu nguồn (không bao gồm ảnh/media).

    Input: raw (dict) là bản ghi thô từ bộ dữ liệu bài tập.
    Output: dict bản ghi bài tập đã làm sạch, sẵn sàng lưu vào cơ sở dữ liệu.
    """
    if not isinstance(raw, dict):
        raise ValueError(f"Expected dict exercise record, got {type(raw).__name__}")

    slug = str(raw.get('slug') or raw.get('id') or '').strip()
    name = str(raw.get('name') or '').strip()
    if not slug or not name:
        raise ValueError(f"Exercise record must include non-empty slug/id and name: {raw!r}")

    primary_raw = raw.get('primaryMuscles') if 'primaryMuscles' in raw else raw.get('primary_muscles')
    secondary_raw = raw.get('secondaryMuscles') if 'secondaryMuscles' in raw else raw.get('secondary_muscles')

    return {
        'slug': slug,
        'name': name,
        'force': clean_optional_str(raw.get('force')),
        'level': clean_optional_str(raw.get('level')),
        'mechanic': clean_optional_str(raw.get('mechanic')),
        'equipment': clean_optional_str(raw.get('equipment')),
        'category': clean_optional_str(raw.get('category')),
        'primary_muscles': clean_str_list(primary_raw),
        'secondary_muscles': clean_str_list(secondary_raw),
        'instructions': clean_str_list(raw.get('instructions')),
    }


def parse_exercise_metrics(item, path_prefix: str, idx: int):
    """Kiểm tra hợp lệ và chuẩn hóa các thông số tập luyện của một bài tập từ request API.

    Input: item (dict thông số bài tập), path_prefix (tiền tố đường dẫn báo lỗi), idx (thứ tự bắt đầu từ 1 của bài tập).
    Output: bộ (dict thông số đã chuẩn hóa | None, thông báo lỗi | None).
    """
    raw_order = item.get('exerciseOrder') if 'exerciseOrder' in item else item.get('exercise_order')
    if raw_order is None:
        order_val = idx
    else:
        try:
            if isinstance(raw_order, bool):
                return None, f'{path_prefix}[{idx - 1}].exerciseOrder must be an integer'
            order_f = float(raw_order)
            if not math.isfinite(order_f):
                return None, f'{path_prefix}[{idx - 1}].exerciseOrder must be an integer'
            order_val = int(order_f)
            if order_val <= 0 or order_val > 200:
                return None, f'{path_prefix}[{idx - 1}].exerciseOrder must be between 1 and 200'
        except (ValueError, TypeError, OverflowError):
            return None, f'{path_prefix}[{idx - 1}].exerciseOrder must be an integer'

    raw_sets = item.get('sets')
    if raw_sets is None:
        sets_val = 4
    else:
        try:
            if isinstance(raw_sets, bool):
                return None, f'{path_prefix}[{idx - 1}].sets must be an integer'
            sets_f = float(raw_sets)
            if not math.isfinite(sets_f):
                return None, f'{path_prefix}[{idx - 1}].sets must be an integer'
            sets_val = int(sets_f)
            if sets_val <= 0 or sets_val > 50:
                return None, f'{path_prefix}[{idx - 1}].sets must be between 1 and 50'
        except (ValueError, TypeError, OverflowError):
            return None, f'{path_prefix}[{idx - 1}].sets must be an integer'

    raw_weight = item.get('weightKg') if 'weightKg' in item else item.get('weight_kg')
    if raw_weight is None or raw_weight == '':
        weight_val = 0.0
    else:
        try:
            if isinstance(raw_weight, bool):
                return None, f'{path_prefix}[{idx - 1}].weightKg must be a number'
            weight_val = float(raw_weight)
            if not math.isfinite(weight_val) or weight_val < 0 or weight_val > 2000:
                return None, f'{path_prefix}[{idx - 1}].weightKg must be between 0 and 2000'
        except (ValueError, TypeError, OverflowError):
            return None, f'{path_prefix}[{idx - 1}].weightKg must be a number'

    raw_rest = item.get('restSeconds') if 'restSeconds' in item else item.get('rest_seconds')
    if raw_rest is None or raw_rest == '':
        rest_val = 90
    else:
        try:
            if isinstance(raw_rest, bool):
                return None, f'{path_prefix}[{idx - 1}].restSeconds must be an integer'
            rest_f = float(raw_rest)
            if not math.isfinite(rest_f):
                return None, f'{path_prefix}[{idx - 1}].restSeconds must be an integer'
            rest_val = int(rest_f)
            if rest_val < 0 or rest_val > 600:
                return None, f'{path_prefix}[{idx - 1}].restSeconds must be between 0 and 600'
        except (ValueError, TypeError, OverflowError):
            return None, f'{path_prefix}[{idx - 1}].restSeconds must be an integer'

    raw_reps = item.get('reps')
    reps_val = str(raw_reps).strip()[:20] if raw_reps is not None else None
    if reps_val == '':
        reps_val = None

    return {
        'exercise_order': order_val,
        'sets': sets_val,
        'reps': reps_val,
        'weight_kg': weight_val,
        'rest_seconds': rest_val,
    }, None


def parse_workout_status(raw_value, default: str = 'COMPLETED'):
    """Kiểm tra và chuẩn hóa trạng thái buổi tập theo danh sách PLANNED, COMPLETED hoặc REST.

    Input: raw_value (giá trị trạng thái thô), default (trạng thái mặc định nếu bỏ trống).
    Output: bộ (chuỗi trạng thái hợp lệ | None, thông báo lỗi | None).
    """
    if raw_value is None or str(raw_value).strip() == '':
        return default, None
    normalized = str(raw_value).strip().upper()
    if normalized not in VALID_WORKOUT_STATUSES:
        allowed = ', '.join(sorted(VALID_WORKOUT_STATUSES))
        return None, f'status must be one of: {allowed}'
    return normalized, None


def select_primary_log(logs_for_date):
    """Chọn bản ghi WorkoutLog chính đại diện cho một ngày theo thứ tự ưu tiên.

    Input: logs_for_date là danh sách các bản ghi WorkoutLog trong cùng ngày.
    Output: bản ghi ưu tiên nhất (COMPLETED > PLANNED > REST, cùng mức ưu tiên chọn ID lớn nhất) hoặc None nếu rỗng.
    """
    if not logs_for_date:
        return None
    return max(
        logs_for_date,
        key=lambda item: (
            WORKOUT_STATUS_PRIORITY.get((item.status or 'COMPLETED').upper(), 0),
            item.id or 0,
        ),
    )
