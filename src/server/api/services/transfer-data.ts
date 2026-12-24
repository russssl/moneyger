import { createHash } from "crypto";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import db from "@/server/db";
import { categories } from "@/server/db/category";
import { transactions } from "@/server/db/transaction";
import { transactionRates } from "@/server/db/transactionRate";
import { transactionSplits } from "@/server/db/transactionSplit";
import { transfers } from "@/server/db/transfer";
import { wallets } from "@/server/db/wallet";
import { parseCsv, readText, safeText, toCsv } from "./csv";
import { lockLedger, rebuildDigests } from "./digest";
import { getConverter } from "./rates";
import { env } from "@/env";
import { AppError, errorCode, type ErrorCode } from "@/server/lib/errors";

// One row per transaction; a split one has a row per category, sharing the id.
const COLUMNS = [
  "id", "date", "type", "amount", "wallet", "currency", "wallet_closed",
  "to_wallet", "to_currency", "to_amount", "to_wallet_closed",
  "category", "category_icon", "description", "rate", "rate_currency",
] as const;
type Column = (typeof COLUMNS)[number];

export async function exportCsv(userId: string, mainCurrency: string): Promise<string> {
  const [rows, ownWallets] = await Promise.all([
    db.query.transactions.findMany({
      where: eq(transactions.userId, userId),
      with: { category: true, splits: { with: { category: true } }, transfers: true },
      orderBy: [asc(transactions.transaction_date), asc(transactions.createdAt)],
    }),
    db.select().from(wallets).where(eq(wallets.userId, userId)),
  ]);
  const rates = await db.select({ id: transactionRates.transactionId, to: transactionRates.to, rate: transactionRates.rate })
    .from(transactionRates)
    .innerJoin(transactions, eq(transactionRates.transactionId, transactions.id))
    .where(eq(transactions.userId, userId));
  const rateOf = new Map(rates.map((r) => [`${r.id} ${r.to}`, r.rate]));
  const walletById = new Map(ownWallets.map((w) => [w.id, w]));

  const lines = rows.flatMap((t) => {
    const wallet = walletById.get(t.walletId)!;
    const transfer = t.transfers[0];
    const to = transfer && walletById.get(transfer.toWalletId);
    const rateCurrency = to ? to.currency : mainCurrency;
    const parts = t.splits.length
      ? t.splits.map((s) => ({ amount: s.amount, category: s.category }))
      : [{ amount: t.amount, category: t.category }];

    return parts.map((part) => {
      const line: Record<Column, string> = {
        id: t.id,
        date: (t.transaction_date ?? t.createdAt ?? new Date()).toISOString(),
        type: t.type ?? "",
        amount: part.amount,
        wallet: safeText(wallet.name),
        currency: wallet.currency,
        wallet_closed: wallet.archivedAt ? "yes" : "",
        to_wallet: to ? safeText(to.name) : "",
        to_currency: to?.currency ?? "",
        to_amount: transfer?.amountReceived ?? "",
        to_wallet_closed: to?.archivedAt ? "yes" : "",
        category: safeText(part.category?.name ?? ""),
        category_icon: part.category?.iconName ?? "",
        description: safeText(t.description ?? ""),
        rate: transfer?.exchangeRate ?? rateOf.get(`${t.id} ${mainCurrency}`) ?? "",
        rate_currency: rateCurrency,
      };
      return COLUMNS.map((column) => line[column]);
    });
  });

  return toCsv([[...COLUMNS], ...lines]);
}

const number = z.string().regex(/^-?\d+(\.\d+)?$/, errorCode("import_not_number"));
// Money is kept to the cent, as everywhere else in the app (trailing zeros are fine)
const money = number.refine((v) => (v.split(".")[1] ?? "").replace(/0+$/, "").length <= 2, errorCode("import_decimals"))
  .refine((v) => Math.abs(Number(v)) <= 1_000_000_000_000, errorCode("import_number_too_large"));
// Only currencies this server has rates for, or every total that includes the wallet would fail
const currency = z.string().refine((v) => env.SUPPORTED_CURRENCIES.includes(v), errorCode("import_currency"));
// Lengths are checked as stored, after the export's leading apostrophe is removed
const stored = (max: number) => z.string().refine((v) => readText(v).trim().length <= max, errorCode("import_too_long"));
const name = stored(255).refine((v) => readText(v).trim().length > 0, errorCode("import_empty"));

