"""
Các hàm tiện ích chuẩn hóa và định dạng dữ liệu cho tầng model / API.
Chỉ sử dụng thư viện chuẩn của Python để tránh circular import.
"""
from datetime import date, datetime, timezone


def normalize_exercise_prescription(kwargs: dict) -> None:
    """Chuẩn hóa các tham số thứ tự, số set, số rep, mức tạ và thời gian nghỉ cho bài tập."""
    if kwargs.get('exercise_order') is None:
        kwargs['exercise_order'] = 1
    if kwargs.get('sets') is None:
        kwargs['sets'] = 4

    reps = kwargs.get('reps')
    if reps is None or str(reps).strip() == '':
        kwargs['reps'] = '10'
    else:
        kwargs['reps'] = str(reps).strip()

    if 'weight_kg' not in kwargs:
        kwargs['weight_kg'] = 0.0
    elif kwargs.get('weight_kg') is not None:
        kwargs['weight_kg'] = float(kwargs['weight_kg'])

    raw_rest = kwargs.get('rest_seconds')
    if raw_rest is None or raw_rest == '':
        kwargs['rest_seconds'] = 90
    else:
        kwargs['rest_seconds'] = min(600, max(0, int(raw_rest)))


def normalize_list_fields(kwargs: dict, fields) -> None:
    """Đảm bảo các trường dạng danh sách (list) không bị None hoặc kiểu đơn."""
    for field in fields:
        value = kwargs.get(field)
        if value is None:
            kwargs[field] = []
        elif not isinstance(value, list):
            kwargs[field] = [value]


def normalize_workout_date(kwargs: dict) -> None:
    """Chuẩn hóa workout_date về kiểu datetime.date từ workout_date hoặc created_at."""
    raw_date = kwargs.get('workout_date')
    if raw_date is None:
        created_at = kwargs.get('created_at')
        if isinstance(created_at, datetime):
            kwargs['workout_date'] = created_at.date()
        elif isinstance(created_at, date):
            kwargs['workout_date'] = created_at
        else:
            kwargs['workout_date'] = datetime.now(timezone.utc).date()
    elif isinstance(raw_date, datetime):
        kwargs['workout_date'] = raw_date.date()
    elif not isinstance(raw_date, date):
        kwargs['workout_date'] = date.fromisoformat(str(raw_date).strip()[:10])


def format_utc_iso(dt) -> str | None:
    """Chuyển đổi datetime sang chuỗi ISO-8601 theo múi giờ UTC."""
    if not dt:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()
