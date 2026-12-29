from datetime import datetime, timedelta, timezone
import os
from flask import Blueprint, request, jsonify
from sqlalchemy.orm import joinedload, selectinload
from models import (
    db, User, Exercise, WorkoutPlan, WorkoutPlanDetail, WorkoutPlanDetailEx,
    WorkoutLog, WorkoutLogDetail
)
from utils.auth_token_utils import token_required
from utils.datetime_utils import (
    parse_iso_datetime,
    parse_workout_date,
    resolve_today_date,
)
from utils.input_validation import clamp_int, get_json_dict, parse_bounded_int
from utils.workout_utils import (
    parse_exercise_metrics,
    parse_workout_status,
    select_primary_log,
)
from utils.realtime_events import publish_user_event

workout_bp = Blueprint('workout', __name__)


def _resolve_owned_plan_detail(user_id, raw_detail_id):
    """Kiểm tra và trả về WorkoutPlanDetail thuộc quyền sở hữu của user hiện tại.

    Input: user_id của người dùng và raw_detail_id cần kiểm tra.
    Output: Cặp (detail, None) nếu hợp lệ, hoặc (None, (lỗi, mã HTTP)) / (None, None) nếu bỏ trống.
    """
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
    """Kiểm tra hợp lệ và chuyển danh sách bài tập từ dữ liệu gửi lên thành các đối tượng WorkoutLogDetail.

    Input: raw_items là danh sách dict bài tập từ request và user_id để đối chiếu quyền sở hữu planDetailExId.
    Output: Cặp (danh sách WorkoutLogDetail, None) hoặc (None, thông báo lỗi).
    """
    if not isinstance(raw_items, list):
        return None, 'details must be a list'
    if len(raw_items) > 50:
        return None, 'details cannot exceed 50 exercises'

    exercise_ids = set()
    exercise_slugs = set()
    plan_ex_ids = set()
    normalized_rows = []

    for idx, item in enumerate(raw_items, start=1):
        if not isinstance(item, dict):
            return None, f'details[{idx - 1}] must be an object'

        raw_ex_id = item.get('exerciseId') if 'exerciseId' in item else item.get('exercise_id')
        ex_id = None
        if raw_ex_id is not None and str(raw_ex_id).strip() != '':
            try:
                ex_id = int(raw_ex_id)
            except (ValueError, TypeError):
                ex_id = None

        ex_slug = str(item.get('exerciseSlug') or item.get('slug') or '').strip()
        if ex_id is None and not ex_slug:
            if raw_ex_id is not None and str(raw_ex_id).strip() != '':
                return None, f'details[{idx - 1}].exerciseId must be a valid integer'
            return None, f'details[{idx - 1}] requires exerciseId or slug'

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

        metrics, metric_err = parse_exercise_metrics(item, 'details', idx)
        if metric_err:
            return None, metric_err

        if ex_id is not None:
            exercise_ids.add(ex_id)
        if ex_slug:
            exercise_slugs.add(ex_slug)

        raw_detail_note = item.get('note')
        safe_detail_note = (
            str(raw_detail_note).strip()[:1000]
            if isinstance(raw_detail_note, (str, int, float)) and not isinstance(raw_detail_note, bool)
            else None
        )
        normalized_rows.append({
            'exercise_id': ex_id,
            'slug': ex_slug,
            'plan_detail_ex_id': plan_ex_id,
            'note': safe_detail_note,
            **metrics,
        })

    by_id = (
        {ex.id: ex for ex in Exercise.query.filter(Exercise.id.in_(exercise_ids)).all()}
        if exercise_ids
        else {}
    )
    by_slug = (
        {ex.slug: ex for ex in Exercise.query.filter(Exercise.slug.in_(exercise_slugs)).all()}
        if exercise_slugs
        else {}
    )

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

    resolved_models = []
    for idx, row in enumerate(normalized_rows):
        matched = by_id.get(row['exercise_id']) if row['exercise_id'] is not None else None
        if matched is None and row['slug']:
            matched = by_slug.get(row['slug'])
        if matched is None:
            return None, f'Unknown exercise at details[{idx}]'

        resolved_models.append(WorkoutLogDetail(
            exercise_id=matched.id,
            plan_detail_ex_id=row['plan_detail_ex_id'],
            note=row['note'],
            exercise_order=row['exercise_order'],
            sets=row['sets'],
            reps=row['reps'],
            weight_kg=row['weight_kg'],
            rest_seconds=row['rest_seconds'],
        ))

    return resolved_models, None


def _delete_future_unfinished_logs(user_id, from_date, only_uncustomized=False):
    """Xóa các bản ghi WorkoutLog chưa hoàn thành từ ngày from_date trở về sau (tự động xóa chi tiết liên quan).

    Input: user_id, mốc ngày from_date và cờ only_uncustomized (chỉ xóa ngày chưa chỉnh tay nếu True).
    Output: Số lượng bản ghi đã đánh dấu xóa trong session.
    """
    query = WorkoutLog.query.filter(
        WorkoutLog.user_id == user_id,
        WorkoutLog.workout_date >= from_date,
        WorkoutLog.status != 'COMPLETED',
    )
    if only_uncustomized:
        query = query.filter(WorkoutLog.is_customized == False)  # noqa: E712
    rows = query.all()
    for row in rows:
        db.session.delete(row)
    return len(rows)


