'use strict';

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const email = (process.argv[2] || 'tanmay.chamat@gmail.com').toLowerCase();
const password = process.argv[3] || 'Tanmoy3011d7$8';
const name = process.argv[4] || 'Tanmay';

async function main() {
  const prisma = new PrismaClient();
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.user.upsert({
      where: { email },
      create: {
        email,
        passwordHash,
        name,
        role: 'admin',
      },
      update: {
        passwordHash,
        role: 'admin',
        name,
      },
    });
    console.log(
      JSON.stringify(
        { ok: true, id: user.id, email: user.email, role: user.role },
        null,
        2
      )
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
