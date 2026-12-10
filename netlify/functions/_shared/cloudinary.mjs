import { randomUUID } from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { HttpError } from './http.mjs';

function config() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new HttpError(503, 'server_not_configured', 'Cloudinary server settings are not configured.');
  }
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true, urlAnalytics: false });
  return { cloudName, apiKey };
}

function cloudinaryErrorDetails(error) {
  const details = error?.error && typeof error.error === 'object' ? error.error : error;
  const status = details?.http_code || details?.statusCode || error?.http_code || error?.statusCode || null;
  const message = String(details?.message || error?.message || '')
    .replace(/https?:\/\/\S+/gi, '[URL redacted]')
    .replace(/\b(api_key|api_secret|signature|token|authorization)\b\s*[=:]\s*[^&\s,}]+/gi, '$1=[redacted]')
    .slice(0, 200);
  return {
    status,
    code: details?.code || error?.code || null,
    message: message || null,
  };
}

export function createUploadSignature(kind) {
  const { cloudName, apiKey } = config();
  const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET;
  if (!uploadPreset) {
    throw new HttpError(503, 'server_not_configured', 'Cloudinary upload preset is not configured.');
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const params = {
    asset_folder: 'mbbslms/lectures',
    public_id: `mbbslms/lectures/${kind}-${randomUUID()}`,
    timestamp,
    type: 'private',
    upload_preset: uploadPreset,
    overwrite: false,
  };
  return {
    cloudName,
    apiKey,
    params,
    signature: cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET),
  };
}

const MEDIA_POLICY = {
  audio: { formats: ['aac', 'm4a', 'mp3', 'ogg', 'opus', 'wav'], maxBytes: 95 * 1024 * 1024, resourceTypes: ['video'] },
  slides: { formats: ['pdf', 'ppt', 'pptx'], maxBytes: 50 * 1024 * 1024, resourceTypes: ['image', 'raw'] },
  video: { formats: ['m4v', 'mov', 'mp4', 'webm'], maxBytes: 95 * 1024 * 1024, resourceTypes: ['video'] },
};

export async function verifyLectureMedia(kind, submitted) {
  const policy = MEDIA_POLICY[kind];
  if (!policy) throw new HttpError(400, 'invalid_media', 'Unsupported lecture media type.');
  if (!submitted || typeof submitted !== 'object'
    || typeof submitted.assetId !== 'string'
    || !submitted.assetId
    || typeof submitted.publicId !== 'string'
    || !submitted.publicId.startsWith('mbbslms/lectures/')
    || typeof submitted.resourceType !== 'string'
    || !policy.resourceTypes.includes(submitted.resourceType)) {
    throw new HttpError(400, 'invalid_media', `A valid ${kind} upload is required.`);
  }

  config();
  let asset;
  try {
    asset = await cloudinary.api.resource_by_asset_id(submitted.assetId);
  } catch (error) {
    const details = cloudinaryErrorDetails(error);
    if (details.status === 404) throw new HttpError(400, 'invalid_media', `The uploaded ${kind} file could not be found in Cloudinary.`);
    console.error('Cloudinary asset verification failed:', details);
    const status = details.status ? ` (HTTP ${details.status})` : '';
    throw new HttpError(502, 'media_verification_failed', `Cloudinary could not verify the uploaded file${status}.`);
  }

  if (asset.asset_id !== submitted.assetId
    || asset.public_id !== submitted.publicId
    || asset.resource_type !== submitted.resourceType) {
    throw new HttpError(400, 'invalid_media', `The uploaded ${kind} file details do not match Cloudinary.`);
  }

  const format = String(asset.format || '').toLowerCase();
  if (asset.type !== 'private'
    || !policy.formats.includes(format)
    || !Number.isSafeInteger(asset.bytes)
    || asset.bytes <= 0
    || asset.bytes > policy.maxBytes
    || !asset.secure_url) {
    try {
      await cloudinary.uploader.destroy(asset.public_id, {
        resource_type: asset.resource_type,
        type: asset.type,
        invalidate: true,
      });
    } catch (error) {
      console.error('Rejected Cloudinary upload cleanup failed with status:', error.http_code || error.name || 'unknown');
      throw new HttpError(502, 'invalid_media_cleanup_failed', 'The uploaded file was rejected and could not be removed from Cloudinary.');
    }
    if (asset.type !== 'private') {
      throw new HttpError(400, 'invalid_media', `The uploaded ${kind} file must use private delivery in Cloudinary.`);
    }
    throw new HttpError(400, 'invalid_media', `The ${kind} file format or size is not allowed.`);
  }

  return {
    assetId: asset.asset_id,
    publicId: asset.public_id,
    secureUrl: asset.secure_url,
    resourceType: asset.resource_type,
    format,
    bytes: asset.bytes,
    originalFilename: asset.original_filename || submitted.originalFilename || '',
    durationSeconds: Number.isFinite(Number(asset.duration)) && Number(asset.duration) > 0 ? Number(asset.duration) : null,
  };
}

export async function deleteLectureMedia(mediaAssets) {
  config();
  const results = await Promise.allSettled(mediaAssets.map((asset) =>
    cloudinary.uploader.destroy(asset.publicId, {
      resource_type: asset.resourceType,
      type: 'private',
      invalidate: true,
    })));
  const failure = results.find((result) => result.status === 'rejected'
    || !['ok', 'not found'].includes(result.value?.result));
  if (failure) {
    console.error('Cloudinary lecture asset deletion failed with status:',
      failure.status === 'rejected'
        ? failure.reason?.http_code || failure.reason?.name || 'unknown'
        : failure.value?.result || 'unknown');
    throw new HttpError(502, 'media_delete_failed', 'A media file could not be deleted. The lecture record was kept; retry the deletion.');
  }
}

export function createPrivateMediaUrl(asset, expiresAt) {
  config();
  return cloudinary.utils.private_download_url(asset.publicId, asset.format, {
    expires_at: expiresAt,
    resource_type: asset.resourceType,
    type: 'private',
    attachment: false,
  });
}

/**
 * Reads an audio/video length from Cloudinary. Uploads saved before Cloudinary
 * reported a duration have `durationSeconds: null`, which used to block progress
 * tracking for that lecture forever.
 */
export async function fetchMediaDuration(asset) {
  if (!asset?.publicId && !asset?.assetId) return null;
  config();
  const attempts = [];
  if (asset.publicId) {
    attempts.push(() => cloudinary.api.resource(asset.publicId, {
      resource_type: asset.resourceType || 'video',
      type: 'private',
    }));
  }
  if (asset.assetId) attempts.push(() => cloudinary.api.resource_by_asset_id(asset.assetId));
  for (const attempt of attempts) {
    try {
      const resource = await attempt();
      const duration = Number(resource?.duration);
      if (Number.isFinite(duration) && duration > 0) return duration;
    } catch (error) {
      console.error('Cloudinary duration lookup failed:', cloudinaryErrorDetails(error));
    }
  }
  return null;
}
