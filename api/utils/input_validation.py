"""
============================================================================
Tiện ích kiểm tra hợp lệ (Validation), ép kiểu số & làm sạch dữ liệu đầu vào
============================================================================
"""
import math


def get_json_dict(req) -> dict:
    """Đọc JSON body an toàn từ Flask request, luôn trả về `dict` (tránh 500 nếu body là list/primitive)."""
    data = req.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def clamp_int(val, default: int, min_val: int, max_val: int) -> int:
    """Ép kiểu số nguyên an toàn và giới hạn trong khoảng `[min_val, max_val]`."""
    if val is None or val == '' or isinstance(val, bool):
        return default
    try:
        parsed_f = float(val)
        if not math.isfinite(parsed_f):
            return default
        parsed = int(parsed_f)
    except (ValueError, TypeError, OverflowError):
        return default
    return max(min_val, min(max_val, parsed))


def parse_bounded_float(val, min_val: float, max_val: float) -> float | None:
    """Ép kiểu số thực hữu hạn nằm trong khoảng `[min_val, max_val]`, trả `None` nếu ngoài khoảng hoặc NaN/Inf."""
    if val is None or val == '' or isinstance(val, bool):
        return None
    try:
        parsed = float(val)
    except (ValueError, TypeError):
        return None
    if not math.isfinite(parsed) or parsed < min_val or parsed > max_val:
        return None
    return parsed


def parse_bounded_int(val, min_val: int, max_val: int) -> int | None:
    """Ép kiểu số nguyên hữu hạn nằm trong khoảng `[min_val, max_val]`, trả `None` nếu ngoài khoảng."""
    if val is None or val == '':
        return None
    try:
        if isinstance(val, bool):
            return None
        parsed_f = float(val)
        if not math.isfinite(parsed_f):
            return None
        parsed = int(parsed_f)
    except (ValueError, TypeError, OverflowError):
        return None
    if parsed < min_val or parsed > max_val:
        return None
    return parsed


def parse_float_safe(val, default=None, max_value=None):
    """Đọc số thực không âm và hữu hạn một cách an toàn từ dữ liệu đầu vào.

    Input: val là giá trị thô cần đọc; default là giá trị mặc định; max_value giới hạn trên (tùy chọn).
    Output: số thực >= 0 hữu hạn hoặc giá trị default đã kẹp trần nếu không hợp lệ.
    """
    safe_default = default
    if safe_default is not None and max_value is not None:
        try:
            if math.isfinite(float(safe_default)):
                safe_default = min(float(safe_default), float(max_value))
        except (ValueError, TypeError):
            pass

    if val is None or val == '' or isinstance(val, bool):
        return safe_default
    try:
        parsed = float(val)
        if not math.isfinite(parsed) or parsed < 0:
            return safe_default
        if max_value is not None and parsed > max_value:
            return max_value
        return parsed
    except (ValueError, TypeError):
        return safe_default


def parse_int_or_none(val, min_value: int | None = None, max_value: int | None = None):
    """Đọc số nguyên từ giá trị đầu vào, trả về None nếu thiếu hoặc ngoài khoảng hợp lệ."""
    if val is not None and val != '':
        try:
            if isinstance(val, bool):
                return None
            parsed_f = float(val)
            if not math.isfinite(parsed_f):
                return None
            parsed = int(parsed_f)
            if min_value is not None and parsed < min_value:
                return None
            if max_value is not None and parsed > max_value:
                return None
            return parsed
        except (ValueError, TypeError, OverflowError):
            pass
    return None


def parse_positive_int(
    val,
    field_name: str,
    require_truthy: bool = False,
    max_value: int | None = None,
) -> tuple[int | None, str | None]:
    """Kiểm tra và đọc trường số nguyên dương (> 0) kèm thông báo lỗi nếu sai.

    Input: val là giá trị cần kiểm tra, field_name là tên trường, require_truthy bật kiểm tra rỗng/0, max_value là trần tùy chọn.
    Output: bộ (giá trị int | None, thông báo lỗi | None).
    """
    if val is None or (require_truthy and not val):
        return None, f'{field_name} is required'
    try:
        if isinstance(val, bool):
            return None, f'{field_name} must be an integer'
        parsed_f = float(val)
        if not math.isfinite(parsed_f):
            return None, f'{field_name} must be a finite integer'
        parsed = int(parsed_f)
        if parsed <= 0:
            return None, f'{field_name} must be greater than 0'
        if max_value is not None and parsed > max_value:
            return None, f'{field_name} must not exceed {max_value}'
        return parsed, None
    except (ValueError, TypeError, OverflowError):
        return None, f'{field_name} must be an integer'


def normalize_list_fields(kwargs: dict, fields) -> None:
    """Đảm bảo các trường dạng danh sách trong kwargs luôn là kiểu list."""
    for field in fields:
        value = kwargs.get(field)
        if value is None:
            kwargs[field] = []
        elif not isinstance(value, list):
            kwargs[field] = [value]


def clean_optional_str(value) -> str | None:
    """Cắt khoảng trắng thừa ở hai đầu chuỗi tùy chọn và trả về None nếu chuỗi rỗng."""
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def clean_str_list(value) -> list[str]:
    """Chuẩn hóa một giá trị đơn hoặc danh sách thành list các chuỗi sạch khác rỗng."""
    if not value:
        return []
    if not isinstance(value, list):
        value = [value]
    return [str(item).strip() for item in value if item is not None and str(item).strip()]
