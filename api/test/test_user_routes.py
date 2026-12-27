import io
import unittest
from unittest.mock import patch
from datetime import date, datetime, timedelta, timezone
from flask import Flask
from models import (
    db, User, BodyConditionLog, Exercise,
    WorkoutPlanDetail, WorkoutPlanDetailEx, WorkoutLog, WorkoutLogDetail, StepLog, MealLog
)
from routes.auth import auth_bp
from routes.user import user_bp
from utils.auth_token_utils import generate_jwt_token

try:
    from test.mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db
except ImportError:
    from mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db

class TestUserRoutes(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config['TESTING'] = True
        self.app.config['SQLALCHEMY_DATABASE_URI'] = get_mysql_test_uri()
        self.app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
        self.app.config['SECRET_KEY'] = 'test-secret-gym-key-32bytes-for-jwt-signing'
        db.init_app(self.app)
        self.app.register_blueprint(auth_bp)
        self.app.register_blueprint(user_bp)

        self.ctx = self.app.app_context()
        self.ctx.push()
        setup_mysql_test_db(db)

        # Create primary test user
        self.user = User(name='Test Runner', email='runner@shwi.com', is_verified=True)
        self.user.set_password('Password123@')
        db.session.add(self.user)
        db.session.commit()

        self.token = generate_jwt_token(self.user.id)
        self.headers = {'Authorization': f'Bearer {self.token}'}
        self.client = self.app.test_client()

    def tearDown(self):
        teardown_mysql_test_db(db)
        self.ctx.pop()

    def test_profile_get_and_put(self):
        # GET profile
        res = self.client.get('/api/user/profile', headers=self.headers)
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data['user']['email'], 'runner@shwi.com')

        # PUT profile
        res_put = self.client.put('/api/user/profile', headers=self.headers, json={
            'name': 'Runner Updated',
            'bio': 'Lifting weights daily',
            'fitnessGoal': 1,
            'targetWeight': 75.5,
            'targetSteps': 12000,
            'gender': 0,
            'yob': 1995,
            'weight': 80.0,
            'height': 180.0
        })
        self.assertEqual(res_put.status_code, 200)
        info = self.user.get_info()
        self.assertEqual(info.name, 'Runner Updated')
        self.assertEqual(info.fitness_goal, 1)
        self.assertEqual(info.target_steps, 12000)
        self.assertEqual(info.yob, 1995)

    def test_profile_maintain_goal_and_full_user_response(self):
        res_put = self.client.put('/api/user/profile', headers=self.headers, json={
            'name': 'Maintain Athlete',
            'fitnessGoal': 'Maintain Fitness',
            'weight': 72.0,
            'height': 176.0,
            'bodyFat': 15.0,
            'muscleMass': 55.0,
            'yob': 1998,
            'targetSteps': 11000,
        })
        self.assertEqual(res_put.status_code, 200)
        payload = res_put.get_json()
        info = self.user.get_info()
        self.assertEqual(info.fitness_goal, 2)
        self.assertIn('fullUser', payload)
        self.assertEqual(payload['fullUser']['profile']['yob'], 1998)
        self.assertTrue(payload['fullUser']['profile']['isVerified'])
        self.assertTrue(bool(payload['fullUser']['profile']['createdAt']))
        self.assertEqual(payload['fullUser']['metrics']['weight'], 72.0)
        self.assertEqual(BodyConditionLog.query.filter_by(user_id=self.user.id).count(), 1)

        res_put_2 = self.client.put('/api/user/profile', headers=self.headers, json={
            'bio': 'New bio',
            'weight': 72.0,
            'height': 176.0,
            'bodyFat': 15.0,
            'muscleMass': 55.0,
        })
        self.assertEqual(res_put_2.status_code, 200)
        self.assertEqual(BodyConditionLog.query.filter_by(user_id=self.user.id).count(), 1)

    def test_upload_media_validation(self):
        import base64 as _b64

        res_empty = self.client.post('/api/user/upload-media', headers=self.headers, json={})
        self.assertEqual(res_empty.status_code, 400)

        oversized_b64 = _b64.b64encode(b'x' * (5 * 1024 * 1024 + 64)).decode('ascii')
        res_large = self.client.post('/api/user/upload-media', headers=self.headers, json={
            'type': 'avatar',
            'image': oversized_b64,
        })
        self.assertEqual(res_large.status_code, 400)

    def test_upload_cloudinary_and_delete_media(self):
        png_bytes = b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\x0bIDATx\x9cc`\x00\x00\x00\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82'

        # Without Cloudinary credentials, endpoint returns 503 (never writes to local disk)
        self.app.config['CLOUDINARY_CLOUD_NAME'] = ''
        self.app.config['CLOUDINARY_API_KEY'] = ''
        self.app.config['CLOUDINARY_API_SECRET'] = ''
        self.app.config['CLOUDINARY_UPLOAD_PRESET'] = ''
        res_unconfigured = self.client.post(
            '/api/user/upload-media',
            headers=self.headers,
            data={'type': 'avatar', 'file': (io.BytesIO(png_bytes), 'avatar.png')},
            content_type='multipart/form-data',
        )
        self.assertEqual(res_unconfigured.status_code, 503)
        self.assertEqual(res_unconfigured.get_json().get('code'), 'CLOUDINARY_NOT_CONFIGURED')

        # With Cloudinary credentials configured, uploads via Cloudinary SDK and destroys on delete
        self.app.config['CLOUDINARY_CLOUD_NAME'] = 'demo-cloud'
        self.app.config['CLOUDINARY_API_KEY'] = '123456'
        self.app.config['CLOUDINARY_API_SECRET'] = 'secret-xyz'
        self.app.config['CLOUDINARY_FOLDER'] = 'shwi/users'
        expected_public_id = f"shwi/users/u{self.user.id}/avatar"
        mock_cloud_url = (
            f"https://res.cloudinary.com/demo-cloud/image/upload/v1700000000/{expected_public_id}.png"
        )

        with patch('utils.profile_utils.cloudinary.uploader.upload', return_value={'secure_url': mock_cloud_url}) as mock_up:
            res_up = self.client.post(
                '/api/user/upload-media',
                headers=self.headers,
                data={'type': 'avatar', 'file': (io.BytesIO(png_bytes), 'avatar.png')},
                content_type='multipart/form-data',
            )
            self.assertEqual(res_up.status_code, 200)
            up_json = res_up.get_json()
            self.assertEqual(up_json['url'], mock_cloud_url)
            self.assertEqual(up_json['fullUser']['profile']['avatarUrl'], mock_cloud_url)
            _, up_kwargs = mock_up.call_args
            self.assertEqual(up_kwargs['folder'], f"shwi/users/u{self.user.id}")
            self.assertEqual(up_kwargs['public_id'], 'avatar')
            self.assertEqual(up_kwargs['cloud_name'], 'demo-cloud')

        with patch('utils.profile_utils.cloudinary.uploader.destroy', return_value={'result': 'ok'}) as mock_destroy:
            res_del = self.client.delete('/api/user/media/avatar', headers=self.headers)
            self.assertEqual(res_del.status_code, 200)
            del_json = res_del.get_json()
            self.assertIsNone(del_json['fullUser']['profile']['avatarUrl'])
            mock_destroy.assert_called_once()
            destroy_args, _ = mock_destroy.call_args
            self.assertEqual(destroy_args[0], expected_public_id)

    def test_profile_clear_body_metrics_and_nutrition_targets(self):
        res_set = self.client.put('/api/user/profile', headers=self.headers, json={
            'weight': 74.0,
            'height': 177.0,
            'bodyFat': 16.5,
            'muscleMass': 56.0,
            'targetCalories': 2200,
            'targetProtein': 165,
            'targetCarbs': 230,
            'targetFat': 65,
        })
        self.assertEqual(res_set.status_code, 200)
        set_json = res_set.get_json()
        self.assertEqual(set_json['fullUser']['metrics']['bodyFat'], 16.5)
        self.assertEqual(set_json['fullUser']['profile']['targetCalories'], 2200)

        res_clear = self.client.put('/api/user/profile', headers=self.headers, json={
            'weight': 74.0,
            'height': 177.0,
            'bodyFat': None,
            'muscleMass': None,
            'resetNutritionTargets': True,
        })
        self.assertEqual(res_clear.status_code, 200)
        clear_json = res_clear.get_json()
        self.assertIsNone(clear_json['fullUser']['metrics']['bodyFat'])
        self.assertIsNone(clear_json['fullUser']['metrics']['muscleMass'])
        self.assertIsNone(clear_json['fullUser']['profile']['targetCalories'])

    def test_change_password_endpoint(self):
        res_bad = self.client.post('/api/auth/change-password', headers=self.headers, json={
            'currentPassword': 'WrongPassword1',
            'newPassword': 'NewPassword123',
        })
        self.assertEqual(res_bad.status_code, 400)

        res_ok = self.client.post('/api/auth/change-password', headers=self.headers, json={
            'currentPassword': 'Password123@',
            'newPassword': 'NewPassword123',
        })
        self.assertEqual(res_ok.status_code, 200)
        db.session.refresh(self.user)
        self.assertTrue(self.user.check_password('NewPassword123'))

    def test_body_condition_crud(self):
        # POST body condition
        res = self.client.post('/api/user/body-condition', headers=self.headers, json={
            'weight': 78.5,
            'height': 178.0,
            'bodyFat': 16.0,
            'muscleMass': 60.5
        })
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data['bodyCondition']['weight'], 78.5)
        self.assertIsNotNone(data['bodyCondition']['bmi'])

        # GET body condition (latest)
        res_get = self.client.get('/api/user/body-condition', headers=self.headers)
        self.assertEqual(res_get.status_code, 200)
        get_data = res_get.get_json()
        self.assertEqual(get_data['bodyCondition']['weight'], 78.5)

        # DELETE body condition
        log = BodyConditionLog.query.filter_by(user_id=self.user.id).first()
        assert log is not None
        res_del = self.client.delete(f'/api/user/body-condition/{log.id}', headers=self.headers)
        self.assertEqual(res_del.status_code, 200)

    def test_heart_rate_endpoints(self):
        with patch('firebase_service._rtdb_put', return_value=True):
            # POST heart rate (Backend handles database update)
            res = self.client.post('/api/user/heart-rate', headers=self.headers, json={'bpm': 75})
            self.assertEqual(res.status_code, 201)
            self.assertEqual(res.get_json()['log']['bpm'], 75)

            # POST resting heart rate (Backend handles database update)
            res_rhr = self.client.post('/api/user/resting-heart-rate', headers=self.headers, json={'bpm': 58})
            self.assertEqual(res_rhr.status_code, 201)
            self.assertEqual(res_rhr.get_json()['log']['bpm'], 58)

    def test_sleep_endpoints(self):
        res = self.client.post('/api/user/sleep', headers=self.headers, json={
            'durationMinutes': 450,
            'sleepLatencyMinutes': 10,
            'wasoMinutes': 15,
            'deepSleepMinutes': 90,
            'remSleepMinutes': 100,
            'lightSleepMinutes': 245
        })
        self.assertEqual(res.status_code, 201)
        log = res.get_json()['log']
        self.assertEqual(log['durationMinutes'], 450)
        self.assertGreater(log['sleepEfficiency'], 0)

        res_get = self.client.get('/api/user/sleep', headers=self.headers)
        self.assertEqual(res_get.status_code, 200)
        self.assertIn('todaySleep', res_get.get_json())

    def test_steps_endpoints(self):
        res = self.client.post('/api/user/steps', headers=self.headers, json={
            'steps': 5000,
            'timeLabel': '12PM'
        })
        self.assertEqual(res.status_code, 201)
        data = res.get_json()
        self.assertEqual(data['log']['steps'], 5000)
        self.assertEqual(data['log']['timeLabel'], '12PM')

        # GET steps breakdown
        res_get = self.client.get('/api/user/steps', headers=self.headers)
        self.assertEqual(res_get.status_code, 200)
        breakdown = res_get.get_json()['breakdown']
        self.assertEqual(breakdown['totalSteps'], 5000)

    def test_workout_and_plans(self):
        # Create plan
        res_plan = self.client.post('/api/user/workout-plans', headers=self.headers, json={
            'name': 'PPL Split',
            'priority': 1,
            'length': 3
        })
        self.assertEqual(res_plan.status_code, 201)
        plan_id = res_plan.get_json()['plan']['id']

        # Get plans
        res_plans = self.client.get('/api/user/workout-plans', headers=self.headers)
        self.assertEqual(res_plans.status_code, 200)
        self.assertEqual(len(res_plans.get_json()['plans']), 1)

        # Seed WorkoutPlanDetail + Exercises + WorkoutPlanDetailEx
        plan_detail = WorkoutPlanDetail(plan_id=plan_id, day_order=1, title='Chest Day')
        ex1 = Exercise(slug='route-bench-press', name='Bench Press', category='strength')
        ex2 = Exercise(slug='route-cable-fly', name='Cable Fly', category='strength')
        db.session.add_all([plan_detail, ex1, ex2])
        db.session.flush()

        plan_ex = WorkoutPlanDetailEx(
            detail_id=plan_detail.id,
            exercise_id=ex1.id,
            exercise_order=1,
            sets=4,
            reps='8',
            weight_kg=80.0,
        )
        db.session.add(plan_ex)
        db.session.commit()

        # Post workout log using planDetailId (auto-clones exercises from WorkoutPlanDetail)
        res_w = self.client.post('/api/user/workout', headers=self.headers, json={
            'durationMinutes': 55,
            'planDetailId': plan_detail.id,
            'note': 'Solid chest session'
        })
        self.assertEqual(res_w.status_code, 201)
        created_log = res_w.get_json()['log']
        self.assertEqual(created_log['planDetailId'], plan_detail.id)
        self.assertEqual(created_log['workoutName'], 'Chest Day')
        self.assertEqual(len(created_log['details']), 1)
        self.assertEqual(created_log['details'][0]['weightKg'], 80.0)

        # Customize workout log exercises via PUT without altering template
        res_put = self.client.put(f"/api/user/workout/{created_log['id']}", headers=self.headers, json={
            'details': [
                {
                    'planDetailExId': plan_ex.id,
                    'exerciseId': ex1.id,
                    'exerciseOrder': 1,
                    'sets': 4,
                    'reps': '8,8,7,6',
                    'weightKg': 85.0,
                },
                {
                    'exerciseId': ex2.id,
                    'exerciseOrder': 2,
                    'sets': 3,
                    'reps': '15',
                    'weightKg': 15.0,
                }
            ]
        })
        self.assertEqual(res_put.status_code, 200)
        updated_log = res_put.get_json()['log']
        self.assertEqual([d['weightKg'] for d in updated_log['details']], [85.0, 15.0])
        self.assertEqual(updated_log['details'][0]['reps'], '8,8,7,6')
        self.assertEqual(db.session.get(WorkoutPlanDetailEx, plan_ex.id).weight_kg, 80.0)

        # Get workouts
        res_w_get = self.client.get('/api/user/workout', headers=self.headers)
        self.assertEqual(res_w_get.status_code, 200)
        self.assertIn('thisWeekWorkouts', res_w_get.get_json())
        self.assertEqual(len(res_w_get.get_json()['workoutLogs'][0]['details']), 2)

    def test_exercises_catalog_and_nested_workout_plans(self):
        ex1 = Exercise(
            slug='nested-bench',
            name='Nested Bench Press',
            category='strength',
            equipment='barbell',
            primary_muscles=['chest'],
        )
        ex2 = Exercise(
            slug='nested-row',
            name='Nested Barbell Row',
            category='strength',
            equipment='barbell',
            primary_muscles=['middle back'],
        )
        db.session.add_all([ex1, ex2])
        db.session.commit()

        # GET /api/user/exercises with muscle filter
        res_ex = self.client.get('/api/user/exercises?muscle=chest&q=bench', headers=self.headers)
        self.assertEqual(res_ex.status_code, 200)
        ex_payload = res_ex.get_json()
        self.assertEqual(ex_payload['total'], 1)
        self.assertEqual(ex_payload['exercises'][0]['slug'], 'nested-bench')

        # POST /api/user/workout-plans with nested details + exercises
        res_create = self.client.post('/api/user/workout-plans', headers=self.headers, json={
            'name': 'Nested Upper Lower',
            'details': [
                {
                    'dayOrder': 1,
                    'title': 'Push Day',
                    'dayType': 'WORKOUT',
                    'exercises': [
                        {'exerciseId': ex1.id, 'exerciseOrder': 1, 'sets': 4, 'reps': '8-10', 'weightKg': 70.0}
                    ]
                },
                {
                    'dayOrder': 2,
                    'title': '',
                    'dayType': 'REST',
                    'exercises': []
                }
            ]
        })
        self.assertEqual(res_create.status_code, 201)
        plan = res_create.get_json()['plan']
        self.assertEqual(plan['length'], 2)
        self.assertEqual(len(plan['details']), 2)
        day1_id = plan['details'][0]['id']
        day2_id = plan['details'][1]['id']

        # Attach a WorkoutLog to day1 to verify PUT preserves plan_detail_id
        log = WorkoutLog(user_id=self.user.id, plan_detail_id=day1_id, workout_name='Push Session', duration_minutes=45)
        db.session.add(log)
        db.session.commit()
        log_id = log.id

        # PUT /api/user/workout-plans/<id> swapping dayOrder and updating exercises
        res_upd = self.client.put(f"/api/user/workout-plans/{plan['id']}", headers=self.headers, json={
            'name': 'Nested Reordered',
            'details': [
                {
                    'id': day2_id,
                    'dayOrder': 1,
                    'title': 'Pull Switch',
                    'dayType': 'WORKOUT',
                    'exercises': [
                        {'slug': 'nested-row', 'exerciseOrder': 1, 'sets': 3, 'reps': '10', 'weightKg': 60.0}
                    ]
                },
                {
                    'id': day1_id,
                    'dayOrder': 2,
                    'title': 'Push Shifted',
                    'dayType': 'WORKOUT',
                    'exercises': [
                        {'exerciseId': ex1.id, 'exerciseOrder': 1, 'sets': 5, 'reps': '5', 'weightKg': 80.0}
                    ]
                }
            ]
        })
        self.assertEqual(res_upd.status_code, 200)
        upd_plan = res_upd.get_json()['plan']
        self.assertEqual(upd_plan['name'], 'Nested Reordered')
        self.assertEqual([d['dayOrder'] for d in upd_plan['details']], [1, 2])
        self.assertEqual(upd_plan['details'][0]['title'], 'Pull Switch')
        self.assertEqual(upd_plan['details'][1]['exercises'][0]['weightKg'], 80.0)
        self.assertEqual(db.session.get(WorkoutLog, log_id).plan_detail_id, day1_id)

    def _seed_two_plans_with_exercises(self):
        ex1 = Exercise(
            slug='sched-bench',
            name='Bench Press',
            category='strength',
            primary_muscles=['chest'],
        )
        ex2 = Exercise(
            slug='sched-row',
            name='Barbell Row',
            category='strength',
            primary_muscles=['middle back'],
        )
        ex3 = Exercise(
            slug='sched-squat',
            name='Back Squat',
            category='strength',
            primary_muscles=['quadriceps'],
        )
        db.session.add_all([ex1, ex2, ex3])
        db.session.flush()

        res_p1 = self.client.post('/api/user/workout-plans', headers=self.headers, json={
            'name': 'Plan A',
            'today': '2026-12-14',
            'activate': True,
            'details': [
                {
                    'dayOrder': 1,
                    'title': 'Push Day',
                    'dayType': 'WORKOUT',
                    'exercises': [
                        {'exerciseId': ex1.id, 'exerciseOrder': 1, 'sets': 4, 'reps': '8', 'weightKg': 60.0}
                    ],
                },
                {
                    'dayOrder': 2,
                    'title': '',
                    'dayType': 'REST',
                    'exercises': [],
                },
                {
                    'dayOrder': 3,
                    'title': 'Pull Day',
                    'dayType': 'WORKOUT',
                    'exercises': [
                        {'exerciseId': ex2.id, 'exerciseOrder': 1, 'sets': 3, 'reps': '10', 'weightKg': 50.0}
                    ],
                },
            ],
        })
        self.assertEqual(res_p1.status_code, 201)
        plan1 = res_p1.get_json()['plan']

        res_p2 = self.client.post('/api/user/workout-plans', headers=self.headers, json={
            'name': 'Plan B',
            'today': '2026-12-14',
            'activate': False,
            'details': [
                {
                    'dayOrder': 1,
                    'title': 'Legs Day',
                    'dayType': 'WORKOUT',
                    'exercises': [
                        {'exerciseId': ex3.id, 'exerciseOrder': 1, 'sets': 4, 'reps': '6', 'weightKg': 90.0}
                    ],
                },
            ],
        })
        self.assertEqual(res_p2.status_code, 201)
        plan2 = res_p2.get_json()['plan']
        return (ex1, ex2, ex3), plan1, plan2

    def test_workout_schedule_materialization(self):
        _, plan1, _ = self._seed_two_plans_with_exercises()
        self.assertTrue(plan1['isActive'])

        # Query week starting 2026-12-12 (before today=2026-12-14) through 2026-12-18
        res = self.client.get(
            '/api/user/workout/schedule?today=2026-12-14&startDate=2026-12-12&endDate=2026-12-18',
            headers=self.headers,
        )
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data['activePlanId'], plan1['id'])

        by_date = {item['workoutDate']: item for item in data['logs']}
        # Past dates (< today) must NOT be backfilled
        self.assertNotIn('2026-12-12', by_date)
        self.assertNotIn('2026-12-13', by_date)
        # 2026-12-14 (day 1) = WORKOUT -> PLANNED
        self.assertEqual(by_date['2026-12-14']['status'], 'PLANNED')
        self.assertEqual(by_date['2026-12-14']['workoutName'], 'Push Day')
        self.assertFalse(by_date['2026-12-14']['isCustomized'])
        # 2026-12-15 (day 2) = blueprint REST -> absent (no row)
        self.assertNotIn('2026-12-15', by_date)
        # 2026-12-16 (day 3) = WORKOUT -> PLANNED
        self.assertEqual(by_date['2026-12-16']['status'], 'PLANNED')
        self.assertEqual(by_date['2026-12-16']['workoutName'], 'Pull Day')
        # 2026-12-17 wraps to day 1 -> PLANNED
        self.assertEqual(by_date['2026-12-17']['workoutName'], 'Push Day')
        # 2026-12-18 wraps to day 2 = REST -> absent
        self.assertNotIn('2026-12-18', by_date)

        # Idempotent on second call (same log IDs, no duplicates)
        count_before = WorkoutLog.query.filter_by(user_id=self.user.id).count()
        res2 = self.client.get(
            '/api/user/workout/schedule?today=2026-12-14&startDate=2026-12-12&endDate=2026-12-18',
            headers=self.headers,
        )
        self.assertEqual(res2.status_code, 200)
        count_after = WorkoutLog.query.filter_by(user_id=self.user.id).count()
        self.assertEqual(count_before, count_after)
        self.assertEqual(
            [item['id'] for item in data['logs']],
            [item['id'] for item in res2.get_json()['logs']],
        )

    def test_workout_by_date_customize_rest_complete_and_conflict(self):
        (ex1, ex2, _), plan1, _ = self._seed_two_plans_with_exercises()
        res_sched = self.client.get(
            '/api/user/workout/schedule?today=2026-12-14&startDate=2026-12-14&endDate=2026-12-16',
            headers=self.headers,
        )
        self.assertEqual(res_sched.status_code, 200)
        planned_14 = next(l for l in res_sched.get_json()['logs'] if l['workoutDate'] == '2026-12-14')

        # 1. Customize exercises on PLANNED date via slug without altering template
        res_custom = self.client.put(
            '/api/user/workout/by-date/2026-12-14',
            headers=self.headers,
            json={
                'status': 'PLANNED',
                'isCustomized': True,
                'planDetailId': plan1['details'][0]['id'],
                'workoutName': 'Push Custom',
                'details': [
                    {'slug': ex1.slug, 'exerciseOrder': 1, 'sets': 5, 'reps': '5', 'weightKg': 80.0},
                    {'slug': ex2.slug, 'exerciseOrder': 2, 'sets': 3, 'reps': '12', 'weightKg': 40.0},
                ],
            },
        )
        self.assertEqual(res_custom.status_code, 200)
        custom_log = res_custom.get_json()['log']
        self.assertEqual(custom_log['id'], planned_14['id'])
        self.assertTrue(custom_log['isCustomized'])
        self.assertEqual(len(custom_log['details']), 2)
        template_ex = WorkoutPlanDetailEx.query.filter_by(detail_id=plan1['details'][0]['id']).first()
        self.assertEqual(template_ex.weight_kg, 60.0)

        # 2. Switch 2026-12-16 (WORKOUT) to REST and verify schedule keeps it REST
        res_rest = self.client.put(
            '/api/user/workout/by-date/2026-12-16',
            headers=self.headers,
            json={'status': 'REST', 'isCustomized': True},
        )
        self.assertEqual(res_rest.status_code, 200)
        self.assertEqual(res_rest.get_json()['log']['status'], 'REST')

        res_sched2 = self.client.get(
            '/api/user/workout/schedule?today=2026-12-14&startDate=2026-12-14&endDate=2026-12-16',
            headers=self.headers,
        )
        by_date2 = {l['workoutDate']: l for l in res_sched2.get_json()['logs']}
        self.assertEqual(by_date2['2026-12-16']['status'], 'REST')

        # 3. Transition PLANNED -> COMPLETED in place (no duplicate row)
        res_done = self.client.put(
            '/api/user/workout/by-date/2026-12-14',
            headers=self.headers,
            json={
                'status': 'COMPLETED',
                'durationMinutes': 55,
                'workoutName': 'Push Custom',
            },
        )
        self.assertEqual(res_done.status_code, 200)
        done_log = res_done.get_json()['log']
        self.assertEqual(done_log['id'], planned_14['id'])
        self.assertEqual(done_log['status'], 'COMPLETED')
        self.assertEqual(len(done_log['details']), 2)
        self.assertEqual(
            WorkoutLog.query.filter_by(user_id=self.user.id, workout_date=date(2026, 12, 14)).count(),
            1,
        )

        # 4. Modifying COMPLETED log back to PLANNED or REST returns 409
        res_conflict = self.client.put(
            '/api/user/workout/by-date/2026-12-14',
            headers=self.headers,
            json={'status': 'PLANNED'},
        )
        self.assertEqual(res_conflict.status_code, 409)

    def test_workout_plan_activate_update_and_delete(self):
        (_, ex2, _), plan1, plan2 = self._seed_two_plans_with_exercises()

        # Past completed log & today completed log
        past_done = WorkoutLog(
            user_id=self.user.id,
            plan_detail_id=plan1['details'][0]['id'],
            workout_date=date(2026, 12, 13),
            workout_name='Yesterday Push',
            duration_minutes=45,
            status='COMPLETED',
        )
        db.session.add(past_done)
        db.session.commit()

        # Materialize 2026-12-14..2026-12-16 under Plan A, mark 2026-12-14 COMPLETED
        self.client.get(
            '/api/user/workout/schedule?today=2026-12-14&startDate=2026-12-14&endDate=2026-12-16',
            headers=self.headers,
        )
        self.client.put(
            '/api/user/workout/by-date/2026-12-14',
            headers=self.headers,
            json={'status': 'COMPLETED', 'durationMinutes': 50},
        )

        # Activate Plan B on 2026-12-14
        res_act = self.client.post(
            f"/api/user/workout-plans/{plan2['id']}/activate",
            headers=self.headers,
            json={'today': '2026-12-14', 'startDate': '2026-12-14', 'endDate': '2026-12-16'},
        )
        self.assertEqual(res_act.status_code, 200)
        act_data = res_act.get_json()
        self.assertEqual(act_data['activePlanId'], plan2['id'])
        by_date = {l['workoutDate']: l for l in act_data['logs']}
        # Today's COMPLETED log is preserved; future unfinished day switches to Plan B
        self.assertEqual(by_date['2026-12-14']['status'], 'COMPLETED')
        self.assertEqual(by_date['2026-12-14']['workoutName'], 'Push Day')
        self.assertEqual(by_date['2026-12-15']['status'], 'PLANNED')
        self.assertEqual(by_date['2026-12-15']['workoutName'], 'Legs Day')
        self.assertIsNotNone(db.session.get(WorkoutLog, past_done.id))

        # Customize 2026-12-15 under Plan B, leave 2026-12-16 uncustomized
        self.client.put(
            '/api/user/workout/by-date/2026-12-15',
            headers=self.headers,
            json={'status': 'PLANNED', 'workoutName': 'Custom Legs', 'isCustomized': True},
        )

        # Edit active Plan B -> should drop uncustomized 2026-12-16, keep customized 2026-12-15
        res_upd_plan = self.client.put(
            f"/api/user/workout-plans/{plan2['id']}",
            headers=self.headers,
            json={
                'name': 'Plan B v2',
                'today': '2026-12-14',
                'details': [
                    {
                        'id': plan2['details'][0]['id'],
                        'dayOrder': 1,
                        'title': 'Full Body v2',
                        'dayType': 'WORKOUT',
                        'exercises': [
                            {'exerciseId': ex2.id, 'exerciseOrder': 1, 'sets': 4, 'reps': '10', 'weightKg': 55.0}
                        ],
                    }
                ],
            },
        )
        self.assertEqual(res_upd_plan.status_code, 200)

        res_after_upd = self.client.get(
            '/api/user/workout/schedule?today=2026-12-14&startDate=2026-12-14&endDate=2026-12-16',
            headers=self.headers,
        )
        by_date_upd = {l['workoutDate']: l for l in res_after_upd.get_json()['logs']}
        self.assertEqual(by_date_upd['2026-12-15']['workoutName'], 'Custom Legs')
        self.assertEqual(by_date_upd['2026-12-16']['workoutName'], 'Full Body v2')

        # Delete active Plan B -> removes unfinished >= today, keeps COMPLETED, promotes Plan A
        res_del = self.client.delete(
            f"/api/user/workout-plans/{plan2['id']}?today=2026-12-14",
            headers=self.headers,
        )
        self.assertEqual(res_del.status_code, 200)
        self.assertEqual(res_del.get_json()['activePlanId'], plan1['id'])
        self.assertEqual(
            WorkoutLog.query.filter(
                WorkoutLog.user_id == self.user.id,
                WorkoutLog.workout_date >= date(2026, 12, 14),
                WorkoutLog.status != 'COMPLETED',
            ).count(),
            0,
        )
        self.assertEqual(
            WorkoutLog.query.filter_by(user_id=self.user.id, status='COMPLETED').count(),
            2,
        )

    def test_meals_crud(self):
        # POST meal
        res = self.client.post('/api/user/meals', headers=self.headers, json={
            'mealName': 'Protein Shake',
            'calories': 350.0,
            'protein': 40.0,
            'carbs': 30.0,
            'fat': 5.0
        })
        self.assertEqual(res.status_code, 201)
        meal_id = res.get_json()['log']['id']

        # GET meals
        res_get = self.client.get('/api/user/meals', headers=self.headers)
        self.assertEqual(res_get.status_code, 200)
        data = res_get.get_json()
        self.assertEqual(data['nutrition']['calories'], 350.0)
        self.assertNotIn('foodIntakeLogs', data)

        # DELETE meal
        res_del = self.client.delete(f'/api/user/meals/{meal_id}', headers=self.headers)
        self.assertEqual(res_del.status_code, 200)

    def test_dashboard_endpoint(self):
        # GET /api/user/me (consolidated dashboard payload)
        res = self.client.get('/api/user/me', headers=self.headers)
        self.assertEqual(res.status_code, 200)
        data = res.get_json()

        # Check that new models structure is present
        self.assertIn('profile', data)
        self.assertIn('metrics', data)
        self.assertIn('sleep', data)
        self.assertIn('steps', data)
        self.assertIn('movement', data)
        self.assertIn('workoutLogs', data)
        self.assertIn('nutrition', data)
        self.assertIn('weightHistory', data)

        # Verify ActivityLog is not present
        self.assertNotIn('activityDataDay', data)
        self.assertNotIn('activityDataWeek', data)

    def test_bootstrap_endpoint_and_workout_pagination(self):
        today = datetime.now(timezone.utc).date()
        ex = Exercise(
            slug='boot-bench-press',
            name='Bootstrap Bench Press',
            category='strength',
            mechanic='compound',
            primary_muscles=['chest'],
        )
        db.session.add(ex)
        db.session.add(BodyConditionLog(user_id=self.user.id, weight=76.0, height=176.0, date=today))
        db.session.add(StepLog(user_id=self.user.id, date=today, time_label='12PM', steps=4200, distance_km=3.15, time_walked_minutes=40))
        db.session.add(MealLog(user_id=self.user.id, meal_name='Lunch', calories=650.0, protein=45.0, carbs=70.0, fat=18.0))

        for offset_days in range(5):
            log_date = today - timedelta(days=offset_days)
            w = WorkoutLog(
                user_id=self.user.id,
                workout_date=log_date,
                workout_name=f'Session #{offset_days + 1}',
                duration_minutes=50,
                status='COMPLETED',
            )
            w.details.append(
                WorkoutLogDetail(
                    exercise=ex,
                    exercise_order=1,
                    sets=4,
                    reps='8',
                    weight_kg=80.0,
                )
            )
            db.session.add(w)
        db.session.commit()

        # Verify pagination on /api/user/workout
        page1_res = self.client.get('/api/user/workout?status=COMPLETED&limit=2&offset=0', headers=self.headers)
        self.assertEqual(page1_res.status_code, 200)
        page1 = page1_res.get_json()
        self.assertEqual(len(page1['workoutLogs']), 2)
        self.assertEqual(page1['total'], 5)
        self.assertTrue(page1['hasMore'])
        self.assertEqual(page1['nextOffset'], 2)

        page2_res = self.client.get('/api/user/workout?status=COMPLETED&limit=2&offset=2', headers=self.headers)
        self.assertEqual(page2_res.status_code, 200)
        page2 = page2_res.get_json()
        self.assertEqual(len(page2['workoutLogs']), 2)
        self.assertTrue(page2['hasMore'])
        self.assertEqual(page2['nextOffset'], 4)

        page3_res = self.client.get('/api/user/workout?status=COMPLETED&limit=2&offset=4', headers=self.headers)
        self.assertEqual(page3_res.status_code, 200)
        page3 = page3_res.get_json()
        self.assertEqual(len(page3['workoutLogs']), 1)
        self.assertFalse(page3['hasMore'])
        self.assertIsNone(page3['nextOffset'])

        # Verify single /api/user/bootstrap payload
        monday = today - timedelta(days=today.weekday())
        sunday = monday + timedelta(days=6)
        boot_res = self.client.get(
            f"/api/user/bootstrap?today={today.isoformat()}&startDate={monday.isoformat()}&endDate={sunday.isoformat()}&nutritionDays=7&completedLimit=3",
            headers=self.headers,
        )
        self.assertEqual(boot_res.status_code, 200)
        boot = boot_res.get_json()
        self.assertEqual(boot['today'], today.isoformat())
        self.assertGreater(boot['user']['movement']['estimatedCaloriesBurnt'], 0)
        self.assertEqual(sum(z['pct'] for z in boot['user']['movement']['hrZones']), 100)
        self.assertEqual(boot['nutrition']['summary']['calories'], 650.0)
        self.assertEqual(len(boot['nutrition']['weeklyHistory']), 7)
        self.assertEqual(boot['completedWorkouts']['total'], 5)
        self.assertEqual(len(boot['completedWorkouts']['workoutLogs']), 3)
        self.assertTrue(boot['completedWorkouts']['hasMore'])
        self.assertEqual(boot['completedWorkouts']['nextOffset'], 3)
        self.assertIn('workoutSchedule', boot)
        self.assertIn('workoutPlans', boot)

if __name__ == '__main__':
    unittest.main()
