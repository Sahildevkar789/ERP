import api from './api';

export async function fetchPurchases(params = {}) {
  const response = await api.get('/purchases', { params });
  return response.data.data;
}

export async function fetchPurchaseDetails(id) {
  const response = await api.get(`/purchases/${id}`);
  return response.data.data;
}

export async function createPurchase(payload) {
  const response = await api.post('/purchases', payload);
  return response.data.data;
}

export async function updatePurchase(id, payload) {
  const response = await api.patch(`/purchases/${id}`, payload);
  return response.data.data;
}

export async function approvePurchase(id) {
  const response = await api.post(`/purchases/${id}/approve`);
  return response.data.data;
}

export async function receivePurchase(id, payload) {
  const response = await api.post(`/purchases/${id}/receive`, payload);
  return response.data.data;
}

export async function cancelPurchase(id, reason) {
  const response = await api.post(`/purchases/${id}/cancel`, { reason });
  return response.data.data;
}
