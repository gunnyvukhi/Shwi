"""
check_db.py
Script tiện ích dùng để kiểm tra dữ liệu đang được lưu trữ trong cơ sở dữ liệu (MySQL).

Cách sử dụng:
    python check_db.py                     # Hiển thị tổng quan toàn bộ DB: số lượng bản ghi các bảng, danh sách users & dữ liệu mẫu gần nhất
    python check_db.py --user <email/id>   # Xem chi tiết tất cả dữ liệu của 1 user cụ thể (logs, workout, meals, sleep, body...)
    python check_db.py --table <tên_bảng>  # Xem chi tiết các dòng trong một bảng cụ thể (users, step_logs, meal_logs, ...)
    python check_db.py --limit 10          # Giới hạn số dòng hiển thị (mặc định là 5)
    python check_db.py --raw "SQL_QUERY"   # Chạy câu lệnh SQL tuỳ ý để kiểm tra nhanh
"""

import sys
import os
import argparse
import json
from datetime import datetime, date
from sqlalchemy import text, inspect

# Đảm bảo đường dẫn import hoạt động đúng khi chạy script từ thư mục bất kỳ
current_dir = os.path.dirname(os.path.abspath(__file__))
if current_dir not in sys.path:
    sys.path.insert(0, current_dir)

from app import MySQLConnectionError, create_app
from models import (
    db, User, UserInfo, BodyConditionLog,
    Exercise, WorkoutPlan, WorkoutPlanDetail, WorkoutPlanDetailEx,
    WorkoutLog, WorkoutLogDetail, StepLog, SleepLog, MealLog
)

# Danh sách tất cả các models quản lý
TABLE_MODELS = {
    'users': User,
    'user_info': UserInfo,
    'body_condition_logs': BodyConditionLog,
    'exercises': Exercise,
    'workout_plans': WorkoutPlan,
    'workout_plan_details': WorkoutPlanDetail,
    'workout_plan_detail_ex': WorkoutPlanDetailEx,
    'workout_logs': WorkoutLog,
    'workout_log_details': WorkoutLogDetail,
    'step_logs': StepLog,
    'sleep_logs': SleepLog,
    'meal_logs': MealLog
}

def format_value(val):
    """Định dạng giá trị để hiển thị dễ đọc trên console.

    Input: val (giá trị bất kỳ cần định dạng).
    Output: Chuỗi ký tự đã định dạng để in ra console.
    """
    if val is None:
        return "-"
    if isinstance(val, (datetime, date)):
        return val.strftime("%Y-%m-%d %H:%M" if isinstance(val, datetime) else "%Y-%m-%d")
    if isinstance(val, (dict, list)):
        return json.dumps(val, ensure_ascii=False)
    if isinstance(val, float):
        return f"{val:.2f}"
    return str(val)

def print_separator(char="=", length=75):
    print(char * length)

def print_header(title):
    print_separator("=")
    print(f"  {title}")
    print_separator("=")

def print_table(headers, rows):
    """In dữ liệu dạng bảng căn chỉnh cột trên console.

    Input: headers (danh sách tên cột), rows (danh sách các dòng dữ liệu).
    Output: Không trả về (in bảng trực tiếp ra console).
    """
    if not rows:
        print("  (Không có dữ liệu)")
        return

    # Tính độ rộng lớn nhất của từng cột
    col_widths = [len(str(h)) for h in headers]
    for row in rows:
        for i, val in enumerate(row):
            str_val = str(format_value(val))
            # Cắt ngắn nếu quá dài
            if len(str_val) > 40:
                str_val = str_val[:37] + "..."
            col_widths[i] = max(col_widths[i], len(str_val))

    # In tiêu đề cột
    header_line = " | ".join(f"{headers[i]:<{col_widths[i]}}" for i in range(len(headers)))
    divider_line = "-+-".join("-" * col_widths[i] for i in range(len(headers)))
    print("  " + header_line)
    print("  " + divider_line)

    # In các dòng dữ liệu
    for row in rows:
        formatted_row = []
        for i, val in enumerate(row):
            str_val = str(format_value(val))
            if len(str_val) > 40:
                str_val = str_val[:37] + "..."
            formatted_row.append(f"{str_val:<{col_widths[i]}}")
        print("  " + " | ".join(formatted_row))

