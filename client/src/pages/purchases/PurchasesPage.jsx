import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, PackageCheck, Plus, ShoppingBag, Trash2, XCircle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  approvePurchase,
  cancelPurchase,
  createPurchase,
  fetchPurchaseDetails,
  fetchPurchases,
  receivePurchase,
} from '@/services/purchaseService';
import { fetchSuppliers } from '@/services/supplierService';
import { fetchWarehouses } from '@/services/warehouseService';
import { fetchProducts } from '@/services/productService';
import { getApiErrorMessage } from '@/services/api';
import { formatDate, formatPaise } from '@/utils/formatters';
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
import { FilterSelect } from '@/components/common/FilterSelect';
import { Pagination } from '@/components/common/Pagination';
import { Modal } from '@/components/common/Modal';
import { DataTable } from '@/components/tables/DataTable';
import { LoadingState } from '@/components/common/LoadingState';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'pending_approval', label: 'Pending Approval' },
  { value: 'approved', label: 'Approved' },
  { value: 'partially_received', label: 'Partially Received' },
  { value: 'received', label: 'Received' },
  { value: 'cancelled', label: 'Cancelled' },
];

function getPoStatusVariant(status) {
  if (status === 'received') return 'success';
  if (status === 'cancelled') return 'danger';
  if (status === 'approved' || status === 'partially_received') return 'info';
  return 'warning';
}

