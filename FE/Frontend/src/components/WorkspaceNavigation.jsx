import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import Icon from './Icon';

export function ManagementHeader({ children, context }) {
  const { user, logout } = useAuth();
  const platform = user.role === 'platform-admin';
  const identity = platform ? user.email : user.company;
  const role = platform
    ? 'Platform administrator'
    : user.role === 'supervisor'
      ? 'Warehouse supervisor'
      : 'Company administrator';
  return (
    <header className="cw-header">
      <div className="cw-header-inner">
        <Link className="cw-brand" to="/" aria-label="OptiVault home">
          <span>OV</span>
          <strong>
            Opti<span>Vault</span>
          </strong>
          {platform && <small className="pw-platform-label">PLATFORM</small>}
        </Link>
        {context && (
          <div className="cw-workspace-label">
            <span />
            {context}
          </div>
        )}
        {children}
        <div className="cw-account">
          <span className="cw-avatar" aria-hidden="true">
            {platform ? 'PA' : identity.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <strong title={identity}>{identity}</strong>
            <small>{role}</small>
          </div>
          <button
            type="button"
            aria-label="Sign out"
            title="Sign out"
            onClick={() => logout({ redirect: true })}
          >
            <Icon name="exit" size={17} />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}

export function WorkspaceBreadcrumb({ children }) {
  return (
    <div className="cw-breadcrumb" role="navigation" aria-label="Breadcrumb">
      <Link to="/">Home</Link>
      <span aria-hidden="true">/</span>
      <span aria-current="page">{children}</span>
    </div>
  );
}
