import * as yup from 'yup';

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

export function parseDatabaseEnv(environment: NodeJS.ProcessEnv) {
  const databaseUrl = environment.DATABASE_URL;

  if (!databaseUrl || !databaseUrlSchema.isValidSync(databaseUrl)) {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL');
  }

  return {
    DATABASE_URL: databaseUrl,
  };
}
