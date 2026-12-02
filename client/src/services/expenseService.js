import api from './api';

export async function fetchExpenses(params = {}) {
  const response = await api.get('/expenses', { params });
  return response.data.data;
}

export async function createExpense(payload) {
  const response = await api.post('/expenses', payload);
  return response.data.data;
}

export async function updateExpense(id, payload) {
  const response = await api.patch(`/expenses/${id}`, payload);
  return response.data.data;
}

export async function uploadExpenseAttachment(file) {
  const formData = new FormData();
  formData.append('attachment', file);
  const response = await api.post('/expenses/upload-attachment', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.data;
}

export async function exportExpensesCsv(params = {}) {
  const response = await api.get('/expenses/export', {
    params,
    responseType: 'blob',
  });
  return response.data;
}
