import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  createRazorpayOrder,
  loadRazorpayCheckoutScript,
  readDemoCart,
  reportRazorpayFailure,
  verifyRazorpayPayment,
  writeDemoCart,
} from '@/services/razorpayService';
import { getApiErrorMessage } from '@/services/api';
import { formatPaise } from '@/utils/formatters';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/common/Card';
import { EmptyState } from '@/components/common/EmptyState';
import { DemoStoreLayout } from './DemoStoreLayout';

export default function DemoCheckoutPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [cart, setCart] = useState(() => readDemoCart());
  const [discountRupees, setDiscountRupees] = useState('0');
  const [submitting, setSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');

  const [customerForm, setCustomerForm] = useState({
    name: user?.name || 'Demo Shopper',
    email: user?.email || 'shopper@demo.retailflow.local',
    phone: '+919876543210',
    line1: '100 Commerce Avenue',
    city: 'Mumbai',
    state: 'Maharashtra',
    postalCode: '400001',
    country: 'India',
  });

  useEffect(() => {
    writeDemoCart(cart);
  }, [cart]);

  const updateQty = (productId, delta) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const subtotalPaise = cart.reduce(
    (s, i) => s + i.sellingPricePaise * i.quantity,
    0
  );
  const taxPaise = cart.reduce(
    (s, i) =>
      s + Math.round((i.sellingPricePaise * i.quantity * (i.taxRateBps || 0)) / 10000),
    0
  );
  const rawDiscountPaise = Math.max(
    0,
    Math.round(Number(discountRupees || 0) * 100)
  );
  const discountPaise = Math.min(rawDiscountPaise, subtotalPaise + taxPaise);
  const grandTotalPaise = Math.max(0, subtotalPaise + taxPaise - discountPaise);

  const handleCheckout = async (e) => {
    e.preventDefault();
    setErrorBanner('');

    if (cart.length === 0) {
      setErrorBanner('Your cart is empty.');
      return;
    }

    if (!user) {
      setErrorBanner('Please sign in first to execute authenticated Razorpay checkout.');
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `rzp-demo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const warehouseId = cart.find((c) => c.warehouseId)?.warehouseId;

      const orderResp = await createRazorpayOrder({
        ...(warehouseId && { warehouseId }),
        discountTotalPaise: discountPaise,
        idempotencyKey,
        customer: {
          name: customerForm.name,
          email: customerForm.email,
          phone: customerForm.phone,
          address: {
            line1: customerForm.line1,
            city: customerForm.city,
            state: customerForm.state,
            postalCode: customerForm.postalCode,
            country: customerForm.country,
          },
        },
        items: cart.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
      });

      const scriptLoaded = await loadRazorpayCheckoutScript();
      if (!scriptLoaded || !window.Razorpay) {
        throw new Error(
          'Unable to load Razorpay Standard Checkout SDK (checkout.razorpay.com)'
        );
      }

      const options = {
        key: orderResp.keyId,
        amount: orderResp.razorpayOrder.amount,
        currency: orderResp.razorpayOrder.currency,
        name: 'RetailFlow ERP (TEST MODE)',
        description: `Demo Order ${orderResp.erpOrder.orderNumber}`,
        order_id: orderResp.razorpayOrder.id,
        prefill: {
          name: customerForm.name,
          email: customerForm.email,
          contact: customerForm.phone,
        },
        notes: {
          erpOrderId: orderResp.erpOrder.id,
          mode: orderResp.mode,
        },
        theme: {
          color: '#0f172a',
        },
        handler: async (response) => {
          try {
            const verified = await verifyRazorpayPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            writeDemoCart([]);
            setCart([]);
            navigate('/demo/payment/success', {
              state: {
                payment: verified.payment,
                order: verified.order || orderResp.erpOrder,
                invoice: verified.invoice || orderResp.invoice,
                mode: orderResp.mode,
              },
            });
          } catch (verifyErr) {
            const msg = getApiErrorMessage(verifyErr, 'Payment verification failed');
            navigate('/demo/payment/failure', {
              state: {
                razorpayOrderId: orderResp.razorpayOrder.id,
                reason: msg,
              },
            });
          }
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            addToast('Checkout modal dismissed before payment completion', 'warning');
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', async (failResp) => {
        const errInfo = failResp?.error || {};
        try {
          await reportRazorpayFailure({
            razorpay_order_id:
              errInfo.metadata?.order_id || orderResp.razorpayOrder.id,
            razorpay_payment_id: errInfo.metadata?.payment_id || '',
            reason: errInfo.description || 'Gateway declined payment',
            errorCode: errInfo.code || 'PAYMENT_FAILED',
          });
        } catch {
          // ignore secondary error on failure navigation
        }
        navigate('/demo/payment/failure', {
          state: {
            razorpayOrderId: orderResp.razorpayOrder.id,
            razorpayPaymentId: errInfo.metadata?.payment_id || '',
            reason: errInfo.description || 'Payment failed at gateway',
            errorCode: errInfo.code || 'PAYMENT_FAILED',
          },
        });
      });

      rzp.open();
    } catch (err) {
      setErrorBanner(getApiErrorMessage(err, 'Checkout initialization failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DemoStoreLayout
      cartCount={cart.reduce((s, i) => s + i.quantity, 0)}
      mode="test"
    >
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Demo Checkout</h1>
            <p className="text-sm text-slate-600">
              Razorpay Standard Checkout in verified TEST MODE — backend creates order & verifies signatures
            </p>
          </div>
          <Link to="/demo/store" className="text-xs font-medium text-emerald-700 hover:underline">
            ← Back to Demo Store
          </Link>
        </div>

        <Alert variant="warning" title="TEST MODE — Do Not Enter Live Cards">
          Real money is never charged in Demo Checkout (`RAZORPAY_MODE=test`). Orders are settled in ERP only after server-side Razorpay signature & amount verification.
        </Alert>

        {!user && (
          <Alert variant="info" title="Sign in required for authenticated ERP tenant checkout">
            Please{' '}
            <Link to="/login" className="font-semibold underline">
              sign in to your ERP workspace
            </Link>{' '}
            (e.g. demo admin <code>admin@demo.retailflow.local</code>) before placing a Razorpay test order.
          </Alert>
        )}

        {errorBanner && <Alert variant="error">{errorBanner}</Alert>}

        {cart.length === 0 ? (
          <EmptyState
            title="Your demo cart is empty"
            description="Browse controlled demo items in the storefront to start checkout."
            action={
              <Link to="/demo/store">
                <Button>
                  <ShoppingBag className="h-4 w-4" /> Browse Storefront
                </Button>
              </Link>
            }
          />
        ) : (
          <form onSubmit={handleCheckout} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Cart Items ({cart.length})</CardTitle>
                </CardHeader>
                <CardContent className="divide-y divide-slate-100">
                  {cart.map((item) => (
                    <div
                      key={item.productId}
                      className="flex flex-wrap items-center justify-between gap-4 py-3"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-500">
                          {item.sku} · {formatPaise(item.sellingPricePaise)} each
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => updateQty(item.productId, -1)}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </Button>
                        <span className="w-8 text-center text-sm font-semibold">
                          {item.quantity}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => updateQty(item.productId, 1)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => updateQty(item.productId, -item.quantity)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Customer &amp; Shipping Address</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input
                    label="Full Name"
                    required
                    value={customerForm.name}
                    onChange={(e) =>
                      setCustomerForm({ ...customerForm, name: e.target.value })
                    }
                  />
                  <Input
                    label="Phone"
                    required
                    value={customerForm.phone}
                    onChange={(e) =>
                      setCustomerForm({ ...customerForm, phone: e.target.value })
                    }
                  />
                  <Input
                    label="Email"
                    type="email"
                    required
                    value={customerForm.email}
                    onChange={(e) =>
                      setCustomerForm({ ...customerForm, email: e.target.value })
                    }
                  />
                  <Input
                    label="Address Line 1"
                    required
                    value={customerForm.line1}
                    onChange={(e) =>
                      setCustomerForm({ ...customerForm, line1: e.target.value })
                    }
                  />
                  <Input
                    label="City"
                    required
                    value={customerForm.city}
                    onChange={(e) =>
                      setCustomerForm({ ...customerForm, city: e.target.value })
                    }
                  />
                  <Input
                    label="State"
                    required
                    value={customerForm.state}
                    onChange={(e) =>
                      setCustomerForm({ ...customerForm, state: e.target.value })
                    }
                  />
                  <Input
                    label="Postal Code"
                    required
                    value={customerForm.postalCode}
                    onChange={(e) =>
                      setCustomerForm({ ...customerForm, postalCode: e.target.value })
                    }
                  />
                  <Input
                    label="Country"
                    required
                    value={customerForm.country}
                    onChange={(e) =>
                      setCustomerForm({ ...customerForm, country: e.target.value })
                    }
                  />
                </CardContent>
              </Card>
            </div>

            <div>
              <Card>
                <CardHeader>
                  <CardTitle>Order Summary</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Input
                    label="Demo Discount (INR)"
                    type="number"
                    min="0"
                    step="0.01"
                    value={discountRupees}
                    onChange={(e) => setDiscountRupees(e.target.value)}
                  />

                  <div className="space-y-2 border-t border-slate-100 pt-3 text-sm">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span>{formatPaise(subtotalPaise)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Estimated GST</span>
                      <span>{formatPaise(taxPaise)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Discount</span>
                      <span>-{formatPaise(discountPaise)}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                      <span>Total Payable</span>
                      <span>{formatPaise(grandTotalPaise)}</span>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="w-full"
                    disabled={submitting || !user || grandTotalPaise <= 0}
                  >
                    <Lock className="h-4 w-4" />
                    {submitting
                      ? 'Opening Razorpay...'
                      : `Pay ${formatPaise(grandTotalPaise)} (Test Mode)`}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </form>
        )}
      </div>
    </DemoStoreLayout>
  );
}
