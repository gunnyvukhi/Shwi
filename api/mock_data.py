"""
mock_data.py
Module cung cấp các hàm tạo tài khoản thử nghiệm và dữ liệu mẫu đa dạng, chân thực
khớp 100% với cấu trúc bảng trong models.py và luồng dữ liệu Frontend hiện tại.
Mỗi lần gọi seed_mock_logs mặc định sinh một bộ dữ liệu ngẫu nhiên mới hoàn toàn.
"""

from datetime import date, datetime, timedelta, timezone
import os
import random
import secrets
from typing import Any

from models import (
    BodyConditionLog,
    Exercise,
    MealLog,
    SleepLog,
    StepLog,
    WorkoutLog,
    WorkoutPlan,
    WorkoutPlanDetail,
    WorkoutPlanDetailEx,
    User,
    db,
)
import firebase_service
from seed_exercises import DEFAULT_DATA_PATH, load_exercises_from_file
from utils.datetime_utils import calculate_month_offset
from utils.nutrition_utils import compute_nutrition_targets, load_food_catalog

# 52 bài tập cốt lõi đã kiểm chứng tồn tại trong api/data/exercises.json:
# (slug, name, primary_muscles, equipment, mechanic, force, level)
_SEED_EXERCISE_DEFS: tuple[tuple[str, str, list[str], str, str, str, str], ...] = (
    # Chest
    ('Barbell_Bench_Press_-_Medium_Grip', 'Barbell Bench Press - Medium Grip', ['chest'], 'barbell', 'compound', 'push', 'beginner'),
    ('Barbell_Incline_Bench_Press_-_Medium_Grip', 'Barbell Incline Bench Press - Medium Grip', ['chest'], 'barbell', 'compound', 'push', 'intermediate'),
    ('Incline_Dumbbell_Press', 'Incline Dumbbell Press', ['chest'], 'dumbbell', 'compound', 'push', 'beginner'),
    ('Dumbbell_Bench_Press', 'Dumbbell Bench Press', ['chest'], 'dumbbell', 'compound', 'push', 'beginner'),
    ('Dumbbell_Flyes', 'Dumbbell Flyes', ['chest'], 'dumbbell', 'isolation', 'push', 'beginner'),
    ('Cable_Crossover', 'Cable Crossover', ['chest'], 'cable', 'isolation', 'push', 'beginner'),
    ('Dips_-_Chest_Version', 'Dips - Chest Version', ['chest'], 'other', 'compound', 'push', 'intermediate'),
    ('Pushups', 'Pushups', ['chest'], 'body only', 'compound', 'push', 'beginner'),
    # Shoulders
    ('Barbell_Shoulder_Press', 'Barbell Shoulder Press', ['shoulders'], 'barbell', 'compound', 'push', 'intermediate'),
    ('Standing_Military_Press', 'Standing Military Press', ['shoulders'], 'barbell', 'compound', 'push', 'intermediate'),
    ('Arnold_Dumbbell_Press', 'Arnold Dumbbell Press', ['shoulders'], 'dumbbell', 'compound', 'push', 'intermediate'),
    ('Dumbbell_Shoulder_Press', 'Dumbbell Shoulder Press', ['shoulders'], 'dumbbell', 'compound', 'push', 'intermediate'),
    ('Side_Lateral_Raise', 'Side Lateral Raise', ['shoulders'], 'dumbbell', 'isolation', 'push', 'beginner'),
    ('Cable_Seated_Lateral_Raise', 'Cable Seated Lateral Raise', ['shoulders'], 'cable', 'isolation', 'pull', 'beginner'),
    ('Face_Pull', 'Face Pull', ['shoulders'], 'cable', 'compound', 'pull', 'beginner'),
    ('Cable_Rear_Delt_Fly', 'Cable Rear Delt Fly', ['shoulders'], 'cable', 'isolation', 'pull', 'intermediate'),
    # Triceps
    ('Triceps_Pushdown', 'Triceps Pushdown', ['triceps'], 'cable', 'isolation', 'push', 'beginner'),
    ('Triceps_Pushdown_-_Rope_Attachment', 'Triceps Pushdown - Rope Attachment', ['triceps'], 'cable', 'isolation', 'push', 'beginner'),
    ('Dips_-_Triceps_Version', 'Dips - Triceps Version', ['triceps'], 'body only', 'compound', 'push', 'beginner'),
    ('EZ-Bar_Skullcrusher', 'EZ-Bar Skullcrusher', ['triceps'], 'e-z curl bar', 'isolation', 'push', 'beginner'),
    ('Close-Grip_Barbell_Bench_Press', 'Close-Grip Barbell Bench Press', ['triceps'], 'barbell', 'compound', 'push', 'beginner'),
    # Back & Lats
    ('Barbell_Deadlift', 'Barbell Deadlift', ['lower back'], 'barbell', 'compound', 'pull', 'intermediate'),
    ('Sumo_Deadlift', 'Sumo Deadlift', ['hamstrings'], 'barbell', 'compound', 'pull', 'intermediate'),
    ('Pullups', 'Pullups', ['lats'], 'body only', 'compound', 'pull', 'beginner'),
    ('Chin-Up', 'Chin-Up', ['lats'], 'body only', 'compound', 'pull', 'beginner'),
    ('Wide-Grip_Lat_Pulldown', 'Wide-Grip Lat Pulldown', ['lats'], 'cable', 'compound', 'pull', 'beginner'),
    ('Close-Grip_Front_Lat_Pulldown', 'Close-Grip Front Lat Pulldown', ['lats'], 'cable', 'compound', 'pull', 'beginner'),
    ('Bent_Over_Barbell_Row', 'Bent Over Barbell Row', ['middle back'], 'barbell', 'compound', 'pull', 'beginner'),
    ('Seated_Cable_Rows', 'Seated Cable Rows', ['middle back'], 'cable', 'compound', 'pull', 'beginner'),
    ('One-Arm_Dumbbell_Row', 'One-Arm Dumbbell Row', ['middle back'], 'dumbbell', 'compound', 'pull', 'beginner'),
    ('T-Bar_Row_with_Handle', 'T-Bar Row with Handle', ['middle back'], 'barbell', 'compound', 'pull', 'beginner'),
    # Biceps
    ('Barbell_Curl', 'Barbell Curl', ['biceps'], 'barbell', 'isolation', 'pull', 'beginner'),
    ('Dumbbell_Bicep_Curl', 'Dumbbell Bicep Curl', ['biceps'], 'dumbbell', 'isolation', 'pull', 'beginner'),
    ('Hammer_Curls', 'Hammer Curls', ['biceps'], 'dumbbell', 'isolation', 'pull', 'beginner'),
    ('Incline_Dumbbell_Curl', 'Incline Dumbbell Curl', ['biceps'], 'dumbbell', 'isolation', 'pull', 'beginner'),
    ('Preacher_Curl', 'Preacher Curl', ['biceps'], 'barbell', 'isolation', 'pull', 'beginner'),
    # Legs
    ('Barbell_Squat', 'Barbell Squat', ['quadriceps'], 'barbell', 'compound', 'push', 'intermediate'),
    ('Barbell_Full_Squat', 'Barbell Full Squat', ['quadriceps'], 'barbell', 'compound', 'push', 'intermediate'),
    ('Front_Barbell_Squat', 'Front Barbell Squat', ['quadriceps'], 'barbell', 'compound', 'push', 'expert'),
    ('Romanian_Deadlift', 'Romanian Deadlift', ['hamstrings'], 'barbell', 'compound', 'pull', 'intermediate'),
    ('Leg_Press', 'Leg Press', ['quadriceps'], 'machine', 'compound', 'push', 'beginner'),
    ('Leg_Extensions', 'Leg Extensions', ['quadriceps'], 'machine', 'isolation', 'push', 'beginner'),
    ('Lying_Leg_Curls', 'Lying Leg Curls', ['hamstrings'], 'machine', 'isolation', 'pull', 'beginner'),
    ('Seated_Leg_Curl', 'Seated Leg Curl', ['hamstrings'], 'machine', 'isolation', 'pull', 'beginner'),
    ('Dumbbell_Lunges', 'Dumbbell Lunges', ['quadriceps'], 'dumbbell', 'compound', 'push', 'beginner'),
    ('Barbell_Hip_Thrust', 'Barbell Hip Thrust', ['glutes'], 'barbell', 'compound', 'push', 'intermediate'),
    ('Standing_Calf_Raises', 'Standing Calf Raises', ['calves'], 'machine', 'isolation', 'push', 'beginner'),
    ('Seated_Calf_Raise', 'Seated Calf Raise', ['calves'], 'machine', 'isolation', 'push', 'beginner'),
    # Core
    ('Plank', 'Plank', ['abdominals'], 'body only', 'isolation', 'static', 'beginner'),
    ('Cable_Crunch', 'Cable Crunch', ['abdominals'], 'cable', 'isolation', 'pull', 'beginner'),
    ('Hanging_Leg_Raise', 'Hanging Leg Raise', ['abdominals'], 'body only', 'isolation', 'pull', 'intermediate'),
    ('Russian_Twist', 'Russian Twist', ['abdominals'], 'body only', 'compound', 'pull', 'intermediate'),
)

