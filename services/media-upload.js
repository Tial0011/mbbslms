import { getUploadSignature } from './lecturer-api.js';

const MIB = 1024 * 1024;
export const MEDIA_RULES = {
  audio: {
    accept: '.aac,.m4a,.mp3,.ogg,.opus,.wav,audio/*',
    extensions: ['aac', 'm4a', 'mp3', 'ogg', 'opus', 'wav'],
    maxBytes: 95 * MIB,
    maxLabel: '95 MB',
    mimeTypes: ['application/octet-stream', 'audio/aac', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/opus', 'audio/wav', 'audio/x-m4a', 'audio/x-wav'],
  },
  slides: {
    accept: '.pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    extensions: ['pdf', 'ppt', 'pptx'],
    maxBytes: 50 * MIB,
    maxLabel: '50 MB',
    mimeTypes: ['application/octet-stream', 'application/pdf', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  },
  video: {
    accept: '.m4v,.mov,.mp4,.webm,video/*',
    extensions: ['m4v', 'mov', 'mp4', 'webm'],
    maxBytes: 95 * MIB,
    maxLabel: '95 MB',
    mimeTypes: ['application/octet-stream', 'video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v'],
  },
};

export function validateMediaFile(kind, file) {
  const rule = MEDIA_RULES[kind];
  if (!rule) throw new Error('Unsupported media type.');
  if (!file || file.size <= 0) throw new Error('Choose a non-empty file.');
  if (file.size > rule.maxBytes) throw new Error(`${kind === 'slides' ? 'Slides' : kind} must be ${rule.maxLabel} or smaller.`);
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!rule.extensions.includes(extension)) throw new Error(`This ${kind} file format is not supported.`);
  if (file.type && !rule.mimeTypes.includes(file.type)) throw new Error(`The selected file does not appear to be a supported ${kind} format.`);
}

export async function uploadMedia(kind, file, onProgress = () => {}) {
  validateMediaFile(kind, file);
  const signed = await getUploadSignature(kind);
  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', signed.apiKey);
  formData.append('signature', signed.signature);
  for (const [key, value] of Object.entries(signed.params)) formData.append(key, String(value));

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/auto/upload`);
    xhr.timeout = 15 * 60 * 1000;
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100));
    });
    xhr.addEventListener('error', () => reject(new Error('Upload failed because of a network error. Check your connection and retry.')));
    xhr.addEventListener('abort', () => reject(new Error('Upload was cancelled.')));
    xhr.addEventListener('timeout', () => reject(new Error('Upload timed out. Check your connection and retry.')));
    xhr.addEventListener('load', () => {
      let payload;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        reject(new Error('Cloudinary returned an unreadable response.'));
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(payload.error?.message || 'Cloudinary could not upload this file.'));
        return;
      }
      resolve({
        assetId: payload.asset_id,
        publicId: payload.public_id,
        secureUrl: payload.secure_url,
        resourceType: payload.resource_type,
        format: payload.format,
        bytes: payload.bytes,
        originalFilename: file.name,
        durationSeconds: Number.isFinite(payload.duration) ? payload.duration : null,
      });
    });
    xhr.send(formData);
  });
}
