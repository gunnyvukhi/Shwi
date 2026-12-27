from datetime import datetime, timezone
from flask import Blueprint, request, jsonify, current_app
from models import db, BodyConditionLog
import firebase_service
from utils.auth_token_utils import token_required
from utils.datetime_utils import parse_date_str
from utils.input_validation import (
    get_json_dict,
    parse_bounded_float,
    parse_bounded_int,
)
from utils.profile_utils import (
    INVALID_FITNESS_GOAL,
    INVALID_GENDER,
    MAX_MEDIA_BYTES,
    decode_base64_image_payload,
    delete_from_cloudinary,
    detect_image_ext,
    extract_cloudinary_public_id,
    parse_fitness_goal,
    parse_gender_value,
    upload_to_cloudinary,
)
from utils.realtime_events import publish_user_event

profile_bp = Blueprint('profile', __name__)


def _apply_nutrition_targets(info, data: dict) -> None:
    """Cập nhật hoặc đặt lại các mục tiêu calo và macro trên đối tượng UserInfo một cách an toàn.

    Input: info (UserInfo) và data (dict dữ liệu request JSON).
    Output: Không trả về; cập nhật trực tiếp các trường target_* trên info.
    """
    if data.get('resetNutritionTargets') or data.get('reset_nutrition_targets'):
        info.target_calories = None
        info.target_protein = None
        info.target_carbs = None
        info.target_fat = None
        return

    for snake_key, camel_key, attr, min_v, max_v in (
        ('target_calories', 'targetCalories', 'target_calories', 500.0, 15000.0),
        ('target_protein', 'targetProtein', 'target_protein', 1.0, 1500.0),
        ('target_carbs', 'targetCarbs', 'target_carbs', 1.0, 1500.0),
        ('target_fat', 'targetFat', 'target_fat', 1.0, 1500.0),
    ):
        if snake_key in data or camel_key in data:
            raw_val = data.get(snake_key) if snake_key in data else data.get(camel_key)
            if raw_val is None or raw_val == '':
                setattr(info, attr, None)
            else:
                parsed = parse_bounded_float(raw_val, min_v, max_v)
                if parsed is not None:
                    setattr(info, attr, int(round(parsed)))


def _apply_goal_targets(info, data: dict) -> None:
    """Cập nhật mục tiêu cân nặng, số bước và mục tiêu thể hình có kiểm tra giới hạn hợp lệ."""
    if 'target_weight' in data or 'targetWeight' in data:
        raw_tw = data.get('target_weight') if 'target_weight' in data else data.get('targetWeight')
        if raw_tw is None or raw_tw == '':
            info.target_weight = None
        else:
            tw_val = parse_bounded_float(raw_tw, 20.0, 300.0)
            if tw_val is not None:
                info.target_weight = round(tw_val, 1)

    if 'target_steps' in data or 'targetSteps' in data:
        raw_ts = data.get('target_steps') if 'target_steps' in data else data.get('targetSteps')
        if raw_ts is None or raw_ts == '':
            info.target_steps = 10000
        else:
            ts_val = parse_bounded_int(raw_ts, 1000, 100000)
            if ts_val is not None:
                info.target_steps = ts_val

    if 'fitness_goal' in data or 'fitnessGoal' in data:
        raw_goal = data.get('fitness_goal') if 'fitness_goal' in data else data.get('fitnessGoal')
        parsed_goal = parse_fitness_goal(raw_goal)
        if parsed_goal is not INVALID_FITNESS_GOAL:
            info.fitness_goal = parsed_goal


def _get_cloudinary_settings() -> tuple[str, str, str, str, str]:
    """Đọc bộ thông số Cloudinary từ cấu hình Flask hiện tại."""
    cfg = current_app.config
    return (
        str(cfg.get('CLOUDINARY_CLOUD_NAME') or '').strip(),
        str(cfg.get('CLOUDINARY_API_KEY') or '').strip(),
        str(cfg.get('CLOUDINARY_API_SECRET') or '').strip(),
        str(cfg.get('CLOUDINARY_UPLOAD_PRESET') or '').strip(),
        str(cfg.get('CLOUDINARY_FOLDER') or 'shwi/users').strip() or 'shwi/users',
    )


