import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg, NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite, PgliteDatabase } from "drizzle-orm/pglite";
import bcrypt from "bcryptjs";
import { env } from "../config/env.js";
import * as schema from "./schema.js";
import { INITIAL_RECIPES } from "../data/seedData.js";

const { Pool } = pg;

export type AppDatabase = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

interface MigrationSession {
  exec: (sqlText: string) => Promise<void>;
  filenames: () => Promise<string[]>;
  record: (filename: string) => Promise<void>;
}

type DatabaseRuntime =
  | { kind: "pg"; db: AppDatabase; pool: pg.Pool; close: () => Promise<void> }
  | { kind: "pglite"; db: AppDatabase; pglite: PGlite; close: () => Promise<void> };

let runtime: DatabaseRuntime | null = null;
let initPromise: Promise<AppDatabase> | null = null;

function isTestProcess(): boolean {
  return (
    env.NODE_ENV === "test" ||
    process.env.NODE_ENV === "test" ||
    process.argv.some((arg) => arg.includes("test")) ||
    Boolean(process.env.NODE_TEST_CONTEXT)
  );
}

export function resolveEffectiveDatabaseUrl(): string {
  if (env.NODE_ENV === "production") {
    return env.DATABASE_URL;
  }
  if (isTestProcess()) {
    if (process.env.TEST_DATABASE_URL?.trim()) return process.env.TEST_DATABASE_URL.trim();
    if (!process.env.FORCE_PERSISTENT_DB_IN_TEST) return "pglite://memory";
  }
  return env.DATABASE_URL.trim();
}

function resolveMigrationsDir(): string {
  const candidateInCurrent = path.join(__dirname, "migrations");
  if (fs.existsSync(candidateInCurrent)) {
    return candidateInCurrent;
  }
  // Fallback when running from compiled dist/db/index.js
  const candidateInSrc = path.resolve(__dirname, "../../src/db/migrations");
  if (fs.existsSync(candidateInSrc)) {
    return candidateInSrc;
  }
  throw new Error(`Database migrations directory not found near ${__dirname}`);
}

async function createRuntime(connectionUrl: string): Promise<DatabaseRuntime> {
  if (connectionUrl.startsWith("pglite://")) {
    const rawTarget = connectionUrl.slice("pglite://".length).trim();
    let pglite: PGlite;

    if (!rawTarget || rawTarget === "memory" || rawTarget === ":memory:") {
      pglite = await PGlite.create();
    } else {
      const backendRoot = path.resolve(__dirname, "../..");
      const dataDir = path.isAbsolute(rawTarget)
        ? rawTarget
        : path.resolve(backendRoot, rawTarget);
      fs.mkdirSync(path.dirname(dataDir), { recursive: true });
      pglite = await PGlite.create(dataDir);
    }

    const db = drizzlePglite(pglite, { schema });
    return {
      kind: "pglite",
      db,
      pglite,
      close: async () => {
        await pglite.close();
      },
    };
  }

  const pool = new Pool({
    connectionString: connectionUrl,
    connectionTimeoutMillis: 2_000,
  });
  pool.on("error", (error) => {
    console.error("[db] Idle PostgreSQL connection lost", { code: (error as NodeJS.ErrnoException).code });
  });
  const db = drizzlePg(pool, { schema });

  return {
    kind: "pg",
    db,
    pool,
    close: async () => {
      await pool.end();
    },
  };
}

const migrationLedger = 'SELECT filename FROM "_schema_migrations"';
const recordMigration = 'INSERT INTO "_schema_migrations" (filename) VALUES ($1)';

async function applyMigrations(session: MigrationSession) {
  await session.exec(`
    CREATE TABLE IF NOT EXISTS "_schema_migrations" (
      "filename" text PRIMARY KEY NOT NULL,
      "applied_at" timestamp DEFAULT now() NOT NULL
    );
  `);
  const applied = new Set(await session.filenames());
  const directory = resolveMigrationsDir();
  const files = fs.readdirSync(directory).filter((file) => file.endsWith(".sql")).sort();
  for (const filename of files) {
    if (applied.has(filename)) continue;
    await session.exec(fs.readFileSync(path.join(directory, filename), "utf8"));
    await session.record(filename);
  }
}

async function runSafeMigrations(rt: DatabaseRuntime) {
  if (rt.kind === "pglite") {
    return rt.pglite.transaction(async (tx) => {
      await applyMigrations({
        exec: async (sql) => { await tx.exec(sql); },
        filenames: async () => (await tx.query<{ filename: string }>(migrationLedger)).rows.map((row) => row.filename),
        record: async (filename) => { await tx.query(recordMigration, [filename]); },
      });
    });
  }
  const client = await rt.pool.connect();
  let discardClient = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    await client.query("SELECT pg_advisory_xact_lock(187478142, 87559110)");
    await applyMigrations({
      exec: async (sql) => { await client.query(sql); },
      filenames: async () => (await client.query<{ filename: string }>(migrationLedger)).rows.map((row) => row.filename),
      record: async (filename) => { await client.query(recordMigration, [filename]); },
    });
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discardClient = true;
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}

