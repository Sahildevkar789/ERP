const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const assistantService = require('./assistant.service');

const chat = asyncHandler(async (req, res) => {
  const result = await assistantService.chatWithAssistant({
    companyId: req.user.companyId,
    userId: req.user.userId,
    userRole: req.user.roleName,
    userPermissions: req.user.permissions,
    message: req.body.message,
    conversationId: req.body.conversationId,
    requestedTools: req.body.requestedTools,
    includeDocs: req.body.includeDocs !== false,
  });

  res
    .status(200)
    .json(new ApiResponse(200, result, 'Assistant response generated'));
});

const listConversations = asyncHandler(async (req, res) => {
  const data = await assistantService.listConversations({
    companyId: req.user.companyId,
    userId: req.user.userId,
    query: req.query,
  });

  res
    .status(200)
    .json(new ApiResponse(200, data, 'Conversations fetched successfully'));
});

const getConversation = asyncHandler(async (req, res) => {
  const data = await assistantService.getConversationById({
    companyId: req.user.companyId,
    userId: req.user.userId,
    conversationId: req.params.id,
  });

  res
    .status(200)
    .json(new ApiResponse(200, data, 'Conversation fetched successfully'));
});

const removeConversation = asyncHandler(async (req, res) => {
  const data = await assistantService.deleteConversation({
    companyId: req.user.companyId,
    userId: req.user.userId,
    conversationId: req.params.id,
  });

  res
    .status(200)
    .json(new ApiResponse(200, data, 'Conversation deleted successfully'));
});

const uploadDocument = asyncHandler(async (req, res) => {
  const doc = await assistantService.uploadDocument({
    companyId: req.user.companyId,
    userId: req.user.userId,
    file: req.file,
    title: req.body?.title,
  });

  res
    .status(201)
    .json(new ApiResponse(201, doc, 'Knowledge base document processed'));
});

const listDocuments = asyncHandler(async (req, res) => {
  const docs = await assistantService.listDocuments({
    companyId: req.user.companyId,
  });

  res
    .status(200)
    .json(new ApiResponse(200, docs, 'Knowledge base documents fetched'));
});

const reindexDocument = asyncHandler(async (req, res) => {
  const doc = await assistantService.reindexDocument({
    companyId: req.user.companyId,
    documentId: req.params.id,
  });

  res
    .status(200)
    .json(new ApiResponse(200, doc, 'Document re-indexing completed'));
});

const removeDocument = asyncHandler(async (req, res) => {
  const result = await assistantService.deleteDocument({
    companyId: req.user.companyId,
    documentId: req.params.id,
  });

  res
    .status(200)
    .json(new ApiResponse(200, result, 'Document deleted from knowledge base'));
});

module.exports = {
  chat,
  listConversations,
  getConversation,
  removeConversation,
  uploadDocument,
  listDocuments,
  reindexDocument,
  removeDocument,
};
