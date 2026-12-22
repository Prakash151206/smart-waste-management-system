import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
import dotenv from "dotenv";
import { resolve } from "node:path";

dotenv.config({ path: resolve(process.cwd(), "..", ".env") });

if (process.env.NODE_ENV === "production") {
  throw new Error("The development seed cannot run in production.");
}

const prisma = new PrismaClient();
const demoPassword = "RecycleDemo1!";

const categories = [
  { name: "Plastic", slug: "plastic", pointRate: 2 },
  { name: "Paper", slug: "paper", pointRate: 1 },
  { name: "Glass", slug: "glass", pointRate: 1 },
  { name: "Metal", slug: "metal", pointRate: 3 },
  { name: "E-waste", slug: "e-waste", pointRate: 5 },
  { name: "Organic", slug: "organic", pointRate: 1 },
  { name: "Hazardous", slug: "hazardous", pointRate: 0 }
];

const guideItems = [
  { name: "Milk packet", slug: "plastic", recyclable: true, preparation: "Rinse, dry, and flatten the packet.", searchTerms: "milk pouch milk bag" },
  { name: "Newspaper", slug: "paper", recyclable: true, preparation: "Keep dry and bundle with other paper.", searchTerms: "newsprint paper" },
  { name: "Glass bottle", slug: "glass", recyclable: true, preparation: "Empty and rinse. Keep broken glass separate and wrapped.", searchTerms: "jar glass container" },
  { name: "Aluminium can", slug: "metal", recyclable: true, preparation: "Rinse and crush if safe to do so.", searchTerms: "tin can soda can" },
  { name: "Mobile phone", slug: "e-waste", recyclable: true, preparation: "Remove personal data and take to an authorized e-waste center.", searchTerms: "phone electronics charger" },
  { name: "Vegetable scraps", slug: "organic", recyclable: true, preparation: "Keep separate from packaging and non-organic waste.", searchTerms: "food waste compost" },
  { name: "Used battery", slug: "hazardous", recyclable: true, preparation: "Do not place in household waste; keep terminals protected and use an authorized drop-off.", searchTerms: "cell battery hazardous" }
];

async function seed() {
  const passwordHash = await hash(demoPassword, 12);

  for (const category of categories) {
    await prisma.wasteCategory.upsert({
      where: { slug: category.slug },
      update: { name: category.name, pointRate: category.pointRate },
      create: category
    });
  }

  for (const item of guideItems) {
    const category = await prisma.wasteCategory.findUniqueOrThrow({ where: { slug: item.slug } });
    await prisma.wasteGuideItem.upsert({
      where: { name: item.name },
      update: {
        categoryId: category.id,
        recyclable: item.recyclable,
        preparation: item.preparation,
        searchTerms: item.searchTerms
      },
      create: {
        name: item.name,
        categoryId: category.id,
        recyclable: item.recyclable,
        preparation: item.preparation,
        searchTerms: item.searchTerms
      }
    });
  }

  const accounts = [
    { fullName: "Demo User", email: "household@recycleconnect.local", role: "USER" },
    { fullName: "Demo Municipal Officer", email: "municipal@recycleconnect.local", role: "MUNICIPAL" },
    { fullName: "Demo Administrator", email: "admin@recycleconnect.local", role: "ADMIN" }
  ];

  for (const account of accounts) {
    const user = await prisma.user.upsert({
      where: { email: account.email },
      update: { fullName: account.fullName, role: account.role, passwordHash },
      create: { ...account, passwordHash }
    });

    if (account.role === "MUNICIPAL") {
      const office = await prisma.municipalOffice.upsert({
        where: { id: "seed-municipal-office" },
        update: { name: "Local Municipal Office", department: "Waste & Sanitation Department", address: "1 Civic Center Road", phone: "+91-1800-100-200", email: "municipaloffice@recycleconnect.local" },
        create: { id: "seed-municipal-office", name: "Local Municipal Office", department: "Waste & Sanitation Department", address: "1 Civic Center Road", phone: "+91-1800-100-200", email: "municipaloffice@recycleconnect.local" }
      });
      await prisma.user.update({ where: { id: user.id }, data: { municipalOfficeId: office.id } });
      const center = await prisma.recyclingCenter.upsert({
        where: { managerId: user.id },
        update: { name: "RecycleConnect Demonstration Center" },
        create: { name: "RecycleConnect Demonstration Center", managerId: user.id }
      });
      for (const category of categories) {
        const wasteCategory = await prisma.wasteCategory.findUniqueOrThrow({ where: { slug: category.slug } });
        await prisma.centerMaterial.upsert({
          where: { recyclingCenterId_wasteCategoryId: { recyclingCenterId: center.id, wasteCategoryId: wasteCategory.id } },
          update: {},
          create: { recyclingCenterId: center.id, wasteCategoryId: wasteCategory.id }
        });
      }
    }
  }

  const rewards = [
    { id: "seed-reward-tote", name: "Reusable tote bag", description: "A durable bag for everyday shopping.", pointsCost: 100 },
    { id: "seed-reward-transit", name: "Transit pass credit", description: "Support a lower-carbon trip in your community.", pointsCost: 250 },
    { id: "seed-reward-tree", name: "Community tree planting", description: "Contribute to a neighborhood greening project.", pointsCost: 50 }
  ];
  for (const reward of rewards) {
    await prisma.reward.upsert({ where: { id: reward.id }, update: reward, create: reward });
  }
}

seed()
  .then(async () => {
    console.log("Development categories, guide items, and demo accounts are ready.");
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error("Development seed failed.", error);
    await prisma.$disconnect();
    process.exitCode = 1;
  });