const rowSchema = z.object({
  id: z.string().min(1, errorCode("import_empty")).max(255),
  date: z.string().refine((v) => !Number.isNaN(Date.parse(v)), errorCode("import_not_date")),
  type: z.enum(["income", "expense", "transfer", "adjustment"]),
  amount: money,
  wallet: name,
  currency,
  wallet_closed: z.string(),
  to_wallet: stored(255),
  to_currency: z.string(),
  to_amount: z.union([z.literal(""), money]),
  to_wallet_closed: z.string(),
  category: stored(255),
  category_icon: z.string().max(255),
  description: stored(255),
  rate: number.refine((v) => Number(v) > 0, errorCode("import_not_positive")),
  rate_currency: currency,
});
type Row = z.infer<typeof rowSchema> & { line: number };

const importCodes = new Set<string>(["import_not_number", "import_decimals", "import_number_too_large", "import_currency", "import_too_long", "import_empty", "import_not_date", "import_not_positive"] satisfies ErrorCode[]);
const isImportCode = (code: string): code is ErrorCode => importCodes.has(code);

const fail = (line: number, code: ErrorCode, column = ""): never => {
  throw new AppError(400, code, { line, column, currencies: env.SUPPORTED_CURRENCIES.join(", ") });
};

function readRows(text: string): Row[] {
  const [header, ...lines] = parseCsv(text);
  const at = new Map(header?.map((column, i) => [column.trim().toLowerCase(), i]));
  if (!header || COLUMNS.some((column) => !at.has(column))) {
    throw new AppError(400, "import_not_export");
  }
  if (lines.length > 50_000) throw new AppError(400, "import_too_many_rows");

  return lines.map((values, i) => {
    const line = i + 2;
    const parsed = rowSchema.safeParse(Object.fromEntries(COLUMNS.map((c) => [c, values[at.get(c)!] ?? ""])));
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      return fail(line, isImportCode(issue.message) ? issue.message : "import_invalid", String(issue.path[0]));
    }
    return { ...parsed.data, line };
  });
}

const cents = (value: string) => Math.round(Number(value) * 100);

/** Checks the rows that make up one transaction and returns its full amount. */
function check(parts: Row[]): string {
  const [first] = parts as [Row, ...Row[]];
  const { type, line } = first;
  if (type !== "adjustment" && parts.some((p) => Number(p.amount) <= 0)) fail(line, "import_not_positive", "amount");
  if (type === "transfer") {
    if (!readText(first.to_wallet).trim() || !first.to_amount || !(Number(first.to_amount) > 0)) fail(line, "import_transfer_incomplete");
    if (!env.SUPPORTED_CURRENCIES.includes(first.to_currency)) fail(line, "import_currency", "to_currency");
    if (first.rate_currency !== first.to_currency) fail(line, "import_transfer_rate");
  } else if (type !== "adjustment" && parts.some((p) => !readText(p.category).trim())) {
    fail(line, "import_empty", "category");
  }
  if (parts.length === 1) return first.amount;

  if (type !== "income" && type !== "expense") fail(line, "import_id_twice");
  if (parts.some((p) => p.type !== type || p.wallet !== first.wallet || p.currency !== first.currency || p.date !== first.date)) fail(line, "import_parts_differ");
  if (new Set(parts.map((p) => readText(p.category).trim())).size !== parts.length) fail(line, "import_split_repeated");
  return (parts.reduce((sum, p) => sum + cents(p.amount), 0) / 100).toFixed(2);
}

const copyId = (userId: string, fileId: string) => createHash("sha256").update(JSON.stringify([userId, fileId])).digest("hex");
const walletKey = (code: string, walletName: string, closed: boolean) => JSON.stringify([code, walletName, closed]);

const chunks = <T>(items: T[]) => Array.from({ length: Math.ceil(items.length / 1000) }, (_, i) => items.slice(i * 1000, (i + 1) * 1000));

