import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Field, Message, Theme } from '../components/Common';
import Icon from '../components/Icon';
import { returnDestination, saveApplicationToken } from '../lib/account';
import '../styles/account.css';
const roles = [
  ['company-admin', '🏢 Company Admin'],
  ['supervisor', '👷 Supervisor'],
  ['platform-admin', '🛡 Platform Admin'],
];
export function AuthShell({ signup, title, intro, children }) {
  return (
    <Theme name="sigin" title={title || (signup ? 'Register company' : 'Sign in')}>
      <div className="page-grid" aria-hidden="true" />
      <header className="signin-header">
        <Link to="/" className="logo">
          OPTI<span>VAULT</span>
        </Link>
        <div className="header-status">
          <span className="status-item">
            <span className="dot" /> SYSTEM READY
          </span>
          <span className="sep">·</span>
          <span className="status-item">AWAITING ACCESS</span>
          <span className="sep">·</span>
          <Link to="/" className="back-link">
            BACK TO SITE
          </Link>
        </div>
      </header>
      <main className="signin-main">
        <div className="signin-inner">
          <section className="pitch">
            <h1>
              {intro ||
                (signup ? (
                  <>
                    Register once.
                    <br />
                    Run every warehouse
                    <br />
                    on <span className="accent">one</span> engine.
                  </>
                ) : (
                  <>
                    Your warehouse.
                    <br />
                    Your inventory.
                    <br />
                    One <span className="accent">optimized</span> system.
                  </>
                ))}
            </h1>
            <p className="sub">
              Warehouse oversight, stock allocation and clear operational decisions in one
              workspace.
            </p>
            <div className="zone-panel">
              <div className="zone-row">
                <span className="zone-label">
                  ZONE A <span className="dash">—</span> UTILIZATION
                </span>
                <span className="zone-label occ">
                  OCCUPANCY <strong>72%</strong>
                </span>
              </div>
              <div className="slot-cards">
                {[92, 74, 81, 43, 67, 88, 51, 72].map((n, i) => (
                  <div className="scard" key={i}>
                    <div className="scard-label">
                      {i < 4 ? 'A' : 'B'}0{(i % 4) + 1}
                    </div>
                    <div className="scard-pct">{n}%</div>
                    <div className="scard-bar">
                      <i style={{ width: n + '%' }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="zone-foot">
                <span>ILLUSTRATIVE CAPACITY PREVIEW</span>
                <span>VELOCITY · WEIGHT · FRAGILITY</span>
              </div>
            </div>
          </section>
          <section className={'auth-card account-card ' + (signup ? 'signup-card' : '')}>
            {children}
            <div className="secure-note">
              <span className="mark" />
              SECURE ORGANIZATIONAL ACCESS
            </div>
          </section>
        </div>
      </main>
    </Theme>
  );
}
export function Password({
  label = 'Password',
  name = 'password',
  autoComplete = 'current-password',
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="react-field">
      <span className="field-label">{label}</span>
      <div className="pw-wrap">
        <input
          aria-label={label}
          name={name}
          type={visible ? 'text' : 'password'}
          required
          minLength={autoComplete === 'new-password' ? 8 : undefined}
          maxLength={72}
          autoComplete={autoComplete}
        />
        <button
          type="button"
          className="pw-toggle"
          aria-label={visible ? 'Hide password' : 'Show password'}
          onClick={() => setVisible(!visible)}
        >
          <Icon name="eye" size={18} />
        </button>
      </div>
    </label>
  );
}
function GoogleButton({ role, remember, onSuccess, onError }) {
  const host = useRef(null),
    callbacks = useRef({ onSuccess, onError, role, remember });
  callbacks.current = { onSuccess, onError, role, remember };
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    (async () => {
      const { clientId } = await api('/api/auth/google/client-id');
      if (!clientId || !active) return;
      if (!window.google?.accounts)
        await new Promise((resolve, reject) => {
          let script = document.querySelector('script[data-google-sdk]');
          if (script) {
            script.addEventListener('load', resolve, { once: true });
            script.addEventListener('error', reject, { once: true });
            return;
          }
          script = document.createElement('script');
          script.dataset.googleSdk = 'true';
          script.src = 'https://accounts.google.com/gsi/client';
          script.async = true;
          script.onload = resolve;
          script.onerror = reject;
          document.head.appendChild(script);
        });
      if (!active || !host.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          try {
            callbacks.current.onSuccess(
              await api('/api/auth/google', {
                method: 'POST',
                body: {
                  credential: response.credential,
                  role: callbacks.current.role,
                  remember: callbacks.current.remember,
                },
              })
            );
          } catch (error) {
            callbacks.current.onError(error);
          }
        },
      });
      window.google.accounts.id.renderButton(host.current, {
        type: 'standard',
        size: 'large',
        width: 320,
      });
      setAvailable(true);
    })().catch(() => {
      if (active) setAvailable(false);
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className="google-auth-box" hidden={role === 'platform-admin'}>
      <div ref={host} />
      {available && <p className="field-hint">OR WITH EMAIL AND PASSWORD</p>}
    </div>
  );
}
export function SignIn({ platform = false }) {
  const { login, user, ready, sessionError } = useAuth(),
    navigate = useNavigate(),
    [params, setParams] = useSearchParams(),
    location = useLocation();
  const selected = params.get('role'),
    role =
      platform || selected === 'platform-admin'
        ? 'platform-admin'
        : roles.some((r) => r[0] === selected)
          ? selected
          : 'company-admin';
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [remember, setRemember] = useState(false);
  const complete = (result) => {
    login(result, remember);
    navigate(returnDestination(result.user.role, location.state?.from || params.get('next')), {
      replace: true,
      state: location.state?.workspaceReturn
        ? { workspaceReturn: location.state.workspaceReturn }
        : null,
    });
  };
  const fail = (err) => {
    if (err.data?.applicationToken) {
      saveApplicationToken(err.data.applicationToken);
      navigate('/application', { replace: true });
    } else setError(err);
  };
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    try {
      complete(
        await api('/api/auth/login', {
          method: 'POST',
          body: { email: f.get('email').trim(), password: f.get('password'), role, remember },
        })
      );
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }
  if (user && ready && !sessionError)
    return (
      <Navigate
        to={returnDestination(user.role, location.state?.from || params.get('next'))}
        state={
          location.state?.workspaceReturn
            ? { workspaceReturn: location.state.workspaceReturn }
            : null
        }
        replace
      />
    );
  return (
    <AuthShell title={role === 'platform-admin' ? 'Platform administrator sign in' : 'Sign in'}>
      <div className="eyebrow">
        {role === 'platform-admin' ? 'PLATFORM ADMINISTRATION' : 'WELCOME BACK'}
      </div>
      <h2>
        {role === 'platform-admin' ? 'Platform administrator sign in' : 'Sign in to OptiVault'}
      </h2>
      <p className="sub">
        {role === 'platform-admin'
          ? 'Use your configured platform administrator credentials.'
          : 'Use the company email registered to your workspace.'}
      </p>
      {sessionStorage.getItem('optivault-session-ended') && (
        <p className="account-notice" role="status">
          Your session ended. Sign in again to continue.
        </p>
      )}
      {role !== 'platform-admin' && (
        <div className="role-switcher-card">
          <div className="role-switcher-head">
            <span className="rsw-title">ACCESS PORTAL ROLE</span>
            <span className="rsw-badge">{role.replaceAll('-', ' ').toUpperCase()}</span>
          </div>
          <div className="role-pills">
            {roles
              .filter(([value]) => value !== 'platform-admin')
              .map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={'role-pill ' + (role === value ? 'active' : '')}
                  aria-pressed={role === value}
                  onClick={() => {
                    setParams(
                      (current) => {
                        const next = new URLSearchParams(current);
                        next.set('role', value);
                        return next;
                      },
                      { state: location.state, replace: true }
                    );
                    setError(null);
                  }}
                >
                  <span className="rp-ico">{label.split(' ')[0]}</span>
                  <span>{label.split(' ').slice(1).join(' ')}</span>
                </button>
              ))}
          </div>
          <div className="role-dest-hint">
            <span className="hint-bullet">●</span>
            <span>
              {role === 'company-admin'
                ? 'Company-wide overview & facility management.'
                : role === 'supervisor'
                  ? 'Warehouse floor allocation & inventory.'
                  : 'Platform approvals & company accounts.'}
            </span>
          </div>
        </div>
      )}
      <Message error={error} />
      {role !== 'platform-admin' && (
        <GoogleButton role={role} remember={remember} onSuccess={complete} onError={fail} />
      )}
      <form id="signinForm" className="account-form" onSubmit={submit}>
        <Field
          label="Organization email"
          name="email"
          type="email"
          required
          autoComplete="username"
          placeholder="Enter the email"
        />
        <Password />
        {role !== 'platform-admin' && (
          <div className="account-recovery-link">
            <Link to="/forgot-password">Forgot password?</Link>
          </div>
        )}
        <label className="remember">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />{' '}
          Remember this device
        </label>
        <button className="enter-btn" disabled={busy}>
          {busy ? 'VERIFYING…' : 'ENTER WORKSPACE →'}
        </button>
        <p className="form-row form-row-bottom">
          No workspace yet?{' '}
          <Link className="register-link" to="/signup">
            REGISTER COMPANY
          </Link>
        </p>
      </form>
      <div className="account-bottom-links">
        {role === 'platform-admin' ? (
          <Link to="/signin">Company sign in</Link>
        ) : (
          <>
            <Link to="/application">Check application status</Link>
            <Link to="/platform/signin">Platform administration</Link>
          </>
        )}
      </div>
    </AuthShell>
  );
}
export function SignUp() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [result, setResult] = useState(null);
  async function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (data.password !== data.confirmPassword) {
      setError(new Error('The two passwords do not match.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const registration = await api('/api/auth/register', {
        method: 'POST',
        body: { ...data, warehouseCount: Number(data.warehouseCount) },
      });
      if (registration.applicationToken) saveApplicationToken(registration.applicationToken);
      setResult(registration);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthShell signup>
      {result ? (
        <>
          <div className="eyebrow">REGISTRATION RECEIVED</div>
          <h2>Thank you, {result.company.name}.</h2>
          <p className="sub">
            Your company application has been received. Check email verification and platform
            approval in one place.
          </p>
          <p className="tracking-chip">{result.reference}</p>
          <Link to="/application" className="enter-btn">
            TRACK APPLICATION
          </Link>
        </>
      ) : (
        <>
          <div className="eyebrow">COMPANY REGISTRATION</div>
          <h2>Register your company</h2>
          <p className="sub">
            Register your company to request workspace access. You can track your application after
            submitting.
          </p>
          <Message error={error} />
          <form id="signupForm" className="account-form" onSubmit={submit}>
            <Field
              label="Company name"
              name="companyName"
              required
              maxLength={160}
              autoComplete="organization"
            />
            <Field
              label="Contact person"
              name="contactName"
              required
              maxLength={160}
              autoComplete="name"
            />
            <Field
              label="Company email"
              name="workEmail"
              type="email"
              required
              autoComplete="email"
            />
            <Field
              label="Warehouses to manage (1–10)"
              name="warehouseCount"
              type="number"
              min="1"
              max="10"
              required
              defaultValue="1"
            />
            <Password autoComplete="new-password" />
            <p className="account-field-help">
              Use at least 8 characters. Choose a password you do not use elsewhere.
            </p>
            <Password label="Confirm password" name="confirmPassword" autoComplete="new-password" />
            <button className="enter-btn" disabled={busy}>
              {busy ? 'SENDING…' : 'SEND REGISTRATION →'}
            </button>
            <p className="form-row">
              Already registered?{' '}
              <Link className="register-link" to="/signin">
                SIGN IN
              </Link>
            </p>
          </form>
        </>
      )}
    </AuthShell>
  );
}