@profile_bp.route('/profile/target', methods=['PUT'])
@token_required
def update_target(current_user):
    """Cập nhật các mục tiêu tập luyện và dinh dưỡng của user (cân nặng, bước chân, calo, macro).

    Input: current_user từ token; các trường mục tiêu từ request JSON.
    Output: JSON chứa targets, profile và fullUser sau cập nhật (HTTP 200).
    """
    data = get_json_dict(request)
    info = current_user.get_info()

    _apply_goal_targets(info, data)
    _apply_nutrition_targets(info, data)

    db.session.commit()
    publish_user_event(current_user.id, 'profile', 'target.updated')

    return jsonify({
        'message': 'Target updated successfully',
        'targets': current_user.get_nutrition_targets(),
        'profile': info.to_dict(),
        'fullUser': current_user.get_full_data(),
    }), 200


@profile_bp.route('/profile', methods=['GET'])
@token_required
def get_profile(current_user):
    return jsonify({
        'user': current_user.to_dict(),
        'profile': current_user.get_info().to_dict(),
    }), 200


@profile_bp.route('/profile', methods=['PUT'])
@token_required
def update_profile(current_user):
    """Cập nhật hồ sơ cá nhân, mục tiêu tập luyện, chỉ số cơ thể và nhịp tim nghỉ của user.

    Input: current_user từ token; thông tin hồ sơ và chỉ số tùy chọn từ request JSON.
    Output: JSON chứa user, profile và fullUser sau cập nhật (HTTP 200).
    """
    data = get_json_dict(request)
    info = current_user.get_info()

    if 'name' in data and isinstance(data['name'], str):
        name = data['name'].strip()[:100]
        if name:
            info.name = name

    if 'bio' in data and data['bio'] is not None:
        info.bio = str(data['bio']).strip()[:255]

    _apply_goal_targets(info, data)

    if 'gender' in data:
        parsed_gender = parse_gender_value(data['gender'])
        if parsed_gender is not INVALID_GENDER:
            info.gender = parsed_gender

    if 'phone' in data and data['phone'] is not None:
        info.phone = str(data['phone']).strip()[:20]

    current_year = datetime.now(timezone.utc).year
    if 'yob' in data:
        if data['yob'] is None or data['yob'] == '':
            info.yob = None
        else:
            yob_val = parse_bounded_int(data['yob'], 1920, current_year)
            if yob_val is not None:
                info.yob = yob_val
    elif 'age' in data:
        if data['age'] is None or data['age'] == '':
            info.yob = None
        else:
            age_val = parse_bounded_int(data['age'], 10, 120)
            if age_val is not None:
                info.yob = current_year - age_val

    # Nếu có gửi chỉ số cơ thể thì lưu thêm bản ghi vào body_condition_logs
    has_body_metrics = any(k in data for k in ['currentWeight', 'weight', 'height', 'bodyFat', 'muscleMass'])
    if has_body_metrics:
        latest = current_user.latest_body_condition
        w_raw = data.get('currentWeight') if 'currentWeight' in data else data.get('weight')
        h_raw = data.get('height')
        bf_raw = data.get('bodyFat')
        mm_raw = data.get('muscleMass')

        w_parsed = parse_bounded_float(w_raw, 20.0, 300.0) if w_raw is not None else None
        w_val = w_parsed if w_parsed is not None else (latest.get('weight', 70.0) if latest else 70.0)

        h_parsed = parse_bounded_float(h_raw, 50.0, 260.0) if h_raw is not None else None
        h_val = h_parsed if h_parsed is not None else (latest.get('height', 175.0) if latest else 175.0)

        if 'bodyFat' in data:
            if bf_raw is None or str(bf_raw).strip() == '':
                bf_val = None
            else:
                parsed_bf = parse_bounded_float(bf_raw, 2.0, 70.0)
                bf_val = round(parsed_bf, 1) if parsed_bf is not None else (latest.get('bodyFat') if latest else None)
        else:
            bf_val = latest.get('bodyFat') if latest else None

        if 'muscleMass' in data:
            if mm_raw is None or str(mm_raw).strip() == '':
                mm_val = None
            else:
                parsed_mm = parse_bounded_float(mm_raw, 10.0, 150.0)
                mm_val = round(parsed_mm, 1) if parsed_mm is not None else (latest.get('muscleMass') if latest else None)
        else:
            mm_val = latest.get('muscleMass') if latest else None

        parsed_date = parse_date_str(data.get('date')) if data.get('date') else None
        has_explicit_date = parsed_date is not None
        metrics_changed = (
            not latest
            or has_explicit_date
            or (w_val, h_val, bf_val, mm_val) != (
                latest.get('weight'),
                latest.get('height'),
                latest.get('bodyFat'),
                latest.get('muscleMass'),
            )
        )
        if metrics_changed:
            new_log = BodyConditionLog(
                user_id=current_user.id,
                weight=round(w_val, 1),
                height=round(h_val, 1),
                body_fat=bf_val,
                muscle_mass=mm_val,
                date=parsed_date,
            )
            db.session.add(new_log)

    _apply_nutrition_targets(info, data)

    saved_rhr = None
    if 'rhr' in data and data['rhr'] is not None:
        rhr_val = parse_bounded_int(data['rhr'], 25, 220)
        if rhr_val is not None:
            firebase_service.save_resting_heart_rate(
                user_id=current_user.id,
                bpm=rhr_val,
            )
            saved_rhr = rhr_val

    db.session.commit()
    publish_user_event(
        current_user.id,
        'profile',
        'profile.updated',
        data={'rhr': saved_rhr} if saved_rhr is not None else None,
    )

    return jsonify({
        'message': 'Profile updated successfully',
        'user': current_user.to_dict(),
        'profile': info.to_dict(),
        'fullUser': current_user.get_full_data(),
    }), 200


