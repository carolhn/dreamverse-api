import * as yup from 'yup';

import { dreamIdSchema } from './dream-box.schemas.js';
import { dreamConversationSchema, interpretDreamSchema } from './dream.schemas.js';

export const imageGenerationSchema = interpretDreamSchema.concat(
  dreamConversationSchema.pick(['history']),
);

export const saveImageSchema = yup
  .object({
    draftId: dreamIdSchema,
  })
  .required();

export type ImageGenerationInput = yup.InferType<typeof imageGenerationSchema>;

export type SaveImageInput = yup.InferType<typeof saveImageSchema>;
