import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import '../styles/navigation.css';

export default function PageState({ title, description, error, children }) {
  useEffect(() => {
    document.title = title + ' — OptiVault';
  }, [title]);
  return (
    <main className="page-state">
      <div className="page-state-card">
        <Link to="/" className="page-state-brand" aria-label="OptiVault home">
          Opti<span>Vault</span>
        </Link>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        {error && (
          <p className="page-state-error" role="alert">
            {error.message || error}
          </p>
        )}
        <div className="page-state-actions">{children}</div>
        <Link to="/" className="page-state-home">
          Return to home
        </Link>
      </div>
    </main>
  );
}
