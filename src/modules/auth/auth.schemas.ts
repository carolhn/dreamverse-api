import * as yup from 'yup';

export type RegisterInput = yup.InferType<typeof registerSchema>;
export type LoginInput = yup.InferType<typeof loginSchema>;
export type ForgotPasswordInput = yup.InferType<typeof forgotPasswordSchema>;
export type ResetPasswordInput = yup.InferType<typeof resetPasswordSchema>;
export type RefreshSessionInput = yup.InferType<typeof refreshSessionSchema>;
export type LogoutInput = yup.InferType<typeof logoutSchema>;

const emailSchema = yup.string().trim().email().max(255).required();

const passwordSchema = yup.string().min(8).required();

export const registerSchema = yup
  .object({
    firstName: yup.string().trim().max(100).required(),
    lastName: yup.string().trim().max(100).nullable().optional(),
    email: emailSchema,
    password: passwordSchema,
  })
  .required();

export const loginSchema = yup
  .object({
    email: emailSchema,
    password: yup.string().required(),
  })
  .required();

export const forgotPasswordSchema = yup
  .object({
    email: emailSchema,
  })
  .required();

export const refreshSessionSchema = yup
  .object({
    refreshToken: yup.string().required(),
  })
  .required();

export const logoutSchema = refreshSessionSchema.shape({
  accessToken: yup.string().required(),
});

export const resetPasswordSchema = logoutSchema.shape({
  password: passwordSchema,
});
