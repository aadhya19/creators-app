// Vercel entry point: every /api/* request is rewritten here (see vercel.json) and handled by
// the same Express app that `npm run dev` and `npm start` use. `npm run build` compiles
// server/src to server/dist before Vercel bundles this function.
const { createApp } = require('../server/dist/app');

module.exports = createApp();
