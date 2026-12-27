"""
seed.py
Script tạo tài khoản người dùng thử nghiệm chính và nạp dữ liệu mẫu thực tế
gắn trực tiếp với tài khoản đó để kiểm thử API ngay.
"""

import os
import sys

from app import MySQLConnectionError, create_app
from models import Exercise
from seed_exercises import DEFAULT_DATA_PATH, load_exercises_from_file, seed_exercises
from utils.auth_token_utils import generate_jwt_token
from mock_data import create_or_get_test_user, seed_mock_logs


def main():
    """Khởi tạo tài khoản thử nghiệm, nạp danh mục bài tập, dữ liệu mẫu và in JWT token ra console.

    Input: Không có.
    Output: Không trả về (lưu dữ liệu vào database và in thông tin kiểm thử ra console).
    """
    try:
        app = create_app()
    except MySQLConnectionError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    with app.app_context():
        print("=" * 60)
        print("  SHWI GYM API - TEST ACCOUNT & MOCK DATA SEEDER")
        print("=" * 60)

        # 1. Đảm bảo danh mục bài tập gốc đã được nạp vào database trước khi tạo giáo án mẫu
        if Exercise.query.count() == 0 and os.path.exists(DEFAULT_DATA_PATH):
            ex_records = load_exercises_from_file(DEFAULT_DATA_PATH)
            inserted, updated = seed_exercises(ex_records)
            print(f"[OK] Seeded Exercises Catalog: inserted={inserted}, updated={updated}")

        # 2. Tạo mới hoặc lấy lại tài khoản thử nghiệm
        user = create_or_get_test_user(
            email='testuser@shwigym.com',
            password='Password123@',
            name='Shwi Demo Athlete'
        )

        # 3. Nạp đầy đủ dữ liệu sức khỏe & tập luyện mẫu cho tài khoản
        summary = seed_mock_logs(user.id, clear_existing=True, seed_realtime=True)

        # 4. Tạo JWT token có hiệu lực 7 ngày để kiểm thử
        token = generate_jwt_token(user.id)

        print("\n[OK] Test Account Ready:")
        print(f"  - User ID     : {user.id}")
        print(f"  - Email       : {user.email}")
        print(f"  - Password    : Password123@")
        print(f"  - Verified    : {user.is_verified}")
        print(f"  - Name        : {user.name}")
        print(f"  - Target Steps: {user.get_info().target_steps}")

        print("\n[OK] Seeded Mock Data Summary:")
        for log_type, count in summary.items():
            print(f"  - {log_type:<24}: {count}")

        print("\n[OK] JWT Bearer Token (7-day validity for testing):")
        print(f"Bearer {token}")
        print("=" * 60)


if __name__ == '__main__':
    main()
