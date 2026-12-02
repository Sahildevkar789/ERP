import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  CalendarClock,
  IndianRupee,
  Megaphone,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  UserPlus,
  Users,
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
import { fetchGrowthOverview } from '@/services/growthService';
import { fetchCategories } from '@/services/categoryService';
import { getApiErrorMessage } from '@/services/api';
import { formatNumber, formatPaise } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { ChartCard } from '@/components/charts/ChartCard';
import { DataTable } from '@/components/tables/DataTable';
import { Badge } from '@/components/common/Badge';
import { ErrorState } from '@/components/common/ErrorState';
import { Alert } from '@/components/common/Alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/common/Card';
import { GrowthFilterBar } from './GrowthFilterBar';

export default function GrowthOverviewPage() {
  const { user } = useAuth();
  const currency = user?.company?.currency || 'INR';

  const [range, setRange] = useState('30d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [categoryId, setCategoryId] = useState('');

  const { data: catData } = useQuery({
    queryKey: ['growth-categories'],
    queryFn: () => fetchCategories({ limit: 100 }),
  });

  const queryParams = {
    range,
    ...(range === 'custom' && from && { from }),
    ...(range === 'custom' && to && { to }),
    ...(categoryId && { categoryId }),
  };

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['growth-overview', queryParams],
    queryFn: () => fetchGrowthOverview(queryParams),
  });

  const kpis = data?.sales?.kpis || {};
  const mkt = data?.marketingSummary || {};
  const categorySeries = (data?.sales?.salesByCategory || []).map((c) => ({
    ...c,
    revenueInr: Math.round(c.revenuePaise / 100),
  }));
  const warehouseSeries = (data?.sales?.salesByWarehouse || []).map((w) => ({
    ...w,
    revenueInr: Math.round(w.revenuePaise / 100),
  }));

  const growthLabel =
    kpis.revenueGrowthPercent !== null && kpis.revenueGrowthPercent !== undefined
      ? `${kpis.revenueGrowthPercent >= 0 ? '+' : ''}${kpis.revenueGrowthPercent}%`
      : 'N/A';

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Growth Intelligence Overview"
        description="Unified sales performance, customer retention, marketing ROAS, and AI growth signals from verified ERP records"
        actions={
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
            onRefresh={refetch}
            isFetching={isFetching}
          />
        }
      />

      {isError && (
        <ErrorState
          title="Unable to load Growth Intelligence overview"
          message={getApiErrorMessage(error)}
          onRetry={refetch}
        />
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          title="Total Valid Sales"
          value={formatPaise(kpis.totalSalesPaise || 0, currency)}
          subtitle="Excludes cancelled, refunded & test orders"
          icon={IndianRupee}
          tone="success"
          isLoading={isLoading}
        />
        <StatCard
          title="Collected Revenue"
          value={formatPaise(kpis.totalRevenuePaise || 0, currency)}
          subtitle={`Revenue growth: ${growthLabel} vs prior period`}
          icon={TrendingUp}
          tone="success"
          isLoading={isLoading}
        />
        <StatCard
          title="Orders & Avg Order Value"
          value={`${formatNumber(kpis.orderCount || 0)} · ${formatPaise(kpis.averageOrderValuePaise || 0, currency)}`}
          subtitle="Valid order count & AOV"
          icon={ShoppingCart}
          isLoading={isLoading}
        />
        <StatCard
          title="New vs Returning Customers"
          value={`${formatNumber(kpis.newCustomers || 0)} / ${formatNumber(kpis.returningCustomers || 0)}`}
          subtitle="First-time vs repeat buyers in period"
          icon={Users}
          isLoading={isLoading}
        />
        <StatCard
          title="Marketing ROAS"
          value={mkt.roas !== null && mkt.roas !== undefined ? `${mkt.roas}x` : 'N/A'}
          subtitle={`Spend ${formatPaise(mkt.totalSpendPaise || 0, currency)} · Attributed ${formatPaise(mkt.totalAttributedRevenuePaise || 0, currency)}`}
          icon={Megaphone}
          tone="warning"
          isLoading={isLoading}
        />
        <StatCard
          title="AI Actions & Upcoming Seasons"
          value={`${data?.recommendationsCount || 0} recs · ${data?.upcomingEventsCount || 0} events`}
          subtitle="Grounded in inventory, sales & calendar"
          icon={Sparkles}
          tone="default"
          isLoading={isLoading}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard
          title="Sales by Category"
          description="Valid revenue split by product category"
          isLoading={isLoading}
          isEmpty={categorySeries.length === 0}
          emptyTitle="No category sales in this period"
        >
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={categorySeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="categoryName" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip formatter={(val) => [`₹${val}`, 'Sales']} />
              <Bar dataKey="revenueInr" fill="#0f172a" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Sales by Warehouse"
          description="Branch/hub valid sales distribution"
          isLoading={isLoading}
          isEmpty={warehouseSeries.length === 0}
          emptyTitle="No warehouse sales in this period"
        >
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={warehouseSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="warehouseName" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip formatter={(val) => [`₹${val}`, 'Sales']} />
              <Bar dataKey="revenueInr" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Top Performing Products</CardTitle>
            <CardDescription>Ranked by verified non-cancelled revenue</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              keyField="productId"
              isLoading={isLoading}
              data={(data?.sales?.salesByProduct || []).slice(0, 8)}
              emptyTitle="No product sales recorded"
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
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Top AI Recommendations</CardTitle>
              <CardDescription>Evidence-backed insights & actions</CardDescription>
            </div>
            <Link
              to="/growth/recommendations"
              className="text-xs font-medium text-emerald-700 hover:underline inline-flex items-center gap-1"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {(data?.topRecommendations || []).length === 0 ? (
              <Alert variant="info" title="No active alerts">
                Record more sales, inventory movements, or campaign snapshots to unlock evidence-backed recommendations.
              </Alert>
            ) : (
              data.topRecommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      variant={
                        rec.severity === 'critical'
                          ? 'danger'
                          : rec.severity === 'warning'
                            ? 'warning'
                            : 'info'
                      }
                    >
                      {rec.category}
                    </Badge>
                    <span className="text-[11px] text-slate-500">{rec.relevantPeriod}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{rec.title}</p>
                  <p className="text-xs text-slate-600">{rec.evidence}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {(data?.upcomingOpportunities || []).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-emerald-600" />
              Upcoming Seasonal & Festival Windows (Next 60 Days)
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            {data.upcomingOpportunities.map((ev) => (
              <div
                key={ev.id}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white"
              >
                <p className="font-semibold text-slate-900">{ev.name}</p>
                <p className="text-slate-500">
                  Tag: {ev.seasonTag} · Lift est. {ev.expectedLiftPercent}%
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
