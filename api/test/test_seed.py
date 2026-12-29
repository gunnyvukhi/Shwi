import unittest
from datetime import datetime, timedelta, timezone
from flask import Flask

from mock_data import create_or_get_test_user, seed_mock_logs
from models import (
    BodyConditionLog,
    MealLog,
    SleepLog,
    StepLog,
    WorkoutLog,
    WorkoutPlan,
    db,
)

try:
    from test.mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db
except ImportError:
    from mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db


def _matches_pr_chart_lift(target: str, name: str, slug: str) -> bool:
    """Khớp chính xác quy tắc phân loại 4 bài PRChart trên Frontend (PRChart.tsx)."""
    haystack = f"{name} {slug}".lower().replace('_', ' ').replace('-', ' ')
    if target == 'Bench Press':
        return 'bench press' in haystack and 'dumbbell' not in haystack and 'decline' not in haystack
    if target == 'Squat':
        return 'squat' in haystack and 'split' not in haystack and 'jump' not in haystack
    if target == 'Deadlift':
        return 'deadlift' in haystack and 'romanian' not in haystack and 'stiff' not in haystack
    if target == 'Lat Pulldown':
        return 'lat pulldown' in haystack or 'pulldown' in haystack
    return False


class TestMockDataSeed(unittest.TestCase):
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

    def _capture_snapshot(self, user_id: int) -> dict:
        body_logs = BodyConditionLog.query.filter_by(user_id=user_id).order_by(BodyConditionLog.date.asc()).all()
        steps = StepLog.query.filter_by(user_id=user_id).order_by(StepLog.time_label.asc()).all()
        sleeps = SleepLog.query.filter_by(user_id=user_id).order_by(SleepLog.sleep_date.asc()).all()
        meals = MealLog.query.filter_by(user_id=user_id).order_by(MealLog.datetime_eaten.asc(), MealLog.id.asc()).all()
        plans = WorkoutPlan.query.filter_by(user_id=user_id).order_by(WorkoutPlan.priority.asc()).all()
        completed = (
            WorkoutLog.query.filter_by(user_id=user_id, status='COMPLETED')
            .order_by(WorkoutLog.workout_date.asc())
            .all()
        )
        return {
            'body_weights': [round(b.weight, 1) for b in body_logs],
            'step_tuple': tuple((s.time_label, s.steps) for s in steps),
            'sleep_tuple': tuple((s.duration_minutes, s.deep_sleep_minutes, s.rem_sleep_minutes) for s in sleeps),
            'meal_tuple': tuple((m.meal_name, m.serving_desc, round(m.calories, 1)) for m in meals),
            'plan_names': [p.name for p in plans],
            'workout_tuple': tuple(
                (
                    w.workout_name,
                    w.duration_minutes,
                    tuple((d.exercise_id, round(d.weight_kg or 0.0, 1)) for d in w.details),
                )
                for w in completed
            ),
        }

    def _assert_domain_invariants(self, user, summary: dict, today):
        self.assertIsInstance(summary.get('seed'), int)
        self.assertEqual(summary['bodyConditionLogs'], 5)
        self.assertIn(summary['workoutPlans'], (2, 3))
        self.assertEqual(summary['stepLogs'], 6)
        self.assertIn(summary['sleepLogs'], (1, 2))
        self.assertGreaterEqual(summary['mealLogs'], 21)

        info = user.get_info()
        body_logs = BodyConditionLog.query.filter_by(user_id=user.id).order_by(BodyConditionLog.date.asc()).all()
        self.assertEqual(len(body_logs), 5)
        for b in body_logs:
            self.assertIsNotNone(b.bmi)
            self.assertGreater(b.bmi, 10.0)
            self.assertIsNotNone(b.body_fat)
            self.assertIsNotNone(b.muscle_mass)
            lean_mass = b.weight * (1.0 - b.body_fat / 100.0)
            self.assertLess(b.muscle_mass, lean_mass)

        start_w = body_logs[0].weight
        curr_w = body_logs[-1].weight
        target_w = info.target_weight
        self.assertIsNotNone(target_w)
        if info.fitness_goal == 0:
            self.assertLess(target_w, curr_w)
            self.assertLess(curr_w, start_w)
        elif info.fitness_goal == 1:
            self.assertGreater(curr_w, start_w)
            self.assertGreater(target_w, curr_w)
        else:
            self.assertLessEqual(abs(curr_w - target_w), 1.0)

        weight_history = user.get_monthly_weight_history()
        self.assertEqual(len(weight_history), 6)

        plans = WorkoutPlan.query.filter_by(user_id=user.id).all()
        active_plans = [p for p in plans if p.is_active]
        self.assertEqual(len(active_plans), 1)
        active = active_plans[0]
        self.assertEqual(active.length, len(active.details))
        self.assertIsNotNone(active.activated_at)
        for detail in active.details:
            if detail.day_type == 'WORKOUT':
                self.assertGreaterEqual(len(detail.exercises), 4)
            else:
                self.assertEqual(len(detail.exercises), 0)

        completed = WorkoutLog.query.filter_by(user_id=user.id, status='COMPLETED').all()
        planned = WorkoutLog.query.filter_by(user_id=user.id, status='PLANNED').all()
        self.assertGreater(len(completed), 0)
        self.assertTrue(all(log.workout_date < today for log in completed))
        self.assertTrue(all(len(log.details) > 0 for log in completed))
        self.assertTrue(all(log.created_at is None or log.created_at.tzinfo is None for log in completed))
        self.assertTrue(all(log.workout_date >= today for log in planned))

        # Tất cả 4 bài chính của PRChart đều phải có >= 2 điểm COMPLETED và xu hướng tăng tạ
        for lift in ('Bench Press', 'Squat', 'Deadlift', 'Lat Pulldown'):
            lift_weights = []
            for log in sorted(completed, key=lambda item: item.workout_date):
                day_best = None
                for d in log.details:
                    ex = d.exercise
                    if ex and _matches_pr_chart_lift(lift, ex.name, ex.slug) and (d.weight_kg or 0) > 0:
                        day_best = d.weight_kg if day_best is None else max(day_best, d.weight_kg)
                if day_best is not None:
                    lift_weights.append(day_best)
            self.assertGreaterEqual(len(lift_weights), 2, f"Expected >=2 sessions for {lift}, got {lift_weights}")
            self.assertLess(lift_weights[0], lift_weights[-1], f"Expected PR progression for {lift}: {lift_weights}")

        # Steps
        step_rows = StepLog.query.filter_by(user_id=user.id).all()
        self.assertEqual(len(step_rows), 6)
        self.assertEqual({s.time_label for s in step_rows}, set(StepLog.STANDARD_INTERVALS))
        total_steps = sum(s.steps for s in step_rows)
        self.assertGreaterEqual(total_steps, 4000)
        self.assertLessEqual(total_steps, 18000)

        # Sleep
        sleep_rows = SleepLog.query.filter_by(user_id=user.id).all()
        self.assertIn(len(sleep_rows), (1, 2))
        for sl in sleep_rows:
            self.assertIsNone(sl.sleep_date.tzinfo)
            self.assertEqual(
                (sl.deep_sleep_minutes or 0) + (sl.rem_sleep_minutes or 0) + (sl.light_sleep_minutes or 0),
                sl.duration_minutes,
            )
        today_sleep = user.get_today_sleep_logs()
        self.assertTrue(bool(today_sleep))
        self.assertGreater(today_sleep.get('sleepEfficiency', 0), 0)

        # 7-day MealLog history
        history = user.get_nutrition_history(end_date=today, days=7)
        self.assertEqual(len(history), 7)
        self.assertTrue(all(day['mealCount'] > 0 and day['calories'] > 0 for day in history))
        meals = MealLog.query.filter_by(user_id=user.id).all()
        self.assertTrue(all(bool(m.serving_desc) for m in meals))
        self.assertTrue(all((m.source or '') == 'catalog' for m in meals))
        self.assertTrue(all(m.calories > 0 for m in meals))
        self.assertTrue(all(m.datetime_eaten is None or m.datetime_eaten.tzinfo is None for m in meals))

        full = user.get_full_data()
        self.assertEqual(full['steps']['totalSteps'], total_steps)
        self.assertGreater(full['nutrition']['calories'], 0)
        self.assertEqual(len(full['weightHistory']), 6)
        self.assertGreater(full['movement']['estimatedCaloriesBurnt'], 0)

    def test_seed_mock_logs_aligns_with_full_app_flow(self):
        user = create_or_get_test_user(
            email='seedcheck@shwi.com',
            password='Password123@',
            name='Seed Checker',
        )
        summary = seed_mock_logs(user.id, clear_existing=True, seed_realtime=False)
        self.assertFalse(summary['heartRateUpdated'])
        self.assertFalse(summary['restingHeartRateUpdated'])
        today = datetime.now(timezone.utc).date()
        self._assert_domain_invariants(user, summary, today)

    def test_consecutive_default_seed_runs_produce_different_datasets(self):
        user = create_or_get_test_user(
            email='randomseed@shwi.com',
            password='Password123@',
            name='Random Seed User',
        )
        s1 = seed_mock_logs(user.id, clear_existing=True, seed_realtime=False, randomize_name=True)
        snap1 = self._capture_snapshot(user.id)

        s2 = seed_mock_logs(user.id, clear_existing=True, seed_realtime=False, randomize_name=True)
        snap2 = self._capture_snapshot(user.id)

        self.assertNotEqual(s1['seed'], s2['seed'])
        changed_domains = sum([
            snap1['body_weights'] != snap2['body_weights'],
            snap1['step_tuple'] != snap2['step_tuple'],
            snap1['sleep_tuple'] != snap2['sleep_tuple'],
            snap1['meal_tuple'] != snap2['meal_tuple'],
            snap1['workout_tuple'] != snap2['workout_tuple'],
            snap1['plan_names'] != snap2['plan_names'],
        ])
        self.assertGreaterEqual(changed_domains, 5)

    def test_explicit_rng_seed_is_reproducible_and_distinct_seeds_differ(self):
        user = create_or_get_test_user(
            email='determinism@shwi.com',
            password='Password123@',
            name='Deterministic Tester',
        )
        ref_now = datetime(2026, 6, 15, 11, 0, tzinfo=timezone.utc)

        seed_mock_logs(user.id, clear_existing=True, seed_realtime=False, rng_seed=202604, reference_now=ref_now)
        snap_a = self._capture_snapshot(user.id)

        seed_mock_logs(user.id, clear_existing=True, seed_realtime=False, rng_seed=202604, reference_now=ref_now)
        snap_b = self._capture_snapshot(user.id)
        self.assertEqual(snap_a, snap_b)

        seed_mock_logs(user.id, clear_existing=True, seed_realtime=False, rng_seed=202605, reference_now=ref_now)
        snap_c = self._capture_snapshot(user.id)
        self.assertNotEqual(snap_a, snap_c)

    def test_sleep_window_valid_both_daytime_and_late_evening_utc(self):
        user = create_or_get_test_user(
            email='sleepwindow@shwi.com',
            password='Password123@',
            name='Sleep Window Checker',
        )

        # Ban ngày UTC (10:30): cửa sổ là hôm qua 20:00 -> hôm nay 20:00
        daytime_now = datetime(2026, 6, 15, 10, 30, tzinfo=timezone.utc)
        seed_mock_logs(user.id, clear_existing=True, seed_realtime=False, rng_seed=42, reference_now=daytime_now)
        day_sleeps = SleepLog.query.filter_by(user_id=user.id).all()
        self.assertTrue(all(
            datetime(2026, 6, 14, 20, 0) <= s.sleep_date <= datetime(2026, 6, 15, 20, 0)
            for s in day_sleeps
        ))

        # Cuối tối UTC (22:15): cửa sổ dịch +1 ngày thành hôm nay 20:00 -> ngày mai 20:00
        late_now = datetime(2026, 6, 15, 22, 15, tzinfo=timezone.utc)
        seed_mock_logs(user.id, clear_existing=True, seed_realtime=False, rng_seed=43, reference_now=late_now)
        late_sleeps = SleepLog.query.filter_by(user_id=user.id).all()
        self.assertTrue(all(
            datetime(2026, 6, 15, 20, 0) <= s.sleep_date <= datetime(2026, 6, 16, 20, 0)
            for s in late_sleeps
        ))

    def test_keep_profile_preserves_custom_user_info(self):
        user = create_or_get_test_user(
            email='keepprofile@shwi.com',
            password='Password123@',
            name='Kept Name',
        )
        info = user.get_info()
        info.fitness_goal = 1
        info.target_weight = 78.5
        info.target_steps = 11500
        db.session.commit()

        summary = seed_mock_logs(
            user.id,
            clear_existing=True,
            seed_realtime=False,
            rng_seed=999,
            randomize_profile=False,
        )
        db.session.refresh(user)
        refreshed = user.get_info()
        self.assertEqual(refreshed.name, 'Kept Name')
        self.assertEqual(refreshed.fitness_goal, 1)
        self.assertEqual(refreshed.target_weight, 78.5)
        self.assertEqual(refreshed.target_steps, 11500)
        self._assert_domain_invariants(user, summary, datetime.now(timezone.utc).date())

    def test_multiple_random_seeds_satisfy_all_invariants(self):
        user = create_or_get_test_user(
            email='multiseed@shwi.com',
            password='Password123@',
            name='Multi Seed Runner',
        )
        today = datetime.now(timezone.utc).date()
        seen_plans = set()
        seen_goals = set()
        for seed_val in (101, 202, 303, 404, 505, 606, 707, 808):
            summary = seed_mock_logs(
                user.id,
                clear_existing=True,
                seed_realtime=False,
                rng_seed=seed_val,
                randomize_name=True,
            )
            seen_plans.add(summary['activePlanName'])
            seen_goals.add(summary['fitnessGoal'])
            self._assert_domain_invariants(user, summary, today)
        self.assertGreaterEqual(len(seen_plans), 2)
        self.assertGreaterEqual(len(seen_goals), 2)


if __name__ == '__main__':
    unittest.main()
