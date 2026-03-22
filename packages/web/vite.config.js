import { resolve } from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
    plugins: [react()],
    server: {
        port: 3000,
        /** Listen on all interfaces (0.0.0.0) so other devices on your Wi‑Fi can open http://YOUR_IP:3000 */
        host: true,
        // Uncomment for HTTPS in dev (helps phone testing geolocation when not on localhost):
        // https: true,
        proxy: {
            '/api': {
                target: 'http://localhost:4000',
                changeOrigin: true,
            },
        },
    },
    resolve: {
        alias: {
            '@': resolve(__dirname, './src'),
        },
    },
});
