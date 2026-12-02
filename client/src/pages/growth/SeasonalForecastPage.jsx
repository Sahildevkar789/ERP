import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Edit2, Plus, Sparkles } from 'lucide-react';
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
  createBusinessEvent,
  fetchGrowthSalesForecast,
  fetchSeasonalAnalysis,
  updateBusinessEvent,
} from '@/services/growthService';
import { fetchCategories } from '@/services/categoryService';
import { getApiErrorMessage } from '@/services/api';
import { formatDate, formatPaise } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { ChartCard } from '@/components/charts/ChartCard';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/common/Button';
import { Badge } from '@/components/common/Badge';
import { Alert } from '@/components/common/Alert';
import { FilterSelect } from '@/components/common/FilterSelect';
import { Modal } from '@/components/common/Modal';
import { Input } from '@/components/common/Input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/common/Card';

const SEASON_TAGS = [
  'summer',
  'monsoon',
  'winter',
  'festive',
  'diwali',
  'holi',
  'eid',
  'christmas',
  'new_year',
  'regional',
  'other',
];

export default function SeasonalForecastPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const currency = user?.company?.currency || 'INR';

  const [horizon, setHorizon] = useState(30);
  const [categoryId, setCategoryId] = useState('');
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [formState, setFormState] = useState({
    name: '',
    eventType: 'festival',
    seasonTag: 'festive',
    startDate: '',
    endDate: '',
    expectedLiftPercent: '15',
    isRecurringAnnual: true,
    notes: '',
  });

  const { data: catData } = useQuery({
    queryKey: ['growth-categories'],
    queryFn: () => fetchCategories({ limit: 100 }),
  });

  const { data: forecast, isLoading: fcLoading } = useQuery({
    queryKey: ['growth-sales-forecast', horizon, categoryId],
    queryFn: () =>
      fetchGrowthSalesForecast({
        horizon,
        ...(categoryId && { categoryId }),
      }),
  });

  const { data: seasonal, isLoading: seasonLoading } = useQuery({
    queryKey: ['growth-seasonal-analysis'],
    queryFn: fetchSeasonalAnalysis,
  });

  const saveEventMutation = useMutation({
    mutationFn: (payload) =>
      editingEvent
        ? updateBusinessEvent(editingEvent.id, payload)
        : createBusinessEvent(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['growth-seasonal-analysis'] });
      queryClient.invalidateQueries({ queryKey: ['growth-sales-forecast'] });
      setEventModalOpen(false);
      setEditingEvent(null);
      addToast('Festival/event calendar updated', 'success');
    },
    onError: (err) => addToast(getApiErrorMessage(err, 'Save failed'), 'error'),
  });

  const openCreateModal = () => {
    setEditingEvent(null);
    const today = new Date().toISOString().slice(0, 10);
    setFormState({
      name: '',
      eventType: 'festival',
      seasonTag: 'festive',
      startDate: today,
      endDate: today,
      expectedLiftPercent: '15',
      isRecurringAnnual: true,
      notes: '',
    });
    setEventModalOpen(true);
  };

  const openEditModal = (ev) => {
    setEditingEvent(ev);
    setFormState({
      name: ev.name,
      eventType: ev.eventType || 'festival',
      seasonTag: ev.seasonTag || 'festive',
      startDate: new Date(ev.startDate).toISOString().slice(0, 10),
      endDate: new Date(ev.endDate).toISOString().slice(0, 10),
      expectedLiftPercent: String(ev.expectedLiftPercent ?? 0),
      isRecurringAnnual: Boolean(ev.isRecurringAnnual),
      notes: ev.notes || '',
    });
    setEventModalOpen(true);
  };

  const handleSaveEvent = (e) => {
    e.preventDefault();
    saveEventMutation.mutate({
      name: formState.name,
      eventType: formState.eventType,
      seasonTag: formState.seasonTag,
      startDate: formState.startDate,
      endDate: formState.endDate,
      expectedLiftPercent: Number(formState.expectedLiftPercent || 0),
      isRecurringAnnual: Boolean(formState.isRecurringAnnual),
      notes: formState.notes,
    });
  };

  const combinedSeries = [
    ...(forecast?.historical_series || []).map((h) => ({
      date: h.date,
      actualInr: Number((h.revenue_paise / 100).toFixed(2)),
    })),
    ...(forecast?.forecast_series || []).map((f) => ({
      date: f.date,
      forecastInr: Number((f.predicted_revenue_paise / 100).toFixed(2)),
      lowerInr: Number((f.lower_bound_paise / 100).toFixed(2)),
      upperInr: Number((f.upper_bound_paise / 100).toFixed(2)),
    })),
  ];

  const seasonChartData = (seasonal?.seasons || []).map((s) => ({
    ...s,
    revenueInr: Number((s.revenuePaise / 100).toFixed(2)),
  }));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Seasonal Analysis & AI Sales Forecasting"
        description="Chronological 7/30/90-day ML forecasts with time-based validation and company-specific festival seasonality"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {[7, 30, 90].map((days) => (
              <Button
                key={days}
                size="sm"
                variant={horizon === days ? 'primary' : 'outline'}
                onClick={() => setHorizon(days)}
              >
                {days} Days
              </Button>
            ))}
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
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-3.5 w-3.5" />
              Add Festival / Event
            </Button>
          </div>
        }
      />

      {forecast?.data_sufficiency_warning && (
        <Alert variant="warning" title="Data Sufficiency & Model Transparency">
          {forecast.data_sufficiency_warning}
        </Alert>
      )}

      {forecast?.disclaimer && (
        <Alert variant="info" title={`Model: ${forecast.model_used} (${forecast.model_version})`}>
          {forecast.disclaimer}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Predicted Sales (7 Days)"
          value={formatPaise(forecast?.forecast_7d_total_paise || 0, currency)}
          subtitle={`Generated ${formatDate(forecast?.prediction_timestamp)}`}
          icon={Sparkles}
          tone="success"
          isLoading={fcLoading}
        />
        <StatCard
          title="Predicted Sales (30 Days)"
          value={formatPaise(forecast?.forecast_30d_total_paise || 0, currency)}
          subtitle={`${forecast?.history_days || 0} day(s) history`}
          icon={Sparkles}
          isLoading={fcLoading}
        />
        <StatCard
          title="Predicted Sales (90 Days)"
          value={formatPaise(forecast?.forecast_90d_total_paise || 0, currency)}
          subtitle={`Annual seasonality: ${forecast?.annual_seasonality_enabled ? 'Enabled' : 'Pending 180d+ data'}`}
          icon={Calendar}
          isLoading={fcLoading}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard
          title={`Sales Forecast Trajectory (${horizon}-Day Horizon)`}
          description="Actual sales vs forecasted curve and prediction bounds"
          isLoading={fcLoading}
          isEmpty={combinedSeries.length === 0}
          emptyTitle="No sales history to plot"
        >
          <ResponsiveContainer width="100%" height={270}>
            <AreaChart data={combinedSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="actualInr"
                name="Actual (INR)"
                stroke="#0f172a"
                fill="#0f172a"
                fillOpacity={0.12}
              />
              <Area
                type="monotone"
                dataKey="upperInr"
                name="Upper Interval"
                stroke="#94a3b8"
                fill="#94a3b8"
                fillOpacity={0.08}
              />
              <Area
                type="monotone"
                dataKey="forecastInr"
                name="Forecast (INR)"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.18}
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Seasonal Company Revenue"
          description="Learned Summer, Monsoon, and Winter revenue breakdown"
          isLoading={seasonLoading}
          isEmpty={seasonChartData.length === 0}
        >
          <ResponsiveContainer width="100%" height={270}>
            <BarChart data={seasonChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v) => [`₹${v}`, 'Seasonal Revenue']} />
              <Bar dataKey="revenueInr" fill="#0f172a" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Chronological Validation Model Comparison</CardTitle>
          <CardDescription>
            Evaluated strictly on held-out chronological time windows (no random splitting)
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            keyField="model_name"
            isLoading={fcLoading}
            data={forecast?.model_comparison || []}
            emptyTitle="Insufficient history for ML validation (>= 14 days required)"
            emptyDescription="Baseline moving average is used honestly until 14+ days of daily history exist."
            columns={[
              {
                key: 'model_name',
                header: 'Model',
                render: (r) => (
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-900">{r.model_name}</span>
                    {r.model_name === forecast?.model_used && (
                      <Badge variant="success">Selected</Badge>
                    )}
                  </div>
                ),
              },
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
                key: 'wape_percent',
                header: 'WAPE %',
                align: 'right',
                render: (r) => (r.wape_percent !== null ? `${r.wape_percent}%` : '—'),
              },
              {
                key: 'mape_percent',
                header: 'MAPE %',
                align: 'right',
                render: (r) => (r.mape_percent !== null ? `${r.mape_percent}%` : '—'),
              },
            ]}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Editable Festival & Regional Event Calendar</CardTitle>
            <CardDescription>
              Customize Diwali, Holi, Eid, Christmas, New Year, Summer, Monsoon, Winter, and regional events for your store
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={openCreateModal}>
            <Plus className="h-3.5 w-3.5" /> Add Event
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            keyField="id"
            isLoading={seasonLoading}
            data={seasonal?.events || []}
            columns={[
              { key: 'name', header: 'Event / Season' },
              {
                key: 'seasonTag',
                header: 'Tag',
                render: (r) => <Badge>{r.seasonTag}</Badge>,
              },
              {
                key: 'startDate',
                header: 'Window',
                render: (r) => `${formatDate(r.startDate)} – ${formatDate(r.endDate)}`,
              },
              {
                key: 'historicalOrders',
                header: 'Hist. Orders',
                align: 'right',
              },
              {
                key: 'historicalRevenuePaise',
                header: 'Hist. Revenue',
                align: 'right',
                render: (r) => formatPaise(r.historicalRevenuePaise || 0, currency),
              },
              {
                key: 'expectedLiftPercent',
                header: 'Configured Lift',
                align: 'right',
                render: (r) => `${r.expectedLiftPercent || 0}%`,
              },
              {
                key: 'actions',
                header: 'Edit',
                align: 'right',
                render: (r) => (
                  <Button size="sm" variant="outline" onClick={() => openEditModal(r)}>
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                ),
              },
            ]}
          />
        </CardContent>
      </Card>

      <Modal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title={editingEvent ? 'Edit Business Calendar Event' : 'Add Festival / Seasonal Event'}
      >
        <form onSubmit={handleSaveEvent} className="space-y-3">
          <Input
            label="Event Name"
            required
            value={formState.name}
            onChange={(e) => setFormState({ ...formState, name: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Season Tag</label>
              <select
                value={formState.seasonTag}
                onChange={(e) => setFormState({ ...formState, seasonTag: e.target.value })}
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
              >
                {SEASON_TAGS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Expected Lift (%)"
              type="number"
              value={formState.expectedLiftPercent}
              onChange={(e) =>
                setFormState({ ...formState, expectedLiftPercent: e.target.value })
              }
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Start Date"
              type="date"
              required
              value={formState.startDate}
              onChange={(e) => setFormState({ ...formState, startDate: e.target.value })}
            />
            <Input
              label="End Date"
              type="date"
              required
              value={formState.endDate}
              onChange={(e) => setFormState({ ...formState, endDate: e.target.value })}
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={formState.isRecurringAnnual}
              onChange={(e) =>
                setFormState({ ...formState, isRecurringAnnual: e.target.checked })
              }
            />
            Recurring every year
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEventModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveEventMutation.isPending}>
              {saveEventMutation.isPending ? 'Saving...' : 'Save Event'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
