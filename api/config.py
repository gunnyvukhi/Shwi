import logging
import os
from urllib.parse import quote_plus, unquote, urlparse
from dotenv import load_dotenv

load_dotenv()

DEFAULT_DEV_SECRET_KEY = 'super-secret-gym-key-2026-production-ready-secret-key-32bytes'
DEFAULT_CORS_ORIGINS = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost',
    'http://127.0.0.1',
]


def _parse_cloudinary_url(raw_url: str) -> tuple[str, str, str]:
    """Tách cloud_name, api_key, api_secret từ chuỗi CLOUDINARY_URL nếu có."""
    if not raw_url or not raw_url.startswith('cloudinary://'):
        return '', '', ''
    parsed = urlparse(raw_url)
    return (
        (parsed.hostname or '').strip(),
        (parsed.username or '').strip(),
        (parsed.password or '').strip(),
    )


def _parse_cors_origins(raw_origins: str, env_name: str = 'DEV') -> list[str]:
    """Tách danh sách origin hợp lệ từ biến môi trường CORS_ALLOWED_ORIGINS."""
    if not raw_origins:
        return list(DEFAULT_CORS_ORIGINS)
    origins = [item.strip().rstrip('/') for item in raw_origins.split(',') if item.strip()]
    if not origins:
        return list(DEFAULT_CORS_ORIGINS)

    if env_name != 'PROD' and all(
        urlparse(origin).hostname in {'localhost', '127.0.0.1'} for origin in origins
    ):
        merged: list[str] = []
        for candidate in [*origins, *DEFAULT_CORS_ORIGINS]:
            if candidate not in merged:
                merged.append(candidate)
        return merged

    return origins


def _resolve_mysql_password() -> str:
    """Đọc mật khẩu MySQL từ tệp secret (`MYSQL_PASSWORD_FILE`) hoặc biến `MYSQL_PASSWORD`."""
    password_file = os.getenv('MYSQL_PASSWORD_FILE', '').strip()
    if password_file and os.path.isfile(password_file):
        with open(password_file, 'r', encoding='utf-8') as f:
            return f.read().rstrip('\r\n')
    return os.getenv('MYSQL_PASSWORD', '')


def _build_database_uri(host: str, port: int, user: str, password: str, db_name: str) -> str:
    """Tạo chuỗi SQLAlchemy MySQL URI với thông tin đăng nhập đã mã hóa URL."""
    override = os.getenv('DATABASE_URL', '').strip()
    if override:
        lowered = override.lower()
        if lowered.startswith('mysql://'):
            return 'mysql+pymysql://' + override[len('mysql://'):]
        if lowered.startswith('mysql+pymysql://'):
            return override
        raise RuntimeError(
            "Unsupported DATABASE_URL: only MySQL URIs ('mysql+pymysql://...') are supported."
        )
    encoded_user = quote_plus(user)
    encoded_password = quote_plus(password)
    return f"mysql+pymysql://{encoded_user}:{encoded_password}@{host}:{port}/{db_name}?charset=utf8mb4"


def _resolve_mysql_connection(
    host: str,
    port: int,
    user: str,
    password: str,
    db_name: str,
) -> tuple[str, int, str, str, str, str]:
    """Đồng bộ URI SQLAlchemy và từng tham số MYSQL_* từ env hoặc DATABASE_URL."""
    uri = _build_database_uri(host, port, user, password, db_name)
    override = os.getenv('DATABASE_URL', '').strip()
    if not override:
        return uri, host, port, user, password, db_name
    parsed = urlparse(uri)
    resolved_host = parsed.hostname or host
    resolved_port = parsed.port or port
    resolved_user = unquote(parsed.username) if parsed.username is not None else user
    resolved_password = unquote(parsed.password) if parsed.password is not None else password
    resolved_db = (parsed.path or '').lstrip('/') or db_name
    return uri, resolved_host, resolved_port, resolved_user, resolved_password, resolved_db


_env_name = os.getenv('ENV_NAME', 'DEV').strip().upper() or 'DEV'
_debug_raw = os.getenv('DEBUG', 'False').strip().lower() in ('1', 'true', 'yes')
_secret_key = os.getenv('SECRET_KEY', '').strip() or DEFAULT_DEV_SECRET_KEY