def show_database_overview(limit=5):
    """Hiển thị tổng quan cơ sở dữ liệu: thông tin kết nối, số bản ghi từng bảng, danh sách tài khoản và dữ liệu mẫu gần nhất.

    Input: limit (số dòng tối đa hiển thị ở phần xem trước mỗi bảng, mặc định 5).
    Output: Không trả về (in báo cáo tổng quan ra console).
    """
    engine = db.engine
    engine_name = engine.name
    url_str = str(engine.url)

    # Che mật khẩu nếu có trong chuỗi URL kết nối
    if "@" in url_str and ":" in url_str:
        try:
            prefix, rest = url_str.split("://", 1)
            creds, addr = rest.split("@", 1)
            user = creds.split(":")[0]
            url_str = f"{prefix}://{user}:****@{addr}"
        except Exception:
            pass

    print_header("THÔNG TIN KẾT NỐI DATABASE")
    print(f"  Loại Database  : {engine_name.upper()}")
    print(f"  Connection URL : {url_str}")

    print()
    print_header("THỐNG KÊ SỐ LƯỢNG BẢN GHI THEO BẢNG")
    counts = []
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())

    for t_name, model in TABLE_MODELS.items():
        if t_name in existing_tables:
            try:
                count = db.session.query(model).count()
                counts.append([t_name, count, "Đã khởi tạo"])
            except Exception as e:
                counts.append([t_name, "Lỗi", str(e)[:30]])
        else:
            counts.append([t_name, 0, "Chưa tạo bảng"])

    print_table(["Tên Bảng", "Số Bản Ghi", "Trạng Thái"], counts)

    # Hiển thị danh sách người dùng
    print()
    print_header("DANH SÁCH TÀI KHOẢN (USERS)")
    try:
        users = User.query.order_by(User.id.asc()).all()
        if not users:
            print("  [Thông báo] Chưa có tài khoản người dùng nào trong cơ sở dữ liệu.")
            print("  Gợi ý: Chạy lệnh `python seed.py` để nạp dữ liệu mẫu ban đầu.")
        else:
            user_rows = []
            for u in users:
                info = u.get_info()
                user_rows.append([
                    u.id,
                    u.email,
                    info.name or 'NPC',
                    u.role,
                    "✓ Đã xác thực" if u.is_verified else "✗ Chưa xác thực",
                    info.target_steps or 0,
                    u.created_at
                ])
            print_table(["ID", "Email", "Họ Tên", "Role", "Xác thực", "Mục tiêu bước", "Ngày tạo"], user_rows)
    except Exception as e:
        print(f"  [Lỗi khi đọc bảng users]: {e}")

    # Xem trước các bản ghi nhật ký gần nhất
    print()
    print_header(f"BẢN GHI MỚI NHẤT MỖI BẢNG (Tối đa {limit} dòng)")

    for t_name, model in TABLE_MODELS.items():
        if t_name in ['users', 'user_info']:
            continue
        if t_name not in existing_tables:
            continue

        print(f"\n  ► Bảng: {t_name}")
        try:
            records = model.query.order_by(model.id.desc()).limit(limit).all()
            if not records:
                print("    (Chưa có bản ghi nào)")
                continue

            # Lấy các cột chính
            sample = records[0]
            col_names = [c.name for c in sample.__table__.columns]
            headers = col_names[:6]  # Lấy tối đa 6 cột tiêu biểu
            rows = []
            for r in records:
                rows.append([getattr(r, col) for col in headers])
            print_table(headers, rows)
        except Exception as e:
            print(f"    [Lỗi đọc bảng {t_name}]: {e}")

    print()
    print_separator("=")
    print("  GỢI Ý CÁCH DÙNG THÊM:")
    print("    python check_db.py --user <email_hoặc_id>    # Xem tất cả dữ liệu của 1 user")
    print("    python check_db.py --table <tên_bảng>       # Xem chi tiết các dòng trong bảng")
    print("    python check_db.py --raw \"SELECT * FROM users\" # Chạy truy vấn SQL trực tiếp")
    print_separator("=")

