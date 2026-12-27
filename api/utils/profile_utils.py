"""
============================================================================
Tiện ích xử lý hồ sơ người dùng, ảnh Base64 & lưu trữ Cloudinary
============================================================================

File này làm gì:
- Chuẩn hóa mã mục tiêu thể hình (`fitnessGoal`) và giới tính (`gender`) từ text hoặc số.
- Nhận diện phần mở rộng ảnh an toàn qua magic bytes, MIME type hoặc tên file.
- Giải mã chuỗi ảnh Base64 / data-URI và tải/xóa ảnh avatar & ảnh bìa trực tiếp trên Cloudinary.

Đầu vào (Input):
- Giá trị thô của mục tiêu (`fitnessGoal`) hoặc giới tính (`gender`) từ request.
- Dữ liệu nhị phân file ảnh (`file_bytes`, `filename`, `mimetype`), hoặc chuỗi ảnh Base64/data-URI.
- Cấu hình Cloudinary (`cloud_name`, `api_key`, `api_secret`, `preset`, `folder`).

Đầu ra (Output):
- Mã chuẩn `0 | 1 | 2 | None` (hoặc giá trị đánh dấu lỗi `INVALID_FITNESS_GOAL` / `INVALID_GENDER` nếu không hợp lệ).
- Đuôi file ảnh an toàn (`'.jpg' | '.png' | '.webp' | '.gif' | None`).
- Bộ `(bytes | None, mimetype, error_message | None)` sau giải mã Base64, URL ảnh HTTPS từ Cloudinary,
  hoặc `public_id` trích từ URL Cloudinary.

Các hàm chính:
- `detect_image_ext`: Xác định đuôi ảnh hợp lệ dựa trên chữ ký byte đầu file hoặc MIME type.
- `parse_fitness_goal`: Chuẩn hóa mục tiêu thể hình (`0` giảm cân, `1` tăng cân, `2` giữ cân).
- `parse_gender_value`: Chuẩn hóa giới tính (`0` nam, `1` nữ, `2` khác).
- `decode_base64_image_payload`: Giải mã chuỗi Base64 (có hoặc không có tiền tố `data:image/...;base64,`).
- `upload_to_cloudinary`: Tải ảnh lên Cloudinary bằng SDK chính thức (hỗ trợ cả ký API Secret và unsigned preset).
- `extract_cloudinary_public_id`: Tách `public_id` từ URL Cloudinary để phục vụ ghi đè/xóa ảnh cũ.
- `delete_from_cloudinary`: Xóa ảnh trên Cloudinary theo URL khi người dùng xóa hoặc đổi ảnh khác.
============================================================================
"""
import base64
import io
import os
import re
from urllib.parse import unquote

import cloudinary.uploader

MAX_MEDIA_BYTES = 5 * 1024 * 1024
INVALID_FITNESS_GOAL = object()
INVALID_GENDER = object()

_CLOUDINARY_UPLOAD_RE = re.compile(
    r'^https?://res\.cloudinary\.com/([^/]+)/image/upload/(.+)$',
    re.IGNORECASE,
)
_CLOUDINARY_VERSION_RE = re.compile(r'^v\d+$')
_CLOUDINARY_TRANSFORM_PREFIX_RE = re.compile(
    r'^(?:c|w|h|f|q|g|e|dpr|ar|b|bo|r|t|l|u|o|fl)_'
)


def detect_image_ext(file_bytes: bytes, filename: str = '', mimetype: str = '') -> str | None:
    """Xác định phần mở rộng ảnh an toàn chỉ dựa trên chữ ký byte đầu tệp (magic bytes).

    Input: file_bytes (nội dung nhị phân của ảnh); filename/mimetype giữ cho tương thích chữ ký hàm nhưng không tin cậy fallback.
    Output: đuôi tệp ảnh hợp lệ ('.jpg', '.png', '.webp', '.gif') hoặc None nếu không hợp lệ.
    """
    if not file_bytes:
        return None
    if file_bytes.startswith(b'\xff\xd8\xff'):
        return '.jpg'
    if file_bytes.startswith(b'\x89PNG\r\n\x1a\n'):
        return '.png'
    if file_bytes.startswith((b'GIF87a', b'GIF89a')):
        return '.gif'
    if len(file_bytes) >= 12 and file_bytes[:4] == b'RIFF' and file_bytes[8:12] == b'WEBP':
        return '.webp'
    return None


