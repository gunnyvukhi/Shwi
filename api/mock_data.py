"""
mock_data.py
Module cung cấp các hàm tạo tài khoản thử nghiệm và dữ liệu mẫu thực tế
khớp 100% với cấu trúc bảng mới trong models.py và luồng dữ liệu Frontend hiện đại.
"""

from datetime import datetime, timedelta, timezone
from models import (
    db, User, BodyConditionLog, Exercise,
    SleepLog, StepLog, WorkoutPlan, WorkoutPlanDetail, WorkoutPlanDetailEx,
    WorkoutLog, MealLog
)
import firebase_service
from utils.datetime_utils import calculate_month_offset
from utils.nutrition_utils import load_food_catalog

_SEED_EXERCISE_DEFS = (
    ('Barbell_Bench_Press_-_Medium_Grip', 'Barbell Bench Press - Medium Grip', ['chest'], 'barbell'),
    ('Incline_Dumbbell_Press', 'Incline Dumbbell Press', ['chest'], 'dumbbell'),
    ('Barbell_Shoulder_Press', 'Barbell Shoulder Press', ['shoulders'], 'barbell'),
    ('Side_Lateral_Raise', 'Side Lateral Raise', ['shoulders'], 'dumbbell'),
    ('Triceps_Pushdown', 'Triceps Pushdown', ['triceps'], 'cable'),
    ('Dips_-_Triceps_Version', 'Dips - Triceps Version', ['triceps'], 'body only'),
    ('Barbell_Deadlift', 'Barbell Deadlift', ['lower back'], 'barbell'),
    ('Pullups', 'Pullups', ['lats'], 'body only'),
    ('Bent_Over_Barbell_Row', 'Bent Over Barbell Row', ['middle back'], 'barbell'),
    ('Wide-Grip_Lat_Pulldown', 'Wide-Grip Lat Pulldown', ['lats'], 'cable'),
    ('Face_Pull', 'Face Pull', ['shoulders'], 'cable'),
    ('Barbell_Curl', 'Barbell Curl', ['biceps'], 'barbell'),
    ('Dumbbell_Bicep_Curl', 'Dumbbell Bicep Curl', ['biceps'], 'dumbbell'),
    ('Barbell_Squat', 'Barbell Squat', ['quadriceps'], 'barbell'),
    ('Romanian_Deadlift', 'Romanian Deadlift', ['hamstrings'], 'barbell'),
    ('Leg_Press', 'Leg Press', ['quadriceps'], 'machine'),
    ('Leg_Extensions', 'Leg Extensions', ['quadriceps'], 'machine'),
    ('Lying_Leg_Curls', 'Lying Leg Curls', ['hamstrings'], 'machine'),
    ('Standing_Calf_Raises', 'Standing Calf Raises', ['calves'], 'machine'),
    ('Plank', 'Plank', ['abdominals'], 'body only'),
    ('Cable_Crunch', 'Cable Crunch', ['abdominals'], 'cable'),
)

_PROGRESSIVE_TRACKED_SLUGS = {
    'Barbell_Bench_Press_-_Medium_Grip',
    'Barbell_Squat',
    'Barbell_Deadlift',
    'Wide-Grip_Lat_Pulldown',
    'Barbell_Shoulder_Press',
    'Bent_Over_Barbell_Row',
    'Romanian_Deadlift',
}


