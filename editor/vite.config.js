import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
// The headers nginx sends in production (cf/security-headers.conf), except HSTS, which needs HTTPS.
var securityHeaders = readFileSync(new URL('cf/security-headers.conf', import.meta.url), 'utf8');
var productionHeaders = Object.fromEntries(Array.from(securityHeaders.matchAll(/^\s*add_header\s+(\S+)\s+"([^"]*)"/gm))
    .map(function (_a) {
    var name = _a[1], value = _a[2];
    return [name, value];
})
    .filter(function (_a) {
    var name = _a[0];
    return name !== 'Strict-Transport-Security';
}));
if (!productionHeaders['Content-Security-Policy'])
    throw new Error('No CSP found in cf/security-headers.conf');
export default defineConfig(function (_a) {
    var _b;
    var mode = _a.mode;
    return ({
        plugins: [react()],
        worker: {
            format: 'es'
        },
        server: {
            port: 5173,
            headers: {
                'Content-Security-Policy': [
                    "default-src 'self'",
                    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
                    "style-src 'self' 'unsafe-inline'",
                    "img-src 'self' data:",
                    "font-src 'self' data:",
                    "connect-src 'self' ws: wss: ".concat((_b = loadEnv(mode, process.cwd(), 'VITE_').VITE_VALIDATOR_ORIGIN) !== null && _b !== void 0 ? _b : 'https://harvest.data.gov'),
                    "frame-ancestors 'none'",
                    "base-uri 'self'",
                    "form-action 'self'"
                ].join('; ')
            }
        },
        build: {
            outDir: 'dist',
            // Maps without the sourceMappingURL comment: DevTools would fetch them, and the CSP's
            // connect-src, which allows only the validator, not 'self', blocks that.
            sourcemap: 'hidden',
            rollupOptions: {
                output: {
                    manualChunks: {
                        'react-vendor': ['react', 'react-dom'],
                        'uswds-vendor': ['@trussworks/react-uswds']
                    }
                }
            }
        },
        preview: {
            port: 4173,
            // Production's headers, so browser tests run under the CSP nginx serves.
            headers: productionHeaders,
        },
    });
});