@profile_bp.route('/upload-media', methods=['POST'])
@token_required
def upload_media(current_user):
    """Tải lên ảnh đại diện hoặc ảnh bìa (từ multipart file hoặc base64) trực tiếp lên Cloudinary.

    Input: current_user từ token; tệp ảnh hoặc chuỗi base64 và loại ảnh (avatar/wallpaper) từ request.
    Output: JSON chứa URL ảnh Cloudinary mới cùng dữ liệu user/profile (HTTP 200), hoặc lỗi 400/502/503.
    """
    media_type = (request.form.get('type') or request.args.get('type') or 'avatar').strip().lower()

    file_bytes = None
    filename = 'upload.jpg'
    detected_mimetype = ''

    if 'file' in request.files:
        uploaded_file = request.files['file']
        if uploaded_file.mimetype and not uploaded_file.mimetype.lower().startswith('image/'):
            return jsonify({'error': 'Only image files are supported'}), 400
        detected_mimetype = uploaded_file.mimetype or ''
        filename = uploaded_file.filename or 'upload.jpg'
        file_bytes = uploaded_file.read(MAX_MEDIA_BYTES + 1)
    elif request.is_json:
        data = get_json_dict(request)
        media_type = str(data.get('type', media_type)).strip().lower()
        base64_str = data.get('image') or data.get('file')
        if isinstance(base64_str, str) and base64_str:
            file_bytes, detected_mimetype, decode_err = decode_base64_image_payload(base64_str)
            if decode_err:
                return jsonify({'error': decode_err}), 400

    if not file_bytes:
        return jsonify({'error': 'No image file provided'}), 400
    if len(file_bytes) > MAX_MEDIA_BYTES:
        return jsonify({'error': 'Image file exceeds maximum size of 5MB'}), 400

    image_ext = detect_image_ext(file_bytes, filename, detected_mimetype)
    if not image_ext:
        return jsonify({'error': 'Unsupported or invalid image format'}), 400

    cloud_name, api_key, api_secret, preset, base_folder = _get_cloudinary_settings()
    if not cloud_name or not ((api_key and api_secret) or preset):
        return jsonify({
            'error': 'Cloudinary media storage is not configured on the server.',
            'code': 'CLOUDINARY_NOT_CONFIGURED',
        }), 503

    is_wallpaper = media_type in ('wallpaper', 'cover')
    slot = 'wallpaper' if is_wallpaper else 'avatar'
    user_folder = f"{base_folder.rstrip('/')}/u{current_user.id}"

    try:
        cloud_url = upload_to_cloudinary(
            file_bytes=file_bytes,
            filename=f"{slot}{image_ext}",
            cloud_name=cloud_name,
            api_key=api_key,
            api_secret=api_secret,
            preset=preset,
            folder=user_folder,
            public_id=slot if (api_key and api_secret) else None,
        )
    except Exception:
        current_app.logger.exception('Cloudinary upload failed for user %s', current_user.id)
        return jsonify({
            'error': 'Cloudinary upload failed',
            'code': 'CLOUDINARY_UPLOAD_FAILED',
        }), 502

    info = current_user.get_info()
    previous_url = info.wallpaper_url if is_wallpaper else info.avatar_url
    prev_public_id = extract_cloudinary_public_id(previous_url, expected_cloud_name=cloud_name)
    new_public_id = extract_cloudinary_public_id(cloud_url, expected_cloud_name=cloud_name)
    if prev_public_id and prev_public_id != new_public_id:
        delete_from_cloudinary(
            previous_url,
            cloud_name,
            api_key,
            api_secret,
            allowed_folder_prefix=user_folder,
        )

    if is_wallpaper:
        info.wallpaper_url = cloud_url
    else:
        info.avatar_url = cloud_url

    db.session.commit()
    publish_user_event(current_user.id, 'profile', 'media.updated')

    return jsonify({
        'message': f'{slot.capitalize()} picture updated successfully',
        'url': cloud_url,
        'user': current_user.to_dict(),
        'profile': info.to_dict(),
        'fullUser': current_user.get_full_data(),
    }), 200