def _ensure_active_plan(user_id, today_date):
    """Đảm bảo user luôn có một WorkoutPlan đang kích hoạt kèm ngày activated_at hợp lệ nếu đã có kế hoạch.

    Input: user_id và today_date (ngày hiện tại làm mốc kích hoạt mặc định).
    Output: Đối tượng WorkoutPlan đang kích hoạt, hoặc None nếu user chưa có kế hoạch nào.
    """
    plan_options = (
        selectinload(WorkoutPlan.details)
        .selectinload(WorkoutPlanDetail.exercises)
        .joinedload(WorkoutPlanDetailEx.exercise)
    )
    active_plan = WorkoutPlan.query.options(plan_options).filter_by(
        user_id=user_id,
        is_active=True,
    ).order_by(WorkoutPlan.priority.asc(), WorkoutPlan.id.asc()).first()

    modified = False
    if active_plan is None:
        first_plan = WorkoutPlan.query.options(plan_options).filter_by(user_id=user_id).order_by(
            WorkoutPlan.priority.asc(),
            WorkoutPlan.id.asc(),
        ).first()
        if first_plan is None:
            return None
        first_plan.is_active = True
        first_plan.activated_at = today_date
        active_plan = first_plan
        modified = True
    elif active_plan.activated_at is None:
        active_plan.activated_at = today_date
        modified = True

    if modified:
        db.session.commit()
    return active_plan


def _materialize_schedule_range(user_id, start_date, end_date, today_date):
    """Lấy danh sách WorkoutLog trong khoảng [start_date, end_date] và tự động tạo các buổi PLANNED còn thiếu.

    Tự động điền buổi tập theo lịch kế hoạch đang kích hoạt cho các ngày >= today_date và >= activated_at;
    ngày nghỉ trong kế hoạch không tạo dòng WorkoutLog (không có bản ghi đồng nghĩa là ngày nghỉ).
    Input: user_id, ngày bắt đầu start_date, ngày kết thúc end_date và ngày hiện tại today_date.
    Output: Cặp (kế hoạch đang kích hoạt, dict ánh xạ ngày -> WorkoutLog chính của ngày đó).
    """
    active_plan = _ensure_active_plan(user_id, today_date)
    # Khóa bản ghi User trong transaction để tránh race condition tạo trùng PLANNED khi gọi đồng thời
    db.session.query(User.id).filter_by(id=user_id).with_for_update().first()

    log_options = (
        joinedload(WorkoutLog.plan_detail),
        selectinload(WorkoutLog.details).joinedload(WorkoutLogDetail.exercise),
    )

    def _load_by_date():
        rows = WorkoutLog.query.options(*log_options).filter(
            WorkoutLog.user_id == user_id,
            WorkoutLog.workout_date >= start_date,
            WorkoutLog.workout_date <= end_date,
        ).order_by(WorkoutLog.workout_date.asc(), WorkoutLog.id.asc()).all()
        grouped = {}
        for item in rows:
            if item.workout_date is None:
                continue
            grouped.setdefault(item.workout_date, []).append(item)
        return {d: select_primary_log(items) for d, items in grouped.items()}

    by_date = _load_by_date()

    if active_plan is not None and active_plan.details:
        sorted_details = sorted(active_plan.details, key=lambda d: d.day_order)
        total_days = len(sorted_details)
        if total_days > 0:
            anchor = active_plan.activated_at or today_date
            created_any = False
            curr = start_date
            while curr <= end_date:
                if curr >= today_date and curr >= anchor and curr not in by_date:
                    detail = sorted_details[(curr - anchor).days % total_days]
                    if (detail.day_type or 'WORKOUT').upper() == 'WORKOUT':
                        log_name = (detail.title or '').strip() or f'Day {detail.day_order}'
                        est_duration = max(45, len(detail.exercises) * 15)
                        planned = WorkoutLog(
                            user_id=user_id,
                            plan_detail_id=detail.id,
                            workout_date=curr,
                            workout_name=log_name,
                            duration_minutes=est_duration,
                            status='PLANNED',
                            is_customized=False,
                        )
                        planned.populate_from_plan_detail(detail)
                        db.session.add(planned)
                        created_any = True
                curr += timedelta(days=1)

            if created_any:
                db.session.commit()
                by_date = _load_by_date()

    return active_plan, by_date


# ==========================================
# Các endpoint nhật ký buổi tập (Workout Log)
# ==========================================

