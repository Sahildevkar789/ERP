import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchStockMovements } from '@/services/inventoryService';
import { fetchWarehouses } from '@/services/warehouseService';
import { getApiErrorMessage } from '@/services/api';
import { formatDateTime } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/common/Card';
import { Badge } from '@/components/common/Badge';
import { FilterSelect } from '@/components/common/FilterSelect';
import { Pagination } from '@/components/common/Pagination';
import { DataTable } from '@/components/tables/DataTable';

const MOVEMENT_TYPE_OPTIONS = [
  { value: '', label: 'All movement types' },
  { value: 'opening_stock', label: 'Opening Stock' },
  { value: 'purchase_receipt', label: 'Purchase Receipt' },
  { value: 'sale', label: 'Sales Deduction' },
  { value: 'adjustment_in', label: 'Adjustment In' },
  { value: 'adjustment_out', label: 'Adjustment Out' },
  { value: 'transfer_in', label: 'Transfer In' },
  { value: 'transfer_out', label: 'Transfer Out' },
  { value: 'sales_return', label: 'Sales Return' },
  { value: 'purchase_return', label: 'Purchase Return' },
  { value: 'damaged', label: 'Damaged Stock' },
  { value: 'correction', label: 'Stock Correction' },
];

export function StockMovementsPage() {
  const [warehouseId, setWarehouseId] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);

  const warehousesQuery = useQuery({
    queryKey: ['warehouses-all'],
    queryFn: () => fetchWarehouses(),
  });

  const movementsQuery = useQuery({
    queryKey: ['stock-movements', { page, warehouseId, type }],
    queryFn: () =>
      fetchStockMovements({
        page,
        limit: 15,
        ...(warehouseId && { warehouseId }),
        ...(type && { type }),
      }),
  });

  const warehouses = warehousesQuery.data?.warehouses || [];
  const warehouseOptions = [
    { value: '', label: 'All warehouses' },
    ...warehouses.map((w) => ({ value: w.id, label: `${w.name} (${w.code})` })),
  ];

  const movements = movementsQuery.data?.movements || [];
  const pagination = movementsQuery.data?.pagination || {
    page: 1,
    totalPages: 1,
    total: 0,
  };

  const columns = [
    {
      key: 'createdAt',
      header: 'Timestamp',
      render: (row) => (
        <span className="text-xs text-slate-600 whitespace-nowrap">
          {formatDateTime(row.createdAt)}
        </span>
      ),
    },
    {
      key: 'productName',
      header: 'Product',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.productName}</p>
          <p className="text-xs text-slate-500">SKU: {row.sku}</p>
        </div>
      ),
    },
    {
      key: 'warehouseName',
      header: 'Warehouse',
      render: (row) => `${row.warehouseName} (${row.warehouseCode})`,
    },
    {
      key: 'type',
      header: 'Type',
      render: (row) => (
        <Badge variant={row.quantityDelta > 0 ? 'success' : 'warning'}>
          {row.type.replaceAll('_', ' ')}
        </Badge>
      ),
    },
    {
      key: 'quantityDelta',
      header: 'Qty',
      align: 'right',
      render: (row) => (
        <span
          className={
            row.quantityDelta > 0
              ? 'font-semibold text-emerald-700'
              : 'font-semibold text-red-600'
          }
        >
          {row.quantityDelta > 0 ? `+${row.quantityDelta}` : row.quantityDelta}
        </span>
      ),
    },
    {
      key: 'balanceAfter',
      header: 'Prev → New',
      align: 'right',
      render: (row) => `${row.balanceBefore} → ${row.balanceAfter}`,
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (row) => (
        <span className="text-xs text-slate-600">{row.reason || '—'}</span>
      ),
    },
    {
      key: 'performedBy',
      header: 'Performed By',
      render: (row) => row.performedBy?.name || 'System',
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Stock Movements"
        description="Complete immutable audit ledger of every stock increase, deduction, transfer, and adjustment"
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Inventory Ledger</CardTitle>
            <CardDescription>
              Every stock change is backed by a verified StockMovement record
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect
              value={warehouseId}
              onChange={(val) => {
                setWarehouseId(val);
                setPage(1);
              }}
              options={warehouseOptions}
            />
            <FilterSelect
              value={type}
              onChange={(val) => {
                setType(val);
                setPage(1);
              }}
              options={MOVEMENT_TYPE_OPTIONS}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <DataTable
            columns={columns}
            data={movements}
            isLoading={movementsQuery.isLoading}
            isError={movementsQuery.isError}
            errorMessage={getApiErrorMessage(movementsQuery.error)}
            onRetry={movementsQuery.refetch}
            emptyTitle="No stock movements recorded yet"
            emptyDescription="Adjustments, transfers, and goods receipts will appear here in chronological order."
          />
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default StockMovementsPage;
