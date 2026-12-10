from datetime import date, datetime, timezone
import os
from flask import Blueprint, request, jsonify
from models import (
    db, Exercise, WorkoutPlan, WorkoutPlanDetail, WorkoutPlanDetailEx,
    WorkoutLog, WorkoutLogDetail
)
from utils import token_required

workout_bp = Blueprint('workout', __name__)


def _parse_exercise_metrics(item, path_prefix, idx):
    """Validate và chuẩn hóa exerciseOrder, sets, reps, weightKg, restSeconds cho một bài tập."""
    raw_order = item.get('exerciseOrder') if 'exerciseOrder' in item else item.get('exercise_order')
    if raw_order is None:
        order_val = idx
    else:
        try:
            order_val = int(raw_order)
            if order_val <= 0:
                return None, f'{path_prefix}[{idx - 1}].exerciseOrder must be greater than 0'
        except (ValueError, TypeError):
            return None, f'{path_prefix}[{idx - 1}].exerciseOrder must be an integer'

    raw_sets = item.get('sets')
    if raw_sets is None:
        sets_val = 4
    else:
        try:
            sets_val = int(raw_sets)
            if sets_val <= 0:
                return None, f'{path_prefix}[{idx - 1}].sets must be greater than 0'
        except (ValueError, TypeError):
            return None, f'{path_prefix}[{idx - 1}].sets must be an integer'

    raw_weight = item.get('weightKg') if 'weightKg' in item else item.get('weight_kg')
    if raw_weight is None or raw_weight == '':
        weight_val = 0.0
    else:
        try:
            weight_val = float(raw_weight)
            if weight_val < 0:
                return None, f'{path_prefix}[{idx - 1}].weightKg cannot be negative'
        except (ValueError, TypeError):
            return None, f'{path_prefix}[{idx - 1}].weightKg must be a number'

    raw_rest = item.get('restSeconds') if 'restSeconds' in item else item.get('rest_seconds')
    if raw_rest is None or raw_rest == '':
        rest_val = 90
    else:
        try:
            rest_val = int(raw_rest)
            if rest_val < 0 or rest_val > 600:
                return None, f'{path_prefix}[{idx - 1}].restSeconds must be between 0 and 600'
        except (ValueError, TypeError):
            return None, f'{path_prefix}[{idx - 1}].restSeconds must be an integer'

    return {
        'exercise_order': order_val,
        'sets': sets_val,
        'reps': item.get('reps'),
        'weight_kg': weight_val,
        'rest_seconds': rest_val,
    }, None


def _parse_workout_date(raw_value):
    """Parse YYYY-MM-DD string thành date, trả về (date_obj, error_message)."""
    if raw_value is None or str(raw_value).strip() == '':
        return None, None
    try:
        return date.fromisoformat(str(raw_value).strip()[:10]), None
    except ValueError:
        return None, 'workoutDate must be in YYYY-MM-DD format'


def _resolve_owned_plan_detail(user_id, raw_detail_id):
    """Kiểm tra và trả về WorkoutPlanDetail thuộc sở hữu của user hiện tại."""
    if raw_detail_id is None or str(raw_detail_id).strip() == '':
        return None, None
    try:
        parsed_detail_id = int(raw_detail_id)
    except (ValueError, TypeError):
        return None, ('planDetailId must be an integer', 400)

    detail = WorkoutPlanDetail.query.join(WorkoutPlan).filter(
        WorkoutPlanDetail.id == parsed_detail_id,
        WorkoutPlan.user_id == user_id,
    ).first()
    if not detail:
        return None, ('Workout plan detail not found', 404)
    return detail, None


