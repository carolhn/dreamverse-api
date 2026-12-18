import * as yup from 'yup';
import type { DreamSource } from '../models/dream.model.js';
import type { MessageRole } from '../models/message.model.js';
import { dreamInterpretationSchema, interpretDreamSchema } from './dream.schemas.js';
export type SaveDreamInput = yup.InferType<typeof saveDreamSchema>;
export type ListDreamsInput = yup.InferType<typeof listDreamsSchema>;

const dreamedAtSchema = yup
  .string()
  .nullable()
  .optional()
  .test('valid-date', 'Invalid dream date.', (value) => {
    if (value == null) {
      return true;
    }

    if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  });

const messageSchema = yup
  .object({
    role: yup.mixed<MessageRole>().oneOf(['user', 'assistant']).required(),

    content: yup
      .string()
      .transform((_value, originalValue: unknown) =>
        typeof originalValue === 'string' ? originalValue.trim() : originalValue,
      )
      .max(500)
      .required(),
  })
  .required();

export const saveDreamSchema = interpretDreamSchema.shape({
  source: yup.mixed<DreamSource>().oneOf(['text', 'audio']).required(),

  result: dreamInterpretationSchema.strict().required(),

  dreamedAt: dreamedAtSchema,

  history: yup.array().of(messageSchema).max(30).default([]),
});

export const listDreamsSchema = yup
  .object({
    limit: yup.number().integer().min(1).max(50).default(20),

    offset: yup.number().integer().min(0).default(0),
  })
  .required();

export const dreamIdSchema = yup.string().uuid().required();
