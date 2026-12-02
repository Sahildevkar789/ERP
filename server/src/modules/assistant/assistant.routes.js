const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const { assistantChatLimiter } = require('../../middleware/rateLimiter');
const validate = require('../../middleware/validate');
const {
  uploadAssistantDocument,
  validateAssistantDocumentSignature,
} = require('../../middleware/upload');
const {
  chatSchema,
  listConversationsSchema,
  conversationIdParamSchema,
  uploadDocumentSchema,
  documentIdParamSchema,
} = require('./assistant.validator');
const assistantController = require('./assistant.controller');

const router = express.Router();

router.use(authenticate);

router.post(
  '/chat',
  csrfProtection,
  assistantChatLimiter,
  authorize('assistant', 'create'),
  validate(chatSchema),
  assistantController.chat
);

router.get(
  '/conversations',
  authorize('assistant', 'read'),
  validate(listConversationsSchema),
  assistantController.listConversations
);

router.get(
  '/conversations/:id',
  authorize('assistant', 'read'),
  validate(conversationIdParamSchema),
  assistantController.getConversation
);

router.delete(
  '/conversations/:id',
  csrfProtection,
  authorize('assistant', 'read'),
  validate(conversationIdParamSchema),
  assistantController.removeConversation
);

router.post(
  '/documents/upload',
  csrfProtection,
  authorize('assistant', 'update'),
  uploadAssistantDocument.single('file'),
  validateAssistantDocumentSignature,
  validate(uploadDocumentSchema),
  assistantController.uploadDocument
);

router.get(
  '/documents',
  authorize('assistant', 'read'),
  assistantController.listDocuments
);

router.post(
  '/documents/:id/reindex',
  csrfProtection,
  authorize('assistant', 'update'),
  validate(documentIdParamSchema),
  assistantController.reindexDocument
);

router.delete(
  '/documents/:id',
  csrfProtection,
  authorize('assistant', 'deactivate'),
  validate(documentIdParamSchema),
  assistantController.removeDocument
);

module.exports = router;
