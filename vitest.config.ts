import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    css: true,
    // Tests that mount the whole site start on the Pictures page, as they did before Home took '/'.
    setupFiles: ['./src/testSetup.ts'],
  },
})