_PROGRESSIVE_TRACKED_SLUGS = {
    'Barbell_Bench_Press_-_Medium_Grip',
    'Barbell_Squat',
    'Barbell_Full_Squat',
    'Barbell_Deadlift',
    'Sumo_Deadlift',
    'Wide-Grip_Lat_Pulldown',
    'Close-Grip_Front_Lat_Pulldown',
    'Barbell_Shoulder_Press',
    'Standing_Military_Press',
    'Bent_Over_Barbell_Row',
    'T-Bar_Row_with_Handle',
    'Romanian_Deadlift',
    'Leg_Press',
    'Barbell_Hip_Thrust',
}

_MALE_ATHLETE_NAMES = (
    'Nguyễn Minh Khôi',
    'Trần Gia Bảo',
    'Phạm Hoàng Nam',
    'Đặng Quốc Huy',
    'Bùi Đức Thịnh',
    'Lê Tuấn Kiệt',
    'Vũ Quang Minh',
    'Hoàng Nhật Duy',
)

_FEMALE_ATHLETE_NAMES = (
    'Lê Thảo Vy',
    'Vũ Khánh Linh',
    'Hoàng Minh Anh',
    'Nguyễn Ngọc Hân',
    'Trần Bảo Châu',
    'Phạm Quỳnh Nhi',
    'Đỗ Thu Trang',
    'Ngô Gia Hân',
)

_GOAL_BIOS: dict[int, tuple[str, ...]] = {
    0: (
        'Cutting phase • High-protein nutrition & progressive compound training',
        'Lean recomposition • Tracking daily deficit, 10k+ steps & strength retention',
        'Giảm mỡ giữ cơ • Kỷ luật macro mỗi ngày và tối ưu phục hồi',
        'Summer cut block • Steady cardio volume & barbell progression',
    ),
    1: (
        'Clean lean bulk • Progressive overload on core barbell lifts',
        'Strength & hypertrophy block • Tracking surplus calories & 1RM PRs',
        'Tăng cơ nạc bền vững • Ưu tiên giấc ngủ sâu và vượt ngưỡng tạ',
        'Powerbuilding focus • Building upper-body thickness & squat numbers',
    ),
    2: (
        'Athletic maintenance • Balanced strength, mobility & metabolic health',
        'Consistency over intensity • Daily movement, clean eats & solid sleep',
        'Duy trì vóc dáng cân đối • Tập trung kỹ thuật chuẩn và sức bền',
        'Hybrid fitness • Keeping body weight dialed in while chasing PRs',
    ),
}

_SESSION_NOTES: tuple[str, ...] = (
    'Tạ đầm tay, form ổn định ở set cuối.',
    'Tăng nhẹ mức tạ so với tuần trước, giữ rest đúng nhịp.',
    'Ngủ đủ nên phục hồi tốt, RIR 1-2 ở bài compound.',
    'Pump tốt, kiểm soát pha eccentric 3 giây.',
    'Hơi mỏi lưng dưới nhưng hoàn thành đủ volume mục tiêu.',
    'Grip chắc hơn, phá ngưỡng rep ở hiệp cuối.',
)

_BREAKFAST_TEMPLATES: tuple[tuple[tuple[str, float], ...], ...] = (
    (('pho-bo-tai', 1.0), ('ca-phe-den-da', 1.0)),
    (('banh-mi-op-la', 1.0), ('sua-tuoi-khong-duong', 1.0)),
    (('yen-mach', 1.0), ('whey-protein', 1.0), ('chuoi', 1.0)),
    (('pho-ga', 1.0), ('trung-ga-luoc', 1.0)),
    (('xoi-ga', 1.0), ('sua-dau-nanh', 1.0)),
    (('banh-mi-ga-xe', 1.0), ('ca-phe-sua-da', 1.0)),
    (('banh-mi-nguyen-cam', 1.0), ('trung-op-la', 2.0), ('nuoc-cam-ep', 1.0)),
    (('granola-ngu-coc', 1.0), ('sua-chua-hy-lap', 1.0), ('viet-quat', 1.0)),
    (('hu-tieu-nam-vang', 1.0), ('sua-protein-hop', 1.0)),
    (('banh-cuon', 1.0), ('trung-ga-luoc', 1.0), ('nuoc-dua-tuoi', 1.0)),
)

_LUNCH_TEMPLATES: tuple[tuple[tuple[str, float], ...], ...] = (
    (('com-tam-suon-bi-cha', 1.0), ('dua-chuot', 1.0)),
    (('bun-bo-hue', 1.0), ('goi-cuon-tom-thit', 1.0)),
    (('bun-cha-ha-noi', 1.0), ('thanh-long', 1.0)),
    (('com-ga-xoi-mo', 1.0), ('ca-chua', 1.0)),
    (('bun-thit-nuong', 1.0), ('trung-ga-luoc', 1.0)),
    (('poke-bowl-ca-hoi', 1.0), ('edamame-dau-nanh', 1.0)),
    (('mi-quang', 1.0), ('trung-ga-luoc', 1.0)),
    (('cao-lau-hoi-an', 1.0), ('dua-hau', 1.0)),
    (('com-ca-kho-to', 1.0), ('rau-cai-luoc', 1.0)),
    (('bo-ne-bit-tet', 1.0), ('salad-uc-ga', 0.75)),
    (('com-rang-dua-bo', 1.0), ('kim-chi', 1.0)),
    (('mi-xao-bo', 1.0), ('ca-chua', 1.0)),
)

_SNACK_TEMPLATES: tuple[tuple[tuple[str, float], ...], ...] = (
    (('whey-protein', 1.0), ('chuoi', 1.0)),
    (('protein-bar', 1.0), ('cam-tuoi', 1.0)),
    (('sua-chua-hy-lap', 1.0), ('hanh-nhan', 0.75)),
    (('sua-protein-hop', 1.0), ('tao', 1.0)),
    (('banh-gao-lut', 1.0), ('bo-dau-phong', 1.0)),
    (('edamame-dau-nanh', 1.0), ('oi-tuoi', 1.0)),
    (('oc-cho', 1.0), ('kiwi', 1.0)),
    (('qua-bo', 1.0), ('so-co-la-den', 0.75)),
    (('hat-dieu', 1.0), ('xoai-chin', 1.0)),
    (('sua-chua-hop', 1.0), ('whey-protein', 1.0)),
)

_DINNER_TEMPLATES: tuple[tuple[tuple[str, float], ...], ...] = (
    (('uc-ga-ap-chao', 1.5), ('com-gao-lut', 1.0), ('bong-cai-xanh', 1.25)),
    (('ca-hoi-ap-chao', 1.5), ('khoai-lang-luoc', 1.25), ('mang-tay-ap-chao', 1.0)),
    (('thit-bo-nac', 1.5), ('com-trang', 1.0), ('dau-co-ve-luoc', 1.0)),
    (('ca-basa-ro-phi', 1.75), ('hat-diem-mach-quinoa', 1.0), ('rau-cai-luoc', 1.0)),
    (('thit-bo-xao-bong-cai', 1.5), ('com-gao-lut', 1.0), ('kim-chi', 1.0)),
    (('thit-heo-nac-luoc', 1.5), ('canh-chua-ca-loc', 1.0), ('com-trang', 1.0)),
    (('dui-ga-nuong', 1.5), ('khoai-tay-luoc', 1.25), ('dau-bap-luoc', 1.0)),
    (('mi-spaghetti-sot-bo-bam', 1.0), ('salad-uc-ga', 0.75)),
    (('sushi-ca-hoi', 1.25), ('edamame-dau-nanh', 1.0)),
    (('cha-ca-la-vong', 1.0), ('bun-tuoi', 1.0), ('dua-chuot', 1.0)),
    (('uc-ga-luoc', 1.75), ('ngo-luoc', 1.0), ('rau-muong-xao-toi', 1.0)),
    (('ca-thu-nuong', 1.5), ('com-gao-lut', 1.0), ('bong-cai-xanh', 1.0)),
)

_FULL_EXERCISE_INDEX_CACHE: dict[str, dict[str, Any]] | None = None


def _to_naive_utc(dt: datetime) -> datetime:
    """Chuẩn hóa đối tượng datetime về UTC không kèm tzinfo để tương thích MySQL DATETIME."""
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _round_plate(weight: float, step: float = 2.5, minimum: float = 5.0) -> float:
    """Làm tròn mức tạ theo bội số bánh tạ thực tế ngoài phòng tập."""
    if weight <= 0:
        return 0.0
    snapped = round(float(weight) / step) * step
    return round(max(minimum, snapped), 1)


