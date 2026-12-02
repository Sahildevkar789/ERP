const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const objectIdSchema = z.string().regex(objectIdRegex, 'Invalid ID format');

const chatSchema = {
  body: z.object({
    message: z
      .string({ required_error: 'Message is required' })
      .trim()
      .min(1, 'Message cannot be empty')
      .max(2000, 'Message cannot exceed 2000 characters'),
    conversationId: objectIdSchema.optional(),
    requestedTools: z.array(z.string().trim().min(1).max(80)).max(6).optional(),
    includeDocs: z.boolean().optional(),
  }),
};

const listConversationsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
};

const conversationIdParamSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
};

const uploadDocumentSchema = {
  body: z.object({
    title: z.string().trim().max(180).optional(),
  }),
};

const documentIdParamSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
};

module.exports = {
  chatSchema,
  listConversationsSchema,
  conversationIdParamSchema,
  uploadDocumentSchema,
  documentIdParamSchema,
};
