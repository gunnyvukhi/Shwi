# pyright: reportAttributeAccessIssue=false, reportGeneralTypeIssues=false
"""
Script nạp dữ liệu bài tập từ file JSON cục bộ (mặc định: api/data/exercises.json)
hoặc trực tiếp từ kho dữ liệu free-exercise-db vào bảng `exercises`.
"""
import argparse
import json
import os
import sys
import urllib.request

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from models import db, Exercise  # noqa: E402
from utils.workout_utils import normalize_exercise_record  # noqa: E402

FREE_EXERCISE_DB_URL = (
    'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json'
)
DEFAULT_DATA_PATH = os.path.join(BASE_DIR, 'data', 'exercises.json')

_UPDATABLE_FIELDS = (
    'name',
    'force',
    'level',
    'mechanic',
    'equipment',
    'category',
    'primary_muscles',
    'secondary_muscles',
    'instructions',
)


def load_exercises_from_file(path: str = DEFAULT_DATA_PATH) -> list[dict]:
    """Đọc và chuẩn hóa danh sách bài tập từ file JSON UTF-8.

    Input: path (đường dẫn tới file JSON bài tập).
    Output: Danh sách dict bài tập đã được chuẩn hóa.
    """
    with open(path, 'r', encoding='utf-8') as f:
        payload = json.load(f)
    if not isinstance(payload, list):
        raise ValueError(f"Expected JSON array in {path}")
    return [normalize_exercise_record(item) for item in payload]


def load_exercises_from_url(url: str = FREE_EXERCISE_DB_URL, timeout: int = 30) -> list[dict]:
    """Tải và chuẩn hóa danh sách bài tập từ URL free-exercise-db.

    Input: url (địa chỉ tải dữ liệu JSON), timeout (thời gian chờ tối đa tính bằng giây).
    Output: Danh sách dict bài tập đã được chuẩn hóa.
    """
    req = urllib.request.Request(url, headers={'User-Agent': 'Shwi-Exercise-Seeder/1.0'})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        payload = json.loads(resp.read().decode('utf-8'))
    if not isinstance(payload, list):
        raise ValueError(f"Expected JSON array from {url}")
    return [normalize_exercise_record(item) for item in payload]


def seed_exercises(records: list[dict]) -> tuple[int, int]:
    """Nạp danh sách bài tập vào bảng `exercises` theo cơ chế gọi lặp không gây trùng dựa trên `slug`.

    Input: records (danh sách dict dữ liệu bài tập).
    Output: Tuple gồm (số bản ghi thêm mới, số bản ghi cập nhật).
    """
    existing_by_slug = {ex.slug: ex for ex in Exercise.query.all()}
    inserted = 0
    updated = 0

    for raw in records:
        data = normalize_exercise_record(raw)
        existing = existing_by_slug.get(data['slug'])

        if existing is None:
            exercise = Exercise(**data)
            db.session.add(exercise)
            existing_by_slug[data['slug']] = exercise
            inserted += 1
            continue

        changed = False
        for field in _UPDATABLE_FIELDS:
            if getattr(existing, field) != data[field]:
                setattr(existing, field, data[field])
                changed = True

        if changed:
            updated += 1

    db.session.commit()
    return inserted, updated


def main():
    """Đọc tham số dòng lệnh, tải danh sách bài tập và nạp vào bảng `exercises`.

    Input: Không có (nhận tùy chọn từ tham số dòng lệnh như --file, --from-url, --url).
    Output: Không trả về (cập nhật bảng `exercises` và in thống kê ra console).
    """
    parser = argparse.ArgumentParser(description='Seed master exercises table from free-exercise-db JSON.')
    parser.add_argument(
        '--file',
        default=DEFAULT_DATA_PATH,
        help=f'Path to local JSON file (default: {DEFAULT_DATA_PATH})',
    )
    parser.add_argument(
        '--from-url',
        action='store_true',
        help='Download latest exercises.json directly from free-exercise-db GitHub.',
    )
    parser.add_argument(
        '--url',
        default=FREE_EXERCISE_DB_URL,
        help='Override remote dataset URL when using --from-url.',
    )
    args = parser.parse_args()

    if args.from_url:
        records = load_exercises_from_url(args.url)
    else:
        records = load_exercises_from_file(args.file)

    from app import MySQLConnectionError, create_app

    try:
        app = create_app()
    except MySQLConnectionError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    with app.app_context():
        db.create_all()
        inserted, updated = seed_exercises(records)
        total = Exercise.query.count()

    print(f"Exercise seed completed: inserted={inserted}, updated={updated}, total={total}")


if __name__ == '__main__':
    main()
