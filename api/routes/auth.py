import hmac
import logging
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse
from flask import Blueprint, request, jsonify, current_app
import jwt
import requests as http_requests
from sqlalchemy.exc import IntegrityError

from models import db, User
from utils.auth_token_utils import (
    generate_jwt_token,
    generate_otp,
    is_expired_utc,
    is_valid_email,
    token_required,
)
from utils.input_validation import get_json_dict
from utils.rate_limit import (
    clear_otp_failures,
    rate_limit,
    record_otp_failure,
)
from email_service import send_otp_email

from google.oauth2 import id_token as google_id_token
from google.auth.transport import requests as google_requests

auth_bp = Blueprint('auth', __name__, url_prefix='/api/auth')
logger = logging.getLogger(__name__)

MAX_PASSWORD_LEN = 128
MAX_NAME_LEN = 100
OTP_MAX_ATTEMPTS = 5
VALID_OTP_PURPOSES = {'email_verification', 'password_reset'}

_APPLE_JWKS_CLIENT: jwt.PyJWKClient | None = None


def _get_apple_jwks_client() -> jwt.PyJWKClient:
    """Lấy hoặc khởi tạo client JWKS của Apple có bật cache khóa."""
    global _APPLE_JWKS_CLIENT
    if _APPLE_JWKS_CLIENT is None:
        _APPLE_JWKS_CLIENT = jwt.PyJWKClient(
            'https://appleid.apple.com/auth/keys',
            cache_keys=True,
            timeout=5,
        )
    return _APPLE_JWKS_CLIENT


def _safe_str(val) -> str:
    """Chuyển giá trị JSON đầu vào thành chuỗi sạch, trả chuỗi rỗng nếu không phải str."""
    return val.strip() if isinstance(val, str) else ''


def _is_trusted_google_avatar(url: str) -> bool:
    """Chỉ chấp nhận URL ảnh đại diện HTTPS thuộc tên miền Google chính thức."""
    if not url or len(url) > 500:
        return False
    try:
        parsed = urlparse(url)
        host = (parsed.hostname or '').lower()
        return parsed.scheme == 'https' and (
            host == 'googleusercontent.com' or host.endswith('.googleusercontent.com')
        )
    except Exception:
        return False


def _clear_user_otp(user: User) -> None:
    """Xóa mã OTP hiện tại khỏi bản ghi người dùng sau khi xác thực hoặc vượt quá số lần thử."""
    user.otp_code = None
    user.otp_expiry = None
    user.otp_purpose = None


@auth_bp.route('/register', methods=['POST'])
@rate_limit('auth_register', limit=10, window_seconds=900)
def register():
    """Đăng ký tài khoản mới bằng email và gửi mã OTP xác minh.

    Input: Lấy name, email, password từ request JSON.
    Output: JSON thông báo đã tạo tài khoản và yêu cầu xác minh OTP (HTTP 200), hoặc lỗi 400/409.
    """
    data = get_json_dict(request)

    name = _safe_str(data.get('name'))
    email = _safe_str(data.get('email')).lower()
    raw_password = data.get('password')
    password = raw_password if isinstance(raw_password, str) else ''

    if not name or len(name) > MAX_NAME_LEN:
        return jsonify({'error': f'Name is required (1-{MAX_NAME_LEN} characters)'}), 400
    if not is_valid_email(email):
        return jsonify({'error': 'Valid email address is required'}), 400
    if len(password) < 6 or len(password) > MAX_PASSWORD_LEN:
        return jsonify({'error': f'Password must be between 6 and {MAX_PASSWORD_LEN} characters long'}), 400

    existing_user = User.query.filter_by(email=email).first()

    if existing_user and existing_user.is_verified:
        return jsonify({'error': 'An account with this email already exists'}), 409

    otp_code = generate_otp()
    otp_expiry = datetime.now(timezone.utc) + timedelta(minutes=10)

    if existing_user and not existing_user.is_verified:
        user = existing_user
        user.name = name
        user.set_password(password)
        user.otp_code = otp_code
        user.otp_expiry = otp_expiry
        user.otp_purpose = 'email_verification'
    else:
        user = User(
            name=name,
            email=email,
            is_verified=False,
            otp_code=otp_code,
            otp_expiry=otp_expiry,
            otp_purpose='email_verification',
        )
        user.set_password(password)
        db.session.add(user)

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({'error': 'An account with this email already exists'}), 409

    clear_otp_failures(email, 'email_verification')
    if not send_otp_email(email, otp_code, purpose='email_verification') and current_app.config.get('ENV_NAME') == 'PROD':
        logger.warning('[Register] Failed to dispatch verification OTP email to %s', email)

    return jsonify({
        'message': 'Account created! Please enter the 6-digit OTP code sent to your email to verify.',
        'email': email,
        'requireOtp': True,
    }), 200


