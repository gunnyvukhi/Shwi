from datetime import datetime, timezone
from flask import Blueprint, request, jsonify
from sqlalchemy.exc import IntegrityError
from models import db, StepLog
from utils.auth_token_utils import token_required
from utils.datetime_utils import parse_date_str
from utils.health_metrics_utils import (
    estimate_steps_distance_km,
    estimate_steps_duration_minutes,
)
from utils.input_validation import (
    get_json_dict,
    parse_bounded_float,
    parse_bounded_int,
)
from utils.realtime_events import publish_user_event

steps_bp = Blueprint('steps', __name__)


@steps_bp.route('/steps', methods=['GET', 'POST'])
@token_required
def handle_steps(current_user):
    """Lấy thống kê số bước chân (GET) hoặc thêm mới/cập nhật số bước theo khung giờ trong ngày (POST).

    Input: current_user từ token; dữ liệu bước chân từ request JSON (POST) hoặc date từ URL (GET).
    Output: JSON bản ghi bước chân và tổng hợp trong ngày (HTTP 200/201), hoặc lỗi 400.
    """
    if request.method == 'POST':
        data = get_json_dict(request)
        raw_steps = data.get('steps')
        if raw_steps is None:
            return jsonify({'error': 'steps is required'}), 400

        steps_val = parse_bounded_int(raw_steps, 0, 200_000)
        if steps_val is None:
            return jsonify({'error': 'steps must be an integer between 0 and 200000'}), 400

        raw_date = data.get('date')
        target_date = parse_date_str(raw_date) or datetime.now(timezone.utc).date()

        time_label = data.get('timeLabel') or data.get('time_label')
        if not time_label or time_label not in StepLog.STANDARD_INTERVALS:
            now_hour = datetime.now(timezone.utc).hour
            time_label = StepLog.determine_time_label(now_hour)

        raw_dist = data.get('distanceKm') if 'distanceKm' in data else data.get('distance_km')
        if raw_dist is None:
            dist = estimate_steps_distance_km(steps_val)
        else:
            parsed_dist = parse_bounded_float(raw_dist, 0.0, 300.0)
            dist = round(parsed_dist, 2) if parsed_dist is not None else estimate_steps_distance_km(steps_val)

        raw_mins = data.get('timeWalkedMinutes') if 'timeWalkedMinutes' in data else data.get('time_walked_minutes')
        if raw_mins is None:
            walk_mins = estimate_steps_duration_minutes(steps_val)
        else:
            parsed_mins = parse_bounded_int(raw_mins, 0, 1440)
            walk_mins = parsed_mins if parsed_mins is not None else estimate_steps_duration_minutes(steps_val)

        existing_log = StepLog.query.filter_by(
            user_id=current_user.id,
            date=target_date,
            time_label=time_label,
        ).first()

        if existing_log:
            existing_log.steps = steps_val
            existing_log.distance_km = dist
            existing_log.time_walked_minutes = walk_mins
            log = existing_log
        else:
            log = StepLog(
                user_id=current_user.id,
                date=target_date,
                time_label=time_label,
                steps=steps_val,
                distance_km=dist,
                time_walked_minutes=walk_mins,
            )
            db.session.add(log)

        try:
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            log = StepLog.query.filter_by(
                user_id=current_user.id,
                date=target_date,
                time_label=time_label,
            ).first()
            if not log:
                return jsonify({'error': 'Could not save step log due to concurrent update'}), 409
            log.steps = steps_val
            log.distance_km = dist
            log.time_walked_minutes = walk_mins
            db.session.commit()
        publish_user_event(current_user.id, 'steps', 'steps.logged', date=target_date.isoformat())
        return jsonify({
            'message': 'Steps logged successfully',
            'log': log.to_dict(),
            'todayBreakdown': current_user.get_today_steps_breakdown(target_date),
        }), 201

    raw_target_date = request.args.get('date')
    parsed_target_date = parse_date_str(raw_target_date)

    today_breakdown = current_user.get_today_steps_breakdown(parsed_target_date)
    recent_logs = StepLog.query.filter_by(user_id=current_user.id).order_by(
        StepLog.date.desc(),
        StepLog.id.desc(),
    ).limit(30).all()

    return jsonify({
        'breakdown': today_breakdown,
        'stepLogs': [item.to_dict() for item in recent_logs],
    }), 200