def _build_log_details(raw_items, user_id):
    """Validate và chuyển danh sách dict bài tập từ request thành list WorkoutLogDetail."""
    if not isinstance(raw_items, list):
        return None, 'details must be a list'

    exercise_ids = set()
    plan_ex_ids = set()
    normalized_rows = []

    for idx, item in enumerate(raw_items, start=1):
        if not isinstance(item, dict):
            return None, f'details[{idx - 1}] must be an object'

        raw_ex_id = item.get('exerciseId') if 'exerciseId' in item else item.get('exercise_id')
        try:
            ex_id = int(raw_ex_id)
        except (ValueError, TypeError):
            return None, f'details[{idx - 1}].exerciseId must be a valid integer'

        raw_plan_ex_id = (
            item.get('planDetailExId') if 'planDetailExId' in item else item.get('plan_detail_ex_id')
        )
        plan_ex_id = None
        if raw_plan_ex_id is not None and str(raw_plan_ex_id).strip() != '':
            try:
                plan_ex_id = int(raw_plan_ex_id)
            except (ValueError, TypeError):
                return None, f'details[{idx - 1}].planDetailExId must be an integer'
            plan_ex_ids.add(plan_ex_id)

        metrics, metric_err = _parse_exercise_metrics(item, 'details', idx)
        if metric_err:
            return None, metric_err

        exercise_ids.add(ex_id)
        normalized_rows.append({
            'exercise_id': ex_id,
            'plan_detail_ex_id': plan_ex_id,
            'note': item.get('note'),
            **metrics,
        })

    if exercise_ids:
        existing_ex_ids = {
            row[0] for row in db.session.query(Exercise.id).filter(Exercise.id.in_(exercise_ids)).all()
        }
        missing = sorted(exercise_ids - existing_ex_ids)
        if missing:
            return None, f'Unknown exerciseId(s): {missing}'

    if plan_ex_ids:
        owned_plan_ex_ids = {
            row[0]
            for row in db.session.query(WorkoutPlanDetailEx.id)
            .join(WorkoutPlanDetail)
            .join(WorkoutPlan)
            .filter(
                WorkoutPlanDetailEx.id.in_(plan_ex_ids),
                WorkoutPlan.user_id == user_id,
            )
            .all()
        }
        invalid_plan_ex = sorted(plan_ex_ids - owned_plan_ex_ids)
        if invalid_plan_ex:
            return None, f'Invalid planDetailExId(s): {invalid_plan_ex}'

    return [WorkoutLogDetail(**row) for row in normalized_rows], None


# ==========================================
# Workout Log Endpoints
# ==========================================

@workout_bp.route('/workout', methods=['GET', 'POST'])
@token_required
def handle_workout(current_user):
    if request.method == 'POST':
        data = request.get_json() or {}

        raw_detail_id = data.get('planDetailId') if 'planDetailId' in data else data.get('plan_detail_id')
        plan_detail, detail_err = _resolve_owned_plan_detail(current_user.id, raw_detail_id)
        if detail_err:
            msg, status = detail_err
            return jsonify({'error': msg}), status

        name = data.get('workoutName') or data.get('workout_name')
        if not name and plan_detail is not None:
            name = plan_detail.title or 'Workout'
        if not name or not str(name).strip():
            return jsonify({'error': 'workoutName is required'}), 400

        duration = data.get('durationMinutes') if 'durationMinutes' in data else data.get('duration_minutes', 45)
        try:
            dur_val = int(duration)
            if dur_val <= 0:
                return jsonify({'error': 'durationMinutes must be greater than 0'}), 400
        except (ValueError, TypeError):
            return jsonify({'error': 'durationMinutes must be an integer'}), 400

        raw_workout_date = data.get('workoutDate') if 'workoutDate' in data else data.get('workout_date')
        workout_date, date_err = _parse_workout_date(raw_workout_date)
        if date_err:
            return jsonify({'error': date_err}), 400

        created_at = None
        raw_created = data.get('createdAt') or data.get('created_at')
        if raw_created:
            try:
                created_at = datetime.fromisoformat(str(raw_created).replace('Z', '+00:00'))
            except Exception:
                pass

        has_custom_details = 'details' in data or 'exercises' in data
        custom_details = None
        if has_custom_details:
            raw_details = data.get('details') if 'details' in data else data.get('exercises')
            custom_details, details_err = _build_log_details(raw_details, current_user.id)
            if details_err:
                return jsonify({'error': details_err}), 400

        log = WorkoutLog(
            user_id=current_user.id,
            plan_detail_id=plan_detail.id if plan_detail else None,
            workout_date=workout_date,
            workout_name=str(name).strip(),
            duration_minutes=dur_val,
            note=data.get('note') or data.get('notes'),
            created_at=created_at or datetime.now(timezone.utc),
        )
        if has_custom_details:
            log.details = custom_details
        elif plan_detail is not None:
            log.populate_from_plan_detail(plan_detail)

        db.session.add(log)
        db.session.commit()

        return jsonify({
            'message': 'Workout logged successfully',
            'log': log.to_dict(),
            'thisWeekWorkouts': current_user.get_this_week_workout_logs()
        }), 201

    limit = request.args.get('limit', 30, type=int)
    logs = WorkoutLog.query.filter_by(user_id=current_user.id).order_by(
        WorkoutLog.workout_date.desc(),
        WorkoutLog.created_at.desc(),
        WorkoutLog.id.desc()
    ).limit(limit).all()

    return jsonify({
        'workoutLogs': [item.to_dict() for item in logs],
        'thisWeekWorkouts': current_user.get_this_week_workout_logs()
    }), 200


