import React, { useState, useEffect, useRef } from 'react';
import '../styles/AuthScreen.css';
import { API_URL } from '../config';
import { PrivacyPage, TermsPage, TERMS_VERSION } from './LegalPages';
import { takeSignedOutMessage } from '../utils/sessionExpiry';

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

const post = async (path, body) => {
  const response = await fetch(`${API_URL}/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, data };
};

// Non-breaking space and hyphen keep the number on one line.
const prettyPhone = (typed) => {
  const ten = typed.replace(/\D/g, '').slice(-10);
  return ten.length === 10 ? `(${ten.slice(0, 3)})\u00a0${ten.slice(3, 6)}\u2011${ten.slice(6)}` : typed;
};

// Sign-in in up to three steps: phone number, the code we text to it, and
// for a new account only, a name.
// title/subtitle: the soft gate opens this screen in context ("Link your
// number to keep this wine"); with neither, it is the plain sign-in.
function AuthScreen({ onLogin, title, subtitle }) {
  const [step, setStep] = useState('phone'); // 'phone' | 'code' | 'name'
  const [phoneNumber, setPhoneNumber] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [signupToken, setSignupToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [notice, setNotice] = useState('');
  // Item 5: if we arrived here via an expired session, say so plainly.
  const [error, setError] = useState(() => takeSignedOutMessage() || '');
  const [legalPage, setLegalPage] = useState(null); // 'terms' | 'privacy'
  const busy = useRef(false); // autofill and a tap can both submit the code
  const fieldRef = useRef(null);

  useEffect(() => {
    if (step !== 'phone' && fieldRef.current) fieldRef.current.focus();
  }, [step]);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setTimeout(() => setResendIn(resendIn - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const run = async (work) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (err) {
      setError("That didn't go through. Check your connection and try again.");
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const goToPhone = (message = '') => {
    setStep('phone');
    setCode('');
    setNotice('');
    setError(message);
  };

  const finish = (data) => onLogin({
    userId: data.userId,
    phoneNumber: data.phoneNumber,
    isPortalAdmin: data.isPortalAdmin || false,
    token: data.token,
    name: data.name || name.trim(),
  });

  const sendCode = (again) => run(async () => {
    const { ok, data } = await post('send-verification', { phoneNumber });
    if (!ok) {
      setError(data.error || "We couldn't send a code. Please try again.");
      return;
    }
    setCode('');
    setStep('code');
    setResendIn(RESEND_SECONDS);
    if (again) setNotice('New code sent.');
  });

  const checkCode = (value) => run(async () => {
    const { ok, data } = await post('verify', { phoneNumber, code: value, termsVersion: TERMS_VERSION });
    if (ok && data.needsName) {
      setSignupToken(data.signupToken);
      setStep('name');
    } else if (ok) {
      finish(data);
    } else {
      setCode('');
      setError(data.error || "That code isn't right. Try again.");
      if (data.expired) setResendIn(0);
      if (fieldRef.current) fieldRef.current.focus();
    }
  });

  const saveName = () => run(async () => {
    const { ok, data } = await post('complete-signup', { signupToken, name, termsVersion: TERMS_VERSION });
    if (ok) finish(data);
    else if (data.expired) goToPhone(data.error);
    else setError(data.error || "We couldn't finish that. Please try again.");
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (step === 'phone') sendCode(false);
    else if (step === 'code') checkCode(code);
    else saveName();
  };

  const handleCodeChange = (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    // The last digit, or the phone filling it in, is enough: no extra tap.
    if (digits.length === CODE_LENGTH && digits !== code) checkCode(digits);
  };

  if (legalPage) {
    const Page = legalPage === 'terms' ? TermsPage : PrivacyPage;
    return (
      <div className="auth-container">
        <Page onBack={() => setLegalPage(null)} />
      </div>
    );
  }

  const heading = {
    phone: title || 'Sign in to SipSync',
    code: 'Enter your code',
    name: "What's your name?",
  }[step];
  const lead = {
    phone: subtitle || 'Keep your wines and taste profile on any phone.',
    code: `We texted a ${CODE_LENGTH}-digit code to ${prettyPhone(phoneNumber)}.`,
    name: 'Friends and tables you join will see it.',
  }[step];

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h2>{heading}</h2>
        <p className="subtitle">{lead}</p>

        {error && <div className="error-message" role="alert">{error}</div>}
        {notice && <p className="auth-explainer" role="status">{notice}</p>}

        <form onSubmit={handleSubmit}>
          {step === 'phone' && (
            <>
              <label htmlFor="auth-phone">Mobile number</label>
              <input
                id="auth-phone"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                placeholder="312 555 0123"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                required
              />
              <p className="auth-explainer">
                We'll text you a code to sign in. No marketing texts, ever. Message and
                data rates may apply.
              </p>
              <p className="auth-agree">
                By tapping “Text me a code,” you agree to
                our <button type="button" onClick={() => setLegalPage('terms')}>Terms of Use</button> and
                confirm you're 21 or older. See our <button type="button" onClick={() => setLegalPage('privacy')}>Privacy Policy</button>.
              </p>
              <button type="submit" disabled={loading}>{loading ? 'Sending...' : 'Text me a code'}</button>
            </>
          )}

          {step === 'code' && (
            <>
              <label htmlFor="auth-code">Code</label>
              <input
                id="auth-code"
                ref={fieldRef}
                className="auth-code-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={handleCodeChange}
                readOnly={loading}
                required
              />
              <button type="submit" disabled={loading || code.length < CODE_LENGTH}>
                {loading ? 'Checking...' : 'Sign in'}
              </button>
              <div className="auth-secondary">
                <button type="button" className="auth-link" disabled={loading || resendIn > 0} onClick={() => sendCode(true)}>
                  {resendIn > 0 ? `Send again in ${resendIn}s` : 'Send a new code'}
                </button>
                <button type="button" className="auth-link" disabled={loading} onClick={() => goToPhone()}>
                  Change number
                </button>
              </div>
            </>
          )}

          {step === 'name' && (
            <>
              <label htmlFor="auth-name">Name</label>
              <input
                id="auth-name"
                ref={fieldRef}
                type="text"
                autoComplete="name"
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <button type="submit" disabled={loading || !name.trim()}>{loading ? 'Saving...' : 'Continue'}</button>
            </>
          )}
        </form>

        {step === 'phone' && (
          <p className="auth-disclosure">
            Wine lists are compiled from restaurants' published menus and checked
            periodically. Prices may vary at the restaurant. SipSync isn't affiliated
            with the restaurants listed.
          </p>
        )}
      </div>
    </div>
  );
}

export default AuthScreen;
