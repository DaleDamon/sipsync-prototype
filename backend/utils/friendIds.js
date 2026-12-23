const crypto = require('crypto');
const { getUserJwtSecret } = require('./tokenSecrets');

// Account IDs are phone numbers, so they never leave the server. Friends and
// connection requests travel under this code instead: made with the server's
// secret, it can't be turned back into a number, and it differs for every
// viewer, so two people can't compare lists to work out who is who.
function friendCode(viewerId, otherId) {
  return crypto.createHmac('sha256', getUserJwtSecret())
    .update(`friend-code:${viewerId}:${otherId}`)
    .digest('base64url')
    .slice(0, 22); // 132 bits
}

// The account behind a code, looked up only among the documents given (the
// viewer's own friends or requests). Null for anything else, a phone number
// included.
function accountForCode(viewerId, code, docs) {
  const match = docs.find((doc) => friendCode(viewerId, doc.id) === code);
  return match ? match.id : null;
}

module.exports = { friendCode, accountForCode };
