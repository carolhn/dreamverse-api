import { components } from './components.js';
import { authPaths } from './paths/auth.paths.js';
import { dreamBoxPaths } from './paths/dream-box.paths.js';
import { dreamPaths } from './paths/dream.paths.js';
import { imagePaths } from './paths/image.paths.js';
import type { OpenAPIV3 } from 'openapi-types';

export const openApiDocument: OpenAPIV3.Document = {
  openapi: '3.0.3',

  info: {
    title: 'DreamVerse API',
    description: 'REST API for DreamVerse, an AI-powered dream interpretation platform.',
    version: '0.1.0',
    license: {
      name: 'MIT',
      url: 'https://opensource.org/licenses/MIT',
    },
  },

  servers: [
    {
      url: '/',
      description: 'Current environment',
    },
  ],

  tags: [
    {
      name: 'Authentication',
    },
    {
      name: 'Dreams',
    },
    {
      name: 'Dream Box',
    },
    {
      name: 'Dream Images',
    },
  ],

  components,

  paths: {
    ...authPaths,
    ...dreamPaths,
    ...dreamBoxPaths,
    ...imagePaths,
  },
};
