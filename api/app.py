import logging
import os
import re
import sys

_BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if _BASE_DIR not in sys.path:
    sys.path.insert(0, _BASE_DIR)

from flask import Flask, jsonify, request
from flask_cors import CORS
import pymysql
from sqlalchemy import text, inspect

from config import Config, DEFAULT_CORS_ORIGINS
from models import db
from routes.auth import auth_bp
from routes.user import user_bp

_DB_NAME_RE = re.compile(r'^[A-Za-z0-9_]+$')


class MySQLConnectionError(RuntimeError):
    """Lỗi phát sinh khi không thể kết nối hoặc xác minh MySQL server."""


def register_security_extensions(app: Flask) -> None:
    """Gắn HTTP security headers, cache policy và JSON error handlers cho ứng dụng Flask."""

    @app.after_request
    def _apply_security_headers(response):
        response.headers.setdefault('X-Content-Type-Options', 'nosniff')
        response.headers.setdefault('X-Frame-Options', 'DENY')
        response.headers.setdefault('Referrer-Policy', 'strict-origin-when-cross-origin')
        response.headers.setdefault('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
        mimetype = (response.mimetype or '').lower()
        if (
            request.path.startswith(('/api/auth/', '/api/user/'))
            and mimetype != 'text/event-stream'
        ):
            response.headers.setdefault('Cache-Control', 'no-store')
        return response

    @app.errorhandler(404)
    def _handle_not_found(_err):
        return jsonify({'error': 'Resource not found'}), 404

    @app.errorhandler(405)
    def _handle_method_not_allowed(_err):
        return jsonify({'error': 'Method not allowed'}), 405

    @app.errorhandler(413)
    def _handle_payload_too_large(_err):
        return jsonify({'error': 'Request payload exceeds maximum allowed size'}), 413

    @app.errorhandler(500)
    def _handle_internal_error(err):
        app.logger.exception('Unhandled internal server error: %s', err)
        return jsonify({'error': 'Internal server error'}), 500


def ensure_mysql_db_exists(config_obj):
    """Đảm bảo database MySQL đích đã tồn tại trước khi Flask SQLAlchemy kết nối.

    Input: config_obj (đối tượng cấu hình chứa thông tin kết nối MySQL).
    Output: True nếu kết nối và kiểm tra/tạo database thành công, False nếu lỗi.
    """
    if not _DB_NAME_RE.fullmatch(config_obj.MYSQL_DB or ''):
        logging.error("Invalid MYSQL_DB identifier '%s'", config_obj.MYSQL_DB)
        return False
    connection = None
    try:
        connection = pymysql.connect(
            host=config_obj.MYSQL_HOST,
            port=config_obj.MYSQL_PORT,
            user=config_obj.MYSQL_USER,
            password=config_obj.MYSQL_PASSWORD,
            connect_timeout=3,
        )
        safe_db_name = config_obj.MYSQL_DB
        with connection.cursor() as cursor:
            cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{safe_db_name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")
        print(f"[MySQL] Verified database '{config_obj.MYSQL_DB}' exists on MySQL server.")
        return True
    except Exception as e:
        print(f"[MySQL Error] Could not connect to MySQL server at {config_obj.MYSQL_HOST}:{config_obj.MYSQL_PORT} ({e}).")
        return False
    finally:
        if connection is not None:
            try:
                connection.close()
            except Exception:
                pass

def init_database(app):
    """Đảm bảo tất cả bảng trong models.py đã tồn tại và có đủ cột cần thiết.

    Input: app (đối tượng ứng dụng Flask).
    Output: Không trả về (tạo bảng và bổ sung cột còn thiếu trực tiếp trong database).
    """
    with app.app_context():
        db.create_all()
        inspector = inspect(db.engine)
        existing_tables = set(inspector.get_table_names())
        for table_name in ('workout_plan_detail_ex', 'workout_log_details'):
            if table_name in existing_tables:
                col_names = {c['name'] for c in inspector.get_columns(table_name)}
                if 'rest_seconds' not in col_names:
                    db.session.execute(
                        text(f"ALTER TABLE {table_name} ADD COLUMN rest_seconds INTEGER NOT NULL DEFAULT 90")
                    )
                    db.session.commit()

        if 'meal_logs' in existing_tables:
            meal_cols = {c['name'] for c in inspector.get_columns('meal_logs')}
            meal_migrations = [
                ('meal_type', "ALTER TABLE meal_logs ADD COLUMN meal_type VARCHAR(20) DEFAULT 'snack'"),
                ('serving_desc', "ALTER TABLE meal_logs ADD COLUMN serving_desc VARCHAR(100)"),
                ('fiber', "ALTER TABLE meal_logs ADD COLUMN fiber FLOAT DEFAULT 0.0"),
                ('source', "ALTER TABLE meal_logs ADD COLUMN source VARCHAR(30) DEFAULT 'catalog'"),
            ]
            for col_name, ddl in meal_migrations:
                if col_name not in meal_cols:
                    db.session.execute(text(ddl))
                    db.session.commit()
            meal_col_info = {c['name']: c for c in inspector.get_columns('meal_logs')}
            meal_name_col = meal_col_info.get('meal_name')
            col_len = getattr(meal_name_col.get('type'), 'length', None) if meal_name_col else None
            if col_len is not None and col_len < 150:
                db.session.execute(
                    text("ALTER TABLE meal_logs MODIFY COLUMN meal_name VARCHAR(150) NOT NULL")
                )
                db.session.commit()

        if 'workout_plans' in existing_tables:
            plan_cols = {c['name'] for c in inspector.get_columns('workout_plans')}
            plan_migrations = [
                ('is_active', 'ALTER TABLE workout_plans ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 0'),
                ('activated_at', 'ALTER TABLE workout_plans ADD COLUMN activated_at DATE'),
            ]
            for col_name, ddl in plan_migrations:
                if col_name not in plan_cols:
                    db.session.execute(text(ddl))
                    db.session.commit()

        if 'workout_logs' in existing_tables:
            log_cols = {c['name'] for c in inspector.get_columns('workout_logs')}
            log_migrations = [
                ('status', "ALTER TABLE workout_logs ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED'"),
                ('is_customized', 'ALTER TABLE workout_logs ADD COLUMN is_customized BOOLEAN NOT NULL DEFAULT 0'),
            ]
            for col_name, ddl in log_migrations:
                if col_name not in log_cols:
                    db.session.execute(text(ddl))
                    db.session.commit()

        if 'users' in existing_tables:
            user_cols = {c['name'] for c in inspector.get_columns('users')}
            if 'token_version' not in user_cols:
                db.session.execute(
                    text('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0')
                )
                db.session.commit()

        if 'user_info' in existing_tables:
            info_cols = {c['name'] for c in inspector.get_columns('user_info')}
            for col_name in ('target_calories', 'target_protein', 'target_carbs', 'target_fat'):
                if col_name not in info_cols:
                    db.session.execute(
                        text(f"ALTER TABLE user_info ADD COLUMN {col_name} INTEGER")
                    )
                    db.session.commit()
        print("[DB Status] Verified all tables exist in database according to models.py.")

def register_cors(app: Flask) -> None:
    """Cấu hình CORS cho toàn bộ endpoint `/api/*` theo danh sách origin cho phép."""
    allowed_origins = app.config.get('CORS_ALLOWED_ORIGINS') or list(DEFAULT_CORS_ORIGINS)
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": allowed_origins,
                "methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                "allow_headers": [
                    "Content-Type",
                    "Authorization",
                    "X-Shwi-Client-Id",
                    "Last-Event-ID",
                    "Accept",
                ],
            }
        },
    )


