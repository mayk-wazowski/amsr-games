import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { TopBar, Modal, Segmented, Stars } from '../components/common.jsx';
import { useGame, go, toast, refreshProfile, refreshSession, gameStore } from '../app/gameStore.js';
import AdSlot from '../ads/AdSlot.jsx';
import { auth, progress, CUSTOMERS, sfx } from '../app/modules.js';
import { SITE } from '../hub/site.js';

function Field({ label, children, error, hint }) {
  return (
    <label className="field">
      {label}
      {children}
      {error ? <span className="tiny" style={{ color: 'var(--danger)', fontWeight: 600 }}>{error}</span> : hint ? <span className="tiny muted">{hint}</span> : null}
    </label>
  );
}

function RecoveryCodes({ codes, note, onDone }) {
  const [ok, setOk] = useState(false);
  const text = `Pore Perfect recovery codes\n\nEach code works once. Keep them somewhere safe.\n\n${codes.join('\n')}\n`;
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = 'pore-perfect-recovery-codes.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <Modal title="Save your recovery codes">
      <div className="col" style={{ gap: 12 }}>
        <p className="small" style={{ lineHeight: 1.5 }}>
          {note ||
            'There is no email on your account, so these codes are the only way back in if you forget your password. Each code works once. They are shown only now.'}
        </p>
        <div className="recovery-code" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 15 }}>
          {codes.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
        <div className="row">
          <button
            className="btn"
            style={{ flex: 1 }}
            onClick={() => {
              navigator.clipboard?.writeText(text).then(
                () => toast('Codes copied', 'good'),
                () => toast('Copy is blocked here. Use Download instead.', 'bad')
              );
            }}
          >
            Copy
          </button>
          <button className="btn" style={{ flex: 1 }} onClick={download}>
            <Icon name="download" size={16} /> Download
          </button>
        </div>
        <label className="row small" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ width: 20, height: 20 }} />I have saved my recovery codes
        </label>
        <button className="btn btn-primary btn-block" disabled={!ok} onClick={onDone}>
          Continue
        </button>
      </div>
    </Modal>
  );
}

