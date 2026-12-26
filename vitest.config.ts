import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
    resolve: {
        alias: { '@': path.resolve(__dirname, './src') },
    },
    // tsconfig leaves JSX to Next; the tests need it compiled.
    oxc: { jsx: { runtime: 'automatic' } },
    test: {
        environment: 'node',
        include: ['**/*.test.{ts,tsx}'],
        exclude: ['node_modules/**', '.next/**'],
    },
})
