import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ro.bioeel.pontajsmart',
  appName: 'Pontaj Smart Bioeel',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    allowNavigation: ['apps.bioeel.ro', '*.msappproxy.net', 'login.microsoftonline.com']
  },
  android: {
    allowMixedContent: false
  }
};

export default config;
