const { withProjectBuildGradle } = require('@expo/config-plugins');

/**
 * The Google Mobile Ads SDK (play-services-ads) ships Kotlin metadata newer
 * than the Kotlin compiler bundled with React Native 0.85, which breaks
 * `react-native-google-mobile-ads:compileReleaseKotlin`. This plugin appends a
 * root `allprojects` block that adds `-Xskip-metadata-version-check` to every
 * Kotlin compile task, so those (Java-interop) classes can be consumed anyway.
 *
 * Applied at prebuild time so it works for BOTH local and EAS cloud builds
 * (which regenerate android/ from scratch and would otherwise lose the fix).
 */
const MARKER = '-Xskip-metadata-version-check';

const SNIPPET = `
// Added by withKotlinSkipMetadataCheck: allow consuming AdMob's newer Kotlin metadata.
allprojects {
    tasks.withType(org.jetbrains.kotlin.gradle.tasks.KotlinCompile).configureEach {
        compilerOptions {
            freeCompilerArgs.add("${MARKER}")
        }
    }
}
`;

module.exports = function withKotlinSkipMetadataCheck(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('withKotlinSkipMetadataCheck: expected android/build.gradle to be Groovy.');
    }
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents = cfg.modResults.contents.trimEnd() + '\n' + SNIPPET;
    }
    return cfg;
  });
};