/** Adds the file's transactions, creating wallets and categories it names. All of it, or nothing. */
export async function importCsv(user: { id: string; currency?: string | null }, text: string) {
  const byId = new Map<string, Row[]>();
  for (const row of readRows(text)) byId.set(row.id, [...(byId.get(row.id) ?? []), row]);
  const main = user.currency ?? "USD";

  return db.transaction(async (tx) => {
    await lockLedger(tx, user.id);

    const taken = new Map<string, string>();
    for (const ids of chunks([...byId.keys()].flatMap((id) => [id, copyId(user.id, id)]))) {
      const found = await tx.select({ id: transactions.id, userId: transactions.userId }).from(transactions).where(inArray(transactions.id, ids));
      for (const row of found) taken.set(row.id, row.userId);
    }

    const ownWallets = await tx.select().from(wallets).where(eq(wallets.userId, user.id));
    const ownCategories = await tx.select().from(categories).where(eq(categories.createdBy, user.id));
    const walletIds = new Map(ownWallets.map((w) => [walletKey(w.currency, w.name, !!w.archivedAt), w.id]));
    const categoryIds = new Map(ownCategories.map((c) => [`${c.type} ${c.name}`, c.id]));
    const result = { added: 0, skipped: 0, wallets: 0, categories: 0 };

    const walletId = async (walletName: string, code: string, closed: string) => {
      const clean = readText(walletName).trim();
      const key = walletKey(code, clean, !!closed);
      let id = walletIds.get(key);
      if (!id) {
        const [created] = await tx.insert(wallets).values({ userId: user.id, name: clean, currency: code, archivedAt: closed ? new Date() : null }).returning({ id: wallets.id });
        id = created!.id;
        walletIds.set(key, id);
        result.wallets++;
      }
      return id;
    };

    const categoryId = async (row: Row) => {
      const clean = readText(row.category).trim();
      const key = `${row.type} ${clean}`;
      let id = categoryIds.get(key);
      if (!id) {
        const [created] = await tx.insert(categories).values({ createdBy: user.id, name: clean, type: row.type, iconName: row.category_icon }).returning({ id: categories.id });
        id = created!.id;
        categoryIds.set(key, id);
        result.categories++;
      }
      return id;
    };

    const added = {
      transactions: [] as (typeof transactions.$inferInsert)[],
      splits: [] as (typeof transactionSplits.$inferInsert)[],
      transfers: [] as (typeof transfers.$inferInsert)[],
      rates: [] as (typeof transactionRates.$inferInsert)[],
    };
    const converters = new Map<string, number>();

    for (const [fileId, parts] of byId) {
      const first = parts[0]!;
      const amount = check(parts);
      // Already here, so importing the same file twice changes nothing
      const copy = copyId(user.id, fileId);
      if (taken.get(fileId) === user.id || taken.get(copy) === user.id) { result.skipped++; continue; }
      // Another account on this server has the id
      const id = taken.has(fileId) ? copy : fileId;

      const source = await walletId(first.wallet, first.currency, first.wallet_closed);
      const categorised = first.type === "income" || first.type === "expense";
      added.transactions.push({
        id,
        userId: user.id,
        walletId: source,
        amount,
        type: first.type,
        transaction_date: new Date(first.date),
        description: readText(first.description).slice(0, 255),
        categoryId: categorised && parts.length === 1 ? await categoryId(first) : null,
      });
      if (parts.length > 1) {
        for (const part of parts) added.splits.push({ transactionId: id, categoryId: await categoryId(part), amount: part.amount });
      }

      // The rate comes from the file: what was recorded then, not today's
      added.rates.push({ transactionId: id, from: first.currency, to: first.rate_currency, rate: first.rate });
      if (first.type === "transfer") {
        const destination = await walletId(first.to_wallet, first.to_currency, first.to_wallet_closed);
        if (destination === source) fail(first.line, "import_same_wallet");
        added.transfers.push({ userId: user.id, transactionId: id, fromWalletId: source, toWalletId: destination, amountSent: amount, amountReceived: first.to_amount, exchangeRate: first.rate });
      } else if (first.rate_currency !== main) {
        // This account counts in another currency, so carry the recorded rate on to it
        if (!converters.has(first.rate_currency)) converters.set(first.rate_currency, (await getConverter(main))(1, first.rate_currency));
        added.rates.push({ transactionId: id, from: first.currency, to: main, rate: String(first.currency === main ? 1 : Number(first.rate) * converters.get(first.rate_currency)!), createdAt: new Date(Date.now() + 1000) });
      }
      result.added++;
    }

    for (const part of chunks(added.transactions)) await tx.insert(transactions).values(part);
    for (const part of chunks(added.splits)) await tx.insert(transactionSplits).values(part);
    for (const part of chunks(added.transfers)) await tx.insert(transfers).values(part);
    for (const part of chunks(added.rates)) await tx.insert(transactionRates).values(part);
    if (result.added) await rebuildDigests(tx, user.id);

    return result;
  });
}
