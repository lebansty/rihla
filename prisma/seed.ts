import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { seedDemo, DEMO_ACCOUNTS } from "../src/modules/admin/seed";

async function main() {
  const prisma = new PrismaClient();
  try {
    // Test data for local development and CI only. It wipes all activity, so it must never run on the live server.
    if (process.env.NODE_ENV === "production") {
      console.error("Refusing to seed: NODE_ENV is production. Test data is for local development and CI only.");
      process.exit(1);
    }
    const t0 = Date.now();
    const { trips } = await seedDemo(prisma);
    console.log(`Seeded test data: ${trips} trips in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    console.log("Test accounts (code = TEST_OTP_CODE when set, else printed in the server console):");
    for (const a of DEMO_ACCOUNTS) console.log(`  ${a.label.padEnd(13)} ${a.phone}  ${a.name}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
