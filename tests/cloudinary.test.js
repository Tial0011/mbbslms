import assert from 'node:assert/strict';
import test from 'node:test';
import { v2 as cloudinary } from 'cloudinary';
import { deleteLectureMedia, verifyLectureMedia } from '../netlify/functions/_shared/cloudinary.mjs';
import { ensureAudioDuration } from '../netlify/functions/_shared/lectures.mjs';

const CLOUDINARY_ENV = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];

function setTestCloudinaryEnv() {
  const previous = new Map(CLOUDINARY_ENV.map((key) => [key, process.env[key]]));
  process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
  process.env.CLOUDINARY_API_KEY = 'test-key';
  process.env.CLOUDINARY_API_SECRET = 'test-secret';
  return () => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test('media verification looks up raw PPTX uploads by asset ID and validates the returned metadata', async () => {
  const restoreEnv = setTestCloudinaryEnv();
  const originalResourceByAssetId = cloudinary.api.resource_by_asset_id;
  const publicId = 'mbbslms/lectures/slides-test.pptx';
  const assetId = 'asset-test';
  let resourceArgs;
  cloudinary.api.resource_by_asset_id = (...args) => {
    resourceArgs = args;
    return Promise.resolve({
      asset_id: assetId,
      public_id: publicId,
      resource_type: 'raw',
      type: 'private',
      format: 'pptx',
      bytes: 42,
      secure_url: 'https://res.cloudinary.com/test-cloud/raw/private/slides-test.pptx',
    });
  };

  try {
    const asset = await verifyLectureMedia('slides', { assetId, publicId, resourceType: 'raw' });
    assert.deepEqual(resourceArgs, [assetId]);
    assert.equal(asset.resourceType, 'raw');
    assert.equal(asset.format, 'pptx');
  } finally {
    cloudinary.api.resource_by_asset_id = originalResourceByAssetId;
    restoreEnv();
  }
});

test('audio duration verification requests media metadata and backfills existing lectures', async () => {
  const restoreEnv = setTestCloudinaryEnv();
  const originalResourceByAssetId = cloudinary.api.resource_by_asset_id;
  const assetId = 'audio-asset-test';
  const publicId = 'mbbslms/lectures/audio-test';
  let resourceArgs;
  let savedFields;
  cloudinary.api.resource_by_asset_id = (...args) => {
    resourceArgs = args;
    return Promise.resolve({
      asset_id: assetId,
      public_id: publicId,
      resource_type: 'video',
      type: 'private',
      format: 'mp3',
      bytes: 42,
      secure_url: 'https://res.cloudinary.com/test-cloud/video/private/audio-test.mp3',
      duration: 123.5,
    });
  };

  const lecture = {
    audio: { assetId, publicId, resourceType: 'video' },
  };
  try {
    const duration = await ensureAudioDuration({ update: async (fields) => { savedFields = fields; } }, lecture);
    assert.deepEqual(resourceArgs, [assetId, { media_metadata: true }]);
    assert.equal(duration, 123.5);
    assert.deepEqual(savedFields, { 'audio.durationSeconds': 123.5 });
    assert.equal(lecture.audio.durationSeconds, 123.5);
  } finally {
    cloudinary.api.resource_by_asset_id = originalResourceByAssetId;
    restoreEnv();
  }
});

test('nested Cloudinary not-found errors report a missing uploaded file', async () => {
  const restoreEnv = setTestCloudinaryEnv();
  const originalResourceByAssetId = cloudinary.api.resource_by_asset_id;
  cloudinary.api.resource_by_asset_id = () => Promise.reject({
    error: { http_code: 404, message: 'Resource not found' },
  });

  try {
    await assert.rejects(
      verifyLectureMedia('audio', {
        assetId: 'asset-test',
        publicId: 'mbbslms/lectures/audio-test',
        resourceType: 'video',
      }),
      (error) => {
        assert.equal(error.status, 400);
        assert.equal(error.code, 'invalid_media');
        assert.match(error.message, /could not be found in Cloudinary/);
        return true;
      },
    );
  } finally {
    cloudinary.api.resource_by_asset_id = originalResourceByAssetId;
    restoreEnv();
  }
});

test('private media deletion passes options as the second Cloudinary v2 argument', async () => {
  const restoreEnv = setTestCloudinaryEnv();
  const originalDestroy = cloudinary.uploader.destroy;
  const publicId = 'mbbslms/lectures/audio-test';
  let destroyArgs;
  cloudinary.uploader.destroy = (...args) => {
    destroyArgs = args;
    return Promise.resolve({ result: 'ok' });
  };

  try {
    await deleteLectureMedia([{ publicId, resourceType: 'video' }]);
    assert.deepEqual(destroyArgs, [publicId, { resource_type: 'video', type: 'private', invalidate: true }]);
  } finally {
    cloudinary.uploader.destroy = originalDestroy;
    restoreEnv();
  }
});
