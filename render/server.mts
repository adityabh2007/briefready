import { createBriefReadyServer } from './app.mts';

// Entry point: `tsx render/server.mts` (or `npx tsx render/server.mts`).
// Render runs the built static bundle from `dist/` plus the `/api/gemini`
// bridge, on the port Render assigns via $PORT.
const port = Number(process.env.PORT) || 3000;
createBriefReadyServer().listen(port, () => {
  console.log(`BriefReady serving on http://localhost:${port}`);
});
