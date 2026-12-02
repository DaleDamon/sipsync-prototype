// Batch A: user and admin tokens no longer share one signing secret.
// Admin tokens are signed and verified with ADMIN_JWT_SECRET. Until that
// env var is set on the server, the admin secret falls back to the
// shared JWT_SECRET so a deploy can never lock the portal out — setting
// ADMIN_JWT_SECRET (Render environment) activates the separation and,
// by design, invalidates admin sessions signed with the old secret.
function getUserJwtSecret() {
  return process.env.JWT_SECRET;
}

function getAdminJwtSecret() {
  return process.env.ADMIN_JWT_SECRET || process.env.JWT_SECRET;
}

module.exports = { getUserJwtSecret, getAdminJwtSecret };
