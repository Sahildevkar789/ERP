const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const env = require('../../config/environment');
const ApiError = require('../../utils/ApiError');
const {
  AssistantDocument,
  AssistantConversation,
  Company,
} = require('../../models');
const { runAuthorizedTools } = require('./assistant.tools');

const MAX_CONVERSATION_MESSAGES = 40;
const MAX_CONVERSATION_TOKENS = 24000;

function estimateTokens(text = '') {
  return Math.max(1, Math.ceil(String(text).length / 4));
}

async function callAiAssistantEndpoint(endpointPath, method = 'POST', payload = null) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const options = {
      method,
      headers: {
        'X-AI-Service-Secret': env.AI_SERVICE_SECRET,
      },
      signal: controller.signal,
    };

    if (payload !== null && method !== 'DELETE' && method !== 'GET') {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(payload);
    }

    const response = await fetch(`${env.AI_SERVICE_URL}${endpointPath}`, options);
    if (!response.ok) {
      let detail = `AI service responded with HTTP ${response.status}`;
      try {
        const errBody = await response.json();
        if (errBody?.detail) {
          detail = errBody.detail;
        }
      } catch (_ignore) {
        // Ignore JSON parse errors on non-JSON responses
      }
      return { ok: false, status: response.status, error: detail };
    }

    const data = await response.json();
    return { ok: true, data };
  } catch (error) {
    return { ok: false, status: 503, error: error.message };
  } finally {
    clearTimeout(timeoutId);
  }
}

function buildErpOnlyFallbackReply({
  currency,
  toolResults,
  blockedTools,
  needsClarification,
  clarificationPrompt,
  ragUnavailableReason,
}) {
  const parts = [];
  if (needsClarification && clarificationPrompt) {
    parts.push(`### Clarification Needed\n${clarificationPrompt}`);
  }
  if (blockedTools?.length) {
    parts.push(
      `### Permission Notice\nRestricted tools skipped due to role permissions: ${blockedTools.join(', ')}.`
    );
  }
  if (toolResults.length > 0) {
    parts.push('### Verified ERP Business Facts');
    for (const tool of toolResults) {
      parts.push(
        `- **${tool.tool_name.replace(/_/g, ' ')}** (${tool.reporting_period || 'Live'}): ${tool.summary}`
      );
    }
  } else if (!needsClarification) {
    parts.push(
      '### Grounded Information Unavailable\nNo matching ERP tool metrics were triggered, and the document RAG service is currently unreachable.'
    );
  }

  const limitations = [
    `Document RAG vector service unavailable (${ragUnavailableReason || 'connection error'}); response reflects verified ERP database queries only.`,
  ];
  for (const t of toolResults) {
    for (const l of t.limitations || []) {
      if (!limitations.includes(l)) limitations.push(l);
    }
  }

  return {
    answer: parts.join('\n\n'),
    sources: toolResults.map((tool) => ({
      sourceType: 'erp_tool',
      title: `ERP Query: ${tool.tool_name}`,
      documentId: '',
      reference: tool.reporting_period || 'Live ERP aggregation',
      excerpt: String(tool.summary || '').slice(0, 340),
      score: 1,
    })),
    toolsUsed: toolResults.map((t) => t.tool_name),
    modelProvider: 'erp_tool_fallback',
    reportingPeriod: toolResults
      .map((t) => t.reporting_period)
      .filter(Boolean)
      .join(', '),
    currency,
    dataLimitations: limitations,
  };
}

function mapAiSources(aiSources = []) {
  return aiSources.map((src) => ({
    sourceType: src.source_type || src.sourceType || 'document',
    title: src.title || 'Reference',
    documentId: src.document_id || src.documentId || '',
    reference: src.reference || '',
    excerpt: src.excerpt || '',
    score: typeof src.score === 'number' ? src.score : null,
  }));
}