def show_user_detail(user_identifier):
    """Hiển thị toàn bộ thông tin hồ sơ và các nhật ký gần nhất của một người dùng.

    Input: user_identifier (ID hoặc email của người dùng cần tra cứu).
    Output: Không trả về (in chi tiết người dùng ra console).
    """
    print_header(f"CHI TIẾT DỮ LIỆU CỦA USER: {user_identifier}")

    # Tìm theo ID hoặc Email
    user = None
    if str(user_identifier).isdigit():
        user = db.session.get(User, int(user_identifier))
    if not user:
        user = User.query.filter_by(email=str(user_identifier)).first()

    if not user:
        print(f"  [Không tìm thấy] Không có người dùng nào khớp với '{user_identifier}'.")
        return

    info = user.get_info()
    latest_body = user.latest_body_condition or {}

    print(f"  • User ID        : {user.id}")
    print(f"  • Email          : {user.email}")
    print(f"  • Họ và tên      : {info.name}")
    print(f"  • Quyền (Role)   : {user.role}")
    print(f"  • Đã xác thực OTP: {'Có' if user.is_verified else 'Chưa'}")
    print(f"  • Số điện thoại  : {info.phone or '-'}")
    print(f"  • Năm sinh / Tuổi: {info.yob or '-'} ({info.age} tuổi)")
    print(f"  • Giới tính      : {'Nữ' if info.gender == 1 else ('Khác' if info.gender == 2 else 'Nam')}")
    print(f"  • Mục tiêu thể lực: {'Giảm cân' if info.fitness_goal == 0 else ('Tăng cân' if info.fitness_goal == 1 else 'Duy trì')}")
    print(f"  • Cân nặng mt    : {info.target_weight or '-'} kg")
    print(f"  • Mục tiêu bước  : {info.target_steps or 0} bước/ngày")
    print(f"  • Cân nặng ht    : {latest_body.get('weight', '-')} kg")
    print(f"  • Chiều cao ht   : {latest_body.get('height', '-')} cm")
    print(f"  • Chỉ số BMI     : {latest_body.get('bmi', '-')}")
    print(f"  • Ngày tạo       : {user.created_at}")

    # Nhật ký bước chân
    print("\n  ► 5 Bản Ghi Bước Chân Gần Nhất (Step Logs):")
    steps = user.step_logs.order_by(StepLog.date.desc(), StepLog.id.desc()).limit(5).all()
    if steps:
        print_table(["ID", "Ngày", "Khung giờ", "Số Bước", "Cự Ly (km)", "Thời gian (phút)"],
                    [[s.id, s.date, s.time_label, s.steps, s.distance_km, s.time_walked_minutes] for s in steps])
    else:
        print("    (Không có dữ liệu bước chân)")

    # Nhật ký giấc ngủ
    print("\n  ► 5 Bản Ghi Giấc Ngủ Gần Nhất (Sleep Logs):")
    sleeps = user.sleep_logs.order_by(SleepLog.sleep_date.desc(), SleepLog.id.desc()).limit(5).all()
    if sleeps:
        print_table(["ID", "Ngày ngủ", "Thời Lượng", "Hiệu suất (%)", "Sâu/REM/Nhẹ (phút)"],
                    [[sl.id, sl.sleep_date, f"{sl.duration_minutes} phút ({sl.duration_minutes/60:.1f}h)", sl.sleep_efficiency, f"{sl.deep_sleep_minutes or 0}/{sl.rem_sleep_minutes or 0}/{sl.light_sleep_minutes or 0}"] for sl in sleeps])
    else:
        print("    (Không có dữ liệu giấc ngủ)")

    # Nhật ký bữa ăn
    print("\n  ► 5 Bữa Ăn Gần Nhất (Meal Logs):")
    meals = user.meal_logs.order_by(MealLog.datetime_eaten.desc(), MealLog.id.desc()).limit(5).all()
    if meals:
        print_table(["ID", "Ngày", "Giờ", "Bữa", "Tên Món", "Calo", "Carbs(g)", "Protein(g)", "Fat(g)"],
                    [[m.id, m.date_eaten, m.time_eaten, m.meal_type, m.meal_name, m.calories, m.carbs, m.protein, m.fat] for m in meals])
    else:
        print("    (Không có dữ liệu bữa ăn)")

    # Nhật ký buổi tập
    print("\n  ► 5 Buổi Tập Gần Nhất (Workout Logs):")
    workouts = user.workout_logs.order_by(WorkoutLog.workout_date.desc(), WorkoutLog.id.desc()).limit(5).all()
    if workouts:
        print_table(["ID", "Ngày", "Plan Detail ID", "Tên Buổi Tập", "Thời Lượng (phút)", "Số Bài Tập"],
                    [[w.id, w.workout_date, w.plan_detail_id, w.workout_name, w.duration_minutes, len(w.details)] for w in workouts])
    else:
        print("    (Không có dữ liệu buổi tập)")

    # Nhật ký chỉ số cơ thể
    print("\n  ► 5 Lần Ghi Nhận Chỉ Số Cơ Thể (Body Condition Logs):")
    bodies = user.body_condition_logs.order_by(BodyConditionLog.date.desc()).limit(5).all()
    if bodies:
        print_table(["ID", "Ngày", "Cân Nặng (kg)", "Chiều Cao (cm)", "BMI"],
                    [[b.id, b.date, b.weight, b.height, b.bmi] for b in bodies])
    else:
        print("    (Không có dữ liệu chỉ số cơ thể)")

