# pyright: reportAttributeAccessIssue=false, reportGeneralTypeIssues=false
"""
Script seed dữ liệu bài tập từ file JSON local (mặc định: api/data/exercises.json)
hoặc trực tiếp từ repository free-exercise-db vào bảng `exercises`.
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


def _clean_optional_str(value):
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _clean_str_list(value):
    if not value:
        return []
    if not isinstance(value, list):
        value = [value]
    return [str(item).strip() for item in value if item is not None and str(item).strip()]


def normalize_exercise_record(raw: dict) -> dict:
    """Chuẩn hóa 1 bản ghi bài tập (bỏ qua hoàn toàn trường hình ảnh/video)."""
    if not isinstance(raw, dict):
        raise ValueError(f"Expected dict exercise record, got {type(raw).__name__}")

    slug = str(raw.get('slug') or raw.get('id') or '').strip()
    name = str(raw.get('name') or '').strip()
    if not slug or not name:
        raise ValueError(f"Exercise record must include non-empty slug/id and name: {raw!r}")

    primary_raw = raw.get('primaryMuscles') if 'primaryMuscles' in raw else raw.get('primary_muscles')
    secondary_raw = raw.get('secondaryMuscles') if 'secondaryMuscles' in raw else raw.get('secondary_muscles')

    return {
        'slug': slug,
        'name': name,
        'force': _clean_optional_str(raw.get('force')),
        'level': _clean_optional_str(raw.get('level')),
        'mechanic': _clean_optional_str(raw.get('mechanic')),
        'equipment': _clean_optional_str(raw.get('equipment')),
        'category': _clean_optional_str(raw.get('category')),
        'primary_muscles': _clean_str_list(primary_raw),
        'secondary_muscles': _clean_str_list(secondary_raw),
        'instructions': _clean_str_list(raw.get('instructions')),
    }


def load_exercises_from_file(path: str = DEFAULT_DATA_PATH) -> list[dict]:
    """Đọc và chuẩn hóa danh sách bài tập từ file JSON UTF-8."""
    with open(path, 'r', encoding='utf-8') as f:
        payload = json.load(f)
    if not isinstance(payload, list):
        raise ValueError(f"Expected JSON array in {path}")
    return [normalize_exercise_record(item) for item in payload]


def load_exercises_from_url(url: str = FREE_EXERCISE_DB_URL, timeout: int = 30) -> list[dict]:
    """Tải và chuẩn hóa danh sách bài tập từ URL free-exercise-db."""
    req = urllib.request.Request(url, headers={'User-Agent': 'Shwi-Exercise-Seeder/1.0'})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        payload = json.loads(resp.read().decode('utf-8'))
    if not isinstance(payload, list):
        raise ValueError(f"Expected JSON array from {url}")
    return [normalize_exercise_record(item) for item in payload]


def seed_exercises(records: list[dict]) -> tuple[int, int]:
    """
    Seed danh sách bài tập vào bảng `exercises` theo cơ chế idempotent theo `slug`.
    Trả về tuple `(inserted_count, updated_count)`.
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

    from app import create_app

    app = create_app()
    with app.app_context():
        db.create_all()
        inserted, updated = seed_exercises(records)
        total = Exercise.query.count()

    print(f"Exercise seed completed: inserted={inserted}, updated={updated}, total={total}")


if __name__ == '__main__':
    main()
