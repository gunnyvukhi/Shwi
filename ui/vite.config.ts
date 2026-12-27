import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] })
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              priority: 30,
              test: /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
            },
            {
              name: 'vendor-charts',
              priority: 25,
              test: /[\\/]node_modules[\\/](recharts|d3-|victory-vendor|react-smooth|react-is)[\\/]/,
            },
            {
              name: 'vendor-icons',
              priority: 20,
              test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
            },
            {
              name: 'vendor-cloudinary',
              priority: 20,
              test: /[\\/]node_modules[\\/]@cloudinary[\\/]/,
            },
          ],
        },
      },
    },
  },
})
