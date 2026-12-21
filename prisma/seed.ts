import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { seedDemo, DEMO_ACCOUNTS } from "../src/modules/admin/seed";

async function main() {
  const prisma = new PrismaClient();
  try {
    if (process.argv.includes("--if-empty") && (await prisma.user.count()) > 0) {
      console.log("Database already has data — skipping seed (use `npm run seed` or Admin → Reset demo to re-seed).");
      return;
    }
    const t0 = Date.now();
    const { trips } = await seedDemo(prisma);
    console.log(`Seeded demo data: ${trips} trips in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    console.log("Demo accounts (OTP 123456 in demo mode):");
    for (const a of DEMO_ACCOUNTS) console.log(`  ${a.label.padEnd(13)} ${a.phone}  ${a.name}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
