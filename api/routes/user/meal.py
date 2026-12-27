from datetime import datetime, timezone
from flask import Blueprint, request, jsonify
from models import db, MealLog
from utils.auth_token_utils import token_required
from utils.datetime_utils import parse_date_str
from utils.nutrition_utils import (
    estimate_food_macros,
    normalize_meal_type,
    resolve_meal_datetime,
    search_foods,
)
from utils.input_validation import clamp_int, get_json_dict, parse_float_safe
from utils.realtime_events import publish_user_event

meal_bp = Blueprint('meal', __name__)


@meal_bp.route('/meals', methods=['GET', 'POST'])
@token_required
def handle_meals(current_user):
    """Xử lý GET (lấy danh sách bữa ăn và thống kê dinh dưỡng) hoặc POST (ghi nhận bữa ăn mới).

    Input: current_user từ token; dữ liệu món ăn từ request JSON (POST) hoặc date, days, limit từ query URL (GET).
    Output: JSON thông tin dinh dưỡng và danh sách bữa ăn (HTTP 200/201), hoặc lỗi 400.
    """
    if request.method == 'POST':
        data = get_json_dict(request)
        has_explicit_name_key = any(k in data for k in ('mealName', 'meal_name', 'foodName', 'food_name'))
        raw_name = (
            data.get('mealName')
            if 'mealName' in data
            else data.get('meal_name')
            if 'meal_name' in data
            else data.get('foodName')
            if 'foodName' in data
            else data.get('food_name')
            if 'food_name' in data
            else data.get('mealType')
        )
        if has_explicit_name_key and not str(raw_name or '').strip():
            return jsonify({'error': 'mealName is required'}), 400
        name = str(raw_name or 'Meal').strip()[:150]
        if not name:
            return jsonify({'error': 'mealName is required'}), 400

        macro_keys = ('calories', 'protein', 'carbs', 'fat')
        has_any_macro = any(data.get(k) is not None and data.get(k) != '' for k in macro_keys)
        auto_estimate = bool(data.get('autoEstimate')) or not has_any_macro

        est = None
        if auto_estimate:
            est = estimate_food_macros(
                name,
                grams=parse_float_safe(data.get('grams'), max_value=20000.0),
                servings=parse_float_safe(data.get('servings'), max_value=100.0),
            )

        cal_val = parse_float_safe(data.get('calories'), est['calories'] if est else 0.0, max_value=20000.0)
        protein_val = parse_float_safe(data.get('protein'), est['protein'] if est else 0.0, max_value=2000.0)
        carbs_val = parse_float_safe(data.get('carbs'), est['carbs'] if est else 0.0, max_value=2000.0)
        fat_val = parse_float_safe(data.get('fat'), est['fat'] if est else 0.0, max_value=2000.0)
        fiber_val = parse_float_safe(data.get('fiber'), est['fiber'] if est else 0.0, max_value=2000.0)

        dt_eaten = resolve_meal_datetime(data)
        meal_type = normalize_meal_type(data.get('mealType') or data.get('meal_type'), name, dt_eaten)
        serving_desc = data.get('servingDesc') if 'servingDesc' in data else data.get('serving_desc')
        if not serving_desc and est:
            serving_desc = est.get('servingDesc')
        if serving_desc:
            serving_desc = str(serving_desc).strip()[:100]

        source = data.get('source') or (est['confidence'] if est else 'custom')

        log = MealLog(
            user_id=current_user.id,
            meal_name=name,
            meal_type=meal_type,
            serving_desc=serving_desc,
            calories=round(cal_val, 1),
            protein=round(protein_val, 1),
            carbs=round(carbs_val, 1),
            fat=round(fat_val, 1),
            fiber=round(fiber_val, 1),
            source=str(source)[:30],
            datetime_eaten=dt_eaten,
        )
        db.session.add(log)
        db.session.commit()

        target_date = log.datetime_eaten.date() if log.datetime_eaten else datetime.now(timezone.utc).date()
        publish_user_event(current_user.id, 'nutrition', 'meal.created', date=target_date.isoformat())

        return jsonify({
            'message': 'Meal logged successfully',
            'log': log.to_dict(),
            'todayNutrition': current_user.get_today_nutrition(target_date),
            'weeklyHistory': current_user.get_nutrition_history(end_date=target_date, days=7),
        }), 201

    parsed_date = parse_date_str(request.args.get('date')) or datetime.now(timezone.utc).date()
    days = clamp_int(request.args.get('days', 7, type=int), 7, 1, 30)
    nutrition_summary = current_user.get_today_nutrition(parsed_date)
    weekly_history = current_user.get_nutrition_history(end_date=parsed_date, days=days)

    limit = clamp_int(request.args.get('limit', 30, type=int), 30, 1, 200)
    recent_meals = MealLog.query.filter_by(user_id=current_user.id).order_by(
        MealLog.datetime_eaten.desc(),
        MealLog.id.desc(),
    ).limit(limit).all()

    serialized_meals = [m.to_dict() for m in recent_meals]
    return jsonify({
        'nutrition': nutrition_summary,
        'weeklyHistory': weekly_history,
        'meals': serialized_meals,
    }), 200


