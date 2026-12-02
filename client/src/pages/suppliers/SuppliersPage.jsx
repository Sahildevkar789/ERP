import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Trash2, Truck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  createSupplier,
  deleteSupplier,
  fetchSuppliers,
  updateSupplier,
} from '@/services/supplierService';
import { getApiErrorMessage } from '@/services/api';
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
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { DataTable } from '@/components/tables/DataTable';

const supplierSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required'),
  code: z.string().trim().optional(),
  contactPerson: z.string().trim().optional(),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  phone: z.string().trim().min(7, 'Phone is required'),
  gstin: z.string().trim().optional(),
  paymentTermsDays: z.coerce.number().int().min(0),
  line1: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

export function SuppliersPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);

  const canCreate = hasPermission('suppliers', 'create');
  const canUpdate = hasPermission('suppliers', 'update');
  const canDeactivate = hasPermission('suppliers', 'deactivate');

  const suppliersQuery = useQuery({
    queryKey: ['suppliers', { page, search, status }],
    queryFn: () =>
      fetchSuppliers({
        page,
        limit: 10,
        ...(search.trim() && { search: search.trim() }),
        ...(status && { status }),
      }),
  });

  const form = useForm({
    resolver: zodResolver(supplierSchema),
    defaultValues: {
      name: '',
      code: '',
      contactPerson: '',
      email: '',
      phone: '',
      gstin: '',
      paymentTermsDays: 30,
      line1: '',
      city: '',
      state: '',
      notes: '',
    },
  });

  const openCreateModal = () => {
    setEditingSupplier(null);
    form.reset({
      name: '',
      code: '',
      contactPerson: '',
      email: '',
      phone: '',
      gstin: '',
      paymentTermsDays: 30,
      line1: '',
      city: '',
      state: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (sup) => {
    setEditingSupplier(sup);
    form.reset({
      name: sup.name,
      code: sup.code,
      contactPerson: sup.contactPerson || '',
      email: sup.email || '',
      phone: sup.phone,
      gstin: sup.gstin || '',
      paymentTermsDays: sup.paymentTermsDays ?? 30,
      line1: sup.address?.line1 || '',
      city: sup.address?.city || '',
      state: sup.address?.state || '',
      notes: sup.notes || '',
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (values) => {
      const payload = {
        name: values.name,
        ...(values.code?.trim() && { code: values.code.trim().toUpperCase() }),
        contactPerson: values.contactPerson || '',
        email: values.email || '',
        phone: values.phone,
        gstin: values.gstin || '',
        paymentTermsDays: Number(values.paymentTermsDays),
        address: {
          line1: values.line1 || '',
          city: values.city || '',
          state: values.state || '',
        },
        notes: values.notes || '',
      };
      return editingSupplier
        ? updateSupplier(editingSupplier.id, payload)
        : createSupplier(payload);
    },
    onSuccess: () => {
      toast.success(editingSupplier ? 'Supplier updated' : 'Supplier created');
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (err) => {
      toast.error('Save failed', getApiErrorMessage(err));
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }) =>
      updateSupplier(id, { status: nextStatus }),
    onSuccess: () => {
      toast.success('Supplier status updated');
      setConfirmAction(null);
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (err) => {
      toast.error('Update failed', getApiErrorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteSupplier,
    onSuccess: () => {
      toast.success('Supplier deleted');
      setConfirmAction(null);
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (err) => {
      toast.error('Cannot delete supplier', getApiErrorMessage(err));
      setConfirmAction(null);
    },
  });

  const suppliers = suppliersQuery.data?.suppliers || [];
  const pagination = suppliersQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };

  const columns = [
    {
      key: 'name',
      header: 'Supplier',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-500">
            Code: {row.code} {row.gstin ? `· GSTIN: ${row.gstin}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'contactPerson',
      header: 'Contact',
      render: (row) => (
        <div className="text-xs text-slate-600">
          <p className="font-medium text-slate-800">
            {row.contactPerson || '—'}
          </p>
          <p>{row.phone}</p>
        </div>
      ),
    },
    {
      key: 'paymentTermsDays',
      header: 'Terms',
      align: 'right',
      render: (row) => `${row.paymentTermsDays} days`,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.status === 'active' ? 'success' : 'danger'}>
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5">
          {canUpdate && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => openEditModal(row)}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setConfirmAction({
                    mode: 'status',
                    id: row.id,
                    name: row.name,
                    nextStatus: row.status === 'active' ? 'inactive' : 'active',
                  })
                }
              >
                {row.status === 'active' ? 'Deactivate' : 'Activate'}
              </Button>
            </>
          )}
          {canDeactivate && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setConfirmAction({
                  mode: 'delete',
                  id: row.id,
                  name: row.name,
                })
              }
              aria-label={`Delete ${row.name}`}
            >
              <Trash2 className="h-3.5 w-3.5 text-red-600" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Suppliers"
        description="Manage vendor accounts, GSTINs, contacts, and payment terms"
        actions={
          canCreate && (
            <Button onClick={openCreateModal}>
              <Truck className="h-4 w-4" />
              Add Supplier
            </Button>
          )
        }
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Vendor Directory</CardTitle>
            <CardDescription>
              Company-scoped supplier master records
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search supplier, code, phone..."
              className="w-60"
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
            data={suppliers}
            isLoading={suppliersQuery.isLoading}
            isError={suppliersQuery.isError}
            errorMessage={getApiErrorMessage(suppliersQuery.error)}
            onRetry={suppliersQuery.refetch}
            emptyTitle="No suppliers added yet"
            emptyDescription="Add your first supplier before raising purchase orders."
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
        title={editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
        description="Configure supplier contact and billing terms"
      >
        <form
          onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Supplier Name"
              error={form.formState.errors.name?.message}
              {...form.register('name')}
            />
            <Input
              label="Code (Optional)"
              placeholder="Auto-generated if blank"
              {...form.register('code')}
            />
            <Input label="Contact Person" {...form.register('contactPerson')} />
            <Input
              label="Phone"
              error={form.formState.errors.phone?.message}
              {...form.register('phone')}
            />
            <Input
              label="Email"
              type="email"
              error={form.formState.errors.email?.message}
              {...form.register('email')}
            />
            <Input label="GSTIN" {...form.register('gstin')} />
            <Input
              label="Payment Terms (Days)"
              type="number"
              {...form.register('paymentTermsDays')}
            />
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
              {saveMutation.isPending ? 'Saving...' : 'Save Supplier'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (confirmAction.mode === 'delete') {
            deleteMutation.mutate(confirmAction.id);
          } else {
            statusMutation.mutate({
              id: confirmAction.id,
              nextStatus: confirmAction.nextStatus,
            });
          }
        }}
        title={
          confirmAction?.mode === 'delete'
            ? 'Delete Supplier'
            : `${confirmAction?.nextStatus === 'inactive' ? 'Deactivate' : 'Activate'} Supplier`
        }
        description={
          confirmAction?.mode === 'delete'
            ? `Delete "${confirmAction?.name}"? Suppliers with linked purchase orders cannot be deleted.`
            : `Set "${confirmAction?.name}" as ${confirmAction?.nextStatus}?`
        }
        confirmLabel={confirmAction?.mode === 'delete' ? 'Delete' : 'Confirm'}
        variant="danger"
        isLoading={statusMutation.isPending || deleteMutation.isPending}
      />
    </div>
  );
}

export default SuppliersPage;