def _resolve_seed_exercises() -> dict[str, Exercise]:
    """Lấy danh sách các bài tập chuẩn dùng để tạo giáo án mẫu, tự bổ sung nếu thiếu."""
    slugs = [item[0] for item in _SEED_EXERCISE_DEFS]
    existing = {ex.slug: ex for ex in Exercise.query.filter(Exercise.slug.in_(slugs)).all()}

    created_any = False
    for slug, name, primary_muscles, equipment in _SEED_EXERCISE_DEFS:
        if slug not in existing:
            ex = Exercise(
                slug=slug,
                name=name,
                category='strength',
                equipment=equipment,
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
    name: str = 'Shwi Demo Athlete'
) -> User:
    """Tạo mới hoặc lấy lại tài khoản người dùng thử nghiệm với đầy đủ thông tin hồ sơ.

    Input: email (địa chỉ email tài khoản), password (mật khẩu đăng nhập), name (tên hiển thị).
    Output: Đối tượng User đã được xác thực và cập nhật đầy đủ UserInfo.
    """
    user = User.query.filter_by(email=email).first()
    if not user:
        user = User(
            name=name,
            email=email,
            is_verified=True,
            role='user'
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

    # Đảm bảo UserInfo đầy đủ và nhất quán với dữ liệu cân nặng mục tiêu
    info = user.get_info()
    info.name = name
    info.bio = "Fitness enthusiast & strength training athlete"
    info.fitness_goal = 0  # 0: Giảm mỡ / Cut
    info.target_weight = 70.0
    info.target_steps = 12000
    info.target_calories = None
    info.target_protein = None
    info.target_carbs = None
    info.target_fat = None
    info.gender = 0  # 0: Nam
    info.phone = "+84 555-0199-1234"
    info.yob = 2001
    db.session.commit()

    return user


def _add_plan_exercises(
    detail: WorkoutPlanDetail,
    ex_map: dict[str, Exercise],
    specs: list[tuple[str, int, str, float, int]],
) -> None:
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


def _create_meal_from_catalog(
    user_id: int,
    food_map: dict[str, dict],
    food_id: str,
    meal_type: str,
    dt_eaten: datetime,
    scale: float = 1.0,
    fallback: tuple[str, str, float, float, float, float, float] = ('Cơm ức gà áp chảo', '1 phần (350g)', 520.0, 42.0, 56.0, 12.0, 3.0),
) -> MealLog:
    item = food_map.get(food_id)
    if item:
        name = item.get('nameVi') or item.get('name_vi') or fallback[0]
        base_serving = item.get('servingLabelVi') or item.get('serving_label_vi') or fallback[1]
        serving_desc = base_serving if scale == 1.0 else f"{scale:g}× {base_serving}"
        cal = round(float(item.get('calories', fallback[2])) * scale, 1)
        pro = round(float(item.get('protein', fallback[3])) * scale, 1)
        carb = round(float(item.get('carbs', fallback[4])) * scale, 1)
        fat = round(float(item.get('fat', fallback[5])) * scale, 1)
        fib = round(float(item.get('fiber', fallback[6])) * scale, 1)
    else:
        name, serving_desc, cal, pro, carb, fat, fib = fallback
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
        datetime_eaten=dt_eaten,
    )


