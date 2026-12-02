import api from './api';

export async function fetchSalesForecast(horizon = 30) {
  const response = await api.get('/ai/forecast/sales', {
    params: { horizon },
  });
  return response.data.data;
}

export async function fetchInventoryForecast() {
  const response = await api.get('/ai/forecast/inventory');
  return response.data.data;
}

export async function fetchAiInsights() {
  const response = await api.get('/ai/insights');
  return response.data.data;
}
