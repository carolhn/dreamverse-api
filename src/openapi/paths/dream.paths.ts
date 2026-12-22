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
  502: {
    $ref: '#/components/responses/BadGateway',
  },
  503: {
    $ref: '#/components/responses/ServiceUnavailable',
  },
};

export const dreamPaths: OpenAPIV3.PathsObject = {
  '/dreams/interpret': {
    post: {
      tags: ['Dreams'],
      operationId: 'interpretDream',
      summary: 'Interpret a dream',
      description:
        'Generates a symbolic dream interpretation, possible emotions and a follow-up question. Interpretations are presented as possibilities, not established facts or medical diagnoses. The dream is not saved automatically.',

      security: [{ bearerAuth: [] }],

      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['content'],
              properties: {
                content: {
                  $ref: '#/components/schemas/DreamContent',
                },
              },
            },
          },
        },
      },

      responses: {
        200: {
          description: 'Dream interpreted successfully.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/DreamInterpretationResult',
              },
            },
          },
        },

        ...commonResponses,
      },
    },
  },

  '/dreams/transcribe': {
    post: {
      tags: ['Dreams'],
      operationId: 'transcribeDream',
      summary: 'Transcribe a dream audio recording',
      description:
        'Converts an audio recording into text without interpreting or saving the dream automatically. The default limits are 5 MiB and 120 seconds, configurable per environment.',

      security: [{ bearerAuth: [] }],

      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              required: ['audio'],
              additionalProperties: false,
              properties: {
                audio: {
                  type: 'string',
                  format: 'binary',
                  description:
                    'A single audio file. Supported formats include WebM, OGG, WAV, MP3, MP4 audio, M4A and FLAC. Files containing video tracks are not allowed.',
                },
              },
            },
          },
        },
      },

      responses: {
        200: {
          description: 'Audio transcribed successfully.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text'],
                properties: {
                  text: {
                    type: 'string',
                    example:
                      'I dreamed that I was falling from a high place and someone caught me.',
                  },
                },
              },
            },
          },
        },

        ...commonResponses,

        413: {
          $ref: '#/components/responses/PayloadTooLarge',
        },

        415: {
          $ref: '#/components/responses/UnsupportedMediaType',
        },
      },
    },
  },

  '/dreams/converse': {
    post: {
      tags: ['Dreams'],
      operationId: 'converseAboutDream',
      summary: 'Continue a dream conversation',
      description:
        'Generates an AI reply using the original dream, its interpretation, up to six recent conversation messages and the latest user message. The conversation is not saved automatically.',

      security: [{ bearerAuth: [] }],

      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['dream', 'history', 'message'],
              properties: {
                dream: {
                  type: 'object',
                  required: ['content', 'result'],
                  properties: {
                    content: {
                      $ref: '#/components/schemas/DreamContent',
                    },
                    result: {
                      $ref: '#/components/schemas/DreamInterpretationResult',
                    },
                  },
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
                      content: 'It was my mother who caught me.',
                    },
                    {
                      role: 'assistant',
                      content: 'Your mother may symbolize protection and emotional support.',
                    },
                  ],
                },

                message: {
                  type: 'string',
                  minLength: 1,
                  maxLength: 500,
                  example: 'Why did I feel so safe when she appeared?',
                },
              },
            },
          },
        },
      },

      responses: {
        200: {
          description: 'Conversation reply generated successfully.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['reply'],
                properties: {
                  reply: {
                    type: 'string',
                    minLength: 1,
                    maxLength: 500,
                    example:
                      'This feeling may be related to the trust and support you associate with her presence.',
                  },
                },
              },
            },
          },
        },

        ...commonResponses,
      },
    },
  },
};
