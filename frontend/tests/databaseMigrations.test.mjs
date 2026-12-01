import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listMigrationFiles, splitSqlStatements } from "../scripts/migrate-database.mjs";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = path.join(frontendRoot, "db/migrations");

test("migrations are ordered, present, and splitter-safe (no dollar-quoting)", () => {
  const files = listMigrationFiles();
  assert.ok(files.length >= 9, "expected the hosted migration set");
  assert.deepEqual(files, [...files].sort());
  for (const name of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, name), "utf8");
    assert.doesNotMatch(sql, /\$\$/, `${name} must not use dollar-quoting (splitter contract)`);
    assert.ok(splitSqlStatements(sql).length >= 1, `${name} yields statements`);
  }
});

test("every CREATE and ALTER in migrations is idempotent", () => {
  for (const name of listMigrationFiles()) {
    const sql = fs.readFileSync(path.join(migrationsDir, name), "utf8");
    assert.doesNotMatch(sql, /CREATE (TABLE|INDEX|UNIQUE INDEX)(?! IF NOT EXISTS)/i, `${name} has an unguarded CREATE`);
    assert.doesNotMatch(sql, /ADD COLUMN(?! IF NOT EXISTS)/i, `${name} has an unguarded ADD COLUMN`);
    assert.doesNotMatch(sql, /^\s*(INSERT|UPDATE|DELETE|DROP)\b/im, `${name} must stay declarative DDL only`);
  }
});

test("splitter keeps semicolons inside string literals intact", () => {
  const sql = "CREATE TABLE IF NOT EXISTS t (note text DEFAULT 'a;b''c');\nCOMMENT ON COLUMN t.note IS 'one; two';";
  const statements = splitSqlStatements(sql);
  assert.equal(statements.length, 2);
  assert.match(statements[0], /'a;b''c'/);
  assert.match(statements[1], /'one; two'/);
});

test("runner is wired as db:migrate and never prints the database URL", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(frontendRoot, "package.json"), "utf8"));
  assert.equal(pkg.scripts["db:migrate"], "node scripts/migrate-database.mjs");
  const runner = fs.readFileSync(path.join(frontendRoot, "scripts/migrate-database.mjs"), "utf8");
  assert.match(runner, /createNeonQueryExecutor/);
  assert.doesNotMatch(runner, /console\.log\([^)]*databaseUrl|console\.log\([^)]*DATABASE_URL/);
  assert.match(runner, /--dry-run/);
});
