import { KeyboardResize } from '@capacitor/keyboard';
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.nahommmicael.training',
  appName: 'Training',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    scrollEnabled: false,
    backgroundColor: '#08090c',
    preferredContentMode: 'mobile',
    allowsLinkPreview: false,
  },
  plugins: {
    Keyboard: { resize: KeyboardResize.None },
    LocalNotifications: {
      sound: 'rest_chime.wav',
      presentationOptions: ['badge', 'banner', 'list'],
    },
  },
};

export default config;
