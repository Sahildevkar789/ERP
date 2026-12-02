import api from './api';

export async function fetchInvoices(params = {}) {
  const response = await api.get('/invoices', { params });
  return response.data.data;
}

export async function fetchInvoiceDetails(id) {
  const response = await api.get(`/invoices/${id}`);
  return response.data.data;
}

export async function downloadInvoicePdf(id) {
  const response = await api.post(
    `/invoices/${id}/generate-pdf`,
    {},
    { responseType: 'blob' }
  );
  return response.data;
}
