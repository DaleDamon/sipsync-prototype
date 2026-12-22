// Customer sign-in tokens.
//
// Every token says the phone was checked with a texted code (`pv`).
// Tokens issued before codes were required don't have it and are refused:
// they were given to anyone who typed a number, so they prove nothing.
//
// A token lasts SESSION_DAYS and is renewed when the app is opened, so it
// runs out only after that long without a visit.
const jwt = require('jsonwebtoken');
const { getUserJwtSecret } = require('./tokenSecrets');

const SESSION_DAYS = 180;
const RENEW_AFTER_SECONDS = 24 * 60 * 60;

function signUserToken({ userId, phoneNumber }) {
  return jwt.sign({ userId, phoneNumber, pv: 1 }, getUserJwtSecret(), { expiresIn: `${SESSION_DAYS}d` });
}

// Returns the token's contents, or throws.
function readUserToken(token) {
  const decoded = jwt.verify(token, getUserJwtSecret());
  if (!decoded.userId) throw new Error('Not a sign-in token');
  if (decoded.pv !== 1) {
    const err = new Error('Signed in before codes were required');
    err.name = 'TokenExpiredError';
    throw err;
  }
  return decoded;
}

const needsRenewal = (decoded, nowMs = Date.now()) => nowMs / 1000 - decoded.iat > RENEW_AFTER_SECONDS;

// A new person has proved their number but hasn't given a name yet. This
// short-lived token carries that proof to the next step. It has no
// userId, so it can't be used as a sign-in.
function signSignupToken(ten) {
  return jwt.sign({ signupPhone: ten }, getUserJwtSecret(), { expiresIn: '15m' });
}

function readSignupToken(token) {
  const decoded = jwt.verify(token, getUserJwtSecret());
  if (!decoded.signupPhone) throw new Error('Not a sign-up token');
  return decoded.signupPhone;
}

module.exports = { SESSION_DAYS, signUserToken, readUserToken, needsRenewal, signSignupToken, readSignupToken };
