import { Link } from 'react-router-dom';

export function NotFound({ message = 'We couldn’t find that page.' }: { message?: string }) {
  return (
    <div className="center-page">
      <div className="stack gap-12" style={{ alignItems: 'center', textAlign: 'center' }}>
        <h1 className="page-title">Page not found</h1>
        <p className="muted">{message}</p>
        <Link className="btn btn-primary" to="/">
          Go home
        </Link>
      </div>
    </div>
  );
}
