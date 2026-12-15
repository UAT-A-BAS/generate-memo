const isPages = process.env.GITHUB_PAGES === 'true'

const nextConfig = {
  allowedDevOrigins: ['127.0.0.1', '192.168.1.18'],
  devIndicators: false,
  output: 'export',
  // Standalone HTML only embeds initial scripts. Keep DOCX in those scripts.
  ...(process.env.NEXT_PUBLIC_COLLAB_DISABLED === 'true' ? {
    webpack(config, { isServer }) {
      if (!isServer) config.output.asyncChunks = false
      return config
    }
  } : {}),
  ...(isPages ? { basePath: '/generate-memo' } : {}),
  turbopack: { root: process.cwd() }
}

export default nextConfig