def parse_fitness_goal(val):
    """Chuyển đổi mã hoặc chuỗi mục tiêu thể hình sang mã số chuẩn.

    Input: val là giá trị thô (số hoặc chuỗi) đại diện cho mục tiêu thể hình.
    Output: 0 (giảm cân), 1 (tăng cân), 2 (giữ cân), None nếu thiếu, hoặc INVALID_FITNESS_GOAL nếu sai.
    """
    if val is None:
        return None
    val_str = str(val).strip().lower()
    if not val_str:
        return INVALID_FITNESS_GOAL
    if val_str in {'0', 'lose', 'lose weight', 'lose_weight', 'loss', 'cut'}:
        return 0
    if val_str in {'1', 'gain', 'gain weight', 'gain_weight', 'build muscle', 'build_muscle', 'bulk'}:
        return 1
    if val_str in {'2', 'maintain', 'maintain fitness', 'maintain_fitness', 'keep'}:
        return 2
    try:
        parsed = int(val)
        return parsed if parsed in (0, 1, 2) else INVALID_FITNESS_GOAL
    except (ValueError, TypeError):
        return INVALID_FITNESS_GOAL


def parse_gender_value(val):
    """Chuyển đổi mã hoặc chuỗi giới tính sang mã số chuẩn (0, 1, 2).

    Input: val là giá trị thô (số hoặc chuỗi) đại diện cho giới tính.
    Output: 0 (nam), 1 (nữ), 2 (khác), None nếu thiếu, hoặc INVALID_GENDER nếu sai.
    """
    if val is None:
        return None
    try:
        val_str = str(val).strip().lower()
        if val_str in ['0', 'male', 'nam', 'm']:
            return 0
        if val_str in ['1', 'female', 'nữ', 'nu', 'f']:
            return 1
        if val_str in ['2', 'other', 'khác', 'khac']:
            return 2
        parsed = int(val)
        return parsed if parsed in (0, 1, 2) else INVALID_GENDER
    except (ValueError, TypeError):
        return INVALID_GENDER


def decode_base64_image_payload(raw_data: str | None) -> tuple[bytes | None, str, str | None]:
    """Giải mã chuỗi ảnh Base64 (dạng thô hoặc kèm tiền tố data-URI) thành dữ liệu nhị phân.

    Input: raw_data (str | None) là chuỗi ảnh Base64 gửi lên.
    Output: bộ (bytes ảnh | None, chuỗi mimetype, thông báo lỗi | None).
    """
    if not raw_data:
        return None, '', None
    detected_mimetype = ''
    payload = raw_data
    if ',' in payload:
        header, payload = payload.split(',', 1)
        if 'data:' in header and ';base64' in header:
            detected_mimetype = header.split('data:', 1)[1].split(';', 1)[0]
    try:
        return base64.b64decode(payload), detected_mimetype, None
    except Exception:
        return None, detected_mimetype, 'Invalid base64 image payload'


