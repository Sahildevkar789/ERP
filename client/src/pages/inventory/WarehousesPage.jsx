import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Warehouse as WarehouseIcon } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  createWarehouse,
  fetchWarehouses,
  updateWarehouse,
} from '@/services/warehouseService';
import { fetchCompanyUsers } from '@/services/companyService';
import { getApiErrorMessage } from '@/services/api';
import { formatNumber } from '@/utils/formatters';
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
import { Modal } from '@/components/common/Modal';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { DataTable } from '@/components/tables/DataTable';

const warehouseSchema = z.object({
  name: z.string().trim().min(2, 'Warehouse name is required'),
  code: z.string().trim().min(2, 'Code is required').max(32),
  type: z.enum(['main', 'store', 'fulfillment', 'transit']),
  managerId: z.string().optional(),
  phone: z.string().trim().optional(),
  contactEmail: z.string().trim().optional(),
  line1: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  postalCode: z.string().trim().optional(),
  isDefault: z.boolean().optional(),
});

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

export function WarehousesPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState(null);
  const [confirmToggle, setConfirmToggle] = useState(null);

  const canCreate = hasPermission('warehouses', 'create');
  const canUpdate = hasPermission('warehouses', 'update');
  const canReadUsers = hasPermission('users', 'read');

  const warehousesQuery = useQuery({
    queryKey: ['warehouses', { search, status }],
    queryFn: () =>
      fetchWarehouses({
        ...(search.trim() && { search: search.trim() }),
        ...(status && { status }),
      }),
  });

  const usersQuery = useQuery({
    queryKey: ['company-users-list'],
    queryFn: () => fetchCompanyUsers({ limit: 100, status: 'active' }),
    enabled: canReadUsers && modalOpen,
  });

  const form = useForm({
    resolver: zodResolver(warehouseSchema),
    defaultValues: {
      name: '',
      code: '',
      type: 'main',
      managerId: '',
      phone: '',
      contactEmail: '',
      line1: '',
      city: '',
      state: '',
      postalCode: '',
      isDefault: false,
    },
  });

  const openCreateModal = () => {
    setEditingWarehouse(null);
    form.reset({
      name: '',
      code: '',
      type: 'main',
      managerId: '',
      phone: '',
      contactEmail: '',
      line1: '',
      city: '',
      state: '',
      postalCode: '',
      isDefault: false,
    });
    setModalOpen(true);
  };

  const openEditModal = (wh) => {
    setEditingWarehouse(wh);
    form.reset({
      name: wh.name,
      code: wh.code,
      type: wh.type || 'main',
      managerId: wh.managerId || '',
      phone: wh.phone || '',
      contactEmail: wh.contactEmail || '',
      line1: wh.address?.line1 || '',
      city: wh.address?.city || '',
      state: wh.address?.state || '',
      postalCode: wh.address?.postalCode || '',
      isDefault: Boolean(wh.isDefault),
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (values) => {
      const payload = {
        name: values.name,
        code: values.code.toUpperCase(),
        type: values.type,
        managerId: values.managerId || null,
        phone: values.phone || '',
        contactEmail: values.contactEmail || '',
        address: {
          line1: values.line1 || '',
          city: values.city || '',
          state: values.state || '',
          postalCode: values.postalCode || '',
        },
        isDefault: Boolean(values.isDefault),
      };
      return editingWarehouse
        ? updateWarehouse(editingWarehouse.id, payload)
        : createWarehouse(payload);
    },
    onSuccess: () => {
      toast.success(
        editingWarehouse ? 'Warehouse updated' : 'Warehouse created'
      );
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['warehouses'] });
    },
    onError: (err) => {
      toast.error('Save failed', getApiErrorMessage(err));
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, nextStatus }) =>
      updateWarehouse(id, { status: nextStatus }),
    onSuccess: () => {
      toast.success('Warehouse status updated');
      setConfirmToggle(null);
      queryClient.invalidateQueries({ queryKey: ['warehouses'] });
    },
    onError: (err) => {
      toast.error('Update failed', getApiErrorMessage(err));
    },
  });

  const warehouses = warehousesQuery.data?.warehouses || [];
  const managers = usersQuery.data?.users || [];

  const columns = [
    {
      key: 'name',
      header: 'Warehouse',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">
            {row.name}{' '}
            {row.isDefault && <Badge variant="info">Default</Badge>}
          </p>
          <p className="text-xs text-slate-500">Code: {row.code}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (row) => <Badge>{row.type}</Badge>,
    },
    {
      key: 'manager',
      header: 'Manager',
      render: (row) => row.manager?.name || 'Unassigned',
    },
    {
      key: 'city',
      header: 'Location & Contact',
      render: (row) => (
        <div className="text-xs text-slate-600">
          <p>{row.address?.city || '—'}</p>
          <p>{row.phone || row.contactEmail || ''}</p>
        </div>
      ),
    },
    {
      key: 'totalUnits',
      header: 'Total Units',
      align: 'right',
      render: (row) => formatNumber(row.totalUnits),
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
    ...(canUpdate
      ? [
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (row) => (
              <div className="inline-flex items-center gap-1.5">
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
                    setConfirmToggle({
                      id: row.id,
                      name: row.name,
                      nextStatus:
                        row.status === 'active' ? 'inactive' : 'active',
                    })
                  }
                >
                  {row.status === 'active' ? 'Deactivate' : 'Activate'}
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Warehouses"
        description="Manage storage hubs, retail branches, managers, and stock locations"
        actions={
          canCreate && (
            <Button onClick={openCreateModal}>
              <WarehouseIcon className="h-4 w-4" />
              Add Warehouse
            </Button>
          )
        }
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Warehouse Directory</CardTitle>
            <CardDescription>
              Locations tracked for multi-warehouse inventory and transfers
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search name, code, city..."
              className="w-56"
            />
            <FilterSelect
              value={status}
              onChange={setStatus}
              options={STATUS_OPTIONS}
            />
          </div>
        </CardHeader>

        <CardContent>
          <DataTable
            columns={columns}
            data={warehouses}
            isLoading={warehousesQuery.isLoading}
            isError={warehousesQuery.isError}
            errorMessage={getApiErrorMessage(warehousesQuery.error)}
            onRetry={warehousesQuery.refetch}
            emptyTitle="No warehouses created yet"
            emptyDescription="Add your first warehouse or store location to start tracking stock."
          />
        </CardContent>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingWarehouse ? 'Edit Warehouse' : 'Add Warehouse'}
        description="Assign a manager, address, and contact details"
      >
        <form
          onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Warehouse Name"
              placeholder="Central Distribution Hub"
              error={form.formState.errors.name?.message}
              {...form.register('name')}
            />
            <Input
              label="Code"
              placeholder="WH-MAIN"
              error={form.formState.errors.code?.message}
              {...form.register('code')}
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Type
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...form.register('type')}
              >
                <option value="main">Main Warehouse</option>
                <option value="store">Retail Store</option>
                <option value="fulfillment">Fulfillment Center</option>
                <option value="transit">Transit</option>
              </select>
            </div>
            {canReadUsers && (
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Warehouse Manager
                </label>
                <select
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  {...form.register('managerId')}
                >
                  <option value="">Unassigned</option>
                  {managers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role?.name})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <Input
              label="Phone"
              placeholder="+91 9876543210"
              {...form.register('phone')}
            />
            <Input
              label="Contact Email"
              type="email"
              placeholder="warehouse@company.com"
              {...form.register('contactEmail')}
            />
            <Input
              label="Address Line 1"
              {...form.register('line1')}
            />
            <Input label="City" {...form.register('city')} />
            <Input label="State" {...form.register('state')} />
            <Input label="Postal Code" {...form.register('postalCode')} />
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-700 pt-1">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300"
              {...form.register('isDefault')}
            />
            Set as default warehouse
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Warehouse'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmToggle)}
        onClose={() => setConfirmToggle(null)}
        onConfirm={() =>
          toggleStatusMutation.mutate({
            id: confirmToggle.id,
            nextStatus: confirmToggle.nextStatus,
          })
        }
        title={`${confirmToggle?.nextStatus === 'inactive' ? 'Deactivate' : 'Activate'} Warehouse`}
        description={`Are you sure you want to mark "${confirmToggle?.name}" as ${confirmToggle?.nextStatus}?`}
        confirmLabel={
          confirmToggle?.nextStatus === 'inactive' ? 'Deactivate' : 'Activate'
        }
        variant={
          confirmToggle?.nextStatus === 'inactive' ? 'danger' : 'primary'
        }
        isLoading={toggleStatusMutation.isPending}
      />
    </div>
  );
}

export default WarehousesPage;
