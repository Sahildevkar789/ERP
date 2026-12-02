import { Fragment } from 'react';

function renderInlineTokens(text) {
  if (!text) return null;
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|_[^_]+_)/g);

  return tokens.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em] text-slate-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('_') && part.endsWith('_') && part.length >= 3) {
      return (
        <em key={idx} className="italic text-slate-600">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export function MarkdownText({ content }) {
  if (!content) return null;
  const lines = String(content).split('\n');

  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-700">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }

        if (line.startsWith('### ')) {
          return (
            <h4
              key={idx}
              className="pt-1 text-xs font-semibold uppercase tracking-wide text-slate-900"
            >
              {renderInlineTokens(line.slice(4))}
            </h4>
          );
        }

        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="pt-1 text-sm font-semibold text-slate-900">
              {renderInlineTokens(line.slice(3))}
            </h3>
          );
        }

        const trimmed = line.trimStart();
        const indent = line.length - trimmed.length;
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div
              key={idx}
              className={`flex items-start gap-2 ${indent >= 2 ? 'pl-4' : ''}`}
            >
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />
              <div className="min-w-0 flex-1">
                {renderInlineTokens(trimmed.slice(2))}
              </div>
            </div>
          );
        }

        return <p key={idx}>{renderInlineTokens(line)}</p>;
      })}
    </div>
  );
}
