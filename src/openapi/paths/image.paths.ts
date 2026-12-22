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

const draftIdParameter: OpenAPIV3.ParameterObject = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'Unique identifier of the temporary image.',
  schema: {
    type: 'string',
    format: 'uuid',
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

const imageIdParameter: OpenAPIV3.ParameterObject = {
  name: 'imageId',
  in: 'path',
  required: true,
  description: 'Unique identifier of the saved image.',
  schema: {
    type: 'string',
    format: 'uuid',
  },
};

const imageResponse: OpenAPIV3.ResponseObject = {
  description: 'Image retrieved successfully.',
  content: {
    'image/jpeg': {
      schema: {
        type: 'string',
        format: 'binary',
      },
    },
    'image/png': {
      schema: {
        type: 'string',
        format: 'binary',
      },
    },
  },
};

export const imagePaths: OpenAPIV3.PathsObject = {
  '/dreams/images/generate': {
    post: {
      tags: ['Dream Images'],
      operationId: 'generateDreamImage',
      summary: 'Generate a dream image',
      description:
        'Generates an image based on the dream and recent conversation history. The image is stored temporarily in memory for up to 30 minutes. Each user can have up to three temporary images.',

      security: [{ bearerAuth: [] }],

      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['content', 'history'],
              properties: {
                content: {
                  $ref: '#/components/schemas/DreamContent',
                },
                history: {
                  type: 'array',
                  maxItems: 6,
                  items: {
                    $ref: '#/components/schemas/ConversationMessage',
                  },
                  example: [
                    {
                      role: 'user',
                      content: 'My mother caught me while I was falling through the clouds.',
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
          description: 'Temporary image generated successfully.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/ImageDraft',
              },
            },
          },
        },

        ...commonResponses,

        502: {
          $ref: '#/components/responses/BadGateway',
        },
      },
    },
  },

  '/dreams/images/drafts/{id}': {
    parameters: [draftIdParameter],

    get: {
      tags: ['Dream Images'],
      operationId: 'getImageDraft',
      summary: 'Retrieve a temporary image',
      description:
        'Returns the binary content of a temporary image belonging to the authenticated user. Expired or unavailable images cannot be retrieved.',

      security: [{ bearerAuth: [] }],

      responses: {
        200: imageResponse,

        ...commonResponses,

        404: {
          $ref: '#/components/responses/NotFound',
        },

        502: {
          $ref: '#/components/responses/BadGateway',
        },
      },
    },

    delete: {
      tags: ['Dream Images'],
      operationId: 'discardImageDraft',
      summary: 'Discard a temporary image',
      description:
        'Removes a temporary image belonging to the authenticated user. The operation also succeeds when the image is already unavailable.',

      security: [{ bearerAuth: [] }],

      responses: {
        204: {
          $ref: '#/components/responses/NoContent',
        },

        ...commonResponses,
      },
    },
  },

  '/dreams/{id}/images': {
    parameters: [dreamIdParameter],

    post: {
      tags: ['Dream Images'],
      operationId: 'saveDreamImage',
      summary: 'Save an image to a dream',
      description:
        'Stores a temporary image in private Supabase Storage and associates it with a saved dream. The temporary image is discarded after successful persistence. Repeating the request for the same dream and image returns the existing image.',

      security: [{ bearerAuth: [] }],

      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['draftId'],
              properties: {
                draftId: {
                  type: 'string',
                  format: 'uuid',
                  description: 'Identifier of the generated temporary image.',
                },
              },
            },
          },
        },
      },

      responses: {
        201: {
          description: 'Dream image saved successfully.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/DreamImage',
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

    get: {
      tags: ['Dream Images'],
      operationId: 'listDreamImages',
      summary: 'List saved dream images',
      description:
        'Returns image metadata associated with a saved dream belonging to the authenticated user, ordered by creation date in ascending order.',

      security: [{ bearerAuth: [] }],

      responses: {
        200: {
          description: 'Dream images retrieved successfully.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/DreamImageList',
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
  },

  '/dreams/{id}/images/{imageId}': {
    parameters: [dreamIdParameter, imageIdParameter],

    get: {
      tags: ['Dream Images'],
      operationId: 'getDreamImage',
      summary: 'Retrieve a saved dream image',
      description:
        'Returns the binary content of a saved image from private Supabase Storage. Only the dream owner can access the image.',

      security: [{ bearerAuth: [] }],

      responses: {
        200: imageResponse,

        ...commonResponses,

        404: {
          $ref: '#/components/responses/NotFound',
        },

        502: {
          $ref: '#/components/responses/BadGateway',
        },
      },
    },

    delete: {
      tags: ['Dream Images'],
      operationId: 'deleteDreamImage',
      summary: 'Delete a saved dream image',
      description:
        'Permanently removes a saved image from Supabase Storage and its associated database record without deleting the dream.',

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
