import api from './api';

export async function fetchCompanyProfile() {
  const response = await api.get('/companies/me');
  return response.data.data;
}

export async function updateCompanyProfile(payload) {
  const response = await api.patch('/companies/me', payload);
  return response.data.data;
}

export async function fetchCompanyUsers(params = {}) {
  const response = await api.get('/companies/users', { params });
  return response.data.data;
}

export async function createCompanyUser(payload) {
  const response = await api.post('/companies/users', payload);
  return response.data.data;
}

export async function updateCompanyUser(userId, payload) {
  const response = await api.patch(`/companies/users/${userId}`, payload);
  return response.data.data;
}