def _quantize_scale(raw_scale: float) -> float:
    """Quy tròn hệ số khẩu phần ăn về các mức tự nhiên (0.75, 1.0, 1.25, 1.5, 1.75, 2.0)."""
    choices = (0.75, 1.0, 1.25, 1.5, 1.75, 2.0)
    return min(choices, key=lambda c: abs(c - raw_scale))


def _load_full_exercise_index() -> dict[str, dict[str, Any]]:
    """Đọc danh mục 880 bài tập từ exercises.json (cache trong bộ nhớ tiến trình)."""
    global _FULL_EXERCISE_INDEX_CACHE
    if _FULL_EXERCISE_INDEX_CACHE is None:
        index: dict[str, dict[str, Any]] = {}
        if os.path.exists(DEFAULT_DATA_PATH):
            try:
                for rec in load_exercises_from_file(DEFAULT_DATA_PATH):
                    slug = rec.get('slug')
                    if slug:
                        index[slug] = rec
            except Exception:
                index = {}
        _FULL_EXERCISE_INDEX_CACHE = index
    return _FULL_EXERCISE_INDEX_CACHE


def _resolve_seed_exercises(slugs: list[str] | tuple[str, ...] | None = None) -> dict[str, Exercise]:
    """Lấy danh sách các bài tập từ DB, tự bổ sung từ catalog hoặc định nghĩa chuẩn nếu thiếu."""
    target_slugs = list(dict.fromkeys(slugs or [item[0] for item in _SEED_EXERCISE_DEFS]))
    existing = {ex.slug: ex for ex in Exercise.query.filter(Exercise.slug.in_(target_slugs)).all()}

    missing = [s for s in target_slugs if s not in existing]
    if not missing:
        return existing

    catalog_index = _load_full_exercise_index()
    fallback_by_slug = {item[0]: item for item in _SEED_EXERCISE_DEFS}

    created_any = False
    for slug in missing:
        rec = catalog_index.get(slug)
        if rec is not None:
            ex = Exercise(**rec)
        else:
            meta = fallback_by_slug.get(slug)
            if not meta:
                continue
            _, name, primary_muscles, equipment, mechanic, force, level = meta
            ex = Exercise(
                slug=slug,
                name=name,
                category='strength',
                equipment=equipment,
                mechanic=mechanic,
                force=force,
                level=level,
                primary_muscles=primary_muscles,
                secondary_muscles=[],
                instructions=[],
            )
        db.session.add(ex)
        existing[slug] = ex
        created_any = True

    if created_any:
        db.session.flush()
    return existing


def _load_seed_food_catalog() -> dict[str, dict]:
    """Nạp danh mục món ăn từ nutrition_utils để tạo MealLog chân thực."""
    return {
        item['id']: item
        for item in load_food_catalog()
        if isinstance(item, dict) and item.get('id')
    }


def create_or_get_test_user(
    email: str = 'test@email.com',
    password: str = '12345@',
    name: str | None = 'Shwi Demo Athlete',
) -> User:
    """Tạo mới hoặc lấy lại tài khoản người dùng thử nghiệm với đầy đủ thông tin hồ sơ.

    Input: email (địa chỉ email tài khoản), password (mật khẩu đăng nhập), name (tên hiển thị).
    Output: Đối tượng User đã được xác thực và cập nhật đầy đủ UserInfo.
    """
    display_name = (name or 'Shwi Demo Athlete').strip()[:100] or 'Shwi Demo Athlete'
    user = User.query.filter_by(email=email).first()
    if not user:
        user = User(
            name=display_name,
            email=email,
            is_verified=True,
            role='user',
        )
        user.set_password(password)
        db.session.add(user)
        db.session.commit()
        print(f"[Seed] Created new test user: {email}")
    else:
        user.is_verified = True
        user.set_password(password)
        db.session.commit()
        print(f"[Seed] Existing test user found: {email}")

    info = user.get_info()
    info.name = display_name
    if info.bio is None:
        info.bio = "Fitness enthusiast & strength training athlete"
    if info.fitness_goal is None:
        info.fitness_goal = 0
    if info.target_weight is None:
        info.target_weight = 70.0
    if info.target_steps is None:
        info.target_steps = 10000
    if info.gender is None:
        info.gender = 0
    if not info.phone:
        info.phone = "+84 555-0199-1234"
    if not info.yob:
        info.yob = 2001
    db.session.commit()

    return user


def _build_monotonic_fractions(rng: random.Random, steps: int = 4) -> list[float]:
    """Tạo dãy 5 mốc tiến độ tăng dần từ 0.0 -> 1.0 với khoảng cách không đều tự nhiên."""
    increments = [rng.uniform(0.16, 0.36) for _ in range(steps)]
    total = sum(increments)
    acc = 0.0
    fracs = [0.0]
    for inc in increments[:-1]:
        acc += inc / total
        fracs.append(acc)
    fracs.append(1.0)
    return fracs


def _compute_muscle_mass(weight: float, body_fat: float, ratio: float) -> float:
    """Tính khối lượng cơ nhất quán sinh học, luôn nhỏ hơn khối lượng nạc (LBM)."""
    lean_mass = weight * max(0.35, 1.0 - body_fat / 100.0)
    clamped_ratio = min(0.915, max(0.75, ratio))
    return round(min(lean_mass - 0.5, lean_mass * clamped_ratio), 1)


