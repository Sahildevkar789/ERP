import api from './api';

export async function fetchInventory(params = {}) {
  const response = await api.get('/inventory', { params });
  return response.data.data;
}

export async function fetchLowStock(params = {}) {
  const response = await api.get('/inventory/low-stock', { params });
  return response.data.data;
}

export async function fetchStockMovements(params = {}) {
  const response = await api.get('/inventory/movements', { params });
  return response.data.data;
}

export async function adjustStock(payload) {
  const response = await api.post('/inventory/adjustments', payload);
  return response.data.data;
}

export async function transferStock(payload) {
  const response = await api.post('/inventory/transfers', payload);
  return response.data.data;
}