def _query_workout_logs_page(
    user_id,
    status=None,
    start_date=None,
    end_date=None,
    limit: int = 30,
    offset: int = 0,
) -> dict:
    """Truy vấn một trang nhật ký buổi tập kèm tổng số bản ghi và thông tin phân trang."""
    safe_limit = min(200, max(1, int(limit or 30)))
    safe_offset = max(0, int(offset or 0))

    query = WorkoutLog.query.filter_by(user_id=user_id)
    if status is not None:
        query = query.filter(WorkoutLog.status == status)
    if start_date is not None:
        query = query.filter(WorkoutLog.workout_date >= start_date)
    if end_date is not None:
        query = query.filter(WorkoutLog.workout_date <= end_date)

    total = query.count()
    logs = (
        query.options(
            joinedload(WorkoutLog.plan_detail),
            selectinload(WorkoutLog.details).joinedload(WorkoutLogDetail.exercise),
        )
        .order_by(
            WorkoutLog.workout_date.desc(),
            WorkoutLog.created_at.desc(),
            WorkoutLog.id.desc(),
        )
        .offset(safe_offset)
        .limit(safe_limit)
        .all()
    )

    loaded_count = safe_offset + len(logs)
    has_more = loaded_count < total
    return {
        'workoutLogs': [item.to_dict() for item in logs],
        'total': total,
        'limit': safe_limit,
        'offset': safe_offset,
        'hasMore': has_more,
        'nextOffset': loaded_count if has_more else None,
    }


@workout_bp.route('/workout', methods=['GET', 'POST'])
@token_required
def handle_workout(current_user):
    """Lấy danh sách nhật ký buổi tập có phân trang (GET) hoặc tạo mới bản ghi buổi tập/ngày nghỉ (POST).

    Input: current_user từ token; dữ liệu buổi tập từ request JSON (POST) hoặc status, startDate, endDate, limit, offset từ query URL (GET).
    Output: JSON bản ghi vừa tạo (HTTP 201) hoặc danh sách workoutLogs, thisWeekWorkouts và metadata phân trang (HTTP 200), hoặc lỗi 400/404.
    """
    if request.method == 'POST':
        data = get_json_dict(request)

        status, status_err = parse_workout_status(data.get('status'), default='COMPLETED')
        if status_err:
            return jsonify({'error': status_err}), 400

        raw_detail_id = data.get('planDetailId') if 'planDetailId' in data else data.get('plan_detail_id')
        plan_detail, detail_err = _resolve_owned_plan_detail(current_user.id, raw_detail_id)
        if detail_err:
            msg, status_code = detail_err
            return jsonify({'error': msg}), status_code

        name = data.get('workoutName') or data.get('workout_name')
        if not name and plan_detail is not None:
            name = plan_detail.title or 'Workout'
        if not name and status == 'REST':
            name = 'Rest Day'
        if not name or not str(name).strip():
            return jsonify({'error': 'workoutName is required'}), 400

        default_dur = 0 if status == 'REST' else 45
        duration = data.get('durationMinutes') if 'durationMinutes' in data else data.get('duration_minutes', default_dur)
        dur_val = parse_bounded_int(duration, 0 if status != 'COMPLETED' else 1, 720)
        if dur_val is None:
            return jsonify({
                'error': 'durationMinutes must be an integer between 1 and 720'
                if status == 'COMPLETED'
                else 'durationMinutes must be an integer between 0 and 720'
            }), 400

        raw_workout_date = data.get('workoutDate') if 'workoutDate' in data else data.get('workout_date')
        workout_date, date_err = parse_workout_date(raw_workout_date)
        if date_err:
            return jsonify({'error': date_err}), 400

        raw_created = data.get('createdAt') or data.get('created_at')
        created_at = parse_iso_datetime(raw_created)

        has_custom_details = 'details' in data or 'exercises' in data
        custom_details = None
        if has_custom_details and status != 'REST':
            raw_details = data.get('details') if 'details' in data else data.get('exercises')
            custom_details, details_err = _build_log_details(raw_details, current_user.id)
            if details_err:
                return jsonify({'error': details_err}), 400

        raw_note = data.get('note') if 'note' in data else data.get('notes')
        safe_note = str(raw_note)[:1000] if raw_note is not None else None

        log = WorkoutLog(
            user_id=current_user.id,
            plan_detail_id=None if status == 'REST' else (plan_detail.id if plan_detail else None),
            workout_date=workout_date,
            workout_name=str(name).strip()[:100],
            duration_minutes=0 if status == 'REST' else dur_val,
            status=status,
            is_customized=bool(data.get('isCustomized', False)),
            note=safe_note,
            created_at=created_at or datetime.now(timezone.utc),
        )
        if status == 'REST':
            log.details = []
        elif has_custom_details:
            log.details = custom_details
        elif plan_detail is not None:
            log.populate_from_plan_detail(plan_detail)

        db.session.add(log)
        db.session.commit()
        publish_user_event(
            current_user.id,
            'workout',
            'workout.created',
            date=log.workout_date.isoformat() if log.workout_date else None,
        )

        return jsonify({
            'message': 'Workout logged successfully',
            'log': log.to_dict(),
            'thisWeekWorkouts': current_user.get_this_week_workout_logs()
        }), 201

    limit = request.args.get('limit', 30, type=int) or 30
    offset = request.args.get('offset', 0, type=int) or 0
    if offset < 0:
        return jsonify({'error': 'offset must be a non-negative integer'}), 400

    parsed_status = None
    raw_status = request.args.get('status')
    if raw_status is not None and raw_status.strip() != '':
        parsed_status, status_err = parse_workout_status(raw_status)
        if status_err:
            return jsonify({'error': status_err}), 400

    start_d = None
    raw_start = request.args.get('startDate')
    if raw_start is not None and raw_start.strip() != '':
        start_d, start_err = parse_workout_date(raw_start)
        if start_err:
            return jsonify({'error': start_err}), 400

    end_d = None
    raw_end = request.args.get('endDate')
    if raw_end is not None and raw_end.strip() != '':
        end_d, end_err = parse_workout_date(raw_end)
        if end_err:
            return jsonify({'error': end_err}), 400

    page_data = _query_workout_logs_page(
        current_user.id,
        status=parsed_status,
        start_date=start_d,
        end_date=end_d,
        limit=limit,
        offset=offset,
    )

    return jsonify({
        **page_data,
        'thisWeekWorkouts': current_user.get_this_week_workout_logs(),
    }), 200


