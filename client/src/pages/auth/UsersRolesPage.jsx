import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Shield, UserPlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  createCompanyUser,
  fetchCompanyProfile,
  fetchCompanyUsers,
  updateCompanyUser,
} from '@/services/companyService';
import { getApiErrorMessage } from '@/services/api';
import { formatDate } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { Badge } from '@/components/common/Badge';
import { Input } from '@/components/common/Input';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterSelect } from '@/components/common/FilterSelect';
import { Pagination } from '@/components/common/Pagination';
import { Modal } from '@/components/common/Modal';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { DataTable } from '@/components/tables/DataTable';

const newUserSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required'),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().trim().optional(),
  password: z.string().min(8, 'Minimum 8 characters'),
  roleName: z.string().min(1, 'Select a role'),
});

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'locked', label: 'Locked' },
];

function UsersRolesPage() {
  const { user: currentUser, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState(null);

  const canCreate = hasPermission('users', 'create');
  const canUpdate = hasPermission('users', 'update');

  const companyQuery = useQuery({
    queryKey: ['company-profile'],
    queryFn: fetchCompanyProfile,
  });

  const usersQuery = useQuery({
    queryKey: ['company-users', { page, search, status: statusFilter }],
    queryFn: () =>
      fetchCompanyUsers({
        page,
        limit: 10,
        ...(search.trim() && { search: search.trim() }),
        ...(statusFilter && { status: statusFilter }),
      }),
  });

  const userForm = useForm({
    resolver: zodResolver(newUserSchema),
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      password: '',
      roleName: 'Employee',
    },
  });

  const createUserMutation = useMutation({
    mutationFn: createCompanyUser,
    onSuccess: () => {
      toast.success('Team member added', 'User account created successfully.');
      userForm.reset();
      setAddModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['company-users'] });
    },
    onError: (err) => {
      toast.error('Unable to add user', getApiErrorMessage(err));
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: ({ id, payload }) => updateCompanyUser(id, payload),
    onSuccess: () => {
      toast.success('User updated');
      setConfirmTarget(null);
      queryClient.invalidateQueries({ queryKey: ['company-users'] });
    },
    onError: (err) => {
      toast.error('Update failed', getApiErrorMessage(err));
    },
  });

  const roles = companyQuery.data?.roles || [];
  const users = usersQuery.data?.users || [];
  const pagination = usersQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };

  const columns = [
    {
      key: 'name',
      header: 'Name',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-500">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => (
        <span className="inline-flex items-center gap-1.5 text-slate-700">
          <Shield className="h-3.5 w-3.5 text-slate-400" />
          {row.role?.name || '—'}
        </span>
      ),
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
      key: 'createdAt',
      header: 'Created',
      render: (row) => formatDate(row.createdAt),
    },
    ...(canUpdate
      ? [
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (row) => {
              const isSelf = row.id === currentUser?.id;
              const nextStatus =
                row.status === 'active' ? 'inactive' : 'active';
              return (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isSelf}
                  onClick={() =>
                    setConfirmTarget({
                      id: row.id,
                      name: row.name,
                      nextStatus,
                    })
                  }
                >
                  {row.status === 'active' ? 'Deactivate' : 'Activate'}
                </Button>
              );
            },
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Users & Roles"
        description="Manage company team members, role assignments, and account access"
        actions={
          canCreate && (
            <Button onClick={() => setAddModalOpen(true)}>
              <UserPlus className="h-4 w-4" />
              Add Team Member
            </Button>
          )
        }
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Company Directory</CardTitle>
            <CardDescription>
              Users scoped strictly to {currentUser?.company?.name}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search name or email..."
              className="w-56"
            />
            <FilterSelect
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
              options={STATUS_FILTER_OPTIONS}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <DataTable
            columns={columns}
            data={users}
            isLoading={usersQuery.isLoading}
            isError={usersQuery.isError}
            errorMessage={getApiErrorMessage(usersQuery.error)}
            onRetry={usersQuery.refetch}
            emptyTitle="No matching users found"
            emptyDescription="Try clearing your search or status filter, or invite a new team member."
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
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Add Team Member"
        description="Create a new user inside your company workspace"
      >
        <form
          onSubmit={userForm.handleSubmit((v) => createUserMutation.mutate(v))}
          className="space-y-4"
        >
          <Input
            label="Full Name"
            placeholder="Ravi Kumar"
            error={userForm.formState.errors.name?.message}
            {...userForm.register('name')}
          />
          <Input
            label="Work Email"
            type="email"
            placeholder="ravi@company.com"
            error={userForm.formState.errors.email?.message}
            {...userForm.register('email')}
          />
          <Input
            label="Phone (Optional)"
            placeholder="+91 9876543210"
            {...userForm.register('phone')}
          />
          <Input
            label="Temporary Password"
            type="password"
            placeholder="Min 8 characters"
            error={userForm.formState.errors.password?.message}
            {...userForm.register('password')}
          />
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Role
            </label>
            <select
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              {...userForm.register('roleName')}
            >
              {roles.map((r) => (
                <option key={r._id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setAddModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createUserMutation.isPending}>
              {createUserMutation.isPending ? 'Creating...' : 'Create User'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={() =>
          updateUserMutation.mutate({
            id: confirmTarget.id,
            payload: { status: confirmTarget.nextStatus },
          })
        }
        title={`${confirmTarget?.nextStatus === 'inactive' ? 'Deactivate' : 'Activate'} User`}
        description={`Are you sure you want to set ${confirmTarget?.name} as ${confirmTarget?.nextStatus}?`}
        confirmLabel={
          confirmTarget?.nextStatus === 'inactive' ? 'Deactivate' : 'Activate'
        }
        variant={
          confirmTarget?.nextStatus === 'inactive' ? 'danger' : 'primary'
        }
        isLoading={updateUserMutation.isPending}
      />
    </div>
  );
}

export default UsersRolesPage;
