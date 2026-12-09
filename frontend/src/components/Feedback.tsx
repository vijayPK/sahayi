import type { PropsWithChildren } from 'react';

export function Alert({
  children,
  kind = 'error',
}: PropsWithChildren<{ kind?: 'error' | 'success' | 'info' }>) {
  return <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return <div className="loading-state" role="status"><span className="spinner" />{label}…</div>;
}

export function EmptyState({
  title,
  children,
}: PropsWithChildren<{ title: string }>) {
  return <div className="empty-state"><h3>{title}</h3><p>{children}</p></div>;
}

export function PageTitle({
  eyebrow,
  title,
  children,
}: PropsWithChildren<{ eyebrow?: string; title: string }>) {
  return (
    <div className="page-title">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
      </div>
      {children && <div className="page-title-action">{children}</div>}
    </div>
  );
}

export function FormError({ message }: { message: string }) {
  return <Alert>{message}</Alert>;
}
