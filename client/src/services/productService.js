import api from './api';

export async function fetchProducts(params = {}) {
  const response = await api.get('/products', { params });
  return response.data.data;
}

export async function searchProducts(q, limit = 20) {
  const response = await api.get('/products/search', { params: { q, limit } });
  return response.data.data.products;
}

export async function fetchProductDetails(id) {
  const response = await api.get(`/products/${id}`);
  return response.data.data;
}

export async function createProduct(payload) {
  const response = await api.post('/products', payload);
  return response.data.data;
}

export async function updateProduct(id, payload) {
  const response = await api.patch(`/products/${id}`, payload);
  return response.data.data;
}

export async function deleteProduct(id) {
  const response = await api.delete(`/products/${id}`);
  return response.data;
}

export async function uploadProductImage(file) {
  const formData = new FormData();
  formData.append('image', file);
  const response = await api.post('/products/upload-image', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.data;
}

export async function exportProductsCsv() {
  const response = await api.get('/products/export', {
    responseType: 'blob',
  });
  return response.data;
}

export async function importProductsCsv(file) {
  const formData = new FormData();
  formData.append('file', file);
  const response = await api.post('/products/import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.data;
}