def extract_cloudinary_public_id(url: str | None, expected_cloud_name: str | None = None) -> str | None:
    """Trích xuất `public_id` từ URL Cloudinary để phục vụ xóa hoặc ghi đè ảnh.

    Input: url (đường dẫn ảnh hiện tại), expected_cloud_name (tên cloud kỳ vọng, tùy chọn).
    Output: chuỗi `public_id` trên Cloudinary hoặc `None` nếu URL không phải ảnh Cloudinary hợp lệ.
    """
    if not url or not isinstance(url, str):
        return None
    clean_url = url.strip().split('?', 1)[0]
    match = _CLOUDINARY_UPLOAD_RE.match(clean_url)
    if not match:
        return None

    cloud, remainder = match.groups()
    if expected_cloud_name and cloud != expected_cloud_name.strip():
        return None

    segments = [seg for seg in unquote(remainder).split('/') if seg]
    if not segments:
        return None

    # Nếu có phân đoạn version (v123456), toàn bộ phần sau nó chính là public_id kèm đuôi file
    version_idx = -1
    for idx, seg in enumerate(segments):
        if _CLOUDINARY_VERSION_RE.match(seg):
            version_idx = idx
    if version_idx >= 0:
        asset_segments = segments[version_idx + 1:]
    else:
        idx = 0
        while idx < len(segments) - 1 and (
            ',' in segments[idx] or _CLOUDINARY_TRANSFORM_PREFIX_RE.match(segments[idx])
        ):
            idx += 1
        asset_segments = segments[idx:]

    if not asset_segments:
        return None

    joined = '/'.join(asset_segments)
    public_id = re.sub(r'\.[a-zA-Z0-9]+$', '', joined)
    return public_id or None


def upload_to_cloudinary(
    file_bytes: bytes,
    filename: str,
    cloud_name: str,
    api_key: str | None,
    api_secret: str | None,
    preset: str = '',
    folder: str = 'shwi/users',
    public_id: str | None = None,
) -> str:
    """Tải dữ liệu ảnh lên Cloudinary qua Cloudinary SDK (hỗ trợ cả ký API Secret và unsigned preset).

    Input: file_bytes (dữ liệu ảnh), filename, cloud_name, api_key, api_secret, preset, folder và public_id tùy chọn.
    Output: chuỗi URL ảnh HTTPS trên Cloudinary.
    """
    stream = io.BytesIO(file_bytes)
    stream.name = os.path.basename(filename or 'upload.jpg')

    if api_key and api_secret:
        options: dict = {
            'resource_type': 'image',
            'allowed_formats': ['jpg', 'jpeg', 'png', 'webp', 'gif'],
            'folder': folder,
            'overwrite': True,
            'invalidate': True,
            'unique_filename': public_id is None,
            'cloud_name': cloud_name,
            'api_key': api_key,
            'api_secret': api_secret,
            'timeout': 15,
        }
        if public_id:
            options['public_id'] = public_id
        res_data = cloudinary.uploader.upload(stream, **options)
    elif preset:
        res_data = cloudinary.uploader.unsigned_upload(
            stream,
            preset,
            resource_type='image',
            folder=folder,
            cloud_name=cloud_name,
            timeout=15,
        )
    else:
        raise RuntimeError("Cloudinary credentials are not configured")

    if not isinstance(res_data, dict):
        raise RuntimeError("Unexpected response from Cloudinary upload")
    url = res_data.get('secure_url') or res_data.get('url')
    if not url:
        raise RuntimeError(res_data.get('error', {}).get('message', 'Cloudinary upload failed'))
    return str(url)


def delete_from_cloudinary(
    url: str | None,
    cloud_name: str | None,
    api_key: str | None,
    api_secret: str | None,
    allowed_folder_prefix: str | None = None,
) -> bool:
    """Xóa ảnh cũ trên Cloudinary nếu đủ thông tin xác thực và thuộc đúng thư mục sở hữu của user.

    Input: url ảnh cần xóa, thông số Cloudinary và allowed_folder_prefix giới hạn phạm vi public_id được phép xóa.
    Output: True nếu xóa thành công hoặc ảnh không tồn tại; False nếu bỏ qua, sai chủ sở hữu hoặc lỗi.
    """
    if not (cloud_name and api_key and api_secret):
        return False
    public_id = extract_cloudinary_public_id(url, expected_cloud_name=cloud_name)
    if not public_id:
        return False
    if allowed_folder_prefix:
        prefix = allowed_folder_prefix.strip('/') + '/'
        if not public_id.startswith(prefix):
            return False
    try:
        res = cloudinary.uploader.destroy(
            public_id,
            resource_type='image',
            invalidate=True,
            cloud_name=cloud_name,
            api_key=api_key,
            api_secret=api_secret,
            timeout=10,
        )
        return isinstance(res, dict) and res.get('result') in ('ok', 'not found')
    except Exception:
        return False