@workout_bp.route('/workout/<int:log_id>', methods=['PUT', 'DELETE'])
@token_required
def handle_single_workout(current_user, log_id):
    log = WorkoutLog.query.filter_by(id=log_id, user_id=current_user.id).first()
    if not log:
        return jsonify({'error': 'Workout log not found'}), 404

    if request.method == 'DELETE':
        db.session.delete(log)
        db.session.commit()
        return jsonify({'message': 'Workout log deleted successfully'}), 200

    data = request.get_json() or {}

    if 'planDetailId' in data or 'plan_detail_id' in data:
        raw_detail_id = data.get('planDetailId') if 'planDetailId' in data else data.get('plan_detail_id')
        if raw_detail_id is None or str(raw_detail_id).strip() == '':
            log.plan_detail_id = None
        else:
            plan_detail, detail_err = _resolve_owned_plan_detail(current_user.id, raw_detail_id)
            if detail_err:
                msg, status = detail_err
                return jsonify({'error': msg}), status
            log.plan_detail_id = plan_detail.id

    if 'workoutName' in data or 'workout_name' in data:
        raw_name = data.get('workoutName') if 'workoutName' in data else data.get('workout_name')
        if not raw_name or not str(raw_name).strip():
            return jsonify({'error': 'workoutName cannot be empty'}), 400
        log.workout_name = str(raw_name).strip()

    if 'durationMinutes' in data or 'duration_minutes' in data:
        raw_dur = data.get('durationMinutes') if 'durationMinutes' in data else data.get('duration_minutes')
        try:
            dur_val = int(raw_dur)
            if dur_val <= 0:
                return jsonify({'error': 'durationMinutes must be greater than 0'}), 400
            log.duration_minutes = dur_val
        except (ValueError, TypeError):
            return jsonify({'error': 'durationMinutes must be an integer'}), 400

    if 'workoutDate' in data or 'workout_date' in data:
        raw_date = data.get('workoutDate') if 'workoutDate' in data else data.get('workout_date')
        parsed_date, date_err = _parse_workout_date(raw_date)
        if date_err:
            return jsonify({'error': date_err}), 400
        if parsed_date is None:
            return jsonify({'error': 'workoutDate cannot be empty'}), 400
        log.workout_date = parsed_date

    if 'note' in data or 'notes' in data:
        log.note = data.get('note') if 'note' in data else data.get('notes')

    if 'details' in data or 'exercises' in data:
        raw_details = data.get('details') if 'details' in data else data.get('exercises')
        new_details, details_err = _build_log_details(raw_details, current_user.id)
        if details_err:
            return jsonify({'error': details_err}), 400
        log.details = new_details

    db.session.commit()
    return jsonify({
        'message': 'Workout log updated successfully',
        'log': log.to_dict(),
        'thisWeekWorkouts': current_user.get_this_week_workout_logs()
    }), 200


# ==========================================
# Exercise Catalog Endpoints
# ==========================================

