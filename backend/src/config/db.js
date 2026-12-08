'use strict';

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
});

async function connectDb() {
  await prisma.$connect();
  console.log('[db] Connected to PostgreSQL');
}

module.exports = { prisma, connectDb };
