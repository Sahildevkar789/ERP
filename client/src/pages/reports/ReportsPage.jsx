import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Boxes,
  IndianRupee,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/hooks/useAuth';
import {
  fetchExpensesReport,
  fetchInventoryReport,
  fetchProfitReport,
  fetchPurchasesReport,
  fetchSalesReport,
} from '@/services/reportService';
import { formatNumber, formatPaise } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { FilterSelect } from '@/components/common/FilterSelect';
import { ChartCard } from '@/components/charts/ChartCard';
import { DataTable } from '@/components/tables/DataTable';
import { Alert } from '@/components/common/Alert';

const GRANULARITY_OPTIONS = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual' },
];

const REPORT_TABS = [
  { id: 'sales', label: 'Sales & Customers' },
  { id: 'profit', label: 'Profit Estimate' },
  { id: 'inventory', label: 'Inventory Valuation' },
  { id: 'purchases', label: 'Purchases & Suppliers' },
  { id: 'expenses', label: 'Expenses' },
];

export function ReportsPage() {
  const { user } = useAuth();
  const currency = user?.company?.currency || 'INR';

  const [tab, setTab] = useState('sales');
  const [granularity, setGranularity] = useState('daily');
  const [startDate, setStartDate] = useState(
    new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));

  const dateParams = {
    startDate: `${startDate}T00:00:00.000Z`,
    endDate: `${endDate}T23:59:59.999Z`,
  };

  const salesQuery = useQuery({
    queryKey: ['report-sales', { ...dateParams, granularity }],
    queryFn: () => fetchSalesReport({ ...dateParams, granularity }),
    enabled: tab === 'sales',
  });

  const profitQuery = useQuery({
    queryKey: ['report-profit', dateParams],
    queryFn: () => fetchProfitReport(dateParams),
    enabled: tab === 'profit',
  });

  const inventoryQuery = useQuery({
    queryKey: ['report-inventory'],
    queryFn: fetchInventoryReport,
    enabled: tab === 'inventory',
  });

  const purchasesQuery = useQuery({
    queryKey: ['report-purchases', dateParams],
    queryFn: () => fetchPurchasesReport(dateParams),
    enabled: tab === 'purchases',
  });

  const expensesQuery = useQuery({
    queryKey: ['report-expenses', dateParams],
    queryFn: () => fetchExpensesReport(dateParams),
    enabled: tab === 'expenses',
  });

  const salesChartData = (salesQuery.data?.series || []).map((s) => ({
    period: s.period,
    revenue: s.revenuePaise / 100,
    orders: s.orders,
  }));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Reports & Business Analytics"
        description="Live database calculations across sales, inventory valuation, procurement, expenses, and profit estimates"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
              aria-label="Start date"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
              aria-label="End date"
            />
            {tab === 'sales' && (
              <FilterSelect
                value={granularity}
                onChange={setGranularity}
                options={GRANULARITY_OPTIONS}
              />
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        {REPORT_TABS.map((item) => (
          <Button
            key={item.id}
            size="sm"
            variant={tab === item.id ? 'primary' : 'outline'}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {tab === 'sales' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <StatCard
              title="Valid Sales Revenue"
              value={formatPaise(
                salesQuery.data?.summary?.totalRevenuePaise || 0,
                currency
              )}
              icon={IndianRupee}
              tone="success"
              isLoading={salesQuery.isLoading}
            />
            <StatCard
              title="Valid Orders"
              value={formatNumber(salesQuery.data?.summary?.orderCount || 0)}
              icon={BarChart3}
              isLoading={salesQuery.isLoading}
            />
            <StatCard
              title="Avg Order Value"
              value={formatPaise(
                salesQuery.data?.summary?.averageOrderValuePaise || 0,
                currency
              )}
              icon={TrendingUp}
              isLoading={salesQuery.isLoading}
            />
            <StatCard
              title="Discounts Given"
              value={formatPaise(
                salesQuery.data?.summary?.totalDiscountsPaise || 0,
                currency
              )}
              icon={Wallet}
              isLoading={salesQuery.isLoading}
            />
          </div>

          <ChartCard
            title={`Sales Trend (${granularity})`}
            description={`Timezone: ${salesQuery.data?.timezone || user?.company?.timezone}`}
            isLoading={salesQuery.isLoading}
            isError={salesQuery.isError}
            onRetry={salesQuery.refetch}
            isEmpty={salesChartData.length === 0}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salesChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar
                  dataKey="revenue"
                  name="Revenue"
                  fill="#10b981"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card>
              <CardHeader>
                <CardTitle>Product Performance</CardTitle>
                <CardDescription>Top products by sales revenue</CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={[
                    { key: 'productName', header: 'Product' },
                    { key: 'sku', header: 'SKU' },
                    { key: 'unitsSold', header: 'Units', align: 'right' },
                    {
                      key: 'revenuePaise',
                      header: 'Revenue',
                      align: 'right',
                      render: (r) => formatPaise(r.revenuePaise, currency),
                    },
                  ]}
                  data={salesQuery.data?.productPerformance || []}
                  keyField="productId"
                  isLoading={salesQuery.isLoading}
                  emptyTitle="No product sales in selected range"
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Customer Report</CardTitle>
                <CardDescription>Top buyers in selected period</CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={[
                    { key: 'customerName', header: 'Customer' },
                    { key: 'orderCount', header: 'Orders', align: 'right' },
                    {
                      key: 'totalBilledPaise',
                      header: 'Billed',
                      align: 'right',
                      render: (r) => formatPaise(r.totalBilledPaise, currency),
                    },
                  ]}
                  data={salesQuery.data?.customerReport || []}
                  keyField="customerId"
                  isLoading={salesQuery.isLoading}
                  emptyTitle="No customer sales in selected range"
                />
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {tab === 'profit' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <StatCard
              title="Net Sales (Ex-Tax)"
              value={formatPaise(
                profitQuery.data?.summary?.netSalesExTaxPaise || 0,
                currency
              )}
              icon={IndianRupee}
              isLoading={profitQuery.isLoading}
            />
            <StatCard
              title="Estimated COGS"
              value={formatPaise(
                profitQuery.data?.summary?.cogsPaise || 0,
                currency
              )}
              icon={Boxes}
              isLoading={profitQuery.isLoading}
            />
            <StatCard
              title="Gross Margin Estimate"
              value={`${formatPaise(profitQuery.data?.summary?.grossProfitEstimatePaise || 0, currency)} (${profitQuery.data?.summary?.grossMarginPercent || 0}%)`}
              icon={TrendingUp}
              tone="success"
              isLoading={profitQuery.isLoading}
            />
            <StatCard
              title="Operating Profit Est."
              value={formatPaise(
                profitQuery.data?.summary?.operatingProfitEstimatePaise || 0,
                currency
              )}
              icon={Wallet}
              tone={
                (profitQuery.data?.summary?.operatingProfitEstimatePaise || 0) >=
                0
                  ? 'success'
                  : 'danger'
              }
              isLoading={profitQuery.isLoading}
            />
          </div>

          {profitQuery.data?.methodology && (
            <Alert variant="success" title="Calculation Methodology">
              <ul className="list-disc pl-4 space-y-1 text-xs mt-1">
                <li>{profitQuery.data.methodology.revenueBasis}</li>
                <li>{profitQuery.data.methodology.costBasis}</li>
                <li>{profitQuery.data.methodology.profitScope}</li>
              </ul>
            </Alert>
          )}
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard
              title="Total Stock Units"
              value={formatNumber(inventoryQuery.data?.summary?.totalUnits || 0)}
              icon={Boxes}
              isLoading={inventoryQuery.isLoading}
            />
            <StatCard
              title="Cost Valuation"
              value={formatPaise(
                inventoryQuery.data?.summary?.totalCostValuationPaise || 0,
                currency
              )}
              icon={IndianRupee}
              tone="success"
              isLoading={inventoryQuery.isLoading}
            />
            <StatCard
              title="Retail Valuation"
              value={formatPaise(
                inventoryQuery.data?.summary?.totalRetailValuationPaise || 0,
                currency
              )}
              icon={TrendingUp}
              isLoading={inventoryQuery.isLoading}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Warehouse Valuation Breakdown</CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable
                columns={[
                  { key: 'warehouseName', header: 'Warehouse' },
                  { key: 'warehouseCode', header: 'Code' },
                  { key: 'skuCount', header: 'SKUs', align: 'right' },
                  { key: 'totalUnits', header: 'Units', align: 'right' },
                  {
                    key: 'costValuationPaise',
                    header: 'Cost Valuation',
                    align: 'right',
                    render: (r) => formatPaise(r.costValuationPaise, currency),
                  },
                ]}
                data={inventoryQuery.data?.byWarehouse || []}
                keyField="warehouseId"
                isLoading={inventoryQuery.isLoading}
                emptyTitle="No inventory records yet"
              />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'purchases' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <StatCard
              title="Total Purchase Value"
              value={formatPaise(
                purchasesQuery.data?.summary?.totalPurchasePaise || 0,
                currency
              )}
              icon={ShoppingBag}
              isLoading={purchasesQuery.isLoading}
            />
            <StatCard
              title="Purchase Orders"
              value={formatNumber(purchasesQuery.data?.summary?.poCount || 0)}
              icon={BarChart3}
              isLoading={purchasesQuery.isLoading}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Supplier Spend Report</CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable
                columns={[
                  { key: 'supplierName', header: 'Supplier' },
                  { key: 'supplierCode', header: 'Code' },
                  { key: 'poCount', header: 'PO Count', align: 'right' },
                  {
                    key: 'totalSpendPaise',
                    header: 'Total Spend',
                    align: 'right',
                    render: (r) => formatPaise(r.totalSpendPaise, currency),
                  },
                ]}
                data={purchasesQuery.data?.supplierReport || []}
                keyField="supplierId"
                isLoading={purchasesQuery.isLoading}
                emptyTitle="No purchase orders in selected range"
              />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <StatCard
              title="Total Approved/Paid Expenses"
              value={formatPaise(
                expensesQuery.data?.summary?.totalExpensePaise || 0,
                currency
              )}
              icon={Wallet}
              tone="danger"
              isLoading={expensesQuery.isLoading}
            />
            <StatCard
              title="Expense Entries"
              value={formatNumber(
                expensesQuery.data?.summary?.expenseCount || 0
              )}
              icon={BarChart3}
              isLoading={expensesQuery.isLoading}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Expenses by Category</CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable
                columns={[
                  { key: 'category', header: 'Category' },
                  { key: 'count', header: 'Entries', align: 'right' },
                  {
                    key: 'totalPaise',
                    header: 'Total Amount',
                    align: 'right',
                    render: (r) => formatPaise(r.totalPaise, currency),
                  },
                ]}
                data={expensesQuery.data?.byCategory || []}
                keyField="category"
                isLoading={expensesQuery.isLoading}
                emptyTitle="No expenses in selected range"
              />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default ReportsPage;
