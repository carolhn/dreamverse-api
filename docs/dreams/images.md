# Dream Images

DreamVerse generates dream illustrations using Cloudflare Workers AI and stores saved images in a private Supabase Storage bucket.

## Configuration

| Variable                               | Description                            |
| -------------------------------------- | -------------------------------------- |
| `CLOUDFLARE_IMAGE_MODEL`               | Image generation model                 |
| `CLOUDFLARE_IMAGE_TIMEOUT_MS`          | Image generation timeout               |
| `CLOUDFLARE_IMAGE_NEURONS_PER_REQUEST` | Estimated neuron reservation per image |
| `SUPABASE_SECRET_KEY`                  | Server-side administrative key         |
| `SUPABASE_STORAGE_BUCKET`              | Private image storage bucket           |

## Endpoints

| Method | Endpoint                      |
| ------ | ----------------------------- |
| POST   | `/dreams/images/generate`     |
| GET    | `/dreams/images/drafts/:id`   |
| DELETE | `/dreams/images/drafts/:id`   |
| POST   | `/dreams/:id/images`          |
| GET    | `/dreams/:id/images`          |
| GET    | `/dreams/:id/images/:imageId` |
| DELETE | `/dreams/:id/images/:imageId` |

## Image Lifecycle

- Images are generated using dream content and user conversation context.
- Temporary images expire after 30 minutes.
- Temporary storage is limited to three images per user and 20 MiB globally per API instance.
- Saved images are stored in Supabase, with metadata persisted in PostgreSQL.
- Deleting a saved dream also removes its associated images.
- Temporary images are lost when the API restarts.

## Usage and Security

- Image generation shares the Cloudflare AI usage budget.
- All image endpoints require authentication.
- Image access is restricted to resource owners.
- Supported formats are JPEG and PNG.
- Storage credentials remain server-side.
- Storage cleanup on persistence failure is performed on a best-effort basis.
