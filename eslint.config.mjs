import { defineConfig, globalIgnores } from 'eslint/config'
import coreWebVitals from 'eslint-config-next/core-web-vitals'

export default defineConfig([
  ...coreWebVitals,
  {
    rules: {
      '@next/next/no-img-element': 'off',
      // Came with Next 16 and point at about 50 places that work today. Fix
      // them on their own, then drop these lines to make the rules errors.
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/globals': 'warn',
      'react-hooks/immutability': 'warn',
    },
  },
  globalIgnores(['.next/**', 'next-env.d.ts']),
])
