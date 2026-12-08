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
    },
  });

  const token = signToken(user);
  return ok(
    res,
    {
      token,
      user: { id: user.id, email: user.email, name: user.name },
    },
    201
  );
}

async function login(req, res) {
  const body = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({
    where: { email: body.email.toLowerCase() },
  });
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const token = signToken(user);
  return ok(res, {
    token,
    user: { id: user.id, email: user.email, name: user.name },
  });
}

async function me(req, res) {
  return ok(res, {
    user: {
      id: req.user.id,
      email: req.user.email,
      name: req.user.name,
    },
  });
}

module.exports = { register, login, me };
