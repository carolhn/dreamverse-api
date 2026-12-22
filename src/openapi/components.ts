import type { OpenAPIV3 } from 'openapi-types';

function errorResponse(description: string): OpenAPIV3.ResponseObject {
  return {
    description,
    content: {
      'application/json': {
        schema: {
          $ref: '#/components/schemas/ErrorResponse',
        },
      },
    },
  };
}

export const components: OpenAPIV3.ComponentsObject = {
  securitySchemes: {
    bearerAuth: {
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Supabase Auth access token.',
    },
  },

  schemas: {
    ErrorResponse: {
      type: 'object',
      required: ['error'],
      properties: {
        error: {
          type: 'object',
          required: ['code', 'message'],
          properties: {
            code: {
              type: 'string',
              example: 'VALIDATION_ERROR',
            },
            message: {
              type: 'string',
              example: 'Invalid request body.',
            },
          },
        },
      },
    },

    MessageResponse: {
      type: 'object',
      required: ['message'],
      properties: {
        message: {
          type: 'string',
        },
      },
    },

    User: {
      type: 'object',
      required: ['id', 'email', 'firstName', 'lastName', 'avatarUrl'],
      properties: {
        id: {
          type: 'string',
          format: 'uuid',
        },
        email: {
          type: 'string',
          format: 'email',
          maxLength: 255,
          example: 'user@example.com',
        },
        firstName: {
          type: 'string',
          maxLength: 100,
          example: 'Caroline',
        },
        lastName: {
          type: 'string',
          maxLength: 100,
          nullable: true,
          example: 'Nunes',
        },
        avatarUrl: {
          type: 'string',
          format: 'uri',
          nullable: true,
          example: 'https://example.com/avatar.png',
        },
      },
    },

    Session: {
      type: 'object',
      required: ['accessToken', 'refreshToken'],
      properties: {
        accessToken: {
          type: 'string',
          example: 'example-access-token',
        },
        refreshToken: {
          type: 'string',
          example: 'example-refresh-token',
        },
        expiresAt: {
          type: 'integer',
          format: 'int64',
          description: 'Session expiration as a Unix timestamp in seconds.',
          example: 1800000000,
        },
      },
    },

    ConversationMessage: {
      type: 'object',
      required: ['role', 'content'],
      properties: {
        role: {
          type: 'string',
          enum: ['user', 'assistant'],
          example: 'user',
        },
        content: {
          type: 'string',
          minLength: 1,
          maxLength: 500,
          example: 'It was my mother who caught me.',
        },
      },
    },

    DreamContent: {
      type: 'string',
      minLength: 10,
      maxLength: 2000,
      example: 'I dreamed that I was falling from a high place and my mother caught me.',
    },

    DreamInterpretation: {
      type: 'object',
      required: ['summary', 'emotions', 'followUpQuestion'],
      properties: {
        summary: {
          type: 'string',
          minLength: 1,
          maxLength: 4000,
          example: 'Falling may symbolize vulnerability or a sense of losing control.',
        },
        emotions: {
          type: 'array',
          maxItems: 5,
          items: {
            type: 'string',
            minLength: 1,
            maxLength: 100,
          },
          example: ['Fear', 'Safety', 'Relief'],
        },
        followUpQuestion: {
          type: 'string',
          minLength: 1,
          maxLength: 500,
          example: 'Who was the person who caught you?',
        },
      },
    },

    DreamInterpretationResult: {
      type: 'object',
      required: ['title', 'interpretation'],
      properties: {
        title: {
          type: 'string',
          minLength: 1,
          maxLength: 255,
          example: 'Falling and protection',
        },
        interpretation: {
          $ref: '#/components/schemas/DreamInterpretation',
        },
      },
    },

    DreamSource: {
      type: 'string',
      enum: ['text', 'audio'],
      example: 'text',
    },

    DreamDate: {
      type: 'string',
      format: 'date',
      nullable: true,
      example: '2026-12-22',
    },

    DreamSummary: {
      type: 'object',
      required: ['id', 'title', 'source', 'dreamedAt', 'savedAt'],
      properties: {
        id: {
          type: 'string',
          format: 'uuid',
        },
        title: {
          type: 'string',
          maxLength: 255,
          example: 'Falling and protection',
        },
        source: {
          $ref: '#/components/schemas/DreamSource',
        },
        dreamedAt: {
          $ref: '#/components/schemas/DreamDate',
        },
        savedAt: {
          type: 'string',
          format: 'date-time',
          example: '2026-12-22T10:00:00.000Z',
        },
      },
    },

    SavedConversationMessage: {
      allOf: [
        {
          $ref: '#/components/schemas/ConversationMessage',
        },
        {
          type: 'object',
          required: ['id'],
          properties: {
            id: {
              type: 'string',
              format: 'uuid',
            },
          },
        },
      ],
    },

    SavedDream: {
      allOf: [
        {
          $ref: '#/components/schemas/DreamSummary',
        },
        {
          type: 'object',
          required: ['content', 'interpretation', 'history'],
          properties: {
            content: {
              $ref: '#/components/schemas/DreamContent',
            },
            interpretation: {
              $ref: '#/components/schemas/DreamInterpretation',
            },
            history: {
              type: 'array',
              items: {
                $ref: '#/components/schemas/SavedConversationMessage',
              },
            },
          },
        },
      ],
    },

    Pagination: {
      type: 'object',
      required: ['total', 'limit', 'offset'],
      properties: {
        total: {
          type: 'integer',
          minimum: 0,
          example: 45,
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          example: 20,
        },
        offset: {
          type: 'integer',
          minimum: 0,
          example: 0,
        },
      },
    },

    DreamList: {
      type: 'object',
      required: ['dreams', 'pagination'],
      properties: {
        dreams: {
          type: 'array',
          items: {
            $ref: '#/components/schemas/DreamSummary',
          },
        },
        pagination: {
          $ref: '#/components/schemas/Pagination',
        },
      },
    },

    ImageMimeType: {
      type: 'string',
      enum: ['image/jpeg', 'image/png'],
      example: 'image/jpeg',
    },

    ImageDraft: {
      type: 'object',
      required: ['id', 'mimeType', 'expiresAt'],
      properties: {
        id: {
          type: 'string',
          format: 'uuid',
        },
        mimeType: {
          $ref: '#/components/schemas/ImageMimeType',
        },
        expiresAt: {
          type: 'string',
          format: 'date-time',
          example: '2026-12-22T10:30:00.000Z',
        },
      },
    },

    DreamImage: {
      type: 'object',
      required: ['id', 'dreamId', 'messageId', 'mimeType', 'provider', 'model', 'createdAt'],
      properties: {
        id: {
          type: 'string',
          format: 'uuid',
        },
        dreamId: {
          type: 'string',
          format: 'uuid',
        },
        messageId: {
          type: 'string',
          format: 'uuid',
          nullable: true,
          example: null,
        },
        mimeType: {
          $ref: '#/components/schemas/ImageMimeType',
        },
        provider: {
          type: 'string',
          example: 'cloudflare',
        },
        model: {
          type: 'string',
          example: '@cf/black-forest-labs/flux-1-schnell',
        },
        createdAt: {
          type: 'string',
          format: 'date-time',
          example: '2026-12-22T10:00:00.000Z',
        },
      },
    },

    DreamImageList: {
      type: 'object',
      required: ['images'],
      properties: {
        images: {
          type: 'array',
          items: {
            $ref: '#/components/schemas/DreamImage',
          },
        },
      },
    },
  },

  responses: {
    NoContent: {
      description: 'Operation completed successfully.',
    },

    BadRequest: errorResponse('Invalid request.'),

    Unauthorized: errorResponse('Authentication is required or invalid.'),

    Forbidden: errorResponse('Access denied.'),

    NotFound: errorResponse('Resource not found.'),

    PayloadTooLarge: errorResponse('Request payload exceeds the allowed size.'),

    UnsupportedMediaType: errorResponse('Unsupported media type.'),

    UnprocessableEntity: errorResponse('Unable to process the request.'),

    TooManyRequests: errorResponse('Request or usage limit exceeded.'),

    InternalServerError: errorResponse('An unexpected error occurred.'),

    BadGateway: errorResponse('Invalid response from an external service.'),

    ServiceUnavailable: errorResponse('Service is temporarily unavailable.'),
  },
};
