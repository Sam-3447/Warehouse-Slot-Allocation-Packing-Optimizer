import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthShell, Password } from './Auth';
import { Field, Message } from '../components/Common';
import { api } from '../lib/api';
import { useQuery } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { applicationToken, saveApplicationToken, clearApplicationToken } from '../lib/account';

function useCooldown() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  return [seconds, setSeconds];
}

function useLinkToken() {
  const location = useLocation();
  const navigate = useNavigate();
  const [token] = useState(
    () =>
      new URLSearchParams(location.hash.slice(1)).get('token') ||
      new URLSearchParams(location.search).get('token') ||
      ''
  );
  useEffect(() => {
    if (token) navigate(location.pathname, { replace: true });
  }, [navigate, location.pathname, token]);
  return /^[a-f0-9]{64}$/.test(token) ? token : '';
}

const RecoveryIntro = () => (
  <>
    A clear route
    <br />
    back to your
    <br />
    <span className="accent">workspace.</span>
  </>
);
const AccountLinks = () => (
  <div className="account-bottom-links">
    <Link to="/signin">Back to sign in</Link>
    <Link to="/application">Application status</Link>
  </div>
);

export function ForgotPassword() {
  const configuration = useQuery((signal) => api('/api/auth/configuration', { signal }), [], 0);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [sent, setSent] = useState(false);
  const [seconds, setSeconds] = useCooldown();
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/auth/forgot-password', {
        method: 'POST',
        body: { email: new FormData(event.currentTarget).get('email').trim() },
      });
      setSent(true);
      setSeconds(60);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  const available = configuration.data?.passwordRecoveryAvailable;
  return (
    <AuthShell title="Recover your password" intro={<RecoveryIntro />}>
      <div className="eyebrow">ACCOUNT RECOVERY</div>
      <h2>{sent ? 'Check your inbox' : 'Forgot your password?'}</h2>
      <p className="sub">
        {sent
          ? 'If an eligible account exists for this email, a reset link will be sent. Check your inbox and spam folder. The link expires in 30 minutes.'
          : 'Enter your registered company email. We’ll send a link to help you set a new password.'}
      </p>
      <Message error={configuration.error} onRetry={configuration.reload} />
      <Message error={error} />
      {configuration.loading && (
        <p className="account-field-help" role="status">
          Checking recovery availability…
        </p>
      )}
      {available === false && (
        <p className="account-notice">
          Email recovery is not available yet. Your platform administrator needs to configure
          account email before a reset link can be sent.
        </p>
      )}
      <form className="account-form" onSubmit={submit}>
        <Field
          label="Company email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={160}
        />
        <button className="enter-btn" disabled={busy || !available || seconds > 0}>
          {busy
            ? 'REQUESTING LINK…'
            : seconds
              ? `WAIT ${seconds}s TO RESEND`
              : sent
                ? 'SEND ANOTHER LINK'
                : 'SEND RESET LINK'}
        </button>
      </form>
      <p className="account-field-help">
        Platform administrator credentials are managed separately by the deployment administrator.
      </p>
      <AccountLinks />
    </AuthShell>
  );
}

