import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

const prisma = new PrismaClient({ adapter });

async function main() {
  await prisma.tenant.upsert({
    where: { slug: "acwd-demo" },
    update: {},
    create: {
      slug: "acwd-demo",
      name: "ACWD Demo",
      config: {
        connector: "acwd",
        acwdApiBaseUrl: process.env.ACWD_API_BASE_URL,
      },
    },
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
