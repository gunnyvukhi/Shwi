from datetime import datetime, timezone
from flask import Blueprint, request, jsonify
from models import db, SleepLog
from utils.auth_token_utils import token_required
from utils.datetime_utils import parse_iso_datetime
from utils.input_validation import (
    clamp_int,
    get_json_dict,
    parse_int_or_none,
    parse_positive_int,
)
from utils.realtime_events import publish_user_event

sleep_bp = Blueprint('sleep', __name__)


@sleep_bp.route('/sleep', methods=['GET', 'POST'])
@token_required
def handle_sleep(current_user):
    """Lấy danh sách nhật ký giấc ngủ (GET) hoặc lưu bản ghi giấc ngủ mới (POST).

    Input: current_user từ token; dữ liệu giấc ngủ từ request JSON (POST) hoặc limit từ URL (GET).
    Output: JSON bản ghi vừa tạo (HTTP 201) hoặc danh sách sleepLogs và todaySleep (HTTP 200), hoặc lỗi 400.
    """
    if request.method == 'POST':
        data = get_json_dict(request)
        duration = data.get('durationMinutes') or data.get('duration_minutes')
        dur_val, dur_err = parse_positive_int(
            duration, 'durationMinutes', require_truthy=True, max_value=1440
        )
        if dur_err:
            return jsonify({'error': dur_err}), 400

        raw_date = data.get('sleepDate') or data.get('sleep_date') or data.get('date')
        sleep_date = parse_iso_datetime(raw_date)

        log = SleepLog(
            user_id=current_user.id,
            duration_minutes=dur_val,
            sleep_latency_minutes=parse_int_or_none(
                data.get('sleepLatencyMinutes') if 'sleepLatencyMinutes' in data else data.get('sleep_latency_minutes'),
                min_value=0, max_value=1440,
            ),
            waso_minutes=parse_int_or_none(
                data.get('wasoMinutes') if 'wasoMinutes' in data else data.get('waso_minutes'),
                min_value=0, max_value=1440,
            ),
            deep_sleep_minutes=parse_int_or_none(
                data.get('deepSleepMinutes') if 'deepSleepMinutes' in data else data.get('deep_sleep_minutes'),
                min_value=0, max_value=1440,
            ),
            rem_sleep_minutes=parse_int_or_none(
                data.get('remSleepMinutes') if 'remSleepMinutes' in data else data.get('rem_sleep_minutes'),
                min_value=0, max_value=1440,
            ),
            light_sleep_minutes=parse_int_or_none(
                data.get('lightSleepMinutes') if 'lightSleepMinutes' in data else data.get('light_sleep_minutes'),
                min_value=0, max_value=1440,
            ),
            sleep_date=sleep_date or datetime.now(timezone.utc).replace(tzinfo=None),
        )
        db.session.add(log)
        db.session.commit()
        sleep_iso = log.sleep_date.date().isoformat() if log.sleep_date else None
        publish_user_event(current_user.id, 'sleep', 'sleep.logged', date=sleep_iso)
        return jsonify({'message': 'Sleep logged successfully', 'log': log.to_dict()}), 201

    limit = clamp_int(request.args.get('limit', 30, type=int), 30, 1, 200)
    logs = SleepLog.query.filter_by(user_id=current_user.id).order_by(
        SleepLog.sleep_date.desc(),
        SleepLog.id.desc(),
    ).limit(limit).all()

    return jsonify({
        'sleepLogs': [item.to_dict() for item in logs],
        'todaySleep': current_user.get_today_sleep_logs(),
    }), 200
