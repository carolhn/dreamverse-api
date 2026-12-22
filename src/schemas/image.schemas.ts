import * as yup from 'yup';
import { dreamIdSchema } from './dream-box.schemas.js';
import { conversationHistorySchema, interpretDreamSchema } from './dream.schemas.js';

export const imageGenerationSchema = interpretDreamSchema.shape({
  history: conversationHistorySchema,
});

export const saveImageSchema = yup
  .object({
    draftId: dreamIdSchema,
  })
  .required();

export type ImageGenerationInput = yup.InferType<typeof imageGenerationSchema>;

export type SaveImageInput = yup.InferType<typeof saveImageSchema>;
