import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart2, Download, Edit2, Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  createCampaign,
  exportCampaignsCsv,
  fetchCampaigns,
  recordCampaignPerformance,
  triggerCsvDownload,
  updateCampaign,
} from '@/services/growthService';
import { getApiErrorMessage } from '@/services/api';
import { formatDate, formatPaise } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/common/Button';
import { Badge } from '@/components/common/Badge';
import { FilterSelect } from '@/components/common/FilterSelect';
import { SearchInput } from '@/components/common/SearchInput';
import { Modal } from '@/components/common/Modal';
import { Input } from '@/components/common/Input';
import { Card, CardContent } from '@/components/common/Card';

const CHANNELS = [
  'Instagram',
  'Facebook',
  'Google Ads',
  'Email',
  'WhatsApp',
  'Organic Search',
  'Referral',
  'Other',
];

const STATUSES = ['draft', 'scheduled', 'active', 'paused', 'completed', 'cancelled'];

export default function MarketingCampaignsPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const currency = user?.company?.currency || 'INR';

  const [channelFilter, setChannelFilter] = useState('');
  const [search, setSearch] = useState('');

  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState(null);
  const [campForm, setCampForm] = useState({
    name: '',
    objective: '',
    channel: 'Instagram',
    startDate: '',
    endDate: '',
    budgetInr: '1000',
    targetAudience: '',
    promotionDetails: '',
    utmCampaign: '',
    status: 'active',
  });

  const [metricsModalOpen, setMetricsModalOpen] = useState(false);
  const [metricsTarget, setMetricsTarget] = useState(null);
  const [metricsForm, setMetricsForm] = useState({
    impressions: '0',
    clicks: '0',
    websiteVisitors: '0',
    leads: '0',
    ordersCount: '0',
    attributedRevenueInr: '0',
    spendInr: '0',
    notes: '',
  });

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['growth-campaigns', channelFilter],
    queryFn: () =>
      fetchCampaigns({
        ...(channelFilter && { channel: channelFilter }),
      }),
  });

  const saveCampaignMutation = useMutation({
    mutationFn: (payload) =>
      editingCampaign
        ? updateCampaign(editingCampaign.id, payload)
        : createCampaign(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['growth-campaigns'] });
      queryClient.invalidateQueries({ queryKey: ['growth-overview'] });
      setCampaignModalOpen(false);
      setEditingCampaign(null);
      addToast('Marketing campaign saved', 'success');
    },
    onError: (err) => addToast(getApiErrorMessage(err, 'Save failed'), 'error'),
  });

  const saveMetricsMutation = useMutation({
    mutationFn: ({ id, payload }) => recordCampaignPerformance(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['growth-campaigns'] });
      queryClient.invalidateQueries({ queryKey: ['growth-campaign-perf'] });
      queryClient.invalidateQueries({ queryKey: ['growth-overview'] });
      setMetricsModalOpen(false);
      setMetricsTarget(null);
      addToast('Campaign performance metrics recorded', 'success');
    },
    onError: (err) => addToast(getApiErrorMessage(err, 'Recording failed'), 'error'),
  });

  const openCreateCampaign = () => {
    setEditingCampaign(null);
    const today = new Date().toISOString().slice(0, 10);
    setCampForm({
      name: '',
      objective: 'Drive retail & online sales',
      channel: 'Instagram',
      startDate: today,
      endDate: today,
      budgetInr: '5000',
      targetAudience: '',
      promotionDetails: '',
      utmCampaign: '',
      status: 'active',
    });
    setCampaignModalOpen(true);
  };

  const openEditCampaign = (c) => {
    setEditingCampaign(c);
    setCampForm({
      name: c.name,
      objective: c.objective,
      channel: c.channel,
      startDate: new Date(c.startDate).toISOString().slice(0, 10),
      endDate: new Date(c.endDate).toISOString().slice(0, 10),
      budgetInr: String((c.budgetPaise || 0) / 100),
      targetAudience: c.targetAudience || '',
      promotionDetails: c.promotionDetails || '',
      utmCampaign: c.utmCampaign,
      status: c.status,
    });
    setCampaignModalOpen(true);
  };

  const openMetricsModal = (c) => {
    setMetricsTarget(c);
    setMetricsForm({
      impressions: '0',
      clicks: '0',
      websiteVisitors: '0',
      leads: '0',
      ordersCount: '0',
      attributedRevenueInr: '0',
      spendInr: '0',
      notes: '',
    });
    setMetricsModalOpen(true);
  };

  const handleSaveCampaign = (e) => {
    e.preventDefault();
    saveCampaignMutation.mutate({
      name: campForm.name,
      objective: campForm.objective,
      channel: campForm.channel,
      startDate: campForm.startDate,
      endDate: campForm.endDate,
      budgetPaise: Math.max(0, Math.round(Number(campForm.budgetInr || 0) * 100)),
      targetAudience: campForm.targetAudience,
      promotionDetails: campForm.promotionDetails,
      utmCampaign: campForm.utmCampaign,
      status: campForm.status,
    });
  };

  const handleSaveMetrics = (e) => {
    e.preventDefault();
    if (!metricsTarget) return;
    saveMetricsMutation.mutate({
      id: metricsTarget.id,
      payload: {
        impressions: Math.max(0, Math.round(Number(metricsForm.impressions || 0))),
        clicks: Math.max(0, Math.round(Number(metricsForm.clicks || 0))),
        websiteVisitors: Math.max(0, Math.round(Number(metricsForm.websiteVisitors || 0))),
        leads: Math.max(0, Math.round(Number(metricsForm.leads || 0))),
        ordersCount: Math.max(0, Math.round(Number(metricsForm.ordersCount || 0))),
        attributedRevenuePaise: Math.max(
          0,
          Math.round(Number(metricsForm.attributedRevenueInr || 0) * 100)
        ),
        spendPaise: Math.max(0, Math.round(Number(metricsForm.spendInr || 0) * 100)),
        notes: metricsForm.notes,
      },
    });
  };

  const handleExport = async () => {
    try {
      const blob = await exportCampaignsCsv({
        ...(channelFilter && { channel: channelFilter }),
      });
      triggerCsvDownload(blob, 'retailflow-marketing-campaigns.csv');
      addToast('Campaigns CSV downloaded', 'success');
    } catch (err) {
      addToast(getApiErrorMessage(err, 'Export failed'), 'error');
    }
  };

  const filtered = (data?.campaigns || []).filter((c) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.utmCampaign.toLowerCase().includes(q) ||
      c.channel.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Marketing Campaigns"
        description="Manage omnichannel campaigns, UTM tracking slugs, budgets in INR/paise, and manual channel performance snapshots"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search campaign or UTM..."
            />
            <FilterSelect
              label="Channel"
              value={channelFilter}
              onChange={setChannelFilter}
              options={[
                { value: '', label: 'All channels' },
                ...CHANNELS.map((ch) => ({ value: ch, label: ch })),
              ]}
            />
            <Button size="sm" variant="outline" onClick={handleExport}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" onClick={openCreateCampaign}>
              <Plus className="h-3.5 w-3.5" /> Create Campaign
            </Button>
          </div>
        }
      />

      <Card>
        <CardContent className="p-0">
          <DataTable
            keyField="id"
            isLoading={isLoading}
            isError={isError}
            errorMessage={getApiErrorMessage(error)}
            onRetry={refetch}
            data={filtered}
            emptyTitle="No marketing campaigns yet"
            emptyDescription="Create a campaign with a unique UTM tag to track manual channel metrics and attributed ERP orders."
            columns={[
              {
                key: 'name',
                header: 'Campaign',
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900">{r.name}</p>
                    <p className="text-xs text-slate-500">
                      {r.channel} · <code>utm_campaign={r.utmCampaign}</code>
                    </p>
                  </div>
                ),
              },
              {
                key: 'startDate',
                header: 'Schedule',
                render: (r) => `${formatDate(r.startDate)} – ${formatDate(r.endDate)}`,
              },
              {
                key: 'budgetPaise',
                header: 'Budget / Spend',
                align: 'right',
                render: (r) => (
                  <div>
                    <p>{formatPaise(r.budgetPaise, currency)}</p>
                    <p className="text-xs text-slate-500">
                      Spent {formatPaise(r.metrics?.spendPaise || 0, currency)}
                    </p>
                  </div>
                ),
              },
              {
                key: 'ordersCount',
                header: 'Orders & Attrib. Rev',
                align: 'right',
                render: (r) => (
                  <div>
                    <p className="font-medium">{r.metrics?.ordersCount || 0} orders</p>
                    <p className="text-xs text-emerald-700">
                      {formatPaise(r.metrics?.attributedRevenuePaise || 0, currency)}
                    </p>
                  </div>
                ),
              },
              {
                key: 'roas',
                header: 'ROAS',
                align: 'right',
                render: (r) =>
                  r.metrics?.roas !== null && r.metrics?.roas !== undefined
                    ? `${r.metrics.roas}x`
                    : '—',
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => (
                  <Badge variant={r.status === 'active' ? 'success' : 'default'}>
                    {r.status}
                  </Badge>
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (r) => (
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => openMetricsModal(r)}>
                      <BarChart2 className="h-3.5 w-3.5" /> Log Metrics
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openEditCampaign(r)}>
                      <Edit2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        </CardContent>
      </Card>

      <Modal
        open={campaignModalOpen}
        onClose={() => setCampaignModalOpen(false)}
        title={editingCampaign ? 'Edit Marketing Campaign' : 'Create Marketing Campaign'}
      >
        <form onSubmit={handleSaveCampaign} className="space-y-3">
          <Input
            label="Campaign Name"
            required
            value={campForm.name}
            onChange={(e) => setCampForm({ ...campForm, name: e.target.value })}
          />
          <Input
            label="Objective"
            required
            value={campForm.objective}
            onChange={(e) => setCampForm({ ...campForm, objective: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Channel</label>
              <select
                value={campForm.channel}
                onChange={(e) => setCampForm({ ...campForm, channel: e.target.value })}
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
              >
                {CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={campForm.status}
                onChange={(e) => setCampForm({ ...campForm, status: e.target.value })}
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
              >
                {STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Start Date"
              type="date"
              required
              value={campForm.startDate}
              onChange={(e) => setCampForm({ ...campForm, startDate: e.target.value })}
            />
            <Input
              label="End Date"
              type="date"
              required
              value={campForm.endDate}
              onChange={(e) => setCampForm({ ...campForm, endDate: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Budget (INR)"
              type="number"
              min="0"
              step="0.01"
              required
              value={campForm.budgetInr}
              onChange={(e) => setCampForm({ ...campForm, budgetInr: e.target.value })}
            />
            <Input
              label="UTM Campaign ID"
              placeholder="winter_sale_2026"
              required
              value={campForm.utmCampaign}
              onChange={(e) => setCampForm({ ...campForm, utmCampaign: e.target.value })}
            />
          </div>
          <Input
            label="Target Audience"
            value={campForm.targetAudience}
            onChange={(e) => setCampForm({ ...campForm, targetAudience: e.target.value })}
          />
          <Input
            label="Promotion Details"
            value={campForm.promotionDetails}
            onChange={(e) => setCampForm({ ...campForm, promotionDetails: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCampaignModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveCampaignMutation.isPending}>
              {saveCampaignMutation.isPending ? 'Saving...' : 'Save Campaign'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={metricsModalOpen}
        onClose={() => setMetricsModalOpen(false)}
        title={`Log Manual Performance — ${metricsTarget?.name || ''}`}
        description="Manually record ad impressions, clicks, spend, and channel-reported conversions"
      >
        <form onSubmit={handleSaveMetrics} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Impressions"
              type="number"
              min="0"
              value={metricsForm.impressions}
              onChange={(e) => setMetricsForm({ ...metricsForm, impressions: e.target.value })}
            />
            <Input
              label="Clicks"
              type="number"
              min="0"
              value={metricsForm.clicks}
              onChange={(e) => setMetricsForm({ ...metricsForm, clicks: e.target.value })}
            />
            <Input
              label="Website Visitors"
              type="number"
              min="0"
              value={metricsForm.websiteVisitors}
              onChange={(e) =>
                setMetricsForm({ ...metricsForm, websiteVisitors: e.target.value })
              }
            />
            <Input
              label="Leads"
              type="number"
              min="0"
              value={metricsForm.leads}
              onChange={(e) => setMetricsForm({ ...metricsForm, leads: e.target.value })}
            />
            <Input
              label="Orders (Manual)"
              type="number"
              min="0"
              value={metricsForm.ordersCount}
              onChange={(e) => setMetricsForm({ ...metricsForm, ordersCount: e.target.value })}
            />
            <Input
              label="Attributed Revenue (INR)"
              type="number"
              min="0"
              step="0.01"
              value={metricsForm.attributedRevenueInr}
              onChange={(e) =>
                setMetricsForm({ ...metricsForm, attributedRevenueInr: e.target.value })
              }
            />
          </div>
          <Input
            label="Ad Spend (INR)"
            type="number"
            min="0"
            step="0.01"
            value={metricsForm.spendInr}
            onChange={(e) => setMetricsForm({ ...metricsForm, spendInr: e.target.value })}
          />
          <Input
            label="Notes"
            value={metricsForm.notes}
            onChange={(e) => setMetricsForm({ ...metricsForm, notes: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setMetricsModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMetricsMutation.isPending}>
              {saveMetricsMutation.isPending ? 'Recording...' : 'Save Snapshot'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
