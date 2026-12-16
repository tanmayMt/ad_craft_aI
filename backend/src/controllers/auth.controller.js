'use strict';

const { z } = require('zod');
const bcrypt = require('bcryptjs');
const { prisma } = require('../config/db');
const { signToken } = require('../middleware/auth');
const { AppError } = require('../utils/AppError');
const { ok } = require('../utils/response');

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  name: z.string().max(120).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function adminEmails() {
  return String(process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function resolveRole(email) {
  return adminEmails().includes(email.toLowerCase()) ? 'admin' : 'user';
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role || 'user',
  };
}

async function register(req, res) {
  const body = registerSchema.parse(req.body);
  const email = body.email.toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) throw new AppError('Email already registered', 409, 'EMAIL_EXISTS');

  const passwordHash = await bcrypt.hash(body.password, 12);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      name: body.name || '',
      role: resolveRole(email),
    },
  });

  const { ensureSignupGrant } = require('../services/credits.service');
  await ensureSignupGrant(user.id);

  const token = signToken(user);
  return ok(res, { token, user: publicUser(user) }, 201);
}

async function login(req, res) {
  const body = loginSchema.parse(req.body);
  const email = body.email.toLowerCase();
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  // Keep admin flag in sync with ADMIN_EMAILS without wiping other data
  const desiredRole = resolveRole(email);
  if (user.role !== desiredRole && desiredRole === 'admin') {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { role: 'admin' },
    });
  }

  const token = signToken(user);
  return ok(res, { token, user: publicUser(user) });
}

async function me(req, res) {
  return ok(res, { user: publicUser(req.user) });
}

module.exports = { register, login, me };
