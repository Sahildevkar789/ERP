import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Minus,
  Plus,
  Receipt,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { fetchWarehouses } from '@/services/warehouseService';
import { fetchCustomers } from '@/services/customerService';
import { fetchPosProducts, posCheckout } from '@/services/orderService';
import { getApiErrorMessage } from '@/services/api';
import { formatPaise } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { Badge } from '@/components/common/Badge';
import { Input } from '@/components/common/Input';
import { SearchInput } from '@/components/common/SearchInput';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { Modal } from '@/components/common/Modal';

const PAYMENT_METHOD_OPTIONS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'other', label: 'Other' },
];

export function PosPage() {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const currency = user?.company?.currency || 'INR';

  const [search, setSearch] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [discountRupees, setDiscountRupees] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentReference, setPaymentReference] = useState('');
  const [cart, setCart] = useState([]);
  const [confirmation, setConfirmation] = useState(null);

  const warehousesQuery = useQuery({
    queryKey: ['warehouses-active'],
    queryFn: () => fetchWarehouses({ status: 'active' }),
  });

  const customersQuery = useQuery({
    queryKey: ['customers-active'],
    queryFn: () => fetchCustomers({ status: 'active', limit: 100 }),
  });

  useEffect(() => {
    const list = warehousesQuery.data?.warehouses || [];
    if (!warehouseId && list.length > 0) {
      const def = list.find((w) => w.isDefault) || list[0];
      setWarehouseId(def.id);
    }
  }, [warehousesQuery.data, warehouseId]);

  const productsQuery = useQuery({
    queryKey: ['pos-products', { warehouseId, q: search }],
    queryFn: () =>
      fetchPosProducts({
        ...(warehouseId && { warehouseId }),
        ...(search.trim() && { q: search.trim() }),
      }),
    enabled: Boolean(warehouseId),
  });

  const checkoutMutation = useMutation({
    mutationFn: posCheckout,
    onSuccess: (data) => {
      toast.success(
        'Checkout completed',
        `Order ${data.order.orderNumber} & Invoice ${data.invoice.invoiceNumber} created.`
      );
      setConfirmation(data);
      setCart([]);
      setDiscountRupees('0');
      setPaymentReference('');
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    },
    onError: (err) => {
      toast.error('Checkout failed', getApiErrorMessage(err));
    },
  });

  const addToCart = (product) => {
    if (product.trackInventory && product.availableQuantity <= 0) {
      toast.error('Out of stock', `${product.name} has 0 available units.`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        if (
          product.trackInventory &&
          existing.quantity + 1 > product.availableQuantity
        ) {
          toast.error('Stock limit reached');
          return prev;
        }
        return prev.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          sellingPricePaise: product.sellingPricePaise,
          taxRateBps: product.taxRateBps || 0,
          availableQuantity: product.availableQuantity,
          trackInventory: product.trackInventory,
          quantity: 1,
        },
      ];
    });
  };

  const updateCartQuantity = (productId, nextQty) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((item) => item.productId !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        if (item.trackInventory && nextQty > item.availableQuantity) {
          toast.error('Exceeds available warehouse stock');
          return item;
        }
        return { ...item, quantity: nextQty };
      })
    );
  };

  const totals = useMemo(() => {
    let subtotalPaise = 0;
    let taxTotalPaise = 0;
    for (const item of cart) {
      const lineSub = item.sellingPricePaise * item.quantity;
      const lineTax = Math.round((lineSub * (item.taxRateBps || 0)) / 10000);
      subtotalPaise += lineSub;
      taxTotalPaise += lineTax;
    }
    const discountPaise = Math.max(
      0,
      Math.round((Number(discountRupees) || 0) * 100)
    );
    const grandTotalPaise = Math.max(
      0,
      subtotalPaise + taxTotalPaise - discountPaise
    );
    return {
      subtotalPaise,
      taxTotalPaise,
      discountPaise,
      grandTotalPaise,
    };
  }, [cart, discountRupees]);

  const handleCheckout = () => {
    if (!warehouseId) {
      toast.error('Select a warehouse first');
      return;
    }
    if (cart.length === 0) {
      toast.error('Cart is empty');
      return;
    }
    checkoutMutation.mutate({
      ...(customerId && { customerId }),
      warehouseId,
      discountTotalPaise: totals.discountPaise,
      paymentMethod,
      paidAmountPaise: totals.grandTotalPaise,
      paymentReference,
      idempotencyKey: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      items: cart.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
      })),
    });
  };

  const warehouses = warehousesQuery.data?.warehouses || [];
  const customers = customersQuery.data?.customers || [];
  const posProducts = productsQuery.data || [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Sales / POS Terminal"
        description="Fast retail checkout with live warehouse stock validation, tax calculation, and instant invoicing"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Product Picker */}
        <div className="lg:col-span-7 space-y-4">
          <Card>
            <CardHeader>
              <div className="w-full flex flex-col sm:flex-row gap-3">
                <SearchInput
                  value={search}
                  onChange={setSearch}
                  placeholder="Search product name, SKU, or scan barcode..."
                  className="flex-1"
                />
                <select
                  value={warehouseId}
                  onChange={(e) => {
                    setWarehouseId(e.target.value);
                    setCart([]);
                  }}
                  aria-label="Select warehouse"
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  {warehouses.length === 0 && (
                    <option value="">No active warehouse</option>
                  )}
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.code})
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>

            <CardContent>
              {!warehouseId ? (
                <EmptyState
                  title="No active warehouse found"
                  description="Create an active warehouse first to sell inventory from POS."
                />
              ) : productsQuery.isLoading ? (
                <LoadingState label="Loading POS catalogue..." rows={4} />
              ) : posProducts.length === 0 ? (
                <EmptyState
                  title="No matching products"
                  description="Add active products or adjust your search query."
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {posProducts.map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => addToCart(prod)}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-all hover:border-slate-900 hover:shadow-sm"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-sm text-slate-900">
                            {prod.name}
                          </p>
                          <Badge
                            variant={
                              prod.availableQuantity > 0 ? 'success' : 'danger'
                            }
                          >
                            {prod.availableQuantity} {prod.unit}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          SKU: {prod.sku}
                          {prod.barcode ? ` · ${prod.barcode}` : ''}
                        </p>
                      </div>
                      <div className="mt-3 flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-900 text-sm">
                          {formatPaise(prod.sellingPricePaise, currency)}
                        </span>
                        <span className="text-slate-500">
                          Tax {(prod.taxRateBps / 100).toFixed(1)}%
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Cart & Checkout */}
        <div className="lg:col-span-5">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-5 w-5 text-slate-700" />
                <div>
                  <CardTitle>Current Cart ({cart.length})</CardTitle>
                  <CardDescription>
                    Review quantities, discount, and payment
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600">
                  Customer
                </label>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="">Walk-in Customer (Auto)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.customerCode})
                    </option>
                  ))}
                </select>
              </div>

              {cart.length === 0 ? (
                <EmptyState
                  icon={ShoppingCart}
                  title="Cart is empty"
                  description="Click any product on the left to add items to this sale."
                />
              ) : (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {cart.map((item) => (
                    <div
                      key={item.productId}
                      className="flex items-center justify-between gap-2 p-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900 truncate">
                          {item.name}
                        </p>
                        <p className="text-slate-500">
                          {formatPaise(item.sellingPricePaise, currency)} each
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateCartQuantity(item.productId, item.quantity - 1)
                          }
                          className="rounded border border-slate-200 p-1 hover:bg-slate-100"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-7 text-center font-semibold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateCartQuantity(item.productId, item.quantity + 1)
                          }
                          className="rounded border border-slate-200 p-1 hover:bg-slate-100"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item.productId, 0)}
                          className="ml-1 rounded p-1 text-red-600 hover:bg-red-50"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label={`Discount (${currency})`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountRupees}
                  onChange={(e) => setDiscountRupees(e.target.value)}
                />
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    {PAYMENT_METHOD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {paymentMethod !== 'cash' && (
                <Input
                  label="Payment Reference (Optional)"
                  placeholder="UPI / Card transaction ID"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                />
              )}

              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatPaise(totals.subtotalPaise, currency)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Tax</span>
                  <span>{formatPaise(totals.taxTotalPaise, currency)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span>-{formatPaise(totals.discountPaise, currency)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                  <span>Grand Total</span>
                  <span>{formatPaise(totals.grandTotalPaise, currency)}</span>
                </div>
              </div>

              <Button
                className="w-full"
                size="lg"
                disabled={cart.length === 0 || checkoutMutation.isPending}
                onClick={handleCheckout}
              >
                <Receipt className="h-4 w-4" />
                {checkoutMutation.isPending
                  ? 'Processing Checkout...'
                  : 'Complete Sale & Generate Invoice'}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Transaction Confirmation Modal */}
      <Modal
        open={Boolean(confirmation)}
        onClose={() => setConfirmation(null)}
        title="Sale Completed"
        description="Order, payment, stock deduction, and invoice recorded atomically"
      >
        {confirmation && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              <div>
                <p className="font-semibold">
                  Order {confirmation.order.orderNumber}
                </p>
                <p className="text-xs">
                  Invoice {confirmation.invoice.invoiceNumber}
                </p>
              </div>
            </div>
            <div className="space-y-1 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Payment Method:</span>
                <strong className="uppercase">
                  {confirmation.payment?.method || '—'}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Amount Paid:</span>
                <strong className="text-slate-900">
                  {formatPaise(confirmation.order.paidAmountPaise, currency)}
                </strong>
              </div>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setConfirmation(null)}>
                Start Next Sale
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default PosPage;
