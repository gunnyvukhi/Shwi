"""
reset_db.py
Script xóa sạch toàn bộ dữ liệu và bảng hiện có, sau đó khởi tạo lại cấu trúc bảng mới từ models.py.
Chỉ hỗ trợ MySQL.
"""

import sys
from sqlalchemy import text, inspect

from models import db
from app import MySQLConnectionError, create_app


def wipe_and_recreate_database():
    """Xóa toàn bộ bảng dữ liệu cũ và khởi tạo lại cơ sở dữ liệu mới theo models.py.

    Input: Không có.
    Output: Không trả về (thao tác trực tiếp trên database và in thông tin ra console).
    """
    app = create_app()
    with app.app_context():
        engine = db.engine
        engine_name = engine.name
        print(f"[Reset DB] Active database dialect: '{engine_name}' ({engine.url})")
        if engine_name != 'mysql':
            raise RuntimeError(f"Unsupported database dialect '{engine_name}': MySQL is required.")

        try:
            with engine.connect() as conn:
                # Tắt kiểm tra khóa ngoại để xóa sạch toàn bộ bảng
                conn.execute(text("SET FOREIGN_KEY_CHECKS = 0;"))
                inspector = inspect(engine)
                tables = inspector.get_table_names()
                print(f"[Reset DB] Found existing MySQL tables: {tables}")
                for table in tables:
                    conn.execute(text(f"DROP TABLE IF EXISTS `{table}`;"))
                    print(f"[Reset DB] Dropped table '{table}'.")
                conn.execute(text("SET FOREIGN_KEY_CHECKS = 1;"))
                conn.commit()
        except Exception as e:
            print(f"[Reset DB Warning] Error during table drop: {e}")

        # Tạo lại toàn bộ các bảng
        db.create_all()
        print("[Reset DB] Created fresh MySQL database tables.")

        # Kiểm tra danh sách các bảng vừa tạo
        inspector = inspect(db.engine)
        created_tables = sorted(inspector.get_table_names())
        print(f"[Reset DB Success] Database initialized with {len(created_tables)} tables:")
        for t in created_tables:
            columns = [c['name'] for c in inspector.get_columns(t)]
            print(f"  - {t} ({len(columns)} columns: {', '.join(columns[:5])}{'...' if len(columns) > 5 else ''})")


if __name__ == '__main__':
    try:
        wipe_and_recreate_database()
    except MySQLConnectionError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
