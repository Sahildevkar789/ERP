import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Download, Paperclip, Pencil, PlusCircle, Wallet } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  createExpense,
  exportExpensesCsv,
  fetchExpenses,
  updateExpense,
  uploadExpenseAttachment,
} from '@/services/expenseService';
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

const expenseSchema = z.object({
  title: z.string().trim().min(2, 'Expense title is required'),
  category: z.enum([
    'rent',
    'utilities',
    'salaries',
    'logistics',
    'marketing',
    'maintenance',
    'supplies',
    'taxes',
    'other',
  ]),
  amountRupees: z.coerce.number().positive('Amount must be > 0'),
  expenseDate: z.string().min(1),
  paymentMethod: z.enum(['cash', 'card', 'upi', 'bank_transfer', 'cheque']),
  vendorName: z.string().trim().optional(),
  description: z.string().trim().optional(),
  attachmentUrl: z.string().trim().optional(),
  status: z.enum(['pending', 'approved', 'paid', 'rejected', 'inactive']),
});

const CATEGORY_OPTIONS = [
  { value: '', label: 'All categories' },
  { value: 'rent', label: 'Rent' },
  { value: 'utilities', label: 'Utilities' },
  { value: 'salaries', label: 'Salaries' },
  { value: 'logistics', label: 'Logistics' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'supplies', label: 'Supplies' },
  { value: 'taxes', label: 'Taxes' },
  { value: 'other', label: 'Other' },
];