def _build_athlete_persona(
    rng: random.Random,
    user: User,
    today: date,
    now_naive: datetime,
    *,
    randomize_profile: bool,
    randomize_name: bool,
) -> dict[str, Any]:
    """Tạo hồ sơ vận động viên nhất quán mục tiêu -> cân nặng 6 tháng -> macro -> sức mạnh."""
    info = user.get_info()

    if randomize_profile:
        gender = rng.choice([0, 1])
        yob = rng.randint(1988, 2005)
        height_cm = round(rng.uniform(168.0, 185.0) if gender == 0 else rng.uniform(154.0, 171.0), 1)
        fitness_goal = rng.choice([0, 1, 2])
        target_steps = rng.choice([8000, 9000, 10000, 11000, 12000, 13000, 14000])
        phone = f"+84 555-{rng.randint(1000, 9999)}-{rng.randint(100, 999)}"
        bio = rng.choice(_GOAL_BIOS[fitness_goal])[:255]
        if randomize_name or not info.name or info.name == 'NPC':
            name_pool = _MALE_ATHLETE_NAMES if gender == 0 else _FEMALE_ATHLETE_NAMES
            chosen_name = rng.choice(name_pool)
        else:
            chosen_name = info.name
    else:
        gender = info.gender if info.gender in (0, 1) else 0
        yob = info.yob if info.yob and 1950 <= info.yob <= today.year - 13 else 2000
        height_cm = round(rng.uniform(169.0, 183.0) if gender == 0 else rng.uniform(155.0, 169.0), 1)
        fitness_goal = info.fitness_goal if info.fitness_goal in (0, 1, 2) else 0
        target_steps = info.target_steps if info.target_steps and info.target_steps > 0 else 10000
        phone = info.phone or f"+84 555-{rng.randint(1000, 9999)}-{rng.randint(100, 999)}"
        bio = info.bio or rng.choice(_GOAL_BIOS[fitness_goal])
        chosen_name = info.name or rng.choice(_MALE_ATHLETE_NAMES if gender == 0 else _FEMALE_ATHLETE_NAMES)

    h_m = height_cm / 100.0
    kept_target = info.target_weight if (not randomize_profile and info.target_weight and info.target_weight > 30) else None

    if fitness_goal == 0:
        if kept_target is not None:
            target_weight = round(float(kept_target), 1)
            current_weight = round(target_weight + rng.uniform(2.0, 4.8), 1)
            start_weight = round(current_weight + rng.uniform(3.0, 6.2), 1)
        else:
            start_weight = round(rng.uniform(23.5, 26.8) * h_m * h_m, 1)
            current_weight = round(max(46.0, start_weight - rng.uniform(3.2, 7.0)), 1)
            target_weight = round(max(43.0, current_weight - rng.uniform(2.0, 4.5)), 1)
        start_bf = round(rng.uniform(18.5, 24.5) if gender == 0 else rng.uniform(25.5, 32.0), 1)
        end_bf = round(max(10.0 if gender == 0 else 17.5, start_bf - rng.uniform(2.2, 4.2)), 1)
    elif fitness_goal == 1:
        if kept_target is not None:
            target_weight = round(float(kept_target), 1)
            current_weight = round(max(44.0, target_weight - rng.uniform(2.0, 4.5)), 1)
            start_weight = round(max(41.0, current_weight - rng.uniform(2.8, 5.5)), 1)
        else:
            start_weight = round(rng.uniform(19.2, 21.8) * h_m * h_m, 1)
            current_weight = round(start_weight + rng.uniform(2.8, 5.8), 1)
            target_weight = round(current_weight + rng.uniform(2.0, 4.5), 1)
        start_bf = round(rng.uniform(11.5, 16.0) if gender == 0 else rng.uniform(18.5, 23.5), 1)
        end_bf = round(start_bf + rng.uniform(0.4, 1.8), 1)
    else:
        if kept_target is not None:
            target_weight = round(float(kept_target), 1)
        else:
            target_weight = round(rng.uniform(21.0, 23.6) * h_m * h_m, 1)
        start_weight = round(target_weight + rng.uniform(-0.8, 0.8), 1)
        current_weight = round(target_weight + rng.uniform(-0.4, 0.4), 1)
        start_bf = round(rng.uniform(13.5, 18.0) if gender == 0 else rng.uniform(20.5, 25.5), 1)
        end_bf = round(max(10.5 if gender == 0 else 18.0, start_bf - rng.uniform(0.3, 1.2)), 1)

    # Giữ 1 tháng trống ở giữa (-4, -3 hoặc -2) để luôn kiểm thử tốt cơ chế forward-fill
    gap_offset = rng.choice([-4, -3, -2])
    active_offsets = [m for m in (-5, -4, -3, -2, -1, 0) if m != gap_offset]
    fracs = _build_monotonic_fractions(rng, steps=4)

    base_muscle_ratio = rng.uniform(0.86, 0.895) if gender == 0 else rng.uniform(0.82, 0.865)
    muscle_gain_ratio = rng.uniform(0.008, 0.018)

    body_points: list[dict[str, Any]] = []
    for idx, (m_offset, frac) in enumerate(zip(active_offsets, fracs)):
        d_point = today if m_offset == 0 else calculate_month_offset(today, m_offset)
        if fitness_goal == 2:
            if idx == 0:
                w = start_weight
            elif idx == len(active_offsets) - 1:
                w = current_weight
            else:
                interp = start_weight + (current_weight - start_weight) * frac
                w = round(max(target_weight - 0.9, min(target_weight + 0.9, interp + rng.uniform(-0.35, 0.35))), 1)
            bf = round(start_bf + (end_bf - start_bf) * frac, 1)
        else:
            if idx == 0:
                w = start_weight
            elif idx == len(active_offsets) - 1:
                w = current_weight
            else:
                w = round(start_weight + (current_weight - start_weight) * frac, 1)
                prev_w = body_points[-1]['weight']
                if fitness_goal == 0:
                    w = min(round(prev_w - 0.3, 1), max(round(current_weight + 0.3, 1), w))
                else:
                    w = max(round(prev_w + 0.3, 1), min(round(current_weight - 0.3, 1), w))
            bf = round(start_bf + (end_bf - start_bf) * frac, 1)

        m_mass = _compute_muscle_mass(w, bf, base_muscle_ratio + frac * muscle_gain_ratio)
        point_dt = now_naive if m_offset == 0 else datetime(d_point.year, d_point.month, d_point.day, 7, rng.choice([0, 15, 30]))
        body_points.append({
            'date': d_point,
            'weight': w,
            'height': height_cm,
            'body_fat': bf,
            'muscle_mass': m_mass,
            'created_at': point_dt,
        })

    if randomize_profile:
        info.name = chosen_name[:100]
        info.gender = gender
        info.yob = yob
        info.fitness_goal = fitness_goal
        info.target_weight = target_weight
        info.target_steps = target_steps
        info.phone = phone[:20]
        info.bio = bio

        # 30% khả năng đặt mục tiêu calo/macro tùy chỉnh thực tế; 70% dùng auto Mifflin-St Jeor
        if rng.random() < 0.30:
            age = max(18, today.year - yob)
            auto = compute_nutrition_targets(
                weight=current_weight,
                height=height_cm,
                age=age,
                gender=gender,
                fitness_goal=fitness_goal,
            )
            tweaked_cal = max(1300, int(round((auto['calories'] + rng.choice([-100, -50, 50, 100])) / 50.0) * 50))
            tweak_pro = max(70, int(round(auto['protein'] * rng.uniform(0.95, 1.08))))
            tweak_fat = max(40, int(round(auto['fat'] * rng.uniform(0.92, 1.08))))
            rem_cal = max(240, tweaked_cal - tweak_pro * 4 - tweak_fat * 9)
            tweak_carbs = max(60, int(round(rem_cal / 4.0)))
            info.target_calories = tweaked_cal
            info.target_protein = tweak_pro
            info.target_carbs = tweak_carbs
            info.target_fat = tweak_fat
        else:
            info.target_calories = None
            info.target_protein = None
            info.target_carbs = None
            info.target_fat = None

    exp_tier = rng.choice([0.82, 0.94, 1.04, 1.18])
    ref_bw = 75.0 if gender == 0 else 58.0
    gender_scale = 1.0 if gender == 0 else 0.62
    strength_factor = gender_scale * ((current_weight / ref_bw) ** 0.55) * exp_tier * rng.uniform(0.96, 1.04)

    return {
        'name': info.name,
        'gender': gender,
        'yob': yob,
        'age': max(18, today.year - yob),
        'height_cm': height_cm,
        'fitness_goal': fitness_goal,
        'start_weight': start_weight,
        'current_weight': current_weight,
        'target_weight': target_weight,
        'target_steps': target_steps,
        'gap_offset': gap_offset,
        'body_points': body_points,
        'strength_factor': strength_factor,
    }


def _make_weight_spec(
    rng: random.Random,
    slug: str,
    sets: int,
    reps: str,
    base_male_kg: float,
    rest_sec: int,
    strength_factor: float,
    *,
    step: float = 2.5,
    minimum: float = 5.0,
) -> tuple[str, int, str, float, int]:
    """Tạo cấu hình một bài tập trong buổi với mức tạ quy chuẩn theo thể trạng người tập."""
    if base_male_kg <= 0:
        return (slug, sets, reps, 0.0, rest_sec)
    raw = base_male_kg * strength_factor * rng.uniform(0.95, 1.06)
    return (slug, sets, reps, _round_plate(raw, step=step, minimum=minimum), rest_sec)


def _pick_ex(
    rng: random.Random,
    options: tuple[tuple[str, int, str, float, int, float, float], ...],
    strength_factor: float,
) -> tuple[str, int, str, float, int]:
    """Chọn ngẫu nhiên một biến thể bài tập trong nhóm kèm tính tạ chuẩn.

    Mỗi option: (slug, sets, reps, base_male_kg, rest_sec, step, minimum).
    """
    slug, sets, reps, base_kg, rest_sec, step, minimum = rng.choice(options)
    return _make_weight_spec(rng, slug, sets, reps, base_kg, rest_sec, strength_factor, step=step, minimum=minimum)


def _dedupe_specs(specs: list[tuple[str, int, str, float, int]]) -> list[tuple[str, int, str, float, int]]:
    """Đảm bảo không lặp slug bài tập trong cùng một buổi tập."""
    seen: set[str] = set()
    unique: list[tuple[str, int, str, float, int]] = []
    for item in specs:
        if item[0] in seen:
            continue
        seen.add(item[0])
        unique.append(item)
    return unique


