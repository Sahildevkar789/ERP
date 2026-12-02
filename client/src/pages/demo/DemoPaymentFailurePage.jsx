import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, RotateCcw, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/common/Card';
import { DemoStoreLayout } from './DemoStoreLayout';

export default function DemoPaymentFailurePage() {
  const { state } = useLocation();

  return (
    <DemoStoreLayout cartCount={0} mode="test">
      <div className="mx-auto max-w-xl py-8">
        <Card>
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-700">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <CardTitle className="text-xl">Payment Failed or Cancelled</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-center">
            <p className="text-slate-600">
              {state?.reason ||
                'Your Razorpay test payment did not complete. No inventory was deducted and no completed payment was recorded.'}
            </p>
            {state?.razorpayOrderId && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                Gateway Order: <code>{state.razorpayOrderId}</code>
                {state?.errorCode && ` · Code: ${state.errorCode}`}
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Link to="/demo/checkout">
                <Button>
                  <RotateCcw className="h-4 w-4" /> Retry Checkout
                </Button>
              </Link>
              <Link to="/demo/store">
                <Button variant="outline">
                  <ShoppingBag className="h-4 w-4" /> Back to Storefront
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </DemoStoreLayout>
  );
}
