import api from './api';

export async function fetchWarehouses(params = {}) {
  const response = await api.get('/warehouses', { params });
  return response.data.data;
}

export async function createWarehouse(payload) {
  const response = await api.post('/warehouses', payload);
  return response.data.data;
}

export async function updateWarehouse(id, payload) {
  const response = await api.patch(`/warehouses/${id}`, payload);
  return response.data.data;
}
