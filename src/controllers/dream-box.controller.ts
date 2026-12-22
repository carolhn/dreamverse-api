import { dreamIdSchema, listDreamsSchema } from '../schemas/dream-box.schemas.js';
import { syncUserProfile } from '../services/auth.service.js';
import * as dreamBoxService from '../services/dream-box.service.js';
import { requireAuthUser, validateInput } from './controller.utils.js';
import type { SaveDreamInput } from '../schemas/dream-box.schemas.js';
import type { RequestHandler } from 'express';

export const saveDream: RequestHandler = async (req, res) => {
  const identity = requireAuthUser(req);

  const input = req.body as SaveDreamInput;

  const user = await syncUserProfile(identity);

  const result = await dreamBoxService.saveDream(user.id, input);

  res.status(201).json(result);
};

export const listDreams: RequestHandler = async (req, res) => {
  const { id: userId } = requireAuthUser(req);

  const input = validateInput(listDreamsSchema, req.query, 'parameters');

  const result = await dreamBoxService.listDreams(userId, input);

  res.status(200).json(result);
};

export const getDream: RequestHandler = async (req, res) => {
  const { id: userId } = requireAuthUser(req);

  const dreamId = validateInput(dreamIdSchema, req.params.id, 'parameters');

  const result = await dreamBoxService.getDream(userId, dreamId);

  res.status(200).json(result);
};

export const deleteDream: RequestHandler = async (req, res) => {
  const { id: userId } = requireAuthUser(req);

  const dreamId = validateInput(dreamIdSchema, req.params.id, 'parameters');

  await dreamBoxService.deleteDream(userId, dreamId);

  res.status(204).end();
};
