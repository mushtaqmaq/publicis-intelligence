import { defineConfig } from 'vitest/config';
import path from 'node:path';
// One file at a time: the database tests each create the same cluster-wide roles, which collides when two start together.
export default defineConfig({ resolve: { alias: { '@': path.resolve(__dirname) } }, test: { fileParallelism: false } });