export function ExpensesPage() {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const currency = user?.company?.currency || 'INR';

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [uploading, setUploading] = useState(false);

  const canCreate = hasPermission('expenses', 'create');
  const canUpdate = hasPermission('expenses', 'update');
  const canExport = hasPermission('expenses', 'export');

  const expensesQuery = useQuery({
    queryKey: ['expenses', { page, search, category }],
    queryFn: () =>
      fetchExpenses({
        page,
        limit: 10,
        ...(search.trim() && { search: search.trim() }),
        ...(category && { category }),
      }),
  });

  const form = useForm({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      title: '',
      category: 'utilities',
      amountRupees: 0,
      expenseDate: new Date().toISOString().slice(0, 10),
      paymentMethod: 'bank_transfer',
      vendorName: '',
      description: '',
      attachmentUrl: '',
      status: 'approved',
    },
  });

  const openCreateModal = () => {
    setEditingExpense(null);
    form.reset({
      title: '',
      category: 'utilities',
      amountRupees: 0,
      expenseDate: new Date().toISOString().slice(0, 10),
      paymentMethod: 'bank_transfer',
      vendorName: '',
      description: '',
      attachmentUrl: '',
      status: 'approved',
    });
    setModalOpen(true);
  };

  const openEditModal = (exp) => {
    setEditingExpense(exp);
    form.reset({
      title: exp.title,
      category: exp.category,
      amountRupees: Number((exp.amountPaise / 100).toFixed(2)),
      expenseDate: new Date(exp.expenseDate).toISOString().slice(0, 10),
      paymentMethod: exp.paymentMethod || 'bank_transfer',
      vendorName: exp.vendorName || '',
      description: exp.description || '',
      attachmentUrl: exp.attachmentUrl || '',
      status: exp.status,
    });
    setModalOpen(true);
  };

  const handleAttachment = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const data = await uploadExpenseAttachment(file);
      form.setValue('attachmentUrl', data.attachmentUrl);
      toast.success('Attachment uploaded');
    } catch (err) {
      toast.error('Upload failed', getApiErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const saveMutation = useMutation({
    mutationFn: (values) => {
      const payload = {
        title: values.title,
        category: values.category,
        amountPaise: Math.round(Number(values.amountRupees) * 100),
        expenseDate: values.expenseDate,
        paymentMethod: values.paymentMethod,
        vendorName: values.vendorName || '',
        description: values.description || '',
        attachmentUrl: values.attachmentUrl || '',
        status: values.status,
      };
      return editingExpense
        ? updateExpense(editingExpense.id, payload)
        : createExpense(payload);
    },
    onSuccess: () => {
      toast.success(editingExpense ? 'Expense updated' : 'Expense recorded');
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
    onError: (err) => toast.error('Save failed', getApiErrorMessage(err)),
  });

  const handleExport = async () => {
    try {
      const blob = await exportExpensesCsv({
        ...(search.trim() && { search: search.trim() }),
        ...(category && { category }),
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'retailflow-expenses.csv';
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Expenses exported');
    } catch (err) {
      toast.error('Export failed', getApiErrorMessage(err));
    }
  };

  const expenses = expensesQuery.data?.expenses || [];
  const totalApprovedPaise =
    expensesQuery.data?.summary?.totalApprovedPaise || 0;
  const pagination = expensesQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };

  const columns = [
    {
      key: 'title',
      header: 'Expense',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.title}</p>
          <p className="text-xs text-slate-500">
            {row.expenseNumber} · {formatDate(row.expenseDate)}
          </p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (row) => <Badge>{row.category}</Badge>,
    },
    {
      key: 'vendorName',
      header: 'Vendor',
      render: (row) => row.vendorName || '—',
    },
    {
      key: 'amountPaise',
      header: 'Amount',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-slate-900">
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
            row.status === 'approved' || row.status === 'paid'
              ? 'success'
              : row.status === 'inactive' || row.status === 'rejected'
                ? 'danger'
                : 'warning'
          }
        >
          {row.status}
        </Badge>
      ),
    },
    ...(canUpdate
      ? [
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (row) => (
              <Button
                size="sm"
                variant="outline"
                onClick={() => openEditModal(row)}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Expenses"
        description={`Approved/Paid total: ${formatPaise(totalApprovedPaise, currency)}`}
        actions={
          <>
            {canExport && (
              <Button variant="outline" size="sm" onClick={handleExport}>
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
            )}
            {canCreate && (
              <Button onClick={openCreateModal}>
                <PlusCircle className="h-4 w-4" />
                Add Expense
              </Button>
            )}
          </>
        }
      />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-slate-700" />
            <div>
              <CardTitle>Operating Expenses</CardTitle>
              <CardDescription>
                Track rent, utilities, salaries, logistics, and receipts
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
              placeholder="Search expense, vendor..."
              className="w-56"
            />
            <FilterSelect
              value={category}
              onChange={(val) => {
                setCategory(val);
                setPage(1);
              }}
              options={CATEGORY_OPTIONS}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <DataTable
            columns={columns}
            data={expenses}
            isLoading={expensesQuery.isLoading}
            isError={expensesQuery.isError}
            errorMessage={getApiErrorMessage(expensesQuery.error)}
            onRetry={expensesQuery.refetch}
            emptyTitle="No expenses recorded yet"
            emptyDescription="Record operating expenses to track profit estimates accurately."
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
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingExpense ? 'Edit Expense' : 'Add Expense'}
        description="Expense amounts are stored as integer paise"
      >
        <form
          onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))}
          className="space-y-3"
        >
          <Input
            label="Title"
            placeholder="Monthly Store Rent"
            error={form.formState.errors.title?.message}
            {...form.register('title')}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Category
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...form.register('category')}
              >
                {CATEGORY_OPTIONS.filter((o) => o.value).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label={`Amount (${currency})`}
              type="number"
              step="0.01"
              error={form.formState.errors.amountRupees?.message}
              {...form.register('amountRupees')}
            />
            <Input
              label="Expense Date"
              type="date"
              {...form.register('expenseDate')}
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Payment Method
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...form.register('paymentMethod')}
              >
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="cheque">Cheque</option>
              </select>
            </div>
            <Input label="Vendor Name" {...form.register('vendorName')} />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Status
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...form.register('status')}
              >
                <option value="approved">Approved</option>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="rejected">Rejected</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Receipt Attachment (Optional)
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Paperclip className="h-4 w-4" />
              {uploading ? 'Uploading...' : 'Attach Image or PDF'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="hidden"
                onChange={handleAttachment}
                disabled={uploading}
              />
            </label>
          </div>

          <Input label="Description" {...form.register('description')} />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Expense'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default ExpensesPage;