async function seedReferenceData(dbInstance: AppDatabase): Promise<void> {
  // 1. Seed catalog recipes idempotently without deleting user data
  for (const r of INITIAL_RECIPES) {
    await (dbInstance as any)
      .insert(schema.recipes)
      .values({
        id: r.id,
        title: r.title,
        category: r.category,
        calories: r.calories,
        prepTimeMinutes: r.prepTimeMinutes,
        difficulty: r.difficulty,
        description: r.description,
        svgIcon: r.svgIcon,
        imageUrl: r.imageUrl ?? null,
        estimatedCostIdr: r.estimatedCostIdr ?? 0,
        isPremium: Boolean(r.isPremium),
        nutrition: r.nutrition,
        ingredients: r.ingredients,
        instructions: r.instructions,
        dietaryTags: r.dietaryTags ?? [],
        allergens: r.allergens ?? [],
      })
      .onConflictDoUpdate({
        target: schema.recipes.id,
        set: {
          title: r.title,
          category: r.category,
          calories: r.calories,
          prepTimeMinutes: r.prepTimeMinutes,
          difficulty: r.difficulty,
          description: r.description,
          svgIcon: r.svgIcon,
          imageUrl: r.imageUrl ?? null,
          estimatedCostIdr: r.estimatedCostIdr ?? 0,
          isPremium: Boolean(r.isPremium),
          nutrition: r.nutrition,
          ingredients: r.ingredients,
          instructions: r.instructions,
          dietaryTags: r.dietaryTags ?? [],
          allergens: r.allergens ?? [],
        },
      });
  }

  // 2. Opt-in local development demo accounts only when explicitly enabled
  if (
    env.NODE_ENV === "development" &&
    (process.env.ENABLE_DEV_DEMO_USERS === "true" || env.ENABLE_DEV_DEMO_USERS === "true")
  ) {
    const devSeedPassword =
      process.env.DEV_DEMO_USER_PASSWORD && process.env.DEV_DEMO_USER_PASSWORD.trim().length >= 8
        ? process.env.DEV_DEMO_USER_PASSWORD.trim()
        : crypto.randomBytes(24).toString("hex");
    const demoPasswordHash = await bcrypt.hash(devSeedPassword, 10);

    await (dbInstance as any)
      .insert(schema.users)
      .values([
        {
          id: "user-1",
          name: "John Doe",
          email: "johndoe25@gmail.com",
          phone: "+62 812-3456-7890",
          passwordHash: demoPasswordHash,
        },
        {
          id: "user-daffa",
          name: "Daffa Pratama",
          email: "daffa@gmail.com",
          phone: "+62 812-3456-7890",
          passwordHash: demoPasswordHash,
        },
      ])
      .onConflictDoNothing();

    await (dbInstance as any)
      .insert(schema.profiles)
      .values([
        {
          id: "profile-user-1",
          userId: "user-1",
          goal: "Eat balanced",
          weight: 65,
          targetWeight: 62,
          height: 170,
          gender: "Female",
          birthDate: { day: 15, month: "June", year: 2000 },
          cookingSkill: "Middle",
          dietType: "Omnivore",
          allergies: ["Lactose"],
          targetCalories: 1950,
          onboardingCompleted: true,
        },
        {
          id: "profile-user-daffa",
          userId: "user-daffa",
          goal: "Eat balanced",
          weight: 68,
          targetWeight: 65,
          height: 172,
          gender: "Male",
          birthDate: { day: 15, month: "June", year: 2002 },
          cookingSkill: "Middle",
          dietType: "Omnivore",
          allergies: [],
          targetCalories: 2253,
          onboardingCompleted: true,
        },
      ])
      .onConflictDoNothing();
  }
}

export async function ensureDbReady(): Promise<AppDatabase> {
  if (runtime) {
    return runtime.db;
  }
  if (!initPromise) {
    initPromise = (async () => {
      const targetUrl = resolveEffectiveDatabaseUrl();
      const rt = await createRuntime(targetUrl);
      try {
        await runSafeMigrations(rt);
        await seedReferenceData(rt.db);
      } catch (error) {
        await rt.close().catch(() => undefined);
        throw error;
      }
      runtime = rt;
      return rt.db;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export function getDatabaseMetadata(): { kind: string; initialized: boolean } {
  return {
    kind: runtime?.kind ?? (resolveEffectiveDatabaseUrl().startsWith("pglite://") ? "pglite" : "pg"),
    initialized: Boolean(runtime),
  };
}

export async function checkDatabaseReadiness(): Promise<boolean> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        await ensureDbReady();
        if (runtime?.kind === "pg") {
          const probe: pg.QueryConfig & { query_timeout: number } = {
            text: "SELECT 1",
            query_timeout: 1_000,
          };
          await runtime.pool.query(probe);
          return true;
        }
        if (runtime?.kind !== "pglite") return false;
        await runtime.pglite.query("SELECT 1");
        return true;
      })().catch(() => false),
      new Promise<boolean>((resolve) => {
        timeout = setTimeout(() => resolve(false), 3_100);
      }),
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

export async function closeDatabase(): Promise<void> {
  const current = runtime;
  runtime = null;
  initPromise = null;
  if (current) {
    await current.close();
  }
}
