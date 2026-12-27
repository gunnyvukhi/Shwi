"""
============================================================================
Tiện ích tính toán chỉ số sức khỏe (BMI, Bước chân & Hiệu suất giấc ngủ)
============================================================================

File này làm gì:
- Tính các chỉ số sức khỏe thuần túy không phụ thuộc database:
  chỉ số BMI, phân nhóm khung giờ đi bộ (6 khung trong ngày), ước tính quãng đường
  và thời gian vận động từ số bước chân, và tính hiệu suất giấc ngủ (%).

Đầu vào (Input):
- Cân nặng (`weight_kg`), chiều cao (`height_cm`), giờ trong ngày (`hour: 0..23`).
- Tổng số bước chân (`steps: int`).
- Thời gian ngủ thực tế, thời gian chờ ngủ và thời gian thức giữa đêm (đơn vị phút).

Đầu ra (Output):
- Chỉ số BMI làm tròn 1 chữ số thập phân (`float | None`).
- Nhãn khung giờ chuẩn (`'6AM'`, `'9AM'`, `'12PM'`, `'3PM'`, `'6PM'`, `'9PM'`).
- Quãng đường ước tính (`float` km), thời gian đi bộ ước tính (`int` phút),
  và hiệu suất giấc ngủ (`float` %).

Các hàm chính:
- `compute_bmi`: Tính chỉ số BMI từ cân nặng (kg) và chiều cao (cm).
- `determine_step_time_label`: Quy đổi giờ trong ngày (0-23) sang nhãn khung giờ chuẩn.
- `estimate_steps_distance_km`: Ước tính quãng đường (km) từ số bước chân.
- `estimate_steps_duration_minutes`: Ước tính số phút vận động từ số bước chân.
- `compute_sleep_efficiency`: Tính phần trăm thời gian ngủ thực tế trên tổng thời gian nằm giường.
============================================================================
"""

STANDARD_STEP_INTERVALS = ['6AM', '9AM', '12PM', '3PM', '6PM', '9PM']


def compute_bmi(weight_kg, height_cm) -> float | None:
    """Tính chỉ số BMI làm tròn 1 chữ số thập phân từ cân nặng và chiều cao.

    Input: weight_kg là cân nặng (kg), height_cm là chiều cao (cm).
    Output: chỉ số BMI (float) hoặc None nếu dữ liệu thiếu/không hợp lệ.
    """
    if weight_kg and height_cm:
        try:
            w = float(weight_kg)
            h_m = float(height_cm) / 100.0
            if h_m > 0 and w > 0:
                return round(w / (h_m * h_m), 1)
        except (ValueError, TypeError, ZeroDivisionError):
            pass
    return None


def determine_step_time_label(hour: int) -> str:
    """Quy đổi giờ trong ngày (0-23) sang một trong 6 nhãn khung giờ bước chân chuẩn.

    Input: hour (int) là giờ trong ngày từ 0 đến 23.
    Output: chuỗi nhãn khung giờ ('6AM', '9AM', '12PM', '3PM', '6PM' hoặc '9PM').
    """
    if 0 <= hour < 6:
        return '6AM'
    if 6 <= hour < 9:
        return '9AM'
    if 9 <= hour < 12:
        return '12PM'
    if 12 <= hour < 15:
        return '3PM'
    if 15 <= hour < 18:
        return '6PM'
    return '9PM'


def estimate_steps_distance_km(steps: int) -> float:
    """Ước tính quãng đường đi bộ (km) từ tổng số bước chân."""
    return round(steps * 0.00075, 2)


def estimate_steps_duration_minutes(steps: int) -> int:
    """Ước tính số phút vận động đi bộ từ tổng số bước chân."""
    return int(steps / 100)


def compute_sleep_efficiency(
    duration_minutes: int | None,
    latency_minutes: int | None = None,
    waso_minutes: int | None = None,
) -> float:
    """Tính phần trăm thời gian ngủ thực tế trên tổng thời gian nằm giường (làm tròn 1 chữ số).

    Input: duration_minutes (phút ngủ thực tế), latency_minutes (phút chờ ngủ), waso_minutes (phút thức giữa đêm).
    Output: tỷ lệ hiệu suất giấc ngủ theo % (float), trả về 0.0 nếu dữ liệu không hợp lệ.
    """
    dur = duration_minutes or 0
    lat = latency_minutes or 0
    waso = waso_minutes or 0
    time_in_bed = dur + lat + waso
    if time_in_bed > 0 and dur > 0:
        return round((dur / time_in_bed) * 100.0, 1)
    return 0.0


def _largest_remainder_percentages(values: list[float]) -> list[int]:
    """Chuyển danh sách số phút thành các phần trăm nguyên có tổng chính xác bằng 100."""
    total = sum(values)
    if total <= 0:
        return [0 for _ in values]
    raw = [(val / total) * 100.0 for val in values]
    floored = [int(x) for x in raw]
    remainder = 100 - sum(floored)
    if remainder > 0:
        indices = sorted(
            range(len(raw)),
            key=lambda i: (raw[i] - floored[i], raw[i]),
            reverse=True,
        )
        for idx in indices[:remainder]:
            floored[idx] += 1
    return floored