def _ensure_exercises_seeded():
    """Tự động nạp danh mục bài tập mặc định nếu bảng exercises đang trống."""
    if Exercise.query.count() > 0:
        return
    try:
        from seed_exercises import DEFAULT_DATA_PATH, load_exercises_from_file, seed_exercises
        if os.path.exists(DEFAULT_DATA_PATH):
            records = load_exercises_from_file(DEFAULT_DATA_PATH)
            seed_exercises(records)
    except Exception:
        db.session.rollback()


@workout_bp.route('/exercises', methods=['GET'])
@token_required
def list_exercises(current_user):
    _ensure_exercises_seeded()

    q = (request.args.get('q') or '').strip().lower()
    category = (request.args.get('category') or '').strip().lower()
    equipment = (request.args.get('equipment') or '').strip().lower()
    level = (request.args.get('level') or '').strip().lower()
    muscle = (request.args.get('muscle') or '').strip().lower()
    limit = request.args.get('limit', 1000, type=int) or 1000
    limit = min(2000, max(1, limit))

    items = Exercise.query.order_by(Exercise.name.asc()).all()
    filtered = []
    for ex in items:
        if category and (ex.category or '').lower() != category:
            continue
        if equipment and (ex.equipment or '').lower() != equipment:
            continue
        if level and (ex.level or '').lower() != level:
            continue
        if muscle:
            muscles_lower = [str(m).lower() for m in (ex.primary_muscles or [])]
            if muscle not in muscles_lower:
                continue
        if q:
            haystack = ' '.join([
                ex.name or '',
                ex.slug or '',
                ex.equipment or '',
                ex.category or '',
            ]).lower()
            if q not in haystack:
                continue
        filtered.append(ex)

    results = filtered[:limit]
    return jsonify({
        'exercises': [ex.to_dict() for ex in results],
        'total': len(results),
    }), 200


# ==========================================
# Workout Plan Helpers & Endpoints
# ==========================================

def _parse_plan_details(raw_details):
    """Validate và chuẩn hóa danh sách WorkoutPlanDetail cùng WorkoutPlanDetailEx lồng nhau."""
    if not isinstance(raw_details, list):
        return None, 'details must be a list'

    seen_orders = set()
    requested_ids = set()
    requested_slugs = set()
    staged_days = []

    for day_idx, item in enumerate(raw_details, start=1):
        if not isinstance(item, dict):
            return None, f'details[{day_idx - 1}] must be an object'

        raw_id = item.get('id')
        detail_id = None
        if raw_id is not None and str(raw_id).strip() != '':
            try:
                detail_id = int(raw_id)
            except (ValueError, TypeError):
                return None, f'details[{day_idx - 1}].id must be an integer'

        raw_order = item.get('dayOrder') if 'dayOrder' in item else item.get('day_order')
        if raw_order is None:
            day_order = day_idx
        else:
            try:
                day_order = int(raw_order)
                if day_order <= 0:
                    return None, f'details[{day_idx - 1}].dayOrder must be greater than 0'
            except (ValueError, TypeError):
                return None, f'details[{day_idx - 1}].dayOrder must be an integer'

        if day_order in seen_orders:
            return None, f'Duplicate dayOrder in details: {day_order}'
        seen_orders.add(day_order)

        day_type = str(item.get('dayType') or item.get('day_type') or 'WORKOUT').strip().upper()
        if day_type not in ('WORKOUT', 'REST'):
            return None, f'details[{day_idx - 1}].dayType must be WORKOUT or REST'

        title = str(item.get('title') or '').strip()[:100]

        staged_exercises = []
        if day_type == 'WORKOUT':
            raw_ex_list = item.get('exercises') or []
            if not isinstance(raw_ex_list, list):
                return None, f'details[{day_idx - 1}].exercises must be a list'

            for ex_idx, ex_item in enumerate(raw_ex_list, start=1):
                if not isinstance(ex_item, dict):
                    return None, f'details[{day_idx - 1}].exercises[{ex_idx - 1}] must be an object'

                raw_ex_id = (
                    ex_item.get('exerciseId')
                    if 'exerciseId' in ex_item
                    else ex_item.get('exercise_id')
                )
                ex_id = None
                if raw_ex_id is not None and str(raw_ex_id).strip() != '':
                    try:
                        ex_id = int(raw_ex_id)
                    except (ValueError, TypeError):
                        ex_id = None

                ex_slug = str(
                    ex_item.get('exerciseSlug')
                    or ex_item.get('slug')
                    or ''
                ).strip()

                if ex_id is None and not ex_slug:
                    return None, (
                        f'details[{day_idx - 1}].exercises[{ex_idx - 1}] requires exerciseId or slug'
                    )

                metrics, metric_err = _parse_exercise_metrics(
                    ex_item, f'details[{day_idx - 1}].exercises', ex_idx
                )
                if metric_err:
                    return None, metric_err

                if ex_id is not None:
                    requested_ids.add(ex_id)
                if ex_slug:
                    requested_slugs.add(ex_slug)

                staged_exercises.append({
                    'exercise_id': ex_id,
                    'slug': ex_slug,
                    **metrics,
                })

        staged_days.append({
            'id': detail_id,
            'day_order': day_order,
            'title': title,
            'day_type': day_type,
            'exercises': staged_exercises,
        })

    by_id = (
        {ex.id: ex for ex in Exercise.query.filter(Exercise.id.in_(requested_ids)).all()}
        if requested_ids
        else {}
    )
    by_slug = (
        {ex.slug: ex for ex in Exercise.query.filter(Exercise.slug.in_(requested_slugs)).all()}
        if requested_slugs
        else {}
    )

    for day_idx, day in enumerate(staged_days):
        resolved_exercises = []
        for ex_idx, ex_item in enumerate(day['exercises']):
            matched = by_id.get(ex_item['exercise_id']) if ex_item['exercise_id'] is not None else None
            if matched is None and ex_item['slug']:
                matched = by_slug.get(ex_item['slug'])
            if matched is None:
                return None, f'Unknown exercise at details[{day_idx}].exercises[{ex_idx}]'

            resolved_exercises.append({
                'exercise_id': matched.id,
                'exercise_order': ex_item['exercise_order'],
                'sets': ex_item['sets'],
                'reps': ex_item['reps'],
                'weight_kg': ex_item['weight_kg'],
                'rest_seconds': ex_item['rest_seconds'],
            })
        day['exercises'] = resolved_exercises

    staged_days.sort(key=lambda d: d['day_order'])
    return staged_days, None


