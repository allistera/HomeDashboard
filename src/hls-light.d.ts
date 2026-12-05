// hls.js ships the light runtime without a separate declaration entry point.
// The playback API used here is shared with the full distribution.
declare module "hls.js/light" {
  export { default } from "hls.js";
}
