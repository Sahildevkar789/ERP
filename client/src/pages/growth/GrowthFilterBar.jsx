import { Download, RefreshCw } from 'lucide-react';
import { FilterSelect } from '@/components/common/FilterSelect';
import { Button } from '@/components/common/Button';

export const GROWTH_RANGE_OPTIONS = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: '12m', label: 'Last 12 months' },
  { value: 'custom', label: 'Custom range' },
];

export function GrowthFilterBar({
  range,
  onRangeChange,
  from,
  onFromChange,
  to,
  onToChange,
  categoryId,
  onCategoryChange,
  categories = [],
  productId,
  onProductChange,
  products = [],
  onRefresh,
  isFetching = false,
  onExportCsv,
  exportLabel = 'Export CSV',
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterSelect
        label="Period"
        value={range}
        onChange={onRangeChange}
        options={GROWTH_RANGE_OPTIONS}
      />

      {range === 'custom' && (
        <>
          <input
            type="date"
            aria-label="From date"
            value={from}
            onChange={(e) => onFromChange(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-700"
          />
          <input
            type="date"
            aria-label="To date"
            value={to}
            onChange={(e) => onToChange(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-700"
          />
        </>
      )}

      {onCategoryChange && (
        <FilterSelect
          label="Category"
          value={categoryId || ''}
          onChange={onCategoryChange}
          options={[
            { value: '', label: 'All categories' },
            ...categories.map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
      )}

      {onProductChange && (
        <FilterSelect
          label="Product"
          value={productId || ''}
          onChange={onProductChange}
          options={[
            { value: '', label: 'All products' },
            ...products.map((p) => ({ value: p.id, label: `${p.name} (${p.sku})` })),
          ]}
        />
      )}

      {onExportCsv && (
        <Button variant="outline" size="sm" onClick={onExportCsv}>
          <Download className="h-3.5 w-3.5" />
          {exportLabel}
        </Button>
      )}

      {onRefresh && (
        <Button variant="outline" size="sm" onClick={onRefresh} disabled={isFetching}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      )}
    </div>
  );
}