if _env_name == 'PROD':
    if (
        _secret_key == DEFAULT_DEV_SECRET_KEY
        or _secret_key == 'change-me-to-a-long-random-secret-key'
        or len(_secret_key) < 32
    ):
        raise RuntimeError(
            'SECRET_KEY must be explicitly configured with at least 32 random characters in PROD mode.'
        )
elif _secret_key == DEFAULT_DEV_SECRET_KEY or len(_secret_key) < 32:
    logging.warning(
        '[Config Security Notice] Using default or short SECRET_KEY in %s mode. Set a strong SECRET_KEY in .env.',
        _env_name,
    )

_raw_mysql_host = os.getenv('MYSQL_HOST', 'localhost')
_raw_mysql_port = int(os.getenv('MYSQL_PORT') or 3306)
_raw_mysql_user = os.getenv('MYSQL_USER', 'root')
_raw_mysql_password = _resolve_mysql_password()
_raw_mysql_db = os.getenv('MYSQL_DB', 'shwi_db')

(
    _sqlalchemy_database_uri,
    _mysql_host,
    _mysql_port,
    _mysql_user,
    _mysql_password,
    _mysql_db,
) = _resolve_mysql_connection(
    _raw_mysql_host,
    _raw_mysql_port,
    _raw_mysql_user,
    _raw_mysql_password,
    _raw_mysql_db,
)
_mysql_test_db = os.getenv('MYSQL_TEST_DB', f'{_mysql_db}_test').strip() or f'{_mysql_db}_test'

_url_cloud_name, _url_api_key, _url_api_secret = _parse_cloudinary_url(
    os.getenv('CLOUDINARY_URL', '').strip()
)


class Config:
    """Cấu hình chung cho Flask API, kết nối database và dịch vụ bên ngoài."""

    ENV_NAME = _env_name
    DEBUG = _debug_raw and _env_name != 'PROD'
    SECRET_KEY = _secret_key
    GOOGLE_CLIENT_ID = os.getenv('GOOGLE_CLIENT_ID', '').strip()
    APPLE_CLIENT_ID = os.getenv('APPLE_CLIENT_ID', '').strip()
    CORS_ALLOWED_ORIGINS = _parse_cors_origins(os.getenv('CORS_ALLOWED_ORIGINS', ''), _env_name)

    MYSQL_HOST = _mysql_host
    MYSQL_PORT = _mysql_port
    MYSQL_USER = _mysql_user
    MYSQL_PASSWORD = _mysql_password
    MYSQL_DB = _mysql_db
    MYSQL_TEST_DB = _mysql_test_db

    SQLALCHEMY_DATABASE_URI = _sqlalchemy_database_uri
    SQLALCHEMY_ENGINE_OPTIONS = {
        'pool_pre_ping': True,
        'pool_recycle': 1800,
        'pool_timeout': 10,
    }

    # Thông tin xác thực Cloudinary Cloud Storage
    CLOUDINARY_CLOUD_NAME = os.getenv('CLOUDINARY_CLOUD_NAME', '').strip() or _url_cloud_name
    CLOUDINARY_API_KEY = os.getenv('CLOUDINARY_API_KEY', '').strip() or _url_api_key
    CLOUDINARY_API_SECRET = os.getenv('CLOUDINARY_API_SECRET', '').strip() or _url_api_secret
    CLOUDINARY_UPLOAD_PRESET = os.getenv('CLOUDINARY_UPLOAD_PRESET', '').strip()
    CLOUDINARY_FOLDER = os.getenv('CLOUDINARY_FOLDER', 'shwi/users').strip() or 'shwi/users'

    # Cấu hình Firebase Realtime Database
    FIREBASE_DATABASE_URL = os.getenv(
        'FIREBASE_DATABASE_URL',
        'https://shwi-f683d-default-rtdb.asia-southeast1.firebasedatabase.app',
    ).strip()
    FIREBASE_CREDENTIALS_PATH = os.getenv('FIREBASE_CREDENTIALS_PATH', 'firebase-key.json').strip()

    SQLALCHEMY_TRACK_MODIFICATIONS = False
