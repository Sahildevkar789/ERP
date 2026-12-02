import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FileText,
  FolderOpen,
  MessageSquare,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  deleteAssistantConversation,
  deleteAssistantDocument,
  fetchAssistantConversation,
  fetchAssistantConversations,
  fetchAssistantDocuments,
  reindexAssistantDocument,
  sendAssistantMessage,
  uploadAssistantDocument,
} from '@/services/assistantService';
import { formatDateTime } from '@/utils/formatters';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/common/Button';
import { Badge } from '@/components/common/Badge';
import { Alert } from '@/components/common/Alert';
import { AssistantChatPanel } from '@/components/assistant/AssistantChatPanel';

export function AssistantPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);

  const [activeTab, setActiveTab] = useState('chat');
  const [selectedConversationId, setSelectedConversationId] = useState(null);
  const [draftMessages, setDraftMessages] = useState([]);
  const [chatError, setChatError] = useState('');
  const [docTitle, setDocTitle] = useState('');
  const [docFeedback, setDocFeedback] = useState(null);

  const canUploadDocs = hasPermission('assistant', 'update');
  const canDeleteDocs = hasPermission('assistant', 'deactivate');

  const conversationsQuery = useQuery({
    queryKey: ['assistant-conversations'],
    queryFn: () => fetchAssistantConversations({ limit: 30 }),
  });

  const activeConversationQuery = useQuery({
    queryKey: ['assistant-conversation', selectedConversationId],
    queryFn: () => fetchAssistantConversation(selectedConversationId),
    enabled: Boolean(selectedConversationId),
  });

  const documentsQuery = useQuery({
    queryKey: ['assistant-documents'],
    queryFn: fetchAssistantDocuments,
  });

  const sendMutation = useMutation({
    mutationFn: sendAssistantMessage,
    onSuccess: (data) => {
      setSelectedConversationId(data.conversationId);
      setDraftMessages(data.conversation?.messages || []);
      queryClient.invalidateQueries({ queryKey: ['assistant-conversations'] });
      queryClient.invalidateQueries({
        queryKey: ['assistant-conversation', data.conversationId],
      });
    },
    onError: (err) => {
      setChatError(
        err.response?.data?.message ||
          err.message ||
          'Failed to get assistant response'
      );
    },
  });

  const deleteConvMutation = useMutation({
    mutationFn: deleteAssistantConversation,
    onSuccess: (_data, deletedId) => {
      if (selectedConversationId === deletedId) {
        setSelectedConversationId(null);
        setDraftMessages([]);
      }
      queryClient.invalidateQueries({ queryKey: ['assistant-conversations'] });
    },
  });

  const uploadDocMutation = useMutation({
    mutationFn: ({ file, title }) => uploadAssistantDocument(file, title),
    onSuccess: (doc) => {
      setDocTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setDocFeedback({
        variant: doc.status === 'indexed' ? 'success' : 'warning',
        message:
          doc.status === 'indexed'
            ? `Indexed "${doc.title}" (${doc.chunkCount} chunks).`
            : `Uploaded "${doc.title}", but indexing reported: ${doc.errorMessage || 'service error'}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['assistant-documents'] });
    },
    onError: (err) => {
      setDocFeedback({
        variant: 'error',
        message:
          err.response?.data?.message ||
          err.message ||
          'Document upload failed',
      });
    },
  });

  const reindexDocMutation = useMutation({
    mutationFn: reindexAssistantDocument,
    onSuccess: (doc) => {
      setDocFeedback({
        variant: doc.status === 'indexed' ? 'success' : 'warning',
        message:
          doc.status === 'indexed'
            ? `Re-indexed "${doc.title}" (${doc.chunkCount} chunks).`
            : `Re-index failed: ${doc.errorMessage || 'service unavailable'}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['assistant-documents'] });
    },
  });

  const deleteDocMutation = useMutation({
    mutationFn: deleteAssistantDocument,
    onSuccess: () => {
      setDocFeedback({
        variant: 'success',
        message: 'Document and its embeddings were deleted from knowledge base.',
      });
      queryClient.invalidateQueries({ queryKey: ['assistant-documents'] });
    },
  });

  const handleSendMessage = async (text) => {
    setChatError('');
    const currentMsgs = selectedConversationId
      ? activeConversationQuery.data?.messages || draftMessages
      : draftMessages;
    setDraftMessages([
      ...currentMsgs,
      { role: 'user', content: text, createdAt: new Date().toISOString() },
    ]);
    await sendMutation.mutateAsync({
      message: text,
      conversationId: selectedConversationId || undefined,
    });
  };

  const handleNewConversation = () => {
    setSelectedConversationId(null);
    setDraftMessages([]);
    setChatError('');
  };

  const handleSelectConversation = (convId) => {
    setSelectedConversationId(convId);
    setDraftMessages([]);
    setChatError('');
    setActiveTab('chat');
  };

  const handleUploadSubmit = (e) => {
    e.preventDefault();
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      setDocFeedback({
        variant: 'error',
        message: 'Please choose a PDF, DOCX, TXT, or CSV file first.',
      });
      return;
    }
    setDocFeedback(null);
    uploadDocMutation.mutate({ file, title: docTitle });
  };

  const displayedMessages = selectedConversationId
    ? activeConversationQuery.data?.messages || draftMessages
    : draftMessages;
  const conversations = conversationsQuery.data?.conversations || [];
  const documents = documentsQuery.data || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Business Assistant & Knowledge Base"
        subtitle="Ask questions grounded in live company ERP records and company-isolated RAG documents."
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={activeTab === 'chat' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setActiveTab('chat')}
            >
              <MessageSquare className="h-4 w-4" />
              Chat Assistant
            </Button>
            <Button
              type="button"
              variant={activeTab === 'documents' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setActiveTab('documents')}
            >
              <FolderOpen className="h-4 w-4" />
              Knowledge Base ({documents.length})
            </Button>
          </div>
        }
      />

      {activeTab === 'chat' ? (
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          {/* Conversation History Sidebar */}
          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Conversation History
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleNewConversation}
              >
                <Plus className="h-4 w-4" />
                New
              </Button>
            </div>
            <div className="max-h-[540px] flex-1 space-y-1 overflow-y-auto p-2">
              {conversations.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-slate-500">
                  No saved conversations yet. Start asking questions on the
                  right.
                </p>
              ) : (
                conversations.map((conv) => {
                  const isActive = selectedConversationId === conv._id;
                  return (
                    <div
                      key={conv._id}
                      className={`group flex items-start justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition ${
                        isActive
                          ? 'bg-blue-50 text-blue-900'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectConversation(conv._id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-xs font-semibold">
                          {conv.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {conv.messageCount} messages ·{' '}
                          {formatDateTime(conv.lastMessageAt)}
                        </p>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${conv.title}`}
                        onClick={() => deleteConvMutation.mutate(conv._id)}
                        className="rounded p-1 text-slate-400 opacity-70 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Chat Panel */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <AssistantChatPanel
              messages={displayedMessages}
              isSending={sendMutation.isPending}
              errorMessage={chatError}
              onSendMessage={handleSendMessage}
              onNewConversation={handleNewConversation}
              onClearError={() => setChatError('')}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {docFeedback && (
            <Alert
              variant={docFeedback.variant}
              title="Knowledge Base Update"
            >
              {docFeedback.message}
            </Alert>
          )}

          {canUploadDocs && (
            <form
              onSubmit={handleUploadSubmit}
              className="rounded-2xl border border-slate-200 bg-white p-5"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Upload Business Document (RAG Knowledge Base)
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Supported formats: PDF, DOCX, TXT, CSV (max 5 MB). Documents are
                chunked, embedded with Sentence Transformers, and stored isolated
                to your company in ChromaDB.
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Optional title (e.g., Festive Return Policy 2026)"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.csv"
                  className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-blue-700"
                />
                <Button type="submit" disabled={uploadDocMutation.isPending}>
                  <Upload className="h-4 w-4" />
                  {uploadDocMutation.isPending ? 'Indexing...' : 'Upload & Index'}
                </Button>
              </div>
            </form>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Company Knowledge Base Documents
              </h3>
            </div>
            {documents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No documents uploaded yet. Upload SOPs, price lists, vendor
                terms, or CSV catalogs to ground assistant answers.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {documents.map((doc) => (
                  <div
                    key={doc._id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {doc.title}
                          </span>
                          <Badge
                            variant={
                              doc.status === 'indexed'
                                ? 'success'
                                : doc.status === 'failed'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {doc.status}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {doc.originalFilename} · {(doc.sizeBytes / 1024).toFixed(1)}{' '}
                          KB · {doc.chunkCount || 0} chunks · Model:{' '}
                          {doc.embeddingModel}
                        </p>
                        {doc.errorMessage && (
                          <p className="mt-1 text-xs text-red-600">
                            {doc.errorMessage}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {canUploadDocs && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={reindexDocMutation.isPending}
                          onClick={() => reindexDocMutation.mutate(doc._id)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Re-index
                        </Button>
                      )}
                      {canDeleteDocs && (
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={deleteDocMutation.isPending}
                          onClick={() => deleteDocMutation.mutate(doc._id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default AssistantPage;
