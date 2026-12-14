# DreamVerse API

REST API for DreamVerse, an AI-powered platform for dream interpretation, voice interaction, image generation, and personal dream journaling.

## Features

- Dream interpretation powered by AI.
- Contextual AI conversations.
- Voice transcription.
- AI-powered image generation.
- Personal dream journal (Dream Box).
- User authentication and Google sign-in.

The project is currently under development. The features above represent the planned scope.

## Tech Stack

- Node.js
- Express
- TypeScript
- npm

## Prerequisites

- Node.js 24.23.0
- npm 11 or higher

## Getting Started

Clone the repository:

```bash
git clone https://github.com/carolhn/dreamverse-api.git
cd dreamverse-api
```

Install dependencies:

```bash
npm ci
```

Start the development server:

```bash
npm run dev
```

The API will be available at http://localhost:3333.

## Available Scripts

| Command              | Description                                  |
| -------------------- | -------------------------------------------- |
| npm run dev          | Start the development server with watch mode |
| npm run build        | Compile TypeScript into JavaScript           |
| npm run start        | Start the compiled application               |
| npm run lint         | Check code quality                           |
| npm run lint:fix     | Automatically fix lint issues                |
| npm run format       | Format project files                         |
| npm run format:check | Check code formatting                        |
| npm run typecheck    | Check TypeScript types                       |

## Project Structure

```text
src/
├── app.ts
└── server.ts
```

## License

This project is licensed under the MIT License.
