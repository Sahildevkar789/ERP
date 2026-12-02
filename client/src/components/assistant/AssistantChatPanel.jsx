import { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Database,
  FileText,
  Loader2,
  Plus,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import { Button } from '@/components/common/Button';
import { Badge } from '@/components/common/Badge';
import { MarkdownText } from './MarkdownText';

export const SUGGESTED_QUESTIONS = [
  'What was our total sales revenue last month?',
  'Which products are selling fastest?',
  'Which items are low on stock and need reordering?',
  'How did this month compare to last month?',
  'Which category has the highest revenue?',
  'Why did our sales decline?',
];

const SOURCE_BADGE_MAP = {
  erp_tool: { label: 'Live ERP Data', variant: 'info', Icon: Database },
  document: { label: 'KB Document', variant: 'success', Icon: FileText },
  faq: { label: 'ERP Docs', variant: 'default', Icon: BookOpen },
};

export function AssistantChatPanel({
  messages = [],
  isSending = false,
  errorMessage = '',
  onSendMessage,
  onNewConversation,
  onClearError,
  compact = false,
}) {
  const [input, setInput] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput('');
    await onSendMessage(trimmed);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">
              RetailFlow Business Assistant
            </p>
            <p className="text-[11px] text-slate-500">
              Grounded in your company ERP data &amp; uploaded KB docs
            </p>
          </div>
        </div>
        {onNewConversation && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onNewConversation}
          >
            <Plus className="h-3.5 w-3.5" />
            New Chat
          </Button>
        )}
      </div>

      <div
        className={`flex-1 space-y-4 overflow-y-auto px-4 py-4 ${
          compact ? 'max-h-[380px]' : 'min-h-[360px]'
        }`}
      >
        {messages.length === 0 && (
          <div className="space-y-4 py-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-600">
              Ask questions about your company&apos;s sales revenue, top products,
              low-stock alerts, purchases, expenses, or uploaded business SOPs
              and policies.
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Suggested Questions
              </p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={isSending}
                    onClick={() => onSendMessage(q)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700 disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {messages.map((msg, index) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={`${msg.createdAt || index}-${index}`}
              className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser && (
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                  isUser
                    ? 'bg-blue-600 text-sm text-white'
                    : 'border border-slate-200 bg-slate-50/70 text-slate-800'
                }`}
              >
                {isUser ? (
                  <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
                ) : (
                  <div className="space-y-3">
                    <MarkdownText content={msg.content} />

                    {(msg.reportingPeriod || msg.modelProvider || msg.currency) && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 text-[11px] text-slate-500">
                        {msg.reportingPeriod && (
                          <Badge variant="default">
                            Period: {msg.reportingPeriod}
                          </Badge>
                        )}
                        {msg.currency && (
                          <Badge variant="default">Currency: {msg.currency}</Badge>
                        )}
                        {msg.modelProvider && (
                          <Badge variant="info">{msg.modelProvider}</Badge>
                        )}
                      </div>
                    )}

                    {Array.isArray(msg.dataLimitations) &&
                      msg.dataLimitations.length > 0 && (
                        <div className="rounded-lg bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-800">
                          {msg.dataLimitations.map((lim, i) => (
                            <p key={i}>• {lim}</p>
                          ))}
                        </div>
                      )}

                    {Array.isArray(msg.sources) && msg.sources.length > 0 && (
                      <div className="space-y-1.5 border-t border-slate-200/80 pt-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Sources ({msg.sources.length})
                        </p>
                        <div className="space-y-1.5">
                          {msg.sources.map((src, sIdx) => {
                            const meta =
                              SOURCE_BADGE_MAP[src.sourceType] ||
                              SOURCE_BADGE_MAP.document;
                            const SourceIcon = meta.Icon;
                            return (
                              <div
                                key={`${src.title}-${sIdx}`}
                                className="rounded-lg border border-slate-200 bg-white p-2 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-1">
                                  <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                                    <SourceIcon className="h-3.5 w-3.5 text-slate-500" />
                                    {src.title}
                                  </span>
                                  <Badge variant={meta.variant}>{meta.label}</Badge>
                                </div>
                                {src.reference && (
                                  <p className="mt-0.5 text-[11px] text-slate-500">
                                    Ref: {src.reference}
                                    {typeof src.score === 'number'
                                      ? ` · Relevance ${Math.round(src.score * 100)}%`
                                      : ''}
                                  </p>
                                )}
                                {src.excerpt && (
                                  <p className="mt-1 line-clamp-3 text-[11px] text-slate-600">
                                    {src.excerpt}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {isUser && (
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700">
                  <User className="h-4 w-4" />
                </div>
              )}
            </div>
          );
        })}

        {isSending && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>Querying ERP metrics and searching knowledge base...</span>
          </div>
        )}
      </div>

      {errorMessage && (
        <div className="mx-4 mb-2 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          {onClearError && (
            <button
              type="button"
              onClick={onClearError}
              className="font-semibold underline"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex items-end gap-2 border-t border-slate-200 p-3"
      >
        <textarea
          rows={compact ? 1 : 2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about sales, low stock, orders, expenses, or uploaded docs..."
          className="flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        />
        <Button type="submit" disabled={!input.trim() || isSending}>
          {isSending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          Send
        </Button>
      </form>
    </div>
  );
}
