import api from './api';

export async function sendAssistantMessage(payload) {
  const response = await api.post('/assistant/chat', payload);
  return response.data.data;
}

export async function fetchAssistantConversations(params = {}) {
  const response = await api.get('/assistant/conversations', { params });
  return response.data.data;
}

export async function fetchAssistantConversation(id) {
  const response = await api.get(`/assistant/conversations/${id}`);
  return response.data.data;
}

export async function deleteAssistantConversation(id) {
  const response = await api.delete(`/assistant/conversations/${id}`);
  return response.data.data;
}

export async function fetchAssistantDocuments() {
  const response = await api.get('/assistant/documents');
  return response.data.data;
}

export async function uploadAssistantDocument(file, title = '') {
  const formData = new FormData();
  formData.append('file', file);
  if (title && title.trim()) {
    formData.append('title', title.trim());
  }
  const response = await api.post('/assistant/documents/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.data;
}

export async function reindexAssistantDocument(id) {
  const response = await api.post(`/assistant/documents/${id}/reindex`);
  return response.data.data;
}

export async function deleteAssistantDocument(id) {
  const response = await api.delete(`/assistant/documents/${id}`);
  return response.data.data;
}
