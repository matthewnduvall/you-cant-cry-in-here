// The installed app's manifest. `orientation: 'portrait'` keeps an installed app upright where the platform honours it
// (Android, desktop installs); iPhone home-screen apps ignore it, so phones turned sideways get the
// "turn your phone upright" cover in globals.css (.cr-rotate-cover) instead.
export default function manifest() {
  return {
    name: "You Can't Cry in Here",
    short_name: 'Crying',
    description: "You Can't Cry in Here",
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#000000',
    theme_color: '#000000',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/apple-icon.png', sizes: '1024x1024', type: 'image/png' }
    ]
  };
}
