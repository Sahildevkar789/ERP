import api, { setInMemoryCsrfToken } from './api';

export async function ensureCsrfToken() {
  const response = await api.get('/auth/csrf-token');
  const token = response.data?.data?.csrfToken;
  setInMemoryCsrfToken(token);
  return token;
}

export async function registerCompany(payload) {
  const response = await api.post('/auth/register', payload);
  return response.data.data;
}

export async function loginUser(payload) {
  const response = await api.post('/auth/login', payload);
  return response.data.data;
}

export async function logoutUser() {
  await ensureCsrfToken();
  const response = await api.post('/auth/logout');
  setInMemoryCsrfToken(null);
  return response.data;
}

export async function fetchCurrentUser() {
  const response = await api.get('/auth/me');
  return response.data.data.user;
}

export async function changeUserPassword(payload) {
  await ensureCsrfToken();
  const response = await api.post('/auth/change-password', payload);
  setInMemoryCsrfToken(null);
  return response.data;
}

export async function forgotUserPassword(payload) {
  const response = await api.post('/auth/forgot-password', payload);
  return response.data.data;
}

export async function resetUserPassword(payload) {
  const response = await api.post('/auth/reset-password', payload);
  return response.data;
}
