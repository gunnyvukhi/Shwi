/**
 * ============================================================================
 * Tiện ích xử lý hồ sơ cá nhân, tối ưu URL Cloudinary & kiểm tra file tải lên
 * ============================================================================
 */

import { Cloudinary } from '@cloudinary/url-gen/instance/Cloudinary';
import { format, quality } from '@cloudinary/url-gen/actions/delivery';
import { fill, limitFit } from '@cloudinary/url-gen/actions/resize';
import { autoGravity } from '@cloudinary/url-gen/qualifiers/gravity';
import { ROOT_API } from '../services/apiClient';

export type ProfileTab = 'overview' | 'workouts' | 'metrics' | 'settings';
export type MediaVariant = 'avatar-sm' | 'avatar' | 'wallpaper' | 'raw';

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,/i;

const CLOUDINARY_UPLOAD_URL_RE = /^https?:\/\/res\.cloudinary\.com\/([^/]+)\/image\/upload\/(.+)$/i;
const CLOUDINARY_VERSION_SEGMENT_RE = /^v(\d+)$/;
const CLOUDINARY_TRANSFORM_PREFIX_RE = /^(?:c|w|h|f|q|g|e|dpr|ar|b|bo|r|t|l|u|o|fl)_/;

const cloudinaryInstanceCache = new Map<string, Cloudinary>();

function getCloudinaryInstance(cloudName: string): Cloudinary {
  let instance = cloudinaryInstanceCache.get(cloudName);
  if (!instance) {
    instance = new Cloudinary({
      cloud: { cloudName },
      url: { secure: true, analytics: false },
    });
    cloudinaryInstanceCache.set(cloudName, instance);
  }
  return instance;
}

/**
 * Tối ưu URL ảnh Cloudinary qua `@cloudinary/url-gen` (tự động chọn WebP/AVIF, nén tối ưu và cắt đúng kích thước).
 */
function buildOptimizedCloudinaryUrl(rawUrl: string, variant: MediaVariant): string {
  if (variant === 'raw') return rawUrl;

  const [basePart] = rawUrl.split('?', 1);
  const match = CLOUDINARY_UPLOAD_URL_RE.exec(basePart);
  if (!match) return rawUrl;

  try {
    const cloudName = match[1];
    const segments = match[2]
      .split('/')
      .map((s) => decodeURIComponent(s))
      .filter(Boolean);
    if (segments.length === 0) return rawUrl;

    let versionDigits: string | null = null;
    let versionIdx = -1;
    for (let i = 0; i < segments.length; i += 1) {
      const vMatch = CLOUDINARY_VERSION_SEGMENT_RE.exec(segments[i]);
      if (vMatch) {
        versionDigits = vMatch[1];
        versionIdx = i;
      }
    }

    let assetSegments: string[];
    if (versionIdx >= 0) {
      assetSegments = segments.slice(versionIdx + 1);
    } else {
      let idx = 0;
      while (
        idx < segments.length - 1 &&
        (segments[idx].includes(',') || CLOUDINARY_TRANSFORM_PREFIX_RE.test(segments[idx]))
      ) {
        idx += 1;
      }
      assetSegments = segments.slice(idx);
    }

    const publicIdWithExt = assetSegments.join('/');
    if (!publicIdWithExt) return rawUrl;

    const asset = getCloudinaryInstance(cloudName).image(publicIdWithExt);
    if (versionDigits) {
      asset.setVersion(versionDigits);
    } else {
      asset.setURLConfig({ secure: true, analytics: false, forceVersion: false });
    }

    if (variant === 'avatar-sm') {
      asset.resize(fill().width(128).height(128).gravity(autoGravity()));
    } else if (variant === 'avatar') {
      asset.resize(fill().width(320).height(320).gravity(autoGravity()));
    } else if (variant === 'wallpaper') {
      asset.resize(limitFit().width(1600));
    }

    asset.delivery(format('auto')).delivery(quality('auto'));
    return asset.toURL() || rawUrl;
  } catch {
    return rawUrl;
  }
}

/**
 * Đọc tham số tab từ query URL thành giá trị `ProfileTab` hợp lệ, mặc định về `'overview'`.
 */
export function parseProfileTab(raw: string | null): ProfileTab {
    if (raw === 'workouts' || raw === 'metrics' || raw === 'settings') {
        return raw;
    }
    return 'overview';
}

/**
 * Tạo 2 chữ cái viết tắt in hoa cho avatar từ tên hiển thị của người dùng.
 */
export function getInitials(name?: string | null): string {
    const cleaned = (name || '').trim();
    if (!cleaned) return 'AT';
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length === 1) {
        return parts[0].slice(0, 2).toUpperCase();
    }
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Chuẩn hóa URL ảnh hồ sơ (tối ưu ảnh Cloudinary theo kích thước hiển thị hoặc giữ nguyên URL ngoài / legacy).
 * - Input: `url` (đường dẫn ảnh thô hoặc null), `variant` ('avatar-sm' | 'avatar' | 'wallpaper' | 'raw').
 * - Output: URL ảnh tối ưu sẵn sàng hiển thị hoặc `null`.
 */
export function resolveMediaUrl(
    url: string | null | undefined,
    variant: MediaVariant = 'raw'
): string | null {
    const trimmed = (url || '').trim();
    if (!trimmed) return null;
    if (SAFE_DATA_IMAGE_RE.test(trimmed) || /^blob:/i.test(trimmed)) {
        return trimmed;
    }
    if (/^data:/i.test(trimmed) || trimmed.startsWith('//')) {
        return null;
    }
    if (/^https?:\/\//i.test(trimmed)) {
        return buildOptimizedCloudinaryUrl(trimmed, variant);
    }
    const origin = ROOT_API.replace(/\/api\/?$/i, '').replace(/\/+$/, '');
    const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return `${origin}${normalizedPath}`;
}

/**
 * Kiểm tra định dạng ảnh raster an toàn và dung lượng tối đa của file được chọn để tải lên.
 */
export function validateImageMediaFile(file: File): 'invalidType' | 'tooLarge' | null {
    const mime = (file.type || '').trim().toLowerCase();
    if (!mime || !ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
        return 'invalidType';
    }
    if (file.size > MAX_MEDIA_BYTES) {
        return 'tooLarge';
    }
    return null;
}