async function chatWithAssistant({
  companyId,
  userId,
  userRole,
  userPermissions,
  message,
  conversationId,
  requestedTools,
  includeDocs = true,
}) {
  const company = await Company.findById(companyId).select('currency name').lean();
  if (!company) {
    throw new ApiError(404, 'Company not found');
  }
  const currency = company.currency || 'INR';

  let conversation = null;
  if (conversationId) {
    conversation = await AssistantConversation.findOne({
      _id: conversationId,
      companyId,
      userId,
    });
    if (!conversation) {
      throw new ApiError(404, 'Conversation not found');
    }
    if (
      conversation.messages.length >= MAX_CONVERSATION_MESSAGES ||
      conversation.tokenEstimate >= MAX_CONVERSATION_TOKENS
    ) {
      throw new ApiError(
        400,
        'Conversation limit reached. Please start a new conversation.'
      );
    }
  }

  const toolExecution = await runAuthorizedTools({
    companyId,
    currency,
    question: message,
    userPermissions,
    requestedTools,
  });

  const historyForAi = (conversation?.messages || [])
    .slice(-8)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 1200),
    }));

  const aiResult = await callAiAssistantEndpoint('/api/ai/assistant/chat', 'POST', {
    company_id: String(companyId),
    user_role: String(userRole || 'employee'),
    question: message,
    currency,
    history: historyForAi,
    tool_results: toolExecution.toolResults,
    top_k: includeDocs ? 4 : 1,
    needs_clarification: toolExecution.needsClarification,
    clarification_prompt: toolExecution.clarificationPrompt,
    blocked_tools: toolExecution.blockedTools,
  });

  let replyPayload;
  if (aiResult.ok && aiResult.data) {
    replyPayload = {
      answer: aiResult.data.answer,
      sources: mapAiSources(aiResult.data.sources || []),
      toolsUsed: aiResult.data.tools_used || [],
      modelProvider: aiResult.data.model_provider || 'grounded_local',
      reportingPeriod: aiResult.data.reporting_period || '',
      currency: aiResult.data.currency || currency,
      dataLimitations: aiResult.data.data_limitations || [],
    };
  } else {
    replyPayload = buildErpOnlyFallbackReply({
      currency,
      toolResults: toolExecution.toolResults,
      blockedTools: toolExecution.blockedTools,
      needsClarification: toolExecution.needsClarification,
      clarificationPrompt: toolExecution.clarificationPrompt,
      ragUnavailableReason: aiResult.error,
    });
  }

  const userMsg = {
    role: 'user',
    content: message,
    sources: [],
    toolsUsed: [],
    modelProvider: '',
    reportingPeriod: '',
    currency,
    dataLimitations: [],
    createdAt: new Date(),
  };

  const assistantMsg = {
    role: 'assistant',
    content:
      String(replyPayload.answer || 'No grounded output available.').slice(
        0,
        11800
      ) || 'No grounded output available.',
    sources: replyPayload.sources,
    toolsUsed: replyPayload.toolsUsed,
    modelProvider: replyPayload.modelProvider,
    reportingPeriod: replyPayload.reportingPeriod || '',
    currency: replyPayload.currency || currency,
    dataLimitations: Array.isArray(replyPayload.dataLimitations)
      ? replyPayload.dataLimitations
      : replyPayload.dataLimitations
        ? [String(replyPayload.dataLimitations)]
        : [],
    createdAt: new Date(),
  };

  const deltaTokens =
    estimateTokens(userMsg.content) + estimateTokens(assistantMsg.content);

  if (!conversation) {
    const titleSnippet = message.replace(/\s+/g, ' ').trim().slice(0, 72);
    conversation = await AssistantConversation.create({
      companyId,
      userId,
      title: titleSnippet || 'Business Assistant Chat',
      messages: [userMsg, assistantMsg],
      lastMessageAt: assistantMsg.createdAt,
      tokenEstimate: deltaTokens,
    });
  } else {
    conversation.messages.push(userMsg, assistantMsg);
    conversation.lastMessageAt = assistantMsg.createdAt;
    conversation.tokenEstimate += deltaTokens;
    await conversation.save();
  }

  return {
    conversationId: conversation._id,
    title: conversation.title,
    message: assistantMsg,
    conversation,
  };
}

