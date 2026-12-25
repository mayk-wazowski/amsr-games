import { useEffect, useState } from 'react';
import { HubShell } from './Hub.jsx';
import { SITE } from './site.js';
import { GAMES } from './games.js';
import { isThisComputer, recheckAdmin, useAdmin } from '../services/admin.js';
import { login, logout, serverStatus } from '../services/auth.js';

const HERE = isThisComputer(window.location.hostname);

function SignIn() {
  const [online, setOnline] = useState(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const look = () => {
    setOnline(null);
    serverStatus({ force: true })
      .then(async (r) => {
        if (r.online) await recheckAdmin(); // still signed in from last time?
        setOnline(!!r.online);
      })
      .catch(() => setOnline(false));
  };
  useEffect(look, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(username, password);
    } catch (err) {
      setError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setPassword('');
      setBusy(false);
    }
  };

  if (online === null) return <p role="status">One moment…</p>;
  if (!online) {
    return (
      <div className="admin-box">
        <h2>Sign-in isn’t running</h2>
        <p>{HERE ? 'It starts by itself a few seconds after Start Live, so try again first. If you’re live, change nothing: streaming works without signing in. Later, close Start Live and open it again.' : 'The account server can’t be reached right now. Try again in a minute.'}</p>
        <button type="button" className="admin-btn" onClick={look}>Try again</button>
        {HERE && <a className="admin-btn quiet" href="/control">Open the stream controls</a>}
      </div>
    );
  }
  return (
    <form className="admin-box" onSubmit={submit}>
      <label>
        Username
        <input autoComplete="username" autoCapitalize="none" spellCheck="false" maxLength={24} required value={username} onChange={(e) => setUsername(e.target.value)} />
      </label>
      <label>
        Password
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="admin-error" role="alert">{error}</p>}
      <button className="admin-btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      {HERE && <p className="admin-note">First time, or forgot the password? Double-click <b>Set Up Admin</b> in the game’s folder.</p>}
    </form>
  );
}

const SignOut = () => (
  <button type="button" className="admin-btn quiet" onClick={() => logout()}>Sign out</button>
);

/** The owner's page: every mode and the stream controls in one place. No ads here (see services/admin.js). */
export default function Admin() {
  const { known, admin, username } = useAdmin();
  useEffect(() => {
    document.title = `Admin · ${SITE.name}`;
  }, []);
  return (
    <HubShell>
      <main className="hub-page admin">
        {!known ? (
          <p role="status">One moment…</p>
        ) : admin ? (
          <>
            <h1>Hi, {username}!</h1>
            <p>You’re signed in as the admin, so no page shows you ads.</p>
            <nav className="admin-tiles" aria-label="Admin">
              <a href="/pore-perfect" style={{ background: '#ffb99f' }}><strong>Freeplay</strong>Straight into popping</a>
              <a href="/control" style={{ background: '#ffd76e' }}><strong>Stream controls</strong>Chat link, pretend gifts, breaks and checks</a>
              <a href="/pore-perfect?screen=menu" style={{ background: '#d3c1ff' }}><strong>All modes</strong>Campaign, daily, shop, clinic and Live</a>
              <a href="/pore-perfect?screen=profile" style={{ background: '#b5e1ff' }}><strong>Account</strong>Change your password</a>
            </nav>
            <p className="admin-more">
              {GAMES.filter((g) => g.status === 'live' && g.id !== 'pore-perfect').map((g) => (
                <a key={g.id} href={g.path}>{g.title}</a>
              ))}
            </p>
            <SignOut />
          </>
        ) : username ? (
          <>
            <h1>Not the admin</h1>
            <p>You’re signed in as {username}, and that account can’t open this page.</p>
            <SignOut />
          </>
        ) : (
          <>
            <h1>Admin</h1>
            <SignIn />
          </>
        )}
      </main>
    </HubShell>
  );
}
