import type { ReactNode } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { AccountControls } from './AccountControls';
import '../styles/admin.css';

const sections = [
  { id: 'inventory', label: 'Inventory' },
  { id: 'payments', label: 'Payment requests' },
] as const;

export default function AdminLayout({ activePage, children }: {
  activePage: 'inventory' | 'payments';
  children: ReactNode;
}) {
  const { user } = useAuth();
  return <div className="admin-workspace">
    <aside className="admin-sidebar">
      <a href="/admin/" className="workspace-brand">Runway <span>Admin</span></a>
      <nav aria-label="Admin navigation">
        {sections.map(section => <a key={section.id} href={'/admin/' + section.id}
          aria-current={section.id === activePage ? 'page' : undefined}>{section.label}</a>)}
      </nav>
      <a className="store-link" href="/">View storefront <span aria-hidden="true">↗</span></a>
    </aside>
    <div className="admin-content">
      <header className="workspace-bar">
        <span>Commerce operations</span>
        <div><strong>{user?.name}</strong><AccountControls /></div>
      </header>
      {children}
    </div>
  </div>;
}
