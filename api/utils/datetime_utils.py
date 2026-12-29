"""
============================================================================
Tiện ích đọc, chuẩn hóa & định dạng ngày, giờ và thời lượng (thư viện chuẩn)
============================================================================

File này làm gì:
- Đọc, chuẩn hóa và định dạng ngày/giờ/chuỗi ISO-8601 và thời lượng
  chỉ dùng thư viện chuẩn Python để dùng chung cho models, routes và services.

Đầu vào (Input):
- Đối tượng `datetime` / `date`, chuỗi ISO-8601 (hỗ trợ hậu tố `'Z'`).
- Chuỗi ngày `'YYYY-MM-DD'`, chuỗi giờ `'HH:MM'` hoặc `'HH:MM:SS'`.
- Dict `kwargs` chứa `workout_date`, số tháng lệch (`offset_months`), hoặc tổng số phút (`int`).

Đầu ra (Output):
- Chuỗi ISO UTC (`str | None`), đối tượng `datetime` / `date` / `time` (hoặc `None` nếu lỗi).
- Bộ `(date | None, error_message | None)`, ngày đại diện giữa tháng đã dịch chuyển (`date`).
- Chuỗi thời lượng `'XhYm'` hoặc `'Xh Ym'`, hoặc sửa trực tiếp `kwargs['workout_date']`.

Các hàm chính:
- `format_utc_iso`: Chuyển đối tượng `datetime` sang chuỗi ISO-8601 múi giờ UTC.
- `parse_iso_datetime`: Đọc chuỗi ISO-8601 (kể cả hậu tố `'Z'`) thành `datetime`.
- `parse_date_str`: Đọc chuỗi `'YYYY-MM-DD'` thành `date`.
- `parse_workout_date`: Đọc ngày tập `'YYYY-MM-DD'` kèm thông báo lỗi nếu sai định dạng.
- `resolve_today_date`: Lấy ngày từ client hoặc dùng ngày UTC hiện tại làm giá trị mặc định.
- `parse_time_str`: Đọc chuỗi giờ `'HH:MM:SS'` / `'HH:MM'` thành `datetime.time`.
- `normalize_workout_date`: Chuẩn hóa trực tiếp `kwargs['workout_date']` sang `datetime.date`.
- `calculate_month_offset`: Tính ngày giữa tháng (ngày 15) sau khi dịch `offset_months` tháng.
- `format_duration_hm`: Định dạng số phút thành `'XhYm'` hoặc `'Xh Ym'`.
============================================================================
"""
from datetime import date, datetime, time, timezone


def format_utc_iso(dt) -> str | None:
    """Chuyển đối tượng datetime sang chuỗi ISO-8601 theo múi giờ UTC.

    Input: dt (datetime | None, có thể có hoặc chưa gắn múi giờ).
    Output: chuỗi ISO-8601 múi giờ UTC hoặc None nếu thiếu dữ liệu.
    """
    if not dt:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def parse_iso_datetime(raw_value) -> datetime | None:
    """Đọc chuỗi ngày giờ chuẩn ISO-8601 (hỗ trợ hậu tố 'Z') thành datetime UTC (naive).

    Input: raw_value là chuỗi hoặc giá trị ngày giờ ISO-8601.
    Output: đối tượng datetime theo giờ UTC (naive cho MySQL DATETIME) hoặc None nếu rỗng hay sai định dạng.
    """
    if not raw_value:
        return None
    try:
        dt = datetime.fromisoformat(str(raw_value).replace('Z', '+00:00'))
        if dt.tzinfo is not None:
            dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
        return dt
    except Exception:
        return None


def parse_date_str(raw_date) -> date | None:
    """Đọc chuỗi ngày 'YYYY-MM-DD' (hoặc phần đầu chuỗi ISO) thành đối tượng date.

    Input: raw_date là chuỗi ngày cần đọc.
    Output: đối tượng date hoặc None nếu rỗng hay sai định dạng.
    """
    if not raw_date:
        return None
    try:
        return datetime.strptime(str(raw_date).split('T')[0].strip(), '%Y-%m-%d').date()
    except Exception:
        return None


def parse_workout_date(raw_value) -> tuple[date | None, str | None]:
    """Đọc chuỗi ngày tập 'YYYY-MM-DD' kèm thông báo lỗi nếu sai định dạng.

    Input: raw_value là chuỗi ngày gửi lên.
    Output: bộ (date | None, thông báo lỗi | None).
    """
    if raw_value is None or str(raw_value).strip() == '':
        return None, None
    try:
        return date.fromisoformat(str(raw_value).strip()[:10]), None
    except ValueError:
        return None, 'workoutDate must be in YYYY-MM-DD format'


def resolve_today_date(raw_value=None) -> date:
    """Đọc ngày 'YYYY-MM-DD' từ client hoặc dùng ngày UTC hiện tại làm giá trị mặc định.

    Input: raw_value (tùy chọn) là chuỗi ngày do client gửi lên.
    Output: đối tượng date hợp lệ (mặc định là ngày UTC hôm nay).
    """
    parsed, err = parse_workout_date(raw_value)
    if err or parsed is None:
        return datetime.now(timezone.utc).date()
    return parsed


def parse_time_str(raw_time) -> time | None:
    """Đọc chuỗi giờ 'HH:MM:SS' hoặc 'HH:MM' thành đối tượng datetime.time.

    Input: raw_time là chuỗi giờ cần đọc.
    Output: đối tượng datetime.time hoặc None nếu rỗng hay sai định dạng.
    """
    if not raw_time:
        return None
    text = str(raw_time).strip()
    for fmt in ('%H:%M:%S', '%H:%M'):
        try:
            return datetime.strptime(text, fmt).time()
        except ValueError:
            continue
    return None


def normalize_workout_date(kwargs: dict) -> None:
    """Chuẩn hóa trực tiếp trường kwargs['workout_date'] thành kiểu datetime.date.

    Input: kwargs (dict) chứa dữ liệu khởi tạo buổi tập (có thể gồm workout_date, created_at).
    Output: Không trả về; sửa trực tiếp giá trị kwargs['workout_date'].
    """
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


def calculate_month_offset(base_date: date, offset_months: int) -> date:
    """Tính ngày giữa tháng (ngày 15) sau khi dịch chuyển số tháng so với base_date.

    Input: base_date (date) là ngày mốc, offset_months (int) là số tháng cần cộng/trừ.
    Output: đối tượng date rơi vào ngày 15 của tháng đích.
    """
    total_m = base_date.year * 12 + base_date.month - 1 + offset_months
    y = total_m // 12
    m = total_m % 12 + 1
    return date(y, m, 15)


def format_duration_hm(total_minutes: int, space: bool = False) -> str:
    """Định dạng tổng số phút thành chuỗi giờ và phút.

    Input: total_minutes (int) là tổng số phút; space (bool) bật khoảng trắng giữa giờ và phút.
    Output: chuỗi định dạng '{h}h {m}m' (khi space=True) hoặc '{h}h{m}m'.
    """
    safe = max(0, int(total_minutes or 0))
    hours = safe // 60
    mins = safe % 60
    return f"{hours}h {mins}m" if space else f"{hours}h{mins}m"
