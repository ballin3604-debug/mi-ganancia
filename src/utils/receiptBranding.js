import { FOO_BAR_BANNER_DATA_URI } from '../assets/fooBarBannerData';

export function isFooBarBusiness(name) {
  return /\bfoo[\s\S]*bar\b/i.test(String(name || ''));
}

export function resolveReceiptHeaderBrand({ businessName, logoData }) {
  if (isFooBarBusiness(businessName)) {
    return {
      bannerData: FOO_BAR_BANNER_DATA_URI,
      logoData: '',
      hideBusinessName: true,
    };
  }
  return {
    bannerData: '',
    logoData: logoData || '',
    hideBusinessName: false,
  };
}