def _build_split_templates(rng: random.Random, sf: float) -> list[dict[str, Any]]:
    """Xây dựng 5 bộ giáo án tập gym đa dạng; mỗi giáo án đều đủ 4 bài chính cho PRChart."""
    # Nhóm bài tập phụ linh hoạt
    incline_chest = (
        ('Incline_Dumbbell_Press', 3, '10', 26.0, 90, 2.0, 8.0),
        ('Dumbbell_Bench_Press', 3, '10', 28.0, 90, 2.0, 8.0),
        ('Dumbbell_Flyes', 3, '12', 14.0, 75, 2.0, 6.0),
    )
    ohp_main = (
        ('Barbell_Shoulder_Press', 3, '8', 50.0, 90, 2.5, 20.0),
        ('Standing_Military_Press', 3, '8', 47.5, 90, 2.5, 20.0),
        ('Arnold_Dumbbell_Press', 3, '10', 18.0, 90, 2.0, 6.0),
    )
    lat_raise = (
        ('Side_Lateral_Raise', 3, '15', 10.0, 60, 1.0, 4.0),
        ('Cable_Seated_Lateral_Raise', 3, '15', 10.0, 60, 2.5, 5.0),
    )
    triceps_iso = (
        ('Triceps_Pushdown', 3, '12', 27.5, 60, 2.5, 10.0),
        ('Triceps_Pushdown_-_Rope_Attachment', 3, '12', 25.0, 60, 2.5, 10.0),
        ('EZ-Bar_Skullcrusher', 3, '10', 27.5, 75, 2.5, 12.5),
    )
    row_main = (
        ('Bent_Over_Barbell_Row', 4, '8', 72.5, 90, 2.5, 25.0),
        ('Seated_Cable_Rows', 4, '10', 62.5, 90, 2.5, 20.0),
        ('T-Bar_Row_with_Handle', 4, '8', 60.0, 90, 2.5, 20.0),
        ('One-Arm_Dumbbell_Row', 3, '10', 28.0, 75, 2.0, 10.0),
    )
    biceps_iso = (
        ('Barbell_Curl', 3, '10', 32.5, 60, 2.5, 12.5),
        ('Dumbbell_Bicep_Curl', 3, '12', 14.0, 60, 1.0, 5.0),
        ('Hammer_Curls', 3, '12', 14.0, 60, 1.0, 5.0),
        ('Incline_Dumbbell_Curl', 3, '12', 12.0, 60, 1.0, 4.0),
        ('Preacher_Curl', 3, '10', 27.5, 60, 2.5, 12.5),
    )
    ham_curl = (
        ('Lying_Leg_Curls', 3, '12', 42.5, 60, 2.5, 15.0),
        ('Seated_Leg_Curl', 3, '12', 45.0, 60, 2.5, 15.0),
    )
    calves = (
        ('Standing_Calf_Raises', 4, '15', 57.5, 60, 2.5, 20.0),
        ('Seated_Calf_Raise', 4, '15', 42.5, 60, 2.5, 15.0),
    )
    core = (
        ('Plank', 3, '60', 0.0, 45, 0.0, 0.0),
        ('Cable_Crunch', 3, '15', 32.5, 60, 2.5, 12.5),
        ('Hanging_Leg_Raise', 3, '12', 0.0, 60, 0.0, 0.0),
        ('Russian_Twist', 3, '20', 0.0, 45, 0.0, 0.0),
    )
    deadlift_slug = rng.choice(['Barbell_Deadlift', 'Sumo_Deadlift'])
    squat_slug = rng.choice(['Barbell_Squat', 'Barbell_Full_Squat'])
    pulldown_slug = rng.choice(['Wide-Grip_Lat_Pulldown', 'Close-Grip_Front_Lat_Pulldown'])

    return [
        {
            'name': 'Push Pull Legs',
            'days': [
                ('Push Day', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, 'Barbell_Bench_Press_-_Medium_Grip', 4, '8', 82.5, 120, sf),
                    _pick_ex(rng, incline_chest, sf),
                    _pick_ex(rng, ohp_main, sf),
                    _pick_ex(rng, lat_raise, sf),
                    _pick_ex(rng, triceps_iso, sf),
                    _make_weight_spec(rng, 'Cable_Crossover', 3, '12', 20.0, 60, sf, step=2.5, minimum=7.5),
                ])),
                ('Pull Day', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, deadlift_slug, 3, '5', 135.0, 150, sf),
                    _make_weight_spec(rng, pulldown_slug, 4, '10', 62.5, 90, sf),
                    _pick_ex(rng, row_main, sf),
                    _make_weight_spec(rng, 'Face_Pull', 3, '15', 22.5, 60, sf, step=2.5, minimum=7.5),
                    _pick_ex(rng, biceps_iso, sf),
                    _pick_ex(rng, core, sf),
                ])),
                ('Leg Day', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, squat_slug, 4, '8', 110.0, 150, sf),
                    _make_weight_spec(rng, 'Romanian_Deadlift', 3, '10', 90.0, 120, sf),
                    _make_weight_spec(rng, 'Leg_Press', 3, '12', 155.0, 90, sf, step=5.0, minimum=40.0),
                    _pick_ex(rng, ham_curl, sf),
                    _pick_ex(rng, calves, sf),
                    _pick_ex(rng, core, sf),
                ])),
                ('Rest Day', 'REST', []),
            ],
        },
        {
            'name': 'Upper / Lower Split',
            'days': [
                ('Upper Strength', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, 'Barbell_Bench_Press_-_Medium_Grip', 4, '6', 85.0, 150, sf),
                    _make_weight_spec(rng, 'Bent_Over_Barbell_Row', 4, '8', 75.0, 90, sf),
                    _make_weight_spec(rng, pulldown_slug, 3, '10', 62.5, 90, sf),
                    _pick_ex(rng, ohp_main, sf),
                    _pick_ex(rng, biceps_iso, sf),
                    _pick_ex(rng, triceps_iso, sf),
                ])),
                ('Lower Strength', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, squat_slug, 4, '6', 115.0, 150, sf),
                    _make_weight_spec(rng, 'Romanian_Deadlift', 4, '8', 92.5, 120, sf),
                    _make_weight_spec(rng, 'Leg_Press', 3, '12', 160.0, 90, sf, step=5.0, minimum=40.0),
                    _pick_ex(rng, ham_curl, sf),
                    _pick_ex(rng, calves, sf),
                    _pick_ex(rng, core, sf),
                ])),
                ('Rest & Mobility', 'REST', []),
                ('Upper Hypertrophy', 'WORKOUT', _dedupe_specs([
                    _pick_ex(rng, incline_chest, sf),
                    _make_weight_spec(rng, pulldown_slug, 4, '10', 60.0, 90, sf),
                    _make_weight_spec(rng, 'One-Arm_Dumbbell_Row', 3, '10', 28.0, 75, sf, step=2.0, minimum=10.0),
                    _pick_ex(rng, lat_raise, sf),
                    _make_weight_spec(rng, 'Dips_-_Triceps_Version', 3, '10', 0.0, 75, sf),
                    _pick_ex(rng, biceps_iso, sf),
                ])),
                ('Lower & Posterior', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, deadlift_slug, 3, '5', 135.0, 150, sf),
                    _make_weight_spec(rng, 'Barbell_Hip_Thrust', 3, '10', 100.0, 120, sf),
                    _make_weight_spec(rng, 'Leg_Extensions', 3, '12', 52.5, 60, sf),
                    _pick_ex(rng, ham_curl, sf),
                    _pick_ex(rng, calves, sf),
                    _pick_ex(rng, core, sf),
                ])),
            ],
        },
        {
            'name': 'Full Body 3-Day',
            'days': [
                ('Full Body A', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, squat_slug, 4, '8', 105.0, 150, sf),
                    _make_weight_spec(rng, 'Barbell_Bench_Press_-_Medium_Grip', 4, '8', 80.0, 120, sf),
                    _make_weight_spec(rng, 'Bent_Over_Barbell_Row', 3, '10', 70.0, 90, sf),
                    _pick_ex(rng, lat_raise, sf),
                    _pick_ex(rng, triceps_iso, sf),
                    _pick_ex(rng, core, sf),
                ])),
                ('Rest Day', 'REST', []),
                ('Full Body B', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, deadlift_slug, 3, '5', 132.5, 150, sf),
                    _make_weight_spec(rng, 'Barbell_Shoulder_Press', 4, '8', 50.0, 90, sf),
                    _make_weight_spec(rng, pulldown_slug, 4, '10', 62.5, 90, sf),
                    _make_weight_spec(rng, 'Leg_Extensions', 3, '12', 50.0, 60, sf),
                    _pick_ex(rng, biceps_iso, sf),
                    _pick_ex(rng, calves, sf),
                ])),
                ('Rest Day', 'REST', []),
                ('Full Body C', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, 'Barbell_Bench_Press_-_Medium_Grip', 4, '8', 82.5, 120, sf),
                    _make_weight_spec(rng, 'Leg_Press', 4, '12', 155.0, 120, sf, step=5.0, minimum=40.0),
                    _make_weight_spec(rng, 'Seated_Cable_Rows', 3, '10', 60.0, 90, sf),
                    _make_weight_spec(rng, 'Romanian_Deadlift', 3, '10', 87.5, 90, sf),
                    _pick_ex(rng, ham_curl, sf),
                    _pick_ex(rng, core, sf),
                ])),
                ('Active Recovery', 'REST', []),
            ],
        },
        {
            'name': 'Powerbuilding 4-Day',
            'days': [
                ('Chest & Triceps', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, 'Barbell_Bench_Press_-_Medium_Grip', 4, '6', 85.0, 150, sf),
                    _pick_ex(rng, incline_chest, sf),
                    _make_weight_spec(rng, 'Cable_Crossover', 3, '12', 20.0, 60, sf, step=2.5, minimum=7.5),
                    _make_weight_spec(rng, 'EZ-Bar_Skullcrusher', 3, '10', 27.5, 75, sf),
                    _make_weight_spec(rng, 'Triceps_Pushdown_-_Rope_Attachment', 3, '12', 25.0, 60, sf),
                    _pick_ex(rng, lat_raise, sf),
                ])),
                ('Back & Biceps', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, deadlift_slug, 3, '5', 140.0, 150, sf),
                    _make_weight_spec(rng, pulldown_slug, 4, '10', 65.0, 90, sf),
                    _make_weight_spec(rng, 'T-Bar_Row_with_Handle', 3, '10', 60.0, 90, sf),
                    _make_weight_spec(rng, 'Face_Pull', 3, '15', 22.5, 60, sf, step=2.5, minimum=7.5),
                    _make_weight_spec(rng, 'Barbell_Curl', 3, '10', 32.5, 60, sf),
                    _make_weight_spec(rng, 'Hammer_Curls', 3, '12', 14.0, 60, sf, step=1.0, minimum=5.0),
                ])),
                ('Legs & Shoulders', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, squat_slug, 4, '6', 112.5, 150, sf),
                    _make_weight_spec(rng, 'Leg_Press', 3, '12', 160.0, 90, sf, step=5.0, minimum=40.0),
                    _make_weight_spec(rng, 'Leg_Extensions', 3, '12', 52.5, 60, sf),
                    _make_weight_spec(rng, 'Standing_Military_Press', 3, '8', 47.5, 90, sf),
                    _pick_ex(rng, calves, sf),
                    _pick_ex(rng, core, sf),
                ])),
                ('Rest Day', 'REST', []),
                ('Posterior & Conditioning', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, 'Romanian_Deadlift', 4, '8', 92.5, 120, sf),
                    _make_weight_spec(rng, 'Pullups', 3, '10', 0.0, 90, sf),
                    _make_weight_spec(rng, 'Seated_Cable_Rows', 3, '12', 60.0, 90, sf),
                    _pick_ex(rng, ham_curl, sf),
                    _make_weight_spec(rng, 'Dips_-_Chest_Version', 3, '10', 0.0, 75, sf),
                    _pick_ex(rng, core, sf),
                ])),
            ],
        },
        {
            'name': 'Torso & Limbs Split',
            'days': [
                ('Torso Power', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, 'Barbell_Bench_Press_-_Medium_Grip', 4, '8', 82.5, 120, sf),
                    _make_weight_spec(rng, pulldown_slug, 4, '10', 62.5, 90, sf),
                    _pick_ex(rng, incline_chest, sf),
                    _make_weight_spec(rng, 'Seated_Cable_Rows', 3, '10', 62.5, 90, sf),
                    _pick_ex(rng, lat_raise, sf),
                    _make_weight_spec(rng, 'Face_Pull', 3, '15', 22.5, 60, sf, step=2.5, minimum=7.5),
                ])),
                ('Lower & Squat', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, squat_slug, 4, '8', 110.0, 150, sf),
                    _make_weight_spec(rng, 'Leg_Press', 3, '12', 155.0, 90, sf, step=5.0, minimum=40.0),
                    _make_weight_spec(rng, 'Leg_Extensions', 3, '12', 52.5, 60, sf),
                    _pick_ex(rng, ham_curl, sf),
                    _pick_ex(rng, calves, sf),
                    _pick_ex(rng, core, sf),
                ])),
                ('Rest Day', 'REST', []),
                ('Posterior & Arms', 'WORKOUT', _dedupe_specs([
                    _make_weight_spec(rng, deadlift_slug, 3, '5', 135.0, 150, sf),
                    _make_weight_spec(rng, 'Pullups', 3, '10', 0.0, 90, sf),
                    _make_weight_spec(rng, 'Preacher_Curl', 3, '10', 27.5, 60, sf),
                    _make_weight_spec(rng, 'EZ-Bar_Skullcrusher', 3, '10', 27.5, 75, sf),
                    _make_weight_spec(rng, 'Hammer_Curls', 3, '12', 14.0, 60, sf, step=1.0, minimum=5.0),
                    _pick_ex(rng, core, sf),
                ])),
            ],
        },
    ]


