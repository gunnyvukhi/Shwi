# pyright: reportGeneralTypeIssues=false
# pyright: reportAttributeAccessIssue=false
# pyright: reportAssignmentType=false
# pyright: reportCallIssue=false
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import generate_password_hash, check_password_hash
from datetime import date, datetime, timedelta, timezone
from helper import (
    format_utc_iso,
    normalize_exercise_prescription,
    normalize_list_fields,
    normalize_workout_date,
)
db = SQLAlchemy()

class User(db.Model):
    """
    Core User model focusing strictly on authentication, credentials, roles, and security tokens.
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
    reset_token = db.Column(db.String(255), nullable=True)
    reset_token_expiry = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    # 1-to-1 relationship with UserInfo
    info = db.relationship(
        'UserInfo',
        backref=db.backref('user', lazy='joined'),
        uselist=False,
        cascade='all, delete-orphan',
        lazy='joined'
    )

    # Relationships to logs with cascade delete
    sleep_logs = db.relationship('SleepLog', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    step_logs = db.relationship('StepLog', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    workout_plans = db.relationship('WorkoutPlan', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    workout_logs = db.relationship('WorkoutLog', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    meal_logs = db.relationship('MealLog', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    body_condition_logs = db.relationship('BodyConditionLog', backref='user', cascade='all, delete-orphan', lazy='dynamic')
    ### WORKOUT -> chỉ gym, ACTIVITY là tất cả các hoạt động khác như chạy bộ, đạp xe, bơi lội
    ### FOOD -> cần lưu macro đẩy đủ từ các vi chất quan trọng (hiện tại chỉ lưu Carb, Protein, Fat)
    ### BODY -> Hiện tại chỉ đang lưu chiều cao cân nặng, có thể mở rộng thêm số đo các bộ phận khác trong tương lai

    def __init__(self, **kwargs):
        # Extract profile attributes passed during registration (direct, Google, Apple)
        name = kwargs.pop('name', '')
        avatar_url = kwargs.pop('avatar_url', None)

        super().__init__(**kwargs)
        self._legacy_name = name or ''

        # Automatically attach associated UserInfo profile
        if not self.info:
            self.info = UserInfo(name=name or 'NPC', avatar_url=avatar_url)
        else:
            if name:
                self.info.name = name
            if avatar_url:
                self.info.avatar_url = avatar_url

    def get_info(self):
        """Helper to ensure UserInfo instance is always available."""
        if not self.info:
            self.info = UserInfo()
        return self.info

    # Password Methods
    def set_password(self, password: str):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password: str) -> bool:
        if not self.password_hash:
            return False
        return check_password_hash(self.password_hash, password)

    # Identity Properties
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

    # Dynamic Body Metrics (latest entry from BodyConditionLog)
    @property
    def latest_body_condition(self):
        try:
            if not hasattr(self, 'body_condition_logs'):
                return {}
            record = self.body_condition_logs.order_by(
                BodyConditionLog.date.desc(),
                BodyConditionLog.created_at.desc(),
                BodyConditionLog.id.desc()
            ).first()
            return record.to_dict() if record is not None else {}
        except Exception:
            return {}

    def get_monthly_weight_history(self):
        if not hasattr(self, 'body_condition_logs'):
            return []

        now = datetime.now(timezone.utc)
        today = now.date()

        # Build list of the last 6 consecutive months up to current month (e.g., 5 months ago -> today)
        base_idx = today.year * 12 + today.month - 1
        target_months = []
        for offset in range(5, -1, -1):
            idx = base_idx - offset
            target_months.append((idx // 12, idx % 12 + 1))

        start_date = date(target_months[0][0], target_months[0][1], 1)

        # 1. Project ONLY needed columns (date, weight) using with_entities to avoid heavy ORM model instantiation.
        # 2. Order by (date.desc(), id.desc()) matching composite index (user_id, date) + InnoDB PK to avoid filesort.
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

        # Map each month to its latest recorded weight (since logs are ordered newest first, the 1st match per month is the latest)
        month_to_weight = {}
        for log_date, log_weight in logs:
            if log_date:
                key = (log_date.year, log_date.month)
                if key not in month_to_weight:
                    month_to_weight[key] = round(float(log_weight), 1)

        # Determine baseline weight for the first month if it has no logs recorded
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
                # If no prior logs exist, backfill initial months with the earliest recorded weight in the window
                for y, m in target_months:
                    if (y, m) in month_to_weight:
                        last_weight = month_to_weight[(y, m)]
                        break

        # If user has never logged any weight, return empty list
        if last_weight is None and not month_to_weight:
            return []

        # Construct 6-month list, carrying forward previous month's weight if a month has no log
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
        """
        Gather all sleep logs of today's sleep cycle (8:00 PM yesterday to 8:00 PM today),
        sum all sleep durations, and aggregate metrics into a single summary log.
        """
        try:
            if not hasattr(self, 'sleep_logs'):
                return {}

            now = datetime.now(timezone.utc)
            today = now.date()
            yesterday = today - timedelta(days=1)

            # Define time window: 8:00 PM yesterday -> 8:00 PM today
            start_naive = datetime(yesterday.year, yesterday.month, yesterday.day, 20, 0, 0)
            end_naive = datetime(today.year, today.month, today.day, 20, 0, 0)
            start_utc = start_naive.replace(tzinfo=timezone.utc)
            end_utc = end_naive.replace(tzinfo=timezone.utc)

            sleep_time_col = db.func.coalesce(SleepLog.sleep_date, SleepLog.created_at)

            logs = self.sleep_logs.filter(
                db.or_(
                    db.and_(sleep_time_col >= start_naive, sleep_time_col <= end_naive),
                    db.and_(sleep_time_col >= start_utc, sleep_time_col <= end_utc)
                )
            ).order_by(sleep_time_col.asc()).all()

            if not logs:
                return {}

            total_duration = sum(log.duration_minutes or 0 for log in logs)

            # Sum sleep stages and metrics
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

            # Calculate Sleep Efficiency: Total Sleep Time / Total Time in Bed
            # Time in Bed = duration_minutes + sleep_latency_minutes + waso_minutes
            time_in_bed = total_duration + (total_latency or 0) + (total_waso or 0)
            if time_in_bed > 0 and total_duration > 0:
                sleep_efficiency = round((total_duration / time_in_bed) * 100.0, 1)
            else:
                sleep_efficiency = 0.0

            hours = total_duration // 60
            mins = total_duration % 60

            return {
                'id': logs[-1].id if logs else None,
                'durationDisplay': f"{hours}h {mins}m",
                'sleepEfficiency': sleep_efficiency,
                'sleepLatencyMinutes': total_latency,
                'wasoMinutes': total_waso,
                'deepSleepMinutes': total_deep,
                'remSleepMinutes': total_rem,
                'lightSleepMinutes': total_light,
                'timeLabel': 'Today',
                'logCount': len(logs)
            }
        except Exception:
            return {}
    
    def get_today_steps_breakdown(self, target_date=None):
        """
        Lấy thông tin bước chân của một ngày cụ thể (mặc định là hôm nay).
        những khung giờ chưa có dữ liệu sẽ có steps = 0.
        """
        try:
            if not target_date:
                target_date = datetime.now(timezone.utc).date()

            # Lấy tất cả các log bước chân của user trong ngày này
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
        except Exception:
            return {
                'date': target_date.isoformat() if target_date else '',
                'totalSteps': 0,
                'totalDistanceKm': 0.0,
                'totalWalkedMinutes': 0,
                'intervals': [{'timeLabel': lbl, 'steps': 0, 'distanceKm': 0.0, 'timeWalkedMinutes': 0} for lbl in StepLog.STANDARD_INTERVALS]
            }

    def get_this_week_workout_logs(self):
        """
        Lấy thông tin các buổi tập từ đầu tuần (thứ 2) đến hôm nay dưới dạng dict.
        Key là thứ trong tuần (Monday, Tuesday, ...), Value là dict {'name': ..., 'time': ...}.
        """
        try:
            if not hasattr(self, 'workout_logs'):
                return {}

            now = datetime.now(timezone.utc)
            today = now.date()
            # start_of_week là Thứ 2 (weekday 0)
            start_of_week = today - timedelta(days=today.weekday())

            logs = self.workout_logs.filter(
                WorkoutLog.workout_date >= start_of_week,
                WorkoutLog.workout_date <= today
            ).order_by(
                WorkoutLog.workout_date.asc(),
                WorkoutLog.created_at.asc(),
                WorkoutLog.id.asc()
            ).all()

            if not logs:
                return {}

            # Nhóm logs theo ngày tập thực tế
            logs_by_date = {}
            for log in logs:
                d = log.workout_date
                if not d and log.created_at:
                    d = log.created_at.date() if hasattr(log.created_at, 'date') else log.created_at
                if not d:
                    continue
                if d not in logs_by_date:
                    logs_by_date[d] = []
                logs_by_date[d].append(log)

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
                    hours = total_minutes // 60
                    mins = total_minutes % 60
                    duration_str = f"{hours}h{mins}m"

                    result[day_name] = {
                        'name': combined_names,
                        'time': duration_str
                    }
                curr += timedelta(days=1)

            return result
        except Exception:
            return {}

    def get_today_nutrition(self, target_date=None):
        """
        Tổng hợp dinh dưỡng của một ngày cụ thể (mặc định là hôm nay):
        tổng calories, protein, carbs, fat và danh sách các bữa ăn trong ngày.
        """
        try:
            if not target_date:
                target_date = datetime.now(timezone.utc).date()

            # Xác định khoảng thời gian cả ngày target_date
            start_naive = datetime(target_date.year, target_date.month, target_date.day, 0, 0, 0)
            end_naive = datetime(target_date.year, target_date.month, target_date.day, 23, 59, 59, 999999)
            start_utc = start_naive.replace(tzinfo=timezone.utc)
            end_utc = end_naive.replace(tzinfo=timezone.utc)

            logs = self.meal_logs.filter(
                db.or_(
                    db.and_(MealLog.datetime_eaten >= start_naive, MealLog.datetime_eaten <= end_naive),
                    db.and_(MealLog.datetime_eaten >= start_utc, MealLog.datetime_eaten <= end_utc)
                )
            ).order_by(MealLog.datetime_eaten.asc(), MealLog.id.asc()).all()

            total_calories = sum(l.calories or 0.0 for l in logs)
            total_protein = sum(l.protein or 0.0 for l in logs)
            total_carbs = sum(l.carbs or 0.0 for l in logs)
            total_fat = sum(l.fat or 0.0 for l in logs)

            return {
                'date': target_date.isoformat(),
                'calories': round(total_calories, 1),
                'protein': round(total_protein, 1),
                'carbs': round(total_carbs, 1),
                'fat': round(total_fat, 1),
                'mealCount': len(logs),
                'meals': [item.to_dict() for item in logs]
            }
        except Exception:
            return {
                'date': target_date.isoformat() if target_date else '',
                'calories': 0.0,
                'protein': 0.0,
                'carbs': 0.0,
                'fat': 0.0,
                'mealCount': 0,
                'meals': []
            }

    def to_dict(self):
        """
        Basic user dictionary containing core account information.
        """
        created_at_iso = None
        if self.created_at:
            dt = self.created_at
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            created_at_iso = dt.isoformat()

        return {
            'id': str(self.id),
            'email': self.email,
            'role': self.role,
            'isVerified': self.is_verified,
            'createdAt': created_at_iso
        }

    def get_full_data(self):
        """
        Pull all non-sensitive user profile, metrics, and health logs at once.
        """
        return {
            'id': str(self.id),
            'profile': {
                'email': self.email,
                'role': self.role,
                **self.get_info().to_dict()
            },
            'metrics': {
                'weight': None,
                'height': None,
                'bmi': None,
                'bodyFat': None,
                'muscleMass': None,
                **self.latest_body_condition,
            },
            'sleep': self.get_today_sleep_logs(),
            'steps': self.get_today_steps_breakdown(),
            'workoutLogs': self.get_this_week_workout_logs(),
            'nutrition': self.get_today_nutrition(),
            'weightHistory': self.get_monthly_weight_history(),
        }



class UserInfo(db.Model):
    """
    Stores non-auth user profile.
    Physical body condition metrics (current weight, height, body fat) are tracked in BodyConditionLog.
    """
    __tablename__ = 'user_info'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), unique=True, nullable=False, index=True)
    name = db.Column(db.String(100), nullable=False, default='NPC')
    avatar_url = db.Column(db.String(500), nullable=True)
    wallpaper_url = db.Column(db.String(500), nullable=True)
    bio = db.Column(db.String(255), nullable=True)
    fitness_goal = db.Column(db.Integer, nullable=True, default=0)  # 0: lose weight, 1: gain weight
    target_weight = db.Column(db.Float, nullable=True) # In kilogram
    target_steps = db.Column(db.Integer, nullable=True, default=10000) # Daily step goal
    gender = db.Column(db.Integer, nullable=True, default=0)  # 0: Male, 1: Female
    phone = db.Column(db.String(20), nullable=True)
    yob = db.Column(db.Integer, nullable=True, default=2000)  # Year of Birth
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    @property
    def age(self):
        if self.yob:
            return datetime.now(timezone.utc).year - self.yob
        return None

    def __init__(self, **kwargs):
        super().__init__(**kwargs)


    def to_dict(self):
        return {
            'name': self.name,
            'avatarUrl': self.avatar_url,
            'wallpaperUrl': self.wallpaper_url,
            'bio': self.bio,
            'fitnessGoal': self.fitness_goal,
            'targetWeight': self.target_weight,
            'targetSteps': self.target_steps,
            'gender': self.gender,
            'phone': self.phone,
            'age': self.age
        }

class BodyConditionLog(db.Model):
    """
    Body Condition & physical metrics tracking entries.
    Currently tracks height and weight, with room for future body metrics (body fat %, muscle mass, circumferences, etc.).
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

    # Mở rộng trong tương lai (Future extensions):
    body_fat = db.Column(db.Float, nullable=True)                  # % Mỡ cơ thể
    muscle_mass = db.Column(db.Float, nullable=True)               # Khối lượng cơ (kg)

    date = db.Column(db.Date, nullable=False, default=lambda: datetime.now(timezone.utc).date(), index=True) # Ngày đạt trạng thái thể chất này
    logged_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def compute_bmi(self) -> float | None:
        """Helper to calculate BMI from weight (kg) and height (cm)."""
        if self.weight and self.height:
            try:
                w = float(self.weight)
                h_m = float(self.height) / 100.0
                if h_m > 0 and w > 0:
                    return round(w / (h_m * h_m), 1)
            except (ValueError, TypeError, ZeroDivisionError):
                pass
        return None

    def __init__(self, **kwargs):
        kwargs.pop('month_label', None)
        kwargs.pop('monthLabel', None)

        # Sanitize and cast numeric fields
        for field in ['weight', 'height', 'body_fat', 'muscle_mass', 'bmi']:
            if field in kwargs and kwargs[field] is not None:
                try:
                    kwargs[field] = float(kwargs[field])
                except (ValueError, TypeError):
                    kwargs[field] = None

        # Parse date if provided (supports string YYYY-MM-DD or date/datetime)
        input_date = kwargs.pop('date', None)
        if input_date:
            if isinstance(input_date, str):
                try:
                    clean_str = input_date.split('T')[0].strip()
                    kwargs['date'] = datetime.strptime(clean_str, '%Y-%m-%d').date()
                except Exception:
                    kwargs['date'] = datetime.now(timezone.utc).date()
            elif isinstance(input_date, datetime):
                kwargs['date'] = input_date.date()
            elif isinstance(input_date, date):
                kwargs['date'] = input_date
        elif 'logged_at' in kwargs and kwargs['logged_at']:
            l_at = kwargs['logged_at']
            if isinstance(l_at, datetime):
                kwargs['date'] = l_at.date()

        super().__init__(**kwargs)
        if self.date is None:
            self.date = datetime.now(timezone.utc).date()

        if self.bmi is None:
            self.bmi = self.compute_bmi()

    def to_dict(self):
        created_iso = None
        if self.created_at:
            dt = self.created_at
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            created_iso = dt.isoformat()

        calculated_bmi = self.bmi if self.bmi is not None else self.compute_bmi()
        record_date = self.date or (self.created_at.date() if self.created_at else None)

        return {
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
# Specialized Health & Fitness Log Models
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
    force = db.Column(db.String(30), nullable=True)       # 'push' | 'pull' | 'static' | None
    level = db.Column(db.String(30), nullable=True, index=True)       # 'beginner' | 'intermediate' | 'expert'
    mechanic = db.Column(db.String(30), nullable=True)    # 'compound' | 'isolation' | None
    equipment = db.Column(db.String(50), nullable=True, index=True)   # 'barbell' | 'dumbbell' | 'body only' | ...
    category = db.Column(db.String(50), nullable=True, index=True)    # 'strength' | 'stretching' | 'cardio' | ...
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
    __tablename__ = 'workout_plans'
    __allow_unmapped__ = True

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    name = db.Column(db.String(100), nullable=False)  # Ví dụ: 'Push Pull Legs', '3 Day Split'
    priority = db.Column(db.Integer, nullable=False, default=1) # Thứ tự hiển thị
    length = db.Column(db.Integer, nullable=False, default=1) # Độ dài chu kì tập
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

    def __init__(self, **kwargs):
        super().__init__(**kwargs)

    def to_dict(self, include_details: bool = True):
        data = {
            'id': self.id,
            'userId': str(self.user_id),
            'name': self.name,
            'priority': self.priority,
            'length': self.length,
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

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    plan_detail_id = db.Column(db.Integer, db.ForeignKey('workout_plan_details.id', ondelete='SET NULL'), nullable=True, index=True)
    workout_date = db.Column(db.Date, nullable=False, default=lambda: datetime.now(timezone.utc).date(), index=True)
    workout_name = db.Column(db.String(100), nullable=False)  # 'Push Workout', 'Leg Day', 'Cardio Run'
    duration_minutes = db.Column(db.Integer, nullable=False, default=45)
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
        normalize_workout_date(kwargs)
        super().__init__(**kwargs)

    def populate_from_plan_detail(self, plan_detail=None):
        """Khởi tạo danh sách bài tập thực tế từ mẫu WorkoutPlanDetail để người dùng tùy chỉnh."""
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
        data = {
            'id': self.id,
            'userId': str(self.user_id),
            'planDetailId': self.plan_detail_id,
            'planId': self.plan_detail.plan_id if self.plan_detail else None,
            'workoutDate': self.workout_date.isoformat() if self.workout_date else None,
            'workoutName': self.workout_name,
            'durationMinutes': self.duration_minutes,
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

    STANDARD_INTERVALS = ['6AM', '9AM', '12PM', '3PM', '6PM', '9PM']

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    
    date = db.Column(db.Date, nullable=False, default=lambda: datetime.now(timezone.utc).date(), index=True)
    time_label = db.Column(db.String(10), nullable=False, default='6AM', index=True)
    
    steps = db.Column(db.Integer, nullable=False, default=0)
    distance_km = db.Column(db.Float, nullable=True, default=0.0)
    time_walked_minutes = db.Column(db.Integer, nullable=True, default=0)
    
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    def __init__(self, **kwargs):
        super().__init__(**kwargs)

    @staticmethod
    def determine_time_label(hour: int) -> str:
        """
        Ánh xạ giờ trong ngày (0-23) sang nhãn khung giờ:
        - 00:00 -> 05:59: '6AM'
        - 06:00 -> 08:59: '9AM'
        - 09:00 -> 11:59: '12PM'
        - 12:00 -> 14:59: '3PM'
        - 15:00 -> 17:59: '6PM'
        - 18:00 -> 23:59: '9PM'
        """
        if 0 <= hour < 6:
            return '6AM'
        elif 6 <= hour < 9:
            return '9AM'
        elif 9 <= hour < 12:
            return '12PM'
        elif 12 <= hour < 15:
            return '3PM'
        elif 15 <= hour < 18:
            return '6PM'
        else:
            return '9PM'

    def to_dict(self):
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
    Sleep tracking entries including duration, sleep score/quality, and sleep cycles.
    """
    __tablename__ = 'sleep_logs'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    duration_minutes = db.Column(db.Integer, nullable=False)  # e.g., 443 min = 7h 23m
    sleep_latency_minutes = db.Column(db.Integer, nullable=True)  # thời gian đi vào giấc ngủ
    waso_minutes = db.Column(db.Integer, nullable=True)  # wake after sleep onset/ Số lần thức giấc
    deep_sleep_minutes = db.Column(db.Integer, nullable=True)
    rem_sleep_minutes = db.Column(db.Integer, nullable=True)
    light_sleep_minutes = db.Column(db.Integer, nullable=True)
    sleep_date = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def __init__(self, **kwargs):
        super().__init__(**kwargs)

    @property
    def sleep_efficiency(self):
        dur = self.duration_minutes or 0
        lat = self.sleep_latency_minutes or 0
        waso = self.waso_minutes or 0
        tib = dur + lat + waso
        if tib > 0 and dur > 0:
            return round((dur / tib) * 100.0, 1)
        return 0.0

    def to_dict(self):
        hours = self.duration_minutes // 60
        mins = self.duration_minutes % 60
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
    Nutrition and calorie/macro intake tracking entries.
    """
    __tablename__ = 'meal_logs'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True)
    meal_name = db.Column(db.String(50), nullable=False)  # 'Breakfast', 'Lunch', 'Dinner', 'Snack'
    calories = db.Column(db.Float, nullable=False, default=0.0)
    protein = db.Column(db.Float, nullable=True, default=0.0)
    carbs = db.Column(db.Float, nullable=True, default=0.0)
    fat = db.Column(db.Float, nullable=True, default=0.0)
    datetime_eaten = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def __init__(self, **kwargs):
        super().__init__(**kwargs)

    @property
    def time_eaten(self):
        return self.datetime_eaten.strftime('%H:%M:%S')

    @property
    def date_eaten(self):
        return self.datetime_eaten.strftime('%Y-%m-%d')

    def to_dict(self):
        created_at_iso = None
        if self.created_at:
            dt = self.created_at
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            created_at_iso = dt.isoformat()

        return {
            'id': self.id,
            'userId': str(self.user_id),
            'mealName': self.meal_name,
            'calories': self.calories,
            'protein': self.protein,
            'carbs': self.carbs,
            'fat': self.fat,
            'timeEaten': self.time_eaten,
            'dateEaten': self.date_eaten,
            'createdAt': created_at_iso
        }


