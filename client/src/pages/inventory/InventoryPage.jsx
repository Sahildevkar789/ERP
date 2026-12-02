import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  Eye,
  IndianRupee,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  adjustStock,
  fetchInventory,
  fetchLowStock,
  transferStock,
} from '@/services/inventoryService';
import { fetchProducts, fetchProductDetails } from '@/services/productService';
import { fetchWarehouses } from '@/services/warehouseService';
import { getApiErrorMessage } from '@/services/api';
import { formatNumber, formatPaise } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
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
import { FilterSelect } from '@/components/common/FilterSelect';
import { Pagination } from '@/components/common/Pagination';
import { Modal } from '@/components/common/Modal';
import { DataTable } from '@/components/tables/DataTable';
import { LoadingState } from '@/components/common/LoadingState';

const adjustmentSchema = z.object({
  productId: z.string().min(1, 'Select a product'),
  warehouseId: z.string().min(1, 'Select a warehouse'),
  type: z.enum([
    'opening_stock',
    'purchase_receipt',
    'sale',
    'adjustment_in',
    'adjustment_out',
    'sales_return',
    'purchase_return',
    'damaged',
    'correction',
  ]),
  direction: z.enum(['in', 'out']).optional(),
  quantity: z.coerce.number().int().positive('Quantity must be > 0'),
  reason: z.string().trim().min(2, 'Reason is required').max(300),
  notes: z.string().trim().max(500).optional(),
});