def _add_plan_exercises(
    detail: WorkoutPlanDetail,
    ex_map: dict[str, Exercise],
    specs: list[tuple[str, int, str, float, int]],
) -> None:
    """Gắn danh sách bài tập đã cấu hình vào một buổi trong WorkoutPlan."""
    for order_idx, (slug, sets, reps, weight_kg, rest_sec) in enumerate(specs, start=1):
        ex = ex_map.get(slug)
        if not ex:
            continue
        detail.exercises.append(WorkoutPlanDetailEx(
            exercise_id=ex.id,
            exercise_order=order_idx,
            sets=sets,
            reps=reps,
            weight_kg=weight_kg,
            rest_seconds=rest_sec,
        ))


def _seed_workouts(
    rng: random.Random,
    user_id: int,
    today: date,
    strength_factor: float,
) -> dict[str, Any]:
    """Sinh ngẫu nhiên 2-3 giáo án tập luyện kèm lịch sử COMPLETED tăng tiến tạ và PLANNED tuần này."""
    templates = _build_split_templates(rng, strength_factor)
    chosen_count = rng.choice([2, 2, 3])
    selected_templates = rng.sample(templates, k=chosen_count)

    # Thu thập và giải quyết toàn bộ slug bài tập cần dùng
    needed_slugs: list[str] = []
    for tmpl in selected_templates:
        for _, _, specs in tmpl['days']:
            for sp in specs:
                needed_slugs.append(sp[0])
    ex_map = _resolve_seed_exercises(needed_slugs)
    id_to_slug = {ex.id: slug for slug, ex in ex_map.items()}

    monday = today - timedelta(days=today.weekday())
    history_weeks = rng.randint(4, 5)
    anchor = monday - timedelta(days=7 * history_weeks)
    pref_hour = rng.choice([6, 7, 17, 18, 19])

    created_plans: list[WorkoutPlan] = []
    active_details: list[WorkoutPlanDetail] = []

    for idx, tmpl in enumerate(selected_templates, start=1):
        is_active = idx == 1
        plan = WorkoutPlan(
            user_id=user_id,
            name=tmpl['name'][:100],
            priority=idx,
            length=len(tmpl['days']),
            is_active=is_active,
            activated_at=anchor if is_active else None,
        )
        db.session.add(plan)
        db.session.flush()

        plan_details: list[WorkoutPlanDetail] = []
        for day_order, (title, day_type, specs) in enumerate(tmpl['days'], start=1):
            detail = WorkoutPlanDetail(
                plan_id=plan.id,
                day_order=day_order,
                title=title[:100],
                day_type=day_type,
            )
            plan_details.append(detail)
        db.session.add_all(plan_details)
        db.session.flush()

        for detail, (_, day_type, specs) in zip(plan_details, tmpl['days']):
            if day_type == 'WORKOUT':
                _add_plan_exercises(detail, ex_map, specs)

        created_plans.append(plan)
        if is_active:
            active_details = plan_details

    db.session.flush()

    # Sinh các buổi COMPLETED từ anchor -> hôm qua theo chu kỳ giáo án đang kích hoạt
    completed_logs: list[WorkoutLog] = []
    curr_d = anchor
    while curr_d < today:
        elapsed = (curr_d - anchor).days
        detail = active_details[elapsed % len(active_details)]
        if (detail.day_type or 'WORKOUT').upper() == 'WORKOUT':
            duration = max(35, min(105, len(detail.exercises) * rng.randint(9, 12) + rng.randint(-4, 7)))
            minute = rng.choice([0, 10, 15, 20, 30, 45])
            log = WorkoutLog(
                user_id=user_id,
                plan_detail_id=detail.id,
                workout_date=curr_d,
                workout_name=(detail.title or f"Day {detail.day_order}")[:100],
                duration_minutes=duration,
                status='COMPLETED',
                is_customized=False,
                note=rng.choice(_SESSION_NOTES) if rng.random() < 0.35 else None,
                created_at=datetime(curr_d.year, curr_d.month, curr_d.day, pref_hour, minute),
            )
            log.populate_from_plan_detail(detail)
            db.session.add(log)
            completed_logs.append(log)
        curr_d += timedelta(days=1)

    # Áp dụng đường cong tăng tiến tạ (Progressive Overload) theo thời gian thực cho từng bài tập
    occurrences_by_ex: dict[int, list[Any]] = {}
    for log in sorted(completed_logs, key=lambda item: item.workout_date):
        for ld in log.details:
            if (ld.weight_kg or 0.0) > 0:
                occurrences_by_ex.setdefault(ld.exercise_id, []).append(ld)

    for ex_id, entries in occurrences_by_ex.items():
        slug = id_to_slug.get(ex_id, '')
        is_tracked = slug in _PROGRESSIVE_TRACKED_SLUGS
        is_dumbbell = bool(ex_map.get(slug) and ex_map[slug].equipment == 'dumbbell')
        step = 1.0 if is_dumbbell else 2.5
        minimum = 4.0 if is_dumbbell else 5.0
        target_w = float(entries[-1].weight_kg)
        count = len(entries)

        if count == 1:
            continue

        start_ratio = rng.uniform(0.82, 0.90) if is_tracked else rng.uniform(0.88, 0.95)
        start_w = _round_plate(target_w * start_ratio, step=step, minimum=minimum)
        if is_tracked and target_w >= minimum + step:
            start_w = min(start_w, round(target_w - step, 1))

        prev_w = start_w
        for idx, ld in enumerate(entries):
            if idx == 0:
                chosen_w = start_w
            elif idx == count - 1:
                chosen_w = max(prev_w, target_w)
            else:
                frac = idx / (count - 1)
                raw_w = start_w + (target_w - start_w) * frac
                chosen_w = max(prev_w, _round_plate(raw_w, step=step, minimum=minimum))
                chosen_w = min(chosen_w, target_w)
            ld.weight_kg = round(chosen_w, 1)
            prev_w = ld.weight_kg

    # Sinh các buổi PLANNED từ hôm nay đến hết Chủ nhật tuần hiện tại
    sunday = monday + timedelta(days=6)
    planned_count = 0
    curr_d = today
    while curr_d <= sunday:
        elapsed = max(0, (curr_d - anchor).days)
        detail = active_details[elapsed % len(active_details)]
        if (detail.day_type or 'WORKOUT').upper() == 'WORKOUT':
            planned_log = WorkoutLog(
                user_id=user_id,
                plan_detail_id=detail.id,
                workout_date=curr_d,
                workout_name=(detail.title or f"Day {detail.day_order}")[:100],
                duration_minutes=max(45, len(detail.exercises) * 14),
                status='PLANNED',
                is_customized=False,
                created_at=datetime(curr_d.year, curr_d.month, curr_d.day, 8, 0),
            )
            planned_log.populate_from_plan_detail(detail)
            db.session.add(planned_log)
            planned_count += 1
        curr_d += timedelta(days=1)

    return {
        'planCount': len(created_plans),
        'activePlanName': created_plans[0].name,
        'completedCount': len(completed_logs),
        'plannedCount': planned_count,
    }


