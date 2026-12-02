import api from './api';

export async function fetchSalesReport(params = {}) {
  const response = await api.get('/reports/sales', { params });
  return response.data.data;
}

export async function fetchInventoryReport() {
  const response = await api.get('/reports/inventory');
  return response.data.data;
}

export async function fetchPurchasesReport(params = {}) {
  const response = await api.get('/reports/purchases', { params });
  return response.data.data;
}

export async function fetchExpensesReport(params = {}) {
  const response = await api.get('/reports/expenses', { params });
  return response.data.data;
}

export async function fetchProfitReport(params = {}) {
  const response = await api.get('/reports/profit', { params });
  return response.data.data;
}
