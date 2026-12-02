import { Link, NavLink } from 'react-router-dom';
import { ShieldCheck, Store, X } from 'lucide-react';
import { SIDEBAR_NAVIGATION } from '@/routes/navigation';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/utils/cn';

export function Sidebar({ onNavigate }) {
  const { user, hasPermission } = useAuth();

  return (
    <div className="flex h-full flex-col bg-[#0f172a] text-slate-100">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800 px-5">
        <Link
          to="/"
          onClick={onNavigate}
          className="flex items-center gap-2.5"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 shadow-sm">
            <Store className="h-4 w-4" />
          </div>
          <div>
            <span className="block text-sm font-bold tracking-tight text-white">
              RetailFlow ERP
            </span>
            <span className="block text-[10px] uppercase tracking-wider text-slate-400">
              Enterprise Suite
            </span>
          </div>
        </Link>

        {onNavigate && (
          <button
            type="button"
            className="lg:hidden rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            onClick={onNavigate}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav
        aria-label="Sidebar navigation"
        className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
      >
        {SIDEBAR_NAVIGATION.map((group) => {
          const visibleItems = group.items.filter(
            (item) =>
              !item.permission ||
              hasPermission(item.permission[0], item.permission[1])
          );

          if (visibleItems.length === 0) return null;

          return (
            <div key={group.section}>
              <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.section}
              </p>
              <div className="space-y-0.5">
                {visibleItems.map(({ key, to, label, icon: Icon }) => (
                  <NavLink
                    key={key}
                    to={to}
                    end={to === '/'}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-slate-800 p-4 text-xs text-slate-400">
        <div className="flex items-center gap-1.5 font-medium text-slate-200">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span className="truncate">{user?.company?.name || 'Workspace'}</span>
        </div>
        <p className="mt-0.5 truncate text-slate-400">{user?.role?.name}</p>
      </div>
    </div>
  );
}
