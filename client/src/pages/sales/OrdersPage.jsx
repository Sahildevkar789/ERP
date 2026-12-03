import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Upload, XCircle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  cancelOrder,
  fetchOrderDetails,
  fetchOrders,
} from '@/services/orderService';
import { ImportPastSalesModal } from '@/components/orders/ImportPastSalesModal';
import { getApiErrorMessage } from '@/services/api';
import { formatDateTime, formatPaise } from '@/utils/formatters';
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
import { SearchInput } from '@/components/common/SearchInput';
import { FilterSelect } from '@/components/common/FilterSelect';
import { Pagination } from '@/components/common/Pagination';
import { Modal } from '@/components/common/Modal';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { DataTable } from '@/components/tables/DataTable';
import { LoadingState } from '@/components/common/LoadingState';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'completed', label: 'Completed' },
  { value: 'pending_payment', label: 'Pending Payment' },
  { value: 'partially_paid', label: 'Partially Paid' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function OrdersPage() {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const currency = user?.company?.currency || 'INR';

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [detailOrderId, setDetailOrderId] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [importOpen, setImportOpen] = useState(false);

  const canCancel = hasPermission('orders', 'update');
  const canImport = hasPermission('orders', 'create');

  const ordersQuery = useQuery({
    queryKey: ['orders', { page, search, status }],
    queryFn: () =>
      fetchOrders({
        page,
        limit: 10,
        ...(search.trim() && { search: search.trim() }),
        ...(status && { status }),
      }),
  });

  const detailQuery = useQuery({
    queryKey: ['order-detail', detailOrderId],
    queryFn: () => fetchOrderDetails(detailOrderId),
    enabled: Boolean(detailOrderId),
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }) => cancelOrder(id, reason),
    onSuccess: () => {
      toast.success('Order cancelled and stock reversed');
      setCancelTarget(null);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Cancel failed', getApiErrorMessage(err)),
  });

  const orders = ordersQuery.data?.orders || [];
  const pagination = ordersQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };

  const columns = [
    {
      key: 'orderNumber',
      header: 'Order #',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.orderNumber}</p>
          <p className="text-xs text-slate-500">
            {formatDateTime(row.orderDate)}
          </p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (row) => row.customer?.name || 'Walk-in',
    },
    {
      key: 'channel',
      header: 'Channel',
      render: (row) => <Badge>{row.channel}</Badge>,
    },
    {
      key: 'grandTotalPaise',
      header: 'Total',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-slate-900">
          {formatPaise(row.grandTotalPaise, currency)}
        </span>
      ),
    },
    {
      key: 'paymentStatus',
      header: 'Payment',
      render: (row) => (
        <Badge
          variant={
            row.paymentStatus === 'paid'
              ? 'success'
              : row.paymentStatus === 'refunded'
                ? 'danger'
                : 'warning'
          }
        >
          {row.paymentStatus}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge
          variant={
            row.status === 'completed'
              ? 'success'
              : row.status === 'cancelled'
                ? 'danger'
                : 'info'
          }
        >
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
            onClick={() => setDetailOrderId(row.id)}
          >
            <Eye className="h-3.5 w-3.5" />
            View
          </Button>
          {canCancel && row.status !== 'cancelled' && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCancelTarget(row)}
              aria-label={`Cancel ${row.orderNumber}`}
            >
              <XCircle className="h-3.5 w-3.5 text-red-600" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Orders"
        description="Track sales orders, invoices, payments, and stock reversal cancellations"
        actions={
          canImport ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setImportOpen(true)}
            >
              <Upload className="h-4 w-4" />
              Import Past Sales CSV
            </Button>
          ) : null
        }
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Order History</CardTitle>
            <CardDescription>
              All sales orders across POS, direct, wholesale, and e-commerce
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search order number..."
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
            data={orders}
            isLoading={ordersQuery.isLoading}
            isError={ordersQuery.isError}
            errorMessage={getApiErrorMessage(ordersQuery.error)}
            onRetry={ordersQuery.refetch}
            emptyTitle="No orders recorded yet"
            emptyDescription="Complete a sale in POS to see orders and generated invoices here."
          />
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>

      <Modal
        open={Boolean(detailOrderId)}
        onClose={() => setDetailOrderId(null)}
        title="Order & Invoice Details"
        description="Immutable item snapshots and payment ledger"
      >
        {detailQuery.isLoading ? (
          <LoadingState label="Loading order details..." rows={3} />
        ) : detailQuery.data?.order ? (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {detailQuery.data.order.orderNumber}
                </p>
                <p className="text-slate-500">
                  Invoice: {detailQuery.data.invoice?.invoiceNumber || '—'}
                </p>
              </div>
              <Badge
                variant={
                  detailQuery.data.order.status === 'cancelled'
                    ? 'danger'
                    : 'success'
                }
              >
                {detailQuery.data.order.status}
              </Badge>
            </div>

            <div className="space-y-1.5">
              {detailQuery.data.order.items.map((item, idx) => (
                <div
                  key={`${item.productId}-${idx}`}
                  className="flex justify-between rounded border border-slate-200 px-3 py-2"
                >
                  <span>
                    {item.productName} ({item.sku}) × {item.quantity}
                  </span>
                  <strong>{formatPaise(item.lineTotalPaise, currency)}</strong>
                </div>
              ))}
            </div>

            <div className="rounded bg-slate-50 p-3 space-y-1">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>
                  {formatPaise(detailQuery.data.order.subtotalPaise, currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Tax</span>
                <span>
                  {formatPaise(detailQuery.data.order.taxTotalPaise, currency)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                <span>Grand Total</span>
                <span>
                  {formatPaise(detailQuery.data.order.grandTotalPaise, currency)}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmModal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() =>
          cancelMutation.mutate({
            id: cancelTarget.id,
            reason: 'Cancelled from Orders management',
          })
        }
        title="Cancel Order"
        description={`Cancel ${cancelTarget?.orderNumber}? Deducted inventory will be reversed and the invoice will be voided.`}
        confirmLabel="Cancel Order"
        variant="danger"
        isLoading={cancelMutation.isPending}
      />

      <ImportPastSalesModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(summary) =>
          toast.success(
            `Imported ${summary.importedOrdersCount} past orders from CSV`
          )
        }
      />
    </div>
  );
}

export default OrdersPage;
