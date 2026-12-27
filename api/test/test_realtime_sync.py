import json
import unittest
from flask import Flask
from models import db, User
from routes.auth import auth_bp
from routes.user import user_bp
from utils.auth_token_utils import generate_jwt_token
from utils.realtime_events import (
    MAX_HISTORY_PER_USER,
    MAX_SUBSCRIBER_QUEUE,
    publish_user_event,
    reset_realtime_broker,
    subscribe_user_events,
    unsubscribe_user_events,
)

try:
    from test.mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db
except ImportError:
    from mysql_test_helper import get_mysql_test_uri, setup_mysql_test_db, teardown_mysql_test_db


def parse_sse_frames(raw_text: str) -> list[dict]:
    """Tách luồng văn bản SSE thành danh sách các bản ghi sự kiện đã parse."""
    frames: list[dict] = []
    for raw_block in raw_text.replace('\r\n', '\n').split('\n\n'):
        block = raw_block.strip()
        if not block or block.startswith(':'):
            continue
        frame: dict = {'event': 'message', 'id': None, 'data': None}
        data_lines: list[str] = []
        has_field = False
        for line in block.split('\n'):
            if line.startswith(':'):
                continue
            if ':' in line:
                field, rest = line.split(':', 1)
                value = rest[1:] if rest.startswith(' ') else rest
            else:
                field, value = line, ''
            if field == 'event':
                frame['event'] = value
                has_field = True
            elif field == 'id':
                frame['id'] = value
                has_field = True
            elif field == 'data':
                data_lines.append(value)
                has_field = True
        if not has_field:
            continue
        if data_lines:
            joined = '\n'.join(data_lines)
            frame['data'] = json.loads(joined)
        frames.append(frame)
    return frames


class TestRealtimeEventBroker(unittest.TestCase):
    def setUp(self):
        reset_realtime_broker()

    def tearDown(self):
        reset_realtime_broker()

    def test_per_user_isolation_and_since_replay(self):
        ev1 = publish_user_event(1, 'nutrition', 'meal.created', date='2026-12-24', client_id='tab-a')
        ev2 = publish_user_event(1, 'profile', 'profile.updated', client_id='tab-a')
        publish_user_event(2, 'nutrition', 'meal.created', client_id='other-user')
        ev3 = publish_user_event(1, 'workout', 'workout.created', date='2026-12-24', client_id='tab-b')

        self.assertEqual([ev1['seq'], ev2['seq'], ev3['seq']], [1, 2, 3])

        q1, missed, current_seq = subscribe_user_events(1, since_seq=1)
        q2, missed_u2, seq_u2 = subscribe_user_events(2, since_seq=0)

        try:
            self.assertEqual(current_seq, 3)
            self.assertEqual([ev['seq'] for ev in missed], [2, 3])
            self.assertEqual([ev['domain'] for ev in missed], ['profile', 'workout'])
            self.assertEqual(seq_u2, 1)
            self.assertEqual(len(missed_u2), 1)

            live = publish_user_event(1, 'body', 'body.logged', client_id='phone-1')
            self.assertEqual(q1.get_nowait()['seq'], live['seq'])
            self.assertTrue(q2.empty())
        finally:
            unsubscribe_user_events(1, q1)
            unsubscribe_user_events(2, q2)

        publish_user_event(1, 'steps', 'steps.logged')
        self.assertTrue(q1.empty())

    def test_bounded_history_and_full_queue_non_blocking(self):
        for i in range(65):
            publish_user_event(10, 'nutrition', f'op.{i}')

        q10, missed, current_seq = subscribe_user_events(10, since_seq=0)
        try:
            self.assertEqual(current_seq, 65)
            self.assertEqual(len(missed), MAX_HISTORY_PER_USER)
            self.assertEqual(missed[0]['seq'], 16)
            self.assertEqual(missed[-1]['seq'], 65)
        finally:
            unsubscribe_user_events(10, q10)

        q20, _, _ = subscribe_user_events(20)
        try:
            for i in range(MAX_SUBSCRIBER_QUEUE + 10):
                publish_user_event(20, 'workout', f'ev.{i}')
            drained = []
            while not q20.empty():
                drained.append(q20.get_nowait()['seq'])
            self.assertEqual(len(drained), MAX_SUBSCRIBER_QUEUE)
            self.assertEqual(drained[-1], MAX_SUBSCRIBER_QUEUE + 10)
        finally:
            unsubscribe_user_events(20, q20)


