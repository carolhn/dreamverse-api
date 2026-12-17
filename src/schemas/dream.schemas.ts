import * as yup from 'yup';

export type InterpretDreamInput = yup.InferType<typeof interpretDreamSchema>;
export type DreamInterpretation = yup.InferType<typeof dreamInterpretationSchema>;
export type DreamConversationInput = yup.InferType<typeof dreamConversationSchema>;
export type ConversationReply = yup.InferType<typeof conversationReplySchema>;

export const interpretDreamSchema = yup
  .object({
    content: yup
      .string()
      .transform((_value, originalValue: unknown) =>
        typeof originalValue === 'string' ? originalValue.trim() : originalValue,
      )
      .min(10)
      .max(2000)
      .required(),
  })
  .required();

export const dreamInterpretationSchema = yup
  .object({
    title: yup.string().trim().max(255).required(),

    interpretation: yup
      .object({
        summary: yup.string().trim().max(4000).required(),

        emotions: yup.array().of(yup.string().trim().max(100).required()).max(5).required(),

        followUpQuestion: yup.string().trim().max(500).required(),
      })
      .required(),
  })
  .required();

const conversationTextSchema = yup
  .string()
  .transform((_value, originalValue: unknown) =>
    typeof originalValue === 'string' ? originalValue.trim() : originalValue,
  )
  .max(500)
  .required();

export const dreamConversationSchema = yup
  .object({
    dream: yup
      .object({
        content: yup
          .string()
          .transform((_value, originalValue: unknown) =>
            typeof originalValue === 'string' ? originalValue.trim() : originalValue,
          )
          .min(10)
          .max(2000)
          .required(),

        result: dreamInterpretationSchema.strict().required(),
      })
      .required(),

    history: yup
      .array()
      .of(
        yup
          .object({
            role: yup.mixed<'user' | 'assistant'>().oneOf(['user', 'assistant']).required(),

            content: conversationTextSchema,
          })
          .required(),
      )
      .max(6)
      .required(),

    message: conversationTextSchema,
  })
  .required();

export const conversationReplySchema = yup
  .object({
    reply: yup.string().trim().max(500).required(),
  })
  .required();
