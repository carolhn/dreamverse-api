import multer from 'multer';
import { parseBuffer } from 'music-metadata';
import { AppError } from '../errors/app-error.js';
import type { AiEnv } from '../config/env.js';
import type { RequestHandler } from 'express';

declare module 'express-serve-static-core' {
  interface Request {
    audioDurationSeconds?: number;
  }
}

const ALLOWED_AUDIO_TYPES = new Set([
  'audio/webm',
  'audio/ogg',
  'application/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/flac',
  'audio/x-flac',
]);

export function createAudioUploadMiddleware(env: AiEnv): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
      fileSize: env.AUDIO_MAX_FILE_SIZE_BYTES + 1,
      files: 1,
      fields: 0,
      parts: 2,
    },

    fileFilter: (_req, file, callback) => {
      if (!ALLOWED_AUDIO_TYPES.has(file.mimetype)) {
        callback(new AppError('Unsupported audio format.', 415, 'UNSUPPORTED_AUDIO_FORMAT'));

        return;
      }

      callback(null, true);
    },
  }).single('audio');

  return async (req, res, next) => {
    if (!req.is('multipart/form-data')) {
      throw new AppError(
        'Audio upload requires multipart/form-data.',
        415,
        'INVALID_AUDIO_CONTENT_TYPE',
      );
    }

    await new Promise<void>((resolve, reject) => {
      upload(req, res, (error: unknown) => {
        if (!error) {
          resolve();
          return;
        }

        if (error instanceof AppError) {
          reject(error);
          return;
        }

        if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
          reject(
            new AppError(
              'Audio file exceeds the maximum allowed size.',
              413,
              'AUDIO_FILE_TOO_LARGE',
            ),
          );

          return;
        }

        reject(new AppError('Invalid audio upload.', 400, 'INVALID_AUDIO_UPLOAD'));
      });
    });

    const file = req.file;

    if (!file || !file.size) {
      throw new AppError('An audio file is required.', 400, 'AUDIO_FILE_REQUIRED');
    }

    if (file.size > env.AUDIO_MAX_FILE_SIZE_BYTES) {
      throw new AppError(
        'Audio file exceeds the maximum allowed size.',
        413,
        'AUDIO_FILE_TOO_LARGE',
      );
    }

    const metadata = await parseBuffer(file.buffer, undefined, {
      duration: true,
      skipCovers: true,
    }).catch(() => {
      throw new AppError('Unable to read the audio file.', 400, 'INVALID_AUDIO_FILE');
    });

    const { format } = metadata;

    const hasAudio =
      (format.numberOfChannels ?? 0) > 0 || format.trackInfo?.some((track) => Boolean(track.audio));

    const hasVideo = format.trackInfo?.some((track) => Boolean(track.video));

    if (!hasAudio || hasVideo) {
      throw new AppError('A valid audio recording is required.', 400, 'INVALID_AUDIO_FILE');
    }

    const duration = format.duration;

    if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) {
      throw new AppError('Unable to determine audio duration.', 400, 'INVALID_AUDIO_DURATION');
    }

    if (duration > env.AUDIO_MAX_DURATION_SECONDS) {
      throw new AppError(
        'Audio exceeds the maximum allowed duration.',
        400,
        'AUDIO_DURATION_EXCEEDED',
      );
    }

    req.audioDurationSeconds = duration;

    next();
  };
}
