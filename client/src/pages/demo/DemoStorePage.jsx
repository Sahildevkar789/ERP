import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Minus, Package, Plus, ShoppingCart } from 'lucide-react';
import {
  fetchDemoCatalog,
  readDemoCart,
  writeDemoCart,
} from '@/services/razorpayService';
import { getApiErrorMessage } from '@/services/api';
import { formatPaise } from '@/utils/formatters';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { LoadingState } from '@/components/common/LoadingState';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { Card, CardContent } from '@/components/common/Card';
import { DemoStoreLayout } from './DemoStoreLayout';

const API_ORIGIN = (
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
).replace(/\/api\/v1\/?$/, '');

export default function DemoStorePage() {
  const [cart, setCart] = useState(() => readDemoCart());

  useEffect(() => {
    writeDemoCart(cart);
  }, [cart]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['razorpay-demo-catalog'],
    queryFn: fetchDemoCatalog,
  });

  const products = data?.products || [];
  const currency = data?.currency || 'INR';

  const getCartQty = (productId) =>
    cart.find((item) => item.productId === productId)?.quantity || 0;

  const updateCartQty = (product, delta) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (!existing && delta > 0) {
        return [
          ...prev,
          {
            productId: product.id,
            name: product.name,
            sku: product.sku,
            sellingPricePaise: product.sellingPricePaise,
            taxRateBps: product.taxRateBps || 0,
            imageUrl: product.imageUrl || '',
            availableStock: product.availableStock,
            warehouseId: data?.warehouseId || '',
            quantity: 1,
          },
        ];
      }
      if (!existing) return prev;

      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((i) => i.productId !== product.id);
      }
      const cappedQty =
        product.availableStock > 0
          ? Math.min(nextQty, product.availableStock)
          : nextQty;
      return prev.map((i) =>
        i.productId === product.id ? { ...i, quantity: cappedQty } : i
      );
    });
  };

  const totalCartItems = cart.reduce((s, i) => s + i.quantity, 0);
  const cartSubtotalPaise = cart.reduce(
    (s, i) => s + i.sellingPricePaise * i.quantity,
    0
  );

  return (
    <DemoStoreLayout cartCount={totalCartItems} mode={data?.mode || 'test'}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {data?.companyName || 'RetailFlow Demo Store'}
            </h1>
            <p className="text-sm text-slate-600">
              Controlled demo catalog synced with RetailFlow ERP inventory and Razorpay Test Checkout
            </p>
          </div>
          {totalCartItems > 0 && (
            <Link to="/demo/checkout">
              <Button>
                <ShoppingCart className="h-4 w-4" />
                Proceed to Checkout ({totalCartItems} items ·{' '}
                {formatPaise(cartSubtotalPaise, currency)})
              </Button>
            </Link>
          )}
        </div>

        {isLoading ? (
          <LoadingState label="Loading controlled demo products..." rows={4} />
        ) : isError ? (
          <ErrorState
            title="Unable to load demo storefront"
            message={getApiErrorMessage(error)}
            onRetry={refetch}
          />
        ) : products.length === 0 ? (
          <EmptyState
            title="No demo products available"
            description="Run npm run seed:demo in the backend to provision [DEMO] RetailFlow Flagship Store products."
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => {
              const qty = getCartQty(product.id);
              const imgSrc = product.imageUrl
                ? product.imageUrl.startsWith('http')
                  ? product.imageUrl
                  : `${API_ORIGIN}${product.imageUrl}`
                : null;

              return (
                <Card key={product.id} className="flex flex-col overflow-hidden">
                  <div className="h-44 bg-slate-100 flex items-center justify-center relative border-b border-slate-100">
                    {imgSrc ? (
                      <img
                        src={imgSrc}
                        alt={product.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package className="h-12 w-12 text-slate-400" />
                    )}
                    <div className="absolute top-3 left-3">
                      <Badge variant="info">DEMO ITEM</Badge>
                    </div>
                    <div className="absolute top-3 right-3">
                      <Badge
                        variant={product.availableStock > 0 ? 'success' : 'danger'}
                      >
                        {product.availableStock > 0
                          ? `${product.availableStock} in stock`
                          : 'Out of stock'}
                      </Badge>
                    </div>
                  </div>

                  <CardContent className="flex flex-1 flex-col justify-between p-5 space-y-4">
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-emerald-700">
                        {product.categoryName} · {product.sku}
                      </p>
                      <h2 className="text-base font-bold text-slate-900">
                        {product.name}
                      </h2>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {product.description}
                      </p>
                    </div>

                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <div className="flex items-baseline justify-between">
                        <span className="text-lg font-bold text-slate-900">
                          {formatPaise(product.sellingPricePaise, currency)}
                        </span>
                        <span className="text-xs text-slate-500">
                          +{((product.taxRateBps || 0) / 100).toFixed(1)}% GST
                        </span>
                      </div>

                      {qty === 0 ? (
                        <Button
                          className="w-full"
                          disabled={product.availableStock <= 0}
                          onClick={() => updateCartQty(product, 1)}
                        >
                          <ShoppingCart className="h-4 w-4" />
                          {product.availableStock > 0 ? 'Add to Cart' : 'Out of Stock'}
                        </Button>
                      ) : (
                        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Decrease ${product.name}`}
                            onClick={() => updateCartQty(product, -1)}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </Button>
                          <span className="text-sm font-semibold text-slate-900">
                            {qty} in cart
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Increase ${product.name}`}
                            disabled={qty >= product.availableStock}
                            onClick={() => updateCartQty(product, 1)}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </DemoStoreLayout>
  );
}
