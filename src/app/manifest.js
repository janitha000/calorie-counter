export default function manifest() {
  return {
    id: '/',
    name: 'MacroForge • Calorie & Macro Counter',
    short_name: 'CalorieAI',
    description: 'High-density calorie, macro & sugar tracker with AI-powered quick meal logging.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    background_color: '#0e0d0c',
    theme_color: '#0e0d0c',
    lang: 'en',
    categories: ['health', 'fitness', 'food', 'lifestyle'],
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/favicon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
    shortcuts: [
      {
        name: 'Quick Log Meal',
        short_name: 'Log Meal',
        description: 'Open dashboard to quick-log a meal',
        url: '/',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Weekly Stats',
        short_name: 'Stats',
        description: 'View weekly and monthly calorie trends',
        url: '/stats',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Daily Summary',
        short_name: 'Summary',
        description: 'View daily nutrition breakdown',
        url: '/summary',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
