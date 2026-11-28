import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base ensures YouTube Playables ZIP bundle loads cleanly from any nested host path
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    target: 'es2020',
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        // Alphanumeric-only asset names for YouTube Playables stability certification
        entryFileNames: 'assets/app_[hash].js',
        chunkFileNames: 'assets/chunk_[hash].js',
        assetFileNames: 'assets/res_[hash].[ext]'
      }
    }
  }
});