function AuthForms({ online }) {
  const [tab, setTab] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [avail, setAvail] = useState(null);
  const [codes, setCodes] = useState(null);

  const check = useMemo(() => (tab === 'register' && auth.checkSignUp ? auth.checkSignUp(username, password) : null), [tab, username, password]);

  useEffect(() => {
    if (tab !== 'register' || !auth.checkUsername || !username || check?.username) {
      setAvail(null);
      return;
    }
    const t = setTimeout(() => {
      Promise.resolve(auth.checkUsername(username))
        .then((r) => setAvail(r))
        .catch(() => setAvail(null));
    }, 400);
    return () => clearTimeout(t);
  }, [tab, username, check?.username]);

  const done = async (msg) => {
    await refreshSession();
    await refreshProfile();
    try {
      await progress.loadProfile?.({ refresh: true });
      await refreshProfile();
    } catch {
      /* fine */
    }
    sfx(['success_chime', 'ui_confirm']);
    toast(msg, 'good');
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (tab === 'register' && password !== confirm) return setError('The two passwords don’t match.');
    setBusy(true);
    try {
      if (tab === 'login') {
        await auth.login(username, password);
        await done(`Welcome back, ${username.trim()}!`);
      } else if (tab === 'register') {
        const r = await auth.register(username, password);
        if (r?.recoveryCodes?.length) setCodes({ list: r.recoveryCodes, note: r.recoveryNote });
        else await done('Account created');
      } else if (tab === 'recover') {
        if (!auth.recover) throw new Error('Recovery is not available.');
        const r = await auth.recover(username, code, password);
        await done(`Password changed. ${r?.remainingCodes != null ? `${r.remainingCodes} recovery codes left.` : ''}`);
      }
      setPassword('');
      setConfirm('');
    } catch (err) {
      sfx(['ui_error']);
      setError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const availText = avail == null ? null : (avail.available ?? avail === true) ? 'Username is free' : avail.message || 'That username is taken';

  return (
    <div className="panel pad col" style={{ gap: 14 }}>
      <Segmented
        value={tab}
        onChange={(v) => {
          setTab(v);
          setError('');
        }}
        options={[
          { value: 'login', label: 'Sign in' },
          { value: 'register', label: 'Create account' },
          { value: 'recover', label: 'Forgot password' },
        ]}
      />
      {online === false && (
        <div className="chip rose" style={{ padding: 10, lineHeight: 1.4, whiteSpace: 'normal' }}>
          Accounts aren’t available right now. You can keep playing: your progress is saved on this device.
        </div>
      )}
      <form className="col" style={{ gap: 12 }} onSubmit={submit}>
        <Field label="Username" error={tab === 'register' && username ? check?.username || null : null} hint={tab === 'register' ? availText || '3 to 20 letters, numbers, _ or -' : null}>
          <input className="input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={24} required />
        </Field>
        {tab === 'recover' && (
          <Field label="Recovery code" hint="Looks like ABCD-EFGH-JKMN">
            <input className="input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required />
          </Field>
        )}
        <Field
          label={tab === 'recover' ? 'New password' : 'Password'}
          hint={tab !== 'login' ? (password && check?.password && !check.password.ok ? check.password.problems?.[0] : 'At least 10 characters. A short phrase works well.') : null}
        >
          <input
            className="input"
            type="password"
            autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        {tab === 'register' && (
          <Field label="Confirm password">
            <input className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </Field>
        )}
        {error && (
          <span className="small" style={{ color: 'var(--danger)', fontWeight: 600 }}>
            {error}
          </span>
        )}
        <button className="btn btn-primary btn-lg" disabled={busy}>
          {busy ? 'Please wait…' : tab === 'login' ? 'Sign in' : tab === 'register' ? 'Create account' : 'Reset password'}
        </button>
        {tab === 'register' && (
          <p className="tiny muted" style={{ lineHeight: 1.5 }}>
            No email needed. You’ll get 10 one-time recovery codes instead. Your guest progress on this device moves into the new account.
          </p>
        )}
      </form>
      {codes && (
        <RecoveryCodes
          codes={codes.list}
          note={codes.note}
          onDone={async () => {
            setCodes(null);
            await done('Account created. Your progress now saves online.');
          }}
        />
      )}
    </div>
  );
}

function AccountPanel({ session, profile }) {
  const [modal, setModal] = useState(null);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState(null);
  const [left, setLeft] = useState(null);

  useEffect(() => {
    if (auth.remainingRecoveryCodes) Promise.resolve(auth.remainingRecoveryCodes()).then(setLeft, () => {});
  }, []);

  const run = async (fn, ok) => {
    setBusy(true);
    try {
      const said = await fn();
      toast(typeof said === 'string' ? said : ok, 'good');
      setModal(null);
      setPw('');
      setPw2('');
    } catch (e) {
      toast(e?.message || 'That didn’t work.', 'bad', 3200);
    } finally {
      setBusy(false);
    }
  };

  const modeChip = { online: ['mint', 'Online · saving to server'], offline: ['rose', 'Offline · will sync later'], guest: ['', 'Guest · this device only'] }[profile?.mode] || ['', ''];

  return (
    <div className="panel pad col" style={{ gap: 12 }}>
      <div className="row">
        <span className="ico" style={{ width: 52, height: 52, borderRadius: 16, display: 'grid', placeItems: 'center', background: 'rgba(127,224,196,0.15)', color: 'var(--mint)' }}>
          <Icon name="user" size={26} />
        </span>
        <div className="col" style={{ gap: 4, flex: 1 }}>
          <h3>{session.username}</h3>
          {modeChip[1] && <span className={`chip ${modeChip[0]}`}>{modeChip[1]}</span>}
          {profile?.pendingResults > 0 && <span className="tiny muted">{profile.pendingResults} finished {profile.pendingResults === 1 ? 'visit' : 'visits'} waiting to be sent</span>}
        </div>
      </div>
      {left != null && <span className="small muted">{left} recovery codes left</span>}
      <div className="row wrap">
        {progress.syncNow && (
          <button
            className="btn"
            onClick={() =>
              run(async () => {
                const r = await progress.syncNow();
                await refreshProfile();
                if (r?.offline) throw new Error('The server can\u2019t be reached yet. Your results are safe on this device.');
                return r?.waiting ? `${r.waiting} more ${r.waiting === 1 ? 'result goes' : 'results go'} out tomorrow (daily limit)` : null;
              }, 'Synced')
            }
          >
            <Icon name="reset" size={16} /> Sync now
          </button>
        )}
        {auth.changePassword && (
          <button className="btn" onClick={() => setModal('password')}>
            Change password
          </button>
        )}
        {auth.regenerateRecoveryCodes && (
          <button className="btn" onClick={() => setModal('codes')}>
            New recovery codes
          </button>
        )}
        <button
          className="btn"
          onClick={() =>
            run(async () => {
              const out = await auth.logout();
              await refreshSession();
              await progress.loadProfile?.({ refresh: true });
              await refreshProfile();
              return out?.done === false ? 'Signed out on this device. The server gets told as soon as it answers.' : null;
            }, 'Signed out')
          }
        >
          <Icon name="logout" size={16} /> Sign out
        </button>
        {auth.deleteAccount && (
          <button className="btn btn-danger" onClick={() => setModal('delete')}>
            Delete account
          </button>
        )}
      </div>

      {modal === 'password' && (
        <Modal title="Change password" onClose={() => setModal(null)}>
          <div className="col" style={{ gap: 12 }}>
            <Field label="Current password">
              <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
            </Field>
            <Field label="New password" hint="At least 10 characters">
              <input className="input" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            </Field>
            <button className="btn btn-primary" disabled={busy} onClick={() => run(() => auth.changePassword(pw, pw2), 'Password changed')}>
              Save
            </button>
          </div>
        </Modal>
      )}
      {modal === 'codes' && (
        <Modal title="New recovery codes" onClose={() => setModal(null)}>
          <div className="col" style={{ gap: 12 }}>
            <p className="small">Your old codes stop working. Enter your password to continue.</p>
            <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const c = await auth.regenerateRecoveryCodes(pw);
                  setCodes(c);
                }, 'New codes created')
              }
            >
              Create new codes
            </button>
          </div>
        </Modal>
      )}
      {modal === 'delete' && (
        <Modal title="Delete account" onClose={() => setModal(null)}>
          <div className="col" style={{ gap: 12 }}>
            <p className="small" style={{ lineHeight: 1.5 }}>
              This removes your account and all its progress from the server. It can’t be undone. Enter your password to confirm.
            </p>
            <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
            <button
              className="btn btn-danger"
              disabled={busy || !pw}
              onClick={() =>
                run(async () => {
                  await auth.deleteAccount(pw);
                  await refreshSession();
                  await progress.loadProfile?.({ refresh: true });
                  await refreshProfile();
                }, 'Account deleted')
              }
            >
              Delete forever
            </button>
          </div>
        </Modal>
      )}
      {codes && <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />}
    </div>
  );
}