def _parse_schedule_range(raw_start, raw_end, today_date):
    """Kiểm tra và chuẩn hóa khoảng ngày [startDate, endDate] cho lịch tập (mặc định tuần hiện tại, tối đa 62 ngày).

    Input: raw_start, raw_end (giá trị thô từ request) và today_date (ngày hiện tại).
    Output: Bộ (start_date, end_date, None) nếu hợp lệ, hoặc (None, None, thông báo lỗi).
    """
    if raw_start is not None and str(raw_start).strip() != '':
        start_date, start_err = parse_workout_date(raw_start)
        if start_err or start_date is None:
            return None, None, 'startDate must be in YYYY-MM-DD format'
    else:
        start_date = today_date - timedelta(days=today_date.weekday())

    if raw_end is not None and str(raw_end).strip() != '':
        end_date, end_err = parse_workout_date(raw_end)
        if end_err or end_date is None:
            return None, None, 'endDate must be in YYYY-MM-DD format'
    else:
        end_date = start_date + timedelta(days=6)

    if start_date > end_date:
        return None, None, 'startDate must not be after endDate'
    if (end_date - start_date).days > 62:
        return None, None, 'Date range cannot exceed 62 days'

    return start_date, end_date, None


def _get_user_plans_with_details(user_id):
    """Lấy danh sách kế hoạch tập luyện của user kèm chi tiết ngày và bài tập theo thứ tự ưu tiên."""
    return WorkoutPlan.query.options(
        selectinload(WorkoutPlan.details)
        .selectinload(WorkoutPlanDetail.exercises)
        .joinedload(WorkoutPlanDetailEx.exercise)
    ).filter_by(user_id=user_id).order_by(
        WorkoutPlan.priority.asc(),
        WorkoutPlan.id.asc()
    ).all()


@workout_bp.route('/workout/schedule', methods=['GET'])
@token_required
def get_workout_schedule(current_user):
    """Lấy lịch tập theo khoảng ngày, tự động sinh các buổi tập dự kiến từ kế hoạch đang kích hoạt.

    Input: current_user từ token; tham số today, startDate, endDate từ query URL (mặc định tuần hiện tại, tối đa 62 ngày).
    Output: JSON thông tin kế hoạch đang bật và danh sách logs trong khoảng ngày (HTTP 200), hoặc lỗi 400.
    """
    today_date = resolve_today_date(request.args.get('today'))
    start_date, end_date, range_err = _parse_schedule_range(
        request.args.get('startDate'),
        request.args.get('endDate'),
        today_date,
    )
    if range_err:
        return jsonify({'error': range_err}), 400

    active_plan, by_date = _materialize_schedule_range(
        current_user.id, start_date, end_date, today_date
    )

    return jsonify({
        'startDate': start_date.isoformat(),
        'endDate': end_date.isoformat(),
        'today': today_date.isoformat(),
        'activePlanId': active_plan.id if active_plan else None,
        'activePlanActivatedAt': (
            active_plan.activated_at.isoformat()
            if active_plan and active_plan.activated_at
            else None
        ),
        'logs': [by_date[d].to_dict() for d in sorted(by_date.keys())],
    }), 200


