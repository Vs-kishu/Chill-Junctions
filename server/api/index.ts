// Vercel runs this file as one serverless function (the backend project's root
// directory is server/). vercel.json sends every request here; Express routes
// them by their original path (/api/...).
import { createApp } from '../src/app.js';

export default createApp();