class TestRealtimeEventsRoute(unittest.TestCase):
    def setUp(self):
        reset_realtime_broker()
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

        self.user = User(name='SSE Runner', email='sse@shwi.com', is_verified=True)
        self.user.set_password('Password123@')
        self.other = User(name='Other Runner', email='other@shwi.com', is_verified=True)
        self.other.set_password('Password123@')
        db.session.add_all([self.user, self.other])
        db.session.commit()

        self.token = generate_jwt_token(self.user.id)
        self.other_token = generate_jwt_token(self.other.id)
        self.client = self.app.test_client()

    def tearDown(self):
        teardown_mysql_test_db(db)
        self.ctx.pop()
        reset_realtime_broker()

    def test_events_requires_auth(self):
        res = self.client.get('/api/user/events?once=1')
        self.assertEqual(res.status_code, 401)

    def test_events_headers_and_replay_across_mutations(self):
        phone_headers = {
            'Authorization': f'Bearer {self.token}',
            'X-Shwi-Client-Id': 'cli-phone-1',
        }
        other_headers = {
            'Authorization': f'Bearer {self.other_token}',
            'X-Shwi-Client-Id': 'cli-other-9',
        }

        res_meal = self.client.post(
            '/api/user/meals',
            headers=phone_headers,
            json={'mealName': 'Pho Bo', 'mealType': 'lunch', 'calories': 480, 'protein': 30, 'carbs': 55, 'fat': 12},
        )
        self.assertEqual(res_meal.status_code, 201)
        meal_id = res_meal.get_json()['log']['id']

        res_profile = self.client.put(
            '/api/user/profile',
            headers=phone_headers,
            json={'name': 'SSE Runner Updated', 'targetCalories': 2300},
        )
        self.assertEqual(res_profile.status_code, 200)

        res_body = self.client.post(
            '/api/user/body-condition',
            headers=phone_headers,
            json={'weight': 72.5},
        )
        self.assertEqual(res_body.status_code, 200)

        res_workout = self.client.post(
            '/api/user/workout',
            headers=phone_headers,
            json={'workoutName': 'Upper Body', 'durationMinutes': 50, 'status': 'COMPLETED'},
        )
        self.assertEqual(res_workout.status_code, 201)

        res_steps = self.client.post(
            '/api/user/steps',
            headers=phone_headers,
            json={'steps': 3500},
        )
        self.assertEqual(res_steps.status_code, 201)

        res_sleep = self.client.post(
            '/api/user/sleep',
            headers=phone_headers,
            json={'durationMinutes': 460},
        )
        self.assertEqual(res_sleep.status_code, 201)

        res_meal_upd = self.client.put(
            f'/api/user/meals/{meal_id}',
            headers=phone_headers,
            json={'calories': 520},
        )
        self.assertEqual(res_meal_upd.status_code, 200)

        res_meal_del = self.client.delete(
            f'/api/user/meals/{meal_id}',
            headers=phone_headers,
        )
        self.assertEqual(res_meal_del.status_code, 200)

        # Sự kiện của user khác không được lọt vào luồng của user hiện tại
        self.client.post(
            '/api/user/meals',
            headers=other_headers,
            json={'mealName': 'Other Meal', 'calories': 200, 'protein': 10, 'carbs': 20, 'fat': 5},
        )

        res_sse = self.client.get(
            '/api/user/events?since=0&once=1',
            headers={'Authorization': f'Bearer {self.token}'},
        )
        self.assertEqual(res_sse.status_code, 200)
        self.assertIn('text/event-stream', res_sse.content_type)
        self.assertEqual(res_sse.headers.get('X-Accel-Buffering'), 'no')
        self.assertIn('no-cache', res_sse.headers.get('Cache-Control', ''))

        frames = parse_sse_frames(res_sse.get_data(as_text=True))
        self.assertGreaterEqual(len(frames), 9)
        self.assertEqual(frames[0]['event'], 'connected')
        self.assertEqual(frames[0]['data']['userId'], str(self.user.id))

        sync_frames = frames[1:]
        pairs = [(f['data']['domain'], f['data']['action']) for f in sync_frames]
        self.assertEqual(
            pairs,
            [
                ('nutrition', 'meal.created'),
                ('profile', 'profile.updated'),
                ('body', 'body.logged'),
                ('workout', 'workout.created'),
                ('steps', 'steps.logged'),
                ('sleep', 'sleep.logged'),
                ('nutrition', 'meal.updated'),
                ('nutrition', 'meal.deleted'),
            ],
        )
        seqs = [f['data']['seq'] for f in sync_frames]
        self.assertEqual(seqs, [1, 2, 3, 4, 5, 6, 7, 8])
        for f in sync_frames:
            self.assertEqual(f['event'], 'sync')
            self.assertEqual(f['data']['clientId'], 'cli-phone-1')

        # Kiểm tra Last-Event-ID chỉ phát lại các sự kiện mới hơn
        res_tail = self.client.get(
            '/api/user/events?once=1',
            headers={
                'Authorization': f'Bearer {self.token}',
                'Last-Event-ID': '6',
            },
        )
        tail_frames = [f for f in parse_sse_frames(res_tail.get_data(as_text=True)) if f['event'] == 'sync']
        self.assertEqual([f['data']['seq'] for f in tail_frames], [7, 8])
