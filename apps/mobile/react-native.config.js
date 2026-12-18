const fs = require('node:fs');
const path = require('node:path');

const MAX_DIRECT_ANDROID_PACKAGE_ROOT_LENGTH = 90;

const windowsFallbackAndroidSourceDirs = require('./scripts/windows-native-module-paths.cjs');

function getPackageRoot(packageName) {
  try {
    return path.dirname(require.resolve(`${packageName}/package.json`));
  } catch {
    return null;
  }
}

function getDirectAndroidSourceDir(packageRoot) {
  const directAndroidSourceDir = path.join(packageRoot, 'android');

  if (!fs.existsSync(directAndroidSourceDir)) {
    return null;
  }

  return path.relative(packageRoot, directAndroidSourceDir);
}

function getAndroidSourceDir(packageName, fallbackAndroidSourceDir) {
  if (process.platform !== 'win32') {
    return null;
  }

  const packageRoot = getPackageRoot(packageName);
  if (!packageRoot) {
    return null;
  }

  const fallbackRoot = path.parse(fallbackAndroidSourceDir).root;
  const packageRootDrive = path.parse(packageRoot).root;
  const fallbackAndroidSourceDirOnPackageDrive = path.join(
    packageRootDrive,
    path.relative(fallbackRoot, fallbackAndroidSourceDir),
  );

  const directAndroidSourceDir = getDirectAndroidSourceDir(packageRoot);
  if (
    directAndroidSourceDir &&
    packageRoot.length <= MAX_DIRECT_ANDROID_PACKAGE_ROOT_LENGTH
  ) {
    return directAndroidSourceDir;
  }

  if (fs.existsSync(fallbackAndroidSourceDirOnPackageDrive)) {
    return path.relative(packageRoot, fallbackAndroidSourceDirOnPackageDrive);
  }

  return directAndroidSourceDir;
}

const dependencies = {};

for (const [packageName, fallbackAndroidSourceDir] of Object.entries(
  windowsFallbackAndroidSourceDirs,
)) {
  const sourceDir = getAndroidSourceDir(packageName, fallbackAndroidSourceDir);

  if (sourceDir) {
    dependencies[packageName] = {
      platforms: {
        android: {
          sourceDir,
        },
      },
    };
  }
}

module.exports = { dependencies };
