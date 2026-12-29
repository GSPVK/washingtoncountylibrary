const optionalAssetModules = import.meta.glob<string>(
  [
    '/assets/*.ttf',
    '/assets/*.mp3',
    '/assets/*.gif',
    '/assets/*.png',
    '/assets/cars/*.jpg',
    '/assets/cars/*.jpeg',
  ],
  { eager: true, import: 'default' }
);

function resolveOptionalAsset(filename: string): string | null {
  return optionalAssetModules[`/assets/${filename}`] ?? null;
}

export function getCarImageUrl(model: string): string | null {
  return (
    optionalAssetModules[`/assets/cars/${model}.jpg`] ??
    optionalAssetModules[`/assets/cars/${model}.jpeg`] ??
    null
  );
}

const soundpadModules = import.meta.glob<string>('/assets/soundpad/*.mp3', {
  eager: true,
  import: 'default',
});

export const soundpadUrls = Object.keys(soundpadModules)
  .sort()
  .map((key) => soundpadModules[key]);

export function getSoundpadUrl(filename: string): string | null {
  return soundpadModules[`/assets/soundpad/${filename}`] ?? null;
}

export const optionalAssets = {
  soundpadUrls,
  mrRobotFontUrl: resolveOptionalAsset('MR ROBOT.ttf'),
  robotThemeUrl: resolveOptionalAsset('robottheme.mp3'),
  xmastreeGif: resolveOptionalAsset('xmastree.gif'),
  snowmanGif: resolveOptionalAsset('snowman.gif'),
  christmasGif: resolveOptionalAsset('christmas.gif'),
  offerGif: resolveOptionalAsset('offer.gif'),
  ashbiePng: resolveOptionalAsset('ashbie.png'),
  snowshovelGif: resolveOptionalAsset('snowshovel.gif'),
  snowshovelWalkPng: resolveOptionalAsset('snowshovel-walk.png'),
  ecorpBg: resolveOptionalAsset('ecorp.png'),
};