def _seed_steps(
    rng: random.Random,
    user_id: int,
    today: date,
    height_cm: float,
    target_steps: int,
) -> tuple[int, int]:
    """Sinh dữ liệu bước chân ngẫu nhiên tự nhiên trên 6 khung giờ chuẩn hôm nay."""
    # Tỷ trọng theo kiểu nhịp sinh hoạt trong ngày: sáng sớm / công sở / chạy tối / cân bằng
    archetypes = (
        (0.18, 0.24, 0.20, 0.14, 0.16, 0.08),
        (0.08, 0.18, 0.25, 0.20, 0.21, 0.08),
        (0.05, 0.12, 0.18, 0.16, 0.34, 0.15),
        (0.10, 0.16, 0.22, 0.18, 0.24, 0.10),
    )
    base_weights = rng.choice(archetypes)
    noisy = [w * rng.uniform(0.78, 1.24) for w in base_weights]
    weight_sum = sum(noisy)

    target_total = max(4200, min(16800, int(round(target_steps * rng.uniform(0.55, 1.18)))))
    raw_steps = [max(120, int(round((w / weight_sum) * target_total))) for w in noisy]
    stride_km = (height_cm * 0.415) / 100000.0 * rng.uniform(0.96, 1.04)

    actual_total = 0
    for label, steps in zip(StepLog.STANDARD_INTERVALS, raw_steps):
        cadence = rng.uniform(92.0, 122.0)
        dist_km = round(steps * stride_km, 2)
        walked_mins = max(1, int(round(steps / cadence)))
        db.session.add(StepLog(
            user_id=user_id,
            date=today,
            time_label=label,
            steps=steps,
            distance_km=dist_km,
            time_walked_minutes=walked_mins,
        ))
        actual_total += steps

    return len(StepLog.STANDARD_INTERVALS), actual_total


def _seed_realtime_hr(
    rng: random.Random,
    user_id: int,
    now_naive: datetime,
    seed_realtime: bool,
) -> dict[str, Any]:
    """Sinh nhịp tim nghỉ & nhịp tim tức thời ngẫu nhiên; chỉ đánh dấu cập nhật khi Firebase ghi thành công."""
    rhr_bpm = rng.randint(50, 72)
    hr_bpm = min(148, rhr_bpm + rng.randint(8, 66))
    hr_updated = False
    rhr_updated = False

    if seed_realtime:
        try:
            hr_res = firebase_service.save_heart_rate(user_id=user_id, bpm=hr_bpm, recorded_at=now_naive)
            hr_updated = bool(isinstance(hr_res, dict) and hr_res.get('persisted'))
        except Exception as exc:
            print(f"[Seed Warning] Failed saving realtime HR: {exc}")
        try:
            rhr_res = firebase_service.save_resting_heart_rate(user_id=user_id, bpm=rhr_bpm, recorded_at=now_naive)
            rhr_updated = bool(isinstance(rhr_res, dict) and rhr_res.get('persisted'))
        except Exception as exc:
            print(f"[Seed Warning] Failed saving realtime RHR: {exc}")

    return {
        'hr_bpm': hr_bpm,
        'rhr_bpm': rhr_bpm,
        'hr_updated': hr_updated,
        'rhr_updated': rhr_updated,
    }


