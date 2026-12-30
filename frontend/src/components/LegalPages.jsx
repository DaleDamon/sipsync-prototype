import React from 'react';
import '../styles/LegalPages.css';
import { RESTAURANT_COUNT } from '../utils/restaurantCount';

// Static trust-layer pages (Phase 1.3). Disclosure wording is the minimal
// option Dale approved on 2026-12-02. Privacy/Terms are plain-language
// drafts pending attorney review.

// The date the Terms last changed. People agree to this version when they
// sign in; anyone signed in under an older one is asked again. Change it, and
// the date shown on the page, whenever the meaning of the Terms changes.
export const TERMS_VERSION = '2026-12-30';

export function AboutPage({ onBack }) {
  return (
    <div className="legal-page">
      {onBack && <button className="legal-back" onClick={onBack}>← Back</button>}
      <h2>About SipSync</h2>
      <p>
        SipSync helps you find a wine you'll love at Chicago restaurants. Tell us what
        you're in the mood for — or what you usually like — and we match it against the
        actual wine lists of {RESTAURANT_COUNT} Chicago restaurants.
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

      <h3>How we use AI</h3>
      <p>
        We use AI to read restaurants' wine lists and to estimate how each wine tastes
        from its name, grapes, and region. We don't taste the wines, so a bottle may
        differ from its description, and AI can make mistakes. If something looks
        wrong, please report it on the wine's card.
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
      <p className="legal-updated">Last updated December 30, 2026</p>

      <h3>What we collect when you sign in</h3>
      <ul>
        <li>Your phone number, which is also how we identify your account, and your name.</li>
        <li>Your quiz answers and results, your taste settings, and any profiles you save.</li>
        <li>The wines you save and rate, and problems you report with a wine.</li>
        <li>Feedback you send us, and the screen you sent it from.</li>
        <li>
          How you use SipSync: for example, the restaurants you view, the filters you
          set, the quiz questions you answer, the wines you save or show a server,
          when you visit and for how long, and whether you're on a phone or a computer.
        </li>
      </ul>

      <h3>Browsing without an account</h3>
      <p>
        Quiz answers stay on your device until you sign in, and then move into your
        account. Saving a wine needs an account. We also store a random ID on your device and use
        it to record a few basic actions, such as viewing a restaurant, searching,
        seeing matches, sharing a link, joining a table, or being asked to sign in. If you later sign in on that device, we
        link that ID, and what it recorded, to your account.
      </p>
      <p>
        Each time you visit, with or without an account, we record with that ID where
        you came from: the name of the site or app whose link you followed, or a label
        in the link itself, such as the name of one of our ads or posts.
      </p>

      <h3>Wine searches</h3>
      <p>
        We keep the words and filters used in wine searches, and how many results they
        gave, without your name, number or ID. Please don't type personal information
        into the search box.
      </p>

      <h3>When something breaks</h3>
      <p>
        If the app hits an error, we record the error, the kind of screen it happened
        on, and the type of device and browser, without your name, number or ID.
      </p>

      <h3>How we use it</h3>
      <p>
        To run SipSync, personalize your matches (including from how you rate wines), fix problems, and see which parts of
        the app are useful. We don't sell your personal information, and we don't
        share it with restaurants or advertisers.
      </p>

      <h3>Table Mode</h3>
      <p>
        When you start or join a table, the people at it can see the name you enter,
        the wine types you rule out, how well each wine scores for you, and any pick
        you make. A table closes after three hours, or sooner if the host ends it.
        We delete the table and everyone's details about a day later.
      </p>

      <h3>Friends</h3>
      <p>
        Anyone with your invite link can see your first name. People you connect with
        can see your name, your wine type, your taste profile, and the wines you've
        saved, with the restaurants and dates, and which ones you'd order again or
        loved. They don't see wines you rated Pass. This comes with being connected, so
        there's no separate setting: you choose who to connect with, and you can remove
        or block a friend, or remove a saved wine, at any time. Friends never see your phone number, and we
        never access your contacts.
      </p>

      <h3>Location</h3>
      <p>
        If you tap "Near me," your device may ask for your location so SipSync can
        sort restaurants by distance. That happens on your device. Your location isn't
        sent to us or stored.
      </p>

      <h3>Companies that help us run SipSync</h3>
      <ul>
        <li>Google Firebase stores our database.</li>
        <li>Render hosts the site and server, and Cloudflare carries its traffic.</li>
        <li>Twilio receives your phone number so it can text your sign-in code.</li>
        <li>OpenStreetMap supplies the map pictures, so it can tell which area you're viewing.</li>
      </ul>
      <p>
        Like any website, these services receive your device's internet (IP) address.
        Our server also uses it briefly to stop people from overloading or abusing
        SipSync, and doesn't save it to our database.
      </p>

      <h3>What stays on your device</h3>
      <p>
        A sign-in token keeps you signed in for up to six months after your last visit;
        signing out removes it. Your device also remembers small settings, such as your
        last budget, dark mode, tips you've closed, and the last bottle your table
        chose, so we can ask how it was.
      </p>

      <h3>Your choices</h3>
      <p>
        We keep your account information until you delete it. You can do that at any
        time: choose "Delete my account" at the bottom of your Profile, or email
        <a href="mailto:contact@sipsync.tech"> contact@sipsync.tech</a>. That deletes
        your name, number, taste profile, saved wines, ratings, friends, feedback, and
        the record of how you used SipSync. Two things stay: if someone blocked you,
        we keep that block, and if you reported a problem with a wine, we keep the
        report without your name, number, or note. Companies that help us run SipSync
        may hold their own records or backups for a limited time.
      </p>
      <p>
        If this policy changes, we'll update this
        page and note the new date.
      </p>

      <h3>Age</h3>
      <p>
        SipSync is for people 21 and over. If you think someone younger has made an
        account, email us and we'll remove it.
      </p>
    </div>
  );
}

export function TermsPage({ onBack }) {
  return (
    <div className="legal-page">
      {onBack && <button className="legal-back" onClick={onBack}>← Back</button>}
      <h2>Terms of Use</h2>
      <p className="legal-updated">Last updated December 30, 2026</p>

      <h3>The service</h3>
      <p>
        SipSync is a discovery tool that matches your taste preferences against wine
        lists compiled from restaurants' published menus. By signing in to SipSync or
        using it, you agree to these terms.
      </p>

      <h3>Age and alcohol</h3>
      <p>
        You must be 21 or older to use SipSync. SipSync doesn't sell or serve alcohol;
        you order from the restaurant, which may ask for ID. Please drink responsibly,
        and never drink and drive.
      </p>

      <h3>Your account</h3>
      <p>
        You sign in with a code we text to your phone. Use your own number, and don't
        share your codes. Message and data rates may apply. We don't send marketing
        texts. You can delete your account in Profile at any time.
      </p>

      <h3>Friends</h3>
      <p>
        When you connect with someone, you each see the other's taste profile and saved
        wines, including the ones you loved. Only connect with people you're happy to
        share that with. You can remove a friend at any time.
      </p>

      <h3>Accuracy</h3>
      <p>
        Lists are checked periodically, but menus and prices change without notice.
        Prices may vary at the restaurant, and availability is always the
        restaurant's call. SipSync isn't affiliated with the restaurants listed, and
        a listing isn't an endorsement by the restaurant.
      </p>
      <p>
        We use AI to read wine lists and to estimate how each wine tastes. We don't
        taste the wines, and mistakes happen. Match percentages are estimates based on
        what you tell us and those descriptions. They aren't a promise that you'll
        like a wine.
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
