import { ValidationError } from 'yup';
import { AppError } from '../errors/app-error.js';
import { dreamIdSchema, listDreamsSchema } from '../schemas/dream-box.schemas.js';
import { syncUserProfile } from '../services/auth.service.js';
import * as dreamBoxService from '../services/dream-box.service.js';
import type { SaveDreamInput } from '../schemas/dream-box.schemas.js';
import type { Request, RequestHandler } from 'express';
import type { Schema } from 'yup';

function requireUser(req: Request) {
  if (!req.authUser) {
    throw new AppError('Authentication is required.', 401, 'UNAUTHORIZED');
  }

  return req.authUser;
}

function validate<T>(schema: Schema<T>, value: unknown): T {
  try {
    return schema.validateSync(value, {
      abortEarly: false,
      stripUnknown: true,
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new AppError('Invalid request parameters.', 400, 'VALIDATION_ERROR');
    }

    throw error;
  }
}

export const saveDream: RequestHandler = async (req, res) => {
  const identity = requireUser(req);

  const input = req.body as SaveDreamInput;

  const user = await syncUserProfile(identity);

  const result = await dreamBoxService.saveDream(user.id, input);

  res.status(201).json(result);
};

export const listDreams: RequestHandler = async (req, res) => {
  const user = requireUser(req);

  const input = validate(listDreamsSchema, req.query);

  const result = await dreamBoxService.listDreams(user.id, input);

  res.status(200).json(result);
};

export const getDream: RequestHandler = async (req, res) => {
  const user = requireUser(req);

  const dreamId = validate(dreamIdSchema, req.params.id);

  const result = await dreamBoxService.getDream(user.id, dreamId);

  res.status(200).json(result);
};

export const deleteDream: RequestHandler = async (req, res) => {
  const user = requireUser(req);

  const dreamId = validate(dreamIdSchema, req.params.id);

  await dreamBoxService.deleteDream(user.id, dreamId);

  res.status(204).end();
};
