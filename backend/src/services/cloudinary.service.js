'use strict';

const { cloudinary, isCloudinaryConfigured } = require('../config/cloudinary');
const { env } = require('../config/env');
const { AppError } = require('../utils/AppError');

function mapCloudinaryError(err) {
  const message = String(err?.message || err || 'Cloudinary upload failed');
  if (/invalid cloud_name/i.test(message)) {
    return new AppError(
      `Invalid CLOUDINARY_CLOUD_NAME ("${env.cloudinary.cloudName}"). ` +
        'Use the Cloud name from Cloudinary Console → Settings → Product environment credentials ' +
        '(e.g. "dxxxxx", not your account display name).',
      401,
      'CLOUDINARY_INVALID_CLOUD_NAME'
    );
  }
  if (/invalid.*(api.?key|signature|authorization)/i.test(message) || err?.http_code === 401) {
    return new AppError(
      'Cloudinary authentication failed. Check CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.',
      401,
      'CLOUDINARY_AUTH'
    );
  }
  return new AppError(message, err?.http_code && err.http_code < 500 ? err.http_code : 502, 'CLOUDINARY_ERROR');
}

/**
 * Upload a remote provider asset into Cloudinary for durable storage.
 * Never invents fake URLs — fails clearly if Cloudinary is not configured
 * or the remote asset cannot be fetched.
 */
async function uploadFromUrl(remoteUrl, { folderSuffix = 'outputs', resourceType = 'auto' } = {}) {
  if (!isCloudinaryConfigured()) {
    throw new AppError(
      'Cloudinary is not configured. Set CLOUDINARY_* env vars to persist outputs.',
      503,
      'CLOUDINARY_NOT_CONFIGURED'
    );
  }
  if (!remoteUrl || !/^https?:\/\//i.test(remoteUrl)) {
    throw new AppError('Invalid remote media URL for Cloudinary upload', 400, 'INVALID_MEDIA_URL');
  }

  try {
    const result = await cloudinary.uploader.upload(remoteUrl, {
      folder: `${env.cloudinary.folder}/${folderSuffix}`,
      resource_type: resourceType,
      overwrite: false,
    });

    return {
      url: result.secure_url || result.url,
      publicId: result.public_id,
      resourceType: result.resource_type,
      bytes: result.bytes,
      format: result.format,
    };
  } catch (err) {
    throw mapCloudinaryError(err);
  }
}

async function uploadBuffer(buffer, { filename = 'upload', folderSuffix = 'inputs', resourceType = 'image' } = {}) {
  if (!isCloudinaryConfigured()) {
    throw new AppError(
      'Cloudinary is not configured. Set CLOUDINARY_* env vars to upload inputs.',
      503,
      'CLOUDINARY_NOT_CONFIGURED'
    );
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `${env.cloudinary.folder}/${folderSuffix}`,
        resource_type: resourceType,
        public_id: undefined,
        filename_override: filename,
      },
      (err, result) => {
        if (err) return reject(mapCloudinaryError(err));
        resolve({
          url: result.secure_url || result.url,
          publicId: result.public_id,
          resourceType: result.resource_type,
          bytes: result.bytes,
          format: result.format,
        });
      }
    );
    stream.end(buffer);
  });
}

module.exports = { uploadFromUrl, uploadBuffer };
