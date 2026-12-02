import api from './api';

export async function fetchPayments(params = {}) {
  const response = await api.get('/payments', { params });
  return response.data.data;
}

export async function fetchPaymentDetails(id) {
  const response = await api.get(`/payments/${id}`);
  return response.data.data;
}

export async function createPayment(payload) {
  const response = await api.post('/payments', payload);
  return response.data.data;
}