def _update_meal_request(current_user, meal_id):
    """Cập nhật thông tin một bản ghi bữa ăn theo ID."""
    log = MealLog.query.filter_by(id=meal_id, user_id=current_user.id).first()
    if not log:
        return jsonify({'error': 'Meal log not found'}), 404

    data = get_json_dict(request)
    raw_name = (
        data.get('mealName')
        if 'mealName' in data
        else data.get('meal_name')
        if 'meal_name' in data
        else data.get('foodName')
        if 'foodName' in data
        else data.get('food_name')
    )
    if raw_name is not None:
        cleaned_name = str(raw_name).strip()[:150]
        if not cleaned_name:
            return jsonify({'error': 'mealName cannot be empty'}), 400
        log.meal_name = cleaned_name

    if 'servingDesc' in data or 'serving_desc' in data:
        sd = data.get('servingDesc') if 'servingDesc' in data else data.get('serving_desc')
        log.serving_desc = str(sd).strip()[:100] if sd else None

    for key, attr, max_v in (
        ('calories', 'calories', 20000.0),
        ('protein', 'protein', 2000.0),
        ('carbs', 'carbs', 2000.0),
        ('fat', 'fat', 2000.0),
        ('fiber', 'fiber', 2000.0),
    ):
        if key in data:
            val = parse_float_safe(data.get(key), max_value=max_v)
            if val is not None:
                setattr(log, attr, round(val, 1))

    if 'source' in data and data.get('source'):
        log.source = str(data['source']).strip()[:30]

    prev_date = log.datetime_eaten.date() if log.datetime_eaten else None

    if any(k in data for k in ('date', 'dateEaten', 'date_eaten', 'timeEaten', 'time_eaten', 'datetimeEaten', 'datetime_eaten')):
        log.datetime_eaten = resolve_meal_datetime(data, fallback_dt=log.datetime_eaten)

    if 'mealType' in data or 'meal_type' in data:
        log.meal_type = normalize_meal_type(
            data.get('mealType') or data.get('meal_type'),
            log.meal_name,
            log.datetime_eaten,
        )

    db.session.commit()
    target_date = log.datetime_eaten.date() if log.datetime_eaten else datetime.now(timezone.utc).date()
    publish_user_event(
        current_user.id,
        'nutrition',
        'meal.updated',
        date=target_date.isoformat(),
        data={'prevDate': prev_date.isoformat()} if prev_date and prev_date != target_date else None,
    )

    return jsonify({
        'message': 'Meal log updated successfully',
        'log': log.to_dict(),
        'todayNutrition': current_user.get_today_nutrition(target_date),
        'weeklyHistory': current_user.get_nutrition_history(end_date=target_date, days=7),
    }), 200


def _delete_meal_request(current_user, meal_id):
    """Xóa một bản ghi bữa ăn theo ID thuộc quyền sở hữu của user."""
    log = MealLog.query.filter_by(id=meal_id, user_id=current_user.id).first()
    if not log:
        return jsonify({'error': 'Meal log not found'}), 404

    target_date = log.datetime_eaten.date() if log.datetime_eaten else datetime.now(timezone.utc).date()
    db.session.delete(log)
    db.session.commit()
    publish_user_event(current_user.id, 'nutrition', 'meal.deleted', date=target_date.isoformat())
    return jsonify({
        'message': 'Meal log deleted successfully',
        'todayNutrition': current_user.get_today_nutrition(target_date),
        'weeklyHistory': current_user.get_nutrition_history(end_date=target_date, days=7),
    }), 200


@meal_bp.route('/meals/<int:meal_id>', methods=['PUT', 'DELETE'])
@token_required
def handle_meal_detail(current_user, meal_id):
    if request.method == 'PUT':
        return _update_meal_request(current_user, meal_id)
    return _delete_meal_request(current_user, meal_id)


@meal_bp.route('/foods', methods=['GET'])
@token_required
def handle_foods_search(_current_user):
    """Tìm kiếm món ăn trong danh mục thực phẩm theo từ khóa và nhóm món."""
    q = (request.args.get('q', '') or '')[:100]
    category = (request.args.get('category', '') or '')[:50]
    limit = clamp_int(request.args.get('limit', 12, type=int), 12, 1, 50)
    results = search_foods(query=q, category=category, limit=limit)
    return jsonify({
        'foods': results,
        'total': len(results),
    }), 200


@meal_bp.route('/meals/estimate', methods=['POST'])
@token_required
def handle_meal_estimate(_current_user):
    """Ước tính nhanh năng lượng và các chất dinh dưỡng đa lượng cho món ăn theo khẩu phần."""
    data = get_json_dict(request)
    raw_query = data.get('query') or data.get('foodName') or data.get('mealName') or ''
    query = str(raw_query).strip()[:300]
    if not query:
        return jsonify({'error': 'query is required'}), 400

    grams = parse_float_safe(data.get('grams'), max_value=20000.0)
    servings = parse_float_safe(data.get('servings'), max_value=100.0)
    result = estimate_food_macros(query, grams=grams, servings=servings)
    return jsonify(result), 200
