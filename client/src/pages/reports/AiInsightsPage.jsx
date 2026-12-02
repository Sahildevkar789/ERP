import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  BrainCircuit,
  Cpu,
  Info,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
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
import {
  fetchAiInsights,
  fetchInventoryForecast,
  fetchSalesForecast,
} from '@/services/aiService';
import { formatDateTime, formatPaise } from '@/utils/formatters';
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
import { Badge } from '@/components/common/Badge';
import { ChartCard } from '@/components/charts/ChartCard';
import { DataTable } from '@/components/tables/DataTable';
import { Alert } from '@/components/common/Alert';

export function AiInsightsPage() {
  const { user } = useAuth();
  const currency = user?.company?.currency || 'INR';
  const [horizon, setHorizon] = useState(30);

  const salesQuery = useQuery({
    queryKey: ['ai-sales-forecast', horizon],
    queryFn: () => fetchSalesForecast(horizon),
  });

  const inventoryQuery = useQuery({
    queryKey: ['ai-inventory-forecast'],
    queryFn: fetchInventoryForecast,
  });

  const insightsQuery = useQuery({
    queryKey: ['ai-insights'],
    queryFn: fetchAiInsights,
  });

  const salesData = salesQuery.data;
  const invData = inventoryQuery.data;
  const insightsData = insightsQuery.data;

  const salesChartPoints = [
    ...(salesData?.historical_series || []).slice(-14).map((d) => ({
      date: d.date,
      actualRevenue: d.revenue_paise / 100,
      predictedRevenue: null,
    })),
    ...(salesData?.forecast_series || []).map((f) => ({
      date: f.date,
      actualRevenue: null,
      predictedRevenue: f.predicted_revenue_paise / 100,
    })),
  ];

  const demandChartPoints = (invData?.items || [])
    .slice(0, 8)
    .map((item) => ({
      sku: item.sku,
      currentStock: item.current_stock,
      expected30d: item.expected_demand_30d,
    }));

  const reorderRows = (invData?.items || []).filter(
    (i) => i.suggested_reorder_qty > 0 || i.stockout_risk !== 'low'
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="AI Business Insights & Forecasting"
        description="Sales forecasting, inventory demand estimation, and product performance intelligence"
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={horizon === 7 ? 'primary' : 'outline'}
              onClick={() => setHorizon(7)}
            >
              7-Day Horizon
            </Button>
            <Button
              size="sm"
              variant={horizon === 30 ? 'primary' : 'outline'}
              onClick={() => setHorizon(30)}
            >
              30-Day Horizon
            </Button>
          </div>
        }
      />

      {/* Estimation Disclaimer & Model Metadata */}
      <Alert variant="success" title="Forecasting & Estimation Notice">
        <p className="text-xs">
          {salesData?.disclaimer ||
            'All AI forecasts and reorder recommendations are statistical/ML estimates based on historical company transactions and should be used as decision support.'}
        </p>
        {salesData && (
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-emerald-900">
            <span>
              <strong>Model:</strong> {salesData.model_used} (
              {salesData.model_version})
            </span>
            <span>
              <strong>Generated:</strong>{' '}
              {formatDateTime(salesData.prediction_timestamp)}
            </span>
            <span>
              <strong>History:</strong> {salesData.history_days} day(s)
            </span>
            {salesData.fallbackUsed && (
              <Badge variant="warning">Backend Baseline Fallback Active</Badge>
            )}
            {salesData.insufficient_data && (
              <Badge variant="warning">
                Insufficient Historical Data (&lt;14 days) — Baseline Estimate
              </Badge>
            )}
          </div>
        )}
      </Alert>

      {/* Forecast KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Predicted Sales (Next 7 Days)"
          value={formatPaise(salesData?.forecast_7d_total_paise || 0, currency)}
          subtitle="Estimated revenue"
          icon={TrendingUp}
          tone="success"
          isLoading={salesQuery.isLoading}
        />
        <StatCard
          title="Predicted Sales (Next 30 Days)"
          value={formatPaise(salesData?.forecast_30d_total_paise || 0, currency)}
          subtitle="Estimated revenue"
          icon={BrainCircuit}
          isLoading={salesQuery.isLoading}
        />
        <StatCard
          title="Products Needing Attention"
          value={String(reorderRows.length)}
          subtitle="Reorder or stockout risk"
          icon={AlertTriangle}
          tone={reorderRows.length > 0 ? 'danger' : 'success'}
          isLoading={inventoryQuery.isLoading}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ChartCard
          title="Sales Forecast Chart"
          description={`Historical daily sales vs next ${horizon} days predicted`}
          isLoading={salesQuery.isLoading}
          isError={salesQuery.isError}
          onRetry={salesQuery.refetch}
          isEmpty={salesChartPoints.length === 0}
          emptyTitle="Insufficient sales history"
          emptyDescription="Complete sales orders to generate historical and forecasted revenue curves."
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={salesChartPoints}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="actualRevenue"
                name="Actual Revenue"
                stroke="#0f172a"
                fill="#e2e8f0"
              />
              <Area
                type="monotone"
                dataKey="predictedRevenue"
                name="Predicted Estimate"
                stroke="#10b981"
                fill="#d1fae5"
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Inventory Demand vs Current Stock (30d)"
          description="Expected 30-day unit demand compared against current warehouse stock"
          isLoading={inventoryQuery.isLoading}
          isError={inventoryQuery.isError}
          onRetry={inventoryQuery.refetch}
          isEmpty={demandChartPoints.length === 0}
          emptyTitle="No inventory demand data yet"
          emptyDescription="Track products and record sales to estimate unit demand."
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={demandChartPoints}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="sku" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="currentStock" name="Current Stock" fill="#0f172a" />
              <Bar
                dataKey="expected30d"
                name="Est. 30d Demand"
                fill="#f59e0b"
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Model Comparison Table (when ML evaluation ran) */}
      {(salesData?.model_comparison || []).length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Cpu className="h-5 w-5 text-slate-700" />
              <div>
                <CardTitle>Time-Based Model Validation Comparison</CardTitle>
                <CardDescription>
                  Evaluated chronologically (earliest 80% train, latest 20%
                  validation — no random splitting)
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={[
                { key: 'model_name', header: 'Model' },
                {
                  key: 'mae_paise',
                  header: 'MAE',
                  align: 'right',
                  render: (r) => formatPaise(r.mae_paise, currency),
                },
                {
                  key: 'rmse_paise',
                  header: 'RMSE',
                  align: 'right',
                  render: (r) => formatPaise(r.rmse_paise, currency),
                },
                {
                  key: 'mape_percent',
                  header: 'MAPE %',
                  align: 'right',
                  render: (r) =>
                    r.mape_percent !== null && r.mape_percent !== undefined
                      ? `${r.mape_percent}%`
                      : '—',
                },
              ]}
              data={salesData.model_comparison}
              keyField="model_name"
            />
          </CardContent>
        </Card>
      )}

      {/* Reorder Suggestions Table */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Reorder Suggestions</CardTitle>
            <CardDescription>
              Estimated days remaining, supplier lead times, and suggested
              replenishment quantities
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={[
              {
                key: 'product_name',
                header: 'Product',
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900">
                      {r.product_name}
                    </p>
                    <p className="text-xs text-slate-500">SKU: {r.sku}</p>
                  </div>
                ),
              },
              { key: 'current_stock', header: 'Stock', align: 'right' },
              { key: 'expected_demand_30d', header: '30d Demand', align: 'right' },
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
                key: 'suggested_reorder_qty',
                header: 'Reorder Qty',
                align: 'right',
                render: (r) => (
                  <strong className="text-slate-900">
                    {r.suggested_reorder_qty}
                  </strong>
                ),
              },
              {
                key: 'suggested_reorder_date',
                header: 'Reorder By',
                render: (r) => r.suggested_reorder_date || '—',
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
            data={invData?.items || []}
            keyField="product_id"
            isLoading={inventoryQuery.isLoading}
            isError={inventoryQuery.isError}
            onRetry={inventoryQuery.refetch}
            emptyTitle="No products tracked for demand forecasting"
            emptyDescription="Add products and stock records to generate reorder suggestions."
          />
        </CardContent>
      </Card>

      {/* Automated Business Insights & Product Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle>Automated Business Insights</CardTitle>
            <CardDescription>
              Alerts derived from real inventory, category, and daily sales data
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {(insightsData?.insights || []).length === 0 ? (
              <p className="text-xs text-slate-500">
                No notable anomalies or alerts detected yet.
              </p>
            ) : (
              insightsData.insights.map((ins, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-xs"
                >
                  <Info className="h-4 w-4 shrink-0 text-slate-600 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900">{ins.title}</p>
                    <p className="text-slate-600 mt-0.5">{ins.description}</p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Product Demand Trends</CardTitle>
            <CardDescription>
              Comparing recent 14-day velocity vs previous 14 days
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <p className="font-semibold text-emerald-700 flex items-center gap-1 mb-1">
                <TrendingUp className="h-3.5 w-3.5" />
                Best Selling &amp; Rising Demand
              </p>
              {(insightsData?.best_selling_products || []).length === 0 ? (
                <p className="text-slate-500">No sales velocity recorded yet.</p>
              ) : (
                <div className="space-y-1">
                  {insightsData.best_selling_products.map((p) => (
                    <div
                      key={p.product_id}
                      className="flex justify-between border-b border-slate-100 py-1"
                    >
                      <span>
                        {p.product_name} ({p.sku})
                      </span>
                      <span className="font-semibold">
                        {p.total_units} units ·{' '}
                        {formatPaise(p.total_revenue_paise, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {(insightsData?.declining_demand_products || []).length > 0 && (
              <div>
                <p className="font-semibold text-red-600 flex items-center gap-1 mb-1">
                  <TrendingDown className="h-3.5 w-3.5" />
                  Declining Demand
                </p>
                {insightsData.declining_demand_products.map((p) => (
                  <div
                    key={p.product_id}
                    className="flex justify-between border-b border-slate-100 py-1"
                  >
                    <span>{p.product_name}</span>
                    <span className="text-red-600 font-semibold">
                      {p.trend_percent}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default AiInsightsPage;
