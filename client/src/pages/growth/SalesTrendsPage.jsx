import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { IndianRupee, ShoppingCart, TrendingUp, Upload, Users } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  exportGrowthSalesTrendsCsv,
  fetchGrowthSalesTrends,
  triggerCsvDownload,
} from '@/services/growthService';
import { fetchCategories } from '@/services/categoryService';
import { fetchProducts } from '@/services/productService';
import { getApiErrorMessage } from '@/services/api';
import { formatNumber, formatPaise } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { ChartCard } from '@/components/charts/ChartCard';
import { DataTable } from '@/components/tables/DataTable';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/common/Card';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/common/Button';
import { ImportPastSalesModal } from '@/components/orders/ImportPastSalesModal';
import { GrowthFilterBar } from './GrowthFilterBar';

export default function SalesTrendsPage() {
  const { user, hasPermission } = useAuth();
  const { addToast } = useToast();
  const currency = user?.company?.currency || 'INR';
  const [importOpen, setImportOpen] = useState(false);

  const [range, setRange] = useState('30d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [productId, setProductId] = useState('');

  const { data: catData } = useQuery({
    queryKey: ['growth-categories'],
    queryFn: () => fetchCategories({ limit: 100 }),
  });
  const { data: prodData } = useQuery({
    queryKey: ['growth-products-filter'],
    queryFn: () => fetchProducts({ limit: 100 }),
  });

  const queryParams = {
    range,
    ...(range === 'custom' && from && { from }),
    ...(range === 'custom' && to && { to }),
    ...(categoryId && { categoryId }),
    ...(productId && { productId }),
  };

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['growth-sales-trends', queryParams],
    queryFn: () => fetchGrowthSalesTrends(queryParams),
  });

  const handleExport = async () => {
    try {
      const blob = await exportGrowthSalesTrendsCsv(queryParams);
      triggerCsvDownload(blob, 'retailflow-sales-trends.csv');
      addToast('Sales trends CSV downloaded', 'success');
    } catch (err) {
      addToast(getApiErrorMessage(err, 'Export failed'), 'error');
    }
  };

  const kpis = data?.kpis || {};
  const dailyData = (data?.salesByDay || []).map((d) => ({
    ...d,
    salesInr: Number((d.salesPaise / 100).toFixed(2)),
    revenueInr: Number((d.revenuePaise / 100).toFixed(2)),
  }));
  const monthlyData = (data?.salesByMonth || []).map((m) => ({
    ...m,
    salesInr: Number((m.salesPaise / 100).toFixed(2)),
  }));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Sales Trends & Channel Analytics"
        description="Daily, monthly, category, product, warehouse, and customer retention trends from verified company orders"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {hasPermission('orders', 'create') && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setImportOpen(true)}
              >
                <Upload className="h-4 w-4" />
                Import Past CSV
              </Button>
            )}
            <GrowthFilterBar
              range={range}
              onRangeChange={setRange}
              from={from}
              onFromChange={setFrom}
              to={to}
              onToChange={setTo}
              categoryId={categoryId}
              onCategoryChange={setCategoryId}
              categories={catData?.categories || []}
              productId={productId}
              onProductChange={setProductId}
              products={prodData?.products || []}
              onExportCsv={handleExport}
              exportLabel="Export Sales CSV"
              onRefresh={refetch}
              isFetching={isFetching}
            />
          </div>
        }
      />

      <ImportPastSalesModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(summary) =>
          addToast(
            `Imported ${summary.importedOrdersCount} past orders from CSV`,
            'success'
          )
        }
      />

      {isError && (
        <ErrorState
          title="Unable to load sales trends"
          message={getApiErrorMessage(error)}
          onRetry={refetch}
        />
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Valid Sales"
          value={formatPaise(kpis.totalSalesPaise || 0, currency)}
          subtitle="Excludes cancelled/refunded/test"
          icon={IndianRupee}
          tone="success"
          isLoading={isLoading}
        />
        <StatCard
          title="Orders & AOV"
          value={`${formatNumber(kpis.orderCount || 0)} · ${formatPaise(kpis.averageOrderValuePaise || 0, currency)}`}
          subtitle="Total valid orders & basket"
          icon={ShoppingCart}
          isLoading={isLoading}
        />
        <StatCard
          title="Revenue Growth"
          value={
            kpis.revenueGrowthPercent !== null && kpis.revenueGrowthPercent !== undefined
              ? `${kpis.revenueGrowthPercent >= 0 ? '+' : ''}${kpis.revenueGrowthPercent}%`
              : 'N/A'
          }
          subtitle={`Prior period: ${formatPaise(kpis.previousPeriodSalesPaise || 0, currency)}`}
          icon={TrendingUp}
          isLoading={isLoading}
        />
        <StatCard
          title="New / Returning Buyers"
          value={`${kpis.newCustomers || 0} / ${kpis.returningCustomers || 0}`}
          subtitle="Customer mix in range"
          icon={Users}
          isLoading={isLoading}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard
          title="Daily Sales vs Collected Revenue"
          description="Day-by-day valid sales progression"
          isLoading={isLoading}
          isEmpty={dailyData.length === 0}
          emptyTitle="No daily sales recorded for selected filters"
        >
          <ResponsiveContainer width="100%" height={270}>
            <AreaChart data={dailyData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="salesInr"
                name="Valid Sales (INR)"
                stroke="#0f172a"
                fill="#0f172a"
                fillOpacity={0.12}
              />
              <Area
                type="monotone"
                dataKey="revenueInr"
                name="Collected Revenue (INR)"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.18}
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Sales by Month"
          description="Monthly aggregated sales trend"
          isLoading={isLoading}
          isEmpty={monthlyData.length === 0}
          emptyTitle="No monthly data yet"
        >
          <ResponsiveContainer width="100%" height={270}>
            <BarChart data={monthlyData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v) => [`₹${v}`, 'Monthly Sales']} />
              <Bar dataKey="salesInr" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Sales by Product</CardTitle>
            <CardDescription>Units and valid revenue per SKU</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              keyField="productId"
              isLoading={isLoading}
              data={data?.salesByProduct || []}
              emptyTitle="No product sales in period"
              columns={[
                { key: 'productName', header: 'Product' },
                { key: 'categoryName', header: 'Category' },
                { key: 'unitsSold', header: 'Units', align: 'right' },
                {
                  key: 'revenuePaise',
                  header: 'Revenue',
                  align: 'right',
                  render: (r) => formatPaise(r.revenuePaise, currency),
                },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sales by Category & Warehouse</CardTitle>
            <CardDescription>Breakdown across warehouse locations</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              keyField="warehouseId"
              isLoading={isLoading}
              data={data?.salesByWarehouse || []}
              emptyTitle="No warehouse sales in period"
              columns={[
                { key: 'warehouseName', header: 'Warehouse' },
                { key: 'warehouseCode', header: 'Code' },
                { key: 'ordersCount', header: 'Orders', align: 'right' },
                {
                  key: 'revenuePaise',
                  header: 'Revenue',
                  align: 'right',
                  render: (r) => formatPaise(r.revenuePaise, currency),
                },
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
