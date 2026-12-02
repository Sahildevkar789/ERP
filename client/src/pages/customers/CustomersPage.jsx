import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, Pencil, UserPlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  createCustomer,
  fetchCustomerDetails,
  fetchCustomers,
  updateCustomer,
} from '@/services/customerService';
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

const customerSchema = z.object({
  name: z.string().trim().min(2, 'Customer name is required'),
  type: z.enum(['walk_in', 'retail', 'wholesale', 'ecommerce']),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  phone: z.string().trim().optional(),
  gstin: z.string().trim().optional(),
  line1: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

const TYPE_OPTIONS = [
  { value: '', label: 'All segments' },
  { value: 'retail', label: 'Retail' },
  { value: 'wholesale', label: 'Wholesale' },
  { value: 'ecommerce', label: 'E-commerce' },
  { value: 'walk_in', label: 'Walk-in' },
];

export function CustomersPage() {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const currency = user?.company?.currency || 'INR';

  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [detailCustomerId, setDetailCustomerId] = useState(null);

  const canCreate = hasPermission('customers', 'create');
  const canUpdate = hasPermission('customers', 'update');

  const customersQuery = useQuery({
    queryKey: ['customers', { page, search, type }],
    queryFn: () =>
      fetchCustomers({
        page,
        limit: 10,
        ...(search.trim() && { search: search.trim() }),
        ...(type && { type }),
      }),
  });

  const detailQuery = useQuery({
    queryKey: ['customer-detail', detailCustomerId],
    queryFn: () => fetchCustomerDetails(detailCustomerId),
    enabled: Boolean(detailCustomerId),
  });

  const form = useForm({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      name: '',
      type: 'retail',
      email: '',
      phone: '',
      gstin: '',
      line1: '',
      city: '',
      state: '',
      notes: '',
    },
  });

  const openCreateModal = () => {
    setEditingCustomer(null);
    form.reset({
      name: '',
      type: 'retail',
      email: '',
      phone: '',
      gstin: '',
      line1: '',
      city: '',
      state: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (c) => {
    setEditingCustomer(c);
    form.reset({
      name: c.name,
      type: c.type || 'retail',
      email: c.email || '',
      phone: c.phone || '',
      gstin: c.gstin || '',
      line1: c.address?.line1 || '',
      city: c.address?.city || '',
      state: c.address?.state || '',
      notes: c.notes || '',
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (values) => {
      const payload = {
        name: values.name,
        type: values.type,
        email: values.email || '',
        phone: values.phone || '',
        gstin: values.gstin || '',
        address: {
          line1: values.line1 || '',
          city: values.city || '',
          state: values.state || '',
        },
        notes: values.notes || '',
      };
      return editingCustomer
        ? updateCustomer(editingCustomer.id, payload)
        : createCustomer(payload);
    },
    onSuccess: () => {
      toast.success(editingCustomer ? 'Customer updated' : 'Customer created');
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => toast.error('Save failed', getApiErrorMessage(err)),
  });

  const customers = customersQuery.data?.customers || [];
  const pagination = customersQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };

  const columns = [
    {
      key: 'name',
      header: 'Customer',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-500">Code: {row.customerCode}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Segment',
      render: (row) => <Badge>{row.type.replaceAll('_', ' ')}</Badge>,
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (row) => (
        <div className="text-xs text-slate-600">
          <p>{row.phone || '—'}</p>
          <p>{row.email || ''}</p>
        </div>
      ),
    },
    {
      key: 'totalSpentPaise',
      header: 'Total Spent',
      align: 'right',
      render: (row) => (
        <span className="font-medium text-slate-900">
          {formatPaise(row.totalSpentPaise, currency)}
        </span>
      ),
    },
    {
      key: 'outstandingBalancePaise',
      header: 'Outstanding',
      align: 'right',
      render: (row) => (
        <Badge
          variant={row.outstandingBalancePaise > 0 ? 'warning' : 'success'}
        >
          {formatPaise(row.outstandingBalancePaise, currency)}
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
            onClick={() => setDetailCustomerId(row.id)}
          >
            <Eye className="h-3.5 w-3.5" />
            History
          </Button>
          {canUpdate && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => openEditModal(row)}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Customers"
        description="Manage customer accounts, spending totals, outstanding balances, and order history"
        actions={
          canCreate && (
            <Button onClick={openCreateModal}>
              <UserPlus className="h-4 w-4" />
              Add Customer
            </Button>
          )
        }
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Customer Directory</CardTitle>
            <CardDescription>
              Company-scoped retail, wholesale, and e-commerce buyers
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search name, code, phone..."
              className="w-60"
            />
            <FilterSelect
              value={type}
              onChange={(val) => {
                setType(val);
                setPage(1);
              }}
              options={TYPE_OPTIONS}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <DataTable
            columns={columns}
            data={customers}
            isLoading={customersQuery.isLoading}
            isError={customersQuery.isError}
            errorMessage={getApiErrorMessage(customersQuery.error)}
            onRetry={customersQuery.refetch}
            emptyTitle="No customers yet"
            emptyDescription="Add customers here or complete a POS checkout to auto-create walk-in records."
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
        title={editingCustomer ? 'Edit Customer' : 'Add Customer'}
        description="Customer records are isolated per company"
      >
        <form
          onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Full Name"
              error={form.formState.errors.name?.message}
              {...form.register('name')}
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Segment
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...form.register('type')}
              >
                <option value="retail">Retail</option>
                <option value="wholesale">Wholesale</option>
                <option value="ecommerce">E-commerce</option>
                <option value="walk_in">Walk-in</option>
              </select>
            </div>
            <Input label="Phone" {...form.register('phone')} />
            <Input
              label="Email"
              type="email"
              error={form.formState.errors.email?.message}
              {...form.register('email')}
            />
            <Input label="GSTIN (Optional)" {...form.register('gstin')} />
            <Input label="City" {...form.register('city')} />
            <Input label="State" {...form.register('state')} />
            <Input label="Address Line 1" {...form.register('line1')} />
          </div>
          <Input label="Notes" {...form.register('notes')} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(detailCustomerId)}
        onClose={() => setDetailCustomerId(null)}
        title="Customer Purchase History"
        description="Total spending, outstanding balance, and recent orders"
      >
        {detailQuery.isLoading ? (
          <LoadingState label="Loading history..." rows={3} />
        ) : detailQuery.data?.customer ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="text-slate-500">Orders</p>
                <p className="font-bold text-slate-900">
                  {detailQuery.data.customer.orderCount}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Total Spent</p>
                <p className="font-bold text-emerald-700">
                  {formatPaise(
                    detailQuery.data.customer.totalSpentPaise,
                    currency
                  )}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Outstanding</p>
                <p className="font-bold text-red-600">
                  {formatPaise(
                    detailQuery.data.customer.outstandingBalancePaise,
                    currency
                  )}
                </p>
              </div>
            </div>

            {detailQuery.data.orders.length === 0 ? (
              <p className="text-slate-500">No orders placed by this customer yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {detailQuery.data.orders.map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between rounded border border-slate-200 px-3 py-2"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {o.orderNumber}
                      </p>
                      <p className="text-slate-500">
                        {formatDate(o.orderDate)} · {o.channel}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-slate-900">
                        {formatPaise(o.grandTotalPaise, currency)}
                      </p>
                      <Badge
                        variant={o.status === 'cancelled' ? 'danger' : 'success'}
                      >
                        {o.status}
                      </Badge>
                    </div>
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

export default CustomersPage;
