# pyright: reportGeneralTypeIssues=false
# pyright: reportAttributeAccessIssue=false
# pyright: reportAssignmentType=false
# pyright: reportCallIssue=false
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy.orm import selectinload
from werkzeug.security import generate_password_hash, check_password_hash
from datetime import date, datetime, timedelta, timezone
import logging
import math
from utils.datetime_utils import (
    format_duration_hm,
    format_utc_iso,
    normalize_workout_date,
    parse_date_str,
)
from utils.health_metrics_utils import (
    STANDARD_STEP_INTERVALS,
    compute_bmi as compute_bmi_value,
    compute_movement_summary,
    compute_sleep_efficiency,
    determine_step_time_label,
)
from utils.nutrition_utils import (
    VALID_MEAL_TYPES,
    compute_nutrition_targets,
    normalize_meal_type,
)
from utils.input_validation import normalize_list_fields
from utils.workout_utils import (
    VALID_WORKOUT_STATUSES,
    normalize_exercise_prescription,
)
db = SQLAlchemy()
logger = logging.getLogger(__name__)

class User(db.Model):
    """
    Model người dùng cốt lõi, quản lý xác thực, thông tin đăng nhập, vai trò và token bảo mật.
    """
    __tablename__ = 'users'
    __allow_unmapped__ = True

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    email = db.Column(db.String(120), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), default='user', nullable=False)
    is_verified = db.Column(db.Boolean, default=False, nullable=False)
    otp_code = db.Column(db.String(6), nullable=True)
    otp_expiry = db.Column(db.DateTime, nullable=True)
    otp_purpose = db.Column(db.String(30), nullable=True)
    google_id = db.Column(db.String(255), unique=True, nullable=True)
    apple_id = db.Column(db.String(255), unique=True, nullable=True)
    token_version = db.Column(db.Integer, default=0, nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    # Quan hệ 1-1 với UserInfo
    info = db.relationship(
        'UserInfo',
        backref=db.backref('user', lazy='joined'),
        uselist=False,
        cascade='all, delete-orphan',
        lazy='joined'
    )

    # Quan hệ tới các bảng nhật ký, tự động xóa bản ghi liên quan khi xóa người dùng
    sleep_logs = db.relationship('SleepLog', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    step_logs = db.relationship('StepLog', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    workout_plans = db.relationship('WorkoutPlan', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    workout_logs = db.relationship('WorkoutLog', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    meal_logs = db.relationship('MealLog', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    body_condition_logs = db.relationship('BodyConditionLog', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    ### WORKOUT -> chỉ gym, ACTIVITY là tất cả các hoạt động khác như chạy bộ, đạp xe, bơi lội
    ### FOOD -> cần lưu macro đầy đủ từ các vi chất quan trọng (hiện tại chỉ lưu Carb, Protein, Fat)
    ### BODY -> Hiện tại chỉ đang lưu chiều cao cân nặng, có thể mở rộng thêm số đo các bộ phận khác trong tương lai

    def __init__(self, **kwargs):
        """Khởi tạo người dùng và tự động gắn hồ sơ UserInfo đi kèm.

        Input: **kwargs - các trường tài khoản và tùy chọn name, avatar_url khi đăng ký.
        Output: Không trả về.
        """
        # Tách thông tin hồ sơ được truyền khi đăng ký (trực tiếp, Google, Apple)
        name = kwargs.pop('name', '')
        avatar_url = kwargs.pop('avatar_url', None)

        super().__init__(**kwargs)

        # Tự động tạo hoặc cập nhật hồ sơ UserInfo đi kèm
        if not self.info:
            self.info = UserInfo(name=name or 'NPC', avatar_url=avatar_url)
        else:
            if name:
                self.info.name = name
            if avatar_url:
                self.info.avatar_url = avatar_url

    def get_info(self):
        """Đảm bảo bản ghi UserInfo luôn tồn tại và trả về đối tượng đó."""
        if not self.info:
            self.info = UserInfo()
        return self.info

    # Các phương thức xử lý mật khẩu
    def set_password(self, password: str):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password: str) -> bool:
        if not self.password_hash:
            return False
        return check_password_hash(self.password_hash, password)

    # Thuộc tính định danh người dùng
    @property
    def name(self):
        return self.get_info().name or 'NPC'

    @name.setter
    def name(self, value):
        self.get_info().name = value

    @property
    def avatar_url(self):
        return self.get_info().avatar_url or None

    @avatar_url.setter
    def avatar_url(self, value):
        self.get_info().avatar_url = value

    # Chỉ số cơ thể hiện tại (bản ghi mới nhất từ BodyConditionLog)
    @property
    def latest_body_condition(self):
        """Lấy thông tin thể trạng mới nhất từ BodyConditionLog.

        Input: Không có.
        Output: dict chứa các chỉ số cơ thể mới nhất, hoặc dict rỗng nếu chưa có dữ liệu.
        """
        try:
            record = self.body_condition_logs.order_by(
                BodyConditionLog.date.desc(),
                BodyConditionLog.created_at.desc(),
                BodyConditionLog.id.desc()
            ).first()
            return record.to_dict() if record is not None else {}
        except Exception as exc:
            logger.exception('[User.latest_body_condition] Failed for user %s: %s', self.id, exc)
            db.session.rollback()
            return {}

    def get_monthly_weight_history(self):
        """Lấy lịch sử cân nặng theo từng tháng trong 6 tháng gần nhất.

        Input: Không có.
        Output: list các dict {'month': 'MM/YY', 'weight': float}, rỗng nếu chưa từng ghi cân nặng.
        """
        now = datetime.now(timezone.utc)
        today = now.date()

        # Tạo danh sách 6 tháng liên tiếp tính đến tháng hiện tại (ví dụ: 5 tháng trước -> hôm nay)
        base_idx = today.year * 12 + today.month - 1
        target_months = []
        for offset in range(5, -1, -1):
            idx = base_idx - offset
            target_months.append((idx // 12, idx % 12 + 1))

        start_date = date(target_months[0][0], target_months[0][1], 1)

        # 1. Chỉ lấy 2 cột cần thiết (date, weight) bằng with_entities để tránh khởi tạo toàn bộ model ORM.
        # 2. Sắp xếp theo (date.desc(), id.desc()) khớp với chỉ mục kết hợp (user_id, date) + khóa chính InnoDB để tránh sắp xếp bổ sung.
        logs = self.body_condition_logs.with_entities(
            BodyConditionLog.date,
            BodyConditionLog.weight
        ).filter(
            BodyConditionLog.date >= start_date,
            BodyConditionLog.date <= today
        ).order_by(
            BodyConditionLog.date.desc(),
            BodyConditionLog.id.desc()
        ).all()

        # Ánh xạ mỗi tháng tới cân nặng mới nhất (do danh sách xếp mới nhất trước nên bản ghi đầu tiên của tháng là mới nhất)
        month_to_weight = {}
        for log_date, log_weight in logs:
            if log_date:
                key = (log_date.year, log_date.month)
                if key not in month_to_weight:
                    month_to_weight[key] = round(float(log_weight), 1)

        # Xác định cân nặng mốc cho tháng đầu tiên nếu tháng đó chưa có bản ghi nào
        last_weight = None
        if target_months[0] not in month_to_weight:
            prior_log = self.body_condition_logs.with_entities(
                BodyConditionLog.weight
            ).filter(
                BodyConditionLog.date < start_date
            ).order_by(
                BodyConditionLog.date.desc(),
                BodyConditionLog.id.desc()
            ).first()
            if prior_log and prior_log[0] is not None:
                last_weight = round(float(prior_log[0]), 1)
            elif month_to_weight:
                # Nếu không có dữ liệu trước đó, dùng cân nặng sớm nhất trong khoảng cho các tháng đầu
                for y, m in target_months:
                    if (y, m) in month_to_weight:
                        last_weight = month_to_weight[(y, m)]
                        break

        # Nếu người dùng chưa từng ghi cân nặng nào thì trả về danh sách rỗng
        if last_weight is None and not month_to_weight:
            return []

        # Tạo danh sách 6 tháng, giữ nguyên cân nặng tháng trước cho những tháng không có dữ liệu
        result = []
        for y, m in target_months:
            key = (y, m)
            if key in month_to_weight:
                last_weight = month_to_weight[key]

            if last_weight is not None:
                result.append({
                    'month': f"{m:02d}/{str(y)[-2:]}",
                    'weight': last_weight
                })

        return result
    
            
    def get_today_sleep_logs(self):
        """Gom tất cả bản ghi giấc ngủ trong chu kỳ hôm nay (20:00 hôm qua đến 20:00 hôm nay) thành một tổng hợp.

        Input: Không có.
        Output: dict tổng hợp thời lượng, hiệu suất và các giai đoạn ngủ, hoặc dict rỗng nếu chưa có dữ liệu.
        """
        try:
            now = datetime.now(timezone.utc)
            window_day = now.date() + timedelta(days=1) if now.hour >= 20 else now.date()
            window_prev = window_day - timedelta(days=1)

            # Xác định khung thời gian 20:00 -> 20:00 theo UTC (dịch +1 ngày nếu đã qua 20:00 UTC)
            start_naive = datetime(window_prev.year, window_prev.month, window_prev.day, 20, 0, 0)
            end_naive = datetime(window_day.year, window_day.month, window_day.day, 20, 0, 0)

            logs = self.sleep_logs.filter(
                SleepLog.sleep_date >= start_naive,
                SleepLog.sleep_date <= end_naive,
            ).order_by(SleepLog.sleep_date.asc(), SleepLog.id.asc()).all()

            if not logs:
                return {}

            total_duration = sum(log.duration_minutes or 0 for log in logs)

            # Cộng tổng các giai đoạn ngủ và chỉ số liên quan
            deep_vals = [l.deep_sleep_minutes for l in logs if l.deep_sleep_minutes is not None]
            rem_vals = [l.rem_sleep_minutes for l in logs if l.rem_sleep_minutes is not None]
            light_vals = [l.light_sleep_minutes for l in logs if l.light_sleep_minutes is not None]
            latency_vals = [l.sleep_latency_minutes for l in logs if l.sleep_latency_minutes is not None]
            waso_vals = [l.waso_minutes for l in logs if l.waso_minutes is not None]

            total_deep = sum(deep_vals) if deep_vals else None
            total_rem = sum(rem_vals) if rem_vals else None
            total_light = sum(light_vals) if light_vals else None
            total_latency = sum(latency_vals) if latency_vals else None
            total_waso = sum(waso_vals) if waso_vals else None

            sleep_efficiency = compute_sleep_efficiency(total_duration, total_latency, total_waso)

            return {
                'id': logs[-1].id,
                'durationDisplay': format_duration_hm(total_duration, space=True),
                'sleepEfficiency': sleep_efficiency,
                'sleepLatencyMinutes': total_latency,
                'wasoMinutes': total_waso,
                'deepSleepMinutes': total_deep,
                'remSleepMinutes': total_rem,
                'lightSleepMinutes': total_light,
                'timeLabel': 'Today',
                'logCount': len(logs)
            }
        except Exception as exc:
            logger.exception('[User.get_today_sleep_logs] Failed for user %s: %s', self.id, exc)
            db.session.rollback()
            return {}
    
    def get_today_steps_breakdown(self, target_date=None):
        """Lấy thông tin bước chân theo từng khung giờ của một ngày cụ thể (khung giờ chưa có dữ liệu mặc định là 0).

        Input: target_date (date | None) - ngày cần lấy dữ liệu (mặc định hôm nay theo UTC).
        Output: dict gồm date, totalSteps, totalDistanceKm, totalWalkedMinutes và danh sách 6 khung giờ.
        """
        try:
            if not target_date:
                target_date = datetime.now(timezone.utc).date()

            # Lấy tất cả bản ghi bước chân của người dùng trong ngày này
            logs = self.step_logs.filter(StepLog.date == target_date).all()
            logs_by_label = {log.time_label: log for log in logs}

            intervals = []
            total_steps = 0
            total_distance = 0.0
            total_minutes = 0

            for label in StepLog.STANDARD_INTERVALS:
                log = logs_by_label.get(label)
                step_val = log.steps if log else 0
                dist_val = log.distance_km if log else 0.0
                mins_val = log.time_walked_minutes if log else 0

                total_steps += step_val
                total_distance += dist_val
                total_minutes += mins_val

                intervals.append({
                    'timeLabel': label,
                    'steps': step_val,
                    'distanceKm': round(dist_val, 2),
                    'timeWalkedMinutes': mins_val
                })

            return {
                'date': target_date.isoformat(),
                'totalSteps': total_steps,
                'totalDistanceKm': round(total_distance, 2),
                'totalWalkedMinutes': total_minutes,
                'intervals': intervals  # 6 phần tử tương ứng 6AM, 9AM, 12PM, 3PM, 6PM, 9PM
            }
        except Exception as exc:
            logger.exception('[User.get_today_steps_breakdown] Failed for user %s: %s', self.id, exc)
            db.session.rollback()
            return {
                'date': target_date.isoformat() if target_date else '',
                'totalSteps': 0,
                'totalDistanceKm': 0.0,
                'totalWalkedMinutes': 0,
                'intervals': [{'timeLabel': lbl, 'steps': 0, 'distanceKm': 0.0, 'timeWalkedMinutes': 0} for lbl in StepLog.STANDARD_INTERVALS]
            }

    def get_this_week_workout_logs(self):
        """Lấy thông tin các buổi tập đã hoàn thành từ đầu tuần (Thứ 2) đến hôm nay theo từng thứ.

        Input: Không có.
        Output: dict có key là tên thứ tiếng Anh (Monday, Tuesday, ...) và value là {'name': ..., 'time': ...}.
        """
        try:
            now = datetime.now(timezone.utc)
            today = now.date()
            # start_of_week là Thứ 2 (weekday 0)
            start_of_week = today - timedelta(days=today.weekday())

            logs = self.workout_logs.filter(
                WorkoutLog.workout_date >= start_of_week,
                WorkoutLog.workout_date <= today,
                WorkoutLog.status == 'COMPLETED',
            ).order_by(
                WorkoutLog.workout_date.asc(),
                WorkoutLog.created_at.asc(),
                WorkoutLog.id.asc()
            ).all()

            if not logs:
                return {}

            # Nhóm các bản ghi theo ngày tập thực tế
            logs_by_date = {}
            for log in logs:
                d = log.workout_date
                if not d:
                    continue
                logs_by_date.setdefault(d, []).append(log)

            result = {}

            curr = start_of_week
            while curr <= today:
                if curr in logs_by_date:
                    day_logs = logs_by_date[curr]
                    day_name = curr.strftime('%A')

                    # Ghép tên các buổi tập trong ngày
                    names = [l.workout_name for l in day_logs if l.workout_name]
                    combined_names = " + ".join(names) if names else "Workout"

                    # Tính tổng thời gian tập trong ngày
                    total_minutes = sum(l.duration_minutes or 0 for l in day_logs)
                    duration_str = format_duration_hm(total_minutes, space=False)

                    result[day_name] = {
                        'name': combined_names,
                        'time': duration_str
                    }
                curr += timedelta(days=1)

            return result
        except Exception as exc:
            logger.exception('[User.get_this_week_workout_logs] Failed for user %s: %s', self.id, exc)
            db.session.rollback()
            return {}

    def get_nutrition_targets(self, latest_body=None):
        """Tính mục tiêu calo và macro hằng ngày từ mục tiêu tùy chỉnh trong UserInfo hoặc theo công thức mặc định.

        Input: latest_body (dict | None) - dữ liệu thể trạng mới nhất nếu đã lấy sẵn.
        Output: dict chứa các mục tiêu dinh dưỡng hằng ngày.
        """
        info = self.get_info()
        latest = latest_body if latest_body is not None else (self.latest_body_condition or {})

        return compute_nutrition_targets(
            weight=latest.get('weight'),
            height=latest.get('height'),
            age=info.age,
            gender=info.gender,
            fitness_goal=info.fitness_goal,
            target_calories=info.target_calories,
            target_protein=info.target_protein,
            target_carbs=info.target_carbs,
            target_fat=info.target_fat,
        )

    def _get_meal_logs_in_date_range(self, start_date: date, end_date: date, ordered: bool = False):
        """Truy vấn các bản ghi MealLog của user trong khoảng ngày [start_date, end_date]."""
        start_dt = datetime(start_date.year, start_date.month, start_date.day, 0, 0, 0)
        next_day = end_date + timedelta(days=1)
        end_exclusive = datetime(next_day.year, next_day.month, next_day.day, 0, 0, 0)

        query = self.meal_logs.filter(
            MealLog.datetime_eaten >= start_dt,
            MealLog.datetime_eaten < end_exclusive,
        )
        if ordered:
            query = query.order_by(MealLog.datetime_eaten.asc(), MealLog.id.asc())
        return query.all()

    def get_today_nutrition(self, target_date=None, latest_body=None):
        """Tổng hợp dinh dưỡng và danh sách bữa ăn của một ngày cụ thể.

        Input: target_date (date | None) - ngày cần tổng hợp (mặc định hôm nay); latest_body (dict | None) - thể trạng mới nhất.
        Output: dict gồm calories, protein, carbs, fat, fiber, số bữa ăn, mục tiêu và danh sách bữa ăn.
        """
        try:
            if not target_date:
                target_date = datetime.now(timezone.utc).date()

            logs = self._get_meal_logs_in_date_range(target_date, target_date, ordered=True)

            total_calories = sum(l.calories or 0.0 for l in logs)
            total_protein = sum(l.protein or 0.0 for l in logs)
            total_carbs = sum(l.carbs or 0.0 for l in logs)
            total_fat = sum(l.fat or 0.0 for l in logs)
            total_fiber = sum(l.fiber or 0.0 for l in logs)

            return {
                'date': target_date.isoformat(),
                'calories': round(total_calories, 1),
                'protein': round(total_protein, 1),
                'carbs': round(total_carbs, 1),
                'fat': round(total_fat, 1),
                'fiber': round(total_fiber, 1),
                'mealCount': len(logs),
                'targets': self.get_nutrition_targets(latest_body=latest_body),
                'meals': [item.to_dict() for item in logs]
            }
        except Exception as exc:
            logger.exception('[User.get_today_nutrition] Failed for user %s: %s', self.id, exc)
            db.session.rollback()
            return {
                'date': target_date.isoformat() if target_date else '',
                'calories': 0.0,
                'protein': 0.0,
                'carbs': 0.0,
                'fat': 0.0,
                'fiber': 0.0,
                'mealCount': 0,
                'targets': self.get_nutrition_targets(latest_body=latest_body),
                'meals': []
            }

    def get_nutrition_history(self, end_date=None, days=7):
        """Lấy tổng dinh dưỡng theo từng ngày trong `days` ngày gần nhất kết thúc ở `end_date`.

        Input: end_date (date | None) - ngày cuối khoảng (mặc định hôm nay); days (int) - số ngày (1..30, mặc định 7).
        Output: list các dict tổng hợp dinh dưỡng theo thứ tự thời gian tăng dần.
        """
        safe_days = max(1, min(30, int(days or 7)))
        if not end_date:
            end_date = datetime.now(timezone.utc).date()
        start_date = end_date - timedelta(days=safe_days - 1)

        try:
            logs = self._get_meal_logs_in_date_range(start_date, end_date)

            buckets = {}
            for log in logs:
                d = log.datetime_eaten.date() if log.datetime_eaten else end_date
                if d not in buckets:
                    buckets[d] = {'calories': 0.0, 'protein': 0.0, 'carbs': 0.0, 'fat': 0.0, 'fiber': 0.0, 'mealCount': 0}
                buckets[d]['calories'] += log.calories or 0.0
                buckets[d]['protein'] += log.protein or 0.0
                buckets[d]['carbs'] += log.carbs or 0.0
                buckets[d]['fat'] += log.fat or 0.0
                buckets[d]['fiber'] += log.fiber or 0.0
                buckets[d]['mealCount'] += 1

            history = []
            for offset in range(safe_days):
                curr_d = start_date + timedelta(days=offset)
                b = buckets.get(curr_d)
                history.append({
                    'date': curr_d.isoformat(),
                    'calories': round(b['calories'], 1) if b else 0.0,
                    'protein': round(b['protein'], 1) if b else 0.0,
                    'carbs': round(b['carbs'], 1) if b else 0.0,
                    'fat': round(b['fat'], 1) if b else 0.0,
                    'fiber': round(b['fiber'], 1) if b else 0.0,
                    'mealCount': b['mealCount'] if b else 0,
                })
            return history
        except Exception as exc:
            logger.exception('[User.get_nutrition_history] Failed for user %s: %s', self.id, exc)
            db.session.rollback()
            return [
                {
                    'date': (start_date + timedelta(days=offset)).isoformat(),
                    'calories': 0.0,
                    'protein': 0.0,
                    'carbs': 0.0,
                    'fat': 0.0,
                    'fiber': 0.0,
                    'mealCount': 0,
                }
                for offset in range(safe_days)
            ]

    def to_dict(self):
        """Chuyển thông tin tài khoản cơ bản của người dùng sang dict.

        Input: Không có.
        Output: dict gồm id, email, role, isVerified và createdAt.
        """
        return {
            'id': str(self.id),
            'email': self.email,
            'role': self.role,
            'isVerified': self.is_verified,
            'createdAt': format_utc_iso(self.created_at)
        }

    def get_today_movement_summary(self, target_date=None, latest_body=None, steps_breakdown=None):
        """Tổng hợp calo tiêu thụ ước tính và phân bổ vùng nhịp tim trong ngày từ bước chân + buổi tập.

        Input: target_date (date | None), latest_body (dict | None), steps_breakdown (dict | None).
        Output: dict gồm estimatedCaloriesBurnt, stepsCalories, workoutCalories, totalActiveMinutes, maxHr, hrZones.
        """
        try:
            if not target_date:
                target_date = datetime.now(timezone.utc).date()

            info = self.get_info()
            latest = latest_body if latest_body is not None else (self.latest_body_condition or {})
            breakdown = (
                steps_breakdown
                if steps_breakdown is not None
                else self.get_today_steps_breakdown(target_date)
            )

            today_completed = []
            if self.id is not None:
                today_completed = (
                    WorkoutLog.query.options(
                        selectinload(WorkoutLog.details).joinedload(WorkoutLogDetail.exercise),
                    )
                    .filter(
                        WorkoutLog.user_id == self.id,
                        WorkoutLog.workout_date == target_date,
                        WorkoutLog.status == 'COMPLETED',
                    )
                    .all()
                )

            return compute_movement_summary(
                weight_kg=latest.get('weight'),
                age=info.age,
                steps_breakdown=breakdown,
                completed_workout_logs=today_completed,
            )
        except Exception as exc:
            logger.exception('[User.get_today_movement_summary] Failed for user %s: %s', self.id, exc)
            db.session.rollback()
            return compute_movement_summary(
                weight_kg=None,
                age=None,
                steps_breakdown=steps_breakdown,
                completed_workout_logs=[],
            )

    def get_full_data(self, target_date=None):
        """Tổng hợp toàn bộ hồ sơ, chỉ số cơ thể và nhật ký sức khỏe của người dùng trong một lần gọi.

        Input: target_date (date | None) - ngày mục tiêu để tổng hợp steps/movement/nutrition (mặc định hôm nay UTC).
        Output: dict chứa profile, metrics, sleep, steps, movement, workoutLogs, nutrition và weightHistory.
        """
        account_info = self.to_dict()
        latest_body = self.latest_body_condition
        steps_breakdown = self.get_today_steps_breakdown(target_date)
        return {
            'id': str(self.id),
            'profile': {
                'email': self.email,
                'role': self.role,
                'isVerified': account_info['isVerified'],
                'createdAt': account_info['createdAt'],
                **self.get_info().to_dict()
            },
            'metrics': {
                'weight': None,
                'height': None,
                'bmi': None,
                'bodyFat': None,
                'muscleMass': None,
                **latest_body,
            },
            'sleep': self.get_today_sleep_logs(),
            'steps': steps_breakdown,
            'movement': self.get_today_movement_summary(
                target_date=target_date,
                latest_body=latest_body,
                steps_breakdown=steps_breakdown,
            ),
            'workoutLogs': self.get_this_week_workout_logs(),
            'nutrition': self.get_today_nutrition(target_date=target_date, latest_body=latest_body),
            'weightHistory': self.get_monthly_weight_history(),
        }



class UserInfo(db.Model):
    """
    Lưu trữ thông tin hồ sơ người dùng (không gồm thông tin xác thực).
    Các chỉ số thể trạng theo thời gian (cân nặng, chiều cao, % mỡ) được theo dõi trong BodyConditionLog.
    """
    __tablename__ = 'user_info'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), unique=True, nullable=False, index=True)
    name = db.Column(db.String(100), nullable=False, default='NPC')
    avatar_url = db.Column(db.String(500), nullable=True)
    wallpaper_url = db.Column(db.String(500), nullable=True)
    bio = db.Column(db.String(255), nullable=True)
    fitness_goal = db.Column(db.Integer, nullable=True, default=0)  # 0: giảm cân, 1: tăng cân
    target_weight = db.Column(db.Float, nullable=True) # Đơn vị kg
    target_steps = db.Column(db.Integer, nullable=True, default=10000) # Mục tiêu số bước mỗi ngày
    target_calories = db.Column(db.Integer, nullable=True)
    target_protein = db.Column(db.Integer, nullable=True)
    target_carbs = db.Column(db.Integer, nullable=True)
    target_fat = db.Column(db.Integer, nullable=True)
    gender = db.Column(db.Integer, nullable=True, default=0)  # 0: Nam, 1: Nữ
    phone = db.Column(db.String(20), nullable=True)
    yob = db.Column(db.Integer, nullable=True, default=2000)  # Năm sinh
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    @property
    def age(self):
        if self.yob:
            return datetime.now(timezone.utc).year - self.yob
        return None

    def __init__(self, **kwargs):
        """Khởi tạo UserInfo và tự tính năm sinh (yob) nếu đầu vào truyền tuổi (age).

        Input: **kwargs - các thuộc tính hồ sơ người dùng (hỗ trợ thêm tham số age).
        Output: Không trả về.
        """
        raw_age = kwargs.pop('age', None)
        if 'yob' not in kwargs and raw_age is not None:
            try:
                kwargs['yob'] = datetime.now(timezone.utc).year - int(raw_age)
            except (ValueError, TypeError):
                pass
        super().__init__(**kwargs)


    def to_dict(self):
        """Chuyển thông tin hồ sơ người dùng sang dict cho API.

        Input: Không có.
        Output: dict chứa thông tin cá nhân và các mục tiêu thể chất.
        """
        return {
            'name': self.name,
            'avatarUrl': self.avatar_url,
            'wallpaperUrl': self.wallpaper_url,
            'bio': self.bio,
            'fitnessGoal': self.fitness_goal,
            'targetWeight': self.target_weight,
            'targetSteps': self.target_steps,
            'targetCalories': self.target_calories,
            'targetProtein': self.target_protein,
            'targetCarbs': self.target_carbs,
            'targetFat': self.target_fat,
            'gender': self.gender,
            'phone': self.phone,
            'yob': self.yob,
            'age': self.age
        }

class BodyConditionLog(db.Model):
    """
    Nhật ký theo dõi thể trạng và các chỉ số cơ thể.
    Hiện lưu chiều cao, cân nặng và hỗ trợ mở rộng thêm % mỡ cơ thể, khối lượng cơ.
    """
    __tablename__ = 'body_condition_logs'

    __table_args__ = (
        db.Index('idx_bcl_user_date', 'user_id', 'date'),
    )

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    weight = db.Column(db.Float, nullable=False, default=0.0)      # Cân nặng (kg)
    height = db.Column(db.Float, nullable=True)                    # Chiều cao (cm)
    bmi = db.Column(db.Float, nullable=True)                       # Chỉ số BMI

    # Mở rộng trong tương lai:
    body_fat = db.Column(db.Float, nullable=True)                  # % Mỡ cơ thể
    muscle_mass = db.Column(db.Float, nullable=True)               # Khối lượng cơ (kg)

    date = db.Column(db.Date, nullable=False, default=lambda: datetime.now(timezone.utc).date(), index=True) # Ngày đạt trạng thái thể chất này
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def compute_bmi(self) -> float | None:
        """Tính chỉ số BMI từ cân nặng (kg) và chiều cao (cm)."""
        return compute_bmi_value(self.weight, self.height)

    def __init__(self, **kwargs):
        """Khởi tạo bản ghi thể trạng, chuẩn hóa số đo, ngày ghi nhận và tự tính BMI nếu thiếu.

        Input: **kwargs - cân nặng, chiều cao, % mỡ, khối lượng cơ, BMI và ngày ghi nhận.
        Output: Không trả về.
        """
        # Làm sạch và ép kiểu các trường số (loại bỏ NaN/Infinity)
        for field in ['weight', 'height', 'body_fat', 'muscle_mass', 'bmi']:
            if field in kwargs and kwargs[field] is not None:
                try:
                    parsed_num = float(kwargs[field])
                    if not math.isfinite(parsed_num):
                        kwargs[field] = 0.0 if field == 'weight' else None
                    else:
                        kwargs[field] = parsed_num
                except (ValueError, TypeError):
                    kwargs[field] = 0.0 if field == 'weight' else None

        # Đọc ngày ghi nhận nếu được truyền vào (hỗ trợ chuỗi YYYY-MM-DD hoặc date/datetime)
        input_date = kwargs.pop('date', None)
        if input_date:
            if isinstance(input_date, str):
                kwargs['date'] = parse_date_str(input_date) or datetime.now(timezone.utc).date()
            elif isinstance(input_date, datetime):
                kwargs['date'] = input_date.date()
            elif isinstance(input_date, date):
                kwargs['date'] = input_date

        super().__init__(**kwargs)
        if self.date is None:
            self.date = datetime.now(timezone.utc).date()

        if self.bmi is None:
            self.bmi = self.compute_bmi()

    def to_dict(self):
        """Chuyển bản ghi thể trạng sang dict cho API.

        Input: Không có.
        Output: dict chứa weight, height, bmi, bodyFat, muscleMass, date, loggedAt và createdAt.
        """
        created_iso = format_utc_iso(self.created_at)
        calculated_bmi = self.bmi if self.bmi is not None else self.compute_bmi()
        record_date = self.date or (self.created_at.date() if self.created_at else None)

        return {
            'id': self.id,
            'weight': self.weight,
            'height': self.height,
            'bmi': calculated_bmi,
            'bodyFat': self.body_fat,
            'muscleMass': self.muscle_mass,
            'date': record_date.isoformat() if record_date else None,
            'loggedAt': created_iso,
            'createdAt': created_iso
        }

    def __repr__(self):
        return f"<BodyConditionLog user={self.user_id} date={self.date} weight={self.weight}kg>"

# ==========================================
# Các model nhật ký sức khỏe và luyện tập chuyên biệt
# ==========================================


class Exercise(db.Model):
    """
    Danh mục bài tập chuẩn hóa tham khảo từ free-exercise-db (không kèm hình ảnh/video).
    """
    __tablename__ = 'exercises'
    __allow_unmapped__ = True

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    slug = db.Column(db.String(150), unique=True, nullable=False, index=True)
    name = db.Column(db.String(150), nullable=False, index=True)
    force = db.Column(db.String(30), nullable=True)       # Hướng lực: 'push' | 'pull' | 'static' | None
    level = db.Column(db.String(30), nullable=True, index=True)       # Độ khó: 'beginner' | 'intermediate' | 'expert'
    mechanic = db.Column(db.String(30), nullable=True)    # Cơ chế: 'compound' | 'isolation' | None
    equipment = db.Column(db.String(50), nullable=True, index=True)   # Dụng cụ: 'barbell' | 'dumbbell' | 'body only' | ...
    category = db.Column(db.String(50), nullable=True, index=True)    # Nhóm bài: 'strength' | 'stretching' | 'cardio' | ...
    primary_muscles = db.Column(db.JSON, nullable=False, default=list)
    secondary_muscles = db.Column(db.JSON, nullable=False, default=list)
    instructions = db.Column(db.JSON, nullable=False, default=list)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    plan_detail_entries = db.relationship(
        'WorkoutPlanDetailEx',
        backref='exercise',
        lazy='dynamic',
    )
    log_detail_entries = db.relationship(
        'WorkoutLogDetail',
        backref='exercise',
        lazy='dynamic',
    )

    def __init__(self, **kwargs):
        normalize_list_fields(kwargs, ('primary_muscles', 'secondary_muscles', 'instructions'))
        super().__init__(**kwargs)

    def to_dict(self):
        """Chuyển thông tin bài tập sang dict cho API.

        Input: Không có.
        Output: dict gồm id, slug, name, thuộc tính bài tập, nhóm cơ, hướng dẫn và mốc thời gian.
        """
        return {
            'id': self.id,
            'slug': self.slug,
            'name': self.name,
            'force': self.force,
            'level': self.level,
            'mechanic': self.mechanic,
            'equipment': self.equipment,
            'category': self.category,
            'primaryMuscles': self.primary_muscles or [],
            'secondaryMuscles': self.secondary_muscles or [],
            'instructions': self.instructions or [],
            'createdAt': format_utc_iso(self.created_at),
            'updatedAt': format_utc_iso(self.updated_at),
        }

    def __repr__(self):
        return f"<Exercise id={self.id} slug={self.slug!r} name={self.name!r}>"


class WorkoutPlan(db.Model):
    """
    Kế hoạch tập luyện theo chu kỳ của người dùng.
    """
    __tablename__ = 'workout_plans'
    __allow_unmapped__ = True

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    name = db.Column(db.String(100), nullable=False)  # Ví dụ: 'Push Pull Legs', '3 Day Split'
    priority = db.Column(db.Integer, nullable=False, default=1) # Thứ tự hiển thị
    length = db.Column(db.Integer, nullable=False, default=1) # Độ dài chu kì tập
    is_active = db.Column(db.Boolean, nullable=False, default=False, index=True)
    activated_at = db.Column(db.Date, nullable=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    # 1 WorkoutPlan có nhiều buổi tập (WorkoutPlanDetail) theo thứ tự day_order
    details = db.relationship(
        'WorkoutPlanDetail',
        backref='workout_plan',
        cascade='all, delete-orphan',
        order_by='WorkoutPlanDetail.day_order.asc()',
        lazy='select'
    )

    def to_dict(self, include_details: bool = True):
        """Chuyển kế hoạch tập luyện sang dict, tùy chọn kèm danh sách buổi tập chi tiết.

        Input: include_details (bool) - có đính kèm danh sách buổi tập hay không (mặc định True).
        Output: dict thông tin kế hoạch tập luyện và trường details nếu include_details=True.
        """
        data = {
            'id': self.id,
            'userId': str(self.user_id),
            'name': self.name,
            'priority': self.priority,
            'length': self.length,
            'isActive': bool(self.is_active),
            'activatedAt': self.activated_at.isoformat() if self.activated_at else None,
            'createdAt': format_utc_iso(self.created_at),
            'updatedAt': format_utc_iso(self.updated_at),
        }
        if include_details:
            data['details'] = [detail.to_dict() for detail in self.details]
        return data


class WorkoutPlanDetail(db.Model):
    """
    Chi tiết từng buổi tập trong một WorkoutPlan kèm thứ tự buổi.
    Mỗi bản ghi đại diện cho 1 buổi tập (hoặc ngày nghỉ) trong chu kỳ kế hoạch.
    """
    __tablename__ = 'workout_plan_details'
    __allow_unmapped__ = True
    __table_args__ = (
        db.UniqueConstraint('plan_id', 'day_order', name='uq_workout_plan_detail_order'),
        db.Index('idx_wpd_plan_order', 'plan_id', 'day_order'),
    )

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    plan_id = db.Column(db.Integer, db.ForeignKey('workout_plans.id', ondelete='CASCADE'), nullable=False, index=True)
    day_order = db.Column(db.Integer, nullable=False)  # Thứ tự buổi tập trong chu kỳ (1, 2, 3, ...)
    title = db.Column(db.String(100), nullable=True, default='')  # Tên buổi tập: 'PUSH', 'PULL', 'LEGS', ...
    day_type = db.Column(db.String(20), nullable=False, default='WORKOUT')  # 'WORKOUT' | 'REST'
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    exercises = db.relationship(
        'WorkoutPlanDetailEx',
        backref='plan_detail',
        cascade='all, delete-orphan',
        order_by='WorkoutPlanDetailEx.exercise_order.asc()',
        lazy='select',
    )
    # 1 WorkoutPlanDetail có nhiều WorkoutLog (N-1 từ WorkoutLog -> WorkoutPlanDetail)
    workout_logs = db.relationship(
        'WorkoutLog',
        backref='plan_detail',
        lazy='dynamic',
    )

    def __init__(self, **kwargs):
        day_type = str(kwargs.get('day_type') or 'WORKOUT').upper()
        kwargs['day_type'] = day_type

        super().__init__(**kwargs)

    def to_dict(self, include_exercises: bool = True):
        """Chuyển thông tin một buổi tập trong kế hoạch sang dict.

        Input: include_exercises (bool) - có kèm danh sách bài tập trong buổi hay không (mặc định True).
        Output: dict chi tiết buổi tập và trường exercises nếu include_exercises=True.
        """
        data = {
            'id': self.id,
            'planId': self.plan_id,
            'dayOrder': self.day_order,
            'title': self.title or '',
            'dayType': self.day_type,
            'createdAt': format_utc_iso(self.created_at),
            'updatedAt': format_utc_iso(self.updated_at),
        }
        if include_exercises:
            data['exercises'] = [ex.to_dict() for ex in self.exercises]
        return data

    def __repr__(self):
        return f"<WorkoutPlanDetail plan={self.plan_id} order={self.day_order} title={self.title!r}>"


class WorkoutPlanDetailEx(db.Model):
    """
    Bảng liên kết từng buổi tập (WorkoutPlanDetail) với các bài tập (Exercise)
    kèm thứ tự bài tập, số set, số rep và mức tạ (kg).
    """
    __tablename__ = 'workout_plan_detail_ex'
    __allow_unmapped__ = True
    __table_args__ = (
        db.Index('idx_wpde_detail_order', 'detail_id', 'exercise_order'),
    )

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    detail_id = db.Column(db.Integer, db.ForeignKey('workout_plan_details.id', ondelete='CASCADE'), nullable=False, index=True)
    exercise_id = db.Column(db.Integer, db.ForeignKey('exercises.id', ondelete='CASCADE'), nullable=False, index=True)
    exercise_order = db.Column(db.Integer, nullable=False, default=1)
    sets = db.Column(db.Integer, nullable=False, default=4)
    reps = db.Column(db.String(20), nullable=False, default='10')  # Hỗ trợ '10', '8-12', 'AMRAP', ...
    weight_kg = db.Column(db.Float, nullable=True, default=0.0)
    rest_seconds = db.Column(db.Integer, nullable=False, default=90)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    log_entries = db.relationship(
        'WorkoutLogDetail',
        backref='plan_detail_ex',
        lazy='dynamic',
    )

    def __init__(self, **kwargs):
        normalize_exercise_prescription(kwargs)
        super().__init__(**kwargs)

    def to_dict(self, include_exercise: bool = True):
        """Chuyển cấu hình một bài tập trong buổi tập mẫu sang dict.

        Input: include_exercise (bool) - có lồng thông tin bài tập gốc Exercise hay không (mặc định True).
        Output: dict gồm số set, reps, mức tạ, thời gian nghỉ và thông tin bài tập nếu có.
        """
        data = {
            'id': self.id,
            'detailId': self.detail_id,
            'exerciseId': self.exercise_id,
            'exerciseOrder': self.exercise_order,
            'sets': self.sets,
            'reps': self.reps,
            'weightKg': self.weight_kg,
            'restSeconds': self.rest_seconds,
            'createdAt': format_utc_iso(self.created_at),
            'updatedAt': format_utc_iso(self.updated_at),
        }
        if include_exercise and self.exercise:
            data['exercise'] = self.exercise.to_dict()
        return data

    def __repr__(self):
        """Tạo chuỗi mô tả ngắn phục vụ debug cho WorkoutPlanDetailEx.

        Input: Không có.
        Output: str biểu diễn thông tin định danh và thông số bài tập trong kế hoạch.
        """
        return (
            f"<WorkoutPlanDetailEx detail={self.detail_id} ex={self.exercise_id} "
            f"order={self.exercise_order} sets={self.sets} reps={self.reps!r} "
            f"weight_kg={self.weight_kg} rest_seconds={self.rest_seconds}>"
        )


class WorkoutLog(db.Model):
    """
    Buổi tập thực tế trong ngày của người dùng.
    Có quan hệ N-1 tới WorkoutPlanDetail (buổi mẫu trong kế hoạch).
    """
    __tablename__ = 'workout_logs'
    __allow_unmapped__ = True
    __table_args__ = (
        db.Index('idx_wl_user_date', 'user_id', 'workout_date'),
    )

    VALID_STATUSES = VALID_WORKOUT_STATUSES

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    plan_detail_id = db.Column(db.Integer, db.ForeignKey('workout_plan_details.id', ondelete='SET NULL'), nullable=True, index=True)
    workout_date = db.Column(db.Date, nullable=False, default=lambda: datetime.now(timezone.utc).date(), index=True)
    workout_name = db.Column(db.String(100), nullable=False)  # Ví dụ: 'Push Workout', 'Leg Day', 'Cardio Run'
    duration_minutes = db.Column(db.Integer, nullable=False, default=45)
    status = db.Column(db.String(20), nullable=False, default='COMPLETED', index=True)
    is_customized = db.Column(db.Boolean, nullable=False, default=False)
    note = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    details = db.relationship(
        'WorkoutLogDetail',
        backref='workout_log',
        cascade='all, delete-orphan',
        order_by='WorkoutLogDetail.exercise_order.asc()',
        lazy='select',
    )

    def __init__(self, **kwargs):
        """Khởi tạo buổi tập thực tế, chuẩn hóa ngày tập, trạng thái và cờ tùy chỉnh.

        Input: **kwargs - dữ liệu buổi tập (workout_date, workout_name, status, ...).
        Output: Không trả về.
        """
        normalize_workout_date(kwargs)
        raw_status = str(kwargs.get('status') or 'COMPLETED').strip().upper()
        kwargs['status'] = raw_status if raw_status in self.VALID_STATUSES else 'COMPLETED'
        kwargs['is_customized'] = bool(kwargs.get('is_customized', False))
        super().__init__(**kwargs)

    def populate_from_plan_detail(self, plan_detail=None):
        """Khởi tạo danh sách bài tập thực tế từ mẫu WorkoutPlanDetail để người dùng tùy chỉnh.

        Input: plan_detail (WorkoutPlanDetail | None) - buổi tập mẫu (mặc định lấy từ self.plan_detail).
        Output: list các đối tượng WorkoutLogDetail vừa tạo và thêm vào self.details.
        """
        target_detail = plan_detail or self.plan_detail
        if target_detail is None:
            return []

        if self.plan_detail_id is None and target_detail.id is not None:
            self.plan_detail_id = target_detail.id
        if not self.workout_name:
            self.workout_name = target_detail.title or 'Workout'

        created_entries = []
        for plan_ex in target_detail.exercises:
            entry = WorkoutLogDetail(
                plan_detail_ex_id=plan_ex.id,
                exercise_id=plan_ex.exercise_id,
                exercise_order=plan_ex.exercise_order,
                sets=plan_ex.sets,
                reps=plan_ex.reps,
                weight_kg=plan_ex.weight_kg,
                rest_seconds=plan_ex.rest_seconds,
            )
            self.details.append(entry)
            created_entries.append(entry)
        return created_entries

    def to_dict(self, include_details: bool = True):
        """Chuyển buổi tập thực tế sang dict cho API.

        Input: include_details (bool) - có kèm danh sách bài tập đã tập hay không (mặc định True).
        Output: dict thông tin buổi tập và trường details nếu include_details=True.
        """
        data = {
            'id': self.id,
            'userId': str(self.user_id),
            'planDetailId': self.plan_detail_id,
            'planId': self.plan_detail.plan_id if self.plan_detail else None,
            'dayOrder': self.plan_detail.day_order if self.plan_detail else None,
            'workoutDate': self.workout_date.isoformat() if self.workout_date else None,
            'workoutName': self.workout_name,
            'durationMinutes': self.duration_minutes,
            'status': (self.status or 'COMPLETED').upper(),
            'isCustomized': bool(self.is_customized),
            'note': self.note,
            'createdAt': format_utc_iso(self.created_at),
            'updatedAt': format_utc_iso(self.updated_at),
        }
        if include_details:
            data['details'] = [d.to_dict() for d in self.details]
        return data

    def __repr__(self):
        return (
            f"<WorkoutLog id={self.id} user={self.user_id} "
            f"plan_detail={self.plan_detail_id} date={self.workout_date} name={self.workout_name!r}>"
        )


class WorkoutLogDetail(db.Model):
    """
    Chi tiết từng bài tập thực tế đã tập trong một WorkoutLog.
    Có thể sao chép từ WorkoutPlanDetailEx hoặc thêm/chỉnh sửa tùy buổi tập hôm đó.
    """
    __tablename__ = 'workout_log_details'
    __allow_unmapped__ = True
    __table_args__ = (
        db.Index('idx_wld_log_order', 'workout_log_id', 'exercise_order'),
    )

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    workout_log_id = db.Column(db.Integer, db.ForeignKey('workout_logs.id', ondelete='CASCADE'), nullable=False, index=True)
    plan_detail_ex_id = db.Column(db.Integer, db.ForeignKey('workout_plan_detail_ex.id', ondelete='SET NULL'), nullable=True, index=True)
    exercise_id = db.Column(db.Integer, db.ForeignKey('exercises.id', ondelete='CASCADE'), nullable=False, index=True)
    exercise_order = db.Column(db.Integer, nullable=False, default=1)
    sets = db.Column(db.Integer, nullable=False, default=4)
    reps = db.Column(db.String(20), nullable=False, default='10')  # Hỗ trợ '10', '8-12', '10,10,8,8', 'AMRAP', ...
    weight_kg = db.Column(db.Float, nullable=True, default=0.0)
    rest_seconds = db.Column(db.Integer, nullable=False, default=90)
    note = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    def __init__(self, **kwargs):
        normalize_exercise_prescription(kwargs)
        super().__init__(**kwargs)

    def to_dict(self, include_exercise: bool = True):
        """Chuyển chi tiết một bài tập thực tế trong buổi tập sang dict.

        Input: include_exercise (bool) - có lồng thông tin bài tập gốc Exercise hay không (mặc định True).
        Output: dict gồm số set, reps, weightKg, restSeconds và thông tin bài tập nếu có.
        """
        data = {
            'id': self.id,
            'workoutLogId': self.workout_log_id,
            'planDetailExId': self.plan_detail_ex_id,
            'exerciseId': self.exercise_id,
            'exerciseOrder': self.exercise_order,
            'sets': self.sets,
            'reps': self.reps,
            'weightKg': self.weight_kg,
            'restSeconds': self.rest_seconds,
            'note': self.note,
            'createdAt': format_utc_iso(self.created_at),
            'updatedAt': format_utc_iso(self.updated_at),
        }
        if include_exercise and self.exercise:
            data['exercise'] = self.exercise.to_dict()
        return data

    def __repr__(self):
        """Tạo chuỗi mô tả ngắn phục vụ debug cho WorkoutLogDetail.

        Input: Không có.
        Output: str biểu diễn thông tin buổi tập và thông số bài tập thực tế.
        """
        return (
            f"<WorkoutLogDetail log={self.workout_log_id} ex={self.exercise_id} "
            f"order={self.exercise_order} sets={self.sets} reps={self.reps!r} "
            f"weight_kg={self.weight_kg} rest_seconds={self.rest_seconds}>"
        )

class StepLog(db.Model):
    """
    Theo dõi bước chân tích lũy theo từng khung giờ trong ngày (Cách 2).
    Mỗi user trong 1 ngày chỉ có tối đa 6 bản ghi tương ứng 6 khung giờ: 6AM, 9AM, 12PM, 3PM, 6PM, 9PM.
    """
    __tablename__ = 'step_logs'
    __table_args__ = (
        db.UniqueConstraint('user_id', 'date', 'time_label', name='uq_user_step_date_label'),
    )

    STANDARD_INTERVALS = STANDARD_STEP_INTERVALS

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    
    date = db.Column(db.Date, nullable=False, default=lambda: datetime.now(timezone.utc).date(), index=True)
    time_label = db.Column(db.String(10), nullable=False, default='6AM', index=True)
    
    steps = db.Column(db.Integer, nullable=False, default=0)
    distance_km = db.Column(db.Float, nullable=True, default=0.0)
    time_walked_minutes = db.Column(db.Integer, nullable=True, default=0)
    
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    @staticmethod
    def determine_time_label(hour: int) -> str:
        """Ánh xạ giờ trong ngày (0-23) sang nhãn khung giờ chuẩn.

        Các mốc khung giờ:
        - 00:00 -> 05:59: '6AM'
        - 06:00 -> 08:59: '9AM'
        - 09:00 -> 11:59: '12PM'
        - 12:00 -> 14:59: '3PM'
        - 15:00 -> 17:59: '6PM'
        - 18:00 -> 23:59: '9PM'

        Input: hour (int) - giờ trong ngày từ 0 đến 23.
        Output: str nhãn khung giờ tương ứng.
        """
        return determine_step_time_label(hour)

    def to_dict(self):
        """Chuyển bản ghi bước chân theo khung giờ sang dict cho API.

        Input: Không có.
        Output: dict gồm id, userId, date, timeLabel, steps, distanceKm và timeWalkedMinutes.
        """
        return {
            'id': self.id,
            'userId': str(self.user_id),
            'date': self.date.isoformat() if self.date else None,
            'timeLabel': self.time_label,
            'steps': self.steps,
            'distanceKm': round(self.distance_km or 0.0, 2),
            'timeWalkedMinutes': self.time_walked_minutes or 0,
        }


class SleepLog(db.Model):
    """
    Nhật ký theo dõi giấc ngủ gồm thời lượng, chất lượng và các giai đoạn ngủ.
    """
    __tablename__ = 'sleep_logs'
    __table_args__ = (
        db.Index('idx_sleep_user_date', 'user_id', 'sleep_date'),
    )

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    duration_minutes = db.Column(db.Integer, nullable=False)  # Ví dụ: 443 phút = 7h 23m
    sleep_latency_minutes = db.Column(db.Integer, nullable=True)  # Thời gian đi vào giấc ngủ (phút)
    waso_minutes = db.Column(db.Integer, nullable=True)  # Thời gian thức giấc sau khi đã ngủ (WASO)
    deep_sleep_minutes = db.Column(db.Integer, nullable=True)
    rem_sleep_minutes = db.Column(db.Integer, nullable=True)
    light_sleep_minutes = db.Column(db.Integer, nullable=True)
    sleep_date = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    @property
    def sleep_efficiency(self):
        """Tính hiệu suất giấc ngủ dựa trên tổng thời gian ngủ, độ trễ và thời gian thức giữa đêm.

        Input: Không có.
        Output: float | None phần trăm hiệu suất giấc ngủ.
        """
        return compute_sleep_efficiency(
            self.duration_minutes,
            self.sleep_latency_minutes,
            self.waso_minutes,
        )

    def to_dict(self):
        """Chuyển bản ghi giấc ngủ sang dict cho API.

        Input: Không có.
        Output: dict chứa thời lượng, hiệu suất và chi tiết các giai đoạn ngủ.
        """
        return {
            'id': self.id,
            'userId': str(self.user_id),
            'durationMinutes': self.duration_minutes,
            'sleepEfficiency': self.sleep_efficiency,
            'sleepLatencyMinutes': self.sleep_latency_minutes,
            'wasoMinutes': self.waso_minutes,
            'deepSleepMinutes': self.deep_sleep_minutes,
            'remSleepMinutes': self.rem_sleep_minutes,
            'lightSleepMinutes': self.light_sleep_minutes,
        }

class MealLog(db.Model):
    """
    Nhật ký theo dõi dinh dưỡng, lượng calo và các nhóm chất đa lượng nạp vào.
    """
    __tablename__ = 'meal_logs'
    __table_args__ = (
        db.Index('idx_meal_user_dt', 'user_id', 'datetime_eaten'),
    )

    VALID_MEAL_TYPES = VALID_MEAL_TYPES

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    meal_name = db.Column(db.String(150), nullable=False)  # Tên món ăn hoặc bữa ăn
    meal_type = db.Column(db.String(20), nullable=True, default='snack')  # Loại bữa: 'breakfast', 'lunch', 'dinner', 'snack'
    serving_desc = db.Column(db.String(100), nullable=True)
    calories = db.Column(db.Float, nullable=False, default=0.0)
    protein = db.Column(db.Float, nullable=True, default=0.0)
    carbs = db.Column(db.Float, nullable=True, default=0.0)
    fat = db.Column(db.Float, nullable=True, default=0.0)
    fiber = db.Column(db.Float, nullable=True, default=0.0)
    source = db.Column(db.String(30), nullable=True, default='catalog')
    datetime_eaten = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def _infer_meal_type(self) -> str:
        return normalize_meal_type(self.meal_type, self.meal_name, self.datetime_eaten)

    @property
    def time_eaten(self):
        dt = self.datetime_eaten or datetime.now(timezone.utc)
        return dt.strftime('%H:%M:%S')

    @property
    def date_eaten(self):
        dt = self.datetime_eaten or datetime.now(timezone.utc)
        return dt.strftime('%Y-%m-%d')

    def to_dict(self):
        """Chuyển bản ghi bữa ăn sang dict cho API.

        Input: Không có.
        Output: dict chứa thông tin món ăn, loại bữa, calo, các chất dinh dưỡng và thời gian ăn.
        """
        return {
            'id': self.id,
            'userId': str(self.user_id),
            'mealName': self.meal_name,
            'mealType': self._infer_meal_type(),
            'servingDesc': self.serving_desc,
            'calories': self.calories,
            'protein': self.protein,
            'carbs': self.carbs,
            'fat': self.fat,
            'fiber': self.fiber or 0.0,
            'source': self.source or 'catalog',
            'timeEaten': self.time_eaten,
            'dateEaten': self.date_eaten,
            'createdAt': format_utc_iso(self.created_at)
        }


