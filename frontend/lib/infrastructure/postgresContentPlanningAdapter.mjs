import { assertPort } from "../domain/ports.mjs";
import {
  normalizeContentPiece,
  normalizeNarrativeStrategy,
  normalizePlatformVariant,
} from "../domain/contentPlanning.mjs";
import {
  attachPlatformVariantRevision,
  normalizePlatformVariantRevision,
  PLATFORM_VARIANT_REVISION_ORIGINS,
} from "../domain/platformVariantRevisions.mjs";

const SUPPORTED = new Set(["NarrativeStrategy", "ContentPiece", "PlatformVariant", "PlatformVariantRevision"]);

function requireDatabase(database) {
  if (!database || typeof database.query !== "function") {
    throw new TypeError("Postgres content planning repository requires a database query executor.");
  }
  return database;
}

function resultRows(result) {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.rows)) return result.rows;
  return [];
}

function jsonValue(value, fallback = {}) {
  if (value === null || value === undefined || value === "") return fallback;
  return typeof value === "string" ? JSON.parse(value) : value;
}

function normalize(input) {
  if (!input || typeof input !== "object") throw new TypeError("Content planning repository requires a record.");
  if (!SUPPORTED.has(input.kind)) throw new TypeError(`Unsupported content planning record: ${input.kind || "missing"}.`);
  if (input.kind === "NarrativeStrategy") return normalizeNarrativeStrategy(input);
  if (input.kind === "ContentPiece") return normalizeContentPiece(input);
  if (input.kind === "PlatformVariant") return normalizePlatformVariant(input);
  return normalizePlatformVariantRevision(input);
}

function recordId(record) {
  if (record.kind === "NarrativeStrategy") return record.narrativeStrategyId;
  if (record.kind === "ContentPiece") return record.contentPieceId;
  if (record.kind === "PlatformVariant") return record.platformVariantId;
  if (record.kind === "PlatformVariantRevision") return record.platformVariantRevisionId;
  throw new TypeError(`Unsupported content planning record: ${record.kind || "missing"}.`);
}

function metadata(record) {
  if (record.kind === "NarrativeStrategy") {
    return {
      opportunityId: record.opportunityId,
      narrativeStrategyId: null,
      contentPieceId: null,
      destination: null,
      status: record.status,
    };
  }
  if (record.kind === "ContentPiece") {
    return {
      opportunityId: record.opportunityId,
      narrativeStrategyId: record.narrativeStrategyId,
      contentPieceId: null,
      destination: null,
      status: record.status,
    };
  }
  if (record.kind === "PlatformVariant") {
    return {
      opportunityId: null,
      narrativeStrategyId: record.narrativeStrategyId,
      contentPieceId: record.contentPieceId,
      destination: record.destination,
      status: record.status,
    };
  }
  return {
    opportunityId: null,
    narrativeStrategyId: record.narrativeStrategyId,
    contentPieceId: record.contentPieceId,
    destination: record.destination,
    status: record.status,
  };
}

function timestamp(record, field) {
  return record[field] || record.createdAt;
}

export function planningRecordFromRow(row = {}) {
  const record = normalize(jsonValue(row.record, {}));
  const meta = metadata(record);
  if (
    recordId(record) !== row.record_id
    || record.workspaceId !== row.workspace_id
    || record.kind !== row.record_kind
    || (meta.opportunityId || null) !== (row.opportunity_id || null)
    || (meta.narrativeStrategyId || null) !== (row.narrative_strategy_id || null)
    || (meta.contentPieceId || null) !== (row.content_piece_id || null)
    || (meta.destination || null) !== (row.destination || null)
    || meta.status !== row.status
  ) {
    const error = new Error("Stored content planning metadata does not match its canonical record.");
    error.code = "content_planning_storage_integrity_error";
    throw error;
  }
  return record;
}

