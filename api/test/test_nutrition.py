import unittest
from datetime import date, timedelta
from flask import Flask
from app import init_database
from models import db, User, BodyConditionLog
from utils.nutrition_utils import estimate_food_macros, search_foods
from routes.user import user_bp
from utils.auth_token_utils import generate_jwt_token

try:
    from test.mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db
except ImportError:
    from mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db


class TestNutritionFeature(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config['TESTING'] = True
        self.app.config['SQLALCHEMY_DATABASE_URI'] = get_mysql_test_uri()
        self.app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
        self.app.config['SECRET_KEY'] = 'test-secret-gym-key-32bytes-for-jwt-signing'
        db.init_app(self.app)
        self.app.register_blueprint(user_bp)

        self.ctx = self.app.app_context()
        self.ctx.push()
        setup_mysql_test_db(db, flask_app=self.app, init_fn=init_database)

        self.user = User(name='Nutrition Athlete', email='nutri@shwi.com', is_verified=True)
        self.user.set_password('Password123@')
        info = self.user.get_info()
        info.gender = 0
        info.yob = 2000
        info.fitness_goal = 0
        db.session.add(self.user)
        db.session.flush()
        db.session.add(BodyConditionLog(user_id=self.user.id, weight=75.0, height=176.0))
        db.session.commit()

        self.token = generate_jwt_token(self.user.id)
        self.headers = {'Authorization': f'Bearer {self.token}'}
        self.client = self.app.test_client()

    def tearDown(self):
        teardown_mysql_test_db(db)
        self.ctx.pop()

    def test_vietnamese_and_english_food_search(self):
        uc_ga = search_foods('uc ga', limit=5)
        self.assertGreater(len(uc_ga), 0)
        self.assertEqual(uc_ga[0]['id'], 'uc-ga-ap-chao')

        pho_bo = search_foods('pho bo', limit=5)
        self.assertGreater(len(pho_bo), 0)
        self.assertEqual(pho_bo[0]['id'], 'pho-bo-tai')

        com_tam = search_foods('com tam', limit=5)
        self.assertGreater(len(com_tam), 0)
        self.assertEqual(com_tam[0]['id'], 'com-tam-suon-bi-cha')

        salmon = search_foods('salmon', limit=5)
        self.assertGreater(len(salmon), 0)
        self.assertEqual(salmon[0]['id'], 'ca-hoi-ap-chao')

        whey = search_foods('whey', limit=5)
        self.assertGreater(len(whey), 0)
        self.assertEqual(whey[0]['id'], 'whey-protein')

    def test_estimator_quantities_combos_and_fallback(self):
        chicken = estimate_food_macros('200g ức gà')
        self.assertEqual(chicken['confidence'], 'catalog')
        self.assertEqual(chicken['calories'], 330.0)
        self.assertEqual(chicken['protein'], 62.0)

        eggs = estimate_food_macros('2 quả trứng luộc')
        self.assertEqual(eggs['confidence'], 'catalog')
        self.assertEqual(eggs['calories'], 156.0)
        self.assertEqual(eggs['protein'], 12.6)

        combo = estimate_food_macros('1 bát cơm trắng + 150g ức gà')
        self.assertEqual(combo['confidence'], 'catalog')
        self.assertEqual(len(combo['items']), 2)
        self.assertEqual(combo['calories'], 442.5)
        self.assertEqual(combo['protein'], 50.5)
        self.assertEqual(combo['carbs'], 42.5)

        unknown = estimate_food_macros('Món đặc sản vùng cao lạ lẫm')
        self.assertEqual(unknown['confidence'], 'estimated')
        self.assertGreater(unknown['calories'], 0)
        self.assertGreater(unknown['protein'], 0)

    def test_foods_and_estimate_endpoints(self):
        res_foods = self.client.get('/api/user/foods?q=pho%20bo&limit=5', headers=self.headers)
        self.assertEqual(res_foods.status_code, 200)
        payload = res_foods.get_json()
        self.assertGreaterEqual(payload['total'], 1)
        self.assertEqual(payload['foods'][0]['id'], 'pho-bo-tai')

        res_bad = self.client.post('/api/user/meals/estimate', headers=self.headers, json={'query': '   '})
        self.assertEqual(res_bad.status_code, 400)

        res_est = self.client.post('/api/user/meals/estimate', headers=self.headers, json={
            'query': '150g ức gà áp chảo',
        })
        self.assertEqual(res_est.status_code, 200)
        est = res_est.get_json()
        self.assertEqual(est['confidence'], 'catalog')
        self.assertAlmostEqual(est['calories'], 247.5, places=1)
        self.assertAlmostEqual(est['protein'], 46.5, places=1)

    def test_meal_crud_auto_estimate_and_date_history(self):
        target_day = date(2026, 12, 10)
        prev_day = target_day - timedelta(days=2)

        # Auto-estimate server-side when only food name is sent
        res_auto = self.client.post('/api/user/meals', headers=self.headers, json={
            'foodName': '200g ức gà',
            'mealType': 'lunch',
            'date': target_day.isoformat(),
            'timeEaten': '12:30',
        })
        self.assertEqual(res_auto.status_code, 201)
        auto_data = res_auto.get_json()
        self.assertEqual(auto_data['log']['dateEaten'], target_day.isoformat())
        self.assertEqual(auto_data['log']['mealType'], 'lunch')
        self.assertEqual(auto_data['log']['calories'], 330.0)
        self.assertEqual(auto_data['log']['protein'], 62.0)
        self.assertEqual(auto_data['todayNutrition']['calories'], 330.0)
        meal_id = auto_data['log']['id']

        # Log on an earlier date for 7-day trend verification
        res_prev = self.client.post('/api/user/meals', headers=self.headers, json={
            'mealName': 'Phở bò tái',
            'mealType': 'breakfast',
            'calories': 430,
            'protein': 26,
            'carbs': 56,
            'fat': 10.5,
            'date': prev_day.isoformat(),
            'timeEaten': '08:00',
        })
        self.assertEqual(res_prev.status_code, 201)

        # Update the first meal
        res_put = self.client.put(f'/api/user/meals/{meal_id}', headers=self.headers, json={
            'mealName': '250g Ức gà áp chảo',
            'calories': 412.5,
            'protein': 77.5,
            'carbs': 0.0,
            'fat': 9.0,
            'mealType': 'dinner',
            'servingDesc': '250g',
        })
        self.assertEqual(res_put.status_code, 200)
        upd = res_put.get_json()
        self.assertEqual(upd['log']['mealType'], 'dinner')
        self.assertEqual(upd['todayNutrition']['calories'], 412.5)

        # Query target_day and verify 7-day weeklyHistory
        res_get = self.client.get(f'/api/user/meals?date={target_day.isoformat()}&days=7', headers=self.headers)
        self.assertEqual(res_get.status_code, 200)
        get_data = res_get.get_json()
        self.assertEqual(get_data['nutrition']['calories'], 412.5)
        self.assertEqual(get_data['nutrition']['mealCount'], 1)
        self.assertIn('targets', get_data['nutrition'])
        self.assertEqual(len(get_data['weeklyHistory']), 7)

        history_by_date = {item['date']: item for item in get_data['weeklyHistory']}
        self.assertEqual(history_by_date[target_day.isoformat()]['calories'], 412.5)
        self.assertEqual(history_by_date[prev_day.isoformat()]['calories'], 430.0)

        # Delete meal and verify daily summary recalculates to 0
        res_del = self.client.delete(f'/api/user/meals/{meal_id}', headers=self.headers)
        self.assertEqual(res_del.status_code, 200)
        self.assertEqual(res_del.get_json()['todayNutrition']['calories'], 0.0)

    def test_custom_nutrition_targets_and_reset(self):
        res_set = self.client.put('/api/user/profile/target', headers=self.headers, json={
            'targetCalories': 2500,
            'targetProtein': 185,
            'targetCarbs': 275,
            'targetFat': 72,
        })
        self.assertEqual(res_set.status_code, 200)
        targets = res_set.get_json()['targets']
        self.assertTrue(targets['isCustom'])
        self.assertEqual(targets['calories'], 2500)
        self.assertEqual(targets['protein'], 185)

        res_reset = self.client.put('/api/user/profile/target', headers=self.headers, json={
            'resetNutritionTargets': True,
        })
        self.assertEqual(res_reset.status_code, 200)
        auto_targets = res_reset.get_json()['targets']
        self.assertFalse(auto_targets['isCustom'])
        self.assertGreaterEqual(auto_targets['calories'], 1200)


if __name__ == '__main__':
    unittest.main()
