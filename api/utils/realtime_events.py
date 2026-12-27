"""
============================================================================
Broker sự kiện thời gian thực (SSE Pub/Sub) cho đồng bộ đa thiết bị
============================================================================

Module này cung cấp hàng đợi pub/sub gọn nhẹ trong bộ nhớ tiến trình Flask
để đẩy sự kiện thay đổi dữ liệu (`/api/user/events`) tới mọi thiết bị hoặc tab
khác đang đăng nhập cùng tài khoản thông qua Server-Sent Events (SSE).
"""

import collections
import json
import queue
import threading
import time
from typing import Any

from flask import has_request_context, request

MAX_HISTORY_PER_USER = 50
MAX_SUBSCRIBER_QUEUE = 64
MAX_SUBSCRIBERS_PER_USER = 8
MAX_TOTAL_SUBSCRIBERS = 500
MAX_TRACKED_USERS = 2000


class TooManySubscribersError(RuntimeError):
    """Ném khi số lượng kết nối SSE vượt giới hạn cho phép."""

_lock = threading.Lock()
_subscribers: dict[int, set[queue.Queue]] = {}
_history: dict[int, collections.deque[dict[str, Any]]] = {}
_seq_by_user: dict[int, int] = {}


def extract_client_id() -> str | None:
    """Đọc mã phiên client (`X-Shwi-Client-Id`) từ request hiện tại nếu có.

    Input: Không có (lấy từ `flask.request.headers` khi đang trong ngữ cảnh request).
    Output: Chuỗi tối đa 64 ký tự hoặc `None`.
    """
    if not has_request_context():
        return None
    raw = request.headers.get('X-Shwi-Client-Id')
    if not raw:
        return None
    cleaned = raw.strip()[:64]
    return cleaned or None


def publish_user_event(
    user_id: int,
    domain: str,
    action: str,
    *,
    date: str | None = None,
    data: dict[str, Any] | None = None,
    client_id: str | None = None,
) -> dict[str, Any]:
    """Phát một sự kiện đồng bộ mới cho `user_id`, lưu vào lịch sử gần nhất và đẩy tới các kết nối SSE.

    Input: `user_id`, `domain`, `action`, cùng `date`, `data`, `client_id` tùy chọn.
    Output: Bản tin sự kiện đã gắn số thứ tự tăng dần `seq`.
    """
    resolved_client_id = (client_id or '').strip()[:64] or extract_client_id()
    ts_ms = int(time.time() * 1000)

    with _lock:
        seq = _seq_by_user.get(user_id, 0) + 1
        _seq_by_user[user_id] = seq

        event: dict[str, Any] = {
            'seq': seq,
            'domain': domain,
            'action': action,
            'ts': ts_ms,
        }
        if date:
            event['date'] = date
        if data:
            event['data'] = data
        if resolved_client_id:
            event['clientId'] = resolved_client_id

        buf = _history.get(user_id)
        if buf is None:
            if len(_history) >= MAX_TRACKED_USERS:
                inactive = [uid for uid in _history.keys() if uid not in _subscribers]
                for uid in inactive[:max(1, len(_history) - MAX_TRACKED_USERS + 1)]:
                    _history.pop(uid, None)
                    _seq_by_user.pop(uid, None)
            buf = collections.deque(maxlen=MAX_HISTORY_PER_USER)
            _history[user_id] = buf
        buf.append(event)

        listeners = list(_subscribers.get(user_id, ()))

    for q in listeners:
        try:
            q.put_nowait(event)
        except queue.Full:
            try:
                q.get_nowait()
            except queue.Empty:
                pass
            try:
                q.put_nowait(event)
            except queue.Full:
                pass

    return event


def subscribe_user_events(
    user_id: int,
    since_seq: int | None = None,
) -> tuple[queue.Queue, list[dict[str, Any]], int]:
    """Đăng ký hàng đợi nhận sự kiện SSE cho một người dùng và lấy các sự kiện bị lỡ kể từ `since_seq`.

    Input: `user_id` và `since_seq` (tùy chọn).
    Output: Bộ ba `(queue, missed_events, current_seq)`.
    Raises: TooManySubscribersError nếu vượt giới hạn kết nối trên mỗi user hoặc toàn hệ thống.
    """
    q: queue.Queue = queue.Queue(maxsize=MAX_SUBSCRIBER_QUEUE)
    with _lock:
        total_active = sum(len(s) for s in _subscribers.values())
        if total_active >= MAX_TOTAL_SUBSCRIBERS:
            raise TooManySubscribersError('Global SSE subscriber limit reached')

        bucket = _subscribers.get(user_id)
        if bucket is not None and len(bucket) >= MAX_SUBSCRIBERS_PER_USER:
            raise TooManySubscribersError('Per-user SSE subscriber limit reached')

        if bucket is None:
            bucket = set()
            _subscribers[user_id] = bucket
        bucket.add(q)

        current_seq = _seq_by_user.get(user_id, 0)
        if since_seq is not None and user_id in _history:
            missed = [dict(ev) for ev in _history[user_id] if ev['seq'] > since_seq]
        else:
            missed = []

    return q, missed, current_seq


def unsubscribe_user_events(user_id: int, q: queue.Queue) -> None:
    """Hủy đăng ký hàng đợi SSE khi client đóng kết nối.

    Input: `user_id` và `q` trả về từ `subscribe_user_events`.
    Output: Không trả về.
    """
    with _lock:
        bucket = _subscribers.get(user_id)
        if bucket is not None:
            bucket.discard(q)
            if not bucket:
                _subscribers.pop(user_id, None)


def format_sse_event(
    event_name: str,
    payload: dict[str, Any],
    event_id: int | None = None,
) -> str:
    """Định dạng một khung dữ liệu chuẩn Server-Sent Events (SSE).

    Input: `event_name`, `payload` dạng dict và `event_id` (tùy chọn).
    Output: Chuỗi khung SSE kết thúc bằng dòng trống kép.
    """
    encoded = json.dumps(payload, separators=(',', ':'), ensure_ascii=False)
    lines: list[str] = []
    if event_id is not None:
        lines.append(f'id: {event_id}')
    lines.append(f'event: {event_name}')
    lines.append(f'data: {encoded}')
    return '\n'.join(lines) + '\n\n'


def reset_realtime_broker() -> None:
    """Xóa toàn bộ trạng thái broker (chỉ dùng trong kiểm thử đơn vị)."""
    with _lock:
        _subscribers.clear()
        _history.clear()
        _seq_by_user.clear()
