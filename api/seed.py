"""
seed.py
Script tạo tài khoản người dùng thử nghiệm và nạp dữ liệu mẫu ngẫu nhiên đa dạng
gắn trực tiếp với tài khoản đó để kiểm thử API ngay.
"""

import argparse
import os
import sys
from typing import Any

_BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if _BASE_DIR not in sys.path:
    sys.path.insert(0, _BASE_DIR)

from app import MySQLConnectionError, create_app
from mock_data import create_or_get_test_user, seed_mock_logs
from models import Exercise, db
from seed_exercises import DEFAULT_DATA_PATH, load_exercises_from_file, seed_exercises
from utils.auth_token_utils import generate_jwt_token

_GOAL_LABELS = {
    0: 'Cut (Giảm mỡ)',
    1: 'Bulk (Tăng cơ)',
    2: 'Maintain (Duy trì)',
}
_GENDER_LABELS = {
    0: 'Nam',
    1: 'Nữ',
}


def run_seed(
    *,
    email: str = 'testuser@shwigym.com',
    password: str = 'Password123@',
    name: str | None = None,
    rng_seed: int | None = None,
    seed_realtime: bool = True,
    keep_profile: bool = False,
) -> dict[str, Any]:
    """Thực thi quy trình nạp danh mục bài tập và tạo dữ liệu mẫu trong Flask app context."""
    # Đảm bảo nạp đầy đủ danh mục 880 bài tập gốc nếu DB chưa có đủ catalog
    if Exercise.query.count() < 100 and os.path.exists(DEFAULT_DATA_PATH):
        ex_records = load_exercises_from_file(DEFAULT_DATA_PATH)
        inserted, updated = seed_exercises(ex_records)
        print(f"[OK] Seeded Exercises Catalog: inserted={inserted}, updated={updated}")

    user = create_or_get_test_user(
        email=email,
        password=password,
        name=name or 'Shwi Demo Athlete',
    )

    summary = seed_mock_logs(
        user.id,
        clear_existing=True,
        seed_realtime=seed_realtime,
        rng_seed=rng_seed,
        randomize_profile=not keep_profile,
        randomize_name=(name is None and not keep_profile),
    )

    db.session.refresh(user)
    info = user.get_info()
    latest_body = user.latest_body_condition
    token = generate_jwt_token(user.id, user.token_version or 0)

    print("\n[OK] Test Account Ready:")
    print(f"  - User ID      : {user.id}")
    print(f"  - Email        : {user.email}")
    print(f"  - Password     : {'(custom --password)' if password != 'Password123@' else password}")
    print(f"  - Verified     : {user.is_verified}")
    print(f"  - Name         : {user.name}")
    print(f"  - Gender / YOB : {_GENDER_LABELS.get(info.gender, 'N/A')} / {info.yob}")
    print(f"  - Goal         : {_GOAL_LABELS.get(info.fitness_goal, 'N/A')}")
    print(f"  - Body         : {latest_body.get('weight')} kg -> {info.target_weight} kg ({latest_body.get('height')} cm)")
    print(f"  - Target Steps : {info.target_steps}")
    print(f"  - RNG Seed     : {summary.get('seed')}")

    print("\n[OK] Seeded Mock Data Summary:")
    for log_type, count in summary.items():
        if log_type == 'seed':
            continue
        print(f"  - {log_type:<24}: {count}")

    print("\n[OK] JWT Bearer Token (7-day validity for testing):")
    print(f"Bearer {token}")
    print("=" * 60)

    return {'user': user, 'summary': summary, 'token': token}


def main():
    """Đọc tham số dòng lệnh và chạy quy trình khởi tạo dữ liệu mẫu."""
    parser = argparse.ArgumentParser(
        description='Seed demo test user and randomized fitness mock logs into MySQL.'
    )
    parser.add_argument('--email', default='testuser@shwigym.com', help='Demo user email')
    parser.add_argument('--password', default='Password123@', help='Demo user password')
    parser.add_argument('--name', default=None, help='Explicit display name (default: random Vietnamese name)')
    parser.add_argument('--seed', type=int, default=None, help='Optional RNG seed for reproducible output')
    parser.add_argument('--no-realtime', action='store_true', help='Skip Firebase RTDB heart rate writes')
    parser.add_argument('--keep-profile', action='store_true', help='Preserve existing UserInfo goals/profile fields')
    args = parser.parse_args()

    try:
        app = create_app()
    except MySQLConnectionError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)

    with app.app_context():
        print("=" * 60)
        print("  SHWI GYM API - TEST ACCOUNT & RANDOMIZED DATA SEEDER")
        print("=" * 60)
        run_seed(
            email=args.email,
            password=args.password,
            name=args.name,
            rng_seed=args.seed,
            seed_realtime=not args.no_realtime,
            keep_profile=args.keep_profile,
        )


if __name__ == '__main__':
    main()
