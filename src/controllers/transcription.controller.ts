import type { RequestHandler } from 'express';
import { AppError } from '../errors/app-error.js';
import type { createTranscriptionService } from '../services/transcription.service.js';

type TranscriptionService = ReturnType<typeof createTranscriptionService>;

export function createTranscriptionController(transcriptionService: TranscriptionService) {
  const transcribe: RequestHandler = async (req, res) => {
    const file = req.file;
    const duration = req.audioDurationSeconds;

    if (!file) {
      throw new AppError('An audio file is required.', 400, 'AUDIO_FILE_REQUIRED');
    }

    if (typeof duration !== 'number') {
      throw new AppError('Invalid audio duration.', 400, 'INVALID_AUDIO_DURATION');
    }

    const result = await transcriptionService.transcribe(
      {
        buffer: file.buffer,
        mimeType: file.mimetype,
      },
      duration,
    );

    res.status(200).json(result);
  };

  return {
    transcribe,
  };
}
