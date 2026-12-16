'use strict';

const express = require('express');
const multer = require('multer');
const { asyncHandler } = require('../utils/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const generation = require('../controllers/generation.controller');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (!file.mimetype.startsWith('image/')) {
      return cb(new Error('Only image uploads are allowed'));
    }
    cb(null, true);
  },
});

const router = express.Router();

router.use(requireAuth);

router.get('/provider', asyncHandler(generation.providerMeta));
router.get('/usage', asyncHandler(generation.usage));
router.post('/promo/estimate', asyncHandler(generation.estimatePromo));
router.post('/:id/retry-scenes', asyncHandler(generation.retryPromo));
router.post('/:id/cancel', asyncHandler(generation.cancel));
router.get('/', asyncHandler(generation.list));
router.post('/', upload.single('image'), asyncHandler(generation.create));
router.get('/:id', asyncHandler(generation.getOne));

module.exports = router;
