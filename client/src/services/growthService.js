import api from './api';

export async function fetchGrowthOverview(params = {}) {
  const res = await api.get('/growth/overview', { params });
  return res.data.data;
}

export async function fetchGrowthSalesTrends(params = {}) {
  const res = await api.get('/growth/sales-trends', { params });
  return res.data.data;
}

export async function exportGrowthSalesTrendsCsv(params = {}) {
  const res = await api.get('/growth/sales-trends/export', {
    params,
    responseType: 'blob',
  });
  return res.data;
}

export async function fetchSeasonalAnalysis() {
  const res = await api.get('/growth/seasonal-analysis');
  return res.data.data;
}

export async function fetchBusinessEvents() {
  const res = await api.get('/growth/events');
  return res.data.data.events;
}

export async function createBusinessEvent(payload) {
  const res = await api.post('/growth/events', payload);
  return res.data.data.event;
}

export async function updateBusinessEvent(id, payload) {
  const res = await api.patch(`/growth/events/${id}`, payload);
  return res.data.data.event;
}

export async function fetchGrowthSalesForecast(params = {}) {
  const res = await api.get('/growth/forecast/sales', { params });
  return res.data.data;
}

export async function fetchGrowthProductDemand(params = {}) {
  const res = await api.get('/growth/forecast/products', { params });
  return res.data.data;
}

export async function fetchCampaigns(params = {}) {
  const res = await api.get('/growth/campaigns', { params });
  return res.data.data;
}

export async function exportCampaignsCsv(params = {}) {
  const res = await api.get('/growth/campaigns/export', {
    params,
    responseType: 'blob',
  });
  return res.data;
}

export async function createCampaign(payload) {
  const res = await api.post('/growth/campaigns', payload);
  return res.data.data.campaign;
}

export async function updateCampaign(id, payload) {
  const res = await api.patch(`/growth/campaigns/${id}`, payload);
  return res.data.data.campaign;
}

export async function fetchCampaignPerformance(id) {
  const res = await api.get(`/growth/campaigns/${id}/performance`);
  return res.data.data;
}

export async function recordCampaignPerformance(id, payload) {
  const res = await api.post(`/growth/campaigns/${id}/performance`, payload);
  return res.data.data;
}

export async function fetchGrowthRecommendations() {
  const res = await api.get('/growth/recommendations');
  return res.data.data;
}

export async function fetchGrowthIntegrations() {
  const res = await api.get('/growth/integrations');
  return res.data.data;
}

export function triggerCsvDownload(blob, filename) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}
