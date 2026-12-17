import * as yup from 'yup';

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

export type InterpretDreamInput = yup.InferType<typeof interpretDreamSchema>;

export type DreamInterpretation = yup.InferType<typeof dreamInterpretationSchema>;