@auth_bp.route('/verify-email-otp', methods=['POST'])
@rate_limit('auth_verify_otp', limit=15, window_seconds=900)
def verify_email_otp():
    """Xác minh email bằng mã OTP 6 chữ số và cấp JWT token.

    Input: Lấy email và mã otp từ request JSON.
    Output: JSON chứa token và dữ liệu user đầy đủ (HTTP 200), hoặc lỗi 400.
    """
    data = get_json_dict(request)
    email = _safe_str(data.get('email')).lower()
    otp = _safe_str(data.get('otp'))

    if not is_valid_email(email) or not otp:
        return jsonify({'error': 'Valid email and 6-digit OTP code are required'}), 400

    user = User.query.filter_by(email=email).first()
    if not user:
        return jsonify({'error': 'Invalid email or OTP code'}), 400

    if user.is_verified:
        return jsonify({'error': 'Email is already verified. Please sign in.'}), 400

    if not user.otp_code or user.otp_purpose != 'email_verification':
        return jsonify({'error': 'No active verification OTP found. Please request a new code.'}), 400

    if is_expired_utc(user.otp_expiry):
        return jsonify({'error': 'OTP code has expired. Please request a new verification code.'}), 400

    if not hmac.compare_digest(user.otp_code, otp):
        locked = record_otp_failure(email, 'email_verification', max_attempts=OTP_MAX_ATTEMPTS)
        if locked:
            _clear_user_otp(user)
            db.session.commit()
            return jsonify({'error': 'Too many invalid OTP attempts. Please request a new verification code.'}), 400
        return jsonify({'error': 'Invalid 6-digit OTP code. Please try again.'}), 400

    user.is_verified = True
    _clear_user_otp(user)
    db.session.commit()
    clear_otp_failures(email, 'email_verification')

    token = generate_jwt_token(user.id, user.token_version or 0)
    return jsonify({
        'message': 'Email verified successfully! Welcome to Shwi Gym.',
        'token': token,
        'user': user.get_full_data(),
    }), 200


@auth_bp.route('/resend-otp', methods=['POST'])
@rate_limit('auth_resend_otp', limit=5, window_seconds=900)
def resend_otp():
    """Tạo mã OTP mới và gửi lại qua email cho user (không tiết lộ trạng thái tồn tại email).

    Input: Lấy email và purpose ('email_verification' | 'password_reset') từ request JSON.
    Output: JSON thông báo chung (HTTP 200) hoặc lỗi 400 nếu input không hợp lệ.
    """
    data = get_json_dict(request)
    email = _safe_str(data.get('email')).lower()
    purpose = _safe_str(data.get('purpose') or 'email_verification') or 'email_verification'

    if not is_valid_email(email):
        return jsonify({'error': 'Valid email address is required'}), 400
    if purpose not in VALID_OTP_PURPOSES:
        return jsonify({'error': 'Invalid OTP purpose'}), 400

    generic_msg = 'If the account is eligible, a new 6-digit OTP code has been sent.'
    user = User.query.filter_by(email=email).first()
    if not user:
        return jsonify({'message': generic_msg}), 200

    if purpose == 'email_verification' and user.is_verified:
        return jsonify({'message': generic_msg}), 200

    otp_code = generate_otp()
    user.otp_code = otp_code
    user.otp_expiry = datetime.now(timezone.utc) + timedelta(minutes=10)
    user.otp_purpose = purpose
    db.session.commit()
    clear_otp_failures(email, purpose)

    send_otp_email(email, otp_code, purpose=purpose)

    return jsonify({'message': generic_msg}), 200


