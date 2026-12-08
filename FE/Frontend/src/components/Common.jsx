import { Component, useEffect, useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
export function Theme({ name, title, children }) {
  useLayoutEffect(() => {
    document.title = title + ' — OptiVault';
    const links = (
      name === 'spatial'
        ? ['floor', 'spatial']
        : name === 'styles'
          ? ['bootstrap.min', 'styles']
          : [name]
    ).map((sheet) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/styles/' + sheet + '.css';
      document.head.appendChild(link);
      return link;
    });
    document.body.dataset.page = name;
    return () => {
      links.forEach((link) => link.remove());
      delete document.body.dataset.page;
      document.documentElement.removeAttribute('data-theme');
    };
  }, [name, title]);
  return children;
}
export function Message({ error, children, onRetry }) {
  if (!error && !children) return null;
  return (
    <div
      className={'app-message ' + (error ? 'error' : 'success')}
      role={error ? 'alert' : 'status'}
    >
      {error?.message || children}
      {onRetry && (
        <button type="button" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
export const Loading = ({ children = 'Loading warehouse data…' }) => (
  <div className="app-loading" role="status">
    {children}
  </div>
);
export function Header({ title, subtitle, children, search }) {
  const { user, logout } = useAuth();
  return (
    <header>
      <Link to="/" className="logo">
        <div className="sq">O</div>
        <div>
          <b>{title}</b>
          <span>{subtitle}</span>
        </div>
      </Link>
      {search}
      <div className="hright">
        {children}
        <button
          type="button"
          className="avatar"
          aria-label="Sign out"
          onClick={() => logout({ redirect: true })}
          title={'Sign out ' + user.email}
        >
          {(user.company || user.email).slice(0, 2).toUpperCase()}
        </button>
      </div>
    </header>
  );
}
export function Modal({
  title,
  children,
  onClose,
  variant = '',
  eyebrow,
  subtitle,
  footer,
  headingActions,
}) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    node.showModal();
    return () => {
      if (node.open) node.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={'react-dialog ' + variant}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-content">
        <div
          className={
            'dialog-heading ' + (variant.includes('inspector-panel') ? 'inspector-head' : '')
          }
        >
          <div>
            {eyebrow && <div className="dialog-tag">{eyebrow}</div>}
            <h2 className={variant.includes('inspector-panel') ? 'inspector-pill' : undefined}>
              {title}
            </h2>
            {subtitle && <p className="dialog-sub">{subtitle}</p>}
          </div>
          <div className={headingActions ? 'dialog-head-actions' : undefined}>
            {headingActions}
            <button
              type="button"
              className="dialog-close"
              aria-label="Close dialog"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </div>
        <div className="dialog-body">{children}</div>
        {footer && <div className="dialog-footer">{footer}</div>}
      </div>
    </dialog>
  );
}
export function Field({ label, name, ...props }) {
  return (
    <label className="react-field">
      <span className="field-label field-title">{label}</span>
      <input name={name} {...props} />
    </label>
  );
}
export function StatCards({ cards }) {
  return (
    <div className="stats">
      {cards.map(([label, value, detail]) => (
        <div className="stat" key={label}>
          <div className="l">{label}</div>
          <b>{value}</b>
          <small>{detail}</small>
        </div>
      ))}
    </div>
  );
}
export class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <main>
        <h1>This page could not be displayed.</h1>
        <p>Reload the page to try again.</p>
        <button onClick={() => window.location.reload()}>Reload</button>
      </main>
    ) : (
      this.props.children
    );
  }
}
