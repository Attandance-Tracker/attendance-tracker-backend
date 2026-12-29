const pool = require('../config/database');

async function writeAudit(client, actorId, action, entity, entityId = null, oldValues = null, newValues = null, reason = null) {
  await client.query(
    `INSERT INTO audit_logs (actor_id, action, entity, entity_id, old_values, new_values, reason)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`,
    [actorId || null, action, entity, entityId === null ? null : String(entityId),
      oldValues === null ? null : JSON.stringify(oldValues), newValues === null ? null : JSON.stringify(newValues), reason]
  );
}

async function writeAuditPool(actorId, action, entity, entityId = null, oldValues = null, newValues = null, reason = null) {
  return writeAudit(pool, actorId, action, entity, entityId, oldValues, newValues, reason);
}

module.exports = { writeAudit, writeAuditPool };
