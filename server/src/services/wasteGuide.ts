import { prisma } from "../db";

export async function searchWasteGuide(query?: string, categoryId?: string) {
  const terms = query?.split(/\s+/).filter(Boolean).slice(0, 5) ?? [];
  return prisma.wasteGuideItem.findMany({
    where: {
      ...(categoryId ? { categoryId } : {}),
      ...(terms.length ? {
        OR: terms.flatMap((term) => [
          { name: { contains: term } },
          { searchTerms: { contains: term } }
        ])
      } : {})
    },
    include: { category: true },
    orderBy: { name: "asc" },
    take: 100
  });
}