function Leaderboard() {
  const [period, setPeriod] = useState('weekly');
  const [data, setData] = useState(undefined);
  useEffect(() => {
    if (!progress.getLeaderboard) return setData(null);
    setData(undefined);
    Promise.resolve(progress.getLeaderboard(period)).then(
      (d) => setData(d || null),
      () => setData(null)
    );
  }, [period]);
  return (
    <div className="panel pad col" style={{ gap: 10 }}>
      <AdSlot placement="leaderboard" className="ad-spaced" />
      <div className="row">
        <h3 style={{ flex: 1 }}>Leaderboard</h3>
        <Segmented
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'weekly', label: 'Week' },
            { value: 'all', label: 'All time' },
          ]}
        />
      </div>
      {data === undefined && <span className="muted small">Loading…</span>}
      {data === null && <span className="muted small">{SITE.accounts ? 'Sign in with the account server running to see the leaderboard.' : 'Leaderboards are coming soon.'}</span>}
      {data?.entries?.length === 0 && <span className="muted small">No scores yet this week. Be the first!</span>}
      {data?.entries?.map((e) => (
        <div key={`${e.rank}-${e.username}`} className="breakdown-row" style={e.me ? { color: 'var(--mint)', fontWeight: 700 } : undefined}>
          <span>
            #{e.rank} {e.username} <span className="muted tiny">Lv {e.level}</span>
          </span>
          <strong>{e.points?.toLocaleString?.() ?? e.points}</strong>
        </div>
      ))}
    </div>
  );
}

