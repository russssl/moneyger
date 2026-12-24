import { authenticated, getUserData } from "../authenticate";
import { transactionSplits } from "@/server/db/transactionSplit";
import { Hono } from "hono";
import { type AuthVariables } from "../authenticate";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { categories } from "@/server/db/category";
import { transactions } from "@/server/db/transaction";
import { recurring } from "@/server/db/recurring";
import db from "@/server/db";
import { lockLedger } from "../services/digest";
import { DEFAULT_CATEGORIES } from "@/server/defaultCategories";

const categoriesRouter = new Hono<AuthVariables>();

// Get default category templates (for setup modal and settings)
categoriesRouter.get("/defaults", authenticated, async (c) => {
  return c.json(DEFAULT_CATEGORIES);
});

// Get categories
categoriesRouter.get("/", authenticated, zValidator("query", z.object({
  type: z.string().optional(),
})), async (c) => {
  const { user } = await getUserData(c);
  const { type } = c.req.valid("query");

  const categoriesData = await db.query.categories.findMany({
    where: and(
      eq(categories.createdBy, user.id),
      type ? eq(categories.type, type) : undefined,
    ),
    orderBy: (categories, { asc }) => [asc(categories.name)],
  });
  return c.json(categoriesData);
});

// Create category
categoriesRouter.post("/", authenticated, zValidator("json", z.object({
  name: z.string().trim().min(1).max(255),
  type: z.enum(["income", "expense"]),
  iconName: z.string().max(255).optional(),
})), async (c) => {
  const { user } = await getUserData(c);
  const { name, type, iconName } = c.req.valid("json");

  const [newCategory] = await db.insert(categories).values({
    name,
    type,
    iconName,
    createdBy: user.id,
  }).returning();

  return c.json(newCategory);
});

// Batch create categories
categoriesRouter.post("/batch", authenticated, zValidator("json", z.object({
  categories: z.array(z.object({
    name: z.string().trim().min(1).max(255),
    type: z.enum(["income", "expense"]),
    iconName: z.string().max(255).optional(),
  })).min(1).max(50),
})), async (c) => {
  const { user } = await getUserData(c);
  const { categories: categoriesData } = c.req.valid("json");

  const categoriesToInsert = categoriesData.map((cat) => ({
    name: cat.name,
    type: cat.type,
    iconName: cat.iconName,
    createdBy: user.id,
  }));

  const insertedCategories = await db.insert(categories).values(categoriesToInsert).returning();

  return c.json(insertedCategories);
});

// Update category
categoriesRouter.put("/:id", authenticated, zValidator("json", z.object({
  name: z.string().trim().min(1).max(255),
  iconName: z.string().max(255).optional(),
})), async (c) => {
  const { user } = await getUserData(c);
  const id = c.req.param("id");
  const { name, iconName } = c.req.valid("json");

  const [updatedCategory] = await db.update(categories)
    .set({ name, iconName })
    .where(and(eq(categories.id, id), eq(categories.createdBy, user.id)))
    .returning();

  if (!updatedCategory) {
    return c.json({ error: "Category not found" }, 404);
  }

  return c.json(updatedCategory);
});

// Delete category
categoriesRouter.delete("/:id", authenticated, async (c) => {
  const { user } = await getUserData(c);
  const id = c.req.param("id");

  return db.transaction(async (tx) => {
    await lockLedger(tx, user.id);
    // Check if category is used in transactions
    const categoryInUse = await tx.query.transactions.findFirst({
      where: and(eq(transactions.categoryId, id), eq(transactions.userId, user.id)),
    });

    const inSplit = await tx.query.transactionSplits.findFirst({ where: eq(transactionSplits.categoryId, id) });

    if (categoryInUse || inSplit) {
      return c.json({ message: "This category has transactions, so it can't be deleted." }, 400);
    }

    const repeating = await tx.query.recurring.findFirst({
      where: and(eq(recurring.categoryId, id), eq(recurring.userId, user.id)),
    });
    if (repeating) {
      return c.json({ message: "A recurring item uses this category. Remove it first." }, 400);
    }

    const [deletedCategory] = await tx.delete(categories)
      .where(and(eq(categories.id, id), eq(categories.createdBy, user.id)))
      .returning();

    if (!deletedCategory) {
      return c.json({ error: "Category not found" }, 404);
    }

    return c.json(deletedCategory);
  });
});

export default categoriesRouter;