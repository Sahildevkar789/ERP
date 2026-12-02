import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Boxes, Download, ShoppingBag } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchGrowthProductDemand, triggerCsvDownload } from '@/services/growthService';
import { fetchCategories } from '@/services/categoryService';
import { getApiErrorMessage } from '@/services/api';
import { formatDate } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { ChartCard } from '@/components/charts/ChartCard';
import { DataTable } from '@/components/tables/DataTable';
import { Badge } from '@/components/common/Badge';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { FilterSelect } from '@/components/common/FilterSelect';
import { SearchInput } from '@/components/common/SearchInput';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/common/Card';

export default function ProductDemandPage() {
  const [categoryId, setCategoryId] = useState('');
  const [search, setSearch] = useState('');

  const { data: catData } = useQuery({
    queryKey: ['growth-categories'],
    queryFn: () => fetchCategories({ limit: 100 }),
  });

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['growth-product-demand', categoryId],
    queryFn: () =>
      fetchGrowthProductDemand({
        ...(categoryId && { categoryId }),
      }),
  });

  const filteredItems = (data?.items || []).filter((item) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      item.product_name.toLowerCase().includes(q) ||
      item.sku.toLowerCase().includes(q) ||
      item.category_name.toLowerCase().includes(q)
    );
  });

  const highRiskCount = filteredItems.filter((i) =>
    ['critical', 'high'].includes(i.stockout_risk)
  ).length;
  const reorderSuggestedCount = filteredItems.filter(
    (i) => i.suggested_reorder_qty > 0
  ).length;

  const chartData = filteredItems.slice(0, 8).map((i) => ({
    sku: i.sku,
    currentStock: i.current_stock,
    expected30d: i.expected_demand_30d,
    seasonal30d: i.upcoming_seasonal_demand_30d,
  }));

  const exportCsv = () => {
    const header = [
      'SKU',
      'Product',
      'Category',
      'Current Stock',
      'Avg Daily Demand',
      'Expected 7d',
      'Expected 30d',
      'Expected 90d',
      'Days Remaining',
      'Stockout Date',
      'Suggested Reorder Qty',
      'Risk',
    ];
    const lines = filteredItems.map((i) =>
      [
        i.sku,
        `"${String(i.product_name).replace(/"/g, '""')}"`,
        `"${String(i.category_name).replace(/"/g, '""')}"`,
        i.current_stock,
        i.avg_daily_demand,
        i.expected_demand_7d,
        i.expected_demand_30d,
        i.expected_demand_90d,
        i.days_of_stock_remaining ?? 'N/A',
        i.expected_stockout_date || 'N/A',
        i.suggested_reorder_qty,
        i.stockout_risk,
      ].join(',')
    );
    const blob = new Blob([[header.join(','), ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    triggerCsvDownload(blob, 'retailflow-product-demand-forecast.csv');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Product & Category Demand Forecasting"
        description="Expected unit demand, estimated stockout dates, seasonal lift factors, and human-approved reorder planning"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Filter SKU or product..."
            />
            <FilterSelect
              label="Category"
              value={categoryId}
              onChange={setCategoryId}
              options={[
                { value: '', label: 'All categories' },
                ...(catData?.categories || []).map((c) => ({
                  value: c.id,
                  label: c.name,
                })),
              ]}
            />
            <Button size="sm" variant="outline" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        }
      />

      {isError && (
        <ErrorState
          title="Unable to load product demand forecast"
          message={getApiErrorMessage(error)}
          onRetry={refetch}
        />
      )}

      <Alert variant="info" title="Human-Approval Procurement Control">
        {data?.approvalNote ||
          'Recommendations connect to Inventory & Purchases for manager review. Purchase orders are never placed automatically without user approval.'}
      </Alert>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Tracked Active SKUs"
          value={filteredItems.length}
          subtitle={`Seasonal demand multiplier: ${data?.seasonalMultiplierApplied || 1}x`}
          icon={Boxes}
          isLoading={isLoading}
        />
        <StatCard
          title="At-Risk Stockouts"
          value={highRiskCount}
          subtitle="Critical or high risk within lead time"
          icon={AlertTriangle}
          tone={highRiskCount > 0 ? 'danger' : 'success'}
          isLoading={isLoading}
        />
        <StatCard
          title="SKUs Needing Reorder"
          value={reorderSuggestedCount}
          subtitle="Review on Purchases page"
          icon={ShoppingBag}
          tone={reorderSuggestedCount > 0 ? 'warning' : 'default'}
          isLoading={isLoading}
        />
      </div>

      <ChartCard
        title="Current Stock vs 30-Day & Seasonal Demand"
        description="Comparison of available inventory against expected 30-day demand"
        isLoading={isLoading}
        isEmpty={chartData.length === 0}
      >
        <ResponsiveContainer width="100%" height={270}>
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="sku" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            <Bar dataKey="currentStock" name="Current Stock" fill="#0f172a" radius={[4, 4, 0, 0]} />
            <Bar dataKey="expected30d" name="Base 30d Demand" fill="#10b981" radius={[4, 4, 0, 0]} />
            <Bar dataKey="seasonal30d" name="Seasonal 30d Demand" fill="#f59e0b" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>SKU Demand & Replenishment Schedule</CardTitle>
            <CardDescription>
              Linked to current warehouse inventory balances and supplier lead times
            </CardDescription>
          </div>
          <Link
            to="/purchases"
            className="text-xs font-semibold text-emerald-700 hover:underline"
          >
            Go to Purchase Orders →
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            keyField="product_id"
            isLoading={isLoading}
            data={filteredItems}
            emptyTitle="No matching active products"
            columns={[
              {
                key: 'product_name',
                header: 'Product',
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900">{r.product_name}</p>
                    <p className="text-xs text-slate-500">
                      {r.sku} · {r.category_name}
                    </p>
                  </div>
                ),
              },
              { key: 'current_stock', header: 'Stock', align: 'right' },
              {
                key: 'expected_demand_30d',
                header: 'Demand (7d / 30d / 90d)',
                align: 'right',
                render: (r) =>
                  `${r.expected_demand_7d} / ${r.expected_demand_30d} / ${r.expected_demand_90d}`,
              },
              {
                key: 'days_of_stock_remaining',
                header: 'Days Left',
                align: 'right',
                render: (r) =>
                  r.days_of_stock_remaining !== null
                    ? `${r.days_of_stock_remaining}d`
                    : '—',
              },
              {
                key: 'expected_stockout_date',
                header: 'Est. Stockout',
                render: (r) =>
                  r.expected_stockout_date ? formatDate(r.expected_stockout_date) : '—',
              },
              {
                key: 'suggested_reorder_qty',
                header: 'Suggested Reorder',
                align: 'right',
                render: (r) => (
                  <span className="font-semibold text-slate-900">
                    {r.suggested_reorder_qty > 0 ? `${r.suggested_reorder_qty} units` : '—'}
                  </span>
                ),
              },
              {
                key: 'stockout_risk',
                header: 'Risk',
                render: (r) => (
                  <Badge
                    variant={
                      r.stockout_risk === 'critical'
                        ? 'danger'
                        : r.stockout_risk === 'high'
                          ? 'warning'
                          : 'success'
                    }
                  >
                    {r.stockout_risk}
                  </Badge>
                ),
              },
            ]}
          />
        </CardContent>
      </Card>

      {(data?.category_summaries || []).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Category Demand Summary</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              keyField="category_name"
              data={data.category_summaries}
              columns={[
                { key: 'category_name', header: 'Category' },
                { key: 'product_count', header: 'SKUs', align: 'right' },
                { key: 'total_current_stock', header: 'Total Stock', align: 'right' },
                { key: 'expected_demand_30d', header: '30d Demand', align: 'right' },
                { key: 'expected_demand_90d', header: '90d Demand', align: 'right' },
                { key: 'at_risk_products', header: 'At-Risk SKUs', align: 'right' },
              ]}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
