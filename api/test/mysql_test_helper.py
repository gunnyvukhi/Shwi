import os
import re
import sys
from urllib.parse import quote_plus

import pymysql
from sqlalchemy import inspect, text

_API_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if _API_DIR not in sys.path:
    sys.path.insert(0, _API_DIR)

from config import Config  # noqa: E402

_TEST_DB_NAME_RE = re.compile(r'^[A-Za-z0-9_]+$')
_ENSURED_TEST_DBS: set[tuple[str, int, str, str]] = set()
_ENSURED_SCHEMAS: set[str] = set()


def get_mysql_test_uri() -> str:
    """Trả về chuỗi SQLAlchemy MySQL URI cho database kiểm thử tách biệt khỏi dữ liệu chính."""
    test_url = os.getenv('TEST_DATABASE_URL', '').strip()
    if test_url:
        lowered = test_url.lower()
        if lowered.startswith('mysql://'):
            return 'mysql+pymysql://' + test_url[len('mysql://'):]
        if lowered.startswith('mysql+pymysql://'):
            return test_url
        raise RuntimeError(
            "Unsupported TEST_DATABASE_URL: only MySQL URIs ('mysql+pymysql://...') are supported."
        )

    host = os.getenv('MYSQL_TEST_HOST', '').strip() or Config.MYSQL_HOST
    port = int(os.getenv('MYSQL_TEST_PORT', '').strip() or Config.MYSQL_PORT)
    user = os.getenv('MYSQL_TEST_USER', '').strip() or Config.MYSQL_USER
    password = os.getenv('MYSQL_TEST_PASSWORD')
    if password is None:
        password = Config.MYSQL_PASSWORD
    test_db = os.getenv('MYSQL_TEST_DB', '').strip() or Config.MYSQL_TEST_DB

    if not _TEST_DB_NAME_RE.fullmatch(test_db):
        raise RuntimeError(f"Invalid MYSQL_TEST_DB identifier: '{test_db}'")

    if test_db.lower() == (Config.MYSQL_DB or '').strip().lower():
        raise RuntimeError(
            f"Refusing to run tests against primary database '{test_db}'. "
            "Configure a separate MYSQL_TEST_DB (e.g. 'shwi_db_test')."
        )

    key = (host, port, user, test_db)
    if key not in _ENSURED_TEST_DBS:
        conn = None
        try:
            conn = pymysql.connect(
                host=host,
                port=port,
                user=user,
                password=password,
                connect_timeout=3,
            )
            with conn.cursor() as cursor:
                cursor.execute(
                    f"CREATE DATABASE IF NOT EXISTS `{test_db}` "
                    "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
                )
            _ENSURED_TEST_DBS.add(key)
        except Exception as exc:
            raise RuntimeError(
                f"Cannot connect to MySQL server at {host}:{port} to prepare test database "
                f"'{test_db}' ({exc}). Start MySQL and check credentials in api/.env."
            ) from exc
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass

    encoded_user = quote_plus(user)
    encoded_password = quote_plus(password)
    return f"mysql+pymysql://{encoded_user}:{encoded_password}@{host}:{port}/{test_db}?charset=utf8mb4"


def truncate_mysql_test_tables(db_obj) -> None:
    """Làm rỗng toàn bộ bảng trong database test MySQL và reset AUTO_INCREMENT."""
    db_obj.session.remove()
    engine = db_obj.engine
    inspector = inspect(engine)
    tables = [t for t in inspector.get_table_names() if _TEST_DB_NAME_RE.fullmatch(t)]
    if not tables:
        return
    with engine.begin() as conn:
        conn.execute(text("SET FOREIGN_KEY_CHECKS = 0;"))
        try:
            for table in tables:
                conn.execute(text(f"TRUNCATE TABLE `{table}`;"))
        finally:
            conn.execute(text("SET FOREIGN_KEY_CHECKS = 1;"))


def setup_mysql_test_db(db_obj, flask_app=None, init_fn=None) -> None:
    """Khởi tạo schema nếu chưa có và dọn sạch toàn bộ dữ liệu bảng trước mỗi test."""
    engine = db_obj.engine
    schema_key = str(engine.url)
    if init_fn is not None and flask_app is not None:
        if schema_key not in _ENSURED_SCHEMAS:
            init_fn(flask_app)
            _ENSURED_SCHEMAS.add(schema_key)
        else:
            init_fn(flask_app)
    elif schema_key not in _ENSURED_SCHEMAS:
        db_obj.create_all()
        _ENSURED_SCHEMAS.add(schema_key)
    truncate_mysql_test_tables(db_obj)


def teardown_mysql_test_db(db_obj) -> None:
    """Đóng phiên làm việc và giải phóng connection pool SQLAlchemy sau mỗi test."""
    db_obj.session.remove()
    try:
        db_obj.engine.dispose()
    except Exception:
        pass
