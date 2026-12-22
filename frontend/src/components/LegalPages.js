import React from 'react';
import '../styles/LegalPages.css';

// Static trust-layer pages (Phase 1.3). Disclosure wording is the minimal
// option Dale approved on 2026-12-02. Privacy/Terms are plain-language
// drafts pending attorney review.

export function AboutPage({ onBack }) {
  return (
    <div className="legal-page">
      {onBack && <button className="legal-back" onClick={onBack}>← Back</button>}
      <h2>About SipSync</h2>
      <p>
        SipSync helps you find a wine you'll love at Chicago restaurants. Tell us what
        you're in the mood for — or what you usually like — and we match it against the
        actual wine lists of about 100 Chicago restaurants.
      </p>

      <h3>How the lists work</h3>
      <p>
        Wine lists are compiled from restaurants' published menus and checked
        periodically. Prices may vary at the restaurant. SipSync isn't affiliated
        with the restaurants listed.
      </p>
      <p>
        Menus change, so a list here can occasionally lag the printed one. Each
        restaurant shows when its menu was last synced with the restaurant's
        published list, and lists that haven't been synced in over 30 days are
        marked "Not synced recently."
      </p>

      <h3>What the match percentage means</h3>
      <p>
        When you take the taste quiz (or pick a taste profile), SipSync scores every
        wine against your preferences — acidity, tannins, body, sweetness, and flavor
        notes. The percentage is how closely that wine's profile lines up with yours.
        It's a guide to what you're likely to enjoy, not a quality rating.
      </p>

      <h3>Corrections and removals</h3>
      <p>
        Restaurant owners: if your list is out of date, or you'd prefer not to be
        listed, email us at <a href="mailto:contact@sipsync.tech">contact@sipsync.tech</a> and
        we'll correct or remove it promptly.
      </p>
    </div>
  );
}

export function PrivacyPage({ onBack }) {
  return (
    <div className="legal-page">
      {onBack && <button className="legal-back" onClick={onBack}>← Back</button>}
      <h2>Privacy Policy</h2>
      <p className="legal-updated">Last updated December 18, 2026</p>

      <h3>What we collect</h3>
      <p>
        Your phone number, which you sign in with; your name, if you provide it; the
        wines you save, rate, and pair; and your taste profile from the quiz. That's
        what the app needs to work — we don't collect anything else on purpose.
      </p>

      <h3>Browsing without an account</h3>
      <p>
        You can use SipSync without signing in. Wines you save and quiz answers stay
        on your device until you link your phone number, and then move into your
        account. So we can tell whether the app is useful, a random ID stored on your
        device records a few basic actions — such as viewing a restaurant, seeing
        matches, or being asked to sign in. It isn't tied to your name or number
        unless you sign in on that device, and we don't record your location.
      </p>

      <h3>How we use it</h3>
      <p>
        To run SipSync and personalize your matches. We don't sell your personal
        information, and we don't share it with restaurants or advertisers.
      </p>

      <h3>Table Mode</h3>
      <p>
        When you start or join a table, the table session holds the display name you
        choose and the taste preferences you submit, and shares them with the other
        people at that table so the group can pick one bottle together. Table
        sessions expire within a few hours and are then deleted.
      </p>

      <h3>Friends</h3>
      <p>
        If you connect with friends inside SipSync, the connection stores each
        person's account so you can find each other in the app. Sharing is off by
        default: only if you turn it on can your friends see your wine type and
        the wines you've saved. We never access your contacts, and connections
        are never visible outside the app.
      </p>

      <h3>Location</h3>
      <p>
        If you tap "Near me," your device may ask for your location so SipSync can
        sort restaurants by distance. That check happens on your device only — your
        location is never sent to us or stored.
      </p>

      <h3>Storage</h3>
      <p>
        Account data is stored with our hosting and database providers. A sign-in
        token is kept on your device so you stay signed in; signing out removes it.
        When you sign in, your phone number goes to Twilio, the company that texts
        you the code.
      </p>

      <h3>Your choices</h3>
      <p>
        You can ask us to delete your account and its data at any time — email
        <a href="mailto:contact@sipsync.tech"> contact@sipsync.tech</a> — and we'll do
        it. If this policy changes, we'll update this page and note the new date.
      </p>
    </div>
  );
}

export function TermsPage({ onBack }) {
  return (
    <div className="legal-page">
      {onBack && <button className="legal-back" onClick={onBack}>← Back</button>}
      <h2>Terms of Use</h2>
      <p className="legal-updated">Last updated December 2, 2026</p>

      <h3>The service</h3>
      <p>
        SipSync is a discovery tool that matches your taste preferences against wine
        lists compiled from restaurants' published menus. By using SipSync you agree
        to these terms.
      </p>

      <h3>Accuracy</h3>
      <p>
        Lists are checked periodically, but menus and prices change without notice.
        Prices may vary at the restaurant, and availability is always the
        restaurant's call. SipSync isn't affiliated with the restaurants listed, and
        a listing isn't an endorsement by the restaurant.
      </p>

      <h3>Acceptable use</h3>
      <p>
        Use SipSync for your own dining decisions. Don't scrape the service, misuse
        other people's accounts, or use it in ways that break the law.
      </p>

      <h3>Liability</h3>
      <p>
        SipSync is provided "as is." To the extent permitted by law, we're not liable
        for decisions made based on list information that turns out to be out of date.
        If any part of these terms is unenforceable, the rest still applies.
      </p>
    </div>
  );
}