export function createPostgresContentPlanningRepository({ database, workspaceId = null } = {}) {
  const db = requireDatabase(database);
  const scope = String(workspaceId || "").trim();
  if (!scope) {
    const error = new Error("Postgres content planning repository requires workspace context.");
    error.code = "postgres_workspace_scope_required";
    throw error;
  }

  function assertOwned(record) {
    if (record.workspaceId !== scope) {
      const error = new Error("Cross-workspace content planning repository access is forbidden.");
      error.code = "postgres_workspace_scope_mismatch";
      throw error;
    }
    return record;
  }

  async function list() {
    return resultRows(await db.query(
      `SELECT * FROM sf_content_planning_records
       WHERE workspace_id = $1
       ORDER BY updated_at DESC, created_at DESC, record_id`,
      [scope],
    )).map(planningRecordFromRow);
  }

  async function get(id) {
    const normalizedId = String(id || "").trim();
    if (!normalizedId) return null;
    const rows = resultRows(await db.query(
      `SELECT * FROM sf_content_planning_records
       WHERE record_id = $1 AND workspace_id = $2
       LIMIT 1`,
      [normalizedId, scope],
    ));
    return rows[0] ? planningRecordFromRow(rows[0]) : null;
  }

  async function upsert(input) {
    const record = assertOwned(normalize(input));
    const meta = metadata(record);
    const rows = resultRows(await db.query(`
INSERT INTO sf_content_planning_records (
  record_id, workspace_id, record_kind, opportunity_id, narrative_strategy_id,
  content_piece_id, destination, status, record, schema_version, created_at, updated_at
) VALUES (
  $1, $2, $3, $4, $5,
  $6, $7, $8, $9::jsonb, $10, $11::timestamptz, $12::timestamptz
)
ON CONFLICT (record_id) DO UPDATE SET
  opportunity_id = EXCLUDED.opportunity_id,
  narrative_strategy_id = EXCLUDED.narrative_strategy_id,
  content_piece_id = EXCLUDED.content_piece_id,
  destination = EXCLUDED.destination,
  status = EXCLUDED.status,
  record = EXCLUDED.record,
  schema_version = EXCLUDED.schema_version,
  updated_at = EXCLUDED.updated_at
WHERE sf_content_planning_records.workspace_id = EXCLUDED.workspace_id
  AND sf_content_planning_records.record_kind = EXCLUDED.record_kind
RETURNING *`, [
      recordId(record),
      scope,
      record.kind,
      meta.opportunityId,
      meta.narrativeStrategyId,
      meta.contentPieceId,
      meta.destination,
      meta.status,
      JSON.stringify(record),
      Number(record.schemaVersion || record.planningSchemaVersion || record.revisionSchemaVersion || 1),
      record.createdAt,
      timestamp(record, "updatedAt"),
    ]));
    if (rows.length !== 1) {
      const error = new Error(`Content planning record ${recordId(record)} could not be persisted.`);
      error.code = "content_planning_persistence_failed";
      throw error;
    }
    return planningRecordFromRow(rows[0]);
  }

  async function remove(id) {
    const rows = resultRows(await db.query(
      `DELETE FROM sf_content_planning_records
       WHERE record_id = $1 AND workspace_id = $2
       RETURNING record_id`,
      [String(id || "").trim(), scope],
    ));
    return rows.length === 1;
  }

  async function saveEditedRevisionIfCurrent(variantInput, revisionInput) {
    const variant = assertOwned(normalizePlatformVariant(variantInput));
    const revision = assertOwned(normalizePlatformVariantRevision(revisionInput));
    if (revision.origin !== PLATFORM_VARIANT_REVISION_ORIGINS.EDITED
      || !variant.currentRevisionId || revision.parentRevisionId !== variant.currentRevisionId) {
      throw new TypeError("A hosted edit must descend from the exact current revision.");
    }
    const next = attachPlatformVariantRevision(variant, revision, revision.createdAt);
    const variantPatch = {
      status: next.status,
      currentRevisionId: next.currentRevisionId,
      identityContextSnapshotId: next.identityContextSnapshotId,
      generationFailure: next.generationFailure,
      updatedAt: next.updatedAt,
    };
    // Only a winning pointer update can insert the child. An insert error rolls back the whole statement.
    const rows = resultRows(await db.query(`
WITH attached AS (
  UPDATE sf_content_planning_records
  SET status = 'review', updated_at = $7::timestamptz, record = record || $8::jsonb
  WHERE record_id = $1 AND workspace_id = $2
    AND record_kind = 'PlatformVariant' AND status <> 'omitted'
    AND record ->> 'currentRevisionId' = $3
    AND narrative_strategy_id = $4 AND content_piece_id = $5 AND destination = $6
  RETURNING workspace_id, narrative_strategy_id, content_piece_id, destination
)
INSERT INTO sf_content_planning_records (
  record_id, workspace_id, record_kind, narrative_strategy_id, content_piece_id,
  destination, status, record, schema_version, created_at, updated_at
)
SELECT $9::text, workspace_id, 'PlatformVariantRevision', narrative_strategy_id, content_piece_id,
       destination, 'review', $10::jsonb, $11::integer, $7::timestamptz, $7::timestamptz
FROM attached
RETURNING *`, [
      variant.platformVariantId, scope, variant.currentRevisionId, variant.narrativeStrategyId, variant.contentPieceId,
      variant.destination, next.updatedAt, JSON.stringify(variantPatch), revision.platformVariantRevisionId,
      JSON.stringify(revision), revision.schemaVersion,
    ]));
    return rows[0] ? planningRecordFromRow(rows[0]) : null;
  }

  async function replaceVariantIfUnchanged(expectedInput, nextInput, revisionInput = null, assistantContext = null) {
    const expected = assertOwned(normalizePlatformVariant(expectedInput));
    const next = assertOwned(normalizePlatformVariant(nextInput));
    const revision = revisionInput ? assertOwned(normalizePlatformVariantRevision(revisionInput)) : null;
    if (next.platformVariantId !== expected.platformVariantId || next.narrativeStrategyId !== expected.narrativeStrategyId
      || next.contentPieceId !== expected.contentPieceId || next.destination !== expected.destination) {
      throw new TypeError("A generation write must use the same platform variant and planning context.");
    }
    const attached = revision ? attachPlatformVariantRevision(expected, revision, next.updatedAt) : null;
    if (next.currentRevisionId !== (attached ? attached.currentRevisionId : expected.currentRevisionId)
      || (attached && (next.status !== attached.status || next.identityContextSnapshotId !== attached.identityContextSnapshotId))) {
      throw new TypeError("A generated revision and its current variant must be saved together.");
    }
    const patch = {
      status: next.status,
      currentRevisionId: next.currentRevisionId,
      identityContextSnapshotId: next.identityContextSnapshotId,
      generationFailure: next.generationFailure,
      updatedAt: next.updatedAt,
    };
    if (Boolean(assistantContext) !== (revision?.origin === "assistant_supplied")) {
      throw new TypeError("An assistant-supplied revision requires its exact source and plan at the write.");
    }
    const assistantGuard = assistantContext ? `
    AND NOT EXISTS (
      SELECT 1 FROM sf_content_planning_records
      WHERE workspace_id = $2 AND record_kind = 'PlatformVariantRevision'
        AND content_piece_id = $7 AND destination = $8 AND record ->> 'platformVariantId' = $1
    )
    AND EXISTS (
      SELECT 1 FROM sf_content_signals
      WHERE workspace_id = $2 AND signal_id = $16 AND updated_at = $17::timestamptz
        AND status IN ('new', 'interpreted', 'used') AND privacy_classification = $18
        AND privacy_classification IN ('public', 'workspace_private') AND source_type IN ('manual', 'github')
        AND headline = $19 AND summary = $20 AND boundary_note IS NOT DISTINCT FROM $21::text
        AND source_revision IS NOT DISTINCT FROM $22::text
      FOR SHARE
    )
    AND EXISTS (
      SELECT 1 FROM sf_content_opportunities
      WHERE workspace_id = $2 AND opportunity_id = $23 AND updated_at = $24::timestamptz
        AND status = 'selected' AND recommendation = 'post' AND input_fingerprint = $25
        AND signal_ids = ARRAY[$16::text]
        AND project_context_snapshot_id IS NOT DISTINCT FROM $26::text
      FOR SHARE
    )
    AND ($26::text IS NULL OR EXISTS (
      SELECT 1 FROM sf_project_context_snapshots
      WHERE workspace_id = $2 AND project_context_snapshot_id = $26 AND fingerprint = $27
        AND privacy_class IN ('public', 'workspace_private')
      FOR SHARE
    ))
    AND EXISTS (
      SELECT 1 FROM sf_content_planning_records
      WHERE workspace_id = $2 AND record_id = $6 AND record_kind = 'NarrativeStrategy'
        AND status = 'approved' AND updated_at = $28::timestamptz
        AND record ->> 'strategyRevision' = $29::text AND record ->> 'inputFingerprint' = $30::text
      FOR SHARE
    )
    AND EXISTS (
      SELECT 1 FROM sf_content_planning_records
      WHERE workspace_id = $2 AND record_id = $7 AND record_kind = 'ContentPiece'
        AND updated_at = $31::timestamptz AND narrative_strategy_id = $6
      FOR SHARE
    )` : "";
    const update = `
  UPDATE sf_content_planning_records
  SET status = $9, updated_at = $10::timestamptz, record = record || $11::jsonb
  WHERE record_id = $1 AND workspace_id = $2 AND record_kind = 'PlatformVariant'
    AND status = $3 AND updated_at = $4::timestamptz
    AND (record ->> 'currentRevisionId') IS NOT DISTINCT FROM $5::text
    AND narrative_strategy_id = $6 AND content_piece_id = $7 AND destination = $8${assistantGuard}
  RETURNING workspace_id, narrative_strategy_id, content_piece_id, destination`;
    const args = [expected.platformVariantId, scope, expected.status, expected.updatedAt, expected.currentRevisionId,
      expected.narrativeStrategyId, expected.contentPieceId, expected.destination, next.status, next.updatedAt, JSON.stringify(patch)];
    if (!revision) return resultRows(await db.query(update, args)).length === 1;

    const revisionArgs = [...args, revision.platformVariantRevisionId, JSON.stringify(revision), revision.schemaVersion, revision.createdAt];
    if (assistantContext) {
      const { source, opportunity, projectContext, strategy, piece } = assistantContext;
      revisionArgs.push(source.signalId, source.updatedAt, source.privacyClassification, source.headline, source.summary,
        source.boundaryNote, source.sourceRevision, opportunity.opportunityId, opportunity.updatedAt, opportunity.inputFingerprint,
        projectContext?.projectContextSnapshotId || null, projectContext?.fingerprint || null,
        strategy.updatedAt, String(strategy.strategyRevision), strategy.inputFingerprint, piece.updatedAt);
    }

    // Attach the child only if this attempt still owns the exact current variant.
    const rows = resultRows(await db.query(`
WITH attached AS (${update}
)
INSERT INTO sf_content_planning_records (
  record_id, workspace_id, record_kind, narrative_strategy_id, content_piece_id,
  destination, status, record, schema_version, created_at, updated_at
)
SELECT $12::text, workspace_id, 'PlatformVariantRevision', narrative_strategy_id, content_piece_id,
       destination, 'review', $13::jsonb, $14::integer, $15::timestamptz, $15::timestamptz
FROM attached
RETURNING record_id`, revisionArgs));
    return rows.length === 1;
  }

  async function updateCurrentVariantStatus(id, revisionId, status, updatedAt) {
    const rows = resultRows(await db.query(`
UPDATE sf_content_planning_records
SET status = $4,
    updated_at = ($5::text)::timestamptz,
    record = record || jsonb_build_object('status', $4::text, 'updatedAt', $5::text)
WHERE record_id = $1 AND workspace_id = $2
  AND record_kind = 'PlatformVariant' AND status <> 'omitted'
  AND record ->> 'currentRevisionId' = $3
  AND (
    status NOT IN ('approved', 'rejected')
    OR updated_at < ($5::text)::timestamptz
    OR (updated_at = ($5::text)::timestamptz AND (status = $4 OR $4 = 'rejected'))
  )
RETURNING record_id`, [id, scope, revisionId, status, updatedAt]));
    return rows.length === 1;
  }

  return assertPort("contentPlanningRepository", {
    list, get, upsert, remove, updateCurrentVariantStatus, saveEditedRevisionIfCurrent, replaceVariantIfUnchanged,
  });
}
