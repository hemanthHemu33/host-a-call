const path = require('node:path');

module.exports = {
  '@react-native-async-storage/async-storage':
    'C:/connecto-async-storage/android',
  '@react-native-community/netinfo': 'C:/connecto-netinfo/android',
  '@react-native-firebase/app': path.join(
    __dirname,
    '..',
    '.native',
    'rnfb',
    'app',
    'android',
  ),
  '@react-native-firebase/auth': path.join(
    __dirname,
    '..',
    '.native',
    'rnfb',
    'auth',
    'android',
  ),
  '@react-native-firebase/messaging': path.join(
    __dirname,
    '..',
    '.native',
    'rnfb',
    'messaging',
    'android',
  ),
  '@rive-app/react-native': 'C:/connecto-rive/android',
  '@shopify/react-native-skia':
    'C:/csk/node_modules/@shopify/react-native-skia/android',
  'lottie-react-native': 'C:/connecto-lottie/android',
  'react-native-gesture-handler': 'C:/connecto-rngh/android',
  'react-native-agora': path.join(
    __dirname,
    '..',
    '.native',
    'react-native-agora',
    'android',
  ),
  'react-native-nitro-modules': 'C:/connecto-nitro/android',
  'react-native-razorpay': 'C:/connecto-razorpay/android',
  'react-native-reanimated': 'C:/connecto-rna/android',
  'react-native-safe-area-context': 'C:/connecto-safe-area/android',
  'react-native-screens': 'C:/connecto-screens/android',
  'react-native-svg': 'C:/connecto-svg/android',
  'react-native-worklets': 'C:/connecto-rnw/android',
};
