import { beforeEach, describe, expect, it } from 'vitest';
import { createImageDraftService } from '../image-draft.service.js';
import type { AiImageResponse } from '../../types/ai.types.js';

const MINUTE_MS = 60_000;
const DRAFT_TTL_MS = 30 * MINUTE_MS;
const ONE_MB = 1024 * 1024;

describe('Image Draft Service', () => {
  const userId = 'user-1';
  const anotherUserId = 'user-2';

  const image: AiImageResponse = {
    provider: 'cloudflare',
    model: '@cf/black-forest-labs/flux-1-schnell',
    buffer: Buffer.from('generated-dream-image'),
    mimeType: 'image/jpeg',
  };

  let timestamp: number;

  beforeEach(() => {
    timestamp = Date.UTC(2026, 0, 1, 12, 0, 0);
  });

  function createService() {
    return createImageDraftService(() => timestamp);
  }

  function createImage(size: number): AiImageResponse {
    return {
      ...image,
      buffer: Buffer.alloc(size),
    };
  }

  describe('Store image drafts', () => {
    it('should store an image draft for the authenticated user', () => {
      const service = createService();

      const draft = service.store(userId, image);

      expect(draft).toMatchObject({
        userId,
        image,
        expiresAt: timestamp + DRAFT_TTL_MS,
      });

      expect(draft.id).toBeDefined();
    });

    it('should generate a unique identifier for each draft', () => {
      const service = createService();

      const firstDraft = service.store(userId, image);
      const secondDraft = service.store(userId, image);

      expect(firstDraft.id).not.toBe(secondDraft.id);
    });

    it('should support PNG image drafts', () => {
      const service = createService();

      const pngImage: AiImageResponse = {
        ...image,
        mimeType: 'image/png',
      };

      const draft = service.store(userId, pngImage);

      expect(draft.image.mimeType).toBe('image/png');
    });

    it('should preserve the original image buffer', () => {
      const service = createService();

      const draft = service.store(userId, image);

      expect(draft.image.buffer).toEqual(image.buffer);
    });
  });

  describe('Retrieve image drafts', () => {
    it('should retrieve an existing image draft', () => {
      const service = createService();

      const draft = service.store(userId, image);

      expect(service.get(userId, draft.id)).toEqual(draft);
    });

    it('should reject a nonexistent image draft', () => {
      const service = createService();

      expect(() => service.get(userId, 'nonexistent-draft')).toThrow(
        expect.objectContaining({
          statusCode: 404,
          code: 'IMAGE_DRAFT_NOT_FOUND',
        }),
      );
    });

    it('should prevent users from retrieving drafts belonging to another user', () => {
      const service = createService();

      const draft = service.store(userId, image);

      expect(() => service.get(anotherUserId, draft.id)).toThrow(
        expect.objectContaining({
          statusCode: 404,
          code: 'IMAGE_DRAFT_NOT_FOUND',
        }),
      );

      expect(service.get(userId, draft.id)).toEqual(draft);
    });
  });

  describe('Draft expiration', () => {
    it('should set the expiration time to 30 minutes', () => {
      const service = createService();

      const draft = service.store(userId, image);

      expect(draft.expiresAt).toBe(timestamp + DRAFT_TTL_MS);
    });

    it('should allow access before the expiration time', () => {
      const service = createService();

      const draft = service.store(userId, image);

      timestamp += DRAFT_TTL_MS - 1;

      expect(service.get(userId, draft.id)).toEqual(draft);
    });

    it('should reject a draft at the expiration time', () => {
      const service = createService();

      const draft = service.store(userId, image);

      timestamp += DRAFT_TTL_MS;

      expect(() => service.get(userId, draft.id)).toThrow(
        expect.objectContaining({
          statusCode: 404,
          code: 'IMAGE_DRAFT_NOT_FOUND',
        }),
      );
    });

    it('should remove expired drafts without removing valid drafts', () => {
      const service = createService();

      const firstDraft = service.store(userId, image);

      timestamp += 15 * MINUTE_MS;

      const secondDraft = service.store(userId, image);

      timestamp += 15 * MINUTE_MS;

      expect(() => service.get(userId, firstDraft.id)).toThrow(
        'Temporary image not found or expired.',
      );

      expect(service.get(userId, secondDraft.id)).toEqual(secondDraft);
    });
  });

  describe('User draft limits', () => {
    it('should allow up to three drafts per user', () => {
      const service = createService();

      service.store(userId, image);
      service.store(userId, image);

      expect(() => service.store(userId, image)).not.toThrow();
    });

    it('should reject a fourth draft for the same user', () => {
      const service = createService();

      service.store(userId, image);
      service.store(userId, image);
      service.store(userId, image);

      expect(() => service.store(userId, image)).toThrow(
        expect.objectContaining({
          statusCode: 429,
          code: 'IMAGE_DRAFT_LIMIT_EXCEEDED',
        }),
      );
    });

    it('should maintain independent limits for different users', () => {
      const service = createService();

      service.store(userId, image);
      service.store(userId, image);
      service.store(userId, image);

      expect(() => service.store(anotherUserId, image)).not.toThrow();
    });

    it('should allow new drafts after previous drafts expire', () => {
      const service = createService();

      service.store(userId, image);
      service.store(userId, image);
      service.store(userId, image);

      timestamp += DRAFT_TTL_MS;

      expect(() => service.store(userId, image)).not.toThrow();
    });

    it('should allow a new draft after an existing draft is discarded', () => {
      const service = createService();

      const draft = service.store(userId, image);

      service.store(userId, image);
      service.store(userId, image);

      service.discard(userId, draft.id);

      expect(() => service.store(userId, image)).not.toThrow();
    });
  });

  describe('Global storage limits', () => {
    it('should allow up to 20 MB of temporary image data', () => {
      const service = createService();

      const largeImage = createImage(5 * ONE_MB);

      service.store(userId, largeImage);
      service.store(userId, largeImage);
      service.store(anotherUserId, largeImage);

      expect(() => service.store(anotherUserId, largeImage)).not.toThrow();
    });

    it('should reject drafts exceeding the global storage limit', () => {
      const service = createService();

      const largeImage = createImage(5 * ONE_MB);

      service.store(userId, largeImage);
      service.store(userId, largeImage);
      service.store(anotherUserId, largeImage);
      service.store(anotherUserId, largeImage);

      expect(() => service.store('user-3', createImage(1))).toThrow(
        expect.objectContaining({
          statusCode: 429,
          code: 'IMAGE_DRAFT_LIMIT_EXCEEDED',
        }),
      );
    });

    it('should release storage capacity when a draft is discarded', () => {
      const service = createService();

      const largeImage = createImage(5 * ONE_MB);

      const draft = service.store(userId, largeImage);

      service.store(userId, largeImage);
      service.store(anotherUserId, largeImage);
      service.store(anotherUserId, largeImage);

      service.discard(userId, draft.id);

      expect(() => service.store('user-3', largeImage)).not.toThrow();
    });

    it('should release storage capacity when drafts expire', () => {
      const service = createService();

      const largeImage = createImage(5 * ONE_MB);

      service.store(userId, largeImage);
      service.store(userId, largeImage);
      service.store(anotherUserId, largeImage);
      service.store(anotherUserId, largeImage);

      timestamp += DRAFT_TTL_MS;

      expect(() => service.store('user-3', largeImage)).not.toThrow();
    });
  });

  describe('Discard image drafts', () => {
    it('should discard an existing image draft', () => {
      const service = createService();

      const draft = service.store(userId, image);

      service.discard(userId, draft.id);

      expect(() => service.get(userId, draft.id)).toThrow('Temporary image not found or expired.');
    });

    it('should prevent users from discarding drafts belonging to another user', () => {
      const service = createService();

      const draft = service.store(userId, image);

      service.discard(anotherUserId, draft.id);

      expect(service.get(userId, draft.id)).toEqual(draft);
    });

    it('should ignore attempts to discard nonexistent drafts', () => {
      const service = createService();

      expect(() => service.discard(userId, 'nonexistent-draft')).not.toThrow();
    });

    it('should ignore attempts to discard expired drafts', () => {
      const service = createService();

      const draft = service.store(userId, image);

      timestamp += DRAFT_TTL_MS;

      expect(() => service.discard(userId, draft.id)).not.toThrow();
    });

    it('should support repeated discard requests', () => {
      const service = createService();

      const draft = service.store(userId, image);

      service.discard(userId, draft.id);

      expect(() => service.discard(userId, draft.id)).not.toThrow();
    });
  });

  describe('Service isolation', () => {
    it('should maintain independent storage between service instances', () => {
      const firstService = createService();
      const secondService = createService();

      const draft = firstService.store(userId, image);

      expect(() => secondService.get(userId, draft.id)).toThrow(
        'Temporary image not found or expired.',
      );
    });
  });

  describe('Account draft cleanup', () => {
    it('should discard all image drafts belonging to a user', () => {
      const service = createService();

      const drafts = [
        service.store(userId, image),
        service.store(userId, image),
        service.store(userId, image),
      ];

      service.discardAll(userId);

      for (const draft of drafts) {
        expect(() => service.get(userId, draft.id)).toThrow(
          expect.objectContaining({
            statusCode: 404,
            code: 'IMAGE_DRAFT_NOT_FOUND',
          }),
        );
      }
    });

    it('should preserve image drafts belonging to other users', () => {
      const service = createService();

      const draft = service.store(userId, image);

      const anotherDraft = service.store(anotherUserId, image);

      service.discardAll(userId);

      expect(() => service.get(userId, draft.id)).toThrow();

      expect(service.get(anotherUserId, anotherDraft.id)).toEqual(anotherDraft);
    });

    it('should support users without image drafts', () => {
      const service = createService();

      expect(() => service.discardAll(userId)).not.toThrow();
    });

    it('should support repeated draft cleanup requests', () => {
      const service = createService();

      service.store(userId, image);

      service.discardAll(userId);

      expect(() => service.discardAll(userId)).not.toThrow();
    });

    it('should release draft capacity after account cleanup', () => {
      const service = createService();

      service.store(userId, image);
      service.store(userId, image);
      service.store(userId, image);

      service.discardAll(userId);

      expect(() => service.store(userId, image)).not.toThrow();
    });
  });
});