@auth_bp.route('/login', methods=['POST'])
@rate_limit('auth_login', limit=15, window_seconds=900)
def login():
    """Đăng nhập bằng email và mật khẩu, trả về JWT token nếu đã xác minh.

    Input: Lấy email và password từ request JSON.
    Output: JSON chứa token và dữ liệu user (HTTP 200), hoặc lỗi 400/401/403.
    """
    data = get_json_dict(request)

    email = _safe_str(data.get('email')).lower()
    raw_password = data.get('password')
    password = raw_password if isinstance(raw_password, str) else ''

    if not is_valid_email(email) or not password or len(password) > MAX_PASSWORD_LEN:
        return jsonify({'error': 'Valid email and password are required'}), 400

    user = User.query.filter_by(email=email).first()
    if not user or not user.check_password(password):
        return jsonify({'error': 'Invalid email or password'}), 401

    if not user.is_verified:
        otp_code = generate_otp()
        user.otp_code = otp_code
        user.otp_expiry = datetime.now(timezone.utc) + timedelta(minutes=10)
        user.otp_purpose = 'email_verification'
        db.session.commit()
        clear_otp_failures(email, 'email_verification')

        send_otp_email(email, otp_code, purpose='email_verification')

        return jsonify({
            'error': 'Your email address is not verified yet. A 6-digit OTP code has been sent to your email.',
            'email': email,
            'requireVerification': True,
        }), 403

    token = generate_jwt_token(user.id, user.token_version or 0)
    return jsonify({
        'message': 'Login successful',
        'token': token,
        'user': user.get_full_data(),
    }), 200


@auth_bp.route('/forgot-password', methods=['POST'])
@rate_limit('auth_forgot_password', limit=5, window_seconds=900)
def forgot_password():
    """Gửi mã OTP đặt lại mật khẩu tới email nếu tài khoản tồn tại.

    Input: Lấy email từ request JSON.
    Output: JSON xác nhận đã xử lý yêu cầu quên mật khẩu (HTTP 200), hoặc lỗi 400.
    """
    data = get_json_dict(request)
    email = _safe_str(data.get('email')).lower()

    if not is_valid_email(email):
        return jsonify({'error': 'Valid email address is required'}), 400

    response_msg = 'If an account exists with that email, a 6-digit password reset OTP code has been sent.'
    user = User.query.filter_by(email=email).first()
    if not user:
        return jsonify({'message': response_msg, 'email': email, 'requireOtp': True}), 200

    otp_code = generate_otp()
    user.otp_code = otp_code
    user.otp_expiry = datetime.now(timezone.utc) + timedelta(minutes=10)
    user.otp_purpose = 'password_reset'
    db.session.commit()
    clear_otp_failures(email, 'password_reset')

    send_otp_email(email, otp_code, purpose='password_reset')

    return jsonify({
        'message': response_msg,
        'email': email,
        'requireOtp': True,
    }), 200


@auth_bp.route('/reset-password-otp', methods=['POST'])
@rate_limit('auth_reset_otp', limit=10, window_seconds=900)
def reset_password_otp():
    """Đặt lại mật khẩu bằng email + mã OTP 6 chữ số và vô hiệu hóa toàn bộ JWT cũ.

    Input: Lấy email, otp và newPassword từ request JSON.
    Output: JSON chứa token mới và dữ liệu user (HTTP 200), hoặc lỗi 400.
    """
    data = get_json_dict(request)
    email = _safe_str(data.get('email')).lower()
    otp = _safe_str(data.get('otp'))
    raw_new_password = data.get('newPassword')
    new_password = raw_new_password if isinstance(raw_new_password, str) else ''

    if not is_valid_email(email):
        return jsonify({'error': 'Valid email address is required'}), 400
    if len(new_password) < 6 or len(new_password) > MAX_PASSWORD_LEN:
        return jsonify({'error': f'New password must be between 6 and {MAX_PASSWORD_LEN} characters long'}), 400
    if not otp:
        return jsonify({'error': '6-digit OTP code is required'}), 400

    user = User.query.filter_by(email=email).first()
    if not user or not user.otp_code or user.otp_purpose != 'password_reset':
        return jsonify({'error': 'Invalid email or OTP reset code'}), 400

    if is_expired_utc(user.otp_expiry):
        return jsonify({'error': 'OTP reset code has expired. Please request a new password reset.'}), 400

    if not hmac.compare_digest(user.otp_code, otp):
        locked = record_otp_failure(email, 'password_reset', max_attempts=OTP_MAX_ATTEMPTS)
        if locked:
            _clear_user_otp(user)
            db.session.commit()
            return jsonify({'error': 'Too many invalid OTP attempts. Please request a new password reset.'}), 400
        return jsonify({'error': 'Invalid 6-digit OTP reset code'}), 400

    user.set_password(new_password)
    user.is_verified = True
    user.token_version = int(user.token_version or 0) + 1
    _clear_user_otp(user)
    db.session.commit()
    clear_otp_failures(email, 'password_reset')

    token = generate_jwt_token(user.id, user.token_version)
    return jsonify({
        'message': 'Password reset successfully!',
        'token': token,
        'user': user.get_full_data(),
    }), 200


