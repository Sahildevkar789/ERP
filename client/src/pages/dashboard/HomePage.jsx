import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ClipboardList,
  IndianRupee,
  Package,
  RefreshCw,
  ShoppingCart,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/hooks/useAuth';
import { fetchDashboardOverview } from '@/services/dashboardService';
import { getApiErrorMessage } from '@/services/api';
import { formatDate, formatNumber, formatPaise } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { FilterSelect } from '@/components/common/FilterSelect';
import { Button } from '@/components/common/Button';
import { Badge } from '@/components/common/Badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/common/Card';
import { ChartCard } from '@/components/charts/ChartCard';
import { DataTable } from '@/components/tables/DataTable';
import { ErrorState } from '@/components/common/ErrorState';

const RANGE_OPTIONS = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
];

const PIE_COLORS = ['#10b981', '#f59e0b', '#ef4444'];

function HomePage() {
  const { user } = useAuth();
  const [range, setRange] = useState('30d');
  const currency = user?.company?.currency || 'INR';

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['dashboard-overview', range],
    queryFn: () => fetchDashboardOverview(range),
  });

  const kpis = data?.kpis || {};
  const charts = data?.charts || {};
  const tables = data?.tables || {};

  const salesSeries = (charts.salesOverview || []).map((item) => ({
    ...item,
    revenueAmount: item.revenuePaise / 100,
  }));

  const revenueTrends = (charts.revenueTrends || []).map((item) => ({
    ...item,
    revenueAmount: item.revenuePaise / 100,
    expenseAmount: item.expensePaise / 100,
  }));

  const topProducts = (charts.topSellingProducts || []).map((item) => ({
    ...item,
    revenueAmount: item.revenuePaise / 100,
  }));

  const inventoryBreakdown = charts.inventoryOverview?.breakdown || [];
  const hasInventoryData = inventoryBreakdown.some((b) => b.value > 0);

  const recentOrderColumns = [
    { key: 'orderNumber', header: 'Order #' },
    { key: 'customerName', header: 'Customer' },
    {
      key: 'channel',
      header: 'Channel',
      render: (row) => <Badge>{row.channel}</Badge>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge
          variant={
            row.status === 'completed'
              ? 'success'
              : row.status === 'cancelled'
                ? 'danger'
                : 'info'
          }
        >
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'grandTotalPaise',
      header: 'Total',
      align: 'right',
      render: (row) => (
        <span className="font-medium text-slate-900">
          {formatPaise(row.grandTotalPaise, currency)}
        </span>
      ),
    },
    {
      key: 'orderDate',
      header: 'Date',
      render: (row) => formatDate(row.orderDate),
    },
  ];

  const lowStockColumns = [
    { key: 'productName', header: 'Product' },
    { key: 'sku', header: 'SKU' },
    { key: 'warehouseName', header: 'Warehouse' },
    {
      key: 'quantityOnHand',
      header: 'On Hand',
      align: 'right',
      render: (row) => (
        <Badge variant={row.quantityOnHand <= 0 ? 'danger' : 'warning'}>
          {row.quantityOnHand}
        </Badge>
      ),
    },
    {
      key: 'reorderLevel',
      header: 'Reorder Level',
      align: 'right',
    },
  ];

  const movementColumns = [
    { key: 'productName', header: 'Product' },
    { key: 'warehouseName', header: 'Warehouse' },
    {
      key: 'type',
      header: 'Movement',
      render: (row) => <Badge>{row.type.replaceAll('_', ' ')}</Badge>,
    },
    {
      key: 'quantityDelta',
      header: 'Qty Delta',
      align: 'right',
      render: (row) => (
        <span
          className={
            row.quantityDelta > 0
              ? 'font-semibold text-emerald-700'
              : 'font-semibold text-red-600'
          }
        >
          {row.quantityDelta > 0
            ? `+${row.quantityDelta}`
            : row.quantityDelta}
        </span>
      ),
    },
    { key: 'balanceAfter', header: 'Balance', align: 'right' },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Executive Dashboard"
        description={`Live operational overview for ${user?.company?.name || 'your company'}`}
        actions={
          <>
            <FilterSelect
              label="Period"
              value={range}
              onChange={setRange}
              options={RANGE_OPTIONS}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`}
              />
              Refresh
            </Button>
          </>
        }
      />

      {isError && (
        <ErrorState
          title="Unable to load dashboard metrics"
          message={getApiErrorMessage(error)}
          onRetry={refetch}
        />
      )}

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          title="Total Revenue"
          value={formatPaise(kpis.totalRevenuePaise || 0, currency)}
          subtitle="Non-cancelled orders"
          icon={IndianRupee}
          tone="success"
          isLoading={isLoading}
        />
        <StatCard
          title="Total Orders"
          value={formatNumber(kpis.totalOrders || 0)}
          subtitle="All sales channels"
          icon={ShoppingCart}
          tone="default"
          isLoading={isLoading}
        />
        <StatCard
          title="Total Products"
          value={formatNumber(kpis.totalProducts || 0)}
          subtitle="Active catalog SKUs"
          icon={Package}
          tone="default"
          isLoading={isLoading}
        />
        <StatCard
          title="Total Customers"
          value={formatNumber(kpis.totalCustomers || 0)}
          subtitle="Active accounts"
          icon={Users}
          tone="default"
          isLoading={isLoading}
        />
        <StatCard
          title="Low Stock Items"
          value={formatNumber(kpis.lowStockItems || 0)}
          subtitle="At or below reorder"
          icon={AlertTriangle}
          tone={(kpis.lowStockItems || 0) > 0 ? 'danger' : 'success'}
          isLoading={isLoading}
        />
        <StatCard
          title="Pending Purchases"
          value={formatNumber(kpis.pendingPurchases || 0)}
          subtitle="Open POs awaiting receipt"
          icon={ClipboardList}
          tone={(kpis.pendingPurchases || 0) > 0 ? 'warning' : 'default'}
          isLoading={isLoading}
        />
      </div>

      {/* 4 Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ChartCard
          title="Sales Overview"
          description="Daily order volume and revenue"
          isLoading={isLoading}
          isError={isError}
          onRetry={refetch}
          isEmpty={salesSeries.length === 0}
          emptyTitle="No sales recorded in this period"
          emptyDescription="Completed and active orders will chart here automatically."
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={salesSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="orders" name="Orders" fill="#0f172a" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Revenue vs Expenses Trend"
          description="Daily revenue and approved expenses"
          isLoading={isLoading}
          isError={isError}
          onRetry={refetch}
          isEmpty={revenueTrends.length === 0}
          emptyTitle="No financial trend data yet"
          emptyDescription="Revenue and expense records will render a comparison trend here."
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={revenueTrends}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="revenueAmount"
                name="Revenue"
                stroke="#10b981"
                fill="#d1fae5"
              />
              <Area
                type="monotone"
                dataKey="expenseAmount"
                name="Expenses"
                stroke="#ef4444"
                fill="#fee2e2"
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Top-Selling Products"
          description="Top 5 products by revenue"
          isLoading={isLoading}
          isError={isError}
          onRetry={refetch}
          isEmpty={topProducts.length === 0}
          emptyTitle="No product sales yet"
          emptyDescription="Once orders are placed, top-performing SKUs will appear here."
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topProducts} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis
                type="category"
                dataKey="name"
                width={120}
                tick={{ fontSize: 11 }}
              />
              <Tooltip />
              <Bar
                dataKey="revenueAmount"
                name="Revenue"
                fill="#10b981"
                radius={[0, 4, 4, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Inventory Overview"
          description={`Total units on hand: ${formatNumber(charts.inventoryOverview?.totalUnits || 0)}`}
          isLoading={isLoading}
          isError={isError}
          onRetry={refetch}
          isEmpty={!hasInventoryData}
          emptyTitle="No inventory records yet"
          emptyDescription="Stock health across warehouses will appear once inventory is tracked."
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={inventoryBreakdown}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={55}
                outerRadius={85}
                paddingAngle={3}
              >
                {inventoryBreakdown.map((entry, idx) => (
                  <Cell
                    key={entry.name}
                    fill={PIE_COLORS[idx % PIE_COLORS.length]}
                  />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* 3 Operational Tables */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Recent Orders</CardTitle>
              <CardDescription>
                Latest orders across POS, direct, wholesale, and e-commerce
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={recentOrderColumns}
              data={tables.recentOrders || []}
              isLoading={isLoading}
              isError={isError}
              onRetry={refetch}
              emptyTitle="No orders recorded yet"
              emptyDescription="Orders created via POS or Sales will appear here."
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Low-Stock Products</CardTitle>
              <CardDescription>
                Items at or below configured reorder threshold
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={lowStockColumns}
              data={tables.lowStockProducts || []}
              isLoading={isLoading}
              isError={isError}
              onRetry={refetch}
              emptyTitle="No low-stock alerts"
              emptyDescription="All tracked inventory items are currently above reorder levels or inventory is empty."
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recent Stock Movements</CardTitle>
              <CardDescription>
                Latest auditable inventory ledger entries
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={movementColumns}
              data={tables.recentStockMovements || []}
              isLoading={isLoading}
              isError={isError}
              onRetry={refetch}
              emptyTitle="No stock movements yet"
              emptyDescription="Goods receipts, sales deductions, and stock adjustments will appear here."
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default HomePage;
