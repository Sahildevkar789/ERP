import api from './api';

export async function fetchDashboardOverview(range = '30d') {
  const response = await api.get('/dashboard/overview', {
    params: { range },
  });
  return response.data.data;
}