export function PurchasesPage() {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const currency = user?.company?.currency || 'INR';

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [detailPoId, setDetailPoId] = useState(null);
  const [receivePo, setReceivePo] = useState(null);

  // Create PO form state
  const [supplierId, setSupplierId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [submitStatus, setSubmitStatus] = useState('pending_approval');
  const [poNotes, setPoNotes] = useState('');
  const [poItems, setPoItems] = useState([{ productId: '', orderedQty: 1 }]);

  // Receive GRN state
  const [billNumber, setBillNumber] = useState('');
  const [receiveQuantities, setReceiveQuantities] = useState({});

  const canCreate = hasPermission('purchases', 'create');
  const canApprove = hasPermission('purchases', 'approve');
  const canReceive = hasPermission('goods_receipts', 'create');
  const canCancel = hasPermission('purchases', 'deactivate');

  const purchasesQuery = useQuery({
    queryKey: ['purchases', { page, search, status }],
    queryFn: () =>
      fetchPurchases({
        page,
        limit: 10,
        ...(search.trim() && { search: search.trim() }),
        ...(status && { status }),
      }),
  });

  const suppliersQuery = useQuery({
    queryKey: ['suppliers-active'],
    queryFn: () => fetchSuppliers({ status: 'active', limit: 100 }),
    enabled: createOpen,
  });

  const warehousesQuery = useQuery({
    queryKey: ['warehouses-active'],
    queryFn: () => fetchWarehouses({ status: 'active' }),
    enabled: createOpen,
  });

  const productsQuery = useQuery({
    queryKey: ['products-active'],
    queryFn: () => fetchProducts({ status: 'active', limit: 100 }),
    enabled: createOpen,
  });

  const detailQuery = useQuery({
    queryKey: ['purchase-detail', detailPoId],
    queryFn: () => fetchPurchaseDetails(detailPoId),
    enabled: Boolean(detailPoId),
  });

  const createMutation = useMutation({
    mutationFn: createPurchase,
    onSuccess: () => {
      toast.success('Purchase order created');
      setCreateOpen(false);
      setPoItems([{ productId: '', orderedQty: 1 }]);
      setPoNotes('');
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => {
      toast.error('Failed to create purchase order', getApiErrorMessage(err));
    },
  });

  const approveMutation = useMutation({
    mutationFn: approvePurchase,
    onSuccess: () => {
      toast.success('Purchase order approved');
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-detail'] });
    },
    onError: (err) => toast.error('Approval failed', getApiErrorMessage(err)),
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }) => cancelPurchase(id, reason),
    onSuccess: () => {
      toast.success('Purchase order cancelled');
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-detail'] });
    },
    onError: (err) => toast.error('Cancel failed', getApiErrorMessage(err)),
  });

  const receiveMutation = useMutation({
    mutationFn: ({ id, payload }) => receivePurchase(id, payload),
    onSuccess: () => {
      toast.success('Goods received and inventory updated');
      setReceivePo(null);
      setBillNumber('');
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-detail'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) =>
      toast.error('Goods receipt failed', getApiErrorMessage(err)),
  });

  const openReceiveModal = (po) => {
    const initialQty = {};
    po.items.forEach((item) => {
      const rem = item.orderedQty - item.receivedQty;
      if (rem > 0) initialQty[item.productId] = rem;
    });
    setReceiveQuantities(initialQty);
    setBillNumber('');
    setReceivePo(po);
  };

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    const validItems = poItems.filter((i) => i.productId && i.orderedQty > 0);
    if (!supplierId || !warehouseId || validItems.length === 0) {
      toast.error('Select supplier, warehouse, and at least one product');
      return;
    }
    createMutation.mutate({
      supplierId,
      warehouseId,
      status: submitStatus,
      notes: poNotes,
      items: validItems.map((i) => ({
        productId: i.productId,
        orderedQty: Number(i.orderedQty),
      })),
    });
  };

  const handleReceiveSubmit = (e) => {
    e.preventDefault();
    const items = Object.entries(receiveQuantities)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([productId, qty]) => ({
        productId,
        receivedQty: Number(qty),
      }));

    if (items.length === 0) {
      toast.error('Enter received quantity for at least one item');
      return;
    }

    receiveMutation.mutate({
      id: receivePo.id,
      payload: {
        supplierBillNumber: billNumber,
        idempotencyKey: `grn-${receivePo.id}-${Date.now()}`,
        items,
      },
    });
  };

  const purchases = purchasesQuery.data?.purchases || [];
  const pagination = purchasesQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };

  const columns = [
    {
      key: 'poNumber',
      header: 'PO #',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.poNumber}</p>
          <p className="text-xs text-slate-500">{formatDate(row.orderDate)}</p>
        </div>
      ),
    },
    {
      key: 'supplier',
      header: 'Supplier',
      render: (row) => row.supplier?.name || '—',
    },
    {
      key: 'warehouse',
      header: 'Warehouse',
      render: (row) => row.warehouse?.name || '—',
    },
    {
      key: 'grandTotalPaise',
      header: 'Grand Total',
      align: 'right',
      render: (row) => (
        <span className="font-medium text-slate-900">
          {formatPaise(row.grandTotalPaise, currency)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={getPoStatusVariant(row.status)}>
          {row.status.replaceAll('_', ' ')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDetailPoId(row.id)}
          >
            <Eye className="h-3.5 w-3.5" />
            View
          </Button>
          {canApprove &&
            ['draft', 'pending_approval'].includes(row.status) && (
              <Button
                size="sm"
                onClick={() => approveMutation.mutate(row.id)}
                disabled={approveMutation.isPending}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approve
              </Button>
            )}
          {canReceive &&
            ['approved', 'ordered', 'partially_received'].includes(row.status) && (
              <Button size="sm" onClick={() => openReceiveModal(row)}>
                <PackageCheck className="h-3.5 w-3.5" />
                Receive
              </Button>
            )}
          {canCancel &&
            ['draft', 'pending_approval', 'approved'].includes(row.status) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  cancelMutation.mutate({
                    id: row.id,
                    reason: 'Cancelled from Purchases list',
                  })
                }
              >
                <XCircle className="h-3.5 w-3.5 text-red-600" />
              </Button>
            )}
        </div>
      ),
    },
  ];

  const suppliers = suppliersQuery.data?.suppliers || [];
  const warehouses = warehousesQuery.data?.warehouses || [];
  const products = productsQuery.data?.products || [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Purchases"
        description="Create purchase orders, manage approvals, and receive goods into warehouse stock"
        actions={
          canCreate && (
            <Button onClick={() => setCreateOpen(true)}>
              <ShoppingBag className="h-4 w-4" />
              New Purchase Order
            </Button>
          )
        }
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Purchase Orders</CardTitle>
            <CardDescription>
              Stock increases only after goods are received against approved POs
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search PO number..."
              className="w-56"
            />
            <FilterSelect
              value={status}
              onChange={(val) => {
                setStatus(val);
                setPage(1);
              }}
              options={STATUS_OPTIONS}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <DataTable
            columns={columns}
            data={purchases}
            isLoading={purchasesQuery.isLoading}
            isError={purchasesQuery.isError}
            errorMessage={getApiErrorMessage(purchasesQuery.error)}
            onRetry={purchasesQuery.refetch}
            emptyTitle="No purchase orders yet"
            emptyDescription="Create a purchase order for an active supplier to begin procurement."
          />
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>

      {/* Create PO Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Purchase Order"
        description="Line prices default from product cost price in paise"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Supplier
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select supplier...</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Destination Warehouse
              </label>
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select warehouse...</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-slate-700">
                Order Items
              </label>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setPoItems((prev) => [...prev, { productId: '', orderedQty: 1 }])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Add Line
              </Button>
            </div>

            {poItems.map((line, index) => (
              <div key={index} className="flex items-center gap-2">
                <select
                  value={line.productId}
                  onChange={(e) => {
                    const next = [...poItems];
                    next[index].productId = e.target.value;
                    setPoItems(next);
                  }}
                  className="flex h-9 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                >
                  <option value="">Select product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku}) — {formatPaise(p.costPricePaise, currency)}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  value={line.orderedQty}
                  onChange={(e) => {
                    const next = [...poItems];
                    next[index].orderedQty = Number(e.target.value);
                    setPoItems(next);
                  }}
                  className="h-9 w-24 rounded-lg border border-slate-300 px-2.5 text-sm"
                />
                {poItems.length > 1 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setPoItems((prev) => prev.filter((_, i) => i !== index))
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-600" />
                  </Button>
                )}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Initial Status
              </label>
              <select
                value={submitStatus}
                onChange={(e) => setSubmitStatus(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="draft">Draft</option>
                <option value="pending_approval">Submit for Approval</option>
              </select>
            </div>
            <Input
              label="Notes"
              value={poNotes}
              onChange={(e) => setPoNotes(e.target.value)}
              placeholder="Optional delivery instructions"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating...' : 'Create PO'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Goods Receipt Modal */}
      <Modal
        open={Boolean(receivePo)}
        onClose={() => setReceivePo(null)}
        title={`Receive Goods — ${receivePo?.poNumber || ''}`}
        description="Enter quantities physically received into warehouse stock"
      >
        <form onSubmit={handleReceiveSubmit} className="space-y-3">
          <Input
            label="Supplier Bill / Invoice Number (Optional)"
            value={billNumber}
            onChange={(e) => setBillNumber(e.target.value)}
            placeholder="BILL-2026-001"
          />

          <div className="space-y-2">
            {(receivePo?.items || []).map((item) => {
              const remaining = item.orderedQty - item.receivedQty;
              if (remaining <= 0) return null;
              return (
                <div
                  key={item.productId}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {item.productName}
                    </p>
                    <p className="text-slate-500">
                      Ordered: {item.orderedQty} · Already received:{' '}
                      {item.receivedQty} · Remaining: {remaining}
                    </p>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={remaining}
                    value={receiveQuantities[item.productId] ?? 0}
                    onChange={(e) =>
                      setReceiveQuantities((prev) => ({
                        ...prev,
                        [item.productId]: Number(e.target.value),
                      }))
                    }
                    className="h-9 w-24 rounded border border-slate-300 px-2 text-sm"
                  />
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setReceivePo(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={receiveMutation.isPending}>
              {receiveMutation.isPending ? 'Receiving...' : 'Confirm Goods Receipt'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Purchase Detail Modal */}
      <Modal
        open={Boolean(detailPoId)}
        onClose={() => setDetailPoId(null)}
        title="Purchase Order Details"
        description="Line items, approval metadata, and goods receipts"
      >
        {detailQuery.isLoading ? (
          <LoadingState label="Loading purchase order..." rows={3} />
        ) : detailQuery.data?.purchase ? (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {detailQuery.data.purchase.poNumber}
                </p>
                <p className="text-slate-500">
                  Supplier: {detailQuery.data.purchase.supplier?.name} ·
                  Warehouse: {detailQuery.data.purchase.warehouse?.name}
                </p>
              </div>
              <Badge
                variant={getPoStatusVariant(detailQuery.data.purchase.status)}
              >
                {detailQuery.data.purchase.status.replaceAll('_', ' ')}
              </Badge>
            </div>

            <div className="space-y-1.5">
              {detailQuery.data.purchase.items.map((item) => (
                <div
                  key={item.productId}
                  className="flex justify-between rounded border border-slate-200 px-3 py-2"
                >
                  <span>
                    {item.productName} ({item.sku})
                  </span>
                  <span>
                    Rec: {item.receivedQty}/{item.orderedQty} ·{' '}
                    <strong>{formatPaise(item.lineTotalPaise, currency)}</strong>
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded bg-slate-50 p-3 flex justify-between font-semibold text-slate-900">
              <span>Grand Total</span>
              <span>
                {formatPaise(detailQuery.data.purchase.grandTotalPaise, currency)}
              </span>
            </div>

            {detailQuery.data.receipts.length > 0 && (
              <div>
                <p className="font-semibold text-slate-800 mb-1.5">
                  Goods Receipts ({detailQuery.data.receipts.length})
                </p>
                {detailQuery.data.receipts.map((grn) => (
                  <div
                    key={grn.id}
                    className="flex justify-between border-t border-slate-100 py-1.5"
                  >
                    <span>
                      {grn.grnNumber}{' '}
                      {grn.supplierBillNumber
                        ? `(Bill: ${grn.supplierBillNumber})`
                        : ''}
                    </span>
                    <span>{formatDate(grn.receivedDate)}</span>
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

export default PurchasesPage;
