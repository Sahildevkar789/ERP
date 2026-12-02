import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { IndianRupee, MousePointerClick, Percent, TrendingUp } from 'lucide-react';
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
import { useAuth } from '@/hooks/useAuth';
import { fetchCampaignPerformance, fetchCampaigns } from '@/services/growthService';
import { getApiErrorMessage } from '@/services/api';
import { formatDate, formatPaise } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { ChartCard } from '@/components/charts/ChartCard';
import { DataTable } from '@/components/tables/DataTable';
import { Alert } from '@/components/common/Alert';
import { FilterSelect } from '@/components/common/FilterSelect';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/common/Card';

export default function CampaignPerformancePage() {
  const { user } = useAuth();
  const currency = user?.company?.currency || 'INR';
  const [selectedCampaignId, setSelectedCampaignId] = useState('');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['growth-campaigns'],
    queryFn: () => fetchCampaigns(),
  });

  const campaigns = data?.campaigns || [];
  const activeCampaignId = selectedCampaignId || campaigns[0]?.id || '';

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['growth-campaign-perf', activeCampaignId],
    queryFn: () => fetchCampaignPerformance(activeCampaignId),
    enabled: Boolean(activeCampaignId),
  });

  const summary = data?.summary || {};
  const comparisonData = campaigns.map((c) => ({
    name: c.name.slice(0, 18),
    spendInr: Number(((c.metrics?.spendPaise || 0) / 100).toFixed(2)),
    revenueInr: Number(((c.metrics?.attributedRevenuePaise || 0) / 100).toFixed(2)),
  }));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Campaign Performance & ROAS Analytics"
        description="CTR, conversion rate, CPC, CPA, and ROAS computed strictly from valid non-refunded revenue and manual/UTM inputs"
        actions={
          campaigns.length > 0 && (
            <FilterSelect
              label="Inspect Campaign"
              value={activeCampaignId}
              onChange={setSelectedCampaignId}
              options={campaigns.map((c) => ({ value: c.id, label: c.name }))}
            />
          )
        }
      />

      {isError && (
        <ErrorState
          title="Unable to load campaign performance"
          message={getApiErrorMessage(error)}
          onRetry={refetch}
        />
      )}

      <Alert variant="info" title="Attribution & Revenue Accounting Rules">
        {data?.attributionDisclaimer ||
          'Attribution combines manually entered snapshots and valid non-cancelled, non-refunded, non-test ERP orders tagged via utm_campaign. Zero denominators safely display N/A (—).'}
      </Alert>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Portfolio CTR"
          value={
            summary.ctrPercent !== null && summary.ctrPercent !== undefined
              ? `${summary.ctrPercent}%`
              : '—'
          }
          subtitle={`${summary.totalClicks || 0} clicks / ${summary.totalImpressions || 0} impr.`}
          icon={MousePointerClick}
          isLoading={isLoading}
        />
        <StatCard
          title="Conversion Rate"
          value={
            summary.conversionRatePercent !== null &&
            summary.conversionRatePercent !== undefined
              ? `${summary.conversionRatePercent}%`
              : '—'
          }
          subtitle={`${summary.totalConversions || 0} valid conversions`}
          icon={Percent}
          isLoading={isLoading}
        />
        <StatCard
          title="Avg CPC / CPA"
          value={`${summary.cpcPaise !== null && summary.cpcPaise !== undefined ? formatPaise(summary.cpcPaise, currency) : '—'} / ${summary.cpaPaise !== null && summary.cpaPaise !== undefined ? formatPaise(summary.cpaPaise, currency) : '—'}`}
          subtitle="Cost per click & acquisition"
          icon={IndianRupee}
          isLoading={isLoading}
        />
        <StatCard
          title="Blended ROAS"
          value={
            summary.roas !== null && summary.roas !== undefined ? `${summary.roas}x` : '—'
          }
          subtitle={`Spend ${formatPaise(summary.totalSpendPaise || 0, currency)}`}
          icon={TrendingUp}
          tone="success"
          isLoading={isLoading}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard
          title="Campaign Spend vs Attributed Revenue"
          description="Side-by-side ROI comparison across active & historical campaigns"
          isLoading={isLoading}
          isEmpty={comparisonData.length === 0}
          emptyTitle="No campaign data to compare"
        >
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={comparisonData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="spendInr" name="Ad Spend (INR)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              <Bar dataKey="revenueInr" name="Attributed Rev (INR)" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <Card>
          <CardHeader>
            <CardTitle>Channel Performance Table</CardTitle>
            <CardDescription>Aggregated metrics grouped by marketing channel</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              keyField="channel"
              isLoading={isLoading}
              data={data?.channelPerformance || []}
              emptyTitle="No channels recorded"
              columns={[
                { key: 'channel', header: 'Channel' },
                { key: 'clicks', header: 'Clicks', align: 'right' },
                { key: 'ordersCount', header: 'Conv.', align: 'right' },
                {
                  key: 'ctrPercent',
                  header: 'CTR',
                  align: 'right',
                  render: (r) => (r.ctrPercent !== null ? `${r.ctrPercent}%` : '—'),
                },
                {
                  key: 'roas',
                  header: 'ROAS',
                  align: 'right',
                  render: (r) => (r.roas !== null ? `${r.roas}x` : '—'),
                },
              ]}
            />
          </CardContent>
        </Card>
      </div>

      {activeCampaignId && (
        <Card>
          <CardHeader>
            <CardTitle>
              UTM-Attributed Valid Orders — {detail?.campaign?.name || 'Selected Campaign'}
            </CardTitle>
            <CardDescription>
              Excludes test payments, cancelled orders, and refunded orders
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              keyField="orderId"
              isLoading={detailLoading}
              data={detail?.attributedOrders || []}
              emptyTitle="No UTM-tagged orders linked to this campaign yet"
              emptyDescription="Pass utmCampaign matching the campaign slug on POS or sales orders to attribute revenue automatically."
              columns={[
                { key: 'orderNumber', header: 'Order #' },
                { key: 'orderDate', header: 'Date', render: (r) => formatDate(r.orderDate) },
                { key: 'utmSource', header: 'UTM Source', render: (r) => r.utmSource || '—' },
                { key: 'paymentStatus', header: 'Payment Status' },
                {
                  key: 'grandTotalPaise',
                  header: 'Order Total',
                  align: 'right',
                  render: (r) => formatPaise(r.grandTotalPaise, currency),
                },
              ]}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
