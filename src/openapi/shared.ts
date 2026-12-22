import type { OpenAPIV3 } from 'openapi-types';

export const commonResponses: OpenAPIV3.ResponsesObject = {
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

export const dreamIdParameter: OpenAPIV3.ParameterObject = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'Unique identifier of the saved dream.',
  schema: {
    type: 'string',
    format: 'uuid',
  },
};
