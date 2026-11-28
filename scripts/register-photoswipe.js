'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const GENERATOR_NAME = 'zhimo_photoswipe_assets';
const PACKAGE_NAME = 'photoswipe';
const HASH_LENGTH = 10;
const PADDING_SIDES = ['top', 'bottom', 'left', 'right'];
const DEFAULT_SELECTOR = '.post-content :not(a) > img, .post-content > img';
const DEFAULT_PADDING = 24;
const DEFAULT_EXCLUDE = [
  '.no-lightbox',
  '.no-zoom',
  '[data-no-lightbox]',
  '[data-no-zoom]',
  '[data-no-photoswipe]'
];
const VENDOR_ROUTES = {
  module: 'js/photoswipe/vendor.esm.min.js',
  style: 'css/photoswipe/vendor.css'
};

// Optional integration, configured by the site root `photoswipe` key.
const config = hexo.config.photoswipe || {};
const enabled = config.enabled === true;
let assets;

if (enabled) {
  hexo.extend.generator.register(GENERATOR_NAME, () => getAssets().routes);
}

hexo.extend.helper.register('photoswipe_assets', function() {
  return enabled && this.is_post() ? getAssets().page : null;
});

function getAssets() {
  if (assets) return assets;
  const vendor = resolveVendor();
  const moduleAsset = buildAsset(VENDOR_ROUTES.module, fs.readFileSync(vendor.module));
  const styleAsset = buildAsset(VENDOR_ROUTES.style, fs.readFileSync(vendor.style));

  assets = {
    routes: [moduleAsset, styleAsset],
    page: {
      vendorStyle: rootUrl(styleAsset.path),
      config: clientConfig(moduleAsset.path)
    }
  };
  return assets;
}

function resolveVendor() {
  const siteRequire = createRequire(path.join(hexo.base_dir, 'package.json'));
  let entry;
  try {
    entry = siteRequire.resolve(PACKAGE_NAME);
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    throw new Error('[ZhiMo] Install photoswipe in the site when photoswipe.enabled is true.', { cause: error });
  }

  // The package exports map exposes the entry point but not the minified module subpath.
  return {
    module: path.join(path.dirname(entry), 'photoswipe.esm.min.js'),
    style: siteRequire.resolve(`${PACKAGE_NAME}/dist/photoswipe.css`)
  };
}

function buildAsset(route, data) {
  return {
    path: assetRouteWithHash(route, contentHash(data)),
    data
  };
}

function contentHash(data) {
  return crypto
    .createHash('sha256')
    .update(data)
    .digest('hex')
    .slice(0, HASH_LENGTH);
}

function assetRouteWithHash(route, hash) {
  const extension = path.extname(route);
  if (!extension || !hash) return route;

  return `${route.slice(0, -extension.length)}.${hash}${extension}`;
}

function rootUrl(route) {
  const root = String(hexo.config.root || '/').replace(/\/?$/, '/');
  return `${root}${String(route).replace(/^\/+/, '')}`;
}

function clientConfig(moduleRoute) {
  return {
    modulePath: rootUrl(moduleRoute),
    selector: config.selector || DEFAULT_SELECTOR,
    exclude: DEFAULT_EXCLUDE.concat(toArray(config.exclude)),
    bgOpacity: boundedNumber(config.bg_opacity, 0.96, 0, 1),
    padding: normalizePadding(config.padding, DEFAULT_PADDING),
    mainClass: 'pswp--zhimo',
    wheelToZoom: config.wheel_to_zoom !== false,
    initialZoomLevel: zoomLevel(config.initial_zoom_level, 'fit'),
    secondaryZoomLevel: zoomLevel(config.secondary_zoom_level, 1),
    maxZoomLevel: zoomLevel(config.max_zoom_level, 4),
    minZoomFactor: boundedNumber(config.min_zoom_factor, 0.5, 0.1, 1)
  };
}

function toArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function nonNegativeNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

function normalizePadding(value, fallback) {
  const fallbackPadding = nonNegativeNumber(fallback, DEFAULT_PADDING);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return paddingObject(nonNegativeNumber(value, fallbackPadding));
  }

  return PADDING_SIDES.reduce((padding, side) => {
    padding[side] = nonNegativeNumber(value[side], fallbackPadding);
    return padding;
  }, {});
}

function paddingObject(value) {
  return PADDING_SIDES.reduce((padding, side) => {
    padding[side] = value;
    return padding;
  }, {});
}

function boundedNumber(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function zoomLevel(value, fallback) {
  if (value === 'fit' || value === 'fill') return value;

  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}
