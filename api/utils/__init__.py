"""
Gói tiện ích dùng chung của Backend Shwi Gym API.

Các hàm tiện ích được tổ chức theo từng module chuyên biệt để import trực tiếp,
tránh vòng lặp phụ thuộc (circular import) khi `models.py` sử dụng:
- `utils.auth_token_utils`: Xác thực email, OTP, JWT token và decorator `@token_required`.
- `utils.datetime_utils`: Đọc, chuẩn hóa và định dạng ngày, giờ, thời lượng.
- `utils.health_metrics_utils`: Tính BMI, ước tính bước chân và hiệu suất giấc ngủ.
- `utils.input_validation`: Ép kiểu an toàn và làm sạch dữ liệu đầu vào.
- `utils.nutrition_utils`: Danh mục món ăn, ước tính calo/macro và tính mục tiêu dinh dưỡng.
- `utils.profile_utils`: Chuẩn hóa hồ sơ, giải mã ảnh và tải media lên Cloudinary.
- `utils.workout_utils`: Chuẩn hóa bài tập, thông số tập luyện và chọn nhật ký chính.
"""
