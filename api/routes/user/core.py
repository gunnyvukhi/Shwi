import queue
import time
from flask import Blueprint, Response, current_app, jsonify, request
from models import db
from utils.auth_token_utils import token_required
from utils.datetime_utils import resolve_today_date
from utils.realtime_events import (
    TooManySubscribersError,
    format_sse_event,
    subscribe_user_events,
    unsubscribe_user_events,
)
from .workout import (
    _get_user_plans_with_details,
    _materialize_schedule_range,
    _parse_schedule_range,
    _query_workout_logs_page,
)

core_bp = Blueprint('core', __name__)

@core_bp.route('/me', methods=['GET'])
@token_required
def get_me_data(current_user):
    """Trả về toàn bộ hồ sơ, chỉ số sức khỏe và nhật ký (không gồm dữ liệu nhạy cảm) của user đang đăng nhập.

    Input: current_user từ token xác thực (dùng cho GET /api/user/me).
    Output: JSON tổng hợp đầy đủ dữ liệu user kèm HTTP 200.
    """
    return jsonify(current_user.get_full_data()), 200


@core_bp.route('/bootstrap', methods=['GET'])
@token_required
def get_bootstrap_data(current_user):
    """Gom toàn bộ dữ liệu khởi tạo cho Dashboard, Workouts, Nutrition và Profile trong 1 HTTP request duy nhất.

    Input: current_user từ token; query params tùy chọn today, startDate, endDate, nutritionDays (1..30), completedLimit (1..200).
    Output: JSON gồm user, workoutSchedule, workoutPlans, completedWorkouts (kèm phân trang) và nutrition.
    """
    today_date = resolve_today_date(request.args.get('today'))
    start_date, end_date, range_err = _parse_schedule_range(
        request.args.get('startDate'),
        request.args.get('endDate'),
        today_date,
    )
    if range_err:
        return jsonify({'error': range_err}), 400

    nutrition_days = min(30, max(1, request.args.get('nutritionDays', 7, type=int) or 7))
    completed_limit = min(200, max(1, request.args.get('completedLimit', 50, type=int) or 50))

    full_user = current_user.get_full_data(target_date=today_date)
    active_plan, by_date = _materialize_schedule_range(
        current_user.id, start_date, end_date, today_date
    )
    plans = _get_user_plans_with_details(current_user.id)
    completed_page = _query_workout_logs_page(
        current_user.id,
        status='COMPLETED',
        limit=completed_limit,
        offset=0,
    )

    today_iso = today_date.isoformat()
    today_nutrition = full_user.get('nutrition')
    if not isinstance(today_nutrition, dict) or today_nutrition.get('date') != today_iso:
        today_nutrition = current_user.get_today_nutrition(
            today_date,
            latest_body=full_user.get('metrics'),
        )
    weekly_history = current_user.get_nutrition_history(end_date=today_date, days=nutrition_days)

    return jsonify({
        'today': today_iso,
        'user': full_user,
        'workoutSchedule': {
            'startDate': start_date.isoformat(),
            'endDate': end_date.isoformat(),
            'today': today_iso,
            'activePlanId': active_plan.id if active_plan else None,
            'activePlanActivatedAt': (
                active_plan.activated_at.isoformat()
                if active_plan and active_plan.activated_at
                else None
            ),
            'logs': [by_date[d].to_dict() for d in sorted(by_date.keys())],
        },
        'workoutPlans': {
            'activePlanId': active_plan.id if active_plan else None,
            'plans': [p.to_dict() for p in plans],
        },
        'completedWorkouts': completed_page,
        'nutrition': {
            'summary': today_nutrition,
            'weeklyHistory': weekly_history,
        },
    }), 200


@core_bp.route('/events', methods=['GET'])
@token_required
def stream_user_events(current_user):
    """Mở kết nối Server-Sent Events (SSE) phát thông báo thay đổi dữ liệu đa thiết bị theo thời gian thực.

    Input: `current_user` từ token Bearer; tham số tùy chọn `since` (hoặc header `Last-Event-ID`) và `once`.
    Output: Luồng `text/event-stream` phát sự kiện `connected`, `sync` và nhịp ping giữ kết nối.
    """
    raw_since = request.args.get('since')
    if raw_since is None:
        raw_since = request.headers.get('Last-Event-ID')

    since_seq = None
    if raw_since is not None and str(raw_since).strip() != '':
        try:
            since_seq = max(0, int(str(raw_since).strip()))
        except (ValueError, TypeError):
            since_seq = None

    once = (request.args.get('once') or '').strip().lower() in ('1', 'true', 'yes')
    heartbeat_seconds = float(current_app.config.get('SSE_HEARTBEAT_SECONDS', 20) or 20)
    heartbeat_seconds = max(0.5, heartbeat_seconds)
    max_stream_seconds = float(current_app.config.get('SSE_MAX_STREAM_SECONDS', 1800) or 1800)
    max_stream_seconds = max(5.0, max_stream_seconds)

    try:
        q, missed_events, current_seq = subscribe_user_events(current_user.id, since_seq=since_seq)
    except TooManySubscribersError:
        return jsonify({'error': 'Too many concurrent live sync connections'}), 429

    user_id = current_user.id
    # Trả kết nối SQLAlchemy về pool trước khi giữ HTTP stream SSE mở lâu dài
    db.session.remove()
    resync_required = since_seq is not None and since_seq > current_seq

    def generate():
        deadline = time.monotonic() + max_stream_seconds
        try:
            yield 'retry: 3000\n\n'
            yield format_sse_event(
                'connected',
                {
                    'userId': str(user_id),
                    'seq': current_seq,
                    'resyncRequired': resync_required,
                    'ts': int(time.time() * 1000),
                },
            )
            for ev in missed_events:
                yield format_sse_event('sync', ev, event_id=ev.get('seq'))

            if once:
                return

            while time.monotonic() < deadline:
                wait_s = min(heartbeat_seconds, max(0.5, deadline - time.monotonic()))
                try:
                    ev = q.get(timeout=wait_s)
                    yield format_sse_event('sync', ev, event_id=ev.get('seq'))
                except queue.Empty:
                    yield ': ping\n\n'
        except GeneratorExit:
            return
        finally:
            unsubscribe_user_events(user_id, q)

    response = Response(
        generate(),
        mimetype='text/event-stream',
        headers={
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no',
        },
    )
    response.call_on_close(lambda: unsubscribe_user_events(user_id, q))
    return response
