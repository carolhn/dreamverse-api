import * as yup from 'yup';

export type Env = yup.InferType<typeof envSchema>;
export type SupabaseEnv = yup.InferType<typeof supabaseEnvSchema>;
export type AiEnv = yup.InferType<typeof aiEnvSchema>;
export type StorageEnv = yup.InferType<typeof storageEnvSchema>;
export type SecurityEnv = yup.InferType<typeof securityEnvSchema>;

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

const aiEnvSchema = yup.object({
  AI_USAGE_LIMIT_PERCENTAGE: yup.number().integer().min(1).max(100).default(90),

  AI_REQUEST_TIMEOUT_MS: yup.number().integer().positive().default(15000),

  AI_MAX_INPUT_CHARS: yup.number().integer().positive().default(12000),

  AI_MAX_OUTPUT_TOKENS: yup.number().integer().positive().default(2048),

  GROQ_API_KEY: yup.string().trim().required(),

  GROQ_MODEL: yup.string().default('openai/gpt-oss-20b'),

  GROQ_REQUESTS_PER_MINUTE: yup.number().integer().positive().default(10),

  GROQ_REQUESTS_PER_DAY: yup.number().integer().positive().default(100),

  GROQ_TOKENS_PER_MINUTE: yup.number().integer().positive().default(8000),

  GROQ_TOKENS_PER_DAY: yup.number().integer().positive().default(200000),

  CLOUDFLARE_ACCOUNT_ID: yup.string().trim().required(),

  CLOUDFLARE_API_TOKEN: yup.string().trim().required(),

  CLOUDFLARE_MODEL: yup.string().default('@cf/openai/gpt-oss-20b'),

  CLOUDFLARE_NEURONS_PER_DAY: yup.number().integer().positive().default(10000),

  CLOUDFLARE_INPUT_NEURONS_PER_MILLION_TOKENS: yup.number().positive().default(18182),

  CLOUDFLARE_OUTPUT_NEURONS_PER_MILLION_TOKENS: yup.number().positive().default(27273),

  AUDIO_MAX_FILE_SIZE_BYTES: yup.number().integer().positive().max(25_000_000).default(5242880),

  AUDIO_MAX_DURATION_SECONDS: yup.number().integer().positive().default(120),

  GROQ_TRANSCRIPTION_MODEL: yup.string().trim().required().default('whisper-large-v3-turbo'),

  GROQ_TRANSCRIPTION_TIMEOUT_MS: yup.number().integer().positive().default(30000),

  GROQ_TRANSCRIPTION_REQUESTS_PER_MINUTE: yup.number().integer().positive().default(10),

  GROQ_TRANSCRIPTION_REQUESTS_PER_DAY: yup.number().integer().positive().default(100),

  GROQ_AUDIO_SECONDS_PER_HOUR: yup.number().integer().positive().default(1800),

  GROQ_AUDIO_SECONDS_PER_DAY: yup.number().integer().positive().default(7200),

  CLOUDFLARE_IMAGE_MODEL: yup
    .string()
    .oneOf(['@cf/black-forest-labs/flux-1-schnell'])
    .default('@cf/black-forest-labs/flux-1-schnell'),

  CLOUDFLARE_IMAGE_TIMEOUT_MS: yup.number().integer().positive().default(60000),

  CLOUDFLARE_IMAGE_NEURONS_PER_REQUEST: yup.number().integer().min(100).default(100),
});

export function parseAiEnv(environment: NodeJS.ProcessEnv): AiEnv {
  try {
    return aiEnvSchema.validateSync(environment, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    if (error instanceof yup.ValidationError) {
      const fields = error.inner.map((issue) => issue.path);

      throw new Error(`Invalid AI configuration: ${fields.join(', ')}`, { cause: error });
    }

    throw error;
  }
}

const storageEnvSchema = yup.object({
  SUPABASE_URL: yup.string().url().required(),

  SUPABASE_SECRET_KEY: yup
    .string()
    .matches(/^sb_secret_\S+$/)
    .required(),

  SUPABASE_STORAGE_BUCKET: yup
    .string()
    .trim()
    .matches(/^[a-z0-9][a-z0-9-]{0,62}$/)
    .default('dreamverse-images')
    .required(),
});

export function parseStorageEnv(environment: NodeJS.ProcessEnv): StorageEnv {
  try {
    return storageEnvSchema.validateSync(environment, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    if (error instanceof yup.ValidationError) {
      const fields = error.inner.map((issue) => issue.path);

      throw new Error(`Invalid storage configuration: ${fields.join(', ')}`, { cause: error });
    }

    throw error;
  }
}

const securityEnvSchema = yup.object({
  CORS_ALLOWED_ORIGINS: yup
    .string()
    .trim()
    .required()
    .test('valid-origins', 'Invalid CORS origins.', (value) => {
      return value
        .split(',')
        .map((origin) => origin.trim())
        .every((origin) => {
          try {
            const url = new URL(origin);

            return ['http:', 'https:'].includes(url.protocol) && url.origin === origin;
          } catch {
            return false;
          }
        });
    }),

  AUTH_RATE_LIMIT_WINDOW_MS: yup.number().integer().positive().default(900_000),

  AUTH_RATE_LIMIT_MAX: yup.number().integer().positive().default(20),

  AI_RATE_LIMIT_WINDOW_MS: yup.number().integer().positive().default(60_000),

  AI_RATE_LIMIT_MAX: yup.number().integer().positive().default(15),
});

export function parseSecurityEnv(environment: NodeJS.ProcessEnv): SecurityEnv {
  try {
    return securityEnvSchema.validateSync(environment, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    if (error instanceof yup.ValidationError) {
      const fields = error.inner.map((issue) => issue.path);

      throw new Error(`Invalid security configuration: ${fields.join(', ')}`, { cause: error });
    }

    throw error;
  }
}
