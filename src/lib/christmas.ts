/**
 * Christmas 2026: the header's logo wears the owner's Santa hat (the owner, 2026-11-25: "use this logo on website now
 * affhan logo ... do some animation on the christmas hat live waving"). The navbar and the phone frame's header draw
 * ChristmasLogo while this is true, and public/logo.png again once it is false. Nothing else reads it.
 */
export const CHRISTMAS_LOGO = true;

/**
 * Christmas 2026: snow on the homepage (the owner, 2026-12-23, over claude.ai's snowfall: "homepage la panu first").
 * HomeSnow (components/snow) starts it while this is true and the season lasts; false takes it away at once.
 */
export const CHRISTMAS_SNOW = true;

/** The season's end, as the owner was told ("Jan 6 maari"): the snow does not start after 6 January 2027 in India. */
export const SNOW_UNTIL = Date.parse("2027-01-07T00:00:00+05:30");

/**
 * The logo and its hat in five tiles on one frame (scripts/build_christmas_logo.mjs): what ChristmasLogo's CSS draws.
 * Its address is written out again in christmas-logo.css, which cannot import it.
 */
export const CHRISTMAS_LOGO_LAYERS = "/affhan-christmas-layers.webp";
