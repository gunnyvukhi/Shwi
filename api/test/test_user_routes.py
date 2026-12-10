import unittest
from flask import Flask
from models import (
    db, User, BodyConditionLog, Exercise, WorkoutPlan,
    WorkoutPlanDetail, WorkoutPlanDetailEx, WorkoutLog, WorkoutLogDetail, MealLog
)
from routes.user import user_bp
from utils import generate_jwt_token

class TestUserRoutes(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config['TESTING'] = True
        self.app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///:memory:'
        self.app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
        self.app.config['SECRET_KEY'] = 'test-secret-gym-key-32bytes-for-jwt-signing'
        db.init_app(self.app)
        self.app.register_blueprint(user_bp)

        self.ctx = self.app.app_context()
        self.ctx.push()
        db.create_all()

        # Create primary test user
        self.user = User(name='Test Runner', email='runner@shwi.com', is_verified=True)
        self.user.set_password('Password123@')
        db.session.add(self.user)
        db.session.commit()

        self.token = generate_jwt_token(self.user.id)
        self.headers = {'Authorization': f'Bearer {self.token}'}
        self.client = self.app.test_client()

    def tearDown(self):
        db.session.remove()
        db.drop_all()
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

    def test_body_condition_crud(self):
        # POST body condition
        res = self.client.post('/api/user/body-condition', headers=self.headers, json={
            'weight': 78.5,
            'height': 178.0,
            'bodyFat': 16.0,
            'muscleMass': 60.5
        })
        self.assertEqual(res.status_code, 201)
        data = res.get_json()
        self.assertEqual(data['log']['weight'], 78.5)
        self.assertIsNotNone(data['log']['bmi'])

        # GET body conditions
        res_get = self.client.get('/api/user/body-condition', headers=self.headers)
        self.assertEqual(res_get.status_code, 200)
        get_data = res_get.get_json()
        self.assertGreater(len(get_data['bodyConditionLogs']), 0)

        # DELETE body condition
        log = BodyConditionLog.query.filter_by(user_id=self.user.id).first()
        assert log is not None
        res_del = self.client.delete(f'/api/user/body-condition/{log.id}', headers=self.headers)
        self.assertEqual(res_del.status_code, 200)

    def test_heart_rate_endpoints(self):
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

    def test_meals_and_food_intake_alias(self):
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

        # Test compatibility alias /food-intake
        res_alias = self.client.get('/api/user/food-intake', headers=self.headers)
        self.assertEqual(res_alias.status_code, 200)

        # DELETE meal
        res_del = self.client.delete(f'/api/user/meals/{meal_id}', headers=self.headers)
        self.assertEqual(res_del.status_code, 200)

    def test_dashboard_endpoint(self):
        # GET dashboard
        res = self.client.get('/api/user/dashboard', headers=self.headers)
        self.assertEqual(res.status_code, 200)
        data = res.get_json()

        # Check that new models structure is present
        self.assertIn('profile', data)
        self.assertIn('metrics', data)
        self.assertIn('sleep', data)
        self.assertIn('steps', data)
        self.assertIn('workoutLogs', data)
        self.assertIn('nutrition', data)
        self.assertIn('weightHistory', data)

        # Verify ActivityLog is not present
        self.assertNotIn('activityDataDay', data)
        self.assertNotIn('activityDataWeek', data)

        # GET dashbroad alias
        res_broad = self.client.get('/api/user/dashbroad', headers=self.headers)
        self.assertEqual(res_broad.status_code, 200)
        self.assertIn('profile', res_broad.get_json())

if __name__ == '__main__':
    unittest.main()