@profile_bp.route('/media/<media_type>', methods=['DELETE'])
@token_required
def delete_profile_media(current_user, media_type):
    """Xóa ảnh đại diện hoặc ảnh bìa hiện tại của user trên Cloudinary (chỉ trong thư mục của user) và gỡ khỏi hồ sơ.

    Input: current_user từ token và media_type (avatar, wallpaper hoặc cover) từ URL.
    Output: JSON thông báo đã xóa ảnh cùng dữ liệu user/profile (HTTP 200), hoặc lỗi 400.
    """
    normalized = (media_type or '').strip().lower()
    if normalized not in ('avatar', 'wallpaper', 'cover'):
        return jsonify({'error': 'Invalid media type'}), 400

    cloud_name, api_key, api_secret, _, base_folder = _get_cloudinary_settings()
    user_folder = f"{base_folder.rstrip('/')}/u{current_user.id}"
    info = current_user.get_info()
    if normalized in ('wallpaper', 'cover'):
        delete_from_cloudinary(
            info.wallpaper_url,
            cloud_name,
            api_key,
            api_secret,
            allowed_folder_prefix=user_folder,
        )
        info.wallpaper_url = None
    else:
        delete_from_cloudinary(
            info.avatar_url,
            cloud_name,
            api_key,
            api_secret,
            allowed_folder_prefix=user_folder,
        )
        info.avatar_url = None

    db.session.commit()
    publish_user_event(current_user.id, 'profile', 'media.deleted')

    return jsonify({
        'message': 'Picture removed successfully',
        'user': current_user.to_dict(),
        'profile': info.to_dict(),
        'fullUser': current_user.get_full_data(),
    }), 200
