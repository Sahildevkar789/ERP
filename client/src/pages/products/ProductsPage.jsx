import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Download,
  Eye,
  ImagePlus,
  PackagePlus,
  Pencil,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { fetchCategories } from '@/services/categoryService';
import {
  createProduct,
  deleteProduct,
  exportProductsCsv,
  fetchProductDetails,
  fetchProducts,
  importProductsCsv,
  updateProduct,
  uploadProductImage,
} from '@/services/productService';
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
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { DataTable } from '@/components/tables/DataTable';
import { LoadingState } from '@/components/common/LoadingState';

const API_ORIGIN = (
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
).replace(/\/api\/v1\/?$/, '');

function resolveImageUrl(path) {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${API_ORIGIN}${path}`;
}

const productFormSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required').max(160),
  sku: z.string().trim().min(2, 'SKU is required').max(64),
  barcode: z.string().trim().max(64).optional(),
  categoryId: z.string().min(1, 'Category is required'),
  brand: z.string().trim().max(100).optional(),
  description: z.string().trim().max(1000).optional(),
  unit: z.enum(['pcs', 'kg', 'g', 'l', 'ml', 'box', 'pack', 'dozen']),
  costPriceRupees: z.coerce.number().min(0, 'Must be >= 0'),
  sellingPriceRupees: z.coerce.number().min(0, 'Must be >= 0'),
  taxPercent: z.coerce.number().min(0).max(100),
  minimumStockLevel: z.coerce.number().int().min(0),
  reorderLevel: z.coerce.number().int().min(0),
  reorderQuantity: z.coerce.number().int().min(0),
  imageUrl: z.string().trim().optional(),
});

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'archived', label: 'Archived' },
];

export function ProductsPage() {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const currency = user?.company?.currency || 'INR';

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [detailProductId, setDetailProductId] = useState(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [csvFile, setCsvFile] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  const canCreate = hasPermission('products', 'create');
  const canUpdate = hasPermission('products', 'update');
  const canDeactivate = hasPermission('products', 'deactivate');
  const canExport = hasPermission('products', 'export');

  const categoriesQuery = useQuery({
    queryKey: ['categories-all'],
    queryFn: () => fetchCategories({ limit: 100 }),
  });

  const productsQuery = useQuery({
    queryKey: ['products', { page, search, categoryId, status }],
    queryFn: () =>
      fetchProducts({
        page,
        limit: 10,
        ...(search.trim() && { search: search.trim() }),
        ...(categoryId && { categoryId }),
        ...(status && { status }),
      }),
  });

  const detailQuery = useQuery({
    queryKey: ['product-detail', detailProductId],
    queryFn: () => fetchProductDetails(detailProductId),
    enabled: Boolean(detailProductId),
  });

  const form = useForm({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: '',
      sku: '',
      barcode: '',
      categoryId: '',
      brand: '',
      description: '',
      unit: 'pcs',
      costPriceRupees: 0,
      sellingPriceRupees: 0,
      taxPercent: 0,
      minimumStockLevel: 5,
      reorderLevel: 10,
      reorderQuantity: 20,
      imageUrl: '',
    },
  });

  const openCreateModal = () => {
    setEditingProduct(null);
    const defaultCategoryId =
      categoriesQuery.data?.categories?.[0]?.id || '';
    form.reset({
      name: '',
      sku: '',
      barcode: '',
      categoryId: defaultCategoryId,
      brand: '',
      description: '',
      unit: 'pcs',
      costPriceRupees: 0,
      sellingPriceRupees: 0,
      taxPercent: 0,
      minimumStockLevel: 5,
      reorderLevel: 10,
      reorderQuantity: 20,
      imageUrl: '',
    });
    setFormModalOpen(true);
  };

  const openEditModal = (product) => {
    setEditingProduct(product);
    form.reset({
      name: product.name,
      sku: product.sku,
      barcode: product.barcode || '',
      categoryId: product.categoryId || '',
      brand: product.brand || '',
      description: product.description || '',
      unit: product.unit || 'pcs',
      costPriceRupees: Number((product.costPricePaise / 100).toFixed(2)),
      sellingPriceRupees: Number((product.sellingPricePaise / 100).toFixed(2)),
      taxPercent: Number(((product.taxRateBps || 0) / 100).toFixed(2)),
      minimumStockLevel: product.minimumStockLevel ?? 5,
      reorderLevel: product.reorderLevel ?? 10,
      reorderQuantity: product.reorderQuantity ?? 20,
      imageUrl: product.imageUrl || '',
    });
    setFormModalOpen(true);
  };

  const handleImageFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const data = await uploadProductImage(file);
      form.setValue('imageUrl', data.imageUrl);
      toast.success('Image uploaded');
    } catch (err) {
      toast.error('Image upload failed', getApiErrorMessage(err));
    } finally {
      setUploadingImage(false);
    }
  };

  const saveMutation = useMutation({
    mutationFn: (values) => {
      const payload = {
        name: values.name,
        sku: values.sku.toUpperCase(),
        barcode: values.barcode || '',
        categoryId: values.categoryId,
        brand: values.brand || '',
        description: values.description || '',
        unit: values.unit,
        costPricePaise: Math.round(Number(values.costPriceRupees) * 100),
        sellingPricePaise: Math.round(Number(values.sellingPriceRupees) * 100),
        taxRateBps: Math.round(Number(values.taxPercent) * 100),
        minimumStockLevel: Number(values.minimumStockLevel),
        reorderLevel: Number(values.reorderLevel),
        reorderQuantity: Number(values.reorderQuantity),
        imageUrl: values.imageUrl || '',
      };
      return editingProduct
        ? updateProduct(editingProduct.id, payload)
        : createProduct(payload);
    },
    onSuccess: () => {
      toast.success(editingProduct ? 'Product updated' : 'Product created');
      setFormModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => {
      toast.error('Failed to save product', getApiErrorMessage(err));
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }) =>
      updateProduct(id, { status: nextStatus }),
    onSuccess: () => {
      toast.success('Product status updated');
      setConfirmAction(null);
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => {
      toast.error('Status update failed', getApiErrorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteProduct,
    onSuccess: () => {
      toast.success('Product deleted');
      setConfirmAction(null);
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => {
      toast.error('Cannot delete product', getApiErrorMessage(err));
      setConfirmAction(null);
    },
  });

  const importMutation = useMutation({
    mutationFn: importProductsCsv,
    onSuccess: (res) => {
      toast.success(
        'CSV Import Complete',
        `Imported ${res.importedCount} product(s), ${res.errorCount} error(s).`
      );
      setImportModalOpen(false);
      setCsvFile(null);
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => {
      toast.error('CSV import failed', getApiErrorMessage(err));
    },
  });

  const handleExportCsv = async () => {
    try {
      const blob = await exportProductsCsv();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'retailflow-products.csv';
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Products exported to CSV');
    } catch (err) {
      toast.error('Export failed', getApiErrorMessage(err));
    }
  };

  const categories = categoriesQuery.data?.categories || [];
  const categoryFilterOptions = [
    { value: '', label: 'All categories' },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ];

  const products = productsQuery.data?.products || [];
  const pagination = productsQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };

  const columns = [
    {
      key: 'name',
      header: 'Product',
      render: (row) => (
        <div className="flex items-center gap-3">
          {row.imageUrl ? (
            <img
              src={resolveImageUrl(row.imageUrl)}
              alt={row.name}
              className="h-9 w-9 rounded-lg border border-slate-200 object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-500">
              {row.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <p className="font-medium text-slate-900">{row.name}</p>
            <p className="text-xs text-slate-500">
              SKU: {row.sku} {row.brand ? `· ${row.brand}` : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (row) => row.category?.name || '—',
    },
    {
      key: 'costPricePaise',
      header: 'Cost',
      align: 'right',
      render: (row) => formatPaise(row.costPricePaise, currency),
    },
    {
      key: 'sellingPricePaise',
      header: 'Selling Price',
      align: 'right',
      render: (row) => (
        <span className="font-medium text-slate-900">
          {formatPaise(row.sellingPricePaise, currency)}
        </span>
      ),
    },
    {
      key: 'unit',
      header: 'Unit',
      render: (row) => <Badge>{row.unit}</Badge>,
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
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDetailProductId(row.id)}
            aria-label={`View ${row.name}`}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          {canUpdate && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => openEditModal(row)}
                aria-label={`Edit ${row.name}`}
              >
                <Pencil className="h-3.5 w-3.5" />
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

  const currentImageUrl = form.watch('imageUrl');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Products"
        description="Manage product SKUs, pricing in paise, tax rates, images, and CSV bulk tools"
        actions={
          <>
            {canExport && (
              <Button variant="outline" size="sm" onClick={handleExportCsv}>
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
            )}
            {canCreate && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setImportModalOpen(true)}
                >
                  <Upload className="h-4 w-4" />
                  Import CSV
                </Button>
                <Button onClick={openCreateModal}>
                  <PackagePlus className="h-4 w-4" />
                  Add Product
                </Button>
              </>
            )}
          </>
        }
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Product Catalogue</CardTitle>
            <CardDescription>
              Company-scoped SKUs, barcodes, and tax settings
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search name, SKU, barcode, brand..."
              className="w-60"
            />
            <FilterSelect
              value={categoryId}
              onChange={(val) => {
                setCategoryId(val);
                setPage(1);
              }}
              options={categoryFilterOptions}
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
            data={products}
            isLoading={productsQuery.isLoading}
            isError={productsQuery.isError}
            errorMessage={getApiErrorMessage(productsQuery.error)}
            onRetry={productsQuery.refetch}
            emptyTitle="No products found"
            emptyDescription="Create categories first, then add products manually or via CSV import."
          />
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>

      {/* Add / Edit Product Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingProduct ? 'Edit Product' : 'Add Product'}
        description="Prices are entered in standard currency and stored as integer paise"
      >
        <form
          onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))}
          className="space-y-3 max-h-[75vh] overflow-y-auto pr-1"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Product Name"
              placeholder="Organic Basmati Rice 5kg"
              error={form.formState.errors.name?.message}
              {...form.register('name')}
            />
            <Input
              label="SKU"
              placeholder="RICE-5KG"
              error={form.formState.errors.sku?.message}
              {...form.register('sku')}
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Category
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...form.register('categoryId')}
              >
                <option value="">Select category...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {form.formState.errors.categoryId && (
                <p className="text-xs text-red-600">
                  {form.formState.errors.categoryId.message}
                </p>
              )}
            </div>
            <Input
              label="Brand"
              placeholder="Royal Harvest"
              {...form.register('brand')}
            />
            <Input
              label="Barcode (Optional)"
              placeholder="8901234567890"
              {...form.register('barcode')}
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Unit
              </label>
              <select
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                {...form.register('unit')}
              >
                <option value="pcs">pcs</option>
                <option value="kg">kg</option>
                <option value="g">g</option>
                <option value="l">l</option>
                <option value="ml">ml</option>
                <option value="box">box</option>
                <option value="pack">pack</option>
                <option value="dozen">dozen</option>
              </select>
            </div>
            <Input
              label={`Cost Price (${currency})`}
              type="number"
              step="0.01"
              error={form.formState.errors.costPriceRupees?.message}
              {...form.register('costPriceRupees')}
            />
            <Input
              label={`Selling Price (${currency})`}
              type="number"
              step="0.01"
              error={form.formState.errors.sellingPriceRupees?.message}
              {...form.register('sellingPriceRupees')}
            />
            <Input
              label="Tax Rate (%)"
              type="number"
              step="0.01"
              {...form.register('taxPercent')}
            />
            <Input
              label="Minimum Stock Level"
              type="number"
              {...form.register('minimumStockLevel')}
            />
            <Input
              label="Reorder Level"
              type="number"
              {...form.register('reorderLevel')}
            />
            <Input
              label="Reorder Quantity"
              type="number"
              {...form.register('reorderQuantity')}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Product Image (JPEG, PNG, WebP · max 2MB)
            </label>
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <ImagePlus className="h-4 w-4" />
                {uploadingImage ? 'Uploading...' : 'Upload Image'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleImageFileChange}
                  disabled={uploadingImage}
                />
              </label>
              {currentImageUrl && (
                <img
                  src={resolveImageUrl(currentImageUrl)}
                  alt="Preview"
                  className="h-10 w-10 rounded border border-slate-200 object-cover"
                />
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              rows={2}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              {...form.register('description')}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setFormModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Product'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Product Details Modal */}
      <Modal
        open={Boolean(detailProductId)}
        onClose={() => setDetailProductId(null)}
        title="Product Details"
        description="Catalogue specification and warehouse-wise stock breakdown"
      >
        {detailQuery.isLoading ? (
          <LoadingState label="Loading product details..." rows={3} />
        ) : detailQuery.data?.product ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-4">
              {detailQuery.data.product.imageUrl && (
                <img
                  src={resolveImageUrl(detailQuery.data.product.imageUrl)}
                  alt={detailQuery.data.product.name}
                  className="h-16 w-16 rounded-lg border border-slate-200 object-cover"
                />
              )}
              <div>
                <h4 className="font-semibold text-slate-900">
                  {detailQuery.data.product.name}
                </h4>
                <p className="text-xs text-slate-500">
                  SKU: {detailQuery.data.product.sku} · Created{' '}
                  {formatDate(detailQuery.data.product.createdAt)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                Cost:{' '}
                <strong>
                  {formatPaise(
                    detailQuery.data.product.costPricePaise,
                    currency
                  )}
                </strong>
              </div>
              <div>
                Selling:{' '}
                <strong>
                  {formatPaise(
                    detailQuery.data.product.sellingPricePaise,
                    currency
                  )}
                </strong>
              </div>
              <div>
                Tax:{' '}
                <strong>
                  {((detailQuery.data.product.taxRateBps || 0) / 100).toFixed(2)}%
                </strong>
              </div>
              <div>
                Min Stock:{' '}
                <strong>{detailQuery.data.product.minimumStockLevel}</strong>
              </div>
            </div>

            <div>
              <h5 className="font-semibold text-slate-800 mb-2">
                Warehouse Stock
              </h5>
              {detailQuery.data.stockByWarehouse.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No stock recorded in any warehouse yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {detailQuery.data.stockByWarehouse.map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs"
                    >
                      <span>
                        {row.warehouseName} ({row.warehouseCode})
                      </span>
                      <span className="font-semibold text-slate-900">
                        On hand: {row.quantityOnHand} · Avail:{' '}
                        {row.availableQuantity}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* CSV Import Modal */}
      <Modal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        title="Import Products via CSV"
        description="Upload a CSV with headers: sku, name, category, costPricePaise, sellingPricePaise"
      >
        <div className="space-y-4">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
            className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-xs file:font-medium file:text-white"
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setImportModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={!csvFile || importMutation.isPending}
              onClick={() => importMutation.mutate(csvFile)}
            >
              {importMutation.isPending ? 'Importing...' : 'Run Import'}
            </Button>
          </div>
        </div>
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
            ? 'Delete Product'
            : `${confirmAction?.nextStatus === 'inactive' ? 'Deactivate' : 'Activate'} Product`
        }
        description={
          confirmAction?.mode === 'delete'
            ? `Delete "${confirmAction?.name}"? Products with transactions or inventory cannot be deleted.`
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
        isLoading={statusMutation.isPending || deleteMutation.isPending}
      />
    </div>
  );
}

export default ProductsPage;
