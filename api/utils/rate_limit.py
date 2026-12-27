"""
============================================================================
Giới hạn tần suất request (Rate Limiter) & khóa thử sai OTP trong bộ nhớ
============================================================================
"""
from collections import deque
from functools import wraps
import threading
import time

from flask import current_app, has_request_context, jsonify, request

_rate_lock = threading.Lock()
_rate_buckets: dict[str, deque[float]] = {}
_MAX_RATE_BUCKETS = 10_000

_otp_lock = threading.Lock()
_otp_failures: dict[tuple[str, str], tuple[int, float]] = {}
_OTP_FAILURE_TTL_SECONDS = 15 * 60


def is_rate_limit_enabled(app=None) -> bool:
    """Kiểm tra có bật giới hạn tần suất trên ứng dụng Flask hiện tại hay không."""
    target_app = app or current_app
    if target_app.config.get('TESTING') and not target_app.config.get('ENABLE_RATE_LIMIT_IN_TESTS'):
        return False
    return True


def get_client_ip() -> str:
    """Lấy địa chỉ IP client an toàn (chỉ tin X-Forwarded-For nếu bật TRUST_PROXY_HEADERS)."""
    if not has_request_context():
        return 'unknown'
    if current_app.config.get('TRUST_PROXY_HEADERS'):
        xff = request.headers.get('X-Forwarded-For', '')
        if xff:
            first = xff.split(',', 1)[0].strip()
            if first:
                return first
    return (request.remote_addr or 'unknown').strip() or 'unknown'


def _prune_rate_buckets_locked(now: float) -> None:
    """Xóa các bucket cũ khi số lượng bucket theo dõi vượt ngưỡng để tránh tràn bộ nhớ."""
    if len(_rate_buckets) <= _MAX_RATE_BUCKETS:
        return
    stale_keys = [k for k, dq in _rate_buckets.items() if not dq or dq[-1] < now - 3600]
    for k in stale_keys:
        _rate_buckets.pop(k, None)
    if len(_rate_buckets) > _MAX_RATE_BUCKETS:
        overflow = len(_rate_buckets) - (_MAX_RATE_BUCKETS // 2)
        for k in list(_rate_buckets.keys())[:overflow]:
            _rate_buckets.pop(k, None)


def check_rate_limit(bucket: str, limit: int, window_seconds: int) -> tuple[bool, int]:
    """Kiểm tra và ghi nhận một lượt gọi theo cửa sổ trượt cho `bucket`."""
    now = time.monotonic()
    cutoff = now - max(1, window_seconds)

    with _rate_lock:
        _prune_rate_buckets_locked(now)
        dq = _rate_buckets.get(bucket)
        if dq is None:
            dq = deque()
            _rate_buckets[bucket] = dq

        while dq and dq[0] <= cutoff:
            dq.popleft()

        if len(dq) >= limit:
            retry_after = max(1, int((dq[0] + window_seconds) - now) + 1)
            return False, retry_after

        dq.append(now)
        return True, 0


def rate_limit(scope: str, limit: int, window_seconds: int, key_fn=None):
    """Decorator Flask giới hạn số lượng request trong cửa sổ thời gian cho endpoint."""
    def decorator(f):
        @wraps(f)
        def wrapped(*args, **kwargs):
            if not is_rate_limit_enabled():
                return f(*args, **kwargs)

            key_part = key_fn() if callable(key_fn) else get_client_ip()
            bucket = f'{scope}:{key_part}'
            allowed, retry_after = check_rate_limit(bucket, limit, window_seconds)
            if not allowed:
                resp = jsonify({'error': 'Too many requests. Please try again later.'})
                resp.status_code = 429
                resp.headers['Retry-After'] = str(retry_after)
                return resp
            return f(*args, **kwargs)

        return wrapped

    return decorator


def record_otp_failure(email: str, purpose: str, max_attempts: int = 5) -> bool:
    """Tăng bộ đếm nhập sai OTP theo `(email, purpose)` và trả True nếu đạt ngưỡng khóa."""
    key = ((email or '').strip().lower(), (purpose or '').strip())
    now = time.monotonic()

    with _otp_lock:
        stale = [k for k, (_, ts) in _otp_failures.items() if now - ts > _OTP_FAILURE_TTL_SECONDS]
        for k in stale:
            _otp_failures.pop(k, None)

        prev_count, prev_ts = _otp_failures.get(key, (0, now))
        if now - prev_ts > _OTP_FAILURE_TTL_SECONDS:
            prev_count = 0

        next_count = prev_count + 1
        if next_count >= max_attempts:
            _otp_failures.pop(key, None)
            return True

        _otp_failures[key] = (next_count, now)
        return False


def clear_otp_failures(email: str, purpose: str) -> None:
    """Xóa bộ đếm nhập sai OTP khi xác minh thành công hoặc cấp mã OTP mới."""
    key = ((email or '').strip().lower(), (purpose or '').strip())
    with _otp_lock:
        _otp_failures.pop(key, None)


def reset_rate_limiter() -> None:
    """Đặt lại toàn bộ trạng thái rate limiter và đếm lỗi OTP (dùng trong unit test)."""
    with _rate_lock:
        _rate_buckets.clear()
    with _otp_lock:
        _otp_failures.clear()