def _sync_plan_details(plan, parsed_details):
    """Đồng bộ WorkoutPlanDetail an toàn theo constraint uq_workout_plan_detail_order, giữ lại id cũ."""
    existing_details = list(plan.details)
    by_id = {d.id: d for d in existing_details if d.id is not None}
    by_order = {d.day_order: d for d in existing_details}

    used_ids = set()
    matched_targets = [None] * len(parsed_details)

    for idx, day_data in enumerate(parsed_details):
        req_id = day_data.get('id')
        if req_id is not None and req_id in by_id and req_id not in used_ids:
            matched_targets[idx] = by_id[req_id]
            used_ids.add(req_id)

    for idx, day_data in enumerate(parsed_details):
        if matched_targets[idx] is not None:
            continue
        candidate = by_order.get(day_data['day_order'])
        if candidate is not None and candidate.id not in used_ids:
            matched_targets[idx] = candidate
            used_ids.add(candidate.id)

    for existing in existing_details:
        if existing.id not in used_ids:
            db.session.delete(existing)
    db.session.flush()

    for idx, detail in enumerate(matched_targets):
        if detail is not None:
            detail.day_order = -(idx + 1)
    db.session.flush()

    for idx, day_data in enumerate(parsed_details):
        ex_models = [
            WorkoutPlanDetailEx(
                exercise_id=ex['exercise_id'],
                exercise_order=ex['exercise_order'],
                sets=ex['sets'],
                reps=ex['reps'],
                weight_kg=ex['weight_kg'],
                rest_seconds=ex['rest_seconds'],
            )
            for ex in day_data['exercises']
        ]
        target = matched_targets[idx]
        if target is not None:
            target.day_order = day_data['day_order']
            target.title = day_data['title']
            target.day_type = day_data['day_type']
            target.exercises = ex_models
        else:
            new_detail = WorkoutPlanDetail(
                day_order=day_data['day_order'],
                title=day_data['title'],
                day_type=day_data['day_type'],
            )
            new_detail.exercises = ex_models
            plan.details.append(new_detail)

    if parsed_details:
        plan.length = max(1, len(parsed_details))


