import { defineConfig, searchForWorkspaceRoot } from 'vite';

// Trimmed browser-only YSM preview. Inside the main repository it uses the
// repository's node_modules (three, fflate, vite); copied out on its own,
// run `npm install` here first.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  clearScreen: false,
  server: { host: '127.0.0.1', port: 5181, strictPort: true, fs: { allow: [searchForWorkspaceRoot(process.cwd()), '..'] } },
});
