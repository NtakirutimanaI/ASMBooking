// Vehicle photos (Admin > Vehicle categories) are usually a car on a plain white background.
// On a coloured circle that white shows as a box, so for photos stored on Cloudinary we ask
// Cloudinary for a copy with the plain background made transparent (e_make_transparent),
// as a PNG and no wider than `width` pixels. Other addresses are returned unchanged.
export function cutoutImage(url, width = 400) {
  if (typeof url !== "string" || !/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(url)) return url;
  if (/\/image\/upload\/[^/]*e_make_transparent/.test(url)) return url;
  return url.replace("/image/upload/", `/image/upload/e_make_transparent:15,f_png,w_${width},c_limit/`);
}
