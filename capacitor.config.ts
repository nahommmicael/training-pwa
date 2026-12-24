import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.nahommmicael.training',
  appName: 'Training',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    backgroundColor: '#08090c',
    preferredContentMode: 'mobile',
    allowsLinkPreview: false,
  },
  plugins: {
    LocalNotifications: {
      sound: 'default',
    },
  },
};

export default config;
