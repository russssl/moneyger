import db from "../db";
import { user } from "../db/schema";
import { rebuildDigests } from "../api/services/digest";

async function main() {
  const users = await db.select({ id: user.id }).from(user);
  let drifted = 0;
  for (const { id } of users) {
    const rows = await db.transaction((tx) => rebuildDigests(tx, id));
    if (rows) console.warn(`User ${id}: ${rows} daily rows did not match the ledger`);
    drifted += rows;
  }
  console.log(`Rebuilt daily summaries for ${users.length} users, ${drifted} rows had drifted.`);
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error);
  process.exit(1);
});
