const { readUserToken } = require('../utils/userTokens');

const userAuth = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = readUserToken(token);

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

    req.user = { userId: decoded.userId, phoneNumber: decoded.phoneNumber };
    req.userToken = decoded;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }
    return res.status(403).json({ error: 'Invalid token' });
  }
};

module.exports = { userAuth };
