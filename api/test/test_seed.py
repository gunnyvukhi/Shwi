import unittest
from datetime import datetime, timezone
from flask import Flask

from mock_data import create_or_get_test_user, seed_mock_logs
from models import (
    db,
    Exercise,
    MealLog,
    WorkoutLog,
    WorkoutPlan,
)

try:
    from test.mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db
except ImportError:
    from mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db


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

    def test_seed_mock_logs_aligns_with_full_app_flow(self):
        user = create_or_get_test_user(
            email='seedcheck@shwi.com',
            password='Password123@',
            name='Seed Checker',
        )
        summary = seed_mock_logs(user.id, clear_existing=True, seed_realtime=False)

        self.assertEqual(summary['workoutPlans'], 2)
        self.assertEqual(summary['stepLogs'], 6)
        self.assertEqual(summary['sleepLogs'], 2)
        self.assertGreaterEqual(summary['mealLogs'], 25)
        self.assertFalse(summary['heartRateUpdated'])
        self.assertFalse(summary['restingHeartRateUpdated'])

        plans = WorkoutPlan.query.filter_by(user_id=user.id).all()
        self.assertEqual(len(plans), 2)
        active_plans = [p for p in plans if p.is_active]
        self.assertEqual(len(active_plans), 1)
        active = active_plans[0]
        self.assertEqual(active.length, 4)
        self.assertIsNotNone(active.activated_at)
        for detail in active.details:
            if detail.day_type == 'WORKOUT':
                self.assertGreaterEqual(len(detail.exercises), 4)
            else:
                self.assertEqual(len(detail.exercises), 0)

        today = datetime.now(timezone.utc).date()
        completed = WorkoutLog.query.filter_by(user_id=user.id, status='COMPLETED').all()
        planned = WorkoutLog.query.filter_by(user_id=user.id, status='PLANNED').all()
        self.assertGreater(len(completed), 0)
        self.assertTrue(all(log.workout_date < today for log in completed))
        self.assertTrue(all(len(log.details) > 0 for log in completed))
        self.assertTrue(all(log.workout_date >= today for log in planned))

        # Verify tracked PR exercises exist with progressing weights
        bench_ex = Exercise.query.filter_by(slug='Barbell_Bench_Press_-_Medium_Grip').first()
        self.assertIsNotNone(bench_ex)
        bench_weights = []
        for log in sorted(completed, key=lambda item: item.workout_date):
            for d in log.details:
                if d.exercise_id == bench_ex.id:
                    bench_weights.append(d.weight_kg)
        self.assertGreaterEqual(len(bench_weights), 2)
        self.assertLessEqual(bench_weights[0], bench_weights[-1])

        # Verify 7-day MealLog nutrition history with serving_desc, fiber, and catalog source
        history = user.get_nutrition_history(end_date=today, days=7)
        self.assertEqual(len(history), 7)
        self.assertTrue(all(day['mealCount'] > 0 and day['calories'] > 0 for day in history))
        meals = MealLog.query.filter_by(user_id=user.id).all()
        self.assertTrue(all(m.serving_desc for m in meals))
        self.assertTrue(all((m.source or '') == 'catalog' for m in meals))

        full = user.get_full_data()
        self.assertEqual(full['steps']['totalSteps'], 9450)
        self.assertGreater(full['nutrition']['calories'], 0)
        self.assertGreaterEqual(len(full['weightHistory']), 5)


if __name__ == '__main__':
    unittest.main()
