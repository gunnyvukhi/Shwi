import unittest
from datetime import datetime, timedelta, timezone
from flask import Flask

from models import (
    db, User, UserInfo, BodyConditionLog,
    Exercise, SleepLog, StepLog, WorkoutPlan, WorkoutPlanDetail,
    WorkoutPlanDetailEx, WorkoutLog, WorkoutLogDetail, MealLog
)

try:
    from test.mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db
except ImportError:
    from mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db

class TestModels(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config['SQLALCHEMY_DATABASE_URI'] = get_mysql_test_uri()
        self.app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
        self.app.config['SECRET_KEY'] = 'test-secret-key'
        db.init_app(self.app)

        self.ctx = self.app.app_context()
        self.ctx.push()
        setup_mysql_test_db(db)

    def tearDown(self):
        teardown_mysql_test_db(db)
        self.ctx.pop()

    def test_user_password_and_info(self):
        user = User(email='alex@shwi.com', name='Alex', role='user')
        user.set_password('SecretPass123')
        db.session.add(user)
        db.session.commit()

        self.assertTrue(user.check_password('SecretPass123'))
        self.assertFalse(user.check_password('WrongPass'))
        self.assertEqual(user.name, 'Alex')
        self.assertIsNotNone(user.get_info())

        user_dict = user.to_dict()
        self.assertEqual(user_dict['email'], 'alex@shwi.com')
        self.assertEqual(user_dict['role'], 'user')

    def test_user_info_age_calculation(self):
        info = UserInfo(name='John', yob=2000)
        current_year = datetime.now(timezone.utc).year
        self.assertEqual(info.age, current_year - 2000)

        # Constructor with age param sets yob correctly
        info2 = UserInfo(name='Jane', age=30)
        self.assertEqual(info2.yob, current_year - 30)
        self.assertEqual(info2.age, 30)

    def test_body_condition_log_bmi(self):
        user = User(email='bcl@shwi.com', name='BMI Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        # Weight: 80kg, Height: 180cm -> BMI = 80 / (1.8^2) = 24.69 -> 24.7
        log = BodyConditionLog(user_id=user.id, weight=80.0, height=180.0)
        db.session.add(log)
        db.session.commit()

        self.assertAlmostEqual(log.bmi, 24.7, places=1)
        self.assertEqual(log.to_dict()['bmi'], 24.7)

    def test_monthly_weight_history_forward_fill(self):
        user = User(email='weight@shwi.com', name='Weight History Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        now = datetime.now(timezone.utc)
        today = now.date()

        # Log weight today: 75.0kg
        db.session.add(BodyConditionLog(user_id=user.id, weight=75.0, height=175.0, date=today))
        db.session.commit()

        history = user.get_monthly_weight_history()
        self.assertGreater(len(history), 0)
        self.assertEqual(history[-1]['weight'], 75.0)

    def test_step_log_time_label_determination(self):
        self.assertEqual(StepLog.determine_time_label(2), '6AM')
        self.assertEqual(StepLog.determine_time_label(5), '6AM')
        self.assertEqual(StepLog.determine_time_label(7), '9AM')
        self.assertEqual(StepLog.determine_time_label(11), '12PM')
        self.assertEqual(StepLog.determine_time_label(13), '3PM')
        self.assertEqual(StepLog.determine_time_label(16), '6PM')
        self.assertEqual(StepLog.determine_time_label(20), '9PM')

    def test_get_today_steps_breakdown(self):
        user = User(email='steps@shwi.com', name='Steps Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        today = datetime.now(timezone.utc).date()
        db.session.add(StepLog(user_id=user.id, date=today, time_label='6AM', steps=1500, distance_km=1.1, time_walked_minutes=15))
        db.session.add(StepLog(user_id=user.id, date=today, time_label='9AM', steps=3000, distance_km=2.2, time_walked_minutes=30))
        db.session.commit()

        breakdown = user.get_today_steps_breakdown(today)
        self.assertEqual(breakdown['totalSteps'], 4500)
        self.assertEqual(len(breakdown['intervals']), 6)
        labels = [item['timeLabel'] for item in breakdown['intervals']]
        self.assertEqual(labels, ['6AM', '9AM', '12PM', '3PM', '6PM', '9PM'])

    def test_sleep_log_efficiency_and_cycle(self):
        user = User(email='sleep@shwi.com', name='Sleep Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        now = datetime.now(timezone.utc)
        # Duration: 400m, latency: 20m, waso: 20m -> time in bed = 440m -> efficiency = (400/440)*100 = 90.9%
        s_log = SleepLog(
            user_id=user.id,
            duration_minutes=400,
            sleep_latency_minutes=20,
            waso_minutes=20,
            deep_sleep_minutes=90,
            rem_sleep_minutes=100,
            light_sleep_minutes=210,
            sleep_date=now
        )
        db.session.add(s_log)
        db.session.commit()

        self.assertAlmostEqual(s_log.sleep_efficiency, 90.9, places=1)

        summary = user.get_today_sleep_logs()
        self.assertEqual(summary['durationDisplay'], '6h 40m')
        self.assertAlmostEqual(summary['sleepEfficiency'], 90.9, places=1)
        self.assertEqual(summary['deepSleepMinutes'], 90)

    def test_workout_plan_and_logs(self):
        user = User(email='workout@shwi.com', name='Workout Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        plan = WorkoutPlan(user_id=user.id, name='Upper Lower Split', priority=1, length=2)
        db.session.add(plan)
        db.session.flush()

        plan_detail = WorkoutPlanDetail(
            plan_id=plan.id,
            day_order=1,
            title='Upper Body Power',
            day_type='WORKOUT',
        )
        db.session.add(plan_detail)
        db.session.flush()

        w_log1 = WorkoutLog(
            user_id=user.id,
            plan_detail_id=plan_detail.id,
            workout_name='Upper Body Power',
            duration_minutes=60,
            note='Bench, Rows, OHP'
        )
        w_log2 = WorkoutLog(
            user_id=user.id,
            plan_detail_id=plan_detail.id,
            workout_name='Upper Body Power (Week 2)',
            duration_minutes=65,
        )
        db.session.add_all([w_log1, w_log2])
        db.session.commit()

        self.assertEqual(plan_detail.workout_logs.count(), 2)
        self.assertEqual(w_log1.plan_detail.title, 'Upper Body Power')

        w_dict = w_log1.to_dict()
        self.assertEqual(w_dict['planDetailId'], plan_detail.id)
        self.assertEqual(w_dict['planId'], plan.id)

        week_logs = user.get_this_week_workout_logs()
        self.assertIsInstance(week_logs, dict)
        self.assertGreaterEqual(len(week_logs), 1)

    def test_workout_plan_active_and_log_status_filtering(self):
        user = User(email='statusfilter@shwi.com', name='Status Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        today = datetime.now(timezone.utc).date()
        monday = today - timedelta(days=today.weekday())

        plan = WorkoutPlan(
            user_id=user.id,
            name='Active PPL',
            priority=1,
            length=2,
            is_active=True,
            activated_at=monday,
        )
        db.session.add(plan)
        db.session.flush()

        detail = WorkoutPlanDetail(plan_id=plan.id, day_order=1, title='Push', day_type='WORKOUT')
        db.session.add(detail)
        db.session.flush()

        plan_dict = plan.to_dict()
        self.assertTrue(plan_dict['isActive'])
        self.assertEqual(plan_dict['activatedAt'], monday.isoformat())

        completed_log = WorkoutLog(
            user_id=user.id,
            plan_detail_id=detail.id,
            workout_date=monday,
            workout_name='Completed Push',
            duration_minutes=50,
            status='COMPLETED',
            is_customized=False,
        )
        planned_log = WorkoutLog(
            user_id=user.id,
            plan_detail_id=detail.id,
            workout_date=today,
            workout_name='Planned Push',
            duration_minutes=45,
            status='PLANNED',
            is_customized=True,
        )
        rest_log = WorkoutLog(
            user_id=user.id,
            workout_date=today,
            workout_name='Rest Day',
            duration_minutes=0,
            status='REST',
            is_customized=True,
        )
        db.session.add_all([completed_log, planned_log, rest_log])
        db.session.commit()

        self.assertEqual(completed_log.to_dict()['status'], 'COMPLETED')
        self.assertFalse(completed_log.to_dict()['isCustomized'])
        self.assertEqual(completed_log.to_dict()['dayOrder'], 1)
        self.assertEqual(planned_log.to_dict()['status'], 'PLANNED')
        self.assertTrue(planned_log.to_dict()['isCustomized'])
        self.assertEqual(rest_log.to_dict()['status'], 'REST')

        week_logs = user.get_this_week_workout_logs()
        monday_name = monday.strftime('%A')
        self.assertIn(monday_name, week_logs)
        self.assertEqual(week_logs[monday_name]['name'], 'Completed Push')
        for day_summary in week_logs.values():
            self.assertNotIn('Planned Push', day_summary['name'])
            self.assertNotIn('Rest Day', day_summary['name'])

    def test_workout_plan_details_ordering_and_cascade(self):
        user = User(email='plandetail@shwi.com', name='Plan Detail Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        plan = WorkoutPlan(user_id=user.id, name='Push Pull Legs', priority=1, length=3)
        db.session.add(plan)
        db.session.flush()

        # Insert out of order (3, 1, 2) to verify day_order sorting
        d3 = WorkoutPlanDetail(
            plan_id=plan.id,
            day_order=3,
            day_type='REST',
            title='Rest Day'
        )
        d1 = WorkoutPlanDetail(
            plan_id=plan.id,
            day_order=1,
            title='PUSH'
        )
        d2 = WorkoutPlanDetail(
            plan_id=plan.id,
            day_order=2,
            title='PULL'
        )
        db.session.add_all([d3, d1, d2])
        db.session.commit()
        db.session.refresh(plan)

        ordered_orders = [d.day_order for d in plan.details]
        self.assertEqual(ordered_orders, [1, 2, 3])
        self.assertEqual(plan.details[2].day_type, 'REST')

        plan_dict = plan.to_dict()
        self.assertEqual([d['dayOrder'] for d in plan_dict['details']], [1, 2, 3])
        self.assertEqual(plan_dict['length'], 3)

        plan_id = plan.id
        db.session.delete(plan)
        db.session.commit()
        self.assertEqual(WorkoutPlanDetail.query.filter_by(plan_id=plan_id).count(), 0)

    def test_exercise_and_workout_plan_detail_ex(self):
        user = User(email='detailex@shwi.com', name='DetailEx Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        plan = WorkoutPlan(user_id=user.id, name='Upper Body', priority=1, length=1)
        db.session.add(plan)
        db.session.flush()

        detail = WorkoutPlanDetail(plan_id=plan.id, day_order=1, title='UPPER')
        db.session.add(detail)
        db.session.flush()

        ex1 = Exercise(
            slug='barbell-bench-press',
            name='Barbell Bench Press',
            force='push',
            level='beginner',
            mechanic='compound',
            equipment='barbell',
            category='strength',
            primary_muscles=['chest'],
            secondary_muscles=['shoulders', 'triceps'],
            instructions=['Lie on bench', 'Press bar up'],
        )
        ex2 = Exercise(
            slug='dumbbell-flyes',
            name='Dumbbell Flyes',
            force='push',
            level='intermediate',
            mechanic='isolation',
            equipment='dumbbell',
            category='strength',
            primary_muscles=['chest'],
            secondary_muscles=[],
            instructions=['Lower dumbbells out'],
        )
        db.session.add_all([ex1, ex2])
        db.session.flush()

        ex1_dict = ex1.to_dict()
        self.assertEqual(ex1_dict['primaryMuscles'], ['chest'])
        self.assertNotIn('images', ex1_dict)
        self.assertNotIn('video', ex1_dict)

        # Insert out of order (2 then 1) to verify exercise_order sorting
        entry2 = WorkoutPlanDetailEx(
            detail_id=detail.id,
            exercise_id=ex2.id,
            exercise_order=2,
            sets=3,
            reps='12-15',
            weight_kg=14.0,
        )
        entry1 = WorkoutPlanDetailEx(
            detail_id=detail.id,
            exercise_id=ex1.id,
            exercise_order=1,
            sets=4,
            reps=8,
            weight_kg=80.5,
        )
        db.session.add_all([entry2, entry1])
        db.session.commit()
        db.session.refresh(detail)

        self.assertEqual([item.exercise_order for item in detail.exercises], [1, 2])

        detail_dict = detail.to_dict()
        self.assertEqual(len(detail_dict['exercises']), 2)
        first_ex = detail_dict['exercises'][0]
        second_ex = detail_dict['exercises'][1]

        self.assertEqual(first_ex['exerciseOrder'], 1)
        self.assertEqual(first_ex['sets'], 4)
        self.assertEqual(first_ex['reps'], '8')
        self.assertEqual(first_ex['weightKg'], 80.5)
        self.assertEqual(first_ex['exercise']['slug'], 'barbell-bench-press')

        self.assertEqual(second_ex['exerciseOrder'], 2)
        self.assertEqual(second_ex['sets'], 3)
        self.assertEqual(second_ex['reps'], '12-15')
        self.assertEqual(second_ex['weightKg'], 14.0)
        self.assertEqual(second_ex['exercise']['slug'], 'dumbbell-flyes')

        detail_id = detail.id
        db.session.delete(detail)
        db.session.commit()

        self.assertEqual(WorkoutPlanDetailEx.query.filter_by(detail_id=detail_id).count(), 0)
        self.assertEqual(
            Exercise.query.filter(Exercise.slug.in_(['barbell-bench-press', 'dumbbell-flyes'])).count(),
            2,
        )

    def test_workout_log_details_from_plan_detail_and_customization(self):
        user = User(email='logdetail@shwi.com', name='Log Detail Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        plan = WorkoutPlan(user_id=user.id, name='PPL Custom', priority=1, length=1)
        db.session.add(plan)
        db.session.flush()

        detail = WorkoutPlanDetail(plan_id=plan.id, day_order=1, title='PUSH')
        db.session.add(detail)
        db.session.flush()

        ex1 = Exercise(slug='bench-press-log', name='Bench Press', category='strength')
        ex2 = Exercise(slug='db-fly-log', name='Dumbbell Fly', category='strength')
        ex3 = Exercise(slug='tricep-pushdown-log', name='Tricep Pushdown', category='strength')
        db.session.add_all([ex1, ex2, ex3])
        db.session.flush()

        plan_ex1 = WorkoutPlanDetailEx(
            detail_id=detail.id,
            exercise_id=ex1.id,
            exercise_order=1,
            sets=4,
            reps='8',
            weight_kg=80.0,
        )
        plan_ex2 = WorkoutPlanDetailEx(
            detail_id=detail.id,
            exercise_id=ex2.id,
            exercise_order=2,
            sets=3,
            reps='12',
            weight_kg=14.0,
        )
        db.session.add_all([plan_ex1, plan_ex2])
        db.session.commit()

        log = WorkoutLog(
            user_id=user.id,
            plan_detail_id=detail.id,
            workout_name='Push Hôm Nay',
            duration_minutes=55,
        )
        log.populate_from_plan_detail(detail)
        db.session.add(log)
        db.session.commit()

        self.assertEqual(len(log.details), 2)

        # Tùy chỉnh buổi tập thực tế: tăng tạ bài 1, bỏ bài 2, thêm bài 3 ad-hoc
        entry1 = log.details[0]
        entry2 = log.details[1]
        entry1.weight_kg = 85.0
        entry1.reps = '8,8,7,6'
        entry1.note = 'Tăng tạ'
        log.details.remove(entry2)
        log.details.append(WorkoutLogDetail(
            exercise_id=ex3.id,
            exercise_order=2,
            sets=3,
            reps='15',
            weight_kg=10.0,
        ))
        db.session.commit()
        db.session.refresh(log)
        db.session.refresh(detail)

        # Template WorkoutPlanDetail không bị thay đổi
        self.assertEqual(len(detail.exercises), 2)
        self.assertEqual(detail.exercises[0].weight_kg, 80.0)
        self.assertEqual(detail.exercises[0].reps, '8')

        # Buổi tập thực tế phản ánh phần tùy chỉnh theo đúng thứ tự
        log_details = log.to_dict()['details']
        self.assertEqual(len(log_details), 2)
        self.assertEqual([d['exerciseOrder'] for d in log_details], [1, 2])
        self.assertEqual(log_details[0]['planDetailExId'], plan_ex1.id)
        self.assertEqual(log_details[0]['weightKg'], 85.0)
        self.assertEqual(log_details[0]['reps'], '8,8,7,6')
        self.assertEqual(log_details[0]['note'], 'Tăng tạ')
        self.assertIsNone(log_details[1]['planDetailExId'])
        self.assertEqual(log_details[1]['exerciseId'], ex3.id)
        self.assertEqual(log_details[1]['weightKg'], 10.0)

        # Xóa WorkoutPlanDetail vẫn giữ lịch sử buổi tập thực tế với plan_detail_id/plan_detail_ex_id = None
        log_id = log.id
        db.session.delete(detail)
        db.session.commit()

        preserved_log = db.session.get(WorkoutLog, log_id)
        self.assertIsNotNone(preserved_log)
        self.assertIsNone(preserved_log.plan_detail_id)
        self.assertEqual(len(preserved_log.details), 2)
        self.assertTrue(all(item.plan_detail_ex_id is None for item in preserved_log.details))

        # Xóa WorkoutLog sẽ xóa cascade các WorkoutLogDetail nhưng giữ lại Exercise gốc
        db.session.delete(preserved_log)
        db.session.commit()
        self.assertEqual(WorkoutLogDetail.query.filter_by(workout_log_id=log_id).count(), 0)
        self.assertEqual(
            Exercise.query.filter(
                Exercise.slug.in_(['bench-press-log', 'db-fly-log', 'tricep-pushdown-log'])
            ).count(),
            3,
        )

    def test_meal_log_nutrition_aggregation(self):
        user = User(email='nutrition@shwi.com', name='Nutrition Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        now = datetime.now(timezone.utc)
        m1 = MealLog(user_id=user.id, meal_name='Breakfast', calories=500.0, protein=30.0, carbs=60.0, fat=15.0, datetime_eaten=now)
        m2 = MealLog(user_id=user.id, meal_name='Lunch', calories=700.0, protein=50.0, carbs=70.0, fat=20.0, datetime_eaten=now)
        db.session.add_all([m1, m2])
        db.session.commit()

        nutrition = user.get_today_nutrition(now.date())
        self.assertEqual(nutrition['calories'], 1200.0)
        self.assertEqual(nutrition['protein'], 80.0)
        self.assertEqual(nutrition['carbs'], 130.0)
        self.assertEqual(nutrition['fat'], 35.0)
        self.assertEqual(nutrition['mealCount'], 2)

    def test_get_full_data_structure(self):
        user = User(email='fulldata@shwi.com', name='Full Data Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        full_data = user.get_full_data()
        expected_keys = {
            'profile', 'metrics',
            'sleep', 'steps', 'movement', 'workoutLogs', 'nutrition', 'weightHistory'
        }
        self.assertTrue(expected_keys.issubset(set(full_data.keys())))
        self.assertNotIn('activityDataDay', full_data)  # ActivityLog completely removed

    def test_movement_summary_calculation(self):
        user = User(email='movement@shwi.com', name='Movement Tester')
        user.set_password('Pass123')
        db.session.add(user)
        db.session.commit()

        idle_movement = user.get_today_movement_summary()
        self.assertEqual(idle_movement['estimatedCaloriesBurnt'], 0)
        self.assertEqual([z['pct'] for z in idle_movement['hrZones']], [0, 0, 0])

        today = datetime.now(timezone.utc).date()
        ex = Exercise(slug='move-squat', name='Barbell Squat', category='strength', mechanic='compound')
        db.session.add(ex)
        db.session.add(BodyConditionLog(user_id=user.id, weight=75.0, height=175.0, date=today))
        db.session.add(StepLog(user_id=user.id, date=today, time_label='9AM', steps=3200, distance_km=2.4, time_walked_minutes=30))
        w = WorkoutLog(user_id=user.id, workout_date=today, workout_name='Leg Day', duration_minutes=60, status='COMPLETED')
        w.details.append(WorkoutLogDetail(exercise=ex, exercise_order=1, sets=4, reps='8', weight_kg=100.0))
        db.session.add(w)
        db.session.commit()

        active_movement = user.get_today_movement_summary()
        self.assertGreater(active_movement['stepsCalories'], 0)
        self.assertGreater(active_movement['workoutCalories'], 0)
        self.assertEqual(
            active_movement['estimatedCaloriesBurnt'],
            active_movement['stepsCalories'] + active_movement['workoutCalories'],
        )
        self.assertEqual(sum(z['pct'] for z in active_movement['hrZones']), 100)

if __name__ == '__main__':
    unittest.main()
