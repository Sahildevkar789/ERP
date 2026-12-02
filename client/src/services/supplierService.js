import api from './api';

export async function fetchSuppliers(params = {}) {
  const response = await api.get('/suppliers', { params });
  return response.data.data;
}

export async function createSupplier(payload) {
  const response = await api.post('/suppliers', payload);
  return response.data.data;
}

export async function updateSupplier(id, payload) {
  const response = await api.patch(`/suppliers/${id}`, payload);
  return response.data.data;
}

export async function deleteSupplier(id) {
  const response = await api.delete(`/suppliers/${id}`);
  return response.data;
}