@auth_bp.route('/google', methods=['POST'])
@rate_limit('auth_google', limit=20, window_seconds=900)
def google_auth():
    """Đăng nhập hoặc tạo tài khoản mới qua Google OAuth token đã xác thực phía máy chủ.

    Input: Lấy idToken/credential/token hoặc accessToken từ request JSON.
    Output: JSON chứa JWT token và dữ liệu user (HTTP 200), hoặc lỗi 400/401/503.
    """
    client_id = _safe_str(current_app.config.get('GOOGLE_CLIENT_ID'))
    if not client_id:
        return jsonify({'error': 'Google authentication is not configured on the server'}), 503

    data = get_json_dict(request)
    id_token = _safe_str(data.get('idToken') or data.get('credential') or data.get('token'))
    access_token = _safe_str(data.get('accessToken') or data.get('access_token'))

    if not id_token and not access_token:
        return jsonify({'error': 'Google authentication token is required'}), 400

    google_id = None
    email = None
    name = 'Google User'
    avatar_url = None

    try:
        if id_token:
            req = google_requests.Request()
            id_info = google_id_token.verify_oauth2_token(
                id_token,
                req,
                audience=client_id,
            )
            if id_info.get('email_verified') is not True:
                return jsonify({'error': 'Google account email is not verified'}), 401
            google_id = _safe_str(id_info.get('sub'))
            email = _safe_str(id_info.get('email')).lower()
            name = (_safe_str(id_info.get('name') or id_info.get('given_name')) or 'Google User')[:MAX_NAME_LEN]
            candidate_avatar = _safe_str(id_info.get('picture'))
            if _is_trusted_google_avatar(candidate_avatar):
                avatar_url = candidate_avatar
        else:
            tokeninfo_res = http_requests.get(
                'https://oauth2.googleapis.com/tokeninfo',
                params={'access_token': access_token},
                timeout=5,
            )
            if not tokeninfo_res.ok:
                return jsonify({'error': 'Google authentication failed'}), 401
            tokeninfo = tokeninfo_res.json()
            aud_match = (tokeninfo.get('aud') == client_id) or (tokeninfo.get('azp') == client_id)
            if not aud_match:
                return jsonify({'error': 'Google authentication failed'}), 401
            if str(tokeninfo.get('email_verified')).lower() != 'true':
                return jsonify({'error': 'Google account email is not verified'}), 401

            userinfo_res = http_requests.get(
                'https://www.googleapis.com/oauth2/v3/userinfo',
                headers={'Authorization': f'Bearer {access_token}'},
                timeout=5,
            )
            if not userinfo_res.ok:
                return jsonify({'error': 'Google authentication failed'}), 401
            userinfo = userinfo_res.json()
            if not userinfo.get('email_verified'):
                return jsonify({'error': 'Google account email is not verified'}), 401

            sub_from_tokeninfo = _safe_str(tokeninfo.get('sub'))
            sub_from_userinfo = _safe_str(userinfo.get('sub'))
            if not sub_from_userinfo or (sub_from_tokeninfo and sub_from_tokeninfo != sub_from_userinfo):
                return jsonify({'error': 'Google authentication failed'}), 401

            google_id = sub_from_userinfo
            email = _safe_str(userinfo.get('email') or tokeninfo.get('email')).lower()
            name = (_safe_str(userinfo.get('name') or userinfo.get('given_name')) or 'Google User')[:MAX_NAME_LEN]
            candidate_avatar = _safe_str(userinfo.get('picture'))
            if _is_trusted_google_avatar(candidate_avatar):
                avatar_url = candidate_avatar
    except Exception as exc:
        logger.warning('[Google Auth] Verification failed: %s', type(exc).__name__)
        return jsonify({'error': 'Google authentication failed'}), 401

    if not google_id or not is_valid_email(email):
        return jsonify({'error': 'Google authentication failed'}), 401

    user = User.query.filter_by(google_id=google_id).first()
    if not user:
        user = User.query.filter_by(email=email).first()

    if user:
        if not user.google_id:
            user.google_id = google_id
        if avatar_url and not user.avatar_url:
            user.avatar_url = avatar_url
        user.is_verified = True
    else:
        user = User(
            name=name,
            email=email,
            google_id=google_id,
            avatar_url=avatar_url,
            is_verified=True,
        )
        user.set_password(secrets.token_urlsafe(24))
        db.session.add(user)

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        existing = User.query.filter_by(google_id=google_id).first() or User.query.filter_by(email=email).first()
        if not existing:
            return jsonify({'error': 'Google authentication conflict, please retry'}), 409
        user = existing

    token = generate_jwt_token(user.id, user.token_version or 0)
    return jsonify({
        'message': 'Google authentication successful',
        'token': token,
        'user': user.get_full_data(),
    }), 200


