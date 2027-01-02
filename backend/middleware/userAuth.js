const { db } = require('../firebase');
const { readUserToken } = require('../utils/userTokens');

// A sign-in outlives the account it was for: deleting the account on one
// phone leaves another phone signed in. So each request checks that the
// account is still there, and that the sign-in is not from before it was made
// (the same number can sign up again). The answer is kept for a few minutes;
// deleting an account drops it at once.
const KEEP_MS = 5 * 60 * 1000;
const known = new Map(); // userId -> { at, since }
const forgetAccount = (userId) => known.delete(String(userId));
const millis = (t) => (t?.toDate ? t.toDate().getTime() : new Date(t || 0).getTime()) || 0;

async function accountStands(decoded) {
  const { userId, iat } = decoded;
  let account = known.get(userId);
  if (!account || Date.now() - account.at > KEEP_MS) {
    const doc = await db.collection('users').doc(userId).get();
    if (!doc.exists) { known.delete(userId); return false; }
    account = { at: Date.now(), since: millis(doc.data().createdAt) };
    if (known.size > 5000) known.clear();
    known.set(userId, account);
  }
  // A minute's grace: the first sign-in is made in the same moment.
  return iat * 1000 + 60 * 1000 >= account.since;
}

const userAuth = async (req, res, next) => {
  let decoded;
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    decoded = readUserToken(authHeader.split(' ')[1]);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }
    return res.status(403).json({ error: 'Invalid token' });
  }

  // Ensure the token owner matches the userId being written to
  // (req.body is undefined on bodyless requests under Express 5)
  const bodyUserId = req.body && req.body.userId;
  if (bodyUserId && decoded.userId !== bodyUserId) {
    return res.status(403).json({ error: 'Token does not match user' });
  }

  // The app asks for /user/me, so no account ID (a phone number) is in the address
  if (req.params && req.params.userId === 'me') req.params.userId = decoded.userId;

  // Ensure the token owner matches any userId in the URL
  const paramUserId = req.params && req.params.userId;
  if (paramUserId && decoded.userId !== paramUserId) {
    return res.status(403).json({ error: 'Token does not match user' });
  }

  try {
    if (!await accountStands(decoded)) {
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }
  } catch (error) {
    // The database didn't answer. Nobody is signed out for that; the request
    // itself will report the trouble.
    console.error('Could not check the account:', error.message);
  }

  req.user = { userId: decoded.userId, phoneNumber: decoded.phoneNumber };
  req.userToken = decoded;
  return next();
};

// For places that work without an account: who is signed in, or null.
async function signedInUser(req) {
  try {
    const decoded = readUserToken((req.headers.authorization || '').replace(/^Bearer /, ''));
    return await accountStands(decoded) ? decoded.userId : null;
  } catch { return null; }
}

module.exports = { userAuth, signedInUser, forgetAccount };
