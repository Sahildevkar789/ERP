import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bot, Maximize2, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { sendAssistantMessage } from '@/services/assistantService';
import { AssistantChatPanel } from './AssistantChatPanel';

export function FloatingAssistantWidget() {
  const { hasPermission } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  if (
    !hasPermission('assistant', 'create') ||
    location.pathname === '/assistant'
  ) {
    return null;
  }

  const handleSendMessage = async (text) => {
    const optimisticUserMsg = {
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    setIsSending(true);
    setErrorMessage('');

    try {
      const data = await sendAssistantMessage({
        message: text,
        conversationId: conversationId || undefined,
      });
      setConversationId(data.conversationId);
      setMessages((prev) => [...prev, data.message]);
    } catch (err) {
      setErrorMessage(
        err.response?.data?.message ||
          err.message ||
          'Assistant request failed'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleNewChat = () => {
    setConversationId(null);
    setMessages([]);
    setErrorMessage('');
  };

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {open ? (
        <div className="flex w-[calc(100vw-2rem)] max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between bg-slate-900 px-4 py-2.5 text-white">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Bot className="h-4 w-4 text-blue-400" />
              <span>AI Business Assistant</span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/assistant"
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700"
              >
                <Maximize2 className="h-3 w-3" />
                Full View
              </Link>
              <button
                type="button"
                aria-label="Close AI Assistant"
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <AssistantChatPanel
            messages={messages}
            isSending={isSending}
            errorMessage={errorMessage}
            onSendMessage={handleSendMessage}
            onNewConversation={handleNewChat}
            onClearError={() => setErrorMessage('')}
            compact
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open AI Assistant"
          className="flex items-center gap-2 rounded-full bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-blue-700"
        >
          <Bot className="h-5 w-5" />
          <span className="hidden sm:inline">Ask AI Assistant</span>
        </button>
      )}
    </div>
  );
}
