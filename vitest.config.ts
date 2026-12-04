import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['supabase/functions-tests/**/*.test.ts'],
    testTimeout: 20000,
    // The job settles every open match it finds, so files that share the database take turns.
    fileParallelism: false,
  },
})