def _seed_sleep(
    rng: random.Random,
    user_id: int,
    now_utc: datetime,
) -> tuple[int, int]:
    """Sinh 1-2 bản ghi giấc ngủ nằm trọn trong chu kỳ 20:00 -> 20:00 UTC hiện hành."""
    today = now_utc.date()
    window_day = today + timedelta(days=1) if now_utc.hour >= 20 else today
    window_prev = window_day - timedelta(days=1)

    main_dur = rng.randint(365, 515)
    main_lat = rng.randint(6, 28)
    main_waso = rng.randint(5, 34)
    main_deep = int(round(main_dur * rng.uniform(0.17, 0.25)))
    main_rem = int(round(main_dur * rng.uniform(0.20, 0.26)))
    main_light = main_dur - main_deep - main_rem
    main_dt = datetime(
        window_prev.year,
        window_prev.month,
        window_prev.day,
        rng.randint(21, 23),
        rng.choice([0, 10, 15, 20, 30, 40, 45, 50]),
    )

    sleep_rows = [
        SleepLog(
            user_id=user_id,
            duration_minutes=main_dur,
            sleep_latency_minutes=main_lat,
            waso_minutes=main_waso,
            deep_sleep_minutes=main_deep,
            rem_sleep_minutes=main_rem,
            light_sleep_minutes=main_light,
            sleep_date=main_dt,
        )
    ]
    total_sleep_mins = main_dur

    if rng.random() < 0.65:
        nap_dur = rng.randint(15, 42)
        nap_lat = rng.randint(3, 10)
        nap_waso = rng.randint(0, 3)
        nap_deep = 0 if nap_dur < 30 else rng.randint(2, 6)
        nap_rem = rng.randint(0, min(8, nap_dur // 4))
        nap_light = nap_dur - nap_deep - nap_rem
        nap_dt = datetime(
            window_day.year,
            window_day.month,
            window_day.day,
            rng.randint(12, 14),
            rng.choice([0, 15, 20, 30, 45]),
        )
        sleep_rows.append(
            SleepLog(
                user_id=user_id,
                duration_minutes=nap_dur,
                sleep_latency_minutes=nap_lat,
                waso_minutes=nap_waso,
                deep_sleep_minutes=nap_deep,
                rem_sleep_minutes=nap_rem,
                light_sleep_minutes=nap_light,
                sleep_date=nap_dt,
            )
        )
        total_sleep_mins += nap_dur

    db.session.add_all(sleep_rows)
    return len(sleep_rows), total_sleep_mins


def _create_meal_from_catalog(
    user_id: int,
    food_map: dict[str, dict],
    food_id: str,
    meal_type: str,
    dt_eaten: datetime,
    scale: float = 1.0,
    fallback: tuple[str, str, float, float, float, float, float] = (
        'Cơm ức gà áp chảo', '1 phần (350g)', 520.0, 42.0, 56.0, 12.0, 3.0
    ),
) -> MealLog:
    """Tạo MealLog lấy dinh dưỡng trực tiếp từ catalog foods.json kèm serving_desc hợp lệ."""
    item = food_map.get(food_id)
    if item:
        name = (item.get('nameVi') or item.get('name_vi') or fallback[0])[:150]
        base_serving = item.get('servingLabelVi') or item.get('serving_label_vi') or fallback[1]
        serving_desc = (base_serving if scale == 1.0 else f"{scale:g}× {base_serving}")[:100]
        cal = round(float(item.get('calories', fallback[2])) * scale, 1)
        pro = round(float(item.get('protein', fallback[3])) * scale, 1)
        carb = round(float(item.get('carbs', fallback[4])) * scale, 1)
        fat = round(float(item.get('fat', fallback[5])) * scale, 1)
        fib = round(float(item.get('fiber', fallback[6])) * scale, 1)
    else:
        name, base_serving, cal, pro, carb, fat, fib = fallback
        serving_desc = (base_serving if scale == 1.0 else f"{scale:g}× {base_serving}")[:100]
        cal = round(cal * scale, 1)
        pro = round(pro * scale, 1)
        carb = round(carb * scale, 1)
        fat = round(fat * scale, 1)
        fib = round(fib * scale, 1)

    return MealLog(
        user_id=user_id,
        meal_name=name,
        meal_type=meal_type,
        serving_desc=serving_desc,
        calories=cal,
        protein=pro,
        carbs=carb,
        fat=fat,
        fiber=fib,
        source='catalog',
        datetime_eaten=_to_naive_utc(dt_eaten),
    )


def _filter_valid_templates(
    templates: tuple[tuple[tuple[str, float], ...], ...],
    food_map: dict[str, dict],
) -> list[tuple[tuple[str, float], ...]]:
    """Chỉ giữ lại thực đơn mà tất cả ID món ăn đều có mặt trong foods.json."""
    if not food_map:
        return list(templates)
    valid = [t for t in templates if all(fid in food_map for fid, _ in t)]
    return valid or list(templates)


def _seed_meals(
    rng: random.Random,
    user: User,
    today: date,
    target_calories: int,
) -> int:
    """Sinh thực đơn ngẫu nhiên 7 ngày liên tiếp từ danh mục foods.json theo mục tiêu calo."""
    food_map = _load_seed_food_catalog()
    breakfast_pool = _filter_valid_templates(_BREAKFAST_TEMPLATES, food_map)
    lunch_pool = _filter_valid_templates(_LUNCH_TEMPLATES, food_map)
    snack_pool = _filter_valid_templates(_SNACK_TEMPLATES, food_map)
    dinner_pool = _filter_valid_templates(_DINNER_TEMPLATES, food_map)

    base_scale = max(0.75, min(1.35, target_calories / 2200.0))
    meal_count = 0
    prev_lunch_idx = -1
    prev_dinner_idx = -1

    for day_offset in range(-6, 1):
        d_target = today + timedelta(days=day_offset)

        b_tmpl = rng.choice(breakfast_pool)
        l_choices = [i for i in range(len(lunch_pool)) if i != prev_lunch_idx] or [0]
        l_idx = rng.choice(l_choices)
        prev_lunch_idx = l_idx
        l_tmpl = lunch_pool[l_idx]

        s_tmpl = rng.choice(snack_pool)
        d_choices = [i for i in range(len(dinner_pool)) if i != prev_dinner_idx] or [0]
        d_idx = rng.choice(d_choices)
        prev_dinner_idx = d_idx
        d_tmpl = dinner_pool[d_idx]

        slot_specs: list[tuple[str, tuple[int, int], tuple[tuple[str, float], ...]]] = [
            ('breakfast', (6, 8), b_tmpl),
            ('lunch', (11, 13), l_tmpl),
            ('snack', (15, 16), s_tmpl),
        ]
        if day_offset < 0 or rng.random() < 0.65:
            slot_specs.append(('dinner', (18, 20), d_tmpl))

        day_jitter = rng.uniform(0.92, 1.08)
        for meal_type, (min_h, max_h), items in slot_specs:
            base_hour = rng.randint(min_h, max_h)
            base_min = rng.randint(0, 48)
            for item_idx, (food_id, item_scale) in enumerate(items):
                eat_dt = datetime(d_target.year, d_target.month, d_target.day, base_hour, min(59, base_min + item_idx * 2))
                scaled = _quantize_scale(item_scale * base_scale * day_jitter)
                db.session.add(_create_meal_from_catalog(
                    user_id=user.id,
                    food_map=food_map,
                    food_id=food_id,
                    meal_type=meal_type,
                    dt_eaten=eat_dt,
                    scale=scaled,
                ))
                meal_count += 1

    return meal_count


def seed_mock_logs(
    user_id: int,
    clear_existing: bool = True,
    seed_realtime: bool = True,
    *,
    rng_seed: int | None = None,
    randomize_profile: bool = True,
    randomize_name: bool = False,
    reference_now: datetime | None = None,
) -> dict[str, Any]:
    """Tạo dữ liệu mẫu ngẫu nhiên đa dạng khớp 100% với models.py và luồng dữ liệu Frontend.

    Mỗi lần gọi không truyền `rng_seed` sẽ dùng entropy hệ thống để sinh ra một kịch bản khác nhau.

    Input:
      - user_id: ID người dùng cần tạo dữ liệu
      - clear_existing: True để xóa sạch dữ liệu cũ của user trước khi tạo mới
      - seed_realtime: True để đồng bộ nhịp tim mẫu lên Firebase RTDB
      - rng_seed: Số nguyên seed tùy chọn để tái lập kết quả khi cần debug (mặc định ngẫu nhiên)
      - randomize_profile: True để làm mới hồ sơ thể chất (mục tiêu, targetWeight, targetSteps...)
      - randomize_name: True để chọn lại tên vận động viên ngẫu nhiên khớp giới tính
      - reference_now: Mốc thời gian UTC tùy chọn phục vụ kiểm thử (mặc định hiện tại UTC)
    Output: Dict thống kê seed, thông số hồ sơ và số lượng bản ghi đã tạo theo từng nhóm dữ liệu.
    """
    user = db.session.get(User, user_id)
    if not user:
        raise ValueError(f"Không tìm thấy user với id={user_id}")

    if clear_existing:
        BodyConditionLog.query.filter_by(user_id=user_id).delete()
        SleepLog.query.filter_by(user_id=user_id).delete()
        StepLog.query.filter_by(user_id=user_id).delete()
        for w_log in WorkoutLog.query.filter_by(user_id=user_id).all():
            db.session.delete(w_log)
        for w_plan in WorkoutPlan.query.filter_by(user_id=user_id).all():
            db.session.delete(w_plan)
        MealLog.query.filter_by(user_id=user_id).delete()
        db.session.commit()

    resolved_seed = int(rng_seed) if rng_seed is not None else secrets.randbits(64)
    rng = random.Random(resolved_seed)

    now_utc = (
        reference_now.astimezone(timezone.utc)
        if reference_now is not None and reference_now.tzinfo is not None
        else (
            reference_now.replace(tzinfo=timezone.utc)
            if reference_now is not None
            else datetime.now(timezone.utc)
        )
    )
    now_naive = _to_naive_utc(now_utc)
    today = now_utc.date()

    # 1. Hồ sơ & BodyConditionLog 6 tháng gần nhất (có 1 tháng trống kiểm thử forward-fill)
    persona = _build_athlete_persona(
        rng,
        user,
        today,
        now_naive,
        randomize_profile=randomize_profile,
        randomize_name=randomize_name,
    )
    body_logs = [
        BodyConditionLog(
            user_id=user_id,
            weight=pt['weight'],
            height=pt['height'],
            body_fat=pt['body_fat'],
            muscle_mass=pt['muscle_mass'],
            date=pt['date'],
            created_at=pt['created_at'],
        )
        for pt in persona['body_points']
    ]
    db.session.add_all(body_logs)
    db.session.flush()

    # 2. WorkoutPlans, WorkoutPlanDetails & WorkoutLogs tăng tiến tạ
    workout_stats = _seed_workouts(rng, user_id, today, persona['strength_factor'])

    # 3. StepLog 6 khung giờ hôm nay
    step_count, total_steps = _seed_steps(
        rng,
        user_id,
        today,
        persona['height_cm'],
        persona['target_steps'],
    )

    # 4. Firebase RTDB Heart Rate & Resting Heart Rate
    hr_stats = _seed_realtime_hr(rng, user_id, now_naive, seed_realtime)

    # 5. SleepLog nằm trong chu kỳ 20:00 -> 20:00 UTC hiện tại
    sleep_count, total_sleep_minutes = _seed_sleep(rng, user_id, now_utc)

    # 6. MealLog 7 ngày liên tiếp từ foods.json
    latest_body_snapshot = {
        'weight': persona['current_weight'],
        'height': persona['height_cm'],
    }
    targets = user.get_nutrition_targets(latest_body=latest_body_snapshot)
    meal_count = _seed_meals(rng, user, today, targets['calories'])

    db.session.commit()

    return {
        'seed': resolved_seed,
        'bodyConditionLogs': len(body_logs),
        'workoutPlans': workout_stats['planCount'],
        'activePlanName': workout_stats['activePlanName'],
        'workoutLogsCompleted': workout_stats['completedCount'],
        'workoutLogsPlanned': workout_stats['plannedCount'],
        'workoutLogs': workout_stats['completedCount'] + workout_stats['plannedCount'],
        'stepLogs': step_count,
        'totalSteps': total_steps,
        'heartRateBpm': hr_stats['hr_bpm'],
        'restingHeartRateBpm': hr_stats['rhr_bpm'],
        'heartRateUpdated': hr_stats['hr_updated'],
        'restingHeartRateUpdated': hr_stats['rhr_updated'],
        'sleepLogs': sleep_count,
        'totalSleepMinutes': total_sleep_minutes,
        'mealLogs': meal_count,
        'fitnessGoal': persona['fitness_goal'],
    }
