'use strict';

const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const { AppError } = require('../utils/AppError');
const { prisma } = require('../config/db');

function signToken(user) {
  return jwt.sign(
    { sub: String(user.id), email: user.email, role: user.role || 'user' },
    env.jwtSecret,
    { expiresIn: '7d' }
  );
}

async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7) : null;
    const cookieToken = req.cookies?.token || null;
    const token = bearer || cookieToken;

    if (!token) throw new AppError('Authentication required', 401, 'UNAUTHORIZED');

    let payload;
    try {
      payload = jwt.verify(token, env.jwtSecret);
    } catch {
      throw new AppError('Invalid or expired token', 401, 'UNAUTHORIZED');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    });
    if (!user) throw new AppError('User not found', 401, 'UNAUTHORIZED');

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function requireAdmin(req, _res, next) {
  const { isAdminRole } = require('../services/adminAccess.service');
  if (!req.user || !isAdminRole(req.user.role)) {
    return next(new AppError('Admin access required', 403, 'FORBIDDEN'));
  }
  next();
}

module.exports = { signToken, requireAuth, requireAdmin };
