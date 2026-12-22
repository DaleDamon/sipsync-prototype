// Texted sign-in codes, sent and checked by Twilio Verify. Twilio makes the
// code, limits guesses and expires it after 10 minutes; we never see or
// store it.
const twilio = require('twilio');

let cached = null;

// Built on first use, so a missing or mistyped key turns off sign-in with a
// clear log line instead of stopping the whole server.
function service() {
  if (cached) return cached;
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_VERIFY_SERVICE_SID) return null;
  try {
    cached = twilio(TWILIO_ACCOUNT_SID.trim(), TWILIO_AUTH_TOKEN.trim())
      .verify.v2.services(TWILIO_VERIFY_SERVICE_SID.trim());
    return cached;
  } catch (err) {
    console.error('[Verify] Twilio keys look wrong:', err.message);
    return null;
  }
}

const isConfigured = () => service() !== null;

// 'sent' | 'bad_number' | 'too_many' | 'blocked' | 'unavailable'
async function sendCode(e164) {
  const verify = service();
  if (!verify) return 'unavailable';
  try {
    await verify.verifications.create({ to: e164, channel: 'sms' });
    return 'sent';
  } catch (err) {
    // Log the code only: Twilio's messages can contain the phone number.
    console.error(`[Verify] send failed: code=${err.code} status=${err.status}`);
    if (err.code === 60200 || err.code === 60205 || err.code === 21211 || err.code === 21614) return 'bad_number';
    if (err.code === 60203 || err.status === 429) return 'too_many';
    if (err.code === 60410 || err.code === 60605) return 'blocked';
    return 'unavailable';
  }
}

// 'approved' | 'wrong' | 'expired' | 'too_many' | 'unavailable'
async function checkCode(e164, code) {
  const verify = service();
  if (!verify) return 'unavailable';
  try {
    const result = await verify.verificationChecks.create({ to: e164, code });
    return result.status === 'approved' ? 'approved' : 'wrong';
  } catch (err) {
    console.error(`[Verify] check failed: code=${err.code} status=${err.status}`);
    if (err.status === 404) return 'expired'; // used, expired or never sent
    if (err.code === 60202 || err.status === 429) return 'too_many';
    if (err.code === 60200) return 'wrong';
    return 'unavailable';
  }
}

module.exports = { isConfigured, sendCode, checkCode };
