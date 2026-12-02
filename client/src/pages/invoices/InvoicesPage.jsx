import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, FileDown, Receipt } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  downloadInvoicePdf,
  fetchInvoiceDetails,
  fetchInvoices,
} from '@/services/invoiceService';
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
import { SearchInput } from '@/components/common/SearchInput';
import { FilterSelect } from '@/components/common/FilterSelect';
import { Pagination } from '@/components/common/Pagination';
import { Modal } from '@/components/common/Modal';
import { DataTable } from '@/components/tables/DataTable';
import { LoadingState } from '@/components/common/LoadingState';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'paid', label: 'Paid' },
  { value: 'partially_paid', label: 'Partially Paid' },
  { value: 'issued', label: 'Issued' },
  { value: 'void', label: 'Void' },
];

export function InvoicesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const currency = user?.company?.currency || 'INR';

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [detailInvoiceId, setDetailInvoiceId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);

  const invoicesQuery = useQuery({
    queryKey: ['invoices', { page, search, status }],
    queryFn: () =>
      fetchInvoices({
        page,
        limit: 10,
        ...(search.trim() && { search: search.trim() }),
        ...(status && { status }),
      }),
  });

  const detailQuery = useQuery({
    queryKey: ['invoice-detail', detailInvoiceId],
    queryFn: () => fetchInvoiceDetails(detailInvoiceId),
    enabled: Boolean(detailInvoiceId),
  });

  const handleDownloadPdf = async (invoice) => {
    setDownloadingId(invoice.id);
    try {
      const blob = await downloadInvoicePdf(invoice.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoice-${invoice.invoiceNumber}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Invoice PDF downloaded');
    } catch (err) {
      toast.error('PDF generation failed', getApiErrorMessage(err));
    } finally {
      setDownloadingId(null);
    }
  };

  const invoices = invoicesQuery.data?.invoices || [];
  const pagination = invoicesQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };

  const columns = [
    {
      key: 'invoiceNumber',
      header: 'Invoice #',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.invoiceNumber}</p>
          <p className="text-xs text-slate-500">{formatDate(row.issueDate)}</p>
        </div>
      ),
    },
    {
      key: 'customerSnapshot',
      header: 'Customer',
      render: (row) => row.customerSnapshot?.name || 'Walk-in',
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
      key: 'balanceDuePaise',
      header: 'Balance Due',
      align: 'right',
      render: (row) => formatPaise(row.balanceDuePaise, currency),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge
          variant={
            row.status === 'paid'
              ? 'success'
              : row.status === 'void'
                ? 'danger'
                : 'warning'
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
            onClick={() => setDetailInvoiceId(row.id)}
          >
            <Eye className="h-3.5 w-3.5" />
            View
          </Button>
          <Button
            size="sm"
            onClick={() => handleDownloadPdf(row)}
            disabled={downloadingId === row.id}
          >
            <FileDown className="h-3.5 w-3.5" />
            {downloadingId === row.id ? 'Generating...' : 'PDF'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Invoices"
        description="View tax invoices with historical snapshots and generate downloadable PDFs"
      />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Receipt className="h-5 w-5 text-slate-700" />
            <div>
              <CardTitle>Invoice Register</CardTitle>
              <CardDescription>
                Generated automatically from POS &amp; sales orders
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
              placeholder="Search invoice # or customer..."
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
            data={invoices}
            isLoading={invoicesQuery.isLoading}
            isError={invoicesQuery.isError}
            errorMessage={getApiErrorMessage(invoicesQuery.error)}
            onRetry={invoicesQuery.refetch}
            emptyTitle="No invoices issued yet"
            emptyDescription="Complete a POS checkout or sales order to generate an invoice."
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
        open={Boolean(detailInvoiceId)}
        onClose={() => setDetailInvoiceId(null)}
        title="Invoice Details"
        description="Company & customer snapshots at issue time"
      >
        {detailQuery.isLoading ? (
          <LoadingState label="Loading invoice..." rows={3} />
        ) : detailQuery.data?.invoice ? (
          <div className="space-y-4 text-xs">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {detailQuery.data.invoice.invoiceNumber}
                </p>
                <p className="text-slate-500">
                  From: {detailQuery.data.invoice.companySnapshot?.name}
                </p>
                <p className="text-slate-500">
                  Bill To: {detailQuery.data.invoice.customerSnapshot?.name}
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => handleDownloadPdf(detailQuery.data.invoice)}
              >
                <FileDown className="h-3.5 w-3.5" />
                Download PDF
              </Button>
            </div>

            <div className="space-y-1.5">
              {detailQuery.data.invoice.items.map((item, idx) => (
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
                  {formatPaise(detailQuery.data.invoice.subtotalPaise, currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Tax</span>
                <span>
                  {formatPaise(detailQuery.data.invoice.taxTotalPaise, currency)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                <span>Grand Total</span>
                <span>
                  {formatPaise(
                    detailQuery.data.invoice.grandTotalPaise,
                    currency
                  )}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Paid</span>
                <span>
                  {formatPaise(
                    detailQuery.data.invoice.amountPaidPaise,
                    currency
                  )}
                </span>
              </div>
              <div className="flex justify-between text-red-600">
                <span>Balance Due</span>
                <span>
                  {formatPaise(
                    detailQuery.data.invoice.balanceDuePaise,
                    currency
                  )}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default InvoicesPage;