async function listConversations({ companyId, userId, query }) {
  const page = Math.max(1, Number(query?.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query?.limit) || 20));
  const skip = (page - 1) * limit;
  const filter = { companyId, userId };

  const [items, total] = await Promise.all([
    AssistantConversation.find(filter)
      .sort({ lastMessageAt: -1 })
      .skip(skip)
      .limit(limit)
      .select('title lastMessageAt tokenEstimate createdAt messages')
      .lean(),
    AssistantConversation.countDocuments(filter),
  ]);

  const formatted = items.map((c) => ({
    _id: c._id,
    title: c.title,
    messageCount: Array.isArray(c.messages) ? c.messages.length : 0,
    lastMessagePreview:
      Array.isArray(c.messages) && c.messages.length > 0
        ? c.messages[c.messages.length - 1].content.slice(0, 120)
        : '',
    lastMessageAt: c.lastMessageAt,
    createdAt: c.createdAt,
  }));

  return {
    conversations: formatted,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getConversationById({ companyId, userId, conversationId }) {
  const conversation = await AssistantConversation.findOne({
    _id: conversationId,
    companyId,
    userId,
  }).lean();
  if (!conversation) {
    throw new ApiError(404, 'Conversation not found');
  }
  return conversation;
}

async function deleteConversation({ companyId, userId, conversationId }) {
  const deleted = await AssistantConversation.findOneAndDelete({
    _id: conversationId,
    companyId,
    userId,
  });
  if (!deleted) {
    throw new ApiError(404, 'Conversation not found');
  }
  return { deletedId: conversationId };
}

async function ingestDocumentWithAi(docRecord) {
  const buffer = await fs.promises.readFile(docRecord.storagePath);
  const base64 = buffer.toString('base64');

  const result = await callAiAssistantEndpoint('/api/ai/rag/ingest', 'POST', {
    company_id: String(docRecord.companyId),
    document_id: String(docRecord._id),
    title: docRecord.title,
    filename: docRecord.originalFilename,
    file_ext: docRecord.fileExt,
    content_base64: base64,
  });

  if (result.ok && result.data) {
    docRecord.status = 'indexed';
    docRecord.chunkCount = result.data.chunk_count || 0;
    docRecord.embeddingModel = result.data.embedding_model || 'all-MiniLM-L6-v2';
    docRecord.errorMessage = '';
    docRecord.lastIndexedAt = new Date();
  } else {
    docRecord.status = 'failed';
    docRecord.errorMessage =
      result.error || 'Failed to index document in AI RAG service';
  }
  await docRecord.save();
  return docRecord;
}

async function uploadDocument({ companyId, userId, file, title }) {
  if (!file) {
    throw new ApiError(400, 'Document file is required (.pdf, .docx, .txt, .csv)');
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  const docTitle = (
    (title && title.trim()) ||
    path.basename(file.originalname || 'document', ext) ||
    'Business Document'
  ).slice(0, 180);

  const doc = await AssistantDocument.create({
    companyId,
    title: docTitle,
    originalFilename: file.originalname,
    storageFilename: file.filename,
    storagePath: file.path,
    mimeType: file.mimetype || 'application/octet-stream',
    fileExt: ext,
    sizeBytes: file.size || 0,
    status: 'processing',
    uploadedBy: new mongoose.Types.ObjectId(userId),
  });

  await ingestDocumentWithAi(doc);
  return doc;
}

async function listDocuments({ companyId }) {
  const docs = await AssistantDocument.find({ companyId })
    .sort({ createdAt: -1 })
    .select(
      'title originalFilename fileExt sizeBytes chunkCount status embeddingModel errorMessage lastIndexedAt createdAt'
    )
    .lean();
  return docs;
}

async function reindexDocument({ companyId, documentId }) {
  const doc = await AssistantDocument.findOne({ _id: documentId, companyId });
  if (!doc) {
    throw new ApiError(404, 'Knowledge base document not found');
  }
  if (!doc.storagePath || !fs.existsSync(doc.storagePath)) {
    throw new ApiError(
      400,
      'Original uploaded file is no longer available on disk for re-indexing'
    );
  }
  doc.status = 'processing';
  doc.errorMessage = '';
  await doc.save();

  await ingestDocumentWithAi(doc);
  return doc;
}

async function deleteDocument({ companyId, documentId }) {
  const doc = await AssistantDocument.findOne({ _id: documentId, companyId });
  if (!doc) {
    throw new ApiError(404, 'Knowledge base document not found');
  }

  await callAiAssistantEndpoint(
    `/api/ai/rag/documents/${encodeURIComponent(String(companyId))}/${encodeURIComponent(String(documentId))}`,
    'DELETE'
  );

  if (doc.storagePath && fs.existsSync(doc.storagePath)) {
    await fs.promises.unlink(doc.storagePath).catch(() => {});
  }

  await AssistantDocument.deleteOne({ _id: doc._id, companyId });
  return { deletedId: String(doc._id) };
}

module.exports = {
  chatWithAssistant,
  listConversations,
  getConversationById,
  deleteConversation,
  uploadDocument,
  listDocuments,
  reindexDocument,
  deleteDocument,
};
