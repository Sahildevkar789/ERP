import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CreditCard, ExternalLink, Eye, PlusCircle, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  createPayment,
  fetchPaymentDetails,
  fetchPayments,
} from '@/services/paymentService';
import { fetchRazorpayPayments } from '@/services/razorpayService';
import { fetchOrders } from '@/services/orderService';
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
import { Input } from '@/components/common/Input';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterSelect } from '@/components/common/FilterSelect';
import { Pagination } from '@/components/common/Pagination';
import { Modal } from '@/components/common/Modal';
import { DataTable } from '@/components/tables/DataTable';
import { LoadingState } from '@/components/common/LoadingState';

const paymentSchema = z.object({
  orderId: z.string().min(1, 'Select an order'),
  type: z.enum(['payment', 'refund']),
  method: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque', 'gateway', 'other']),
  amountRupees: z.coerce.number().positive('Amount must be > 0'),
  referenceId: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

const METHOD_OPTIONS = [
  { value: '', label: 'All methods' },
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'gateway', label: 'Gateway' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'completed', label: 'Completed' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
  { value: 'reversed', label: 'Reversed' },
];

export function PaymentsPage() {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const currency = user?.company?.currency || 'INR';

  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [recordOpen, setRecordOpen] = useState(false);
  const [detailPaymentId, setDetailPaymentId] = useState(null);

  const canCreate = hasPermission('payments', 'create');
  const canRefund = hasPermission('payments', 'approve');

  const paymentsQuery = useQuery({
    queryKey: ['payments', { page, search, method, status }],
    queryFn: () =>
      fetchPayments({
        page,
        limit: 10,
        ...(search.trim() && { search: search.trim() }),
        ...(method && { method }),
        ...(status && { status }),
      }),
  });

  const ordersQuery = useQuery({
    queryKey: ['orders-for-payment'],
    queryFn: () => fetchOrders({ limit: 50 }),
    enabled: recordOpen,
  });

  const detailQuery = useQuery({
    queryKey: ['payment-detail', detailPaymentId],
    queryFn: () => fetchPaymentDetails(detailPaymentId),
    enabled: Boolean(detailPaymentId),
  });

  const razorpayQuery = useQuery({
    queryKey: ['razorpay-payments'],
    queryFn: () => fetchRazorpayPayments({ limit: 20 }),
  });

  const form = useForm({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      orderId: '',
      type: 'payment',
      method: 'cash',
      amountRupees: 0,
      referenceId: '',
      notes: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (values) =>
      createPayment({
        orderId: values.orderId,
        type: values.type,
        method: values.method,
        amountPaise: Math.round(Number(values.amountRupees) * 100),
        referenceId: values.referenceId || '',
        notes: values.notes || '',
        idempotencyKey: `pay-${values.orderId}-${Date.now()}`,
      }),
    onSuccess: (res) => {
      toast.success(
        res.payment.type === 'refund' ? 'Refund recorded' : 'Payment recorded'
      );
      setRecordOpen(false);
      form.reset();
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: (err) => toast.error('Transaction failed', getApiErrorMessage(err)),
  });

  const payments = paymentsQuery.data?.payments || [];
  const pagination = paymentsQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };
  const orders = ordersQuery.data?.orders || [];

  const columns = [
    {
      key: 'paymentNumber',
      header: 'Payment #',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.paymentNumber}</p>
          <p className="text-xs text-slate-500">{formatDateTime(row.paidAt)}</p>
        </div>
      ),
    },
    {
      key: 'order',
      header: 'Order / Customer',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">
            {row.order?.orderNumber || '—'}
          </p>
          <p className="text-slate-500">{row.customer?.name || 'Walk-in'}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (row) => (
        <Badge variant={row.type === 'refund' ? 'danger' : 'info'}>
          {row.type}
        </Badge>
      ),
    },
    {
      key: 'method',
      header: 'Method',
      render: (row) => <Badge>{row.method.replaceAll('_', ' ')}</Badge>,
    },
    {
      key: 'amountPaise',
      header: 'Amount',
      align: 'right',
      render: (row) => (
        <span
          className={
            row.type === 'refund'
              ? 'font-semibold text-red-600'
              : 'font-semibold text-emerald-700'
          }
        >
          {row.type === 'refund' ? '-' : ''}
          {formatPaise(row.amountPaise, currency)}
        </span>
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
              : row.status === 'pending'
                ? 'warning'
                : 'danger'
          }
        >
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Details',
      align: 'right',
      render: (row) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setDetailPaymentId(row.id)}
        >
          <Eye className="h-3.5 w-3.5" />
          View
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Payments"
        description="Record inbound order collections, partial payments, and authorized refunds"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/demo/store">
              <Button variant="outline">
                <ExternalLink className="h-4 w-4" />
                Demo Checkout Store
              </Button>
            </Link>
            {canCreate && (
              <Button onClick={() => setRecordOpen(true)}>
                <PlusCircle className="h-4 w-4" />
                Record Payment
              </Button>
            )}
          </div>
        }
      />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-slate-700" />
            <div>
              <CardTitle>Payment Ledger</CardTitle>
              <CardDescription>
                Immutable financial payment &amp; refund records
              </CardDescription>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search payment # or ref..."
              className="w-52"
            />
            <FilterSelect
              value={method}
              onChange={(val) => {
                setMethod(val);
                setPage(1);
              }}
              options={METHOD_OPTIONS}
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
            data={payments}
            isLoading={paymentsQuery.isLoading}
            isError={paymentsQuery.isError}
            errorMessage={getApiErrorMessage(paymentsQuery.error)}
            onRetry={paymentsQuery.refetch}
            emptyTitle="No payments recorded yet"
            emptyDescription="Payments from POS checkouts or manual order collections will appear here."
          />
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-700" />
            <div>
              <CardTitle>Razorpay Gateway Transactions</CardTitle>
              <CardDescription>
                Server-verified Razorpay checkout payments, environment flags, and settlement state
              </CardDescription>
            </div>
          </div>
          <Badge variant="warning">
            MODE: {String(razorpayQuery.data?.mode || 'test').toUpperCase()}
          </Badge>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            keyField="id"
            isLoading={razorpayQuery.isLoading}
            isError={razorpayQuery.isError}
            errorMessage={getApiErrorMessage(razorpayQuery.error)}
            onRetry={razorpayQuery.refetch}
            data={razorpayQuery.data?.payments || []}
            emptyTitle="No Razorpay transactions yet"
            emptyDescription="Complete a test purchase via /demo/store to inspect Razorpay order and signature verification details."
            columns={[
              {
                key: 'razorpayPaymentId',
                header: 'Payment ID',
                render: (r) => (
                  <span className="font-mono text-xs font-semibold text-slate-900">
                    {r.razorpayPaymentId || r.paymentNumber}
                  </span>
                ),
              },
              {
                key: 'orderId',
                header: 'Order ID',
                render: (r) => (
                  <div className="text-xs">
                    <p className="font-medium text-slate-900">
                      {r.order?.orderNumber || '—'}
                    </p>
                    <p className="font-mono text-slate-500">
                      {r.razorpayOrderId || '—'}
                    </p>
                  </div>
                ),
              },
              {
                key: 'customer',
                header: 'Customer',
                render: (r) => r.customer?.name || 'Walk-in',
              },
              {
                key: 'amountPaise',
                header: 'Amount',
                align: 'right',
                render: (r) => formatPaise(r.amountPaise, currency),
              },
              {
                key: 'method',
                header: 'Method',
                render: (r) => (
                  <Badge>{r.gatewayMethodDetail || r.method}</Badge>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => (
                  <Badge
                    variant={
                      r.status === 'completed'
                        ? 'success'
                        : r.status === 'pending'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {r.status}
                  </Badge>
                ),
              },
              {
                key: 'paidAt',
                header: 'Timestamp',
                render: (r) => formatDateTime(r.paidAt || r.createdAt),
              },
              {
                key: 'gatewayEnvironment',
                header: 'Environment',
                render: (r) => (
                  <Badge variant={r.gatewayEnvironment === 'live' ? 'danger' : 'warning'}>
                    {(r.gatewayEnvironment || 'test').toUpperCase()}
                  </Badge>
                ),
              },
            ]}
          />
        </CardContent>
      </Card>

      <Modal
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        title="Record Payment / Refund"
        description="Supports partial and multiple payments against any non-cancelled order"
      >
        <form
          onSubmit={form.handleSubmit((v) => createMutation.mutate(v))}
          className="space-y-3"
        >
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Order
            </label>
            <select
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              {...form.register('orderId')}
            >
              <option value="">Select order...</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} — Total {formatPaise(o.grandTotalPaise, currency)} (Paid{' '}
                  {formatPaise(o.paidAmountPaise, currency)})
                </option>
              ))}
            </select>
            {form.formState.errors.orderId && (
              <p className="text-xs text-red-600">
                {form.formState.errors.orderId.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Transaction Type
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...form.register('type')}
              >
                <option value="payment">Inbound Payment</option>
                {canRefund && <option value="refund">Outbound Refund</option>}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Method
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...form.register('method')}
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cheque">Cheque</option>
                <option value="gateway">External Gateway (Webhook)</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <Input
            label={`Amount (${currency})`}
            type="number"
            step="0.01"
            error={form.formState.errors.amountRupees?.message}
            {...form.register('amountRupees')}
          />

          <Input
            label="External Reference (Optional)"
            placeholder="UTR / UPI ref / Receipt #"
            {...form.register('referenceId')}
          />
          <Input
            label="Notes (Optional)"
            {...form.register('notes')}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setRecordOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving...' : 'Submit Transaction'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(detailPaymentId)}
        onClose={() => setDetailPaymentId(null)}
        title="Payment Transaction Details"
        description="Auditable transaction metadata"
      >
        {detailQuery.isLoading ? (
          <LoadingState label="Loading payment..." rows={3} />
        ) : detailQuery.data?.payment ? (
          <div className="space-y-2 text-xs">
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500">Payment #</span>
              <strong className="text-slate-900">
                {detailQuery.data.payment.paymentNumber}
              </strong>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500">Amount</span>
              <strong className="text-slate-900">
                {formatPaise(detailQuery.data.payment.amountPaise, currency)}
              </strong>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500">Method / Status</span>
              <span className="uppercase font-medium">
                {detailQuery.data.payment.method} · {detailQuery.data.payment.status}
              </span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500">Order</span>
              <span>{detailQuery.data.payment.order?.orderNumber || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Recorded By</span>
              <span>{detailQuery.data.payment.recordedBy?.name || 'System'}</span>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default PaymentsPage;