def show_table_records(table_name, limit=20):
    """Hiển thị các dòng dữ liệu mới nhất của một bảng cụ thể.

    Input: table_name (tên bảng cần xem), limit (số dòng tối đa hiển thị, mặc định 20).
    Output: Không trả về (in dữ liệu bảng ra console).
    """
    table_name = table_name.lower().strip()
    if table_name not in TABLE_MODELS:
        valid_tables = ", ".join(TABLE_MODELS.keys())
        print(f"  [Lỗi] Bảng '{table_name}' không hợp lệ.")
        print(f"  Các bảng khả dụng: {valid_tables}")
        return

    model = TABLE_MODELS[table_name]
    print_header(f"DỮ LIỆU BẢNG '{table_name}' (Tối đa {limit} dòng)")

    try:
        records = model.query.order_by(model.id.desc()).limit(limit).all()
        if not records:
            print(f"  Bảng '{table_name}' hiện đang trống (0 bản ghi).")
            return

        columns = [c.name for c in model.__table__.columns]
        rows = []
        for r in records:
            rows.append([getattr(r, col) for col in columns])

        print_table(columns, rows)
        total_count = model.query.count()
        print(f"\n  Đang hiển thị {len(records)}/{total_count} bản ghi mới nhất.")
    except Exception as e:
        print(f"  [Lỗi truy vấn]: {e}")

def run_raw_sql(query):
    """Thực thi câu truy vấn SQL tùy ý và in kết quả ra console.

    Input: query (chuỗi câu lệnh SQL cần chạy).
    Output: Không trả về (in kết quả truy vấn hoặc thông báo thực thi ra console).
    """
    print_header("THỰC THI TRUY VẤN SQL")
    print(f"  Query: {query}\n")

    try:
        with db.engine.connect() as conn:
            result = conn.execute(text(query))
            if result.returns_rows:
                headers = list(result.keys())
                rows = [list(row) for row in result.fetchall()]
                print_table(headers, rows)
                print(f"\n  Tổng cộng: {len(rows)} dòng kết quả.")
            else:
                conn.commit()
                print("  Thực thi thành công (Không có dòng dữ liệu trả về).")
    except Exception as e:
        print(f"  [Lỗi SQL]: {e}")

def main():
    """Đọc tham số dòng lệnh và điều phối chế độ kiểm tra cơ sở dữ liệu tương ứng.

    Input: Không có (nhận tùy chọn từ dòng lệnh như --user, --table, --limit, --raw).
    Output: Không trả về (in kết quả kiểm tra cơ sở dữ liệu ra console).
    """
    parser = argparse.ArgumentParser(
        description="SHWI GYM DB INSPECTOR - Công cụ kiểm tra dữ liệu trong cơ sở dữ liệu."
    )
    parser.add_argument("--user", type=str, help="Email hoặc ID của user cần kiểm tra toàn bộ dữ liệu.")
    parser.add_argument("--table", type=str, help="Tên bảng muốn xem chi tiết (users, step_logs, meal_logs, ...).")
    parser.add_argument("--limit", type=int, default=None, help="Giới hạn số dòng hiển thị (Mặc định: 5 cho preview, 20 cho xem bảng).")
    parser.add_argument("--raw", type=str, help="Chạy câu truy vấn SQL thô (VD: 'SELECT * FROM users LIMIT 3').")

    args = parser.parse_args()

    try:
        app = create_app()
    except MySQLConnectionError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    with app.app_context():
        if args.raw:
            run_raw_sql(args.raw)
        elif args.user:
            show_user_detail(args.user)
        elif args.table:
            limit = args.limit if args.limit is not None else 20
            show_table_records(args.table, limit=limit)
        else:
            show_database_overview(limit=args.limit if args.limit is not None else 5)

if __name__ == '__main__':
    main()