@workout_bp.route('/workout/by-date/<string:date_str>', methods=['PUT'])
@token_required
def upsert_workout_by_date(current_user, date_str):
    """Thêm mới hoặc cập nhật nhật ký buổi tập cho một ngày cụ thể (không cho sửa đè buổi đã hoàn thành).

    Input: current_user từ token, date_str (YYYY-MM-DD) từ URL và thông tin buổi tập/ngày nghỉ từ request JSON.
    Output: JSON bản ghi buổi tập sau khi lưu kèm thisWeekWorkouts (HTTP 200), hoặc lỗi 400/404/409.
    """
    target_date, date_err = parse_workout_date(date_str)
    if date_err or target_date is None:
        return jsonify({'error': date_err or 'Invalid date format, expected YYYY-MM-DD'}), 400

    data = get_json_dict(request)
    status, status_err = parse_workout_status(data.get('status'), default='PLANNED')
    if status_err:
        return jsonify({'error': status_err}), 400

    existing_logs = WorkoutLog.query.filter_by(
        user_id=current_user.id,
        workout_date=target_date,
    ).order_by(WorkoutLog.id.asc()).all()

    if any((item.status or 'COMPLETED').upper() == 'COMPLETED' for item in existing_logs) and status != 'COMPLETED':
        return jsonify({'error': 'Cannot modify a completed workout log'}), 409

    target = select_primary_log(existing_logs)
    for extra in existing_logs:
        if extra is not target and (extra.status or 'COMPLETED').upper() != 'COMPLETED':
            db.session.delete(extra)

    is_new = target is None
    if is_new:
        target = WorkoutLog(
            user_id=current_user.id,
            workout_date=target_date,
            workout_name='Workout',
            duration_minutes=0,
            status=status,
        )
        db.session.add(target)

    if status == 'REST':
        raw_name = data.get('workoutName') if 'workoutName' in data else data.get('workout_name')
        target.status = 'REST'
        target.plan_detail_id = None
        target.workout_name = str(raw_name).strip()[:100] if raw_name and str(raw_name).strip() else 'Rest Day'
        target.duration_minutes = 0
        target.is_customized = bool(data.get('isCustomized', True))
        target.details = []
        if 'note' in data or 'notes' in data:
            raw_note = data.get('note') if 'note' in data else data.get('notes')
            target.note = str(raw_note)[:1000] if raw_note is not None else None
    else:
        prev_plan_detail_id = target.plan_detail_id
        has_plan_detail_key = 'planDetailId' in data or 'plan_detail_id' in data
        plan_detail = None

        if has_plan_detail_key:
            raw_detail_id = data.get('planDetailId') if 'planDetailId' in data else data.get('plan_detail_id')
            if raw_detail_id is None or str(raw_detail_id).strip() == '':
                target.plan_detail_id = None
            else:
                plan_detail, detail_err = _resolve_owned_plan_detail(current_user.id, raw_detail_id)
                if detail_err:
                    msg, status_code = detail_err
                    return jsonify({'error': msg}), status_code
                target.plan_detail_id = plan_detail.id

        has_custom_details = 'details' in data or 'exercises' in data
        custom_details = None
        if has_custom_details:
            raw_details = data.get('details') if 'details' in data else data.get('exercises')
            custom_details, details_err = _build_log_details(raw_details, current_user.id)
            if details_err:
                return jsonify({'error': details_err}), 400

        if 'durationMinutes' in data or 'duration_minutes' in data:
            raw_dur = data.get('durationMinutes') if 'durationMinutes' in data else data.get('duration_minutes')
            dur_val = parse_bounded_int(raw_dur, 1 if status == 'COMPLETED' else 0, 720)
            if dur_val is None:
                return jsonify({
                    'error': 'durationMinutes must be an integer between 1 and 720'
                    if status == 'COMPLETED'
                    else 'durationMinutes must be an integer between 0 and 720'
                }), 400
            target.duration_minutes = dur_val
        elif status == 'COMPLETED':
            if not target.duration_minutes or target.duration_minutes <= 0:
                target.duration_minutes = 45
        elif status == 'PLANNED':
            if has_custom_details:
                target.duration_minutes = max(45, len(custom_details) * 15) if custom_details else 0
            elif plan_detail is not None and (is_new or prev_plan_detail_id != plan_detail.id):
                target.duration_minutes = max(45, len(plan_detail.exercises) * 15)

        raw_name = data.get('workoutName') if 'workoutName' in data else data.get('workout_name')
        if raw_name is not None and str(raw_name).strip():
            target.workout_name = str(raw_name).strip()[:100]
        elif plan_detail is not None and (is_new or prev_plan_detail_id != plan_detail.id or not target.workout_name):
            target.workout_name = ((plan_detail.title or '').strip() or f'Day {plan_detail.day_order}')[:100]
        elif not target.workout_name:
            target.workout_name = 'Workout'

        if has_custom_details:
            target.details = custom_details
        elif plan_detail is not None and (
            is_new or prev_plan_detail_id != plan_detail.id or len(target.details) == 0
        ):
            target.details = []
            db.session.flush()
            target.populate_from_plan_detail(plan_detail)

        target.status = status
        if 'isCustomized' in data:
            target.is_customized = bool(data['isCustomized'])
        elif status == 'PLANNED':
            target.is_customized = True

        if 'note' in data or 'notes' in data:
            raw_note = data.get('note') if 'note' in data else data.get('notes')
            target.note = str(raw_note)[:1000] if raw_note is not None else None

    db.session.commit()
    publish_user_event(
        current_user.id,
        'workout',
        'workout.by_date_updated',
        date=target_date.isoformat(),
    )
    return jsonify({
        'message': 'Workout day saved successfully',
        'log': target.to_dict(),
        'thisWeekWorkouts': current_user.get_this_week_workout_logs(),
    }), 200


