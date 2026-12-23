import { useEffect } from 'react';
import { HubShell } from './Hub.jsx';
import { SITE } from './site.js';
import { CREDITS } from '../app/credits.js';
import './hub.css';

function Page({ title, children }) {
  useEffect(() => {
    document.title = `${title} · ${SITE.name}`;
  }, [title]);
  return (
    <HubShell>
      <main className="hub-page">
        <h1>{title}</h1>
        {children}
      </main>
    </HubShell>
  );
}

const email = SITE.contactEmail;
const site = SITE.domain || 'this website';

export function Privacy() {
  return (
    <Page title="Privacy policy">
      <p className="muted">Last updated {SITE.policyUpdated}.</p>
      <p>
        This policy explains what {SITE.name} ({site}) collects, why, and the choices you have. We keep it short and plain.
      </p>
      <h2>What we collect</h2>
      <ul>
        <li>
          <b>Game progress on your device.</b> Coins, levels, settings and history are stored in your browser so the games remember you.
        </li>
        <li>
          <b>Accounts (optional).</b> If you create an account we store your username, a securely hashed password and your game progress on our
          server. We do not ask for your email or real name.
        </li>
        <li>
          <b>Basic server logs.</b> Our server records requests (such as IP address and time) to keep the service running and secure. Logs are
          kept for a short time.
        </li>
      </ul>
      <h2>Cookies</h2>
      <p>
        We use a cookie to keep you signed in. With your permission, our advertising partner Google also uses cookies. You choose on your first
        visit: <i>Accept all</i> allows personalised ads, <i>Only needed cookies</i> means you only see non-personalised ads. To change your choice,
        clear this site's data in your browser and reload.
      </p>
      <h2>Advertising</h2>
      <p>
        We use Google AdSense to show ads. Third-party vendors, including Google, use cookies to serve ads based on your prior visits to this
        website or other websites. Google's use of advertising cookies enables it and its partners to serve ads to you based on your visit to
        this site and/or other sites on the Internet. You may opt out of personalised advertising by visiting{' '}
        <a href="https://www.google.com/settings/ads" rel="noopener noreferrer" target="_blank">
          Google Ads Settings
        </a>
        . You can also opt out of some third-party vendors' use of cookies for personalised advertising at{' '}
        <a href="https://www.aboutads.info/choices/" rel="noopener noreferrer" target="_blank">
          aboutads.info
        </a>
        . To learn how Google uses information from sites that use its services, see{' '}
        <a href="https://policies.google.com/technologies/partner-sites" rel="noopener noreferrer" target="_blank">
          How Google uses information from sites or apps that use our services
        </a>
        .
      </p>
      <p>Rewarded ads are always your choice: you only see one when you press a button that says so.</p>
      <h2>Children</h2>
      <p>These games are meant for a general audience. We do not knowingly collect personal information from children under 13.</p>
      <h2>Your choices and rights</h2>
      <ul>
        <li>You can play without an account.</li>
        <li>You can delete your account and its progress at any time from the game's Profile screen.</li>
        <li>Depending on where you live, you may have rights to access, correct or delete your data. Contact us and we will help.</li>
      </ul>
      <h2>Contact</h2>
      <p>{email ? <>Questions about privacy: <a href={`mailto:${email}`}>{email}</a></> : 'See the Contact page.'}</p>
    </Page>
  );
}

export function About() {
  return (
    <Page title={`About ${SITE.name}`}>
      <p>
        {SITE.name} is a small collection of calm, satisfying browser games. Each one focuses on a simple, relaxing action and great sound, and runs
        right in your browser with no download.
      </p>
      <h2>The games</h2>
      <p>
        <b>Pore Perfect</b> is a 3D skincare clinic: pop pimples, peel pore strips, paint clay masks and reveal the glow. More games are on the way.
      </p>
      <h2>A note on Pore Perfect</h2>
      <p>Pore Perfect is a fictional, cosmetic game. It is not medical advice. For real skin concerns, talk to a dermatologist.</p>
      <h2>Credits</h2>
      {CREDITS.map((c) => (
        <p key={c.what}>
          <b>{c.what}:</b> {c.text}
        </p>
      ))}
    </Page>
  );
}

export function Contact() {
  return (
    <Page title="Contact">
      {email ? (
        <p>
          Questions, bug reports or business enquiries: <a href={`mailto:${email}`}>{email}</a>
        </p>
      ) : (
        <p>
          The site owner hasn't added a contact address yet. (Owner: add it as <code>contactEmail</code> in <code>src/hub/site.js</code>.)
        </p>
      )}
      <p>We usually reply within a few days.</p>
    </Page>
  );
}
