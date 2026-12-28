/* Seeds/updates the subscription plans. Safe to run in any environment
 * (idempotent upserts; contains no demo data). */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const PLANS = [
  { code: 'USERS_5', nameAr: 'باقة ٥ مستخدمين', nameEn: '5 Users Plan', monthlyPriceEgp: 500, userLimit: 5, unitLimit: 300, allowExtraUsers: false, extraUserPriceEgp: 100, sortOrder: 1 },
  { code: 'USERS_12', nameAr: 'باقة ١٢ مستخدماً', nameEn: '12 Users Plan', monthlyPriceEgp: 1000, userLimit: 12, unitLimit: 1500, allowExtraUsers: false, extraUserPriceEgp: 100, sortOrder: 2 },
  { code: 'USERS_30', nameAr: 'باقة ٣٠ مستخدماً', nameEn: '30 Users Plan', monthlyPriceEgp: 2500, userLimit: 30, unitLimit: -1, allowExtraUsers: true, extraUserPriceEgp: 100, sortOrder: 3 },
];

async function main() {
  for (const p of PLANS) {
    await prisma.plan.upsert({ where: { code: p.code }, update: p, create: p });
  }
  console.log(`seeded ${PLANS.length} plans`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
