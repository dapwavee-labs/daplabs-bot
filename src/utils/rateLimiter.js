const cooldowns = new Map();
const processingLocks = new Set();

/**
 * Per-user per-action rate limiter.
 * Returns { allowed: true } or { allowed: false, retryAfterSec }.
 */
function checkRateLimit(userId, action, windowMs = 5000) {
  const key = `${userId}:${action}`;
  const now = Date.now();
  const expiresAt = cooldowns.get(key) || 0;

  if (now < expiresAt) {
    const retryAfterSec = Math.ceil((expiresAt - now) / 1000);
    return { allowed: false, retryAfterSec };
  }

  cooldowns.set(key, now + windowMs);
  return { allowed: true, retryAfterSec: 0 };
}

/**
 * In-memory atomic lock to prevent race conditions (e.g., two admins approving same verification).
 */
function acquireLock(lockKey) {
  if (processingLocks.has(lockKey)) return false;
  processingLocks.add(lockKey);
  return true;
}

function releaseLock(lockKey) {
  processingLocks.delete(lockKey);
}

/**
 * Safe reply helper that prevents duplicate responses & handles expired interactions cleanly.
 */
async function safeReply(interaction, payload) {
  try {
    if (interaction.deferred || interaction.replied) {
      return await interaction.editReply(payload);
    }
    return await interaction.reply(payload);
  } catch (err) {
    // 10062 = Unknown interaction (expired), 40060 = Interaction already acknowledged
    if (err?.code === 10062 || err?.code === 40060) return null;
    throw err;
  }
}

module.exports = {
  checkRateLimit,
  acquireLock,
  releaseLock,
  safeReply,
};
