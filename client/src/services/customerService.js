import api from './api';

export async function fetchCustomers(params = {}) {
  const response = await api.get('/customers', { params });
  return response.data.data;
}

export async function fetchCustomerDetails(id) {
  const response = await api.get(`/customers/${id}`);
  return response.data.data;
}

export async function createCustomer(payload) {
  const response = await api.post('/customers', payload);
  return response.data.data;
}

export async function updateCustomer(id, payload) {
  const response = await api.patch(`/customers/${id}`, payload);
  return response.data.data;
}
