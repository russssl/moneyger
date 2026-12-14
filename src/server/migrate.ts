import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import pg from "pg"
import path from "path"
import { env } from "@/env"

const pool = new pg.Pool({
  user: env.POSTGRES_USER,
  password: env.POSTGRES_PASSWORD,
  database: env.POSTGRES_DB,
  host: env.POSTGRES_HOST,
  port: Number(env.POSTGRES_PORT) || 5432,
  ssl: process.env.POSTGRES_SSL === "true" ? { rejectUnauthorized: false } : undefined,
})

try {
  await migrate(drizzle({ client: pool }), { migrationsFolder: path.join(process.cwd(), "src/server/db/migrations") })
  console.log("Migrations applied")
} catch (error) {
  console.error("Migration failed:", error)
  process.exitCode = 1
} finally {
  await pool.end()
}