@workout_bp.route('/workout/<int:log_id>', methods=['PUT', 'DELETE'])
@token_required
def handle_single_workout(current_user, log_id):
    """Cập nhật (PUT) hoặc xóa (DELETE) một bản ghi buổi tập theo ID.

    Input: current_user từ token, log_id từ URL và các trường cần sửa từ request JSON (khi PUT).
    Output: JSON thông báo đã xóa hoặc bản ghi sau cập nhật (HTTP 200), hoặc lỗi 400/404.
    """
    log = WorkoutLog.query.filter_by(id=log_id, user_id=current_user.id).first()
    if not log:
        return jsonify({'error': 'Workout log not found'}), 404

    if request.method == 'DELETE':
        deleted_date = log.workout_date.isoformat() if log.workout_date else None
        db.session.delete(log)
        db.session.commit()
        publish_user_event(current_user.id, 'workout', 'workout.deleted', date=deleted_date)
        return jsonify({'message': 'Workout log deleted successfully'}), 200

    data = get_json_dict(request)

    if 'status' in data:
        next_status, status_err = parse_workout_status(data.get('status'))
        if status_err:
            return jsonify({'error': status_err}), 400
        log.status = next_status

    effective_status = (log.status or 'COMPLETED').upper()

    if 'isCustomized' in data:
        log.is_customized = bool(data['isCustomized'])

    if 'planDetailId' in data or 'plan_detail_id' in data:
        raw_detail_id = data.get('planDetailId') if 'planDetailId' in data else data.get('plan_detail_id')
        if raw_detail_id is None or str(raw_detail_id).strip() == '':
            log.plan_detail_id = None
        else:
            plan_detail, detail_err = _resolve_owned_plan_detail(current_user.id, raw_detail_id)
            if detail_err:
                msg, status_code = detail_err
                return jsonify({'error': msg}), status_code
            log.plan_detail_id = plan_detail.id

    if 'workoutName' in data or 'workout_name' in data:
        raw_name = data.get('workoutName') if 'workoutName' in data else data.get('workout_name')
        if not raw_name or not str(raw_name).strip():
            return jsonify({'error': 'workoutName cannot be empty'}), 400
        log.workout_name = str(raw_name).strip()[:100]

    if 'durationMinutes' in data or 'duration_minutes' in data:
        raw_dur = data.get('durationMinutes') if 'durationMinutes' in data else data.get('duration_minutes')
        dur_val = parse_bounded_int(raw_dur, 1 if effective_status == 'COMPLETED' else 0, 720)
        if dur_val is None:
            return jsonify({
                'error': 'durationMinutes must be an integer between 1 and 720'
                if effective_status == 'COMPLETED'
                else 'durationMinutes must be an integer between 0 and 720'
            }), 400
        log.duration_minutes = dur_val

    if 'workoutDate' in data or 'workout_date' in data:
        raw_date = data.get('workoutDate') if 'workoutDate' in data else data.get('workout_date')
        parsed_date, date_err = parse_workout_date(raw_date)
        if date_err:
            return jsonify({'error': date_err}), 400
        if parsed_date is None:
            return jsonify({'error': 'workoutDate cannot be empty'}), 400
        log.workout_date = parsed_date

    if 'note' in data or 'notes' in data:
        raw_note = data.get('note') if 'note' in data else data.get('notes')
        log.note = str(raw_note)[:1000] if raw_note is not None else None

    if 'details' in data or 'exercises' in data:
        raw_details = data.get('details') if 'details' in data else data.get('exercises')
        new_details, details_err = _build_log_details(raw_details, current_user.id)
        if details_err:
            return jsonify({'error': details_err}), 400
        log.details = new_details

    if effective_status == 'REST':
        log.duration_minutes = 0
        log.plan_detail_id = None
        log.details = []
    elif effective_status == 'COMPLETED' and (log.duration_minutes or 0) <= 0:
        return jsonify({'error': 'durationMinutes must be greater than 0 for COMPLETED workout'}), 400

    db.session.commit()
    publish_user_event(
        current_user.id,
        'workout',
        'workout.updated',
        date=log.workout_date.isoformat() if log.workout_date else None,
    )
    return jsonify({
        'message': 'Workout log updated successfully',
        'log': log.to_dict(),
        'thisWeekWorkouts': current_user.get_this_week_workout_logs()
    }), 200


# ==========================================
# Các endpoint danh mục bài tập
# ==========================================

