import type { OpenAPIV3 } from 'openapi-types';

const emailSchema: OpenAPIV3.SchemaObject = {
  type: 'string',
  format: 'email',
  maxLength: 255,
  example: 'user@example.com',
};

const passwordSchema: OpenAPIV3.SchemaObject = {
  type: 'string',
  format: 'password',
  minLength: 8,
  example: 'ExamplePassword123!',
};

const accessTokenSchema: OpenAPIV3.SchemaObject = {
  type: 'string',
  minLength: 1,
  example: 'example-access-token',
};

const refreshTokenSchema: OpenAPIV3.SchemaObject = {
  type: 'string',
  minLength: 1,
  example: 'example-refresh-token',
};

function schemaRef(name: string): OpenAPIV3.ReferenceObject {
  return {
    $ref: `#/components/schemas/${name}`,
  };
}

function responseRef(name: string): OpenAPIV3.ReferenceObject {
  return {
    $ref: `#/components/responses/${name}`,
  };
}

function jsonBody(
  properties: Record<string, OpenAPIV3.SchemaObject>,
  required: string[],
): OpenAPIV3.RequestBodyObject {
  return {
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          required,
          properties,
        },
      },
    },
  };
}

function jsonResponse(
  description: string,
  schema: OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject,
): OpenAPIV3.ResponseObject {
  return {
    description,
    content: {
      'application/json': {
        schema,
      },
    },
  };
}

