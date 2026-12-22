import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { createApi, apiMiddleware } from './server/api.js';

// Durante el desarrollo, la API local escribe en el propio proyecto: export/, rigs/ y renders/.
function localApi() {
  return {
    name: 'api-local',
    configureServer(server) {
      server.middlewares.use(apiMiddleware(createApi({ dataDir: resolve('.'), blenderScript: resolve('blender/render.py') })));
    },
  };
}

export default defineConfig({
  plugins: [localApi()],
  server: { port: 5178 },
});
