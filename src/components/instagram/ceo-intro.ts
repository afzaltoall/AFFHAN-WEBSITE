/**
 * The CEO page's opening shows once a day on a device (the owner, 2026-12-30): the day it last showed, in India's
 * calendar, kept in the browser. Shared by the page's first-paint script (which hides the opening before anything is
 * drawn when it was seen today) and CeoInstagramView (which writes the day).
 */
export const INTRO_SEEN_KEY = "affhan:ceo-intro-day";
export const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** Runs before the first paint: seen today, the page opens on the report itself. */
export const INTRO_FIRST_PAINT = `try{if(localStorage.getItem(${JSON.stringify(INTRO_SEEN_KEY)})===new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}))document.documentElement.classList.add("ceo-seen")}catch(e){}`;