def compute_movement_summary(
    weight_kg,
    age,
    steps_breakdown: dict | None,
    completed_workout_logs: list | None,
) -> dict:
    """Tính calo tiêu thụ ước tính trong ngày và phân bổ 3 vùng nhịp tim từ bước chân + buổi tập hoàn thành.

    Input:
      - weight_kg: cân nặng hiện tại (kg, mặc định 70 nếu thiếu)
      - age: tuổi người dùng (mặc định 25 để tính maxHR = 220 - age)
      - steps_breakdown: dữ liệu các khung giờ bước chân hôm nay
      - completed_workout_logs: danh sách WorkoutLog trạng thái COMPLETED hôm nay
    Output: dict gồm estimatedCaloriesBurnt, stepsCalories, workoutCalories, totalActiveMinutes, maxHr, hrZones.
    """
    try:
        w = float(weight_kg) if weight_kg and float(weight_kg) > 0 else 70.0
    except (ValueError, TypeError):
        w = 70.0

    try:
        safe_age = int(age) if age and 10 <= int(age) <= 100 else 25
    except (ValueError, TypeError):
        safe_age = 25

    max_hr = max(150, 220 - safe_age)

    breakdown = steps_breakdown or {}
    total_steps = int(breakdown.get('totalSteps') or 0)
    total_distance_km = float(breakdown.get('totalDistanceKm') or 0.0)
    intervals = breakdown.get('intervals') or []

    if total_distance_km > 0:
        steps_kcal = total_distance_km * w * 0.72
    elif total_steps > 0:
        steps_kcal = total_steps * 0.04 * (w / 70.0)
    else:
        steps_kcal = 0.0

    peak_mins = 0.0
    cardio_mins = 0.0
    fat_burn_mins = 0.0

    for item in intervals:
        if not isinstance(item, dict):
            continue
        iv_steps = int(item.get('steps') or 0)
        if iv_steps <= 0:
            continue
        raw_walk = item.get('timeWalkedMinutes')
        walk_mins = max(1, int(raw_walk or estimate_steps_duration_minutes(iv_steps) or 1))
        cadence = iv_steps / walk_mins
        if cadence >= 120:
            cardio_mins += walk_mins * 0.60
            fat_burn_mins += walk_mins * 0.40
        elif cadence >= 95:
            cardio_mins += walk_mins * 0.20
            fat_burn_mins += walk_mins * 0.80
        else:
            fat_burn_mins += float(walk_mins)

    workout_kcal = 0.0
    for log in (completed_workout_logs or []):
        dur = max(0, int(getattr(log, 'duration_minutes', None) or 0))
        if dur <= 0:
            continue
        details = getattr(log, 'details', None) or []
        detail_count = len(details)
        cardio_count = 0
        compound_count = 0
        heavy_count = 0

        for d in details:
            ex = getattr(d, 'exercise', None)
            cat = (getattr(ex, 'category', None) or '').strip().lower()
            mech = (getattr(ex, 'mechanic', None) or '').strip().lower()
            d_weight = float(getattr(d, 'weight_kg', None) or 0.0)
            if cat in ('cardio', 'plyometrics'):
                cardio_count += 1
            if mech == 'compound':
                compound_count += 1
            if d_weight >= 0.6 * w:
                heavy_count += 1

        if detail_count > 0:
            cardio_ratio = cardio_count / detail_count
            compound_ratio = compound_count / detail_count
            heavy_ratio = heavy_count / detail_count
        else:
            cardio_ratio = 0.0
            compound_ratio = 0.4
            heavy_ratio = 0.3

        met = 5.0 + (1.5 * compound_ratio) + (1.0 * heavy_ratio) + (2.0 * cardio_ratio)
        met = max(4.5, min(8.5, met))
        workout_kcal += (met * 3.5 * w / 200.0) * dur

        if cardio_ratio >= 0.5:
            peak_mins += dur * 0.25
            cardio_mins += dur * 0.55
            fat_burn_mins += dur * 0.20
        elif compound_ratio >= 0.5 or heavy_ratio >= 0.4:
            peak_mins += dur * 0.22
            cardio_mins += dur * 0.48
            fat_burn_mins += dur * 0.30
        else:
            peak_mins += dur * 0.10
            cardio_mins += dur * 0.45
            fat_burn_mins += dur * 0.45

    total_active_mins = peak_mins + cardio_mins + fat_burn_mins
    peak_pct, cardio_pct, fat_burn_pct = _largest_remainder_percentages(
        [peak_mins, cardio_mins, fat_burn_mins]
    )
    rounded_steps_kcal = int(round(steps_kcal))
    rounded_workout_kcal = int(round(workout_kcal))

    return {
        'estimatedCaloriesBurnt': rounded_steps_kcal + rounded_workout_kcal,
        'stepsCalories': rounded_steps_kcal,
        'workoutCalories': rounded_workout_kcal,
        'totalActiveMinutes': int(round(total_active_mins)),
        'maxHr': max_hr,
        'hrZones': [
            {
                'key': 'peak',
                'label': 'Peak',
                'pct': peak_pct,
                'minutes': int(round(peak_mins)),
                'minBpm': int(round(max_hr * 0.85)),
                'maxBpm': max_hr,
            },
            {
                'key': 'cardio',
                'label': 'Cardio',
                'pct': cardio_pct,
                'minutes': int(round(cardio_mins)),
                'minBpm': int(round(max_hr * 0.70)),
                'maxBpm': int(round(max_hr * 0.84)),
            },
            {
                'key': 'fatBurn',
                'label': 'Fat Burn',
                'pct': fat_burn_pct,
                'minutes': int(round(fat_burn_mins)),
                'minBpm': int(round(max_hr * 0.50)),
                'maxBpm': int(round(max_hr * 0.69)),
            },
        ],
    }
