#!/usr/bin/env node
// Applies the SQL migrations in frontend/db/migrations to DATABASE_URL,
// in filename order, one statement at a time.
//
// Every migration in that directory is written idempotently
// (CREATE ... IF NOT EXISTS / ADD COLUMN IF NOT EXISTS), so re-running
// this script against an already-migrated database is safe.
//
// Usage:
//   DATABASE_URL=postgresql://... npm run db:migrate
//   npm run db:migrate -- --dry-run   (list files/statements, no connection)
//
// The database URL is never printed.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createNeonQueryExecutor } from "../lib/server/neonDatabase.mjs";

const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../db/migrations");

export function listMigrationFiles(dir = MIGRATIONS_DIR) {
  return fs.readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
}

// Splits a SQL file into statements on semicolons outside single-quoted
// strings ('' is an escaped quote). Migration files must not use
// dollar-quoting; that keeps this splitter sufficient and auditable.
export function splitSqlStatements(sql) {
  const statements = [];
  let current = "";
  let inQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (inQuote) {
      current += ch;
      if (ch === "'") {
        if (sql[i + 1] === "'") { current += "'"; i++; } else { inQuote = false; }
      }
      continue;
    }
    if (ch === "'") { inQuote = true; current += ch; continue; }
    if (ch === ";") {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = "";
      continue;
    }
    current += ch;
  }
  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const files = listMigrationFiles();
  if (files.length === 0) {
    console.error("No migration files found in db/migrations.");
    process.exit(1);
  }

  const plans = files.map((name) => ({
    name,
    statements: splitSqlStatements(fs.readFileSync(path.join(MIGRATIONS_DIR, name), "utf8")),
  }));

  if (dryRun) {
    for (const plan of plans) console.log(`${plan.name}: ${plan.statements.length} statements`);
    console.log(`Dry run: ${plans.length} files, ${plans.reduce((n, p) => n + p.statements.length, 0)} statements. No connection made.`);
    return;
  }

  let executor;
  try {
    executor = createNeonQueryExecutor();
  } catch {
    console.error("DATABASE_URL is not set or is invalid. Set it (server-side only) and re-run: npm run db:migrate");
    process.exit(1);
  }

  for (const plan of plans) {
    for (let i = 0; i < plan.statements.length; i++) {
      try {
        await executor.query(plan.statements[i]);
      } catch (error) {
        console.error(`FAILED ${plan.name} statement ${i + 1}/${plan.statements.length}: ${String(error?.message || error).slice(0, 300)}`);
        process.exit(1);
      }
    }
    console.log(`applied ${plan.name} (${plan.statements.length} statements)`);
  }
  console.log("All migrations applied. Safe to re-run; every migration is idempotent.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
