import type { OpenAPIV3 } from 'openapi-types';

const commonResponses: OpenAPIV3.ResponsesObject = {
  400: {
    $ref: '#/components/responses/BadRequest',
  },
  401: {
    $ref: '#/components/responses/Unauthorized',
  },
  403: {
    $ref: '#/components/responses/Forbidden',
  },
  429: {
    $ref: '#/components/responses/TooManyRequests',
  },
  500: {
    $ref: '#/components/responses/InternalServerError',
  },
  503: {
    $ref: '#/components/responses/ServiceUnavailable',
  },
};

const dreamIdParameter: OpenAPIV3.ParameterObject = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'Unique identifier of the saved dream.',
  schema: {
    type: 'string',
    format: 'uuid',
  },
};

export const dreamBoxPaths: OpenAPIV3.PathsObject = {
  '/dreams': {
    post: {
      tags: ['Dream Box'],
      operationId: 'saveDream',
      summary: 'Save a dream',
      description:
        'Saves a dream, its interpretation and optional conversation history to the authenticated user’s Dream Box.',

      security: [{ bearerAuth: [] }],

      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['content', 'source', 'result'],
              properties: {
                content: {
                  $ref: '#/components/schemas/DreamContent',
                },
                source: {
                  $ref: '#/components/schemas/DreamSource',
                },
                result: {
                  $ref: '#/components/schemas/DreamInterpretationResult',
                },
                dreamedAt: {
                  $ref: '#/components/schemas/DreamDate',
                },
                history: {
                  type: 'array',
                  maxItems: 30,
                  default: [],
                  items: {
                    $ref: '#/components/schemas/ConversationMessage',
                  },
                  example: [
                    {
                      role: 'user',
                      content: 'It was my mother who caught me.',
                    },
                    {
                      role: 'assistant',
                      content: 'Your mother may symbolize protection and emotional support.',
                    },
                  ],
                },
              },
            },
          },
        },
      },

      responses: {
        201: {
          description: 'Dream saved successfully.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/SavedDream',
              },
            },
          },
        },

        ...commonResponses,

        422: {
          $ref: '#/components/responses/UnprocessableEntity',
        },
      },
    },

    get: {
      tags: ['Dream Box'],
      operationId: 'listDreams',
      summary: 'List saved dreams',
      description:
        'Returns a paginated list of dreams belonging to the authenticated user, ordered by saved date in descending order.',

      security: [{ bearerAuth: [] }],

      parameters: [
        {
          name: 'limit',
          in: 'query',
          required: false,
          description: 'Maximum number of dreams to return.',
          schema: {
            type: 'integer',
            minimum: 1,
            maximum: 50,
            default: 20,
          },
        },
        {
          name: 'offset',
          in: 'query',
          required: false,
          description: 'Number of dreams to skip.',
          schema: {
            type: 'integer',
            minimum: 0,
            default: 0,
          },
        },
      ],

      responses: {
        200: {
          description: 'Saved dreams retrieved successfully.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/DreamList',
              },
            },
          },
        },

        ...commonResponses,
      },
    },
  },

  '/dreams/{id}': {
    parameters: [dreamIdParameter],

    get: {
      tags: ['Dream Box'],
      operationId: 'getDream',
      summary: 'Get a saved dream',
      description:
        'Returns a saved dream, its interpretation and ordered conversation history. Only the owner can access the dream.',

      security: [{ bearerAuth: [] }],

      responses: {
        200: {
          description: 'Saved dream retrieved successfully.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/SavedDream',
              },
            },
          },
        },

        ...commonResponses,

        404: {
          $ref: '#/components/responses/NotFound',
        },
      },
    },

    delete: {
      tags: ['Dream Box'],
      operationId: 'deleteDream',
      summary: 'Delete a saved dream',
      description:
        'Permanently deletes a saved dream, associated conversations, messages and stored images. Only the owner can delete the dream.',

      security: [{ bearerAuth: [] }],

      responses: {
        204: {
          $ref: '#/components/responses/NoContent',
        },

        ...commonResponses,

        404: {
          $ref: '#/components/responses/NotFound',
        },
      },
    },
  },
};
