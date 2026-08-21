/**
 * Asset linking config.
 *
 * The Inter family is referenced by name in src/constants/theme.js. Android
 * already bundles these from android/app/src/main/assets/fonts; iOS needs them
 * registered in the Xcode project and Info.plist, which `npx react-native-asset`
 * does from the path below.
 *
 * react-native-vector-icons ships its own fonts via its podspec (s.resources),
 * so MaterialCommunityIcons is not listed here.
 */
module.exports = {
  project: {
    ios: {},
    android: {},
  },
  assets: ['./assets/fonts'],
};
