import * as yup from 'yup';

const envSchema = yup.object({
  NODE_ENV: yup.string().oneOf(['development', 'test', 'production']).default('development'),

  APP_ENV: yup.string().oneOf(['dev', 'qa', 'prod']).required(),

  PORT: yup
    .number()
    .typeError('PORT must be a valid number')
    .integer()
    .min(1)
    .max(65535)
    .default(3333),
});

export type Env = yup.InferType<typeof envSchema>;

export function parseEnv(environment: NodeJS.ProcessEnv): Env {
  return envSchema.validateSync(
    {
      NODE_ENV: environment.NODE_ENV,
      APP_ENV: environment.APP_ENV,
      PORT: environment.PORT,
    },
    {
      abortEarly: false,
      stripUnknown: true,
    },
  );
}
