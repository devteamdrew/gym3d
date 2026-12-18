import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` emits dist/index.html with all JS inlined, so the viewer opens
// straight from disk (file://) with no server.
export default defineConfig( {
	base: './',
	plugins: [ viteSingleFile() ],
	build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
	server: { port: 5173 },
} );
