import { createApp } from './app';
import { env } from './env';

createApp().listen(env.port, () => {
  console.log(`API listening on http://localhost:${env.port}/api`);
});