export function ResetPassword() {
  const token = useLinkToken();
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [done, setDone] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (fields.password !== fields.confirmPassword) {
      setError(new Error('The two passwords do not match.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api('/api/auth/reset-password', { method: 'POST', body: { token, ...fields } });
      logout({ remote: false });
      setDone(true);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthShell title="Set a new password" intro={<RecoveryIntro />}>
      <div className="eyebrow">PASSWORD RESET</div>
      <h2>
        {done ? 'Your password is updated' : token ? 'Set a new password' : 'Open your reset link'}
      </h2>
      <p className="sub">
        {done
          ? 'Previous company sessions have ended. Sign in with your new password to continue.'
          : token
            ? 'Choose a password you do not use elsewhere. This link can be used only once.'
            : 'Use the link from your password-reset email. If it has expired or was already used, request a new one.'}
      </p>
      <Message error={error} />
      {token && !done && (
        <form className="account-form" onSubmit={submit}>
          <Password label="New password" name="password" autoComplete="new-password" />
          <p className="account-field-help">Use at least 8 characters.</p>
          <Password label="Confirm password" name="confirmPassword" autoComplete="new-password" />
          <button className="enter-btn" disabled={busy}>
            {busy ? 'UPDATING PASSWORD…' : 'UPDATE PASSWORD'}
          </button>
        </form>
      )}
      {done && (
        <Link className="enter-btn account-action-link" to="/signin">
          SIGN IN WITH NEW PASSWORD
        </Link>
      )}
      {!done && (
        <div className="account-bottom-links">
          <Link to="/forgot-password">Request a new reset link</Link>
          <Link to="/signin">Back to sign in</Link>
        </div>
      )}
    </AuthShell>
  );
}

export function VerifyEmail() {
  const token = useLinkToken();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [done, setDone] = useState(false);
  async function verify() {
    setBusy(true);
    setError(null);
    try {
      const result = await api('/api/auth/verify-email', { method: 'POST', body: { token } });
      saveApplicationToken(result.applicationToken);
      setDone(true);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthShell
      title="Verify your company email"
      intro={
        <>
          Your company.
          <br />
          Your next
          <br />
          <span className="accent">chapter.</span>
        </>
      }
    >
      <div className="eyebrow">EMAIL VERIFICATION</div>
      <h2>
        {done
          ? 'Your email is verified'
          : token
            ? 'Confirm your email'
            : 'Open your verification link'}
      </h2>
      <p className="sub">
        {done
          ? 'Your email step is complete. Company approval is separate; check your application to see what comes next.'
          : token
            ? 'Confirm that this email address belongs to you. This does not approve your company or grant warehouse access.'
            : 'Use the link from your verification email. You can request another link from your application-status page.'}
      </p>
      <Message error={error} />
      {token && !done && (
        <button className="enter-btn" disabled={busy} onClick={verify}>
          {busy ? 'VERIFYING EMAIL…' : 'VERIFY EMAIL'}
        </button>
      )}
      <Link
        className={done ? 'enter-btn account-action-link' : 'account-standalone-link'}
        to="/application"
      >
        {done ? 'VIEW APPLICATION STATUS' : 'Open application status'}
      </Link>
      <div className="account-bottom-links">
        <Link to="/signin">Back to sign in</Link>
      </div>
    </AuthShell>
  );
}

export function ApplicationStatus() {
  const [token, setToken] = useState(applicationToken),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [message, setMessage] = useState('');
  const [seconds, setSeconds] = useCooldown();
  const q = useQuery(
    async (signal) =>
      token
        ? { ...(await api('/api/auth/application-status', { token, signal })), scope: token }
        : { application: null },
    [token],
    30000
  );
  const application = q.data?.scope === token ? q.data.application : null;
  useEffect(() => {
    if (q.error?.status === 401) {
      clearApplicationToken();
      setToken('');
      setError(q.error);
    }
  }, [q.error]);
  useEffect(() => {
    if (application) setSeconds(application.retryAfterSeconds || 0);
  }, [application, setSeconds]);
  async function access(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await api('/api/auth/application-access', { method: 'POST', body: data });
      saveApplicationToken(result.applicationToken);
      setToken(result.applicationToken);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      const result = await api('/api/auth/resend-verification', { method: 'POST', token });
      setMessage(result.message);
      setSeconds(result.retryAfterSeconds || 60);
      q.reload();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  function changeAccount() {
    api('/api/auth/logout', { method: 'POST', token }).catch(() => {});
    clearApplicationToken();
    setToken('');
    setError(null);
    setMessage('');
  }
  const rejected = application?.status === 'rejected';
  const ready = application?.readyToSignIn;
  return (
    <AuthShell
      title="Application status"
      intro={
        <>
          A clear view
          <br />
          of your next
          <br />
          <span className="accent">step.</span>
        </>
      }
    >
      <div className="eyebrow">COMPANY APPLICATION</div>
      <h2>
        {!token
          ? 'Track your application'
          : ready
            ? 'Your workspace is ready'
            : rejected
              ? 'Your application needs attention'
              : 'Your application, in view'}
      </h2>
      <Message error={error} />
      {token && <Message error={q.error} onRetry={q.reload} />}
      <Message>{message}</Message>
      {!token ? (
        <>
          <p className="sub">
            Use your registered company email and password to check verification and review status.
          </p>
          <form className="account-form" onSubmit={access}>
            <Field
              label="Company email"
              name="email"
              type="email"
              autoComplete="username"
              required
            />
            <Password />
            <button className="enter-btn" disabled={busy}>
              {busy ? 'CHECKING APPLICATION…' : 'CHECK APPLICATION'}
            </button>
          </form>
          <div className="account-bottom-links">
            <Link to="/forgot-password">Forgot password?</Link>
            <Link to="/signup">Register your company</Link>
            <Link to="/signin">Back to sign in</Link>
          </div>
        </>
      ) : !application ? (
        <p className="account-field-help" role="status">
          Checking your application…
        </p>
      ) : (
        <>
          <p className="sub">
            {application.name}
            <br />
            <span className="account-address">{application.email}</span>
          </p>
          <div
            className={
              'account-status-badge ' +
              (ready ? 'is-approved' : rejected ? 'is-rejected' : 'is-pending')
            }
          >
            {ready
              ? 'READY TO SIGN IN'
              : rejected
                ? 'NOT APPROVED'
                : application.status === 'approved'
                  ? 'EMAIL STEP REQUIRED'
                  : 'AWAITING REVIEW'}
          </div>
          {application.reference && (
            <div className="account-reference">
              <span>APPLICATION REFERENCE</span>
              <code>{application.reference}</code>
            </div>
          )}
          <ol className="account-timeline">
            <li className="is-complete">
              <span className="account-step-marker">✓</span>
              <div>
                <strong>Application received</strong>
                <p>
                  {application.createdAt
                    ? new Date(application.createdAt).toLocaleDateString()
                    : 'Your registration is on record.'}
                </p>
              </div>
            </li>
            <li
              className={
                application.emailVerified
                  ? 'is-complete'
                  : application.emailVerificationRequired
                    ? 'is-current'
                    : ''
              }
            >
              <span className="account-step-marker">{application.emailVerified ? '✓' : '2'}</span>
              <div>
                <strong>Email verification</strong>
                <p>
                  {application.emailVerified
                    ? 'Your email address is verified.'
                    : application.emailVerificationRequired
                      ? 'Open the verification link sent to your company email.'
                      : 'Not required for this account. You can continue with the review step.'}
                </p>
              </div>
            </li>
            <li
              className={
                application.status === 'approved'
                  ? 'is-complete'
                  : rejected
                    ? 'is-rejected'
                    : 'is-current'
              }
            >
              <span className="account-step-marker">
                {application.status === 'approved' ? '✓' : rejected ? '!' : '3'}
              </span>
              <div>
                <strong>Platform review</strong>
                <p>
                  {application.status === 'approved'
                    ? 'Your company application is approved.'
                    : rejected
                      ? 'The platform administrator did not approve this application.'
                      : 'Your company application is awaiting a platform decision.'}
                </p>
              </div>
            </li>
          </ol>
          {rejected && (
            <div className="account-notice is-warning">
              <strong>Review note</strong>
              <p>
                {application.decisionNote ||
                  'Contact your platform administrator to discuss this decision.'}
              </p>
            </div>
          )}
          {ready && (
            <Link className="enter-btn account-action-link" to={'/signin?role=' + application.role}>
              CONTINUE TO SIGN IN
            </Link>
          )}
          {!application.emailVerified && (
            <div className="account-verification-action">
              {application.emailAvailable ? (
                <button
                  className="account-secondary-button"
                  disabled={busy || seconds > 0}
                  onClick={resend}
                >
                  {busy
                    ? 'SENDING…'
                    : seconds
                      ? `RESEND AVAILABLE IN ${seconds}s`
                      : 'SEND VERIFICATION EMAIL'}
                </button>
              ) : (
                <p className="account-field-help">
                  Verification email is currently unavailable. Contact your platform administrator
                  if email verification is required.
                </p>
              )}
            </div>
          )}
          <div className="account-bottom-links">
            <button
              onClick={() => {
                setError(null);
                q.reload();
              }}
              disabled={q.loading}
            >
              Refresh status
            </button>
            <button onClick={changeAccount}>Check another account</button>
            <Link to="/signin">Back to sign in</Link>
          </div>
          <p className="account-field-help">
            Status refreshes automatically. This page does not grant warehouse access.
          </p>
        </>
      )}
    </AuthShell>
  );
}
