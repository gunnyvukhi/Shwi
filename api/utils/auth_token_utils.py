"""
============================================================================
Tiện ích xác thực tài khoản, mã OTP, JWT Token & Decorator bảo vệ Route
============================================================================

File này làm gì:
- Kiểm tra định dạng email hợp lệ và kiểm tra hạn sử dụng theo giờ UTC.
- Sinh mã OTP 6 chữ số ngẫu nhiên an toàn về mặt mật mã.
- Ký và giải mã JWT Token cho phiên đăng nhập của người dùng.
- Cung cấp hàm bọc `@token_required` kiểm tra Bearer token trên request HTTP
  và tự động truyền `current_user` vào hàm xử lý route.

Đầu vào (Input):
- Chuỗi `email`, mốc thời gian `expiry_dt`, `user_id` (`int`), chuỗi `token` JWT,
  hoặc request HTTP có header `Authorization: Bearer <token>`.

Đầu ra (Output):
- Giá trị đúng/sai (`bool`), chuỗi OTP 6 chữ số (`str`), chuỗi JWT ký HS256 (hạn 7 ngày),
  `user_id` đã giải mã (hoặc `None` nếu lỗi/hết hạn), hoặc truyền `current_user`
  vào route (trả về HTTP 401 JSON nếu thiếu/sai token).

Các hàm chính:
- `is_valid_email`: Kiểm tra email có khớp biểu thức chính quy `EMAIL_REGEX`.
- `is_expired_utc`: Kiểm tra mốc thời gian UTC đã quá hạn hay chưa.
- `generate_otp`: Tạo mã xác thực OTP gồm 6 chữ số.
- `generate_jwt_token`: Ký JWT token HS256 chứa `user_id` có thời hạn 7 ngày.
- `decode_jwt_token`: Giải mã JWT token để lấy `user_id` (trả `None` nếu không hợp lệ).
- `token_required`: Hàm bọc bảo vệ route Flask yêu cầu Bearer JWT hợp lệ.
============================================================================
"""
from datetime import datetime, timedelta, timezone
from functools import wraps
import re
import secrets

from flask import current_app, jsonify, request
import jwt

EMAIL_REGEX = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'


def is_valid_email(email: str) -> bool:
    """Kiểm tra chuỗi email có khớp định dạng EMAIL_REGEX hay không."""
    if not isinstance(email, str) or not email or len(email) > 120:
        return False
    if '\r' in email or '\n' in email:
        return False
    return bool(re.fullmatch(EMAIL_REGEX, email))


def is_expired_utc(expiry_dt) -> bool:
    """Kiểm tra mốc thời gian UTC đã quá hạn so với hiện tại hay chưa (fail-closed khi thiếu hạn).

    Input: expiry_dt (datetime | None, có thể có hoặc chưa gắn múi giờ UTC).
    Output: True nếu thiếu hạn hoặc đã quá hạn; False nếu còn hiệu lực.
    """
    if not expiry_dt:
        return True
    if expiry_dt.tzinfo is None:
        expiry_dt = expiry_dt.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) > expiry_dt


def generate_otp() -> str:
    """Tạo mã OTP ngẫu nhiên gồm 6 chữ số an toàn về mật mã."""
    return f"{secrets.randbelow(900000) + 100000}"


def generate_jwt_token(user_id: int, token_version: int = 0) -> str:
    """Tạo và ký JWT token chuẩn HS256 có thời hạn 7 ngày chứa user_id và token_version.

    Input: user_id (int) là ID của người dùng, token_version (int) là phiên bản thu hồi token.
    Output: chuỗi JWT token đã ký.
    """
    now = datetime.now(timezone.utc)
    payload = {
        'user_id': user_id,
        'tv': int(token_version or 0),
        'exp': now + timedelta(days=7),
        'iat': now,
    }
    return jwt.encode(payload, current_app.config['SECRET_KEY'], algorithm='HS256')


def decode_jwt_payload(token: str) -> dict | None:
    """Giải mã JWT token trả về payload dict (ràng buộc thuật toán HS256)."""
    try:
        payload = jwt.decode(token, current_app.config['SECRET_KEY'], algorithms=['HS256'])
        return payload if isinstance(payload, dict) else None
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        return None


def decode_jwt_token(token: str):
    """Giải mã JWT token để lấy user_id của người dùng.

    Input: token (str) là chuỗi JWT cần giải mã.
    Output: user_id nếu token hợp lệ; None nếu sai định dạng hoặc đã hết hạn.
    """
    payload = decode_jwt_payload(token)
    return payload.get('user_id') if payload else None


def token_required(f):
    """Hàm bọc route yêu cầu xác thực Bearer JWT và truyền current_user vào route.

    Input: f là hàm xử lý route Flask cần bảo vệ.
    Output: hàm đã được bọc kiểm tra token (trả về lỗi HTTP 401 JSON nếu thiếu hoặc sai token).
    """
    @wraps(f)
    def decorated(*args, **kwargs):
        """Kiểm tra header Authorization Bearer token trước khi gọi hàm xử lý route.

        Input: *args, **kwargs của request route và header Authorization từ HTTP request.
        Output: kết quả từ hàm f(current_user, ...) hoặc phản hồi JSON lỗi HTTP 401.
        """
        # Import trễ để tránh vòng lặp phụ thuộc khi models.py import các module utils thuần túy
        from models import User, db

        auth_header = request.headers.get('Authorization')
        if not auth_header:
            return jsonify({'error': 'Authorization header missing'}), 401

        parts = auth_header.split()
        if len(parts) != 2 or parts[0].lower() != 'bearer':
            return jsonify({'error': 'Invalid Authorization header format. Expected Bearer <token>'}), 401

        token = parts[1]
        payload = decode_jwt_payload(token)
        if not payload:
            return jsonify({'error': 'Invalid or expired token'}), 401

        user_id = payload.get('user_id')
        if not user_id:
            return jsonify({'error': 'Invalid or expired token'}), 401

        current_user = db.session.get(User, user_id)
        if not current_user or not current_user.is_verified:
            return jsonify({'error': 'Invalid or expired token'}), 401

        token_ver = int(payload.get('tv', 0) or 0)
        if token_ver != int(current_user.token_version or 0):
            return jsonify({'error': 'Token has been revoked. Please sign in again.'}), 401

        return f(current_user, *args, **kwargs)

    return decorated
