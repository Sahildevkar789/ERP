import api from './api';

export async function fetchNotifications(limit = 15) {
  const response = await api.get('/notifications', { params: { limit } });
  return response.data.data;
}

export async function markNotificationRead(id) {
  const response = await api.patch(`/notifications/${id}/read`);
  return response.data.data;
}

export async function markAllNotificationsRead() {
  const response = await api.patch('/notifications/read-all');
  return response.data;
}
