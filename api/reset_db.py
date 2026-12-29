"""
reset_db.py
Script xóa sạch toàn bộ dữ liệu và bảng hiện có, sau đó khởi tạo lại cấu trúc bảng mới từ models.py.
Chỉ hỗ trợ MySQL. Tùy chọn thêm cờ `--seed` để nạp luôn dữ liệu mẫu sau khi tái tạo bảng.
"""

import argparse
import os
import sys

_BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if _BASE_DIR not in sys.path:
    sys.path.insert(0, _BASE_DIR)

from sqlalchemy import inspect, text

from app import MySQLConnectionError, create_app, init_database
from models import db


def wipe_and_recreate_database():
    """Xóa toàn bộ bảng dữ liệu cũ và khởi tạo lại cơ sở dữ liệu mới theo models.py.

    Input: Không có.
    Output: Không trả về (thao tác trực tiếp trên database và in thông tin ra console).
    """
    app = create_app(init_db=False)
    with app.app_context():
        try:
            engine = db.engine
            engine_name = engine.name
            print(f"[Reset DB] Active database dialect: '{engine_name}' ({engine.url})")
            if engine_name != 'mysql':
                raise RuntimeError(f"Unsupported database dialect '{engine_name}': MySQL is required.")

            db.session.remove()
            with engine.begin() as conn:
                inspector = inspect(conn)
                tables = inspector.get_table_names()
                print(f"[Reset DB] Found existing MySQL tables: {tables}")
                conn.execute(text("SET FOREIGN_KEY_CHECKS = 0;"))
                try:
                    for table in tables:
                        conn.execute(text(f"DROP TABLE IF EXISTS `{table}`;"))
                        print(f"[Reset DB] Dropped table '{table}'.")
                finally:
                    conn.execute(text("SET FOREIGN_KEY_CHECKS = 1;"))

            init_database(app)
            print("[Reset DB] Created fresh MySQL database tables.")

            inspector = inspect(db.engine)
            created_tables = sorted(inspector.get_table_names())
            print(f"[Reset DB Success] Database initialized with {len(created_tables)} tables:")
            for t in created_tables:
                columns = [c['name'] for c in inspector.get_columns(t)]
                print(f"  - {t} ({len(columns)} columns: {', '.join(columns[:5])}{'...' if len(columns) > 5 else ''})")
        finally:
            db.session.remove()
            db.engine.dispose()


def main():
    """Phân tích tham số dòng lệnh và thực hiện reset MySQL (tùy chọn nạp dữ liệu mẫu ngay sau đó)."""
    parser = argparse.ArgumentParser(description='Wipe and recreate Shwi MySQL tables.')
    parser.add_argument('--seed', action='store_true', help='Also run exercise & mock user seeder after reset')
    parser.add_argument('--rng-seed', type=int, default=None, help='Optional RNG seed when --seed is enabled')
    parser.add_argument('--no-realtime', action='store_true', help='Skip Firebase RTDB writes when --seed is enabled')
    args = parser.parse_args()

    try:
        wipe_and_recreate_database()
        if args.seed:
            from seed import run_seed

            app = create_app()
            with app.app_context():
                print("=" * 60)
                print("  SHWI GYM API - POST-RESET RANDOMIZED DATA SEEDER")
                print("=" * 60)
                run_seed(rng_seed=args.rng_seed, seed_realtime=not args.no_realtime)
    except MySQLConnectionError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
