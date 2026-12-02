import { Suspense, useMemo, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from '@/components/common/Sidebar';
import { Navbar } from '@/components/common/Navbar';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { LoadingState } from '@/components/common/LoadingState';
import { FloatingAssistantWidget } from '@/components/assistant/FloatingAssistantWidget';
import { SIDEBAR_NAVIGATION } from '@/routes/navigation';

function DashboardLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const breadcrumbItems = useMemo(() => {
    if (location.pathname === '/') {
      return [{ label: 'Dashboard' }];
    }
    for (const group of SIDEBAR_NAVIGATION) {
      const match = group.items.find((item) => item.to === location.pathname);
      if (match) {
        return [{ label: group.section }, { label: match.label }];
      }
    }
    if (location.pathname === '/company/onboarding') {
      return [{ label: 'Administration' }, { label: 'Company Onboarding' }];
    }
    return [{ label: 'Workspace' }];
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">
        <div className="sticky top-0 h-screen">
          <Sidebar />
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 w-64 h-full">
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      {/* Main area */}
      <div className="flex flex-1 flex-col min-w-0">
        <Navbar onOpenMobileNav={() => setMobileOpen(true)} />

        <div className="border-b border-slate-200/80 bg-white/70 px-4 py-2.5 sm:px-6">
          <Breadcrumbs items={breadcrumbItems} />
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Suspense fallback={<LoadingState label="Loading module..." rows={5} />}>
            <Outlet />
          </Suspense>
        </main>
        <FloatingAssistantWidget />
      </div>
    </div>
  );
}

export default DashboardLayout;
