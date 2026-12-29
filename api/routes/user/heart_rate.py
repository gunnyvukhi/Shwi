from datetime import datetime, timezone
from flask import Blueprint, request, jsonify
import firebase_service
from utils.auth_token_utils import token_required
from utils.datetime_utils import parse_iso_datetime
from utils.input_validation import get_json_dict, parse_positive_int
from utils.realtime_events import publish_user_event

heart_rate_bp = Blueprint('heart_rate', __name__)


def _log_heart_rate(current_user, save_fn, response_key: str, message: str, allow_rhr_alias: bool = False):
    """Kiểm tra chỉ số nhịp tim gửi lên và lưu bản ghi lên Firebase RTDB.

    Input: current_user, hàm lưu Firebase, khóa JSON trả về, thông báo và cờ cho phép alias 'rhr'.
    Output: Phản hồi JSON kèm mã HTTP 201 nếu hợp lệ, hoặc lỗi HTTP 400.
    """
    data = get_json_dict(request)
    bpm = (data.get('bpm') or data.get('rhr')) if allow_rhr_alias else data.get('bpm')
    bpm_val, bpm_err = parse_positive_int(bpm, 'bpm', max_value=250)
    if bpm_err or bpm_val is None or bpm_val < 25:
        return jsonify({'error': bpm_err or 'bpm must be between 25 and 250'}), 400

    raw_rec = data.get('recordedAt') or data.get('recorded_at')
    recorded_at = parse_iso_datetime(raw_rec)

    log_data = save_fn(
        user_id=current_user.id,
        bpm=bpm_val,
        recorded_at=recorded_at or datetime.now(timezone.utc),
    )
    persisted = bool(log_data.pop('persisted', True)) if isinstance(log_data, dict) else False
    if not persisted:
        return jsonify({'error': 'Failed to persist heart rate telemetry'}), 503

    publish_user_event(
        current_user.id,
        'biometrics',
        'rhr.logged' if allow_rhr_alias else 'heart_rate.logged',
        data={'bpm': bpm_val},
    )
    return jsonify({
        'message': message,
        'log': log_data,
        response_key: log_data,
    }), 201


@heart_rate_bp.route('/heart-rate', methods=['POST'])
@token_required
def handle_heart_rate(current_user):
    """Ghi nhận nhịp tim tức thời của user lên Firebase RTDB."""
    return _log_heart_rate(
        current_user=current_user,
        save_fn=firebase_service.save_heart_rate,
        response_key='heartRate',
        message='Heart rate logged successfully',
    )


@heart_rate_bp.route('/resting-heart-rate', methods=['POST'])
@token_required
def handle_resting_heart_rate(current_user):
    """Ghi nhận nhịp tim khi nghỉ (RHR) của user lên Firebase RTDB."""
    return _log_heart_rate(
        current_user=current_user,
        save_fn=firebase_service.save_resting_heart_rate,
        response_key='restingHeartRate',
        message='Resting heart rate logged successfully',
        allow_rhr_alias=True,
    )
