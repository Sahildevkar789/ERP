import api from './api';

export async function fetchCategories(params = {}) {
  const response = await api.get('/categories', { params });
  return response.data.data;
}

export async function createCategory(payload) {
  const response = await api.post('/categories', payload);
  return response.data.data;
}

export async function updateCategory(id, payload) {
  const response = await api.patch(`/categories/${id}`, payload);
  return response.data.data;
}

export async function deleteCategory(id) {
  const response = await api.delete(`/categories/${id}`);
  return response.data;
}
