import io
import json
import os
import sys
import tempfile
import unittest
import pathlib
from datetime import date, datetime, timedelta, timezone
from unittest.mock import patch

from flask import Flask

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from app import MySQLConnectionError, create_app, register_cors, register_security_extensions
from config import _build_database_uri, _parse_cors_origins, _resolve_mysql_connection, _resolve_mysql_password
from models import Exercise, MealLog, User, WorkoutLog, db
from routes.auth import auth_bp
from routes.user import user_bp
from utils.auth_token_utils import generate_jwt_token
from utils.nutrition_utils import _heuristic_estimate
from utils.profile_utils import delete_from_cloudinary, detect_image_ext
from utils.rate_limit import reset_rate_limiter
from utils.realtime_events import (
    MAX_SUBSCRIBERS_PER_USER,
    TooManySubscribersError,
    reset_realtime_broker,
    subscribe_user_events,
    unsubscribe_user_events,
)

try:
    from test.mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db
except ImportError:
    from mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db


class TestSecurityHardening(unittest.TestCase):
    def setUp(self):
        self.flask_app = Flask(__name__)
        self.flask_app.config['TESTING'] = True
        self.flask_app.config['SQLALCHEMY_DATABASE_URI'] = get_mysql_test_uri()
        self.flask_app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
        self.flask_app.config['SECRET_KEY'] = 'test-security-secret-key-at-least-32-chars'
        self.flask_app.config['ENABLE_RATE_LIMIT_IN_TESTS'] = False
        self.flask_app.config['CORS_ALLOWED_ORIGINS'] = _parse_cors_origins(
            'http://localhost:5173,http://127.0.0.1:5173',
            'DEV',
        )
        register_cors(self.flask_app)
        register_security_extensions(self.flask_app)
        db.init_app(self.flask_app)
        self.flask_app.register_blueprint(auth_bp)
        self.flask_app.register_blueprint(user_bp)

        self.otp_patcher = patch('routes.auth.send_otp_email', return_value=True)
        self.otp_patcher.start()

        self.ctx = self.flask_app.app_context()
        self.ctx.push()
        setup_mysql_test_db(db)
        reset_rate_limiter()
        self.client = self.flask_app.test_client()

    def tearDown(self):
        self.otp_patcher.stop()
        self.flask_app.config['ENABLE_RATE_LIMIT_IN_TESTS'] = False
        reset_rate_limiter()
        teardown_mysql_test_db(db)
        self.ctx.pop()

    def _create_user(self, email='sec@shwi.com', verified=True, **kwargs):
        user = User(
            name=kwargs.pop('name', 'Sec User'),
            email=email,
            is_verified=verified,
            **kwargs,
        )
        user.set_password('Password123@')
        db.session.add(user)
        db.session.commit()
        return user

    # 1. Verify email OTP blocks already-verified accounts (no JWT bypass)
    def test_verify_email_otp_blocks_verified_user(self):
        self._create_user(
            email='verified@shwi.com',
            verified=True,
            otp_code='123456',
            otp_purpose='email_verification',
            otp_expiry=datetime.now(timezone.utc) + timedelta(minutes=10),
        )
        res = self.client.post(
            '/api/auth/verify-email-otp',
            json={'email': 'verified@shwi.com', 'otp': '123456'},
        )
        self.assertEqual(res.status_code, 400)
        self.assertNotIn('token', res.get_json())

    # 2. Fail-closed otp_expiry=None + 5-attempt lockout clears DB OTP
    def test_otp_expiry_none_fails_closed_and_5_failures_lockout(self):
        self._create_user(
            email='noexp@shwi.com',
            verified=False,
            otp_code='654321',
            otp_purpose='email_verification',
            otp_expiry=None,
        )
        res_none = self.client.post(
            '/api/auth/verify-email-otp',
            json={'email': 'noexp@shwi.com', 'otp': '654321'},
        )
        self.assertEqual(res_none.status_code, 400)

        user2 = self._create_user(
            email='lock@shwi.com',
            verified=False,
            otp_code='222222',
            otp_purpose='email_verification',
            otp_expiry=datetime.now(timezone.utc) + timedelta(minutes=10),
        )
        for _ in range(4):
            r = self.client.post(
                '/api/auth/verify-email-otp',
                json={'email': 'lock@shwi.com', 'otp': '000000'},
            )
            self.assertEqual(r.status_code, 400)

        r5 = self.client.post(
            '/api/auth/verify-email-otp',
            json={'email': 'lock@shwi.com', 'otp': '000000'},
        )
        self.assertIn(r5.status_code, (400, 429))

        db.session.refresh(user2)
        self.assertIsNone(user2.otp_code)

        r6 = self.client.post(
            '/api/auth/verify-email-otp',
            json={'email': 'lock@shwi.com', 'otp': '222222'},
        )
        self.assertIn(r6.status_code, (400, 429))

    # 3. reset-password-otp requires email + increments token_version
    def test_reset_password_otp_requires_email_and_revokes_tokens(self):
        user = self._create_user(
            email='reset@shwi.com',
            verified=True,
            otp_code='777888',
            otp_purpose='password_reset',
            otp_expiry=datetime.now(timezone.utc) + timedelta(minutes=10),
        )
        old_token = generate_jwt_token(user.id, user.token_version or 0)

        r_no_email = self.client.post(
            '/api/auth/reset-password-otp',
            json={'otp': '777888', 'newPassword': 'NewPassword123@'},
        )
        self.assertEqual(r_no_email.status_code, 400)

        r_ok = self.client.post(
            '/api/auth/reset-password-otp',
            json={'email': 'reset@shwi.com', 'otp': '777888', 'newPassword': 'NewPassword123@'},
        )
        self.assertEqual(r_ok.status_code, 200)

        r_me_old = self.client.get('/api/user/me', headers={'Authorization': f'Bearer {old_token}'})
        self.assertEqual(r_me_old.status_code, 401)

    # 4. change-password increments token_version & returns fresh working token
    def test_change_password_revokes_old_token_and_returns_new_token(self):
        user = self._create_user(email='chg@shwi.com', verified=True)
        old_token = generate_jwt_token(user.id, user.token_version or 0)

        r_chg = self.client.post(
            '/api/auth/change-password',
            headers={'Authorization': f'Bearer {old_token}'},
            json={'currentPassword': 'Password123@', 'newPassword': 'BetterPassword123@'},
        )
        self.assertEqual(r_chg.status_code, 200)
        new_token = r_chg.get_json().get('token')
        self.assertTrue(new_token)
        self.assertNotEqual(new_token, old_token)

        r_old = self.client.get('/api/user/me', headers={'Authorization': f'Bearer {old_token}'})
        self.assertEqual(r_old.status_code, 401)

        r_new = self.client.get('/api/user/me', headers={'Authorization': f'Bearer {new_token}'})
        self.assertEqual(r_new.status_code, 200)

    # 5. resend-otp purpose whitelist + anti-enumeration generic response
    def test_resend_otp_purpose_whitelist_and_anti_enumeration(self):
        r_bad = self.client.post(
            '/api/auth/resend-otp',
            json={'email': 'ghost@shwi.com', 'purpose': 'admin_escalation'},
        )
        self.assertEqual(r_bad.status_code, 400)

        r_ghost = self.client.post(
            '/api/auth/resend-otp',
            json={'email': 'ghost@shwi.com', 'purpose': 'password_reset'},
        )
        self.assertEqual(r_ghost.status_code, 200)

    # 6. Social auth fail-closed & verified-token enforcement
    def test_social_auth_hardening(self):
        self.flask_app.config['GOOGLE_CLIENT_ID'] = ''
        self.flask_app.config['APPLE_CLIENT_ID'] = ''
        r_g503 = self.client.post('/api/auth/google', json={'email': 'spoof@shwi.com'})
        self.assertEqual(r_g503.status_code, 503)
        r_a503 = self.client.post('/api/auth/apple', json={'email': 'spoof@shwi.com'})
        self.assertEqual(r_a503.status_code, 503)

        self.flask_app.config['GOOGLE_CLIENT_ID'] = 'test-client-id.apps.googleusercontent.com'
        r_g400 = self.client.post('/api/auth/google', json={'email': 'spoof@shwi.com', 'googleId': '12345'})
        self.assertEqual(r_g400.status_code, 400)

        with patch('routes.auth.google_id_token.verify_oauth2_token', return_value={
            'sub': 'g-sub-1',
            'email': 'guser@shwi.com',
            'email_verified': False,
            'name': 'G User',
        }):
            r_unv = self.client.post('/api/auth/google', json={'idToken': 'fake-id-token'})
            self.assertEqual(r_unv.status_code, 401)

        with patch('routes.auth.google_id_token.verify_oauth2_token', return_value={
            'sub': 'g-sub-2',
            'email': 'guser2@shwi.com',
            'email_verified': True,
            'name': 'G User 2',
        }):
            r_ok = self.client.post('/api/auth/google', json={'idToken': 'valid-id-token'})
            self.assertEqual(r_ok.status_code, 200)
            self.assertTrue(r_ok.get_json().get('token'))

    # 7. Rate limit returns 429 + Retry-After when enabled
    def test_rate_limit_enforced_with_retry_after(self):
        self.flask_app.config['ENABLE_RATE_LIMIT_IN_TESTS'] = True
        reset_rate_limiter()
        hit_429 = False
        for _ in range(25):
            r = self.client.post('/api/auth/login', json={'email': 'nobody@shwi.com', 'password': 'x'})
            if r.status_code == 429:
                hit_429 = True
                self.assertIn('Retry-After', r.headers)
                break
        self.assertTrue(hit_429)

    # 8. Upload magic-byte inspection rejects fake SVG/HTML PNGs
    def test_upload_magic_bytes_rejects_svg_disguised_as_png(self):
        user = self._create_user(email='up@shwi.com', verified=True)
        token = generate_jwt_token(user.id, user.token_version or 0)

        self.assertIsNone(detect_image_ext(b'<svg xmlns="http://www.w3.org/2000/svg"></svg>'))
        self.assertIsNone(detect_image_ext(b'<!DOCTYPE html><script>alert(1)</script>'))
        self.assertEqual(detect_image_ext(b'\x89PNG\r\n\x1a\n' + b'\x00' * 32), '.png')

        fake_svg = io.BytesIO(b'<svg onload="alert(1)"></svg>')
        r = self.client.post(
            '/api/user/upload-media',
            headers={'Authorization': f'Bearer {token}'},
            data={'type': 'avatar', 'file': (fake_svg, 'evil.png', 'image/png')},
            content_type='multipart/form-data',
        )
        self.assertEqual(r.status_code, 400)

    # 9. Cross-user Cloudinary asset deletion IDOR protection
    def test_cloudinary_delete_enforces_owner_prefix(self):
        with patch('utils.profile_utils.cloudinary.uploader.destroy', return_value={'result': 'ok'}) as mock_destroy:
            other_res = delete_from_cloudinary(
                'https://res.cloudinary.com/demo/image/upload/v1/shwi/avatars/u999/avatar.jpg',
                'demo',
                'key',
                'secret',
                allowed_folder_prefix='shwi/avatars/u1',
            )
            self.assertFalse(other_res)
            mock_destroy.assert_not_called()

            own_res = delete_from_cloudinary(
                'https://res.cloudinary.com/demo/image/upload/v1/shwi/avatars/u1/avatar.jpg',
                'demo',
                'key',
                'secret',
                allowed_folder_prefix='shwi/avatars/u1',
            )
            self.assertTrue(own_res)
            mock_destroy.assert_called_once()

    # 10. Input validation: NaN/negative weight, huge limits clamped, non-dict JSON rejected
    def test_input_validation_bounds_and_non_dict_json(self):
        user = self._create_user(email='bounds@shwi.com', verified=True)
        token = generate_jwt_token(user.id, user.token_version or 0)
        headers = {'Authorization': f'Bearer {token}'}

        r_list = self.client.post('/api/user/body-condition', headers=headers, json=[1, 2, 3])
        self.assertEqual(r_list.status_code, 400)

        r_nan = self.client.post('/api/user/body-condition', headers=headers, json={'weight': 'NaN'})
        self.assertEqual(r_nan.status_code, 400)

        r_neg = self.client.post('/api/user/body-condition', headers=headers, json={'weight': -10})
        self.assertEqual(r_neg.status_code, 400)

        r_limit = self.client.get('/api/user/workout?limit=999999', headers=headers)
        self.assertEqual(r_limit.status_code, 200)
        self.assertLessEqual(r_limit.get_json().get('limit', 0), 200)

    # 11. SSE subscriber cap raises TooManySubscribersError -> HTTP 429 on /api/user/events
    def test_sse_subscriber_limit_returns_429(self):
        user = self._create_user(email='sse@shwi.com', verified=True)
        token = generate_jwt_token(user.id, user.token_version or 0)

        qs = []
        try:
            for _ in range(MAX_SUBSCRIBERS_PER_USER):
                q, _, _ = subscribe_user_events(user.id)
                qs.append(q)
            with self.assertRaises(TooManySubscribersError):
                subscribe_user_events(user.id)

            r = self.client.get('/api/user/events', headers={'Authorization': f'Bearer {token}'})
            self.assertEqual(r.status_code, 429)
        finally:
            for q in qs:
                unsubscribe_user_events(user.id, q)

    # 12. Security response headers & JSON 404 handler
    def test_security_headers_and_json_404(self):
        user = self._create_user(email='hdr@shwi.com', verified=True)
        token = generate_jwt_token(user.id, user.token_version or 0)

        r_me = self.client.get('/api/user/me', headers={'Authorization': f'Bearer {token}'})
        self.assertEqual(r_me.status_code, 200)
        self.assertEqual(r_me.headers.get('X-Content-Type-Options'), 'nosniff')
        self.assertEqual(r_me.headers.get('X-Frame-Options'), 'DENY')
        self.assertIn('Referrer-Policy', r_me.headers)
        self.assertIn('Permissions-Policy', r_me.headers)
        self.assertIn('no-store', r_me.headers.get('Cache-Control', ''))

        r_404 = self.client.get('/api/does-not-exist')
        self.assertEqual(r_404.status_code, 404)
        self.assertEqual(r_404.get_json(), {'error': 'Resource not found'})
        self.assertEqual(r_404.headers.get('X-Content-Type-Options'), 'nosniff')
        self.assertEqual(r_404.headers.get('X-Frame-Options'), 'DENY')

    # 13. Startup aborts without fallback when MySQL is unreachable
    def test_create_app_aborts_when_mysql_unreachable(self):
        api_dir = pathlib.Path(__file__).resolve().parents[1]
        with patch('app.ensure_mysql_db_exists', return_value=False):
            with self.assertRaises(MySQLConnectionError):
                create_app()
        self.assertEqual(list(api_dir.glob('*.db')), [])

    # 14. Config rejects non-MySQL DATABASE_URL overrides
    def test_config_rejects_non_mysql_database_url(self):
        with patch.dict(os.environ, {'DATABASE_URL': 'postgresql://localhost/other'}, clear=False):
            with self.assertRaises(RuntimeError):
                _build_database_uri('localhost', 3306, 'root', '', 'shwi_db')

        with patch.dict(os.environ, {'DATABASE_URL': 'mysql://u:p@localhost:3306/shwi_db'}, clear=False):
            uri = _build_database_uri('localhost', 3306, 'root', '', 'shwi_db')
            self.assertEqual(uri, 'mysql+pymysql://u:p@localhost:3306/shwi_db')

    # 15. Config reads MYSQL_PASSWORD_FILE and syncs MYSQL_* fields from DATABASE_URL
    def test_config_mysql_password_file_and_database_url_sync(self):
        fd, secret_path = tempfile.mkstemp(prefix='shwi_secret_')
        try:
            with os.fdopen(fd, 'w', encoding='utf-8') as f:
                f.write('secret_from_file_2026\r\n')
            with patch.dict(os.environ, {'MYSQL_PASSWORD_FILE': secret_path, 'MYSQL_PASSWORD': 'ignored'}, clear=False):
                self.assertEqual(_resolve_mysql_password(), 'secret_from_file_2026')
        finally:
            os.unlink(secret_path)

        with patch.dict(os.environ, {'DATABASE_URL': 'mysql://tester:p%40ss@dbhost:3307/custom_db'}, clear=False):
            uri, host, port, user, password, db_name = _resolve_mysql_connection(
                'localhost', 3306, 'root', '', 'shwi_db'
            )
            self.assertEqual(uri, 'mysql+pymysql://tester:p%40ss@dbhost:3307/custom_db')
            self.assertEqual((host, port, user, password, db_name), ('dbhost', 3307, 'tester', 'p@ss', 'custom_db'))

    # 16. Half-open meal date range includes 23:59:59 and excludes next day 00:00:00
    def test_meal_date_range_excludes_next_day_midnight(self):
        user = self._create_user(email='mealrange@shwi.com', verified=True)
        m_same_day = MealLog(
            user_id=user.id,
            meal_name='Late Dinner',
            calories=450.0,
            datetime_eaten=datetime(2026, 12, 27, 23, 59, 59),
        )
        m_next_midnight = MealLog(
            user_id=user.id,
            meal_name='Next Midnight Snack',
            calories=300.0,
            datetime_eaten=datetime(2026, 12, 28, 0, 0, 0),
        )
        db.session.add_all([m_same_day, m_next_midnight])
        db.session.commit()

        nutrition = user.get_today_nutrition(date(2026, 12, 27))
        self.assertEqual(nutrition['mealCount'], 1)
        self.assertEqual(nutrition['calories'], 450.0)
        self.assertEqual([m['mealName'] for m in nutrition['meals']], ['Late Dinner'])

    # 17. CORS preflight allows http://localhost in DEV and rejects untrusted origins
    def test_cors_preflight_allows_localhost_and_blocks_untrusted_origin(self):
        dev_origins = _parse_cors_origins('http://localhost:5173', 'DEV')
        self.assertIn('http://localhost', dev_origins)
        self.assertIn('http://localhost:5173', dev_origins)

        prod_origins = _parse_cors_origins('https://shwi.app', 'PROD')
        self.assertEqual(prod_origins, ['https://shwi.app'])

        for path in ('/api/user/profile', '/api/user/workout'):
            r_ok = self.client.options(
                path,
                headers={
                    'Origin': 'http://localhost',
                    'Access-Control-Request-Method': 'GET',
                    'Access-Control-Request-Headers': 'authorization, x-shwi-client-id',
                },
            )
            self.assertEqual(r_ok.status_code, 200)
            self.assertEqual(r_ok.headers.get('Access-Control-Allow-Origin'), 'http://localhost')

        r_blocked = self.client.options(
            '/api/user/profile',
            headers={
                'Origin': 'https://evil.example.com',
                'Access-Control-Request-Method': 'GET',
            },
        )
        self.assertIsNone(r_blocked.headers.get('Access-Control-Allow-Origin'))

    # 18. Updating profile when height is None must not raise TypeError
    def test_profile_update_with_null_height_no_crash(self):
        user = self._create_user(email='nullheight@shwi.com')
        headers = {'Authorization': f'Bearer {generate_jwt_token(user.id)}'}
        res = self.client.put(
            '/api/user/profile',
            headers=headers,
            json={'name': 'No Height', 'weight': 68.5},
        )
        self.assertEqual(res.status_code, 200)
        payload = res.get_json()
        self.assertEqual(payload['fullUser']['metrics']['weight'], 68.5)
        self.assertIsNone(payload['fullUser']['metrics']['height'])
        self.assertIsNone(payload['fullUser']['metrics']['bmi'])

    # 19. Strict VARCHAR/FLOAT bounds, plan validation, and workout status invariants
    def test_mysql_strict_bounds_reps_notes_meal_quantities_and_workout_invariants(self):
        user = self._create_user(email='bounds@shwi.com')
        headers = {'Authorization': f'Bearer {generate_jwt_token(user.id)}'}

        res_meal = self.client.post(
            '/api/user/meals',
            headers=headers,
            json={'mealName': '999999999g chicken breast', 'mealType': 'lunch'},
        )
        self.assertEqual(res_meal.status_code, 201)
        meal_cal = res_meal.get_json()['log']['calories']
        self.assertGreater(meal_cal, 0)
        self.assertLessEqual(meal_cal, 100000)

        ex = Exercise(slug='sec-bench-press', name='Bench Press', category='strength')
        db.session.add(ex)
        db.session.commit()

        long_reps = '12-15 super slow controlled eccentric'
        long_note = 'n' * 500
        res_plan = self.client.post(
            '/api/user/workout-plans',
            headers=headers,
            json={
                'name': 'Bounded Plan',
                'details': [
                    {
                        'dayOrder': 1,
                        'title': 'Push',
                        'dayType': 'WORKOUT',
                        'exercises': [
                            {
                                'exerciseId': ex.id,
                                'exerciseOrder': 1,
                                'sets': 3,
                                'reps': long_reps,
                                'weightKg': 60.0,
                                'note': long_note,
                            }
                        ],
                    }
                ],
            },
        )
        self.assertEqual(res_plan.status_code, 201)
        plan = res_plan.get_json()['plan']
        saved_ex = plan['details'][0]['exercises'][0]
        self.assertLessEqual(len(saved_ex['reps']), 20)
        self.assertLessEqual(len(saved_ex.get('note') or ''), 200)

        res_bad_plan = self.client.put(
            f"/api/user/workout-plans/{plan['id']}",
            headers=headers,
            json={'name': '', 'details': []},
        )
        self.assertEqual(res_bad_plan.status_code, 400)

        res_log = self.client.put(
            '/api/user/workout/by-date/2026-12-20',
            headers=headers,
            json={
                'status': 'PLANNED',
                'workoutName': 'Planned Session',
                'durationMinutes': 45,
                'details': [
                    {'exerciseId': ex.id, 'exerciseOrder': 1, 'sets': 3, 'reps': '10', 'weightKg': 50.0}
                ],
            },
        )
        self.assertEqual(res_log.status_code, 200)
        log_id = res_log.get_json()['log']['id']

        res_rest = self.client.put(
            f'/api/user/workout/{log_id}',
            headers=headers,
            json={'status': 'REST', 'durationMinutes': 30},
        )
        self.assertEqual(res_rest.status_code, 200)
        rest_log = res_rest.get_json()['log']
        self.assertEqual(rest_log['status'], 'REST')
        self.assertEqual(rest_log['durationMinutes'], 0)
        self.assertEqual(rest_log['details'], [])

        res_bad_comp = self.client.put(
            f'/api/user/workout/{log_id}',
            headers=headers,
            json={'status': 'COMPLETED', 'durationMinutes': 0},
        )
        self.assertEqual(res_bad_comp.status_code, 400)

    # 20. Heuristic food matcher uses whole-token single words and substring multi-word phrases
    def test_heuristic_food_estimate_whole_word_matching(self):
        choco = _heuristic_estimate('chocolate')
        self.assertNotIn(choco['calories'], (160.0, 210.0, 340.0))

        fish = _heuristic_estimate('ca hoi')
        self.assertEqual(fish['calories'], 160.0)

        boba = _heuristic_estimate('tra sua tran chau')
        self.assertEqual(boba['calories'], 340.0)

    # 21. BodyConditionLog.to_dict includes id, allows height clear, and SSE signals resyncRequired
    def test_body_condition_to_dict_includes_id_and_sse_resync_required(self):
        user = self._create_user(email='sseresync@shwi.com')
        headers = {'Authorization': f'Bearer {generate_jwt_token(user.id)}'}

        res_body = self.client.post(
            '/api/user/body-condition',
            headers=headers,
            json={'weight': 71.5, 'height': 175.0},
        )
        self.assertEqual(res_body.status_code, 200)
        bc = res_body.get_json()['bodyCondition']
        self.assertIsInstance(bc.get('id'), int)

        res_clear = self.client.post(
            '/api/user/body-condition',
            headers=headers,
            json={'weight': 71.0, 'height': ''},
        )
        self.assertEqual(res_clear.status_code, 200)
        cleared_bc = res_clear.get_json()['bodyCondition']
        self.assertIsNone(cleared_bc['height'])
        self.assertIsNone(cleared_bc['bmi'])

        reset_realtime_broker()
        res_sse = self.client.get('/api/user/events?since=9999&once=1', headers=headers)
        self.assertEqual(res_sse.status_code, 200)
        connected_data = None
        for block in res_sse.get_data(as_text=True).replace('\r\n', '\n').split('\n\n'):
            if 'event: connected' in block:
                for line in block.split('\n'):
                    if line.startswith('data:'):
                        connected_data = json.loads(line.split(':', 1)[1].strip())
                        break
        self.assertIsNotNone(connected_data)
        self.assertTrue(connected_data['resyncRequired'])
        self.assertEqual(connected_data['seq'], 0)


if __name__ == '__main__':
    unittest.main()
