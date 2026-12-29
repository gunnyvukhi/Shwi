import os
import logging
import re
import threading
from datetime import datetime, timezone
from typing import Any, Optional
from utils.datetime_utils import format_utc_iso

logger = logging.getLogger(__name__)

# Biến lưu trạng thái kết nối tạm thời
_init_lock = threading.Lock()
_firebase_initialized = False
_use_firebase_admin = False
_credentials = None
_VALID_RTDB_USER_ID_RE = re.compile(r'^[A-Za-z0-9_-]{1,64}$')


def _get_config() -> tuple[str, str]:
    """Lấy URL database và đường dẫn tuyệt đối tới file khóa dịch vụ Firebase.

    Input: Không có (đọc từ Config hoặc biến môi trường).
    Output: Tuple gồm (db_url, key_path).
    """
    try:
        from config import Config
        db_url = getattr(Config, 'FIREBASE_DATABASE_URL', '') or os.getenv('FIREBASE_DATABASE_URL', '')
        key_path = getattr(Config, 'FIREBASE_CREDENTIALS_PATH', '') or os.getenv('FIREBASE_CREDENTIALS_PATH', 'firebase-key.json')
    except Exception:
        db_url = os.getenv('FIREBASE_DATABASE_URL', '')
        key_path = os.getenv('FIREBASE_CREDENTIALS_PATH', 'firebase-key.json')

    db_url = (db_url or 'https://shwi-f683d-default-rtdb.asia-southeast1.firebasedatabase.app').rstrip('/')

    if not os.path.isabs(key_path):
        key_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), key_path)

    return db_url, key_path


def init_firebase():
    """Khởi tạo kết nối Firebase an toàn luồng bằng Admin SDK hoặc Google Auth REST client.

    Input: Không có.
    Output: Không trả về (cập nhật trạng thái kết nối toàn cục; bỏ qua ghi RTDB nếu thiếu file khóa).
    """
    global _firebase_initialized, _use_firebase_admin, _credentials

    if _firebase_initialized:
        return

    with _init_lock:
        if _firebase_initialized:
            return

        db_url, key_path = _get_config()

        if not os.path.exists(key_path):
            logger.warning(f"[Firebase] Key file not found: '{key_path}'. Skipping RTDB writes.")
            _firebase_initialized = True
            return

        # 1. Thử khởi tạo qua Firebase Admin SDK
        try:
            import firebase_admin
            from firebase_admin import credentials

            if not firebase_admin._apps:
                firebase_admin.initialize_app(credentials.Certificate(key_path), {'databaseURL': db_url})
            _use_firebase_admin = True
            _firebase_initialized = True
            logger.info(f"[Firebase] Admin SDK initialized for {db_url}")
            return
        except ImportError:
            pass
        except Exception as e:
            logger.warning(f"[Firebase] Admin SDK init failed ({e}). Falling back to REST.")

        # 2. Thử khởi tạo qua Google Auth REST client
        try:
            from google.oauth2 import service_account
            from google.auth.transport.requests import Request

            _credentials = service_account.Credentials.from_service_account_file(
                key_path,
                scopes=[
                    'https://www.googleapis.com/auth/userinfo.email',
                    'https://www.googleapis.com/auth/firebase.database'
                ]
            )
            _credentials.refresh(Request())
            _use_firebase_admin = False
            _firebase_initialized = True
            logger.info(f"[Firebase] REST client initialized for {db_url}")
        except Exception as e:
            logger.warning(f"[Firebase] REST client init failed ({e}). Will retry on next write.")


def _get_access_token() -> Optional[str]:
    """Lấy OAuth2 token còn hiệu lực từ thông tin xác thực đã lưu.

    Input: Không có.
    Output: Chuỗi access token nếu lấy thành công, hoặc None nếu chưa có thông tin xác thực hoặc bị lỗi.
    """
    global _credentials
    if not _credentials:
        return None
    try:
        from google.auth.transport.requests import Request
        with _init_lock:
            if not _credentials.valid:
                _credentials.refresh(Request())
            return _credentials.token
    except Exception as e:
        logger.error(f"[Firebase] Token refresh error: {e}")
        return None


def _rtdb_put(path: str, data: dict) -> bool:
    """Ghi đè dữ liệu tại đường dẫn chỉ định trên Firebase RTDB.

    Input: path (đường dẫn node trên RTDB), data (dict dữ liệu cần lưu).
    Output: True nếu ghi thành công lên Firebase RTDB, False nếu bỏ qua hoặc gặp lỗi.
    """
    init_firebase()
    db_url, _ = _get_config()

    if _use_firebase_admin:
        try:
            from firebase_admin import db as fb_db
            fb_db.reference(path).set(data)
            return True
        except Exception as e:
            logger.error(f"[Firebase Admin RTDB] PUT {path}: {e}")

    token = _get_access_token()
    if token and db_url:
        try:
            import requests
            url = f"{db_url}/{path.lstrip('/')}.json"
            res = requests.put(
                url,
                json=data,
                headers={'Authorization': f'Bearer {token}'},
                timeout=5,
            )
            if res.status_code in (200, 201):
                return True
            logger.error(f"[Firebase REST] PUT {path} failed ({res.status_code}): {res.text}")
        except Exception as e:
            logger.error(f"[Firebase REST] PUT {path}: {e}")

    return False


def _format_iso(dt_val: Any) -> str:
    """Chuyển giá trị thời gian sang chuỗi định dạng ISO UTC.

    Input: dt_val (đối tượng datetime, chuỗi thời gian hoặc giá trị khác).
    Output: Chuỗi thời gian chuẩn ISO theo múi giờ UTC.
    """
    if isinstance(dt_val, datetime):
        target = dt_val.astimezone(timezone.utc) if dt_val.tzinfo else dt_val
        return format_utc_iso(target) or datetime.now(timezone.utc).isoformat()
    if isinstance(dt_val, str) and dt_val:
        return dt_val
    return datetime.now(timezone.utc).isoformat()


def _save_metric(user_id: Any, metric: str, bpm: int, recorded_at: Any = None) -> dict:
    """Tạo dữ liệu nhịp tim và lưu lên Firebase RTDB theo từng người dùng.

    Input: user_id (ID người dùng), metric (tên chỉ số trên RTDB), bpm (nhịp tim), recorded_at (thời điểm đo, tùy chọn).
    Output: Dict dữ liệu đã lưu gồm bpm, recordedAt và updatedAt.
    """
    uid_str = str(user_id or '').strip()
    if not _VALID_RTDB_USER_ID_RE.fullmatch(uid_str):
        raise ValueError('Invalid user_id for RTDB metric path')
    now_iso = datetime.now(timezone.utc).isoformat()
    payload = {
        'bpm': bpm,
        'recordedAt': _format_iso(recorded_at),
        'updatedAt': now_iso
    }
    ok = _rtdb_put(f"users/{uid_str}/{metric}", payload)
    return {**payload, 'persisted': ok}


# ==========================================
# Các hàm ghi dữ liệu công khai
# ==========================================

def save_heart_rate(user_id: Any, bpm: int, recorded_at: Any = None) -> dict:
    """Cập nhật nhịp tim của người dùng lên Firebase RTDB."""
    return _save_metric(user_id, 'heart_rate', bpm, recorded_at)


def save_resting_heart_rate(user_id: Any, bpm: int, recorded_at: Any = None) -> dict:
    """Cập nhật nhịp tim nghỉ ngơi của người dùng lên Firebase RTDB."""
    return _save_metric(user_id, 'resting_heart_rate', bpm, recorded_at)