def create_app(init_db: bool = True):
    """Khởi tạo và cấu hình ứng dụng Flask cùng database và các blueprint API.

    Input: init_db (bool) - có chạy kiểm tra/khởi tạo bảng lúc boot hay không (mặc định True).
    Output: Đối tượng ứng dụng Flask đã sẵn sàng chạy.
    """
    app = Flask(__name__)
    app.config.from_object(Config)
    app.config.setdefault('MAX_CONTENT_LENGTH', 8 * 1024 * 1024)

    register_cors(app)
    register_security_extensions(app)

    # Kiểm tra trạng thái database MySQL đích
    mysql_ready = ensure_mysql_db_exists(Config)

    if not mysql_ready:
        msg = (
            f"[MySQL Error] Không thể kết nối tới MySQL server tại "
            f"{Config.MYSQL_HOST}:{Config.MYSQL_PORT} (database: '{Config.MYSQL_DB}'). "
            f"Ứng dụng sẽ không khởi chạy. Vui lòng khởi động MySQL và kiểm tra cấu hình trong api/.env."
        )
        raise MySQLConnectionError(msg)

    db.init_app(app)

    # Đăng ký các blueprint API
    app.register_blueprint(auth_bp)
    app.register_blueprint(user_bp)

    @app.route('/api/health', methods=['GET'])
    def health():
        """Kiểm tra trạng thái hoạt động của API và kết nối MySQL.

        Input: Không có.
        Output: Phản hồi JSON kèm mã HTTP 200 nếu sẵn sàng, hoặc 503 nếu DB mất kết nối.
        """
        try:
            db.session.execute(text('SELECT 1'))
            return jsonify({
                'status': 'healthy',
                'service': 'Shwi Gym API',
            }), 200
        except Exception:
            app.logger.warning('Health check DB probe failed')
            return jsonify({
                'status': 'unhealthy',
                'service': 'Shwi Gym API',
            }), 503

    if init_db:
        init_database(app)

    return app

if __name__ == '__main__':
    try:
        app = create_app()
    except MySQLConnectionError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    app.run(host='0.0.0.0', port=5000, debug=bool(app.config.get('DEBUG', False)), threaded=True)