@auth_bp.route('/apple', methods=['POST'])
@rate_limit('auth_apple', limit=20, window_seconds=900)
def apple_auth():
    """Đăng nhập hoặc tạo tài khoản mới qua Apple Sign-In identity token đã xác thực chữ ký & issuer.

    Input: Lấy identityToken/id_token/token từ request JSON.
    Output: JSON chứa JWT token và dữ liệu user (HTTP 200), hoặc lỗi 400/401/503.
    """
    client_id = _safe_str(current_app.config.get('APPLE_CLIENT_ID'))
    if not client_id:
        return jsonify({'error': 'Apple authentication is not configured on the server'}), 503

    data = get_json_dict(request)
    identity_token = _safe_str(data.get('identityToken') or data.get('id_token') or data.get('token'))
    if not identity_token:
        return jsonify({'error': 'Apple identity token is required'}), 400

    name = (_safe_str(data.get('name')) or 'Apple User')[:MAX_NAME_LEN]

    try:
        jwks_client = _get_apple_jwks_client()
        signing_key = jwks_client.get_signing_key_from_jwt(identity_token)
        payload = jwt.decode(
            identity_token,
            signing_key.key,
            algorithms=['RS256'],
            audience=client_id,
            issuer='https://appleid.apple.com',
        )
        apple_id = _safe_str(payload.get('sub'))
        token_email = _safe_str(payload.get('email')).lower()
        email_verified = str(payload.get('email_verified', '')).lower() == 'true' or payload.get('email_verified') is True
    except Exception as exc:
        logger.warning('[Apple Auth] Verification failed: %s', type(exc).__name__)
        return jsonify({'error': 'Apple authentication failed'}), 401

    if not apple_id:
        return jsonify({'error': 'Apple authentication failed'}), 401

    user = User.query.filter_by(apple_id=apple_id).first()
    if not user and token_email and email_verified and is_valid_email(token_email):
        user = User.query.filter_by(email=token_email).first()

    if user:
        if not user.apple_id:
            user.apple_id = apple_id
        user.is_verified = True
    else:
        assigned_email = (
            token_email
            if (token_email and email_verified and is_valid_email(token_email))
            else f"{apple_id}@privaterelay.appleid.com"
        )
        user = User(
            name=name,
            email=assigned_email,
            apple_id=apple_id,
            is_verified=True,
        )
        user.set_password(secrets.token_urlsafe(24))
        db.session.add(user)

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        existing = User.query.filter_by(apple_id=apple_id).first()
        if not existing and token_email and email_verified and is_valid_email(token_email):
            existing = User.query.filter_by(email=token_email).first()
        if not existing:
            return jsonify({'error': 'Apple authentication conflict, please retry'}), 409
        user = existing

    token = generate_jwt_token(user.id, user.token_version or 0)
    return jsonify({
        'message': 'Apple authentication successful',
        'token': token,
        'user': user.get_full_data(),
    }), 200


@auth_bp.route('/change-password', methods=['POST'])
@token_required
@rate_limit('auth_change_password', limit=10, window_seconds=900)
def change_password(current_user):
    """Đổi mật khẩu cho user đang đăng nhập, vô hiệu hóa JWT cũ và cấp JWT mới.

    Input: current_user từ token và currentPassword, newPassword từ request JSON.
    Output: JSON thông báo đổi mật khẩu thành công kèm token mới (HTTP 200), hoặc lỗi 400.
    """
    data = get_json_dict(request)
    raw_current = data.get('currentPassword')
    raw_new = data.get('newPassword')
    current_password = raw_current if isinstance(raw_current, str) else ''
    new_password = raw_new if isinstance(raw_new, str) else ''

    if not current_password or len(current_password) > MAX_PASSWORD_LEN:
        return jsonify({'error': 'Current password is required'}), 400
    if len(new_password) < 6 or len(new_password) > MAX_PASSWORD_LEN:
        return jsonify({'error': f'New password must be between 6 and {MAX_PASSWORD_LEN} characters long'}), 400
    if not current_user.check_password(current_password):
        return jsonify({'error': 'Current password is incorrect'}), 400

    current_user.set_password(new_password)
    current_user.token_version = int(current_user.token_version or 0) + 1
    db.session.commit()

    new_token = generate_jwt_token(current_user.id, current_user.token_version)
    return jsonify({
        'message': 'Password updated successfully',
        'token': new_token,
    }), 200
