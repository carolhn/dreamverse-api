import type { RequestHandler } from 'express';

import type { DreamConversationInput, InterpretDreamInput } from '../schemas/dream.schemas.js';

import type { createDreamService } from '../services/dream.service.js';

type DreamService = ReturnType<typeof createDreamService>;

export function createDreamController(dreamService: DreamService) {
  const interpret: RequestHandler = async (req, res) => {
    const input = req.body as InterpretDreamInput;

    const result = await dreamService.interpret(input);

    res.status(200).json(result);
  };

  const converse: RequestHandler = async (req, res) => {
    const input = req.body as DreamConversationInput;

    const result = await dreamService.converse(input);

    res.status(200).json(result);
  };

  return {
    interpret,
    converse,
  };
}