export default function ProfileScreen() {
  const session = useGame((s) => s.session);
  const profile = useGame((s) => s.profile);
  const [online, setOnline] = useState(null);
  const [achievements, setAchievements] = useState([]);

  useEffect(() => {
    Promise.resolve(auth.serverStatus?.()).then(
      (r) => setOnline(r?.online ?? null),
      () => setOnline(false)
    );
    Promise.resolve(progress.getAchievements()).then(
      (a) => setAchievements(a || []),
      () => {}
    );
  }, [profile]);

  const stats = profile?.stats || {};
  const history = (profile?.history || []).slice(0, 8);
  const custName = (id) => CUSTOMERS.find((c) => c.id === id)?.name || id;

  return (
    <div className="screen dim">
      <div className="screen-body">
        <TopBar title="Profile" onBack={() => go('menu')} />
        <AdSlot placement="profile" className="ad-spaced" />
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', alignItems: 'start' }}>
          <div className="col" style={{ gap: 14 }}>
            {session ? <AccountPanel session={session} profile={profile} /> : SITE.accounts ? <AuthForms online={online} /> : null}
            <div className="panel pad col" style={{ gap: 10 }}>
              <h3>Your clinic</h3>
              <div className="grid small" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                {[
                  ['Level', profile?.level ?? 1],
                  ['Coins', profile?.coins ?? 0],
                  ['Treatments', stats.treatments ?? (profile?.history?.length || 0)],
                  ['Blemishes', stats.blemishes ?? '–'],
                  ['3-star', stats.threeStars ?? '–'],
                  ['Flawless', stats.flawless ?? '–'],
                ].map(([k, v]) => (
                  <div key={k} className="card" style={{ padding: 12 }}>
                    <div className="tiny muted">{k}</div>
                    <strong style={{ fontSize: 20 }}>{typeof v === 'number' ? v.toLocaleString() : v}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="col" style={{ gap: 14 }}>
            <div className="panel pad col" style={{ gap: 10 }}>
              <h3>Achievements</h3>
              {achievements.length === 0 && <span className="small muted">Finish treatments to earn achievements.</span>}
              <div className="grid small">
                {achievements.map((a) => (
                  <div key={a.id} className={`card ${a.unlocked ? '' : 'locked'}`} style={{ padding: 12 }}>
                    <div className="row" style={{ gap: 6 }}>
                      <Icon name="trophy" size={16} style={{ color: a.unlocked ? 'var(--gold)' : 'var(--text-2)' }} />
                      <strong className="small">{a.name}</strong>
                    </div>
                    <div className="tiny muted" style={{ marginTop: 4 }}>
                      {a.desc}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <Leaderboard key={session?.username || "guest"} />
            <div className="panel pad col" style={{ gap: 6 }}>
              <h3>Recent treatments</h3>
              {history.length === 0 && <span className="small muted">Nothing yet.</span>}
              {history.map((h, i) => (
                <div key={i} className="breakdown-row">
                  <span>{custName(h.customerId)}</span>
                  <span className="row" style={{ gap: 10 }}>
                    <Stars count={h.stars || 0} size={13} />
                    <strong>{h.score}</strong>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <AdSlot placement="profileBottom" className="ad-spaced" />
      </div>
    </div>
  );
}
