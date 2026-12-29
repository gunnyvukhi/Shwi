from datetime import datetime, timezone
from flask import Blueprint, request, jsonify
from models import db, BodyConditionLog
from utils.auth_token_utils import token_required
from utils.datetime_utils import parse_date_str
from utils.input_validation import get_json_dict, parse_bounded_float
from utils.realtime_events import publish_user_event

body_bp = Blueprint('body', __name__)


@body_bp.route('/body-condition', methods=['GET', 'POST'])
@token_required
def get_body_condition(current_user):
    """Lấy hoặc lưu mới chỉ số thành phần cơ thể (cân nặng, chiều cao, mỡ, cơ, BMI).

    Input: current_user từ token; nếu là POST thì lấy các chỉ số cơ thể và date từ request JSON.
    Output: JSON chứa bodyCondition mới nhất hoặc vừa tạo (HTTP 200), hoặc lỗi 400.
    """
    if request.method == 'POST':
        data = get_json_dict(request)
        latest_log = current_user.latest_body_condition

        if 'weight' in data and data.get('weight') is not None:
            weight = parse_bounded_float(data.get('weight'), 20.0, 300.0)
            if weight is None:
                return jsonify({'error': 'weight must be a finite number between 20 and 300'}), 400
            weight = round(weight, 1)
        elif latest_log and latest_log.get('weight') is not None:
            weight = float(latest_log.get('weight'))
        else:
            return jsonify({'error': 'weight is required'}), 400

        raw_height = data.get('height')
        if 'height' in data and raw_height is not None and str(raw_height).strip() != '':
            height = parse_bounded_float(raw_height, 50.0, 260.0)
            if height is None:
                return jsonify({'error': 'height must be a finite number between 50 and 260'}), 400
            height = round(height, 1)
        elif 'height' in data:
            height = None
        else:
            height = latest_log.get('height') if latest_log else None

        raw_bf = data.get('body_fat') if 'body_fat' in data else data.get('bodyFat')
        if ('body_fat' in data or 'bodyFat' in data) and raw_bf is not None and str(raw_bf).strip() != '':
            body_fat = parse_bounded_float(raw_bf, 2.0, 70.0)
            if body_fat is None:
                return jsonify({'error': 'bodyFat must be between 2 and 70'}), 400
            body_fat = round(body_fat, 1)
        elif 'body_fat' in data or 'bodyFat' in data:
            body_fat = None
        else:
            body_fat = latest_log.get('bodyFat') if latest_log else None

        raw_mm = data.get('muscle_mass') if 'muscle_mass' in data else data.get('muscleMass')
        if ('muscle_mass' in data or 'muscleMass' in data) and raw_mm is not None and str(raw_mm).strip() != '':
            muscle_mass = parse_bounded_float(raw_mm, 10.0, 150.0)
            if muscle_mass is None:
                return jsonify({'error': 'muscleMass must be between 10 and 150'}), 400
            muscle_mass = round(muscle_mass, 1)
        elif 'muscle_mass' in data or 'muscleMass' in data:
            muscle_mass = None
        else:
            muscle_mass = latest_log.get('muscleMass') if latest_log else None

        raw_bmi = data.get('bmi')
        if 'bmi' in data and raw_bmi is not None and str(raw_bmi).strip() != '':
            bmi = parse_bounded_float(raw_bmi, 10.0, 100.0)
            if bmi is None:
                return jsonify({'error': 'bmi must be between 10 and 100'}), 400
            bmi = round(bmi, 1)
        elif 'bmi' in data:
            bmi = None
        elif latest_log and not height and 'height' not in data:
            bmi = latest_log.get('bmi')
        else:
            bmi = None

        raw_date = data.get('date')
        if raw_date is not None and str(raw_date).strip() != '':
            target_date = parse_date_str(raw_date)
            if target_date is None:
                return jsonify({'error': 'date must be in YYYY-MM-DD format'}), 400
        else:
            target_date = datetime.now(timezone.utc).date()

        new_log = BodyConditionLog(
            user_id=current_user.id,
            weight=weight,
            height=height,
            body_fat=body_fat,
            muscle_mass=muscle_mass,
            bmi=bmi,
            date=target_date,
        )

        db.session.add(new_log)
        db.session.commit()
        date_iso = new_log.date.isoformat() if new_log.date else None
        publish_user_event(current_user.id, 'body', 'body.logged', date=date_iso)

        return jsonify({
            'bodyCondition': new_log.to_dict(),
        }), 200

    return jsonify({
        'bodyCondition': current_user.latest_body_condition,
    }), 200


@body_bp.route('/body-condition/<int:log_id>', methods=['DELETE'])
@token_required
def delete_body_condition(current_user, log_id):
    """Xóa một bản ghi chỉ số cơ thể theo ID thuộc quyền sở hữu của user.

    Input: current_user từ token và log_id cần xóa từ URL.
    Output: JSON thông báo đã xóa (HTTP 200), hoặc lỗi 404 nếu không tìm thấy.
    """
    log = BodyConditionLog.query.filter_by(id=log_id, user_id=current_user.id).first()
    if not log:
        return jsonify({'error': 'Body condition log not found'}), 404

    deleted_date = log.date.isoformat() if log.date else None
    db.session.delete(log)
    db.session.commit()
    publish_user_event(current_user.id, 'body', 'body.deleted', date=deleted_date)
    return jsonify({'message': 'Body condition log deleted successfully'}), 200
