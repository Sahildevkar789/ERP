import { Link, useLocation } from 'react-router-dom';
import { CheckCircle2, FileText, ShoppingBag } from 'lucide-react';
import { formatPaise } from '@/utils/formatters';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/common/Card';
import { DemoStoreLayout } from './DemoStoreLayout';

export default function DemoPaymentSuccessPage() {
  const { state } = useLocation();
  const payment = state?.payment;
  const order = state?.order;
  const invoice = state?.invoice;

  return (
    <DemoStoreLayout cartCount={0} mode={state?.mode || 'test'}>
      <div className="mx-auto max-w-xl py-8">
        <Card>
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <CardTitle className="text-xl">Payment Verified &amp; Order Confirmed</CardTitle>
            <div className="flex justify-center">
              <Badge variant="warning">RAZORPAY TEST MODE</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {payment ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-600">Payment ID</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {payment.razorpayPaymentId || payment.paymentNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ERP Order #</span>
                  <span className="font-semibold text-slate-900">
                    {order?.orderNumber || payment.order?.orderNumber || '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Invoice #</span>
                  <span className="font-semibold text-slate-900">
                    {invoice?.invoiceNumber || 'Issued'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Amount Verified</span>
                  <span className="font-bold text-emerald-700">
                    {formatPaise(payment.amountPaise)}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-center text-slate-600">
                Completed payments appear in your ERP Payments and Invoices ledgers after backend signature verification.
              </p>
            )}

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Link to="/demo/store">
                <Button variant="outline">
                  <ShoppingBag className="h-4 w-4" /> Continue Demo Shopping
                </Button>
              </Link>
              <Link to="/payments">
                <Button>
                  <FileText className="h-4 w-4" /> View in ERP Payments
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </DemoStoreLayout>
  );
}
