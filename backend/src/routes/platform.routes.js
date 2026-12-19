'use strict';

const express = require('express');
const multer = require('multer');
const { asyncHandler } = require('../utils/asyncHandler');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const chat = require('../controllers/chat.controller');
const platform = require('../controllers/platform.controller');
const finance = require('../controllers/finance.controller');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    const okType =
      file.mimetype.startsWith('image/') ||
      file.mimetype === 'application/pdf' ||
      file.mimetype.startsWith('text/');
    if (!okType) return cb(new Error('Only image, PDF, or text uploads are allowed'));
    cb(null, true);
  },
});

const router = express.Router();

router.get('/plans', asyncHandler(platform.listPlans));
router.get('/templates', asyncHandler(platform.listTemplates));

router.use(requireAuth);
router.get('/chat/conversations', asyncHandler(chat.listConversations));
router.post('/chat/conversations', asyncHandler(chat.createConversation));
router.get('/chat/conversations/:id', asyncHandler(chat.getConversation));
router.post('/chat/messages', upload.array('files', 4), asyncHandler(chat.sendMessage));
router.get('/chat/capabilities', asyncHandler(chat.capabilities));
router.get('/chat/models', asyncHandler(chat.chatModels));
router.get('/wallet', asyncHandler(chat.wallet));
router.post('/billing/checkout', asyncHandler(platform.createCheckout));
router.post('/billing/verify', asyncHandler(platform.verifyCheckout));
router.get('/billing/history', asyncHandler(platform.billingHistory));
router.post('/billing/cancel', asyncHandler(platform.cancelBilling));
router.get('/profile', asyncHandler(platform.profile));
router.patch('/profile', asyncHandler(platform.updateProfile));
router.get('/generations/:id/events', asyncHandler(platform.jobEvents));

router.use('/admin/platform', requireAdmin);
router.get('/admin/platform/overview', asyncHandler(platform.adminOverview));
router.get('/admin/platform/business', asyncHandler(platform.adminBusiness));
router.patch('/admin/platform/business', asyncHandler(platform.adminBusiness));
router.get('/admin/platform/users', asyncHandler(platform.adminUsers));
router.get('/admin/platform/plans', asyncHandler(platform.adminPlans));
router.post('/admin/platform/plans', asyncHandler(platform.adminUpsertPlan));
router.get('/admin/platform/packages', asyncHandler(platform.adminPackages));
router.post('/admin/platform/packages', asyncHandler(platform.adminPackages));
router.get('/admin/platform/credits', asyncHandler(platform.adminCreditTxns));
router.get('/admin/platform/payments', asyncHandler(platform.adminPayments));
router.get('/admin/platform/routing', asyncHandler(platform.adminRouting));
router.patch('/admin/platform/routing', asyncHandler(platform.adminRouting));
router.post('/admin/platform/models/discover', asyncHandler(platform.adminDiscoverModels));
router.post('/admin/platform/models/verify', asyncHandler(platform.adminVerifyModel));
router.get('/admin/platform/wallets', asyncHandler(platform.adminWallets));
router.post('/admin/platform/wallets', asyncHandler(platform.adminWallets));
router.get('/admin/platform/profit', asyncHandler(platform.adminProfit));
router.get('/admin/platform/templates', asyncHandler(platform.adminTemplates));
router.post('/admin/platform/templates', asyncHandler(platform.adminTemplates));
router.patch('/admin/platform/models/pricing', asyncHandler(platform.adminModelPricing));

// Finance, Infrastructure, Smart Routing, Pricing History, and Media Storage
router.get('/admin/platform/expenses', asyncHandler(finance.listExpenses));
router.post('/admin/platform/expenses', asyncHandler(finance.createExpense));
router.patch('/admin/platform/expenses/:id', asyncHandler(finance.updateExpense));
router.delete('/admin/platform/expenses/:id', asyncHandler(finance.deleteExpense));
router.get('/admin/platform/infrastructure', asyncHandler(finance.getInfrastructure));
router.patch('/admin/platform/infrastructure', asyncHandler(finance.patchInfrastructure));
router.get('/admin/platform/smart-routing', asyncHandler(finance.getSmartRouting));
router.patch('/admin/platform/smart-routing', asyncHandler(finance.patchSmartRouting));
router.get('/admin/platform/pricing-history', asyncHandler(finance.getPricingHistory));
router.get('/admin/platform/media', asyncHandler(finance.getMediaSummary));
router.post('/admin/platform/media/cleanup', asyncHandler(finance.runMediaCleanup));

module.exports = router;
