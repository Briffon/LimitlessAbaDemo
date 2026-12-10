import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Opt in to one private proxy hostname; keep Vite bound to localhost.
const allowedHost = process.env.DEMO_ALLOWED_HOST;
export default defineConfig({
 plugins:[react(),tailwindcss()],
 server:{host:'127.0.0.1',allowedHosts:allowedHost?[allowedHost]:[],proxy:{'/api':'http://127.0.0.1:3978'}}
});
