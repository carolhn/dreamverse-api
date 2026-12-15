import * as yup from 'yup';

export type Env = yup.InferType<typeof envSchema>;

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

const databaseUrlSchema = yup
  .string()
  .required()
  .test('postgresql-url', 'Invalid PostgreSQL URL', (value) => {
    try {
      const url = new URL(value);

      return (
        ['postgresql:', 'postgres:'].includes(url.protocol) &&
        Boolean(url.hostname) &&
        Boolean(url.username) &&
        Boolean(url.password) &&
        url.pathname.length > 1
      );
    } catch {
      return false;
    }
  });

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

export function parseDatabaseEnv(environment: NodeJS.ProcessEnv) {
  const databaseUrl = environment.DATABASE_URL;

  if (!databaseUrl || !databaseUrlSchema.isValidSync(databaseUrl)) {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL');
  }

  return {
    DATABASE_URL: databaseUrl,
  };
}

const supabaseEnvSchema = yup.object({
  SUPABASE_URL: yup.string().url().required(),
  SUPABASE_PUBLISHABLE_KEY: yup
    .string()
    .matches(/^sb_publishable_.+$/)
    .required(),
});

export type SupabaseEnv = yup.InferType<typeof supabaseEnvSchema>;

export function parseSupabaseEnv(environment: NodeJS.ProcessEnv): SupabaseEnv {
  return supabaseEnvSchema.validateSync(
    {
      SUPABASE_URL: environment.SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY: environment.SUPABASE_PUBLISHABLE_KEY,
    },
    {
      abortEarly: false,
      stripUnknown: true,
    },
  );
}