const transferSchema = z
  .object({
    productId: z.string().min(1, 'Select a product'),
    fromWarehouseId: z.string().min(1, 'Select source warehouse'),
    toWarehouseId: z.string().min(1, 'Select destination warehouse'),
    quantity: z.coerce.number().int().positive('Quantity must be > 0'),
    reason: z.string().trim().min(2, 'Reason is required').max(300),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((d) => d.fromWarehouseId !== d.toWarehouseId, {
    message: 'Destination warehouse must differ from source warehouse',
    path: ['toWarehouseId'],
  });

const MOVEMENT_LABELS = [
  { value: 'opening_stock', label: 'Opening Stock (+)' },
  { value: 'purchase_receipt', label: 'Purchase Receipt (+)' },
  { value: 'adjustment_in', label: 'Manual Adjustment In (+)' },
  { value: 'sales_return', label: 'Sales Return (+)' },
  { value: 'sale', label: 'Sales Deduction (-)' },
  { value: 'adjustment_out', label: 'Manual Adjustment Out (-)' },
  { value: 'purchase_return', label: 'Purchase Return (-)' },
  { value: 'damaged', label: 'Damaged Stock (-)' },
  { value: 'correction', label: 'Stock Correction (+/-)' },
];

export function InventoryPage({ initialLowStock = false }) {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const currency = user?.company?.currency || 'INR';

  const [lowStockTab, setLowStockTab] = useState(initialLowStock);
  const [search, setSearch] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [page, setPage] = useState(1);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [detailProductId, setDetailProductId] = useState(null);

  const canAdjust =
    hasPermission('inventory', 'update') &&
    hasPermission('stock_movements', 'create');

  const warehousesQuery = useQuery({
    queryKey: ['warehouses-active'],
    queryFn: () => fetchWarehouses({ status: 'active' }),
  });

  const productsQuery = useQuery({
    queryKey: ['products-active-list'],
    queryFn: () => fetchProducts({ status: 'active', limit: 100 }),
    enabled: adjustOpen || transferOpen,
  });

  const inventoryQuery = useQuery({
    queryKey: ['inventory', { lowStockTab, page, search, warehouseId }],
    queryFn: () => {
      const params = {
        page,
        limit: 10,
        ...(search.trim() && { search: search.trim() }),
        ...(warehouseId && { warehouseId }),
      };
      return lowStockTab ? fetchLowStock(params) : fetchInventory(params);
    },
  });

  const detailQuery = useQuery({
    queryKey: ['product-detail', detailProductId],
    queryFn: () => fetchProductDetails(detailProductId),
    enabled: Boolean(detailProductId),
  });

  const adjustForm = useForm({
    resolver: zodResolver(adjustmentSchema),
    defaultValues: {
      productId: '',
      warehouseId: '',
      type: 'adjustment_in',
      direction: 'in',
      quantity: 1,
      reason: '',
      notes: '',
    },
  });

  const transferForm = useForm({
    resolver: zodResolver(transferSchema),
    defaultValues: {
      productId: '',
      fromWarehouseId: '',
      toWarehouseId: '',
      quantity: 1,
      reason: '',
      notes: '',
    },
  });

  const adjustMutation = useMutation({
    mutationFn: adjustStock,
    onSuccess: () => {
      toast.success('Stock adjustment recorded');
      setAdjustOpen(false);
      adjustForm.reset();
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
    },
    onError: (err) => {
      toast.error('Adjustment failed', getApiErrorMessage(err));
    },
  });

  const transferMutation = useMutation({
    mutationFn: transferStock,
    onSuccess: () => {
      toast.success('Stock transferred between warehouses');
      setTransferOpen(false);
      transferForm.reset();
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
    },
    onError: (err) => {
      toast.error('Transfer failed', getApiErrorMessage(err));
    },
  });

  const warehouses = warehousesQuery.data?.warehouses || [];
  const products = productsQuery.data?.products || [];
  const items = inventoryQuery.data?.items || [];
  const summary = inventoryQuery.data?.summary || {
    totalUnits: 0,
    totalValuationPaise: 0,
    lowStockCount: 0,
  };
  const pagination = inventoryQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };

  const warehouseFilterOptions = [
    { value: '', label: 'All warehouses' },
    ...warehouses.map((w) => ({ value: w.id, label: `${w.name} (${w.code})` })),
  ];

  const columns = [
    {
      key: 'productName',
      header: 'Product',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.productName}</p>
          <p className="text-xs text-slate-500">
            SKU: {row.sku} · {row.unit}
          </p>
        </div>
      ),
    },
    {
      key: 'warehouseName',
      header: 'Warehouse',
      render: (row) => `${row.warehouseName} (${row.warehouseCode})`,
    },
    {
      key: 'quantityOnHand',
      header: 'Current',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-slate-900">
          {formatNumber(row.quantityOnHand)}
        </span>
      ),
    },
    {
      key: 'reservedQuantity',
      header: 'Reserved',
      align: 'right',
      render: (row) => formatNumber(row.reservedQuantity),
    },
    {
      key: 'availableQuantity',
      header: 'Available',
      align: 'right',
      render: (row) => {
        const isLow = row.quantityOnHand <= row.reorderLevel;
        return (
          <Badge variant={isLow ? 'danger' : 'success'}>
            {formatNumber(row.availableQuantity)}
          </Badge>
        );
      },
    },
    {
      key: 'reorderLevel',
      header: 'Min / Reorder',
      align: 'right',
      render: (row) => `${row.minimumStockLevel} / ${row.reorderLevel}`,
    },
    {
      key: 'valuationPaise',
      header: 'Valuation',
      align: 'right',
      render: (row) => formatPaise(row.valuationPaise, currency),
    },
    {
      key: 'actions',
      header: 'Details',
      align: 'right',
      render: (row) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setDetailProductId(row.productId)}
        >
          <Eye className="h-3.5 w-3.5" />
          Stock
        </Button>
      ),
    },
  ];

  const selectedAdjustmentType = adjustForm.watch('type');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title={lowStockTab ? 'Low-Stock Alerts' : 'Inventory Overview'}
        description="Track real-time warehouse stock, valuation, adjustments, and inter-warehouse transfers"
        actions={
          canAdjust && (
            <>
              <Button
                variant="outline"
                onClick={() => setTransferOpen(true)}
              >
                <ArrowLeftRight className="h-4 w-4" />
                Transfer Stock
              </Button>
              <Button onClick={() => setAdjustOpen(true)}>
                <SlidersHorizontal className="h-4 w-4" />
                Adjust Stock
              </Button>
            </>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Units on Hand"
          value={formatNumber(summary.totalUnits)}
          subtitle="Across all active warehouses"
          icon={Boxes}
          isLoading={inventoryQuery.isLoading}
        />
        <StatCard
          title="Total Stock Valuation"
          value={formatPaise(summary.totalValuationPaise, currency)}
          subtitle="Valued at product cost price"
          icon={IndianRupee}
          tone="success"
          isLoading={inventoryQuery.isLoading}
        />
        <StatCard
          title="Low-Stock Records"
          value={formatNumber(summary.lowStockCount)}
          subtitle="At or below reorder threshold"
          icon={AlertTriangle}
          tone={summary.lowStockCount > 0 ? 'danger' : 'success'}
          isLoading={inventoryQuery.isLoading}
        />
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={!lowStockTab ? 'primary' : 'outline'}
              onClick={() => {
                setLowStockTab(false);
                setPage(1);
              }}
            >
              All Inventory
            </Button>
            <Button
              size="sm"
              variant={lowStockTab ? 'danger' : 'outline'}
              onClick={() => {
                setLowStockTab(true);
                setPage(1);
              }}
            >
              Low-Stock ({summary.lowStockCount})
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search product or SKU..."
              className="w-56"
            />
            <FilterSelect
              value={warehouseId}
              onChange={(val) => {
                setWarehouseId(val);
                setPage(1);
              }}
              options={warehouseFilterOptions}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <DataTable
            columns={columns}
            data={items}
            isLoading={inventoryQuery.isLoading}
            isError={inventoryQuery.isError}
            errorMessage={getApiErrorMessage(inventoryQuery.error)}
            onRetry={inventoryQuery.refetch}
            emptyTitle={
              lowStockTab
                ? 'No low-stock items'
                : 'No inventory records yet'
            }
            emptyDescription={
              lowStockTab
                ? 'All tracked inventory is above reorder levels.'
                : 'Record an opening stock or purchase receipt adjustment to initialize inventory.'
            }
          />
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>

      {/* Stock Adjustment Modal */}
      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title="Record Stock Adjustment"
        description="Atomically updates warehouse inventory and writes an immutable movement entry"
      >
        <form
          onSubmit={adjustForm.handleSubmit((v) => adjustMutation.mutate(v))}
          className="space-y-3"
        >
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Product
            </label>
            <select
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              {...adjustForm.register('productId')}
            >
              <option value="">Select product...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
            {adjustForm.formState.errors.productId && (
              <p className="text-xs text-red-600">
                {adjustForm.formState.errors.productId.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Warehouse
            </label>
            <select
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              {...adjustForm.register('warehouseId')}
            >
              <option value="">Select warehouse...</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.code})
                </option>
              ))}
            </select>
            {adjustForm.formState.errors.warehouseId && (
              <p className="text-xs text-red-600">
                {adjustForm.formState.errors.warehouseId.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Movement Type
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...adjustForm.register('type')}
              >
                {MOVEMENT_LABELS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="Quantity"
              type="number"
              min="1"
              error={adjustForm.formState.errors.quantity?.message}
              {...adjustForm.register('quantity')}
            />
          </div>

          {selectedAdjustmentType === 'correction' && (
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Correction Direction
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...adjustForm.register('direction')}
              >
                <option value="in">Increase Stock (+)</option>
                <option value="out">Decrease Stock (-)</option>
              </select>
            </div>
          )}

          <Input
            label="Reason"
            placeholder="Physical cycle count variance"
            error={adjustForm.formState.errors.reason?.message}
            {...adjustForm.register('reason')}
          />

          <Input
            label="Notes (Optional)"
            placeholder="Additional reference details"
            {...adjustForm.register('notes')}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAdjustOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={adjustMutation.isPending}>
              {adjustMutation.isPending ? 'Recording...' : 'Submit Adjustment'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Stock Transfer Modal */}
      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Transfer Stock Between Warehouses"
        description="Atomically deducts from source warehouse and adds to destination warehouse"
      >
        <form
          onSubmit={transferForm.handleSubmit((v) =>
            transferMutation.mutate(v)
          )}
          className="space-y-3"
        >
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Product
            </label>
            <select
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              {...transferForm.register('productId')}
            >
              <option value="">Select product...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
            {transferForm.formState.errors.productId && (
              <p className="text-xs text-red-600">
                {transferForm.formState.errors.productId.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                From Warehouse
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...transferForm.register('fromWarehouseId')}
              >
                <option value="">Source...</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                To Warehouse
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...transferForm.register('toWarehouseId')}
              >
                <option value="">Destination...</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.code})
                  </option>
                ))}
              </select>
              {transferForm.formState.errors.toWarehouseId && (
                <p className="text-xs text-red-600">
                  {transferForm.formState.errors.toWarehouseId.message}
                </p>
              )}
            </div>
          </div>

          <Input
            label="Quantity"
            type="number"
            min="1"
            error={transferForm.formState.errors.quantity?.message}
            {...transferForm.register('quantity')}
          />

          <Input
            label="Reason"
            placeholder="Branch stock replenishment"
            error={transferForm.formState.errors.reason?.message}
            {...transferForm.register('reason')}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setTransferOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={transferMutation.isPending}>
              {transferMutation.isPending ? 'Transferring...' : 'Transfer Stock'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Product-wise stock details modal */}
      <Modal
        open={Boolean(detailProductId)}
        onClose={() => setDetailProductId(null)}
        title="Product-Wise Stock Details"
        description="Current, reserved, and available stock across warehouses"
      >
        {detailQuery.isLoading ? (
          <LoadingState label="Loading warehouse balances..." rows={3} />
        ) : detailQuery.data ? (
          <div className="space-y-3 text-sm">
            <div>
              <p className="font-semibold text-slate-900">
                {detailQuery.data.product.name}
              </p>
              <p className="text-xs text-slate-500">
                SKU: {detailQuery.data.product.sku}
              </p>
            </div>
            {detailQuery.data.stockByWarehouse.length === 0 ? (
              <p className="text-xs text-slate-500">
                No warehouse stock recorded.
              </p>
            ) : (
              <div className="space-y-2">
                {detailQuery.data.stockByWarehouse.map((row) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-slate-800">
                      {row.warehouseName} ({row.warehouseCode})
                    </span>
                    <span className="text-slate-700">
                      On Hand: <strong>{row.quantityOnHand}</strong> · Reserved:{' '}
                      <strong>{row.reservedQuantity}</strong> · Avail:{' '}
                      <strong>{row.availableQuantity}</strong>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default InventoryPage;
