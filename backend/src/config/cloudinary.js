'use strict';

const { v2: cloudinary } = require('cloudinary');
const { env } = require('./env');

let configured = false;

function configureCloudinary() {
  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  if (!cloudName || !apiKey || !apiSecret) {
    configured = false;
    return false;
  }
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
  configured = true;
  return true;
}

function isCloudinaryConfigured() {
  return configured;
}

module.exports = { cloudinary, configureCloudinary, isCloudinaryConfigured };