def _ensure_exercises_seeded():
    """Tự động nạp danh mục bài tập mặc định nếu bảng exercises đang trống.

    Input: Không có.
    Output: Không trả về; tự động thêm dữ liệu mẫu vào cơ sở dữ liệu nếu cần.
    """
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
def list_exercises(_current_user):
    """Tìm kiếm và lọc danh sách bài tập trong danh mục theo từ khóa, nhóm cơ, thiết bị và cấp độ.

    Input: _current_user từ token; tham số q, category, equipment, level, muscle, limit từ query URL.
    Output: JSON danh sách exercises khớp điều kiện và tổng số kết quả (HTTP 200).
    """
    _ensure_exercises_seeded()

    q = (request.args.get('q') or '').strip().lower()[:100]
    category = (request.args.get('category') or '').strip().lower()[:50]
    equipment = (request.args.get('equipment') or '').strip().lower()[:50]
    level = (request.args.get('level') or '').strip().lower()[:30]
    muscle = (request.args.get('muscle') or '').strip().lower()[:50]
    limit = clamp_int(request.args.get('limit', 1000, type=int), 1000, 1, 2000)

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
# Hàm hỗ trợ & endpoint kế hoạch tập (Workout Plan)
# ==========================================

def _parse_plan_details(raw_details):
    """Kiểm tra hợp lệ và chuẩn hóa danh sách ngày tập (WorkoutPlanDetail) cùng các bài tập lồng nhau.

    Input: raw_details là danh sách cấu hình các ngày tập nhận từ request JSON.
    Output: Cặp (danh sách ngày đã chuẩn hóa sắp theo day_order, None) hoặc (None, thông báo lỗi).
    """
    if not isinstance(raw_details, list):
        return None, 'details must be a list'
    if len(raw_details) > 30:
        return None, 'details cannot exceed 30 days'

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
            day_order = parse_bounded_int(raw_order, 1, 30)
            if day_order is None:
                return None, f'details[{day_idx - 1}].dayOrder must be an integer between 1 and 30'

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
            if len(raw_ex_list) > 50:
                return None, f'details[{day_idx - 1}].exercises cannot exceed 50 items'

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

                metrics, metric_err = parse_exercise_metrics(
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
    """Đồng bộ danh sách ngày tập của kế hoạch an toàn theo ràng buộc thứ tự ngày, giữ lại ID cũ nếu khớp.

    Input: plan là đối tượng WorkoutPlan hiện tại và parsed_details là danh sách ngày đã chuẩn hóa.
    Output: Không trả về; cập nhật trực tiếp plan.details và plan.length trong session.
    """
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
            plan.details.remove(existing)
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
    """Lấy danh sách kế hoạch tập (GET) hoặc tạo mới một kế hoạch tập luyện (POST).

    Input: current_user từ token; name, priority, length, details, activate, today từ request JSON (POST) hoặc today từ query URL (GET).
    Output: JSON kế hoạch vừa tạo (HTTP 201) hoặc danh sách plans kèm activePlanId (HTTP 200), hoặc lỗi 400.
    """
    if request.method == 'POST':
        data = get_json_dict(request)
        name = data.get('name')
        if not name or not str(name).strip():
            return jsonify({'error': 'name is required'}), 400

        if 'priority' in data and data.get('priority') is not None:
            prio_parsed = parse_bounded_int(data.get('priority'), -10000, 10000)
            prio_val = prio_parsed if prio_parsed is not None else 1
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
            if not parsed_details or not any(d['day_type'] == 'WORKOUT' for d in parsed_details):
                return jsonify({'error': 'Plan must include at least one WORKOUT day'}), 400

        length = data.get('length', 1)
        length_val = clamp_int(length, 1, 1, 30)

        if parsed_details:
            length_val = len(parsed_details)

        today_date = resolve_today_date(data.get('today'))
        has_active = WorkoutPlan.query.filter_by(
            user_id=current_user.id,
            is_active=True,
        ).first() is not None
        should_activate = bool(data.get('activate')) or not has_active

        if should_activate:
            WorkoutPlan.query.filter_by(user_id=current_user.id).update({'is_active': False})

        plan = WorkoutPlan(
            user_id=current_user.id,
            name=str(name).strip()[:100],
            priority=prio_val,
            length=length_val,
            is_active=should_activate,
            activated_at=today_date if should_activate else None,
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
        if should_activate:
            _delete_future_unfinished_logs(current_user.id, today_date, only_uncustomized=False)
        db.session.commit()
        publish_user_event(current_user.id, 'workout', 'plan.created')
        return jsonify({'message': 'Workout plan created successfully', 'plan': plan.to_dict()}), 201

    today_date = resolve_today_date(request.args.get('today'))
    active_plan = _ensure_active_plan(current_user.id, today_date)
    plans = _get_user_plans_with_details(current_user.id)
    return jsonify({
        'plans': [p.to_dict() for p in plans],
        'activePlanId': active_plan.id if active_plan else None,
    }), 200


@workout_bp.route('/workout-plans/<int:plan_id>/activate', methods=['POST'])
@token_required
def activate_workout_plan(current_user, plan_id):
    """Kích hoạt một kế hoạch tập luyện làm kế hoạch chính, xóa các buổi chưa tập từ hôm nay và tạo lại lịch.

    Input: current_user từ token, plan_id từ URL và today, startDate, endDate tùy chọn từ JSON/query URL.
    Output: JSON kế hoạch đã bật, danh sách plans và lịch tập logs trong khoảng ngày (HTTP 200), hoặc lỗi 400/404.
    """
    plan = WorkoutPlan.query.filter_by(id=plan_id, user_id=current_user.id).first()
    if not plan:
        return jsonify({'error': 'Workout plan not found'}), 404

    data = get_json_dict(request)
    today_date = resolve_today_date(data.get('today') or request.args.get('today'))

    start_date, end_date, range_err = _parse_schedule_range(
        data.get('startDate') or request.args.get('startDate'),
        data.get('endDate') or request.args.get('endDate'),
        today_date,
    )
    if range_err:
        return jsonify({'error': range_err}), 400

    WorkoutPlan.query.filter_by(user_id=current_user.id).update({'is_active': False})
    plan.is_active = True
    plan.activated_at = today_date
    _delete_future_unfinished_logs(current_user.id, today_date, only_uncustomized=False)
    db.session.commit()

    _, by_date = _materialize_schedule_range(current_user.id, start_date, end_date, today_date)
    all_plans = _get_user_plans_with_details(current_user.id)
    matched_plan = next((p for p in all_plans if p.id == plan_id), None) or plan
    publish_user_event(current_user.id, 'workout', 'plan.activated')

    return jsonify({
        'message': 'Workout plan activated successfully',
        'plan': matched_plan.to_dict(),
        'plans': [p.to_dict() for p in all_plans],
        'activePlanId': matched_plan.id,
        'activePlanActivatedAt': matched_plan.activated_at.isoformat() if matched_plan.activated_at else None,
        'logs': [by_date[d].to_dict() for d in sorted(by_date.keys())],
    }), 200


@workout_bp.route('/workout-plans/<int:plan_id>', methods=['PUT', 'DELETE'])
@token_required
def handle_single_workout_plan(current_user, plan_id):
    """Cập nhật (PUT) hoặc xóa (DELETE) một kế hoạch tập luyện theo ID.

    Input: current_user từ token, plan_id từ URL và dữ liệu cập nhật/today từ request JSON hoặc query URL.
    Output: JSON kế hoạch sau cập nhật hoặc activePlanId kế tiếp sau khi xóa (HTTP 200), hoặc lỗi 400/404.
    """
    plan = WorkoutPlan.query.filter_by(id=plan_id, user_id=current_user.id).first()
    if not plan:
        return jsonify({'error': 'Workout plan not found'}), 404

    if request.method == 'DELETE':
        data = get_json_dict(request)
        today_date = resolve_today_date(request.args.get('today') or data.get('today'))
        was_active = bool(plan.is_active)

        db.session.delete(plan)
        db.session.flush()

        next_plan = None
        if was_active:
            _delete_future_unfinished_logs(current_user.id, today_date, only_uncustomized=False)
            next_plan = WorkoutPlan.query.filter_by(user_id=current_user.id).order_by(
                WorkoutPlan.priority.asc(),
                WorkoutPlan.id.asc(),
            ).first()
            if next_plan is not None:
                next_plan.is_active = True
                next_plan.activated_at = today_date
        else:
            next_plan = WorkoutPlan.query.filter_by(
                user_id=current_user.id,
                is_active=True,
            ).order_by(WorkoutPlan.priority.asc(), WorkoutPlan.id.asc()).first()

        db.session.commit()
        publish_user_event(current_user.id, 'workout', 'plan.deleted')
        return jsonify({
            'message': 'Workout plan deleted successfully',
            'activePlanId': next_plan.id if next_plan else None,
        }), 200

    data = get_json_dict(request)
    today_date = resolve_today_date(data.get('today') or request.args.get('today'))

    if 'name' in data:
        raw_plan_name = data.get('name')
        if not isinstance(raw_plan_name, str) or not raw_plan_name.strip():
            return jsonify({'error': 'name must be a non-empty string'}), 400
        plan.name = raw_plan_name.strip()[:100]
    if 'priority' in data:
        prio_parsed = parse_bounded_int(data.get('priority'), -10000, 10000)
        if prio_parsed is not None:
            plan.priority = prio_parsed
    if 'length' in data:
        plan.length = clamp_int(data['length'], plan.length, 1, 30)

    if 'details' in data:
        parsed_details, details_err = _parse_plan_details(data.get('details'))
        if details_err:
            return jsonify({'error': details_err}), 400
        if not parsed_details or not any(d['day_type'] == 'WORKOUT' for d in parsed_details):
            return jsonify({'error': 'Plan must include at least one WORKOUT day'}), 400
        _sync_plan_details(plan, parsed_details)
        if plan.is_active:
            _delete_future_unfinished_logs(current_user.id, today_date, only_uncustomized=True)

    db.session.commit()
    publish_user_event(current_user.id, 'workout', 'plan.updated')
    return jsonify({'message': 'Workout plan updated successfully', 'plan': plan.to_dict()}), 200
