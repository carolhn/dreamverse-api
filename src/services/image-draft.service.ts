import { randomUUID } from 'node:crypto';
import { AppError } from '../errors/app-error.js';
import type { AiImageResponse } from '../types/ai.types.js';

const IMAGE_DRAFT_TTL_MS = 30 * 60 * 1000;

const MAX_DRAFTS_PER_USER = 3;

const MAX_DRAFT_STORAGE_BYTES = 20 * 1024 * 1024;

interface ImageDraft {
  id: string;
  userId: string;
  image: AiImageResponse;
  expiresAt: number;
}

export function createImageDraftService(now: () => number = Date.now) {
  const drafts = new Map<string, ImageDraft>();

  function removeExpired(): void {
    const timestamp = now();

    for (const [id, draft] of drafts) {
      if (draft.expiresAt <= timestamp) {
        drafts.delete(id);
      }
    }
  }

  function store(userId: string, image: AiImageResponse): ImageDraft {
    removeExpired();

    const userDrafts = [...drafts.values()].filter((draft) => draft.userId === userId);

    const totalBytes = [...drafts.values()].reduce(
      (total, draft) => total + draft.image.buffer.length,
      0,
    );

    if (
      userDrafts.length >= MAX_DRAFTS_PER_USER ||
      totalBytes + image.buffer.length > MAX_DRAFT_STORAGE_BYTES
    ) {
      throw new AppError('Temporary image limit exceeded.', 429, 'IMAGE_DRAFT_LIMIT_EXCEEDED');
    }

    const draft: ImageDraft = {
      id: randomUUID(),
      userId,
      image,
      expiresAt: now() + IMAGE_DRAFT_TTL_MS,
    };

    drafts.set(draft.id, draft);

    return draft;
  }

  function get(userId: string, draftId: string): ImageDraft {
    removeExpired();

    const draft = drafts.get(draftId);

    if (!draft || draft.userId !== userId) {
      throw new AppError('Temporary image not found or expired.', 404, 'IMAGE_DRAFT_NOT_FOUND');
    }

    return draft;
  }

  function discard(userId: string, draftId: string): void {
    removeExpired();

    const draft = drafts.get(draftId);

    if (draft?.userId === userId) {
      drafts.delete(draftId);
    }
  }

  function discardAll(userId: string): void {
    for (const [id, draft] of drafts) {
      if (draft.userId === userId) {
        drafts.delete(id);
      }
    }
  }

  return {
    store,
    get,
    discard,
    discardAll,
  };
}
