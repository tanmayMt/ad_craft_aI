'use strict';

const crypto = require('crypto');
const { prisma } = require('../config/db');
const { env } = require('../config/env');

function isR2Configured() {
  const r2 = env.r2 || {};
  return Boolean(r2.accountId && r2.accessKeyId && r2.secretAccessKey && r2.bucketName);
}

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function signR2Request({ method, objectKey, contentType = 'application/octet-stream', body = Buffer.alloc(0) }) {
  const { accountId, accessKeyId, secretAccessKey, bucketName } = env.r2;
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${bucketName}/${encodeURI(objectKey).replace(/^\/+/, '')}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const payloadHash = sha256Hex(body);

  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: `https://${host}${canonicalUri}`,
    headers: {
      'Content-Type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
  };
}

/**
 * Upload a Buffer to Cloudflare R2 and record metadata in MediaAsset.
 */
async function uploadToR2({ buffer, objectKey, mimeType = 'application/octet-stream', userId = null, jobId = null, retentionDays = 30 }) {
  if (!isR2Configured()) {
    throw new Error('Cloudflare R2 is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME.');
  }
  const { url, headers } = signR2Request({
    method: 'PUT',
    objectKey,
    contentType: mimeType,
    body: buffer,
  });
  const res = await fetch(url, { method: 'PUT', headers, body: buffer });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`R2 upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const basePublic = (env.r2.publicUrl || '').replace(/\/+$/, '');
  const publicUrl = basePublic ? `${basePublic}/${objectKey.replace(/^\/+/, '')}` : url;
  const expiresAt = retentionDays > 0 ? new Date(Date.now() + retentionDays * 86400000) : null;

  const asset = await prisma.mediaAsset.create({
    data: {
      userId,
      jobId,
      storageProvider: 'r2',
      objectKey,
      publicUrl,
      mimeType,
      sizeBytes: buffer.length,
      retentionDays,
      expiresAt,
    },
  });

  return asset;
}

async function deleteFromR2(objectKey) {
  if (!isR2Configured()) return false;
  const { url, headers } = signR2Request({ method: 'DELETE', objectKey });
  const res = await fetch(url, { method: 'DELETE', headers });
  return res.ok || res.status === 404;
}

async function getStorageSummary() {
  const [agg, byProvider, expiredCount] = await Promise.all([
    prisma.mediaAsset.aggregate({
      where: { deletedAt: null },
      _count: { id: true },
      _sum: { sizeBytes: true },
    }),
    prisma.mediaAsset.groupBy({
      by: ['storageProvider'],
      where: { deletedAt: null },
      _count: { id: true },
      _sum: { sizeBytes: true },
    }),
    prisma.mediaAsset.count({
      where: { deletedAt: null, expiresAt: { lte: new Date() } },
    }),
  ]);

  return {
    r2Configured: isR2Configured(),
    totalFiles: agg._count.id || 0,
    totalBytes: agg._sum.sizeBytes || 0,
    totalGb: Math.round(((agg._sum.sizeBytes || 0) / (1024 ** 3)) * 10000) / 10000,
    expiredFiles: expiredCount,
    byProvider: byProvider.map((p) => ({
      provider: p.storageProvider,
      files: p._count.id,
      bytes: p._sum.sizeBytes || 0,
    })),
  };
}

async function cleanupExpiredAssets() {
  const expired = await prisma.mediaAsset.findMany({
    where: { deletedAt: null, expiresAt: { lte: new Date() } },
    take: 100,
  });

  let deleted = 0;
  for (const asset of expired) {
    if (asset.storageProvider === 'r2') {
      await deleteFromR2(asset.objectKey).catch(() => false);
    }
    await prisma.mediaAsset.update({
      where: { id: asset.id },
      data: { deletedAt: new Date() },
    });
    deleted += 1;
  }

  return { cleaned: deleted };
}

module.exports = {
  isR2Configured,
  uploadToR2,
  deleteFromR2,
  getStorageSummary,
  cleanupExpiredAssets,
};