def seed_mock_logs(user_id: int, clear_existing: bool = True, seed_realtime: bool = True) -> dict:
    """Tạo dữ liệu mẫu đầy đủ khớp với models.py và luồng dữ liệu Frontend hiện tại.

    Input:
      - user_id: ID người dùng cần tạo dữ liệu
      - clear_existing: True để xóa sạch dữ liệu cũ của user trước khi tạo mới
      - seed_realtime: True để đồng bộ nhịp tim mẫu lên Firebase RTDB
    Output: Dict thống kê số lượng bản ghi đã tạo theo từng nhóm dữ liệu.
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

    now = datetime.now(timezone.utc)
    today = now.date()

    # 1. BodyConditionLog (Chuỗi giảm cân 6 tháng gần nhất + giữ tháng trống để kiểm thử forward-fill)
    d_5m = calculate_month_offset(today, -5)
    d_4m = calculate_month_offset(today, -4)
    d_2m = calculate_month_offset(today, -2)
    d_1m = calculate_month_offset(today, -1)

    body_logs = [
        BodyConditionLog(user_id=user_id, weight=80.5, height=178.0, body_fat=19.2, muscle_mass=58.6, date=d_5m),
        BodyConditionLog(user_id=user_id, weight=79.0, height=178.0, body_fat=18.4, muscle_mass=58.9, date=d_4m),
        # Tháng -3 bỏ qua để kiểm thử forward-fill trong get_monthly_weight_history()
        BodyConditionLog(user_id=user_id, weight=77.4, height=178.0, body_fat=17.4, muscle_mass=59.3, date=d_2m),
        BodyConditionLog(user_id=user_id, weight=75.8, height=178.0, body_fat=16.6, muscle_mass=59.8, date=d_1m),
        BodyConditionLog(user_id=user_id, weight=74.2, height=178.0, body_fat=15.8, muscle_mass=60.4, date=today),
    ]
    db.session.add_all(body_logs)

    # 2. WorkoutPlan, WorkoutPlanDetail & WorkoutPlanDetailEx (dùng bài tập thật từ bảng Exercise)
    ex_map = _resolve_seed_exercises()
    monday = today - timedelta(days=today.weekday())
    anchor = monday - timedelta(days=21)  # Bắt đầu từ Thứ Hai 3 tuần trước

    plan1 = WorkoutPlan(
        user_id=user_id,
        name='Push Pull Legs',
        priority=1,
        length=4,
        is_active=True,
        activated_at=anchor,
    )
    db.session.add(plan1)
    db.session.flush()

    plan2 = WorkoutPlan(
        user_id=user_id,
        name='Upper / Lower Split',
        priority=2,
        length=4,
        is_active=False,
        activated_at=None,
    )
    db.session.add(plan2)
    db.session.flush()

    push_detail = WorkoutPlanDetail(plan_id=plan1.id, day_order=1, title='Push Day', day_type='WORKOUT')
    pull_detail = WorkoutPlanDetail(plan_id=plan1.id, day_order=2, title='Pull Day', day_type='WORKOUT')
    legs_detail = WorkoutPlanDetail(plan_id=plan1.id, day_order=3, title='Leg Day', day_type='WORKOUT')
    ppl_rest = WorkoutPlanDetail(plan_id=plan1.id, day_order=4, title='Rest Day', day_type='REST')

    upper_detail = WorkoutPlanDetail(plan_id=plan2.id, day_order=1, title='Upper Body', day_type='WORKOUT')
    lower_detail = WorkoutPlanDetail(plan_id=plan2.id, day_order=2, title='Lower Body', day_type='WORKOUT')
    ul_rest = WorkoutPlanDetail(plan_id=plan2.id, day_order=3, title='Rest Day', day_type='REST')
    full_detail = WorkoutPlanDetail(plan_id=plan2.id, day_order=4, title='Full Body', day_type='WORKOUT')

    ppl_details = [push_detail, pull_detail, legs_detail, ppl_rest]
    db.session.add_all(ppl_details + [upper_detail, lower_detail, ul_rest, full_detail])
    db.session.flush()

    _add_plan_exercises(push_detail, ex_map, [
        ('Barbell_Bench_Press_-_Medium_Grip', 4, '8', 85.0, 120),
        ('Incline_Dumbbell_Press', 3, '10', 28.0, 90),
        ('Barbell_Shoulder_Press', 3, '8', 52.5, 90),
        ('Side_Lateral_Raise', 3, '15', 12.0, 60),
        ('Triceps_Pushdown', 3, '12', 30.0, 60),
    ])
    _add_plan_exercises(pull_detail, ex_map, [
        ('Barbell_Deadlift', 3, '5', 140.0, 150),
        ('Wide-Grip_Lat_Pulldown', 4, '10', 65.0, 90),
        ('Bent_Over_Barbell_Row', 4, '8', 75.0, 90),
        ('Face_Pull', 3, '15', 22.5, 60),
        ('Barbell_Curl', 3, '10', 35.0, 60),
        ('Plank', 3, '60', 0.0, 45),
    ])
    _add_plan_exercises(legs_detail, ex_map, [
        ('Barbell_Squat', 4, '8', 115.0, 150),
        ('Romanian_Deadlift', 3, '10', 95.0, 120),
        ('Leg_Press', 3, '12', 160.0, 90),
        ('Lying_Leg_Curls', 3, '12', 45.0, 60),
        ('Standing_Calf_Raises', 4, '15', 60.0, 60),
    ])

    _add_plan_exercises(upper_detail, ex_map, [
        ('Barbell_Bench_Press_-_Medium_Grip', 4, '8', 85.0, 120),
        ('Bent_Over_Barbell_Row', 4, '8', 75.0, 90),
        ('Barbell_Shoulder_Press', 3, '10', 50.0, 90),
        ('Wide-Grip_Lat_Pulldown', 3, '12', 62.5, 90),
        ('Dumbbell_Bicep_Curl', 3, '12', 14.0, 60),
        ('Triceps_Pushdown', 3, '12', 27.5, 60),
    ])
    _add_plan_exercises(lower_detail, ex_map, [
        ('Barbell_Squat', 4, '6', 120.0, 150),
        ('Romanian_Deadlift', 4, '8', 100.0, 120),
        ('Leg_Extensions', 3, '12', 55.0, 60),
        ('Lying_Leg_Curls', 3, '12', 45.0, 60),
        ('Standing_Calf_Raises', 4, '15', 60.0, 60),
        ('Cable_Crunch', 3, '15', 35.0, 60),
    ])
    _add_plan_exercises(full_detail, ex_map, [
        ('Incline_Dumbbell_Press', 3, '10', 26.0, 90),
        ('Pullups', 3, '10', 0.0, 90),
        ('Leg_Press', 3, '12', 150.0, 90),
        ('Dips_-_Triceps_Version', 3, '12', 0.0, 60),
    ])
    db.session.flush()

    # 3. Sinh lịch sử WorkoutLog + WorkoutLogDetail tăng tiến tạ từ anchor -> hôm qua (KHÔNG sinh COMPLETED ở tương lai)
    completed_count = 0
    planned_count = 0
    curr_d = anchor
    while curr_d < today:
        elapsed = (curr_d - anchor).days
        detail = ppl_details[elapsed % len(ppl_details)]
        if (detail.day_type or 'WORKOUT').upper() == 'WORKOUT':
            week_idx = min(3, elapsed // 7)
            weight_offset = (week_idx - 3) * 2.5  # -7.5, -5.0, -2.5, 0.0 kg tiến độ tăng dần
            duration = 54 + (week_idx * 2) + ((detail.day_order - 1) * 3)
            log = WorkoutLog(
                user_id=user_id,
                plan_detail_id=detail.id,
                workout_date=curr_d,
                workout_name=detail.title or f"Day {detail.day_order}",
                duration_minutes=duration,
                status='COMPLETED',
                is_customized=False,
                created_at=datetime(curr_d.year, curr_d.month, curr_d.day, 17, 30, tzinfo=timezone.utc),
            )
            log.populate_from_plan_detail(detail)
            for ld in log.details:
                if ld.exercise and ld.exercise.slug in _PROGRESSIVE_TRACKED_SLUGS and (ld.weight_kg or 0) > 0:
                    ld.weight_kg = max(5.0, round(float(ld.weight_kg) + weight_offset, 1))
            db.session.add(log)
            completed_count += 1
        curr_d += timedelta(days=1)

    # Tạo các buổi PLANNED từ hôm nay đến hết Chủ nhật tuần hiện tại theo lịch đang kích hoạt
    sunday = monday + timedelta(days=6)
    curr_d = today
    while curr_d <= sunday:
        elapsed = max(0, (curr_d - anchor).days)
        detail = ppl_details[elapsed % len(ppl_details)]
        if (detail.day_type or 'WORKOUT').upper() == 'WORKOUT':
            planned_log = WorkoutLog(
                user_id=user_id,
                plan_detail_id=detail.id,
                workout_date=curr_d,
                workout_name=detail.title or f"Day {detail.day_order}",
                duration_minutes=max(45, len(detail.exercises) * 15),
                status='PLANNED',
                is_customized=False,
                created_at=datetime(curr_d.year, curr_d.month, curr_d.day, 8, 0, tzinfo=timezone.utc),
            )
            planned_log.populate_from_plan_detail(detail)
            db.session.add(planned_log)
            planned_count += 1
        curr_d += timedelta(days=1)

    # 4. StepLog (Đầy đủ 6 khung giờ chuẩn hôm nay, tổng 9,450 bước ~ 79% mục tiêu 12,000 bước)
    step_intervals_data = [
        ('6AM', 650, 0.50, 7),
        ('9AM', 1450, 1.10, 15),
        ('12PM', 2100, 1.60, 21),
        ('3PM', 1850, 1.40, 18),
        ('6PM', 2550, 1.90, 25),
        ('9PM', 850, 0.65, 9),
    ]
    for label, steps, dist, mins in step_intervals_data:
        db.session.add(StepLog(
            user_id=user_id,
            date=today,
            time_label=label,
            steps=steps,
            distance_km=dist,
            time_walked_minutes=mins,
        ))

    # 5. Firebase RTDB Heart Rate & Resting Heart Rate
    hr_updated = False
    rhr_updated = False
    if seed_realtime:
        try:
            firebase_service.save_heart_rate(user_id=user_id, bpm=86, recorded_at=now)
            hr_updated = True
        except Exception as exc:
            print(f"[Seed Warning] Failed saving realtime HR: {exc}")
        try:
            firebase_service.save_resting_heart_rate(user_id=user_id, bpm=61, recorded_at=now)
            rhr_updated = True
        except Exception as exc:
            print(f"[Seed Warning] Failed saving realtime RHR: {exc}")

    # 6. SleepLog (Chu kỳ ngủ hôm qua 20:00 -> hôm nay 20:00: 7h35 đêm + 25p ngủ trưa = 8h00)
    yesterday = today - timedelta(days=1)
    sleep_dt_yesterday = datetime(yesterday.year, yesterday.month, yesterday.day, 23, 0, tzinfo=timezone.utc)
    sleep_dt_today_nap = datetime(today.year, today.month, today.day, 13, 15, tzinfo=timezone.utc)
    db.session.add(SleepLog(
        user_id=user_id,
        duration_minutes=455,
        sleep_latency_minutes=14,
        waso_minutes=18,
        deep_sleep_minutes=102,
        rem_sleep_minutes=112,
        light_sleep_minutes=241,
        sleep_date=sleep_dt_yesterday,
    ))
    db.session.add(SleepLog(
        user_id=user_id,
        duration_minutes=25,
        sleep_latency_minutes=5,
        waso_minutes=0,
        deep_sleep_minutes=0,
        rem_sleep_minutes=5,
        light_sleep_minutes=20,
        sleep_date=sleep_dt_today_nap,
    ))

    # 7. MealLog (7 ngày liên tiếp với món ăn thật từ foods.json kèm serving_desc, fiber, source)
    food_map = _load_seed_food_catalog()
    weekly_menus: dict[int, list[tuple[str, str, int, int, float]]] = {
        -6: [
            ('pho-bo-tai', 'breakfast', 7, 25, 1.0),
            ('com-tam-suon-bi-cha', 'lunch', 12, 15, 1.0),
            ('whey-protein', 'snack', 16, 10, 1.0),
            ('uc-ga-ap-chao', 'dinner', 19, 30, 2.0),
            ('com-gao-lut', 'dinner', 19, 32, 1.0),
        ],
        -5: [
            ('banh-mi-op-la', 'breakfast', 7, 30, 1.0),
            ('bun-bo-hue', 'lunch', 12, 20, 1.0),
            ('sua-chua-hy-lap', 'snack', 15, 45, 1.0),
            ('ca-hoi-ap-chao', 'dinner', 19, 25, 1.5),
            ('com-gao-lut', 'dinner', 19, 28, 1.0),
        ],
        -4: [
            ('yen-mach', 'breakfast', 7, 20, 1.0),
            ('whey-protein', 'breakfast', 7, 25, 1.0),
            ('bun-cha-ha-noi', 'lunch', 12, 10, 1.0),
            ('chuoi', 'snack', 16, 0, 1.0),
            ('thit-bo-xao-bong-cai', 'dinner', 19, 15, 1.5),
            ('com-trang', 'dinner', 19, 20, 1.0),
        ],
        -3: [
            ('xoi-ga', 'breakfast', 7, 40, 1.0),
            ('salad-uc-ga', 'lunch', 12, 30, 1.2),
            ('com-gao-lut', 'lunch', 12, 32, 1.0),
            ('protein-bar', 'snack', 16, 15, 1.0),
            ('ca-basa-ro-phi', 'dinner', 19, 25, 2.0),
            ('khoai-lang-luoc', 'dinner', 19, 28, 1.5),
        ],
        -2: [
            ('pho-ga', 'breakfast', 7, 30, 1.0),
            ('bun-thit-nuong', 'lunch', 12, 15, 1.0),
            ('hanh-nhan', 'snack', 16, 5, 1.0),
            ('uc-ga-ap-chao', 'dinner', 19, 30, 2.0),
            ('bong-cai-xanh', 'dinner', 19, 32, 1.5),
            ('com-gao-lut', 'dinner', 19, 35, 1.0),
        ],
        -1: [
            ('banh-mi-ga-xe', 'breakfast', 7, 25, 1.0),
            ('com-ga-xoi-mo', 'lunch', 12, 20, 0.9),
            ('whey-protein', 'snack', 16, 20, 1.0),
            ('thit-bo-nac', 'dinner', 19, 25, 1.5),
            ('khoai-lang-luoc', 'dinner', 19, 28, 1.5),
        ],
        0: [
            ('yen-mach', 'breakfast', 7, 30, 1.0),
            ('whey-protein', 'breakfast', 7, 32, 1.0),
            ('salad-uc-ga', 'lunch', 12, 15, 1.3),
            ('com-gao-lut', 'lunch', 12, 18, 1.0),
            ('protein-bar', 'snack', 16, 0, 1.0),
            ('chuoi', 'snack', 16, 5, 1.0),
        ],
    }

    meal_logs_created = 0
    for day_offset, entries in weekly_menus.items():
        d_target = today + timedelta(days=day_offset)
        for food_id, m_type, hour, minute, scale in entries:
            dt_eat = datetime(d_target.year, d_target.month, d_target.day, hour, minute, tzinfo=timezone.utc)
            db.session.add(_create_meal_from_catalog(
                user_id=user_id,
                food_map=food_map,
                food_id=food_id,
                meal_type=m_type,
                dt_eaten=dt_eat,
                scale=scale,
            ))
            meal_logs_created += 1

    db.session.commit()

    return {
        'bodyConditionLogs': len(body_logs),
        'workoutPlans': 2,
        'workoutLogsCompleted': completed_count,
        'workoutLogsPlanned': planned_count,
        'workoutLogs': completed_count + planned_count,
        'stepLogs': len(step_intervals_data),
        'heartRateUpdated': hr_updated,
        'restingHeartRateUpdated': rhr_updated,
        'sleepLogs': 2,
        'mealLogs': meal_logs_created,
    }
