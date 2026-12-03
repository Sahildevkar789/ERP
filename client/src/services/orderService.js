import api from './api';

export async function fetchOrders(params = {}) {
  const response = await api.get('/orders', { params });
  return response.data.data;
}

export async function fetchOrderDetails(id) {
  const response = await api.get(`/orders/${id}`);
  return response.data.data;
}

export async function createOrder(payload) {
  const response = await api.post('/orders', payload);
  return response.data.data;
}

export async function cancelOrder(id, reason) {
  const response = await api.post(`/orders/${id}/cancel`, { reason });
  return response.data.data;
}

export async function fetchPosProducts(params = {}) {
  const response = await api.get('/pos/products', { params });
  return response.data.data.products;
}

export async function posCheckout(payload) {
  const response = await api.post('/pos/checkout', payload);
  return response.data.data;
}

export async function downloadPastSalesTemplate() {
  const response = await api.get('/orders/import-template', {
    responseType: 'blob',
  });
  return response.data;
}

export async function importPastSalesCsv(file) {
  const formData = new FormData();
  formData.append('file', file);
  const response = await api.post('/orders/import-history', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.data;
}