export const authPaths: OpenAPIV3.PathsObject = {
  '/auth/register': {
    post: {
      tags: ['Authentication'],
      operationId: 'register',
      summary: 'Register a new user',
      description:
        'Creates an authentication account and requests email confirmation. The response does not disclose whether the email is already registered.',

      requestBody: jsonBody(
        {
          firstName: {
            type: 'string',
            minLength: 1,
            maxLength: 100,
            example: 'Caroline',
          },
          lastName: {
            type: 'string',
            maxLength: 100,
            nullable: true,
            example: 'Nunes',
          },
          email: emailSchema,
          password: passwordSchema,
        },
        ['firstName', 'email', 'password'],
      ),

      responses: {
        202: jsonResponse('Registration request accepted.', {
          type: 'object',
          required: ['message'],
          properties: {
            message: {
              type: 'string',
              example: 'If registration is successful, a confirmation email will be sent.',
            },
          },
        }),
        400: responseRef('BadRequest'),
        429: responseRef('TooManyRequests'),
        500: responseRef('InternalServerError'),
        503: responseRef('ServiceUnavailable'),
      },
    },
  },

  '/auth/login': {
    post: {
      tags: ['Authentication'],
      operationId: 'login',
      summary: 'Sign in with email and password',
      description: 'Authenticates a user and synchronizes the associated DreamVerse profile.',

      requestBody: jsonBody(
        {
          email: emailSchema,
          password: {
            type: 'string',
            format: 'password',
            minLength: 1,
            example: 'ExamplePassword123!',
          },
        },
        ['email', 'password'],
      ),

      responses: {
        200: jsonResponse('Authentication successful.', {
          type: 'object',
          required: ['user', 'session'],
          properties: {
            user: schemaRef('User'),
            session: schemaRef('Session'),
          },
        }),
        400: responseRef('BadRequest'),
        401: responseRef('Unauthorized'),
        403: responseRef('Forbidden'),
        422: responseRef('UnprocessableEntity'),
        429: responseRef('TooManyRequests'),
        500: responseRef('InternalServerError'),
        503: responseRef('ServiceUnavailable'),
      },
    },
  },

  '/auth/logout': {
    post: {
      tags: ['Authentication'],
      operationId: 'logout',
      summary: 'Sign out',
      description: 'Terminates the current authentication session.',

      requestBody: jsonBody(
        {
          accessToken: accessTokenSchema,
          refreshToken: refreshTokenSchema,
        },
        ['accessToken', 'refreshToken'],
      ),

      responses: {
        204: responseRef('NoContent'),
        400: responseRef('BadRequest'),
        401: responseRef('Unauthorized'),
        429: responseRef('TooManyRequests'),
        500: responseRef('InternalServerError'),
        503: responseRef('ServiceUnavailable'),
      },
    },
  },

  '/auth/refresh': {
    post: {
      tags: ['Authentication'],
      operationId: 'refreshSession',
      summary: 'Refresh an authentication session',
      description: 'Obtains a refreshed session using a valid refresh token.',

      requestBody: jsonBody(
        {
          refreshToken: refreshTokenSchema,
        },
        ['refreshToken'],
      ),

      responses: {
        200: jsonResponse('Session refreshed successfully.', {
          type: 'object',
          required: ['session'],
          properties: {
            session: schemaRef('Session'),
          },
        }),
        400: responseRef('BadRequest'),
        401: responseRef('Unauthorized'),
        403: responseRef('Forbidden'),
        429: responseRef('TooManyRequests'),
        500: responseRef('InternalServerError'),
        503: responseRef('ServiceUnavailable'),
      },
    },
  },

  '/auth/forgot-password': {
    post: {
      tags: ['Authentication'],
      operationId: 'forgotPassword',
      summary: 'Request password recovery',
      description:
        'Requests a password recovery email without disclosing whether the account exists.',

      requestBody: jsonBody(
        {
          email: emailSchema,
        },
        ['email'],
      ),

      responses: {
        202: jsonResponse('Password recovery request accepted.', {
          type: 'object',
          required: ['message'],
          properties: {
            message: {
              type: 'string',
              example: 'If the account exists, a password recovery email will be sent.',
            },
          },
        }),
        400: responseRef('BadRequest'),
        429: responseRef('TooManyRequests'),
        500: responseRef('InternalServerError'),
        503: responseRef('ServiceUnavailable'),
      },
    },
  },

  '/auth/reset-password': {
    post: {
      tags: ['Authentication'],
      operationId: 'resetPassword',
      summary: 'Reset the user password',
      description: 'Updates the password using a valid recovery session.',

      requestBody: jsonBody(
        {
          accessToken: accessTokenSchema,
          refreshToken: refreshTokenSchema,
          password: passwordSchema,
        },
        ['accessToken', 'refreshToken', 'password'],
      ),

      responses: {
        204: responseRef('NoContent'),
        400: responseRef('BadRequest'),
        401: responseRef('Unauthorized'),
        403: responseRef('Forbidden'),
        429: responseRef('TooManyRequests'),
        500: responseRef('InternalServerError'),
        503: responseRef('ServiceUnavailable'),
      },
    },
  },

  '/auth/me': {
    get: {
      tags: ['Authentication'],
      operationId: 'getAuthenticatedUser',
      summary: 'Get the authenticated user',
      description:
        'Retrieves and synchronizes the user profile, including users authenticated through Google OAuth.',

      security: [{ bearerAuth: [] }],

      responses: {
        200: jsonResponse('Authenticated user profile.', schemaRef('User')),
        401: responseRef('Unauthorized'),
        403: responseRef('Forbidden'),
        422: responseRef('UnprocessableEntity'),
        429: responseRef('TooManyRequests'),
        500: responseRef('InternalServerError'),
        503: responseRef('ServiceUnavailable'),
      },
    },

    delete: {
      tags: ['Authentication'],
      operationId: 'deleteAccount',
      summary: 'Permanently delete the authenticated account',
      description:
        'Permanently deletes the user account, saved dreams, conversations, messages, generated images, and authentication identity. Incomplete deletion requests can be retried while a valid access token is available.',

      security: [{ bearerAuth: [] }],

      responses: {
        204: responseRef('NoContent'),
        401: responseRef('Unauthorized'),
        403: responseRef('Forbidden'),
        429: responseRef('TooManyRequests'),
        500: responseRef('InternalServerError'),
        503: responseRef('ServiceUnavailable'),
      },
    },
  },
};
