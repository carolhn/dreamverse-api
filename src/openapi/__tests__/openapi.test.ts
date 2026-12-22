import SwaggerParser from '@apidevtools/swagger-parser';
import { describe, expect, it } from 'vitest';
import { openApiDocument } from '../index.js';

const expectedOperations = [
  // Authentication
  {
    path: '/auth/register',
    method: 'post',
    status: 202,
    authenticated: false,
  },
  {
    path: '/auth/login',
    method: 'post',
    status: 200,
    authenticated: false,
  },
  {
    path: '/auth/logout',
    method: 'post',
    status: 204,
    authenticated: false,
  },
  {
    path: '/auth/refresh',
    method: 'post',
    status: 200,
    authenticated: false,
  },
  {
    path: '/auth/forgot-password',
    method: 'post',
    status: 202,
    authenticated: false,
  },
  {
    path: '/auth/reset-password',
    method: 'post',
    status: 204,
    authenticated: false,
  },
  {
    path: '/auth/me',
    method: 'get',
    status: 200,
    authenticated: true,
  },
  {
    path: '/auth/me',
    method: 'delete',
    status: 204,
    authenticated: true,
  },

  // Dreams
  {
    path: '/dreams/interpret',
    method: 'post',
    status: 200,
    authenticated: true,
  },
  {
    path: '/dreams/transcribe',
    method: 'post',
    status: 200,
    authenticated: true,
  },
  {
    path: '/dreams/converse',
    method: 'post',
    status: 200,
    authenticated: true,
  },

  // Dream Box
  {
    path: '/dreams',
    method: 'post',
    status: 201,
    authenticated: true,
  },
  {
    path: '/dreams',
    method: 'get',
    status: 200,
    authenticated: true,
  },
  {
    path: '/dreams/{id}',
    method: 'get',
    status: 200,
    authenticated: true,
  },
  {
    path: '/dreams/{id}',
    method: 'delete',
    status: 204,
    authenticated: true,
  },

  // Dream Images
  {
    path: '/dreams/images/generate',
    method: 'post',
    status: 201,
    authenticated: true,
  },
  {
    path: '/dreams/images/drafts/{id}',
    method: 'get',
    status: 200,
    authenticated: true,
  },
  {
    path: '/dreams/images/drafts/{id}',
    method: 'delete',
    status: 204,
    authenticated: true,
  },
  {
    path: '/dreams/{id}/images',
    method: 'post',
    status: 201,
    authenticated: true,
  },
  {
    path: '/dreams/{id}/images',
    method: 'get',
    status: 200,
    authenticated: true,
  },
  {
    path: '/dreams/{id}/images/{imageId}',
    method: 'get',
    status: 200,
    authenticated: true,
  },
  {
    path: '/dreams/{id}/images/{imageId}',
    method: 'delete',
    status: 204,
    authenticated: true,
  },
] as const;

const methods = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'] as const;

describe('OpenAPI Documentation', () => {
  describe('Specification validation', () => {
    it('should define a valid OpenAPI specification', async () => {
      await expect(
        SwaggerParser.validate(structuredClone(openApiDocument), {
          resolve: {
            external: false,
          },
        }),
      ).resolves.toBeDefined();
    });

    it('should define the expected API metadata', () => {
      expect(openApiDocument.openapi).toBe('3.0.3');

      expect(openApiDocument.info).toMatchObject({
        title: 'DreamVerse API',
        version: '0.1.0',
      });
    });

    it('should use the current environment as the API server', () => {
      expect(openApiDocument.servers).toEqual([
        {
          url: '/',
          description: 'Current environment',
        },
      ]);
    });

    it('should define all documentation tags', () => {
      expect(openApiDocument.tags?.map((tag) => tag.name)).toEqual([
        'Authentication',
        'Dreams',
        'Dream Box',
        'Dream Images',
      ]);
    });
  });

  describe('Authentication configuration', () => {
    it('should define the Bearer JWT security scheme', () => {
      expect(openApiDocument.components?.securitySchemes?.bearerAuth).toMatchObject({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      });
    });

    it('should not require authentication globally', () => {
      expect(openApiDocument.security ?? []).toEqual([]);
    });
  });

  describe('Documented operations', () => {
    it('should document exactly the expected API operations', () => {
      const documentedOperations = Object.entries(openApiDocument.paths).flatMap(
        ([path, pathItem]) =>
          methods.filter((method) => pathItem?.[method]).map((method) => `${method} ${path}`),
      );

      const expected = expectedOperations.map(({ method, path }) => `${method} ${path}`);

      expect(documentedOperations.sort()).toEqual(expected.sort());

      expect(documentedOperations).toHaveLength(22);
    });

    it.each(expectedOperations)(
      'should correctly document $method $path',
      ({ path, method, status, authenticated }) => {
        const operation = openApiDocument.paths[path]?.[method];

        expect(operation).toBeDefined();

        expect(operation?.operationId).toEqual(expect.any(String));

        expect(operation?.summary).toEqual(expect.any(String));

        expect(operation?.responses[status]).toBeDefined();

        expect(operation?.security ?? []).toEqual(authenticated ? [{ bearerAuth: [] }] : []);
      },
    );

    it('should define unique operation identifiers', () => {
      const operationIds = expectedOperations.map(
        ({ path, method }) => openApiDocument.paths[path]?.[method]?.operationId,
      );

      expect(new Set(operationIds).size).toBe(expectedOperations.length);
    });
  });
});
