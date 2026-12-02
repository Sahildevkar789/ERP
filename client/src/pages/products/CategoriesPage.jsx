import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  createCategory,
  deleteCategory,
  fetchCategories,
  updateCategory,
} from '@/services/categoryService';
import { getApiErrorMessage } from '@/services/api';
import { formatDate } from '@/utils/formatters';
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

const categorySchema = z.object({
  name: z.string().trim().min(2, 'Category name is required').max(100),
  description: z.string().trim().max(500).optional(),
  parentCategoryId: z.string().optional(),
});

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

export function CategoriesPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);

  const canCreate = hasPermission('categories', 'create');
  const canUpdate = hasPermission('categories', 'update');
  const canDeactivate = hasPermission('categories', 'deactivate');

  const categoriesQuery = useQuery({
    queryKey: ['categories', { page, search, status }],
    queryFn: () =>
      fetchCategories({
        page,
        limit: 10,
        ...(search.trim() && { search: search.trim() }),
        ...(status && { status }),
      }),
  });

  const allCategoriesQuery = useQuery({
    queryKey: ['categories-all'],
    queryFn: () => fetchCategories({ limit: 100 }),
  });

  const form = useForm({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: '', description: '', parentCategoryId: '' },
  });

  const openCreateModal = () => {
    setEditingCategory(null);
    form.reset({ name: '', description: '', parentCategoryId: '' });
    setModalOpen(true);
  };

  const openEditModal = (cat) => {
    setEditingCategory(cat);
    form.reset({
      name: cat.name,
      description: cat.description || '',
      parentCategoryId: cat.parentCategory?.id || '',
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (values) => {
      const payload = {
        name: values.name,
        description: values.description || '',
        parentCategoryId: values.parentCategoryId || null,
      };
      return editingCategory
        ? updateCategory(editingCategory.id, payload)
        : createCategory(payload);
    },
    onSuccess: () => {
      toast.success(
        editingCategory ? 'Category updated' : 'Category created'
      );
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['categories-all'] });
    },
    onError: (err) => {
      toast.error('Save failed', getApiErrorMessage(err));
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, nextStatus }) =>
      updateCategory(id, { status: nextStatus }),
    onSuccess: () => {
      toast.success('Category status updated');
      setConfirmAction(null);
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['categories-all'] });
    },
    onError: (err) => {
      toast.error('Update failed', getApiErrorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteCategory,
    onSuccess: () => {
      toast.success('Category deleted');
      setConfirmAction(null);
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['categories-all'] });
    },
    onError: (err) => {
      toast.error('Cannot delete category', getApiErrorMessage(err));
      setConfirmAction(null);
    },
  });

  const categories = categoriesQuery.data?.categories || [];
  const pagination = categoriesQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };
  const parentOptions = (allCategoriesQuery.data?.categories || []).filter(
    (c) => c.id !== editingCategory?.id
  );

  const columns = [
    {
      key: 'name',
      header: 'Category',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-500">/{row.slug}</p>
        </div>
      ),
    },
    {
      key: 'parentCategory',
      header: 'Parent',
      render: (row) => row.parentCategory?.name || '—',
    },
    {
      key: 'description',
      header: 'Description',
      render: (row) => (
        <span className="line-clamp-1 max-w-xs text-xs text-slate-600">
          {row.description || '—'}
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
    ...(canUpdate || canDeactivate
      ? [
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
                          nextStatus:
                            row.status === 'active' ? 'inactive' : 'active',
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
        ]
      : []),
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Categories"
        description="Organize your product catalogue into structured categories"
        actions={
          canCreate && (
            <Button onClick={openCreateModal}>
              <FolderPlus className="h-4 w-4" />
              Add Category
            </Button>
          )
        }
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Category Directory</CardTitle>
            <CardDescription>
              Search, filter, edit, and manage category lifecycle
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search categories..."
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
            data={categories}
            isLoading={categoriesQuery.isLoading}
            isError={categoriesQuery.isError}
            errorMessage={getApiErrorMessage(categoriesQuery.error)}
            onRetry={categoriesQuery.refetch}
            emptyTitle="No categories created yet"
            emptyDescription="Create your first category before adding products to the catalogue."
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
        title={editingCategory ? 'Edit Category' : 'Add Category'}
        description="Categories are isolated to your company workspace"
      >
        <form
          onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))}
          className="space-y-4"
        >
          <Input
            label="Category Name"
            placeholder="Beverages"
            error={form.formState.errors.name?.message}
            {...form.register('name')}
          />

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Parent Category (Optional)
            </label>
            <select
              className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              {...form.register('parentCategoryId')}
            >
              <option value="">None (Top-level)</option>
              {parentOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              rows={3}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              placeholder="Optional description..."
              {...form.register('description')}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Category'}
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
            toggleStatusMutation.mutate({
              id: confirmAction.id,
              nextStatus: confirmAction.nextStatus,
            });
          }
        }}
        title={
          confirmAction?.mode === 'delete'
            ? 'Delete Category'
            : `${confirmAction?.nextStatus === 'inactive' ? 'Deactivate' : 'Activate'} Category`
        }
        description={
          confirmAction?.mode === 'delete'
            ? `Permanently delete "${confirmAction?.name}"? Categories with linked products cannot be deleted.`
            : `Are you sure you want to mark "${confirmAction?.name}" as ${confirmAction?.nextStatus}?`
        }
        confirmLabel={
          confirmAction?.mode === 'delete'
            ? 'Delete'
            : confirmAction?.nextStatus === 'inactive'
              ? 'Deactivate'
              : 'Activate'
        }
        variant={
          confirmAction?.mode === 'delete' ||
          confirmAction?.nextStatus === 'inactive'
            ? 'danger'
            : 'primary'
        }
        isLoading={toggleStatusMutation.isPending || deleteMutation.isPending}
      />
    </div>
  );
}

export default CategoriesPage;
