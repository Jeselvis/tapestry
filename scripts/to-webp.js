import sharp from 'sharp';

export const toWebp = png => sharp(png)
  .webp({ quality: 88, alphaQuality: 100, effort: 6 })
  .toFile(png.replace(/\.png$/, '.webp'));