@workout_bp.route('/workout-plans', methods=['GET', 'POST'])
@token_required
def handle_workout_plans(current_user):
    if request.method == 'POST':
        data = request.get_json() or {}
        name = data.get('name')
        if not name or not str(name).strip():
            return jsonify({'error': 'name is required'}), 400

        if 'priority' in data and data.get('priority') is not None:
            try:
                prio_val = int(data['priority'])
            except (ValueError, TypeError):
                prio_val = 1
        else:
            max_prio = db.session.query(db.func.max(WorkoutPlan.priority)).filter(
                WorkoutPlan.user_id == current_user.id
            ).scalar()
            prio_val = (max_prio or 0) + 1

        parsed_details = None
        if 'details' in data:
            parsed_details, details_err = _parse_plan_details(data.get('details'))
            if details_err:
                return jsonify({'error': details_err}), 400
            if parsed_details and not any(d['day_type'] == 'WORKOUT' for d in parsed_details):
                return jsonify({'error': 'Plan must include at least one WORKOUT day'}), 400

        length = data.get('length', 1)
        try:
            length_val = max(1, int(length))
        except (ValueError, TypeError):
            length_val = 1

        if parsed_details:
            length_val = len(parsed_details)

        plan = WorkoutPlan(
            user_id=current_user.id,
            name=str(name).strip(),
            priority=prio_val,
            length=length_val
        )
        if parsed_details:
            for day_data in parsed_details:
                detail = WorkoutPlanDetail(
                    day_order=day_data['day_order'],
                    title=day_data['title'],
                    day_type=day_data['day_type'],
                )
                detail.exercises = [
                    WorkoutPlanDetailEx(
                        exercise_id=ex['exercise_id'],
                        exercise_order=ex['exercise_order'],
                        sets=ex['sets'],
                        reps=ex['reps'],
                        weight_kg=ex['weight_kg'],
                        rest_seconds=ex['rest_seconds'],
                    )
                    for ex in day_data['exercises']
                ]
                plan.details.append(detail)

        db.session.add(plan)
        db.session.commit()
        return jsonify({'message': 'Workout plan created successfully', 'plan': plan.to_dict()}), 201

    plans = WorkoutPlan.query.filter_by(user_id=current_user.id).order_by(
        WorkoutPlan.priority.asc(),
        WorkoutPlan.id.asc()
    ).all()
    return jsonify({'plans': [p.to_dict() for p in plans]}), 200


@workout_bp.route('/workout-plans/<int:plan_id>', methods=['PUT', 'DELETE'])
@token_required
def handle_single_workout_plan(current_user, plan_id):
    plan = WorkoutPlan.query.filter_by(id=plan_id, user_id=current_user.id).first()
    if not plan:
        return jsonify({'error': 'Workout plan not found'}), 404

    if request.method == 'DELETE':
        db.session.delete(plan)
        db.session.commit()
        return jsonify({'message': 'Workout plan deleted successfully'}), 200

    data = request.get_json() or {}
    if 'name' in data and str(data['name']).strip():
        plan.name = str(data['name']).strip()
    if 'priority' in data:
        try:
            plan.priority = int(data['priority'])
        except (ValueError, TypeError):
            pass
    if 'length' in data:
        try:
            plan.length = max(1, int(data['length']))
        except (ValueError, TypeError):
            pass

    if 'details' in data:
        parsed_details, details_err = _parse_plan_details(data.get('details'))
        if details_err:
            return jsonify({'error': details_err}), 400
        if parsed_details and not any(d['day_type'] == 'WORKOUT' for d in parsed_details):
            return jsonify({'error': 'Plan must include at least one WORKOUT day'}), 400
        _sync_plan_details(plan, parsed_details)

    db.session.commit()
    return jsonify({'message': 'Workout plan updated successfully', 'plan': plan.to_dict()}), 200
