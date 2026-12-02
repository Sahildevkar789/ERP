import { Link } from 'react-router-dom';
import { ShieldCheck, ShoppingBag, Store } from 'lucide-react';
import { Badge } from '@/components/common/Badge';

export function DemoStoreLayout({ cartCount = 0, mode = 'test', children }) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-xs font-semibold text-amber-900 flex items-center justify-center gap-2">
        <ShieldCheck className="h-4 w-4 text-amber-700" />
        <span>
          DEMO STOREFRONT — RAZORPAY {String(mode || 'test').toUpperCase()} MODE (Simulated transactions only · Real money is never charged)
        </span>
      </div>

      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/demo/store" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-emerald-400">
              <Store className="h-4 w-4" />
            </div>
            <div>
              <span className="block text-sm font-bold text-slate-900">
                RetailFlow Demo Shop
              </span>
              <span className="block text-[11px] text-slate-500">
                Controlled Portfolio Storefront
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <Badge variant="warning">TEST MODE</Badge>
            <Link
              to="/"
              className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline"
            >
              ERP Admin
            </Link>
            <Link
              to="/demo/checkout"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <ShoppingBag className="h-4 w-4" />
              Checkout ({cartCount})
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        {children}
      </main>
    </div>
  );
}
