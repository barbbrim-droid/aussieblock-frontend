import { useState, useEffect, useRef, createContext, useContext, Fragment } from "react";
import { Truck, MapPin, Clock, ChevronLeft, CheckCircle2, Circle, Plus, FileText, Bell, User, List, Building2, Send, CreditCard, ChevronRight, Phone, Download, LogOut, Loader2, RefreshCw, Inbox, Navigation, Activity, Package, KeyRound, Search, X, CalendarPlus, Trash2, CalendarDays, Sun, Cloud, CloudRain, CloudSnow, CloudLightning, CloudSun, CloudFog, Wind, Moon, CloudMoon, Droplets, Calculator, ClipboardList, Save, Printer, BookOpen, UploadCloud, AlertTriangle, Layers, Check, Camera, Pencil, MessageSquare, Power, ClipboardCheck, Menu, Thermometer, Battery, Scale, DollarSign, Trophy } from "lucide-react";
import { login, pinLogin, getMe, getOrders, getOrder, getBilling, syncBilling, getInvoicePayLink, markInvoicePaid, unmarkInvoicePaid, placeSuggestions, getTrucks, setOrderStatus, assignTruck, assignDriver, getCustomers, createCustomer, setCustomerLogin, removeCustomerLogin, createOrder, deleteOrder, editOrder, requestOrder, addTruck, deleteTruck, getFuel, saveFuelPrices, getTruckFuel, addFuelFill, editFuelFill, deleteFuelFill, getMixerReadings, resetMixerTotal, getWaterTankTemps, getWaterValves, getHeaterStatus, setHeater, getPlantWater, setPlantWater, getDrivers, addDriver, deleteDriver, getDriverOrders, saveDriverNotes, setDriverStatus, attachFuelMileage, logManualFuel, signOffOrder, signOffLoad, getSignatureDataUrl, getBatchTicketImages, getLoadBatchTicketImages, getSmsEnabled, textInvite, listStaff, createStaff, deleteStaff, staffTextInvite, setCustomerCod, setCustomerPrice, codFromAging, getOrderPaymentStatus, getPriceSheet, savePriceSheet, getOrderPricing, getOrdersPricingBulk, setOrderDelivery, setOrderPrice, setOrderFiber, getMixes, addLoad, updateLoad, removeLoad, uploadBatchTicket, openBatchTicket, deleteBatchTicket, uploadLoadBatchTicket, openLoadBatchTicket, deleteLoadBatchTicket, saveBatchData, setOrderArchived, getDocs, uploadDoc, openDoc, deleteDoc, getMaterials, updateMaterial, getReceipts, addReceipt, editReceipt, deleteReceipt, uploadReceiptPhoto, fetchReceiptPhotoUrl, deleteReceiptPhoto, getPOs, createPO, editPO, deletePO, getMessageThreads, getMessageThread, sendMessage, getDriverMessages, getDriverUnread, sendDriverMessage, sendMessagePhoto, sendDriverPhoto, fetchMessageImageUrl, logout, isLoggedIn, getPumpState, pumpControl, listPumpPins, createPumpPin, deletePumpPin, submitPlantChecklist, getPlantChecklists, getPlantChecklist, getEmployees, saveEmployee, deactivateEmployee, removeEmployee, timeclockPunch, getTimeEntries, addTimeEntry, editTimeEntry, deleteTimeEntry, getWeightTicketOptions, createWeightTicket, getWeightTickets, getMyWeightTickets, editWeightTicket, deleteWeightTicket, rereadWeightTicket, uploadWeightTicketPhoto, fetchWeightTicketPhotoUrl, deleteWeightTicketPhoto, openWeightTicketPdf, getProfit, openProfitReport, getFuelOdometer, setTruckOdometer, getIncentive, getGpsDevices, getIncentiveHistory, setIncentiveDay, downloadIncentiveCsv, recordIncentivePayout, undoIncentivePayout, addIncentiveExclusion, removeIncentiveExclusion, getDeliveryTerms } from "./api";

// True when the logged-in office user may see financials & account info (full
// staff). False for "worker" logins (concrete crew / TxDOT engineers). Provided
// by DispatchApp; components read it to hide COD/billing/account UI.
const FinanceContext = createContext(true);
// Assignable driver names, sourced from the driver logins (GET /drivers). Provided
// at the board level so the order/load driver dropdowns share one fetched list —
// add a driver in Manage Staff (Driver role) and they appear here.
const DriversContext = createContext([]);

// ── Aussieblock brand ────────────────────────────────────────────────
const ORANGE = "#e7732a";
const ORANGE_HOT = "#FB7013";
const NAVY = "#1e2939";
const NAVY_DEEP = "#161d27";
const GREEN = "#27c08a";
const WARN = "#f5a524";   // amber — double-booked slot warning on the dispatch board

// Ready-mix trucks only. An aggregate hauler (rock/sand) is still a truck for
// GPS, fuel and the fleet list, but it never carries concrete — so it's kept out
// of every truck picker on an order or load (the backend refuses it too).
const isMixer = (t) => (t.kind || "mixer") !== "aggregate";
const mixerTrucks = (trucks) => (trucks || []).filter(isMixer);
const AGG_COLOR = "#c77dff";   // aggregate haulers: purple everywhere (badge, card, map marker)
// Give each mixer its own color on the maps, fleet cards and load dots so they're
// easy to tell apart. Eight well-separated hues, readable on the dark map; no
// purple (that's the aggregate haulers) and no grey (that's a stale GPS fix).
// Assigned by sorted label across the MIXERS only, so a hauler never uses up a
// slot and no mixer can end up the same color as the hauler.
const TRUCK_COLORS = ["#ff7a3d", "#4da3ff", "#27c08a", "#ffd23d", "#ff5d8f", "#3dd6d6", "#b5e853", "#ff4d4d"];
function truckColorMap(trucks) {
  const m = {};
  [...new Set(mixerTrucks(trucks).map((t) => t.label))].sort()
    .forEach((label, i) => { m[label] = TRUCK_COLORS[i % TRUCK_COLORS.length]; });
  (trucks || []).forEach((t) => { if (!isMixer(t)) m[t.label] = AGG_COLOR; });
  return m;
}
// Where an aggregate hauler is, from GPS alone — it never has a concrete job.
// Yard = within ~a third of a mile of the plant; parked elsewhere for a few
// minutes reads as at the pit (loading) or a stop; otherwise it's on the road.
function haulerStatus(t) {
  if (t.lat == null || t.lng == null) return { label: "No GPS fix", color: "#7c8794" };
  if (isStale(t.updated_at)) return { label: "GPS stale", color: "#7c8794" };
  const yardMi = milesBetween({ lat: t.lat, lng: t.lng }, PLANT);
  if (yardMi != null && yardMi < 0.35) return { label: "At the yard", color: AGG_COLOR };
  if ((t.stopped_min || 0) >= 3) return { label: `Stopped · ${Math.round(t.stopped_min)} min`, color: "#e3c04a" };
  return { label: "On the road", color: AGG_COLOR };
}
// Wall-screen sizing for the dispatch board: on a big monitor or TV every label
// grows so it reads from across the room. Scales text and icons by class rather
// than zooming the page, because the pop-ups inside the board size off 100vh.
// `.board-zoom` blocks (the per-load controls: fixed-width columns, no pop-ups)
// are zoomed whole instead.
const BOARD_SIZES = { "text-\\[10px\\]": 10, "text-\\[11px\\]": 11, "text-xs": 12, "text-sm": 14, "text-base": 16, "text-lg": 18, "text-xl": 20, "text-2xl": 24 };
const BOARD_CSS = [[1800, 1.25], [2400, 1.6], [3200, 2.1]].map(([w, k]) => `@media (min-width:${w}px){${
  Object.entries(BOARD_SIZES).map(([c, px]) => `.board .${c}:not(.board-zoom *){font-size:${(px * k).toFixed(1)}px}.board .${c}:not(.board-zoom *):not([class*="leading-"]){line-height:1.35}`).join("")
}.board .lg\\:text-base{font-size:${16 * k}px !important}.board svg.lucide:not(.board-zoom *){zoom:${k}}.board .board-zoom{zoom:${k}}}`).join("\n");

// Straight-line distance in miles between two {lat,lng} points (null if either missing).
function milesBetween(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 3958.8, r = (x) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const FONT = `
@import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Barlow:wght@400;500;600&display=swap');
/* Render native date/time pickers in dark mode so the calendar/clock icons show
   up light on the dark fields. (No invert filter — it would cancel this out.) */
input[type="date"], input[type="time"] { color-scheme: dark; min-width: 0; max-width: 100%; width: 100%; box-sizing: border-box; -webkit-appearance: none; appearance: none; }
input[type="date"]::-webkit-calendar-picker-indicator,
input[type="time"]::-webkit-calendar-picker-indicator { opacity: 1; cursor: pointer; }
/* Lock the page to the viewport so only inner areas scroll — no full-page
   rubber-band/bounce on phones. Pin the body and size it to the *small* viewport
   (100svh) so the bottom tab bar stays above the mobile browser toolbar. */
html, body, #root { height: 100%; }
html { overflow: hidden; }
body { margin: 0; position: fixed; inset: 0; overflow: hidden; overscroll-behavior: none; -webkit-text-size-adjust: 100%; }
/* No pinch or double-tap zoom anywhere (driver tablets): pan-x pan-y lets inner
   areas scroll but takes zoom away from the browser. The maps and the signature
   pad handle their own touches. */
html, body, #root { touch-action: pan-x pan-y; }
`;

// ── Kangaroo brand mark (stand-in until official asset is embedded) ──
// Exact Aussieblock vector paths extracted from the official logo PDF. Module-level
// so the printable PDFs (cost report etc.) can embed the same mark as the on-screen UI.
const LOGO_TILE = "M98.76 54.72 L526.70 54.72 C528.14 54.72 529.57 54.79 531.00 54.93 C532.43 55.07 533.85 55.28 535.26 55.56 C536.67 55.84 538.06 56.19 539.44 56.61 C540.82 57.03 542.17 57.51 543.50 58.06 C544.82 58.61 546.12 59.23 547.39 59.90 C548.66 60.58 549.89 61.32 551.08 62.12 C552.28 62.92 553.43 63.77 554.54 64.69 C555.65 65.60 556.72 66.56 557.73 67.58 C558.75 68.60 559.72 69.66 560.63 70.77 C561.54 71.89 562.39 73.04 563.19 74.24 C563.99 75.43 564.73 76.66 565.41 77.93 C566.08 79.20 566.70 80.50 567.25 81.83 C567.80 83.16 568.28 84.51 568.70 85.89 C569.12 87.26 569.47 88.66 569.75 90.07 C570.03 91.48 570.24 92.90 570.38 94.33 C570.52 95.76 570.59 97.20 570.59 98.64 L570.59 384.11 C570.59 385.54 570.52 386.98 570.38 388.41 C570.24 389.84 570.03 391.26 569.75 392.67 C569.47 394.08 569.12 395.48 568.70 396.85 C568.28 398.23 567.80 399.58 567.25 400.91 C566.70 402.24 566.08 403.54 565.41 404.81 C564.73 406.08 563.99 407.31 563.19 408.51 C562.39 409.70 561.54 410.86 560.63 411.97 C559.72 413.08 558.75 414.14 557.73 415.16 C556.72 416.18 555.65 417.14 554.54 418.06 C553.43 418.97 552.28 419.82 551.08 420.62 C549.89 421.42 548.66 422.16 547.39 422.84 C546.12 423.52 544.82 424.13 543.50 424.68 C542.17 425.23 540.82 425.72 539.44 426.13 C538.06 426.55 536.67 426.90 535.26 427.18 C533.85 427.46 532.43 427.67 531.00 427.81 C529.57 427.95 528.14 428.02 526.70 428.02 L98.76 428.02 C97.32 428.02 95.89 427.95 94.46 427.81 C93.03 427.67 91.61 427.46 90.20 427.18 C88.79 426.90 87.40 426.55 86.02 426.13 C84.64 425.72 83.29 425.23 81.96 424.68 C80.64 424.13 79.34 423.52 78.07 422.84 C76.80 422.16 75.57 421.42 74.38 420.62 C73.18 419.82 72.03 418.97 70.92 418.06 C69.81 417.14 68.74 416.18 67.73 415.16 C66.71 414.14 65.75 413.08 64.83 411.97 C63.92 410.86 63.07 409.70 62.27 408.51 C61.47 407.31 60.73 406.08 60.05 404.81 C59.38 403.54 58.76 402.24 58.21 400.91 C57.66 399.58 57.18 398.23 56.76 396.85 C56.34 395.48 55.99 394.08 55.71 392.67 C55.43 391.26 55.22 389.84 55.08 388.41 C54.94 386.98 54.87 385.54 54.87 384.11 L54.87 98.64 C54.87 97.20 54.94 95.76 55.08 94.33 C55.22 92.90 55.43 91.48 55.71 90.07 C55.99 88.66 56.34 87.26 56.76 85.89 C57.18 84.51 57.66 83.16 58.21 81.83 C58.76 80.50 59.38 79.20 60.05 77.93 C60.73 76.66 61.47 75.43 62.27 74.24 C63.07 73.04 63.92 71.89 64.83 70.77 C65.75 69.66 66.71 68.60 67.73 67.58 C68.74 66.56 69.81 65.60 70.92 64.69 C72.03 63.77 73.18 62.92 74.38 62.12 C75.57 61.32 76.80 60.58 78.07 59.90 C79.34 59.23 80.64 58.61 81.96 58.06 C83.29 57.51 84.64 57.03 86.02 56.61 C87.40 56.19 88.79 55.84 90.20 55.56 C91.61 55.28 93.03 55.07 94.46 54.93 C95.89 54.79 97.32 54.72 98.76 54.72 Z";
const LOGO_ROO = "M458.01 178.78 L443.12 167.86 L439.48 161.24 L427.90 154.95 C425.59 153.96 423.27 153.63 420.96 153.96 L420.30 148.00 C419.97 145.68 418.97 143.37 417.32 142.04 L413.02 138.07 C412.03 137.08 410.37 136.75 409.05 137.41 L408.39 137.74 C408.06 138.07 407.40 138.40 407.07 138.73 C405.74 138.07 403.76 138.07 402.77 139.06 L402.10 139.40 C400.78 140.39 400.12 142.37 400.78 144.03 L404.09 152.97 C405.08 155.61 407.40 157.93 410.04 159.26 L411.37 159.92 C411.37 159.92 411.37 160.25 411.03 160.25 L401.11 183.09 C398.13 188.05 392.84 191.36 386.56 191.36 L384.90 191.36 L356.12 191.36 C307.17 191.36 267.14 231.08 267.14 280.40 L267.14 299.60 C267.14 318.46 251.93 333.36 233.40 333.36 L172.21 337.00 C167.91 337.00 164.60 340.31 164.60 344.61 L232.74 344.61 L244.65 344.61 C266.48 344.61 285.67 330.71 292.28 309.86 L298.24 291.65 C304.85 297.28 313.45 300.59 322.71 300.59 C324.70 300.59 326.68 300.59 328.67 300.26 L331.65 304.56 L331.65 317.47 L326.02 338.32 C325.36 341.30 327.68 344.28 330.98 344.28 L399.46 344.28 C399.46 342.63 398.80 341.30 397.80 340.31 L407.07 340.31 C407.07 338.65 406.40 337.33 405.41 336.34 C404.42 335.34 402.77 334.68 401.11 334.68 L395.82 334.68 L392.18 331.37 L356.45 331.37 C353.81 331.37 351.82 329.39 351.82 326.74 L351.82 298.60 L366.38 259.22 L388.87 246.31 L395.82 263.85 L395.82 291.32 C399.46 291.32 402.43 289.00 403.43 285.69 C406.73 284.70 409.38 281.72 409.38 278.08 L409.38 241.01 C409.38 238.36 409.71 235.71 410.04 233.07 C421.29 223.47 427.91 209.57 427.91 194.34 L427.91 192.69 C427.91 190.70 429.56 189.04 431.54 189.04 L441.14 189.04 L449.74 191.36 C451.72 192.02 453.71 191.03 454.70 189.38 L457.68 189.38 L459.33 185.73 C460.65 183.42 459.99 180.44 458.01 178.78 Z";

function Roo({ size = 32, variant = "tile" }) {
  const TILE = LOGO_TILE, ROO = LOGO_ROO;
  const ar = 517 / 374; // tile aspect ratio
  if (variant === "mark") {
    // kangaroo silhouette only (no tile); fills with currentColor
    return (
      <svg width={size} height={size} viewBox="160 134 305 215" style={{ display: "block" }} fill="currentColor">
        <path d={ROO} />
      </svg>
    );
  }
  // full tile logo
  return (
    <svg height={size} width={size * ar} viewBox="54 54 517 374" style={{ display: "block" }}>
      <path d={TILE} fill="#222730" />
      <path d={ROO} fill="#FD7014" />
    </svg>
  );
}

// ── Display config (labels / colors / helpers — not data) ────────────
const STATUS_META = {
  requested: { label: "Requested", color: "#6aa9ff" },   // customer-placed, awaiting confirm
  scheduled: { label: "Scheduled", color: "#7c8794" },
  ongoing: { label: "Pour ongoing", color: ORANGE_HOT },   // umbrella status for a continuous pour in flight
  batched: { label: "Loading at yard", color: ORANGE },
  enroute: { label: "En route", color: ORANGE_HOT },
  onsite: { label: "On site", color: GREEN },
  pouring: { label: "Pouring", color: GREEN },
  washout: { label: "Washing out", color: "#e3c04a" },
  returning: { label: "Returning to yard", color: "#4da3ff" },
  complete: { label: "Complete", color: GREEN },
};
// The delivery stages staff can set from the dispatch board, in order. Mirrors
// ORDER_STATUSES in the backend — keep the two in sync.
const ORDER_STATUSES = ["requested", "scheduled", "ongoing", "batched", "enroute", "onsite", "pouring", "washout", "returning", "complete"];
// A continuous pour rolls up to one of these umbrella states (the per-load rows
// carry the individual truck stages). "ongoing" is set automatically by the
// backend while loads are in flight; staff can also set scheduled/complete.
const POUR_STATUSES = ["scheduled", "ongoing", "complete"];
// Statuses that mean a delivery is actively happening (truck in flight or pouring).
const LIVE_STATUSES = ["batched", "ongoing", "enroute", "onsite", "pouring", "returning"];
// The order a customer means by "Track": the one in progress, else the next
// upcoming/scheduled delivery, else (nothing pending) the most recent. Never an old
// completed order by default — that was the bug where Track opened a finished order.
function pickCurrentOrder(orders) {
  if (!orders || !orders.length) return null;
  const byWhenAsc = (a, b) => String(a.when).localeCompare(String(b.when));
  const live = orders.filter((o) => LIVE_STATUSES.includes(o.status));
  if (live.length) return live.slice().sort(byWhenAsc)[0];
  const upcoming = orders.filter((o) => o.status === "scheduled" || o.status === "requested");
  if (upcoming.length) return upcoming.slice().sort(byWhenAsc)[0];
  return orders.slice().sort((a, b) => String(b.when).localeCompare(String(a.when)))[0];
}
// Options for the customer order form. Edit to match what you sell.
const MIXES = ["3000 PSI", "3500 PSI", "4000 PSI", "4500 PSI", "5000 PSI"];
const BUILD_TAG = "build Jan02-v118";   // bump on each deploy to verify clients aren't cached
const DISPATCH_PHONE = "940-577-7475";   // dispatch line — customers can call OR text it (one number, two-way)
const DISPATCH_TEL = "+19405777475";     // E.164 for tel:/sms: links
// A driver's phone as stored on their login (any punctuation) -> "325-262-1710" for
// display and "+13252621710" for a tel: link. Returns null when there's no usable number.
function phoneDigits(p) { const d = String(p || "").replace(/\D/g, ""); return d.length === 11 && d[0] === "1" ? d.slice(1) : d; }
function fmtPhone(p) { const d = phoneDigits(p); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : (d || null); }
function telHref(p) { const d = phoneDigits(p); return d.length === 10 ? `tel:+1${d}` : d ? `tel:${d}` : null; }
// Phones have a working sms: handler; laptops/desktops don't. On desktop we offer
// "Copy & open Google Messages" instead of a dead sms: link.
const IS_MOBILE = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(navigator.userAgent);
const RECOMMENDED_MIX = "3500 PSI";
const TXDOT_MIXES = ["TxDOT Class A", "TxDOT Class B", "TxDOT Class C"];
const PRECAST_MIXES = ["Precast", "Block Fill"];   // specialty mixes
// Anything else priced on the price sheet (e.g. Flowable Fill) is orderable too —
// the sheet is the source of truth, so a mix added there needs no code change.
// Matching mirrors the backend's _mix_matches: case/punctuation-insensitive,
// substring either way, so "TxDot Class A" on the sheet isn't offered twice.
const normMix = (m) => String(m || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
function extraSheetMixes(sheetMixes) {
  const known = [...MIXES, ...TXDOT_MIXES, ...PRECAST_MIXES].map(normMix);
  return (sheetMixes || []).filter((m) => {
    const n = normMix(m);
    return n && !known.some((k) => k.includes(n) || n.includes(k));
  });
}
// One fetch per session, shared by every order form (customer and staff). Falls
// back to the hardcoded groups above if the call fails — the form still works.
function useSheetMixes() {
  const [extra, setExtra] = useState([]);
  useEffect(() => {
    let live = true;
    getMixes()
      .then((r) => { if (live) setExtra(extraSheetMixes(r?.mixes)); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  return extra;
}
// Customers locked to a single mix — they never order anything else, so the mix
// field defaults to (and locks on) it. Matched as a substring of the customer
// name, case-insensitive. The backend enforces this too. Keep in sync there.
const FORCED_MIX = { landers: "Precast" };
function forcedMixFor(name) {
  const n = (name || "").toLowerCase();
  for (const key of Object.keys(FORCED_MIX)) if (n.includes(key)) return FORCED_MIX[key];
  return "";
}
const SLUMPS = ["0\"", "1\"", "2\"", "3\"", "4\"", "5\"", "6\"", "7\""];
// Flowable fill is poured much wetter: it goes up to 10", and picking it sets 10".
const FLOWABLE_SLUMP = "10\"";
const FLOWABLE_SLUMPS = [...SLUMPS, "8\"", "9\"", FLOWABLE_SLUMP];
const isFlowable = (mix) => /flow(able)?\s*fill/i.test(mix || "");
const ADMIXTURES = ["Set Control", "Accelerant", "Fiber", "Color"];
// Selectable fiber products + their standard dose (lbs/yd). MAC 330 is the TxDOT
// standard; Mac Matrix 360 is the legacy macrofiber.
const FIBER_PRODUCTS = [
  { name: "MasterFiber MAC 330", dose: 4 },
  { name: "Mac Matrix 360", dose: 4.5 },
];
const fiberDose = (name) => (FIBER_PRODUCTS.find((f) => f.name === name) || FIBER_PRODUCTS[0]).dose;
const SET_TIMES = ["30 min", "1 hr", "1.5 hr", "2 hr", "3 hr", "4 hr"];
const USES = ["Slab", "Flatwork", "Driveway", "Sidewalk", "Curbs", "Footings", "Foundation", "Patio", "Walls", "Precast", "Block Fill", "Other"];
// When set (build-time), the job-site field uses Google Places for accurate
// addresses; otherwise it falls back to the free OpenStreetMap source.
// Falls back to the project key so the map/Places work even when the build-time
// env var isn't set. This is a browser (client-side) key — it MUST be restricted
// by HTTP referrer to this app's domain in Google Cloud Console.
const GOOGLE_PLACES_KEY = import.meta.env.VITE_GOOGLE_PLACES_KEY || "AIzaSyCw3ArUqZT7XHLujqAmrf6IpXGm1qNe9v4";

const INV_STATUS = {
  paid: { label: "Paid", color: GREEN },
  due: { label: "Due", color: ORANGE },
  overdue: { label: "Past due", color: "#ef5350" },
};
const usd = (n) => (n ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
// Render a UTC timestamp as a US Central clock time (the plant's zone), labelled
// "CT", so a time reads the same regardless of the viewing device's timezone.
const fmtDateTime = (iso) => {
  if (!iso) return "";
  const s = /[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z";   // treat naive timestamps as UTC
  return new Date(s).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " CT";
};

// "3m ago" style label. The backend sends naive UTC (datetime.utcnow), so mark
// it as UTC before parsing — otherwise the browser reads it as local time and
// shows an offset the size of your timezone.
function timeAgo(iso) {
  if (!iso) return "";
  const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso);
  const t = new Date(hasTz ? iso : iso + "Z").getTime();
  const secs = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (secs < 10) return "just now";
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

const C = { cond: "'Barlow Condensed', sans-serif", body: "Barlow, sans-serif" };

function bez(p0, p1, p2, t) {
  const x = (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * p1.x + t ** 2 * p2.x;
  const y = (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * p1.y + t ** 2 * p2.y;
  const dx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  return { x, y, ang: (Math.atan2(dy, dx) * 180) / Math.PI };
}

function StatusPill({ status, label }) {
  const m = STATUS_META[status] || STATUS_META.scheduled;
  return (
    <span style={{ background: m.color + "22", color: m.color, fontFamily: C.body }} className="px-2.5 py-1 rounded-full text-xs font-semibold tracking-wide uppercase">
      {label || m.label}
    </span>
  );
}

// Compact past/completed order row: tap the left to view it, or "Again" to
// reorder it in one tap. (Separate buttons, not nested.)
function PastOrderRow({ o, onOpen, onReorder }) {
  return (
    <div className="flex items-stretch gap-2 mb-2.5">
      <button onClick={() => onOpen(o)} className="flex-1 min-w-0 text-left rounded-2xl p-3 transition-transform active:scale-[0.98]" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="flex items-center gap-2">
          <span style={{ color: ORANGE, fontFamily: C.cond }} className="text-xs font-bold tracking-wider">{o.ref}</span>
          <span className="text-white/40 text-xs">·</span>
          <span className="text-white/55 text-xs">{formatOrderDate(o.when)}</span>
        </div>
        <div style={{ fontFamily: C.cond }} className="text-white text-base font-semibold leading-tight mt-0.5 truncate">{o.project || o.site}</div>
        <div className="text-white/45 text-xs mt-0.5 truncate">{o.mix} · {o.qty}</div>
      </button>
      {onReorder && (
        <button onClick={() => onReorder(o)} title="Order this again" className="shrink-0 rounded-2xl px-3 flex flex-col items-center justify-center gap-0.5 font-bold active:scale-95 transition-transform" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>
          <Plus size={16} /><span className="text-[11px]">Again</span>
        </button>
      )}
    </div>
  );
}

// Compact row for the dispatch board's Completed column — completed orders are
// just reference, so we skip the full controls. One line of summary + Archive
// (clear it off the board). Full details/batch ticket live under "Past orders".
function CompletedRow({ o, onArchived }) {
  const [busy, setBusy] = useState(false);
  const archive = async () => {
    setBusy(true);
    try { onArchived(await setOrderArchived(o.ref, true)); }
    catch (e) { alert(e.message); setBusy(false); }
  };
  return (
    <div className="flex items-stretch gap-2 mb-1.5">
      <div className="flex-1 min-w-0 rounded-xl px-2.5 py-2" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="flex items-center gap-1.5">
          <CheckCircle2 size={12} color={GREEN} className="shrink-0" />
          <span style={{ color: ORANGE, fontFamily: C.cond }} className="text-xs font-bold tracking-wider">{o.ref}</span>
          <span className="text-white/30 text-xs">·</span>
          <span className="text-white/50 text-xs truncate">{formatOrderDate(o.when)}</span>
        </div>
        <div className="text-white/70 text-xs mt-0.5 truncate" style={{ fontFamily: C.body }}>{o.customer} · {o.mix} · {o.qty}</div>
      </div>
      <button onClick={archive} disabled={busy} title="Archive — clear from the board" className="shrink-0 rounded-xl px-2.5 flex items-center justify-center active:scale-95 transition-transform disabled:opacity-50" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", color: "rgba(255,255,255,0.7)" }}>
        <Inbox size={14} />
      </button>
    </div>
  );
}

// Is this truck being loaded right now? The server marks a load "batched" as soon
// as it has a truck and a driver, which can be the day before, so also check that
// the order is due and the truck is in the yard (or has no GPS to say otherwise).
const isFutureOrder = (o) => /^\d{4}-\d{2}-\d{2}$/.test(o.when || "") && o.when > localToday();
function isLoadingNow(o, l) {
  if (l.status !== "batched" || isFutureOrder(o)) return false;
  const mi = milesBetween(l.truck_position, PLANT);
  return mi == null || mi < 0.35;
}
// What a customer is told about one truck. Once it reaches them we stop: no pour
// time, no trip back to the yard.
function custTruckStage(o, l) {
  if (o.status === "complete" || l.has_signature || ["returning", "complete"].includes(l.status)) return "delivered";
  if (["onsite", "pouring", "washout"].includes(l.status)) return "here";
  if (l.status === "enroute" && !isFutureOrder(o)) return "enroute";
  return isLoadingNow(o, l) ? "loading" : "waiting";
}
const CUST_STAGES = {
  requested: { label: "Waiting to be confirmed", color: "#6aa9ff" },
  scheduled: { label: "Scheduled", color: "#9aa5b1" },
  waiting: { label: "Not loaded yet", color: "#9aa5b1" },
  between: { label: "More on the way soon", color: "#9aa5b1" },
  loading: { label: "Loading now", color: "#fac775" },
  enroute: { label: "On the way", color: "#4da3ff" },
  here: { label: "Arrived", color: GREEN },
  delivered: { label: "Delivered", color: GREEN },
};
// Concrete still to be sent: a truck that hasn't loaded, or yards with no truck yet.
function moreToCome(o) {
  const ts = orderTrucks(o);
  return ts.some((l) => custTruckStage(o, l) === "waiting") || ts.reduce((n, l) => n + parseYards(String(l.qty ?? "")), 0) < parseYards(o.qty) - 0.25;
}
// The whole order in one word, led by the truck the customer is waiting on.
function custOrderStage(o) {
  if (o.status === "complete") return "delivered";
  if (o.status === "requested") return "requested";
  const st = orderTrucks(o).map((l) => custTruckStage(o, l));
  for (const k of ["enroute", "loading", "here"]) if (st.includes(k)) return k;
  return !st.includes("delivered") ? "scheduled" : moreToCome(o) ? "between" : "delivered";
}
const sitePin = (o) => (o.site_lat != null && o.site_lng != null ? { lat: o.site_lat, lng: o.site_lng } : null);
const truckName = (label) => `Truck ${shortTruck(label)}`;
// Job locations for orders dispatch hasn't pinned yet, looked up from the address
// once each, so the first screen can say how far away a truck is.
const _sitePins = {};
function useSitePins(orders) {
  const [, bump] = useState(0);
  const need = [...new Set(orders.filter((o) => !sitePin(o) && o.site && ["loading", "enroute"].includes(custOrderStage(o))).map((o) => o.site))].join("|");
  useEffect(() => {
    let alive = true;
    const todo = need.split("|").filter((a) => a && !(a in _sitePins));
    if (todo.length) loadGoogleMaps().then((maps) => todo.forEach((a) => {
      if (a in _sitePins) return;
      _sitePins[a] = null;
      try { new maps.Geocoder().geocode({ address: a }, (res, ok) => { if (ok === "OK" && res?.[0]) { const l = res[0].geometry.location; _sitePins[a] = { lat: l.lat(), lng: l.lng() }; if (alive) bump((n) => n + 1); } }); } catch { /* no lookup: the card still says it's on the way */ }
    })).catch(() => {});
    return () => { alive = false; };
  }, [need]);
  return (o) => sitePin(o) || _sitePins[o.site] || null;
}
// Road miles and minutes between two points, the same rough rule as the board's ETAs.
function roadTrip(from, to) {
  const mi = milesBetween(from, to);
  return mi == null ? null : { mi: mi * 1.3, min: Math.round((mi * 1.3) / 30 * 60), close: mi < 0.2 };
}
const milesLabel = (mi) => `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} miles`;

// Top of the customer's first screen: how far away the next truck is, across all
// their orders. On the road beats loading, loading beats what's only scheduled.
function NextTruckCard({ orders, pinOf, onOpen }) {
  const all = orders.filter((o) => o.status !== "complete" && o.status !== "requested").flatMap((o) => {
    const ts = orderTrucks(o).map((l) => ({ o, l, stage: custTruckStage(o, l) })), coming = ts.filter((x) => x.stage === "enroute" || x.stage === "loading");
    if (coming.length) return coming.map((x) => ({ ...x, trip: roadTrip(x.stage === "enroute" ? x.l.truck_position : PLANT, pinOf(o)) }));
    const stage = custOrderStage(o), here = ts.find((x) => x.stage === "here");
    if (here && !moreToCome(o)) return [here];
    if (here || stage === "between") return [{ o, l: null, stage: "between" }];
    return stage === "scheduled" && !(/^\d{4}-\d{2}-\d{2}$/.test(o.when || "") && o.when < localToday()) ? [{ o, l: null, stage }] : [];
  });
  const rank = (x) => ["enroute", "loading", "between", "here", "scheduled"].indexOf(x.stage), when = (o) => `${o.when} ${o.time || ""}`;
  const next = all.sort((a, b) => rank(a) - rank(b) || (a.trip?.min ?? 999) - (b.trip?.min ?? 999) || when(a.o).localeCompare(when(b.o)))[0];
  if (!next) return null;
  const { o, l, stage, trip } = next, m = CUST_STAGES[stage], day = formatOrderDate(o.when), at = fmtClock(o.time);
  const yd = l && parseYards(String(l.qty ?? "")) ? ` · ${fmtYards(parseYards(String(l.qty)))} yd` : "";
  const arriving = trip && (trip.close || trip.min <= 0);
  const [big, small] = {
    enroute: [!trip ? "On the way" : arriving ? "Arriving now" : `${trip.min} min away`, `${truckName(l?.truck)}${yd}${trip && !arriving ? ` · ${milesLabel(trip.mi)} to go` : ""}`],
    loading: ["Loading now", `${truckName(l?.truck)}${yd}${trip ? ` · about ${Math.max(1, trip.min)} min away once it leaves` : ""}`],
    here: ["Arrived", `${truckName(l?.truck)}${yd} · last truck for this order`],
    between: ["Not loaded yet", "This updates when the next truck starts loading."],
    scheduled: [[day, at].filter(Boolean).join(" at ") || "Scheduled", "Distance and time show here once your truck leaves."],
  }[stage];
  return (
    <button onClick={() => onOpen(o)} className="w-full text-left rounded-2xl p-4 mb-3 active:scale-[0.98] transition-transform" style={{ background: m.color + "1f", border: `1.5px solid ${m.color}`, fontFamily: C.body }}>
      <div className="flex items-center justify-between gap-2 text-sm font-semibold text-white/75"><span className="truncate">{stage === "here" ? "Your truck" : "Next truck"} · {o.project || o.site}</span><ChevronRight size={16} className="shrink-0" /></div>
      <div className={`${stage === "scheduled" ? "text-2xl" : "text-4xl"} font-bold leading-tight mt-1`} style={{ color: stage === "scheduled" ? "#fff" : m.color, fontFamily: C.cond }}>{big}</div>
      <div className="text-white/80 text-sm mt-1">{small}</div>
      <StageSteps stage={stage} along={l && tripDone(l.truck_position, pinOf(o))} />
    </button>
  );
}

// One order in the customer's list: when, where, what, and where it stands.
function OrderCard({ o, onOpen, showPay = true, pin }) {
  const stage = custOrderStage(o), m = CUST_STAGES[stage], live = ["loading", "enroute", "here", "between"].includes(stage);
  const mine = orderTrucks(o).filter((l) => custTruckStage(o, l) === stage);
  const eta = stage === "enroute" && pin ? mine.filter((l) => l.truck_position).map((l) => etaFor("enroute", l.truck_position, pin)).sort((a, b) => (parseInt(a) || 0) - (parseInt(b) || 0))[0] || "" : "";
  const who = ["loading", "enroute", "here"].includes(stage) ? (mine.length > 1 ? `${mine.length} trucks` : truckName(mine[0].truck)) : "";
  return (
    <button onClick={() => onOpen(o)} className="w-full text-left rounded-2xl overflow-hidden mb-3 transition-transform active:scale-[0.98]" style={{ background: NAVY, border: `1px solid ${live ? m.color + "77" : "rgba(255,255,255,0.08)"}`, fontFamily: C.body }}>
      <div className="p-4">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-white text-xl font-bold truncate" style={{ fontFamily: C.cond }}>{o.project || o.site}</span>
          <span className="text-white text-xl font-bold shrink-0 whitespace-nowrap" style={{ fontFamily: C.cond }}>{fmtYards(parseYards(o.qty))} <span className="text-white/50 text-sm font-semibold">yd</span></span>
        </div>
        <div className="text-white/60 text-sm mt-0.5 truncate">{[[formatOrderDate(o.when), fmtClock(o.time)].filter(Boolean).join(" "), o.mix].filter(Boolean).join(" · ")}</div>
        {showPay && o.prepay_required && !o.prepaid && (
          <div className="flex items-center gap-1.5 mt-2 text-sm font-bold" style={{ color: ORANGE }}><CreditCard size={14} /> Payment due before delivery</div>
        )}
      </div>
      <div className="px-4 py-2.5 flex items-center gap-2 text-sm font-bold" style={{ background: m.color + "1f", color: m.color }}>
        <span className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ background: m.color }} />
        <span className="flex-1 min-w-0 truncate">{m.label}{who ? ` · ${who}` : ""}{eta ? ` · ${eta}` : ""}</span>
        <ChevronRight size={16} className="shrink-0 opacity-70" />
      </div>
    </button>
  );
}

function TrackMap({ progress }) {
  const plant = { x: 40, y: 210 };
  const ctrl = { x: 150, y: 30 };
  const site = { x: 280, y: 150 };
  const truck = bez(plant, ctrl, site, progress);
  const atSite = progress > 0.92;
  return (
    <svg viewBox="0 0 320 240" className="w-full rounded-2xl" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.06)" }}>
      {Array.from({ length: 8 }).map((_, i) => <line key={"v" + i} x1={i * 45} y1="0" x2={i * 45} y2="240" stroke="rgba(255,255,255,0.04)" />)}
      {Array.from({ length: 6 }).map((_, i) => <line key={"h" + i} x1="0" y1={i * 45} x2="320" y2={i * 45} stroke="rgba(255,255,255,0.04)" />)}

      {/* geofences (One Step GPS) */}
      <circle cx={plant.x} cy={plant.y} r="26" fill="none" stroke="rgba(231,115,42,0.35)" strokeWidth="1.5" strokeDasharray="3 4" />
      <circle cx={site.x} cy={site.y} r="26" fill="none" stroke={atSite ? GREEN : "rgba(39,192,138,0.4)"} strokeWidth="1.5" strokeDasharray="3 4" />
      {atSite && <circle cx={site.x} cy={site.y} r="26" fill="rgba(39,192,138,0.12)" />}

      <path d={`M${plant.x},${plant.y} Q${ctrl.x},${ctrl.y} ${site.x},${site.y}`} fill="none" stroke="rgba(231,115,42,0.25)" strokeWidth="4" strokeDasharray="2 7" strokeLinecap="round" />
      <path d={`M${plant.x},${plant.y} Q${ctrl.x},${ctrl.y} ${site.x},${site.y}`} fill="none" stroke={ORANGE} strokeWidth="4" strokeLinecap="round" strokeDasharray="400" strokeDashoffset={400 - 400 * progress} />

      <g><circle cx={plant.x} cy={plant.y} r="9" fill={NAVY} stroke={ORANGE} strokeWidth="2" /><text x={plant.x} y={plant.y + 30} fill="rgba(255,255,255,0.5)" fontSize="9" textAnchor="middle" fontFamily="Barlow">PLANT</text></g>
      <g><rect x={site.x - 7} y={site.y - 7} width="14" height="14" rx="3" fill={ORANGE_HOT} /><text x={site.x} y={site.y + 30} fill="rgba(255,255,255,0.5)" fontSize="9" textAnchor="middle" fontFamily="Barlow">SITE</text></g>

      <g transform={`translate(${truck.x},${truck.y})`}>
        <circle r="15" fill={ORANGE} opacity="0.25"><animate attributeName="r" values="13;19;13" dur="1.8s" repeatCount="indefinite" /><animate attributeName="opacity" values="0.35;0;0.35" dur="1.8s" repeatCount="indefinite" /></circle>
        <g transform={`rotate(${truck.ang})`}><circle r="12" fill="#fff" /><Truck x={-6.5} y={-6.5} width={13} height={13} color={NAVY} /></g>
      </g>
    </svg>
  );
}

// Package-tracking style line for the truck the customer is waiting on: a check at
// each step reached, and the line fills toward the next one. Between "On the way"
// and "Arrived" it follows the truck's real distance (`along`, 0 to 1).
function StageSteps({ stage, along }) {
  const at = { scheduled: 0, between: 0, loading: 1, enroute: 2, here: 3, delivered: 3 }[stage] ?? 0, c = CUST_STAGES[stage].color;
  const past = at === 3 ? 0 : stage === "enroute" ? Math.min(0.9, Math.max(0.08, along ?? 0.3)) : stage === "loading" ? 0.5 : 0;
  const steps = ["Scheduled", "Loading", "On the way", stage === "delivered" ? "Delivered" : "Arrived"], color = at === 0 ? "#9aa5b1" : c;
  return (
    <div className="mt-4" style={{ fontFamily: C.body }} role="img" aria-label={`Step ${at + 1} of 4: ${steps[at]}`}>
      <div className="relative h-7">
        <div className="absolute rounded-full" style={{ left: 14, right: 14, top: 12, height: 4, background: "rgba(255,255,255,0.25)" }} />
        <div className="absolute" style={{ left: 14, right: 14, top: 10, height: 8 }}><div className="h-full rounded-full" style={{ width: `${((at + past) / 3) * 100}%`, background: color, transition: "width 1s" }} /></div>
        <div className="absolute inset-0 flex justify-between">
          {steps.map((s, i) => (
            <span key={s} className="w-7 h-7 rounded-full flex items-center justify-center" style={i <= at ? { background: color } : { background: NAVY_DEEP, border: "3px solid rgba(255,255,255,0.4)" }}>
              {i <= at && <Check size={17} strokeWidth={3.5} color={NAVY_DEEP} />}
            </span>
          ))}
        </div>
      </div>
      <div className="relative h-5 mt-1.5 text-[13px]">
        {steps.map((s, i) => <span key={s} className="absolute whitespace-nowrap" style={{ ...(i === 0 ? { left: 0 } : i === 3 ? { right: 0 } : { left: `calc(14px + (100% - 28px) * ${i / 3})`, transform: "translateX(-50%)" }), color: i === at ? "#fff" : "rgba(255,255,255,0.6)", fontWeight: i === at ? 700 : 500 }}>{s}</span>)}
      </div>
    </div>
  );
}
// How much of the drive from the plant to the job is behind the truck.
function tripDone(pos, pin) {
  const whole = milesBetween(PLANT, pin), left = milesBetween(pos, pin);
  return whole && left != null ? 1 - left / whole : null;
}

// Short ETA-to-site label for a tracked truck: real distance when we have its GPS
// and the geocoded job site, else a rough estimate from delivery progress.
// "At yard" while it's still loading, "On site"/"Done" once it has arrived.
function etaFor(status, pos, siteLatLng, progress) {
  if (["onsite", "pouring"].includes(status)) return "On site";
  if (status === "complete") return "Done";
  if (status === "batched") return "At yard";   // still loading; ETA starts once en route
  if (status === "returning") {
    // Heading back to the yard — ETA to the plant so dispatch knows when it'll reload.
    const rem = milesBetween(pos, PLANT);
    if (rem == null) return "To yard";
    const min = Math.round((rem * 1.3) / 30 * 60);
    return rem < 0.2 || min <= 0 ? "At yard" : `${min} min to yard`;
  }
  const rem = milesBetween(pos, siteLatLng);
  const min = rem != null ? Math.round((rem * 1.3) / 30 * 60) : Math.max(0, Math.round((1 - (progress || 0)) * 22));
  return (rem != null && rem < 0.2) || min <= 0 ? "Arriving" : `${min} min`;
}

function TrackScreen({ order, onBack, onChanged, canFinance = true }) {
  const [live, setLive] = useState(order);                        // full order, refreshed live
  const [siteLatLng, setSiteLatLng] = useState(null);             // job site coords (from the map's geocode) — for a real ETA
  const [payErr, setPayErr] = useState("");
  const [showEdit, setShowEdit] = useState(false);
  const [showReorder, setShowReorder] = useState(false);   // "Order again" — new order pre-filled from this one
  const [showSignedTicket, setShowSignedTicket] = useState(false);   // signed delivery ticket (proof of delivery)
  // Workers manage orders like a customer; only billing (canFinance) is hidden.
  const editable = ["requested", "scheduled"].includes(live.status);
  const cancelOrder = async () => {
    if (!window.confirm(`Cancel order ${order.ref}? This can't be undone.`)) return;
    try { await deleteOrder(order.ref); onChanged && onChanged(); onBack(); }
    catch (e) { alert(e.message); }
  };

  // COD: open the QuickBooks pay link for this order (fetched live).
  const payCod = async () => {
    const w = window.open("", "_blank");
    setPayErr("");
    try {
      const r = await getOrderPaymentStatus(order.ref);
      if (r.link) { if (w) w.location = r.link; else window.location.href = r.link; }
      else { if (w) w.close(); setPayErr(r.prepaid ? "This order is already paid." : "Payment link isn't ready yet — Aussieblock is setting it up."); }
    } catch (e) { if (w) w.close(); setPayErr(e.message); }
  };

  // LIVE: poll the whole order every few seconds so the map, the per-truck
  // statuses and the ETAs reflect real backend state (the GPS poller advances
  // each load — mock movement now, real One Step GPS later).
  useEffect(() => { setLive(order); }, [order.ref]);   // reset when switching orders
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try { const fresh = await getOrder(order.ref); if (alive && fresh) setLive(fresh); }
      catch { /* ignore transient errors; keep last value */ }
    };
    tick();
    const iv = setInterval(tick, 4000);
    return () => { alive = false; clearInterval(iv); };
  }, [order.ref]);

  // The screen follows the truck the customer is waiting on: the nearest one on the
  // way, else one being loaded, else one that has arrived.
  const o = { ...order, ...live }, stage = custOrderStage(o), m = CUST_STAGES[stage];
  const trucks = orderTrucks(o).map((l) => ({ ...l, stage: custTruckStage(o, l) }));
  const pinOf = useSitePins([o]), pin = pinOf(o) || siteLatLng;   // where dispatch last saw a truck parked on this job beats the address lookup
  const etaOf = (l) => (l.stage === "enroute" && l.truck_position && pin ? etaFor("enroute", l.truck_position, pin) : "");
  const away = (l) => milesBetween(l.truck_position, pin) ?? 999;
  const lead = trucks.filter((l) => l.stage === stage).sort((a, b) => away(a) - away(b))[0] || null;
  const yd = (v) => fmtYards(parseYards(String(v ?? "")));
  const sum = (k) => trucks.filter((l) => l.stage === k).reduce((n, l) => n + parseYards(String(l.qty ?? "")), 0);
  const ordered = parseYards(o.qty), got = sum("delivered");
  const sofar = [["here", "at your site"], ["enroute", "on the way"], ["loading", "loading"]].map(([k, t]) => sum(k) && `${fmtYards(sum(k))} yd ${t}`).filter(Boolean).join(" · ");
  const when = [formatOrderDate(o.when), fmtClock(o.time)].filter(Boolean).join(" at ");
  const others = trucks.filter((l) => l !== lead && l.stage === "loading").length;
  const trip = lead && roadTrip(stage === "enroute" ? lead.truck_position : PLANT, pin), leadEta = lead ? etaOf(lead) : "";
  const say = {
    requested: ["Waiting to be confirmed", "We'll confirm this delivery shortly."],
    scheduled: ["Scheduled", when ? `${when}. You'll see here when your truck starts loading.` : "We'll confirm the day and time."],
    loading: ["Loading now", lead && `${truckName(lead.truck)} is at the plant loading ${yd(lead.qty)} yd. ${trip ? `It's about ${Math.max(1, trip.min)} min away once it leaves.` : "Your arrival time shows here once it leaves."}`],
    enroute: [!leadEta ? "On the way" : leadEta === "Arriving" ? "Arriving now" : `${leadEta} away`, lead && `${truckName(lead.truck)} is on the way with ${yd(lead.qty)} yd${trip && leadEta && leadEta !== "Arriving" ? `, ${milesLabel(trip.mi)} to go` : ""}.${others ? ` ${others === 1 ? "Another truck is" : `${others} more trucks are`} loading.` : ""}`],
    here: ["Your truck has arrived", lead && `${truckName(lead.truck)} · ${yd(lead.qty)} yd`],
    between: ["More on the way soon", "You'll see here when the next truck starts loading."],
    delivered: ["Delivered", "Your concrete has been delivered. Thank you!"],
  }[stage];
  const btn = "rounded-2xl py-3 flex items-center justify-center gap-2 font-semibold text-white active:scale-95 transition-transform", btnSt = { background: NAVY, border: "1px solid rgba(255,255,255,0.18)", fontFamily: C.body };
  const viewTicket = (l) => (l.seq == null ? openBatchTicket(o.ref) : openLoadBatchTicket(o.ref, l.seq)).catch((e) => alert(e.message));

  return (
    <div className="px-4 pb-6 pt-2" style={{ fontFamily: C.body }}>
      <div className="flex items-center justify-between mb-2">
        <button onClick={onBack} className="flex items-center gap-1 text-white/70 text-sm py-1 active:opacity-60"><ChevronLeft size={18} /> My orders</button>
        <span className="text-white/50 text-sm">{o.ref}</span>
      </div>
      <h2 style={{ fontFamily: C.cond }} className="text-white text-2xl font-bold leading-tight">{o.project || o.site}</h2>
      <p className="text-white/60 text-sm mt-0.5">{[when, o.mix, `${fmtYards(ordered)} yd`].filter(Boolean).join(" · ")}</p>

      {canFinance && o.prepay_required && !o.prepaid && (
        <div className="rounded-2xl p-4 mt-3" style={{ background: "rgba(231,115,42,0.12)", border: `1px solid ${ORANGE}` }}>
          <div className="text-white font-bold text-base" style={{ fontFamily: C.cond }}>Payment required before delivery</div>
          <div className="text-white/60 text-sm mt-0.5">This is a COD order. Pay now to get your delivery scheduled.</div>
          <button onClick={payCod} className="w-full mt-2.5 rounded-xl py-2.5 flex items-center justify-center gap-2 font-bold active:scale-[0.98]" style={{ background: ORANGE, color: NAVY_DEEP }}><CreditCard size={16} /> Pay now</button>
          {payErr && <div className="text-sm mt-1.5" style={{ color: "#ff8a85" }}>{payErr}</div>}
        </div>
      )}

      {canFinance && o.prepay_required && o.prepaid && <div className="mt-2 flex items-center gap-1.5 text-sm" style={{ color: GREEN }}><CheckCircle2 size={14} /> Payment received</div>}

      <div className="rounded-2xl p-4 mt-3" style={{ background: m.color + "1f", border: `1px solid ${m.color}77` }}>
        <div className="text-2xl font-bold leading-tight" style={{ color: m.color, fontFamily: C.cond }}>{say[0]}</div>
        {say[1] && <div className="text-white/80 text-sm mt-1">{say[1]}</div>}
        {stage !== "requested" && <StageSteps stage={stage} along={lead && tripDone(lead.truck_position, pin)} />}
      </div>

      {stage === "enroute" && lead && (
        <div className="mt-3"><GoogleTrackMap key={lead.truck} site={o.site} truckPosition={lead.truck_position} truckLabel={shortTruck(lead.truck)} progress={lead.progress || 0.05} onSite={setSiteLatLng} /></div>
      )}
      {lead && ["loading", "enroute", "here"].includes(stage) && lead.driver && lead.driver !== "—" && telHref(lead.driver_phone) && (
        <a href={telHref(lead.driver_phone)} className={btn + " w-full mt-3"} style={{ ...btnSt, color: GREEN, background: GREEN + "18", border: `1px solid ${GREEN}55` }}><Phone size={17} /> Call your driver, {lead.driver}</a>
      )}

      {trucks.length > 0 && (
        <div className="mt-3 rounded-2xl p-4" style={{ background: NAVY }}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-white text-lg font-bold" style={{ fontFamily: C.cond }}>{fmtYards(got)} of {fmtYards(ordered)} yd delivered</span>
            <span className="text-white/60 text-sm whitespace-nowrap">{trucks.length} truck{trucks.length === 1 ? "" : "s"}</span>
          </div>
          <div className="w-full h-2 rounded-full overflow-hidden mt-2 flex" style={{ background: "rgba(255,255,255,0.12)" }}>
            {["delivered", "here", "enroute", "loading"].map((k) => sum(k) > 0 && <div key={k} style={{ width: `${(sum(k) / Math.max(ordered, sum("delivered") + sum("here") + sum("enroute") + sum("loading"))) * 100}%`, background: CUST_STAGES[k].color, opacity: k === "here" ? 0.6 : 1 }} />)}
          </div>
          {sofar && <div className="text-white/60 text-sm mt-1.5">{sofar}</div>}
          <div className="mt-2">
            {trucks.map((l) => (
              <div key={l.seq ?? "order"} className="flex items-center justify-between gap-3 py-2.5" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
                <div className="min-w-0">
                  <div className="text-white text-base font-semibold truncate" style={{ fontFamily: C.cond }}>{l.truck && l.truck !== "—" ? truckName(l.truck) : `Load ${l.seq}`} · {yd(l.qty)} yd</div>
                  <div className="text-sm font-semibold flex items-center gap-1.5" style={{ color: CUST_STAGES[l.stage].color }}>{l.stage === "delivered" && <CheckCircle2 size={14} />}{CUST_STAGES[l.stage].label}{etaOf(l) ? ` · ${etaOf(l)}` : ""}</div>
                </div>
                {l.has_batch_ticket && <button onClick={() => viewTicket(l)} className="shrink-0 flex items-center gap-1.5 text-sm font-semibold text-white px-3 py-2 rounded-lg active:scale-95 transition-transform" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.18)" }}><FileText size={15} /> Ticket</button>}
              </div>
            ))}
          </div>
        </div>
      )}
      {/* A ticket on the order itself: older orders from before tickets were per truck. */}
      {o.has_batch_ticket && !trucks.some((l) => l.has_batch_ticket) && <button onClick={() => openBatchTicket(o.ref).catch((e) => alert(e.message))} className={btn + " w-full mt-3"} style={btnSt}><FileText size={17} /> Batch ticket</button>}
      {live.has_signature && <button onClick={() => setShowSignedTicket(true)} className={btn + " w-full mt-3"} style={btnSt}><CheckCircle2 size={17} color={GREEN} /> Signed delivery ticket</button>}

      {(orderExtras(o) || o.use_for || o.notes || o.project) && (
        <div className="mt-3 px-1 text-sm text-white/60">
          {o.project && <div className="flex items-start gap-1.5"><MapPin size={14} className="mt-0.5 shrink-0" /> {o.site}</div>}
          {orderExtras(o) && <div className="mt-1">{orderExtras(o)}</div>}
          {o.use_for && <div className="mt-1">For: {o.use_for}</div>}
          {o.notes && <div className="mt-1">Note: {o.notes}</div>}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 mt-4">
        <a href={`tel:${DISPATCH_TEL}`} className={btn} style={btnSt}><Phone size={16} color={ORANGE} /> Call dispatch</a>
        <a href={`sms:${DISPATCH_TEL}`} className={btn} style={btnSt}><Send size={16} color={ORANGE} /> Text dispatch</a>
        {editable && <button onClick={() => setShowEdit(true)} className={btn} style={btnSt}><FileText size={16} /> Change order</button>}
        {editable && <button onClick={cancelOrder} className={btn} style={{ ...btnSt, color: "#ff8a85" }}><X size={16} /> Cancel order</button>}
      </div>
      <button onClick={() => setShowReorder(true)} className={btn + " w-full mt-3"} style={stage === "delivered" ? { background: ORANGE, color: NAVY_DEEP } : btnSt}><Plus size={17} /> Order this again</button>

      {showSignedTicket && <DeliveryTicketModal order={live} onClose={() => setShowSignedTicket(false)} />}
      {showEdit && <EditOrderModal order={order} onClose={() => setShowEdit(false)} onSaved={() => { setShowEdit(false); onChanged && onChanged(); onBack(); }} />}
      {showReorder && <OrderConcreteModal initial={order} onClose={() => setShowReorder(false)} onPlaced={() => { setShowReorder(false); onChanged && onChanged(); onBack(); }} companyName={order.customer} />}
    </div>
  );
}

// Build a readable address from a Photon (OpenStreetMap) result.
function addrString(p) {
  const line1 = [p.housenumber, p.street || p.name].filter(Boolean).join(" ");
  const line2 = [p.city || p.county, p.state, p.postcode].filter(Boolean).join(", ");
  return [line1, line2].filter(Boolean).join(", ");
}

// Job-site input with as-you-type address suggestions (free, no API key — Photon /
// OpenStreetMap, biased to the San Angelo plant). Click a suggestion to fill it in.
function AddressInput({ value, onChange, placeholder, inCls, inSt, wrapClass = "" }) {
  const [sugs, setSugs] = useState([]);
  const [open, setOpen] = useState(false);
  const skip = useRef(false);

  useEffect(() => {
    if (skip.current) { skip.current = false; return; }
    const q = (value || "").trim();
    if (q.length < 3) { setSugs([]); return; }
    const t = setTimeout(async () => {
      // Proxied through our backend (server-side Google call) so it works on the
      // live domain regardless of the browser key's referrer restrictions.
      try {
        const d = await placeSuggestions(q);
        setSugs(d.suggestions || []);
        setOpen(true);
      } catch { setSugs([]); }
    }, 250);
    return () => clearTimeout(t);
  }, [value]);

  const pick = (s) => { skip.current = true; onChange(s); setSugs([]); setOpen(false); };

  return (
    <div className={"relative " + wrapClass}>
      <input value={value} onChange={(e) => { onChange(e.target.value); setOpen(true); }} onBlur={() => setTimeout(() => setOpen(false), 150)} placeholder={placeholder} autoComplete="off" className={inCls} style={inSt} />
      {open && sugs.length > 0 && (
        <div className="absolute z-20 left-0 right-0 mt-1 rounded-lg overflow-hidden max-h-44 overflow-y-auto shadow-xl" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.18)" }}>
          {sugs.map((s, i) => (
            <button key={i} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)} className="w-full text-left px-3 py-2 text-sm text-white border-b border-white/5 active:bg-white/10 flex items-start gap-2" style={{ fontFamily: C.body }}>
              <MapPin size={13} className="mt-0.5 shrink-0 text-white/40" /> {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Shared concrete-spec fields (mix, use, qty, slump, admixtures + the detail
// inputs and short-load fee). Used by BOTH the customer order form and the staff
// "New order" form so they stay identical. Returns the fields JSX plus helpers.
// Reconstruct spec state from an existing order (for the edit form), or defaults.
function parseSpec(o = {}) {
  const mix = o.mix || RECOMMENDED_MIX;
  const qty = String(o.qty || "").replace(/[^\d.]/g, "");
  const slump = o.slump || "5\"";
  const uf = o.use_for || "";
  const useFor = !uf ? "" : (USES.includes(uf) ? uf : "Other");
  const useOther = useFor === "Other" ? uf : "";
  const admix = []; let extraSet = "1 hr", fiberLbs = "", colorDetail = "", fiberType = FIBER_PRODUCTS[0].name, airOz = "", lifeLbs = "";
  String(o.admixtures || "").split(",").map((s) => s.trim()).filter(Boolean).forEach((p) => {
    if (p.startsWith("Set Control")) { admix.push("Set Control"); const m = p.match(/\+\s*(.+)/); if (m) extraSet = m[1].trim(); }
    else if (/fiber|matrix|mac\s*3\d0/i.test(p)) {
      admix.push("Fiber");
      // Which product was chosen, and its dose (digit-safe: the lbs number, not 330/360).
      fiberType = /360|matrix/i.test(p) ? "Mac Matrix 360" : "MasterFiber MAC 330";
      const m = p.match(/([\d.]+)\s*lbs/i);
      if (m) { const t = parseFloat(m[1]); if (t && t !== fiberDose(fiberType)) fiberLbs = m[1]; }   // blank field = the product's standard dose
    }
    else if (p.startsWith("Color")) { admix.push("Color"); const m = p.match(/Color:\s*(.+)/); if (m) colorDetail = m[1].trim(); }
    else if (p === "Accelerant") admix.push("Accelerant");
    // MasterAir AE90 — added at the truck, not batched at the plant, so this is
    // the only record of it (the read_protocol reader hand-adds it to the
    // certified ticket from this same text). Blank field = the standard 3 oz/yd.
    else if (/masterair|air\s*entrain|\bae\s*90\b/i.test(p)) {
      admix.push("Air Entrainer");
      const m = p.match(/([\d.]+)\s*oz/i);
      if (m) { const t = parseFloat(m[1]); if (t && t !== 3) airOz = m[1]; }
    }
    // MasterLife 300D — specialty durability admixture dosed in lbs/yd.
    else if (/masterlife|300\s*d\b/i.test(p)) {
      admix.push("MasterLife 300D");
      const m = p.match(/([\d.]+)\s*lb/i);
      if (m) { const t = parseFloat(m[1]); if (t && t !== 9.5) lifeLbs = m[1]; }   // blank field = the standard 9.5 lbs/yd
    }
  });
  return { mix, qty, slump, useFor, useOther, admix, extraSet, fiberLbs, fiberType, colorDetail, airOz, lifeLbs, project: o.project || "" };
}

function useConcreteSpec(initial, customerName, isStaff = false) {
  const p = parseSpec(initial);
  const forcedMix = forcedMixFor(customerName);   // e.g. Landers → always "Precast"
  const sheetMixes = useSheetMixes();             // extras priced on the price sheet
  const [mix, setMix] = useState(forcedMix || p.mix);
  // When the order is for a single-mix customer, snap the mix to theirs and keep
  // it there even if the customer is picked/changed after the form opened.
  useEffect(() => { if (forcedMix && mix !== forcedMix) pickMix(forcedMix); }, [forcedMix]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [useFor, setUseFor] = useState(p.useFor);
  const [useOther, setUseOther] = useState(p.useOther);
  const [qty, setQty] = useState(p.qty);
  const [slump, setSlump] = useState(p.slump);
  // Going to flowable fill sets its 10" slump; leaving it goes back to the standard 5".
  const pickMix = (m) => {
    if (isFlowable(m) && !isFlowable(mix)) setSlump(FLOWABLE_SLUMP);
    else if (!isFlowable(m) && !SLUMPS.includes(slump)) setSlump("5\"");
    setMix(m);
  };
  const slumpOptions = isFlowable(mix) ? FLOWABLE_SLUMPS : SLUMPS;
  const [admix, setAdmix] = useState(p.admix);
  const [extraSet, setExtraSet] = useState(p.extraSet);
  const [fiberLbs, setFiberLbs] = useState(p.fiberLbs);
  const [fiberType, setFiberType] = useState(p.fiberType);
  const [colorDetail, setColorDetail] = useState(p.colorDetail);
  const [airOz, setAirOz] = useState(p.airOz);
  const [lifeLbs, setLifeLbs] = useState(p.lifeLbs);
  const [project, setProject] = useState(p.project);
  const [acceptShort, setAcceptShort] = useState(!!initial);   // editing → fee already accepted

  const OPPOSITE = { Accelerant: "Set Control", "Set Control": "Accelerant" };
  const toggleAdmix = (a) => setAdmix((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur.filter((x) => x !== OPPOSITE[a]), a]));
  // Air Entrainer (MasterAir AE90) and MasterLife 300D are staff-only add-ons —
  // specialty admixtures dosed at the plant/truck, not customer-selectable.
  const admixOptions = isStaff ? [...ADMIXTURES, "Air Entrainer", "MasterLife 300D"] : ADMIXTURES;
  const shortLoad = parseFloat(qty) > 0 && parseFloat(qty) < 5;
  const valid = !!(mix && qty.trim() && (!shortLoad || acceptShort));
  const shortNote = shortLoad ? "Short load fee $200 (accepted)" : "";
  const build = () => ({
    mix,
    qty: qty.trim() ? `${qty.trim()} CY` : "",
    slump,
    use_for: useFor === "Other" ? useOther.trim() : useFor,
    admixtures: admix.map((a) => {
      if (a === "Color" && colorDetail.trim()) return `Color: ${colorDetail.trim()}`;
      if (a === "Set Control" && extraSet) return `Set Control: +${extraSet}`;
      if (a === "Fiber") { const x = parseFloat(fiberLbs); const dose = x > 0 ? x : fiberDose(fiberType); return `${fiberType}: ${dose} lbs/yd`; }
      if (a === "Air Entrainer") { const x = parseFloat(airOz); const dose = x > 0 ? x : 3; return `MasterAir AE90: ${dose} oz/yd`; }
      if (a === "MasterLife 300D") { const x = parseFloat(lifeLbs); const dose = x > 0 ? x : 9.5; return `MasterLife 300D: ${dose} lbs/yd`; }
      return a;
    }),
    project: project.trim(),
  });

  const inCls = "w-full rounded-lg px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  const lbl = "text-white/50 text-xs uppercase tracking-wide mb-1 block";

  const fields = (
    <>
      <label className={lbl}>Project (optional)</label>
      <input value={project} onChange={(e) => setProject(e.target.value)} placeholder="Project or job name / reference" className={inCls + " mb-3"} style={inSt} />

      <label className={lbl}>Mix</label>
      <select value={mix} onChange={(e) => pickMix(e.target.value)} disabled={!!forcedMix} className={inCls + (forcedMix ? " mb-1 opacity-70" : " mb-3")} style={inSt}>
        {forcedMix ? (
          <option value={forcedMix}>{forcedMix}</option>
        ) : (<>
        <optgroup label="Strength (PSI)">
          {MIXES.map((m) => <option key={m} value={m}>{m === RECOMMENDED_MIX ? `${m} (recommended)` : m}</option>)}
        </optgroup>
        <optgroup label="TxDOT mix design">
          {TXDOT_MIXES.map((m) => <option key={m} value={m}>{m}</option>)}
        </optgroup>
        <optgroup label="Specialty">
          {PRECAST_MIXES.map((m) => <option key={m} value={m}>{m}</option>)}
          {sheetMixes.map((m) => <option key={m} value={m}>{m}</option>)}
        </optgroup>
        {/* An order saved with a mix that's since been renamed/removed still shows
            its own value, rather than silently reading as the first option. */}
        {mix && ![...MIXES, ...TXDOT_MIXES, ...PRECAST_MIXES, ...sheetMixes].includes(mix) && (
          <option value={mix}>{mix}</option>
        )}
        </>)}
      </select>
      {forcedMix && <div className="text-white/35 text-[11px] mb-3">This customer only uses {forcedMix} — mix is set automatically.</div>}

      <label className={lbl}>What's it for?</label>
      <select value={useFor} onChange={(e) => setUseFor(e.target.value)} className={inCls + (useFor === "Other" ? "" : " mb-3")} style={inSt}>
        <option value="">Select… (optional)</option>
        {USES.map((u) => <option key={u} value={u}>{u}</option>)}
      </select>
      {useFor === "Other" && <input value={useOther} onChange={(e) => setUseOther(e.target.value)} placeholder="Describe what it's for" className={inCls + " mt-2 mb-3"} style={inSt} />}

      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label className={lbl}>Quantity</label>
          <div className="flex items-center rounded-lg" style={inSt}>
            <input type="number" min="0" step="0.5" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="e.g. 10" className="w-full bg-transparent px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30" />
            <span className="px-3 text-white/55 text-sm">CY</span>
          </div>
        </div>
        <div>
          <label className={lbl}>Slump</label>
          <select value={slump} onChange={(e) => setSlump(e.target.value)} className={inCls} style={inSt}>
            {slumpOptions.map((sl) => <option key={sl} value={sl}>{sl}</option>)}
          </select>
        </div>
      </div>

      {shortLoad && (
        <label className="flex items-start gap-2 rounded-lg p-2.5 mb-3 cursor-pointer" style={{ background: "rgba(231,115,42,0.12)", border: `1px solid ${ORANGE}` }}>
          <input type="checkbox" checked={acceptShort} onChange={(e) => setAcceptShort(e.target.checked)} className="mt-0.5" />
          <span className="text-xs text-white" style={{ fontFamily: C.body }}>Orders under 5 yd³ carry a <b>$200 short load fee</b>. Accepted.</span>
        </label>
      )}

      <label className={lbl}>Admixtures (optional)</label>
      <div className="grid grid-cols-2 gap-2 mb-3">
        {admixOptions.map((a) => {
          const on = admix.includes(a);
          return (
            <button key={a} type="button" onClick={() => toggleAdmix(a)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm active:scale-[0.98] transition-transform"
              style={{ background: on ? ORANGE + "22" : NAVY_DEEP, border: `1px solid ${on ? ORANGE : "rgba(255,255,255,0.12)"}`, color: "#fff", fontFamily: C.body }}>
              {on ? <CheckCircle2 size={15} color={ORANGE} /> : <Circle size={15} className="text-white/30" />} {a}
            </button>
          );
        })}
      </div>
      {admix.includes("Set Control") && (
        <div className="mb-3">
          <label className={lbl}>Additional set time</label>
          <select value={extraSet} onChange={(e) => setExtraSet(e.target.value)} className={inCls} style={inSt}>
            {SET_TIMES.map((t) => <option key={t} value={t}>+{t}</option>)}
          </select>
        </div>
      )}
      {admix.includes("Fiber") && (
        <div className="mb-3">
          <label className={lbl}>Fiber product</label>
          <select value={fiberType} onChange={(e) => setFiberType(e.target.value)} className={inCls + " mb-2"} style={inSt}>
            {FIBER_PRODUCTS.map((f) => <option key={f.name} value={f.name}>{f.name} ({f.dose} lbs/yd std)</option>)}
          </select>
          <label className={lbl}>Dose — lbs/yd ({fiberDose(fiberType)} is standard)</label>
          <div className="flex items-center rounded-lg" style={inSt}>
            <input type="number" min="0" step="0.5" value={fiberLbs} onChange={(e) => setFiberLbs(e.target.value)} placeholder={`${fiberDose(fiberType)} (standard)`} className="w-full bg-transparent px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30" />
            <span className="px-3 text-white/55 text-sm">lbs/yd</span>
          </div>
        </div>
      )}
      {admix.includes("Air Entrainer") && (
        <div className="mb-3">
          <label className={lbl}>Dose — oz/yd (3 is standard)</label>
          <div className="flex items-center rounded-lg" style={inSt}>
            <input type="number" min="0" step="0.5" value={airOz} onChange={(e) => setAirOz(e.target.value)} placeholder="3 (standard)" className="w-full bg-transparent px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30" />
            <span className="px-3 text-white/55 text-sm">oz/yd</span>
          </div>
        </div>
      )}
      {admix.includes("MasterLife 300D") && (
        <div className="mb-3">
          <label className={lbl}>MasterLife 300D dose — lbs/yd (9.5 is standard)</label>
          <div className="flex items-center rounded-lg" style={inSt}>
            <input type="number" min="0" step="0.5" value={lifeLbs} onChange={(e) => setLifeLbs(e.target.value)} placeholder="9.5 (standard)" className="w-full bg-transparent px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30" />
            <span className="px-3 text-white/55 text-sm">lbs/yd</span>
          </div>
        </div>
      )}
      {admix.includes("Color") && (
        <input value={colorDetail} onChange={(e) => setColorDetail(e.target.value)} placeholder="Which color? (e.g. Davis Tan #677)" className={inCls + " mb-3"} style={inSt} />
      )}
    </>
  );

  return { fields, valid, shortNote, build };
}

// Customer-facing: place a concrete order from the app. Lands as "requested" for
// staff to confirm.
function OrderConcreteModal({ onClose, onPlaced, initial, companyName }) {
  const spec = useConcreteSpec(initial, companyName);   // single-mix customers (Landers) lock the mix
  // Date is always left for the customer to choose; everything else can be
  // pre-filled from a past order ("Order again"). The estimator passes only
  // { qty } as `initial`, so site/time/notes just stay empty there.
  const [date, setDate] = useState("");
  const [time, setTime] = useState(/^\d{2}:\d{2}/.test(initial?.time || "") ? initial.time : "");
  const [site, setSite] = useState(initial?.site || "");
  const [notes, setNotes] = useState(String(initial?.notes || "").replace(/\s*—?\s*Short load fee \$200 \(accepted\)\s*/i, "").trim());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);

  const canSubmit = spec.valid && date >= localToday() && site.trim() && !busy;
  const submit = async () => {
    setErr(""); setBusy(true);
    try {
      let finalNotes = notes.trim();
      if (spec.shortNote) finalNotes = (finalNotes ? finalNotes + " — " : "") + spec.shortNote;
      await requestOrder({ site: site.trim(), scheduled_for: date, time, notes: finalNotes, ...spec.build() });
      setDone(true);
      onPlaced && onPlaced();
    } catch (e) { setErr(e.message); setBusy(false); }
  };

  const inCls = "w-full rounded-lg px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  const lbl = "text-white/50 text-xs uppercase tracking-wide mb-1 block";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)" }} onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><Plus size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Order Concrete</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>

        {done ? (
          <div className="p-6 text-center" style={{ fontFamily: C.body }}>
            <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-3" style={{ background: GREEN + "22" }}><CheckCircle2 size={30} color={GREEN} /></div>
            <div className="text-white text-lg font-bold" style={{ fontFamily: C.cond }}>Order requested</div>
            <div className="text-white/55 text-sm mt-1">Aussieblock will confirm your delivery and you'll see it update here.</div>
            <button onClick={onClose} className="mt-5 w-full rounded-xl py-2.5 font-bold" style={{ background: ORANGE, color: NAVY_DEEP }}>Done</button>
          </div>
        ) : (
          <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
            {spec.fields}

            <label className={lbl}>Job site</label>
            <AddressInput value={site} onChange={setSite} placeholder="Type address or business name" inCls={inCls} inSt={inSt} wrapClass="mb-3" />

            <div className="grid grid-cols-2 gap-3 mb-3">
              <div className="min-w-0"><label className={lbl}>Date</label><input type="date" min={localToday()} value={date} onChange={(e) => { setDate(e.target.value); setErr(""); }} className={inCls} style={inSt} /></div>
              <div className="min-w-0"><label className={lbl}>Time (optional)</label><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inCls} style={inSt} /></div>
            </div>
            {date && date < localToday() && (
              <div className="rounded-lg px-3 py-2 mb-3 text-xs font-semibold" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85", fontFamily: C.body }}>Delivery date can’t be in the past — pick today or later.</div>
            )}

            <label className={lbl}>Notes (optional)</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="e.g. pump truck needed, call on arrival" className={inCls + " mb-3 resize-none"} style={inSt} />

            {err && <div className="rounded-lg px-3 py-2 mb-3 text-xs" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}

            <button onClick={submit} disabled={!canSubmit} className="w-full rounded-xl py-3 flex items-center justify-center gap-2 font-bold active:scale-[0.98] transition-transform disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Request delivery
            </button>
            <div className="text-white/35 text-[11px] mt-2 text-center">Aussieblock confirms every order before it's scheduled.</div>
          </div>
        )}
      </div>
    </div>
  );
}

// Modify an existing order (customer or staff), reusing the shared spec fields
// pre-filled from the order. Saves via PATCH.
// allowBackdate lets staff set the delivery date to a past day — for correcting
// an order/ticket whose date was recorded wrong. Customers can't (the backend
// enforces this too), so it defaults off and only the dispatch board turns it on.
function EditOrderModal({ order, onClose, onSaved, allowBackdate = false, isStaff = false }) {
  const spec = useConcreteSpec(order, order.customer, isStaff);
  const [date, setDate] = useState(/^\d{4}-\d{2}-\d{2}$/.test(order.when || "") ? order.when : "");
  const [time, setTime] = useState(/^\d{2}:\d{2}/.test(order.time || "") ? order.time : "");
  const [site, setSite] = useState(order.site || "");
  const [notes, setNotes] = useState(String(order.notes || "").replace(/\s*—?\s*Short load fee \$200 \(accepted\)\s*/i, "").trim());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const inCls = "w-full rounded-lg px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  const lbl = "text-white/50 text-xs uppercase tracking-wide mb-1 block";

  const canSubmit = spec.valid && (allowBackdate || date >= localToday()) && site.trim() && !busy;
  const submit = async () => {
    setErr(""); setBusy(true);
    try {
      let finalNotes = notes.trim();
      if (spec.shortNote) finalNotes = (finalNotes ? finalNotes + " — " : "") + spec.shortNote;
      const o = await editOrder(order.ref, { site: site.trim(), scheduled_for: date, time, notes: finalNotes, ...spec.build() });
      onSaved(o);
    } catch (e) { setErr(e.message); setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)" }} onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><FileText size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Modify order {order.ref}</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
          {spec.fields}
          <label className={lbl}>Job site</label>
          <AddressInput value={site} onChange={setSite} placeholder="Type address or business name" inCls={inCls} inSt={inSt} wrapClass="mb-3" />
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div className="min-w-0"><label className={lbl}>Date</label><input type="date" min={allowBackdate ? undefined : localToday()} value={date} onChange={(e) => { setDate(e.target.value); setErr(""); }} className={inCls} style={inSt} /></div>
            <div className="min-w-0"><label className={lbl}>Time (optional)</label><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inCls} style={inSt} /></div>
          </div>
          {allowBackdate && date && date < localToday() && (
            <div className="rounded-lg px-3 py-2 mb-3 text-xs" style={{ background: "rgba(231,115,42,0.12)", color: ORANGE }}>Back-dating to {date} — this changes the delivery date shown on the ticket and in reports.</div>
          )}
          <label className={lbl}>Notes (optional)</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="e.g. pump truck needed, call on arrival" className={inCls + " mb-3 resize-none"} style={inSt} />
          {err && <div className="rounded-lg px-3 py-2 mb-3 text-xs" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}
          <button onClick={submit} disabled={!canSubmit} className="w-full rounded-xl py-3 flex items-center justify-center gap-2 font-bold active:scale-[0.98] transition-transform disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Save changes
          </button>
        </div>
      </div>
    </div>
  );
}

// Concrete volume shapes — calc() returns cubic FEET from the entered dimensions.
const CALC_SHAPES = [
  { key: "Slab", fields: [["Length", "ft"], ["Width", "ft"], ["Thickness", "in"]], calc: (v) => v[0] * v[1] * (v[2] / 12) },
  { key: "Wall", fields: [["Length", "ft"], ["Height", "ft"], ["Thickness", "in"]], calc: (v) => v[0] * v[1] * (v[2] / 12) },
  { key: "Footing", fields: [["Length", "ft"], ["Width", "in"], ["Depth", "in"]], calc: (v) => v[0] * (v[1] / 12) * (v[2] / 12) },
  { key: "Column", fields: [["Diameter", "in"], ["Height", "ft"]], calc: (v) => Math.PI * Math.pow((v[0] / 2) / 12, 2) * v[1] },
];

// Customer concrete estimator — enter dimensions, get cubic yards, then order it.
function CalculatorScreen({ onPlaced, companyName }) {
  const [shapeKey, setShapeKey] = useState("Slab");
  const [vals, setVals] = useState({});
  const [waste, setWaste] = useState(true);
  const [showOrder, setShowOrder] = useState(false);
  const shape = CALC_SHAPES.find((s) => s.key === shapeKey);

  const nums = shape.fields.map(([label]) => parseFloat(vals[label]));
  const valid = nums.every((n) => n > 0);
  const cubicFt = valid ? shape.calc(nums) : 0;
  const cy = cubicFt / 27;
  const orderCy = valid ? Math.ceil((waste ? cy * 1.1 : cy) * 4) / 4 : 0;   // round up to 1/4 yd

  const inCls = "w-full rounded-lg px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  const lbl = "text-white/50 text-xs uppercase tracking-wide mb-1 block";

  return (
    <div className="px-4 pb-6 pt-2">
      <h2 style={{ fontFamily: C.cond }} className="text-white text-2xl font-bold leading-tight">Concrete Estimator</h2>
      <p className="text-white/45 text-sm mb-4" style={{ fontFamily: C.body }}>Enter your dimensions to estimate how many cubic yards you need.</p>

      {/* shape */}
      <div className="grid grid-cols-4 gap-2 mb-4">
        {CALC_SHAPES.map((s) => {
          const on = s.key === shapeKey;
          return (
            <button key={s.key} onClick={() => { setShapeKey(s.key); setVals({}); }} className="rounded-lg py-2 text-sm font-semibold active:scale-95 transition-transform"
              style={{ background: on ? ORANGE + "22" : NAVY, border: `1px solid ${on ? ORANGE : "rgba(255,255,255,0.12)"}`, color: on ? ORANGE : "#fff", fontFamily: C.body }}>{s.key}</button>
          );
        })}
      </div>

      {/* dimensions */}
      <div className="grid grid-cols-2 gap-3 mb-3">
        {shape.fields.map(([label, unit]) => (
          <div key={label}>
            <label className={lbl}>{label}</label>
            <div className="flex items-center rounded-lg" style={inSt}>
              <input type="number" min="0" step="any" value={vals[label] || ""} onChange={(e) => setVals((v) => ({ ...v, [label]: e.target.value }))} placeholder="0" className="w-full bg-transparent px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30" />
              <span className="px-3 text-white/55 text-sm">{unit}</span>
            </div>
          </div>
        ))}
      </div>

      <label className="flex items-center gap-2 mb-4 cursor-pointer">
        <input type="checkbox" checked={waste} onChange={(e) => setWaste(e.target.checked)} />
        <span className="text-white/70 text-sm" style={{ fontFamily: C.body }}>Add 10% for waste & spillage (recommended)</span>
      </label>

      {/* result */}
      <div className="rounded-2xl p-4 text-center mb-4" style={{ background: NAVY, border: `1px solid ${valid ? ORANGE : "rgba(255,255,255,0.1)"}` }}>
        {valid ? (
          <>
            <div style={{ color: ORANGE, fontFamily: C.cond }} className="text-4xl font-bold leading-none">{orderCy} <span className="text-xl">CY</span></div>
            <div className="text-white/60 text-xs mt-1" style={{ fontFamily: C.body }}>recommended order{waste ? " · incl. 10% waste" : ""}</div>
            <div className="text-white/35 text-[11px] mt-1" style={{ fontFamily: C.body }}>exact volume {cy.toFixed(2)} yd³ ({cubicFt.toFixed(1)} ft³)</div>
            {orderCy > 0 && orderCy < 5 && (
              <div className="mt-2 text-[11px] rounded-lg px-2 py-1.5" style={{ background: "rgba(231,115,42,0.12)", color: ORANGE, fontFamily: C.body }}>Orders under 5 yd³ carry a $200 short-load fee.</div>
            )}
          </>
        ) : (
          <div className="text-white/40 text-sm py-3" style={{ fontFamily: C.body }}>Enter all dimensions to see your estimate.</div>
        )}
      </div>

      <button onClick={() => setShowOrder(true)} disabled={!valid} className="w-full rounded-xl py-3 flex items-center justify-center gap-2 font-bold active:scale-[0.98] transition-transform disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>
        <Plus size={18} /> Order {valid ? `${orderCy} CY` : "this Concrete"}
      </button>
      <div className="text-white/35 text-[11px] mt-2 text-center" style={{ fontFamily: C.body }}>Estimate only — confirm coverage with your crew.</div>

      {showOrder && <OrderConcreteModal initial={{ qty: `${orderCy} CY` }} onClose={() => setShowOrder(false)} onPlaced={() => { setShowOrder(false); onPlaced && onPlaced(); }} companyName={companyName} />}
    </div>
  );
}

// Knowledge Center — the shared PDF library (guides, spec sheets, safety). Read-
// only here; the office uploads/removes from the dispatch board. Shown to every
// company-side login (workers + admins).
function KnowledgeScreen() {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    getDocs()
      .then((d) => { if (alive) { setDocs(d); setLoading(false); } })
      .catch((e) => { if (alive) { setErr(e.message); setLoading(false); } });
    return () => { alive = false; };
  }, []);
  return (
    <div className="px-4 pb-6 pt-2">
      <h1 style={{ fontFamily: C.cond }} className="text-white text-2xl font-bold leading-tight mb-1">Knowledge Center</h1>
      <p className="text-white/45 text-sm mb-4" style={{ fontFamily: C.body }}>Guides, spec sheets &amp; safety docs from Aussieblock.</p>
      {loading ? (
        <div className="text-white/40 text-sm py-8 text-center" style={{ fontFamily: C.body }}>Loading…</div>
      ) : err ? (
        <div className="text-sm py-3 rounded-lg px-3" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85", fontFamily: C.body }}>{err}</div>
      ) : docs.length === 0 ? (
        <div className="text-white/40 text-sm py-10 text-center" style={{ fontFamily: C.body }}>No documents yet — check back soon.</div>
      ) : docs.map((d) => (
        <button key={d.id} onClick={() => openDoc(d.id).catch((e) => alert(e.message))} className="w-full text-left rounded-2xl p-4 mb-3 flex items-center gap-3 transition-transform active:scale-[0.98]" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="shrink-0 rounded-xl p-2.5" style={{ background: ORANGE + "22" }}><FileText size={20} color={ORANGE} /></div>
          <div className="min-w-0 flex-1">
            <div className="text-white text-base font-semibold leading-tight truncate" style={{ fontFamily: C.cond }}>{d.title}</div>
            <div className="text-white/40 text-xs mt-0.5" style={{ fontFamily: C.body }}>PDF · tap to open</div>
          </div>
          <Download size={18} className="text-white/40 shrink-0" />
        </button>
      ))}
    </div>
  );
}

function OrdersScreen({ orders, account, onOpen, onPlaced, canFinance = true, companyName }) {
  const [showOrder, setShowOrder] = useState(false);
  const [reorder, setReorder] = useState(null);   // a past order to "Order again"
  const [showNotifs, setShowNotifs] = useState(false);   // notifications panel
  const pinOf = useSitePins(orders);
  const todayKey = localToday();
  const requested = orders.filter((o) => o.status === "requested");
  // Completed orders go to their own "Past orders" history (most recent first),
  // so they don't clutter the live lists but stay easy to reorder. Archived
  // orders are shown here too — archiving only declutters the staff board, it
  // shouldn't hide a crew's delivery history.
  const completed = orders.filter((o) => o.status === "complete").slice().sort((a, b) => String(b.when).localeCompare(String(a.when)));
  const active = orders.filter((o) => o.status !== "requested" && o.status !== "complete");
  const todayO = active.filter((o) => orderDay(o.when, todayKey) === "today");
  const upcomingO = active.filter((o) => orderDay(o.when, todayKey) === "upcoming");
  const todayLabel = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const hdr = "text-white/50 text-xs font-semibold uppercase tracking-widest mb-2";

  // Notifications: things needing the customer's attention, built from their own
  // orders + account (no backend). The bell shows the count; tapping an order
  // alert opens it (Track), where they can pay / track / get the ticket.
  const money = (n) => "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const notifs = [];
  orders.filter((o) => o.prepay_required && !o.prepaid).forEach((o) =>
    notifs.push({ key: "pay-" + o.ref, Icon: CreditCard, color: ORANGE, title: `Payment due — ${o.ref}`, sub: `${o.mix} · ${o.qty} — tap to pay`, order: o }));
  orders.map((o) => [o, custOrderStage(o)]).filter(([, k]) => ["loading", "enroute", "here"].includes(k)).forEach(([o, k]) =>
    notifs.push({ key: "live-" + o.ref, Icon: Truck, color: CUST_STAGES[k].color, title: `${CUST_STAGES[k].label} — ${o.ref}`, sub: o.project || o.site, order: o }));
  orders.filter((o) => o.status === "requested").forEach((o) =>
    notifs.push({ key: "req-" + o.ref, Icon: Clock, color: "#6aa9ff", title: `Awaiting confirmation — ${o.ref}`, sub: `${o.mix} · ${o.qty}`, order: o }));
  (account?.invoices || []).filter((i) => i.status === "overdue" || i.status === "due").forEach((i) =>
    notifs.push({ key: "inv-" + i.id, Icon: FileText, color: i.status === "overdue" ? "#ff8a85" : ORANGE, title: `Invoice ${money(i.amount)} ${i.status}`, sub: `Dated ${i.date} — see Account to pay` }));
  return (
    <div className="px-4 pb-6 pt-2">
      <div className="flex items-start justify-between mb-4">
        <div>
          <div className="text-white/45 text-sm" style={{ fontFamily: C.body }}>Welcome back</div>
          <h1 style={{ fontFamily: C.cond }} className="text-white text-2xl font-bold leading-tight">{account?.company || companyName || "Your account"}</h1>
          <p className="text-white/40 text-sm mt-0.5">{todayLabel}</p>
        </div>
        <button onClick={() => setShowNotifs(true)} title="Notifications" className="relative mt-1 active:scale-90 transition-transform">
          <Bell size={22} className="text-white/70" />
          {notifs.length > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold flex items-center justify-center" style={{ background: "#ff4d4d", color: "#fff", fontFamily: C.body }}>{notifs.length}</span>
          )}
        </button>
      </div>

      <NextTruckCard orders={orders} pinOf={pinOf} onOpen={onOpen} />

      <button onClick={() => setShowOrder(true)} className="w-full rounded-2xl py-3.5 mb-5 flex items-center justify-center gap-2 font-bold active:scale-[0.98] transition-transform" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>
        <Plus size={18} /> Order Concrete
      </button>

      <h2 style={{ fontFamily: C.cond }} className="text-white text-lg font-bold mb-2">My Orders</h2>
      {orders.length === 0 && <div className="text-white/40 text-sm py-8 text-center" style={{ fontFamily: C.body }}>No orders yet. Tap “Order Concrete” to request a delivery.</div>}

      {requested.length > 0 && <div className={hdr} style={{ color: "#6aa9ff" }}>Pending confirmation</div>}
      {requested.map((o) => <OrderCard key={o.ref} o={o} onOpen={onOpen} showPay={canFinance} pin={pinOf(o)} />)}

      {todayO.length > 0 && <div className={hdr + " mt-5"}>Today</div>}
      {todayO.map((o) => <OrderCard key={o.ref} o={o} onOpen={onOpen} showPay={canFinance} pin={pinOf(o)} />)}

      {upcomingO.length > 0 && <div className={hdr + " mt-5"}>Upcoming</div>}
      {upcomingO.map((o) => <OrderCard key={o.ref} o={o} onOpen={onOpen} showPay={canFinance} pin={pinOf(o)} />)}

      {completed.length > 0 && <div className={hdr + " mt-5"}>Past orders · tap “Again” to reorder</div>}
      {completed.map((o) => <PastOrderRow key={o.ref} o={o} onOpen={onOpen} onReorder={setReorder} />)}
      <div className="text-center text-white/30 text-[11px] mt-5">{BUILD_TAG}</div>

      {showOrder && <OrderConcreteModal onClose={() => setShowOrder(false)} onPlaced={onPlaced} companyName={account?.company || companyName} />}
      {reorder && <OrderConcreteModal initial={reorder} onClose={() => setReorder(null)} onPlaced={() => { setReorder(null); onPlaced && onPlaced(); }} companyName={account?.company || companyName} />}

      {showNotifs && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-16" style={{ background: "rgba(0,0,0,0.7)" }} onClick={() => setShowNotifs(false)}>
          <div className="w-full max-w-sm rounded-2xl overflow-hidden max-h-[80vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
              <div className="flex items-center gap-2"><Bell size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Notifications</span></div>
              <button onClick={() => setShowNotifs(false)} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
            </div>
            <div className="p-4 overflow-y-auto" style={{ fontFamily: C.body }}>
              {notifs.length === 0 ? (
                <div className="text-center py-10">
                  <CheckCircle2 size={30} color={GREEN} className="mx-auto mb-2" />
                  <div className="text-white/60 text-sm">You're all caught up.</div>
                </div>
              ) : notifs.map((n) => (
                <button key={n.key} onClick={() => { if (n.order) { setShowNotifs(false); onOpen(n.order); } }} className="w-full text-left flex items-center gap-3 rounded-xl p-3 mb-2" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.06)" }}>
                  <n.Icon size={18} color={n.color} className="shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{n.title}</div>
                    {n.sub && <div className="text-white/45 text-xs truncate">{n.sub}</div>}
                  </div>
                  {n.order && <ChevronRight size={16} className="text-white/30 shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AccountScreen({ account, customerId }) {
  // Track which invoice (if any) we're fetching a pay link for, plus any error.
  const [paying, setPaying] = useState(null);
  const [payErr, setPayErr] = useState("");
  const [showStatement, setShowStatement] = useState(false);   // in-app statement overlay (always closable)

  if (!account) {
    return <div className="px-4 pt-10 text-center text-white/50" style={{ fontFamily: C.body }}>No billing account is linked to this login.</div>;
  }
  const invoices = account.invoices || [];
  const outstanding = account.balance ?? 0;
  const pastDue = account.pastDue ?? 0;
  const available = account.available ?? 0;
  const creditLimit = account.creditLimit ?? 0;
  const creditUsed = creditLimit ? Math.min(1, outstanding / creditLimit) : 0;

  // "Make a payment" opens QuickBooks' hosted pay page for a specific invoice
  // (overdue first, otherwise the first open one). We open a blank tab *inside*
  // the click so the browser doesn't block it, then point it at the link once
  // the backend returns it.
  const payTarget = invoices.find((i) => i.status === "overdue") || invoices.find((i) => i.status !== "paid");
  const payInvoice = async (number) => {
    if (customerId == null) return;
    setPayErr("");
    setPaying(number);
    const win = window.open("", "_blank");
    try {
      const { link } = await getInvoicePayLink(customerId, number);
      if (win) win.location = link; else window.location.href = link;
    } catch (e) {
      if (win) win.close();
      setPayErr(e.message || "Couldn’t open payment link.");
    } finally {
      setPaying(null);
    }
  };

  // Open a clean, printable account statement in a new tab (customer can save as
  // PDF or print). Built from the same balance + invoice data shown on screen.
  const openStatement = () => {
    const w = window.open("", "_blank");
    if (!w) { setPayErr("Allow pop-ups to open your statement."); return; }
    const stDate = new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
    const total = invoices.reduce((s, i) => s + (i.amount || 0), 0);
    const rows = invoices.map((i) => {
      const lbl = (INV_STATUS[i.status] || INV_STATUS.due).label;
      return `<tr><td>${i.id}</td><td>${i.date || ""}</td><td>${i.order || ""}</td><td>${lbl}</td><td class="r">${usd(i.amount)}</td></tr>`;
    }).join("");
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Statement — ${account.company}</title>
<style>body{font-family:Arial,Helvetica,sans-serif;color:#161d27;margin:24px;-webkit-print-color-adjust:exact;print-color-adjust:exact;}h1{color:#e7732a;margin:0;font-size:22px;letter-spacing:.5px;}
.brand{display:flex;align-items:center;gap:16px;border-bottom:3px solid #e7732a;padding-bottom:14px;}
.brand .logo{height:52px;width:auto;display:block;}.brand-words{flex:1;}
.brand-name{font-size:22px;font-weight:bold;letter-spacing:.06em;color:#161d27;}
.brand-sub{font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#e7732a;font-weight:bold;margin-top:3px;}
.brand-meta{text-align:right;font-size:11px;color:#667;line-height:1.7;}.brand-meta .ml{text-transform:uppercase;letter-spacing:.05em;color:#9aa1ab;font-size:9.5px;}
.foot{margin-top:24px;border-top:1px solid #e2e6ea;padding-top:10px;color:#667;font-size:11px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;}.foot .co{font-weight:bold;color:#161d27;}
.muted{color:#667;font-size:13px;}.sum{display:flex;gap:30px;background:#f6f7f9;border-radius:10px;padding:14px 16px;margin-top:18px;}
.lab{color:#667;font-size:11px;text-transform:uppercase;letter-spacing:.05em;}.big{font-size:20px;font-weight:bold;margin-top:2px;}
table{width:100%;border-collapse:collapse;margin-top:18px;font-size:13px;}th,td{text-align:left;padding:8px 6px;border-bottom:1px solid #e2e6ea;}
th{color:#667;font-size:11px;text-transform:uppercase;letter-spacing:.05em;}.r{text-align:right;}.pastdue{color:#c62828;}
button{background:#e7732a;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:14px;cursor:pointer;margin-top:22px;}@media print{button{display:none;}}</style></head>
<body>
<header class="brand">
  <svg class="logo" viewBox="54 54 517 374" xmlns="http://www.w3.org/2000/svg"><path d="${LOGO_TILE}" fill="#161d27"/><path d="${LOGO_ROO}" fill="#e7732a"/></svg>
  <div class="brand-words"><div class="brand-name">AUSSIEBLOCK READY MIX</div><div class="brand-sub">Account Statement</div></div>
  <div class="brand-meta"><div><span class="ml">Generated</span> ${stDate}</div></div>
</header>
<div style="margin-top:14px;"><strong>${account.company}</strong><div class="muted">Account ${account.acctNo || ""} &middot; Terms ${account.terms || ""}</div></div>
<div class="sum"><div><div class="lab">Current balance</div><div class="big">${usd(account.balance)}</div></div>
${account.pastDue > 0 ? `<div><div class="lab pastdue">Past due</div><div class="big pastdue">${usd(account.pastDue)}</div></div>` : ""}</div>
<table><thead><tr><th>Invoice</th><th>Date</th><th>Order</th><th>Status</th><th class="r">Amount</th></tr></thead>
<tbody>${rows || `<tr><td colspan="5" class="muted">No invoices on file.</td></tr>`}</tbody>
<tfoot><tr><td colspan="4" class="r"><strong>Total</strong></td><td class="r"><strong>${usd(total)}</strong></td></tr></tfoot></table>
<div class="foot"><span class="co">Aussieblock Ready Mix</span><span>Billing questions? Office 325-213-5315 &middot; Dispatch 940-577-7475</span></div>
<button onclick="window.print()">Print / Save as PDF</button>
<button onclick="window.close()" style="background:#161d27;margin-left:8px;">Close</button></body></html>`);
    w.document.close();
  };

  return (
    <div className="px-4 pb-6 pt-2">
      <h1 style={{ fontFamily: C.cond }} className="text-white text-3xl font-bold mb-4">Account</h1>

      {/* customer identity */}
      <div className="rounded-2xl p-4 flex items-center gap-3" style={{ background: NAVY }}>
        <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0" style={{ background: ORANGE }}>
          <Building2 size={24} color={NAVY_DEEP} />
        </div>
        <div className="min-w-0">
          <div style={{ fontFamily: C.cond }} className="text-white text-xl font-bold leading-tight truncate">{account.company}</div>
          <div className="text-white/50 text-sm">Account {account.acctNo} · Terms {account.terms}</div>
        </div>
      </div>

      {/* balance hero */}
      <div className="rounded-2xl p-5 mt-3 relative overflow-hidden" style={{ background: `linear-gradient(135deg, ${ORANGE} 0%, ${ORANGE_HOT} 100%)` }}>
        <div className="absolute -right-6 -bottom-8 opacity-10"><Roo size={120} variant="mark" /></div>
        <div className="text-xs font-semibold uppercase tracking-widest" style={{ color: NAVY_DEEP, opacity: 0.7, fontFamily: C.body }}>Current balance</div>
        <div style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-4xl font-bold mt-1">{usd(outstanding)}</div>
        {pastDue > 0 && (
          <div className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-full" style={{ background: "rgba(22,29,39,0.85)" }}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#ef5350" }} />
            <span className="text-xs font-semibold" style={{ color: "#ff8a85", fontFamily: C.body }}>{usd(pastDue)} past due</span>
          </div>
        )}
        <button
          onClick={() => payTarget && payInvoice(payTarget.id)}
          disabled={!payTarget || paying != null}
          className="w-full mt-4 rounded-xl py-3 flex items-center justify-center gap-2 font-bold active:scale-[0.98] transition-transform disabled:opacity-50"
          style={{ background: NAVY_DEEP, color: "#fff", fontFamily: C.body }}
        >
          <CreditCard size={18} color={ORANGE} />
          {paying != null ? "Opening QuickBooks…" : payTarget ? "Make a payment" : "No balance due"}
        </button>
        {payErr && (
          <div className="mt-2 text-xs rounded-lg px-3 py-2" style={{ background: "rgba(22,29,39,0.85)", color: "#ff8a85", fontFamily: C.body }}>
            {payErr}
          </div>
        )}
      </div>

      {/* credit line — only shown when a real credit limit is set (avoids a
          misleading negative "available" when no limit is configured) */}
      {creditLimit > 0 && (
      <div className="rounded-2xl p-4 mt-3" style={{ background: NAVY }}>
        <div className="flex items-center justify-between">
          <span className="text-white/50 text-xs uppercase tracking-wide" style={{ fontFamily: C.body }}>Available credit</span>
          <span className="text-white/40 text-xs" style={{ fontFamily: C.body }}>Limit {usd(creditLimit)}</span>
        </div>
        <div style={{ color: GREEN, fontFamily: C.cond }} className="text-2xl font-bold mt-1">{usd(available)}</div>
        <div className="h-2 rounded-full mt-2 overflow-hidden" style={{ background: "rgba(255,255,255,0.1)" }}>
          <div className="h-full rounded-full" style={{ width: `${creditUsed * 100}%`, background: creditUsed > 0.85 ? "#ef5350" : ORANGE }} />
        </div>
      </div>
      )}

      {/* invoices */}
      <div className="flex items-center justify-between mt-5 mb-2">
        <span className="text-white/50 text-xs font-semibold uppercase tracking-widest">Invoices</span>
        <button onClick={() => setShowStatement(true)} className="flex items-center gap-1 text-xs active:opacity-60" style={{ color: ORANGE, fontFamily: C.body }}><Download size={12} /> Statement</button>
      </div>
      {invoices.map((inv) => {
        const m = INV_STATUS[inv.status] || INV_STATUS.due;
        const isOpen = inv.status !== "paid";   // paid invoices aren't payable
        const isPaying = paying === inv.id;
        return (
          <button
            key={inv.id}
            onClick={() => isOpen && payInvoice(inv.id)}
            disabled={!isOpen || (paying != null && !isPaying)}
            title={isOpen ? "Pay this invoice" : undefined}
            className="w-full text-left rounded-2xl p-4 mb-2.5 flex items-center justify-between active:scale-[0.98] transition-transform disabled:active:scale-100"
            style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.06)" }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span style={{ color: "#fff", fontFamily: C.cond }} className="text-base font-bold">{inv.id}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide" style={{ background: m.color + "22", color: m.color, fontFamily: C.body }}>{m.label}</span>
              </div>
              <div className="text-white/45 text-xs mt-0.5">{inv.date} · Order {inv.order}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span style={{ color: "#fff", fontFamily: C.cond }} className="text-lg font-bold">{usd(inv.amount)}</span>
              {isOpen ? (
                isPaying
                  ? <span className="text-[10px] font-semibold" style={{ color: ORANGE, fontFamily: C.body }}>Opening…</span>
                  : <span className="text-[10px] font-semibold uppercase tracking-wide flex items-center gap-0.5" style={{ color: ORANGE, fontFamily: C.body }}>Pay <ChevronRight size={14} /></span>
              ) : (
                <ChevronRight size={16} className="text-white/15" />
              )}
            </div>
          </button>
        );
      })}

      {/* support */}
      <div className="rounded-2xl p-4 mt-3 flex items-center gap-3" style={{ background: NAVY }}>
        <Phone size={18} color={ORANGE} />
        <div className="min-w-0">
          <div className="text-white/45 text-xs uppercase tracking-wide" style={{ fontFamily: C.body }}>Billing questions</div>
          <div className="text-white text-sm" style={{ fontFamily: C.body }}>Aussieblock office · 325-213-5315</div>
        </div>
      </div>

      {/* dispatch — orders & deliveries; call or text the one line */}
      <div className="rounded-2xl p-4 mt-3" style={{ background: NAVY }}>
        <div className="flex items-center gap-3 mb-3">
          <Truck size={18} color={ORANGE} />
          <div className="min-w-0">
            <div className="text-white/45 text-xs uppercase tracking-wide" style={{ fontFamily: C.body }}>Dispatch — orders & deliveries</div>
            <div className="text-white text-sm" style={{ fontFamily: C.body }}>{DISPATCH_PHONE}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <a href={`tel:${DISPATCH_TEL}`} className="rounded-xl py-2.5 flex items-center justify-center gap-2 font-semibold text-white active:scale-95 transition-transform" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.18)", fontFamily: C.body }}><Phone size={15} color={ORANGE} /> Call</a>
          <a href={`sms:${DISPATCH_TEL}`} className="rounded-xl py-2.5 flex items-center justify-center gap-2 font-semibold text-white active:scale-95 transition-transform" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.18)", fontFamily: C.body }}><Send size={15} color={ORANGE} /> Text</a>
        </div>
      </div>

      {showStatement && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto" style={{ background: "rgba(0,0,0,0.75)" }} onClick={() => setShowStatement(false)}>
          <div className="w-full max-w-md rounded-2xl overflow-hidden my-4" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
              <div className="flex items-center gap-2"><FileText size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Account Statement</span></div>
              <button onClick={() => setShowStatement(false)} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
            </div>
            <div className="p-5" style={{ fontFamily: C.body }}>
              <div className="text-white font-bold" style={{ fontFamily: C.cond }}>{account.company}</div>
              <div className="text-white/45 text-xs">Account {account.acctNo || "—"} · Terms {account.terms || "—"}</div>
              <div className="grid grid-cols-2 gap-3 mt-3">
                <div className="rounded-xl p-3" style={{ background: NAVY }}><div className="text-white/45 text-[11px] uppercase tracking-wide">Current balance</div><div className="text-white text-xl font-bold mt-0.5" style={{ fontFamily: C.cond }}>{usd(outstanding)}</div></div>
                {pastDue > 0 && <div className="rounded-xl p-3" style={{ background: "rgba(239,83,80,0.12)" }}><div className="text-[11px] uppercase tracking-wide" style={{ color: "#ff8a85" }}>Past due</div><div className="text-xl font-bold mt-0.5" style={{ color: "#ff8a85", fontFamily: C.cond }}>{usd(pastDue)}</div></div>}
              </div>
              <div className="text-white/50 text-xs font-semibold uppercase tracking-widest mt-4 mb-2">Invoices</div>
              <div className="max-h-[40vh] overflow-y-auto -mr-1 pr-1">
                {invoices.length === 0 ? (
                  <div className="text-white/40 text-sm py-3 text-center">No invoices on file.</div>
                ) : invoices.map((inv) => {
                  const m = INV_STATUS[inv.status] || INV_STATUS.due;
                  return (
                    <div key={inv.id} className="flex items-center justify-between py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                      <div className="min-w-0">
                        <div className="text-white text-sm truncate">{inv.id}{inv.order ? ` · ${inv.order}` : ""}</div>
                        <div className="text-white/40 text-xs">{inv.date || ""} · <span style={{ color: m.color }}>{m.label}</span></div>
                      </div>
                      <div className="text-white text-sm font-semibold shrink-0 ml-2">{usd(inv.amount)}</div>
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-2 mt-4">
                <button onClick={openStatement} className="flex-1 rounded-xl py-2.5 flex items-center justify-center gap-2 text-sm font-semibold text-white active:scale-95" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.18)", fontFamily: C.body }}><Download size={15} /> Print / Save PDF</button>
                <button onClick={() => setShowStatement(false)} className="flex-1 rounded-xl py-2.5 text-sm font-bold active:scale-95" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Login screen (new — sits in front of everything) ─────────────────
function LoginScreen({ onLoggedIn }) {
  const [mode, setMode] = useState("email");   // "email" (staff/customer/worker) | "pin" (driver)
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      if (mode === "pin") {
        await pinLogin(pin);
      } else {
        await login(email.trim(), password);
      }
      const m = await getMe();
      onLoggedIn(m);
    } catch (ex) {
      setErr(ex.message || "Login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4" style={{ background: "#0c1117" }}>
      <style>{FONT}</style>
      <div className="w-full max-w-sm rounded-[2.2rem] overflow-hidden shadow-2xl" style={{ background: NAVY_DEEP, fontFamily: C.body, border: "1px solid rgba(255,255,255,0.08)" }}>
        <div className="px-5 pt-5 pb-5 flex items-center gap-2.5" style={{ background: ORANGE }}>
          <Roo size={34} />
          <div className="leading-none">
            <div style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-xl font-bold tracking-tight">AUSSIEBLOCK</div>
            <div style={{ color: NAVY_DEEP, fontFamily: C.body }} className="text-[11px] font-semibold opacity-70 -mt-0.5">Ready Mix · Delivery Tracking</div>
          </div>
        </div>

        <form onSubmit={submit} className="px-5 py-6">
          <h1 style={{ fontFamily: C.cond }} className="text-white text-2xl font-bold">{mode === "pin" ? "Driver sign-in" : "Sign in"}</h1>
          <p className="text-white/45 text-sm mb-5" style={{ fontFamily: C.body }}>{mode === "pin" ? "Enter your driver PIN to see today's deliveries." : "Access your orders, tracking, and account."}</p>

          {mode === "email" ? (
            <>
              <label className="block text-white/50 text-xs uppercase tracking-wide mb-1" style={{ fontFamily: C.body }}>Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required
                className="w-full rounded-xl px-3 py-3 mb-4 text-white outline-none" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />

              <label className="block text-white/50 text-xs uppercase tracking-wide mb-1" style={{ fontFamily: C.body }}>Password</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required
                className="w-full rounded-xl px-3 py-3 text-white outline-none" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />
            </>
          ) : (
            <>
              <label className="block text-white/50 text-xs uppercase tracking-wide mb-1" style={{ fontFamily: C.body }}>Driver PIN</label>
              <input type="tel" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} autoComplete="off" required maxLength={6} placeholder="• • • •"
                className="w-full rounded-xl px-3 py-3.5 text-white text-3xl text-center tracking-[0.4em] outline-none" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />
            </>
          )}

          {err && <div className="mt-4 rounded-xl px-3 py-2.5 text-sm" style={{ background: "rgba(239,83,80,0.12)", border: "1px solid rgba(239,83,80,0.4)", color: "#ff8a85", fontFamily: C.body }}>{err}</div>}

          <button type="submit" disabled={busy || (mode === "pin" && pin.length < 4)} className="w-full mt-5 rounded-xl py-3.5 flex items-center justify-center gap-2 font-bold active:scale-[0.98] transition-transform disabled:opacity-60" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>
            {busy ? <Loader2 size={18} className="animate-spin" /> : null} {busy ? "Signing in…" : "Sign in"}
          </button>

          <button type="button" onClick={() => { setErr(""); setMode(mode === "pin" ? "email" : "pin"); }} className="w-full mt-3 text-sm font-semibold active:scale-95 transition-transform" style={{ color: ORANGE, fontFamily: C.body }}>
            {mode === "pin" ? "Office / customer sign-in" : "Driver? Sign in with your PIN"}
          </button>
        </form>
      </div>
    </div>
  );
}

function Splash({ label = "Loading…" }) {
  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center gap-4" style={{ background: "#0c1117" }}>
      <style>{FONT}</style>
      <Roo size={48} />
      <div className="flex items-center gap-2 text-white/60" style={{ fontFamily: C.body }}>
        <Loader2 size={16} className="animate-spin" /> {label}
      </div>
    </div>
  );
}

// ── Office / dispatch dashboard (staff logins land here) ─────────────
// The other end of the plus-load loop: customers tap "Request plus load" in
// the app, and those requests show up here for the office to action. Polls the
// backend every few seconds so new requests appear without a manual reload.
function PlusLoadCard({ r, onHandle, busy }) {
  return (
    <div className="rounded-2xl p-4 mb-3 flex items-start justify-between gap-4" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.06)" }}>
      <div className="min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide" style={{ background: ORANGE + "22", color: ORANGE, fontFamily: C.body }}>
            <Plus size={12} /> Plus load
          </span>
          <span style={{ color: ORANGE, fontFamily: C.cond }} className="text-sm font-bold tracking-wider">{r.order_ref || `Order #${r.order_id}`}</span>
          <span className="text-white/30 text-xs">·</span>
          <span className="text-white/50 text-xs">{timeAgo(r.at)}</span>
        </div>
        <div style={{ fontFamily: C.cond }} className="text-white text-lg font-semibold leading-tight mt-1 truncate">{r.customer || "Unknown customer"}</div>
        <div className="text-white/50 text-sm mt-0.5 flex items-center gap-3 flex-wrap">
          {r.site && <span className="flex items-center gap-1"><MapPin size={13} /> {r.site}</span>}
          {r.time && <span className="flex items-center gap-1"><Clock size={13} /> {r.time}</span>}
        </div>
        {r.note && <div className="text-white/70 text-sm mt-2 rounded-lg px-3 py-2" style={{ background: NAVY_DEEP, fontFamily: C.body }}>“{r.note}”</div>}
      </div>
      <button onClick={() => onHandle(r.id)} disabled={busy} className="shrink-0 rounded-xl px-4 py-2.5 flex items-center gap-2 font-semibold active:scale-95 transition-transform disabled:opacity-60" style={{ background: GREEN, color: NAVY_DEEP, fontFamily: C.body }}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Mark handled
      </button>
    </div>
  );
}

// Aussieblock plant (San Angelo, TX). Mirrors PLANT_LAT/PLANT_LNG in the
// backend config — the origin the mock GPS orbits trucks around. The fleet map
// below is schematic (a fixed window around the plant), not a street map; swap
// in a real basemap once the One Step GPS key is live and positions are real.
const PLANT = { lat: 31.523310, lng: -100.394094 };   // yard: 2951 E FM 2105, San Angelo, TX (exact pin)
const MAP_CENTER = { lat: 31.4638, lng: -100.4370 };   // San Angelo — initial map center
const MAP_RADIUS_MI = 30;                              // initial view ~30-mile radius
const MAP_SPAN = 0.025;   // degrees shown each way from the plant (~2.7 km)

// Project a lat/lng into the SVG viewBox (W×H) with padding. Longitude → x
// (east = right), latitude → y (north = up, so we flip because SVG y grows down).
function projectToMap(lat, lng, W, H, pad) {
  const x = pad + ((lng - (PLANT.lng - MAP_SPAN)) / (2 * MAP_SPAN)) * (W - 2 * pad);
  const y = pad + (((PLANT.lat + MAP_SPAN) - lat) / (2 * MAP_SPAN)) * (H - 2 * pad);
  return { x, y };
}

function FleetMap({ trucks }) {
  const W = 460, H = 300, pad = 26;
  const located = trucks.filter((t) => t.lat != null && t.lng != null);
  const colors = truckColorMap(trucks);
  const plant = projectToMap(PLANT.lat, PLANT.lng, W, H, pad);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-2xl" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.06)" }}>
        {/* grid */}
        {Array.from({ length: Math.ceil(W / 46) + 1 }).map((_, i) => <line key={"v" + i} x1={i * 46} y1="0" x2={i * 46} y2={H} stroke="rgba(255,255,255,0.04)" />)}
        {Array.from({ length: Math.ceil(H / 46) + 1 }).map((_, i) => <line key={"h" + i} x1="0" y1={i * 46} x2={W} y2={i * 46} stroke="rgba(255,255,255,0.04)" />)}

        {/* plant + geofence */}
        <circle cx={plant.x} cy={plant.y} r="30" fill="none" stroke="rgba(231,115,42,0.3)" strokeWidth="1.5" strokeDasharray="3 4" />
        <circle cx={plant.x} cy={plant.y} r="9" fill={NAVY} stroke={ORANGE} strokeWidth="2" />
        <text x={plant.x} y={plant.y + 32} fill="rgba(255,255,255,0.55)" fontSize="10" textAnchor="middle" fontFamily="Barlow">PLANT</text>

        {/* trucks */}
        {located.map((t, i) => {
          const p = projectToMap(t.lat, t.lng, W, H, pad);
          const stale = isStale(t.updated_at);
          const hauler = !isMixer(t);
          const own = hauler ? AGG_COLOR : (colors[t.label] || ORANGE_HOT);   // each mixer its own color
          const color = stale ? "#7c8794" : own;
          return (
            <g key={t.device || t.label || i} transform={`translate(${p.x},${p.y})`}>
              {!stale && <circle r="13" fill={own} opacity="0.25"><animate attributeName="r" values="11;17;11" dur="1.8s" repeatCount="indefinite" /><animate attributeName="opacity" values="0.35;0;0.35" dur="1.8s" repeatCount="indefinite" /></circle>}
              {hauler
                ? <g><rect x="-8" y="-8" width="16" height="16" rx="2" fill="#fff" transform="rotate(45)" /><rect x="-5" y="-5" width="10" height="10" rx="1" fill={color} transform="rotate(45)" /></g>
                : <g transform={`rotate(${t.heading || 0})`}><circle r="11" fill="#fff" /><Navigation x={-6} y={-6} width={12} height={12} color={color} fill={color} /></g>}
              <text x="0" y="26" fill={stale ? "rgba(255,255,255,0.5)" : own} fontSize="10" textAnchor="middle" fontFamily="Barlow Condensed" fontWeight="600">{t.label}</text>
            </g>
          );
        })}
      </svg>
      {located.length === 0 && (
        <div className="text-white/40 text-sm text-center py-3" style={{ fontFamily: C.body }}>No truck positions yet.</div>
      )}
    </div>
  );
}

// A position older than ~45s means the poller hasn't refreshed it recently.
function isStale(updatedAt, maxSec = 45) {
  if (!updatedAt) return true;
  const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(updatedAt);
  const t = new Date(hasTz ? updatedAt : updatedAt + "Z").getTime();
  return (Date.now() - t) / 1000 > maxSec;
}

// How old the mixer probe's last temperature is. The probe posts every few minutes
// while a truck is working and sleeps overnight and weekends, so it's the AGE that
// says whether the number on the card is the concrete right now or the last thing
// the probe saw days ago — a dead sensor otherwise reads as a live temperature.
//   fresh  (< 30m) — show it plainly
//   stale  (≥ 30m) — grey it and say how old; normal overnight/weekend state
//   dead   (≥ 24h) — red; the probe should have woken up by now
const MIXER_FRESH_MINS = 30;
const MIXER_DEAD_HOURS = 24;
function mixerAge(at) {
  // No timestamp (backend predates mixer_updated_at) — don't guess, show it plainly.
  if (!at) return { known: false, stale: false, dead: false, label: "" };
  const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(at);
  const mins = (Date.now() - new Date(hasTz ? at : at + "Z").getTime()) / 60000;
  return { known: true, stale: mins > MIXER_FRESH_MINS, dead: mins > MIXER_DEAD_HOURS * 60,
           label: timeAgo(at) };
}
// Grey "this reading is old", red "the probe looks down", else the usual orange.
const mixerColor = (age) => (age.dead ? "#ef5350" : age.stale ? "#9aa7b5" : "#ff9d4d");
// Water fill valve: OPEN (solenoid energized, filling) = blue, CLOSED = green;
// grey/red when the reporting ESP32 has gone quiet (same thresholds as the mixer).

// Dark Google Maps style so the real map matches the dispatch UI.
const MAP_DARK_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#1b2430" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#1b2430" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#9aa7b5" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#2a3543" }] },
  { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#b9c4d0" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#13202b" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
];

// Load the Google Maps JS API once (reuses the Places key).
let _gmapsPromise = null;
function loadGoogleMaps() {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.google?.maps) return Promise.resolve(window.google.maps);
  if (!GOOGLE_PLACES_KEY) return Promise.reject(new Error("no key"));
  if (!_gmapsPromise) {
    _gmapsPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_PLACES_KEY}&v=weekly`;
      s.async = true;
      s.onload = () => (window.google?.maps ? resolve(window.google.maps) : reject(new Error("maps not ready")));
      s.onerror = () => reject(new Error("maps failed to load"));
      document.head.appendChild(s);
    });
  }
  return _gmapsPromise;
}

// What a truck is doing, boiled down to one color for the board's map and legend.
const FLEET_STATES = {
  loading: { label: "Loading", color: "#b7791f", ring: "#fac775" },
  enroute: { label: "En route", color: "#3b6ff0", ring: "#a9c3ff" },
  pouring: { label: "On site", color: "#d85a30", ring: "#f5c4b3" },
  returning: { label: "Returning", color: "#2f9c8a", ring: "#9fe1cb" },
  yard: { label: "At yard", color: "#6b7280", ring: "#d1d5db" },
  other: { label: "On the road", color: "#5b6b86", ring: "#b8c4d8" },
};
function fleetState(label) {
  if (label === "Loading") return "loading";
  if (label === "En route") return "enroute";
  if (label === "On site" || label === "Pouring" || label === "Washing out") return "pouring";
  if (label === "Returning") return "returning";
  if (label === "At yard") return "yard";
  return "other";
}
// "RTS 4554" -> "4554"; names without a number stay as they are.
const shortTruck = (label) => (/(\d{3,})\s*$/.exec(label || "") || [null, label || ""])[1];
const boardScale = () => (window.innerWidth >= 2400 ? 1.7 : window.innerWidth >= 1800 ? 1.35 : 1);
// Round mixer marker as an SVG image: number above, pointer toward the heading,
// optional line underneath (minutes to the yard). Returns the url plus its size.
const puckWidth = (text) => Math.max(56, String(text).length * 9 + 18);
function puckSvg({ text, sub, state, heading, faded }) {
  const c = FLEET_STATES[state], safe = (v) => String(v).replace(/[<>&"]/g, ""), full = puckWidth(text), w = full - 6;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${full}" height="96" viewBox="${-full / 2} -50 ${full} 96" font-family="Arial,sans-serif" text-anchor="middle"${faded ? ' opacity="0.6"' : ""}>`
    + `<g transform="rotate(${Math.round((heading || 0) - 90)})" fill="${c.color}" stroke="${c.ring}" stroke-width="2.5" stroke-linejoin="round"><path d="M14 -8 L26 0 L14 8 Z" fill="${c.ring}"/><circle r="17"/>`
    + `<path d="M-11 -4.5 L2 -7.5 L2 7.5 L-11 4.5 Z" fill="#fff" stroke="none"/><path d="M-7 -6.5 L-4 6.5" stroke="${c.color}" stroke-width="2"/><rect x="4" y="-5.5" width="7" height="11" rx="2" fill="#fff" stroke="none"/></g>`
    + `<rect x="${-w / 2}" y="-44" width="${w}" height="20" rx="5" fill="#050a14" stroke="${c.ring}" stroke-opacity="0.6"/><text y="-29" font-size="14" font-weight="700" fill="#fff">${safe(text)}</text>`
    + (sub ? `<text y="38" font-size="14" font-weight="700" fill="${c.ring}" stroke="#0c1117" stroke-width="3" paint-order="stroke">${safe(sub)}</text>` : "")
    + `</svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

// Trucks in one spot, or too close to tell apart: a dot on the exact place and a
// line out to a box listing each one. `sx`/`sy` (1 or -1) say which way the box
// goes, so it stays on the map. Returns the image and where its dot sits.
function calloutBox(title, items) {
  const noted = items.filter((n) => n.sub), plain = items.filter((n) => !n.sub), wide = (n) => n.text.length * 8.5 + 24;   // one with a note gets its own row
  const cell = Math.max(44, ...plain.map(wide)), cols = Math.min(plain.length, cell > 80 ? 1 : 3) || 1;
  const w = Math.max(plain.length ? cols * cell + 10 : 0, ...noted.map((n) => wide(n) + 10), title ? title.length * 9 + 24 : 0);
  const spots = [...noted.map((n, i) => ({ ...n, x: 0, row: i })), ...plain.map((n, i) => ({ ...n, x: (i % cols) * cell, row: noted.length + Math.floor(i / cols) }))];
  return { w, h: (title ? 24 : 4) + (noted.length + Math.ceil(plain.length / cols)) * 24 + 4, spots };
}
const CALLOUT_LINE = 30;
function calloutSvg({ title, items, accent, sx, sy }) {
  const safe = (v) => String(v).replace(/[<>&"]/g, ""), { w, h, spots } = calloutBox(title, items), L = CALLOUT_LINE, m = 11;
  const W = w + L + m + 2, H = h + L + m + 2;
  const ax = sx > 0 ? m : W - m, ay = sy > 0 ? m : H - m;   // the dot
  const bx = sx > 0 ? m + L : 2, by = sy > 0 ? m + L : 2;    // the box
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial,sans-serif" font-weight="700" font-size="14">`
    + `<line x1="${ax}" y1="${ay}" x2="${ax + sx * (L + 6)}" y2="${ay + sy * (L + 6)}" stroke="${accent}" stroke-width="2.5"/>`
    + `<circle cx="${ax}" cy="${ay}" r="7.5" fill="${accent}" stroke="#fff" stroke-width="2.5"/>`
    + `<rect x="${bx}" y="${by}" width="${w}" height="${h}" rx="7" fill="#050a14" stroke="${accent}" stroke-width="2"/>`
    + (title ? `<text x="${bx + 10}" y="${by + 19}" fill="${accent}">${safe(title)}</text>` : "")
    + spots.map((n) => { const x = bx + 7 + n.x, y = by + (title ? 24 : 4) + n.row * 24; return `<circle cx="${x + 8}" cy="${y + 12}" r="5" fill="${n.fill}" stroke="${n.ring}"/><text x="${x + 17}" y="${y + 17}" fill="${n.sub ? n.ring : "#fff"}">${safe(n.text)}</text>`; }).join("")
    + `</svg>`;
  return { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, W, H, ax, ay };
}
const atTheYard = (t) => t.lat != null && milesBetween(t, PLANT) < 0.35;

// Real Google map of the fleet. Falls back to the stylized SVG map if Maps JS
// isn't available (no key, or the Maps JavaScript API isn't enabled yet).
// `puckFor(truck)` -> { state, sub } turns on the round status markers (dispatch board).
function GoogleFleetMap({ trucks, sites = [], fill = false, puckFor, onTruck }) {   // fill: size to the container (dispatch board) instead of a 340px minimum
  const elRef = useRef(null), mapRef = useRef(null), markersRef = useRef([]);
  const trucksRef = useRef(trucks); trucksRef.current = trucks;
  const sitesRef = useRef(sites); sitesRef.current = sites;
  const siteMarkersRef = useRef([]);
  const geocodeRef = useRef({});   // address -> {lat,lng} | null (geocode failed)
  const lastFitKeyRef = useRef("");   // which jobs we last framed — refit only when it changes
  const [failed, setFailed] = useState(false);

  const puckRef = useRef(null), onTruckRef = useRef(null);
  useEffect(() => { puckRef.current = puckFor; onTruckRef.current = onTruck; });
  const pucksRef = useRef({});   // truck label -> { marker, key }; moved in place so they don't blink every poll

  const drawPucks = (maps) => {
    const k = boardScale();
    const located = trucksRef.current.filter((t) => isMixer(t) && t.lat != null && t.lng != null);
    const seen = new Set();
    const put = (id, pos, url, w, h, ax, ay, z, title, shape, onClick) => {
      seen.add(id);
      let p = pucksRef.current[id];
      if (!p) {
        p = pucksRef.current[id] = { marker: new maps.Marker({ map: mapRef.current }), key: "" };
        p.marker.addListener("click", () => p.onClick && p.onClick());
      }
      p.onClick = onClick;
      p.marker.setPosition(pos);
      const key = `${url}|${k}|${title}|${z}`;
      if (p.key === key) return;
      p.key = key;
      p.marker.setTitle(title);
      p.marker.setZIndex(z);
      p.marker.setIcon({ url, scaledSize: new maps.Size(w * k, h * k), anchor: new maps.Point(ax * k, ay * k) });
      p.marker.setShape(shape);
    };
    const zoom = mapRef.current.getZoom() || 11, world = 256 * 2 ** zoom, mid = mapRef.current.getCenter();
    const merc = (lat) => (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * world;
    const W = elRef.current?.clientWidth || 800, H = elRef.current?.clientHeight || 600;
    const toPx = (pos) => [W / 2 + (pos.lng - (mid ? mid.lng() : MAP_CENTER.lng)) / 360 * world, H / 2 + merc(pos.lat) - merc(mid ? mid.lat() : MAP_CENTER.lat)];
    const taken = [];   // screen rectangles already spoken for: [x1, y1, x2, y2]
    const clash = (q) => taken.reduce((sum, o) => sum + Math.max(0, Math.min(q[2], o[2]) - Math.max(q[0], o[0])) * Math.max(0, Math.min(q[3], o[3]) - Math.max(q[1], o[1])), 0);
    const callout = (id, pos, title, list, accent, z) => {
      const info = list.map((t) => ({ t, ...puckRef.current(t) }));
      const items = info.map((x) => ({ sub: x.sub, text: shortTruck(x.t.label) + (x.sub ? ` ${x.sub}` : ""), fill: FLEET_STATES[x.state].color, ring: FLEET_STATES[x.state].ring }));
      // Of the four corners, take the one that covers the least: other trucks and
      // boxes first, and running off the map counts heaviest.
      const [px, py] = toPx(pos), b = calloutBox(title, items), L = CALLOUT_LINE * k, bw = b.w * k, bh = b.h * k;
      const best = [[1, -1], [-1, -1], [1, 1], [-1, 1]].map(([x, y]) => {
        const q = [x > 0 ? px + L : px - L - bw, y > 0 ? py + L : py - L - bh]; q.push(q[0] + bw, q[1] + bh);
        const off = (Math.max(0, -q[0]) + Math.max(0, q[2] - W)) * bh + (Math.max(0, -q[1]) + Math.max(0, q[3] - H)) * bw;
        return { x, y, q, cost: clash(q) + off * 3 };
      }).reduce((m, d) => (d.cost < m.cost - 1 ? d : m));
      const sx = best.x, sy = best.y;
      taken.push(best.q);
      const c = calloutSvg({ title, items, accent: accent || FLEET_STATES[info[0].state].ring, sx, sy });
      put(id, pos, c.url, c.W, c.H, c.ax, c.ay, z, list.map((t) => t.label).join(", ") || "Yard", { type: "rect", coords: [0, 0, c.W * k, c.H * k] },
        () => list.length && onTruckRef.current && onTruckRef.current(list.map((t) => t.label)));
    };
    const byName = (a, b) => a.label.localeCompare(b.label);
    // Trucks that would land on top of each other at this zoom share one callout;
    // zooming in splits them.
    const perPx = 156543 * Math.cos(PLANT.lat * Math.PI / 180) / 2 ** zoom / 1609.34;   // miles per pixel
    const groups = [];
    for (const t of located.filter((x) => !atTheYard(x)).sort(byName)) {
      const g = groups.find((x) => milesBetween(x[0], t) < Math.max(0.12, 44 * k * perPx));
      if (g) g.push(t); else groups.push([t]);
    }
    const ORDER = ["pouring", "enroute", "returning", "loading", "other", "yard"], rank = (t) => ORDER.indexOf(puckRef.current(t).state);
    taken.push(...[PLANT, ...groups.map((g) => g[0])].map((t) => { const [x, y] = toPx(t); return [x - 10 * k, y - 10 * k, x + 10 * k, y + 10 * k]; }));
    for (const [t] of groups.filter((g) => g.length === 1)) {
      const { state, sub } = puckRef.current(t), text = shortTruck(t.label), full = puckWidth(text), [x, y] = toPx(t);
      taken.push([x - full / 2 * k, y - 46 * k, x + full / 2 * k, y + (sub ? 42 : 20) * k]);
      put(t.label, { lat: t.lat, lng: t.lng }, puckSvg({ text, sub, state, heading: t.heading, faded: isStale(t.updated_at, 600) }), full, 96, full / 2, 50, 20, t.label,
        { type: "circle", coords: [(full / 2) * k, 50 * k, 24 * k] }, () => onTruckRef.current && onTruckRef.current([t.label]));
    }
    for (const g of groups.filter((x) => x.length > 1)) callout(`g:${g.map((t) => t.label).join("+")}`, { lat: g[0].lat, lng: g[0].lng }, "", g.sort((a, b) => rank(a) - rank(b)), null, 20);
    callout("yard", { lat: PLANT.lat, lng: PLANT.lng }, "Yard", located.filter(atTheYard).sort(byName), ORANGE, 10);
    for (const label of Object.keys(pucksRef.current)) if (!seen.has(label)) { pucksRef.current[label].marker.setMap(null); delete pucksRef.current[label]; }
  };

  const drawTrucks = (maps) => {
    if (!mapRef.current) return;
    if (puckRef.current) drawPucks(maps);
    const colors = truckColorMap(trucksRef.current);
    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = trucksRef.current
      .filter((t) => t.lat != null && t.lng != null && !(puckRef.current && isMixer(t)))
      .map((t) => new maps.Marker({
        position: { lat: t.lat, lng: t.lng }, map: mapRef.current, title: isMixer(t) ? t.label : `${t.label} — aggregate hauler`,
        icon: isMixer(t)
          ? { path: maps.SymbolPath.FORWARD_CLOSED_ARROW, scale: 6, rotation: t.heading || 0,
              fillColor: isStale(t.updated_at) ? "#7c8794" : (colors[t.label] || "#ff7a3d"), fillOpacity: 1, strokeColor: "#fff", strokeWeight: 1.5 }
          : { path: "M 0,-1.2 L 1,0 L 0,1.2 L -1,0 z", scale: 9, rotation: 0, anchor: new maps.Point(0, 0),   // diamond: reads as "not a mixer" at a glance
              fillColor: isStale(t.updated_at) ? "#7c8794" : AGG_COLOR, fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 },
        label: { text: isMixer(t) ? t.label : `▲ ${t.label}`, color: isStale(t.updated_at) ? "#c4ccd6" : (colors[t.label] || "#fff"), fontSize: "10px", fontWeight: "700" },
      }));
  };

  // Frame the yard + every geocoded job site so both are always in view; with
  // several sites this zooms out to fit them all. Only refit when the set of
  // mappable jobs changes, so it doesn't fight a manual zoom/pan between updates.
  const fitToYardAndSites = (maps) => {
    if (!mapRef.current) return;
    const located = sitesRef.current.filter((s) => geocodeRef.current[s.site]);
    const key = located.map((s) => s.ref).sort().join(",");
    if (key === lastFitKeyRef.current) return;
    lastFitKeyRef.current = key;
    if (located.length === 0) return;   // nothing but the yard — keep the default view
    const b = new maps.LatLngBounds();
    b.extend({ lat: PLANT.lat, lng: PLANT.lng });
    located.forEach((s) => b.extend(geocodeRef.current[s.site]));
    mapRef.current.fitBounds(b, puckRef.current ? Math.max(60, Math.min(110, Math.round((elRef.current?.clientHeight || 700) * 0.16))) : 70);   // 70px padding around the markers
  };

  // A dot at each job site (geocoded from the order's address) so staff can eyeball
  // that the address on the card actually lands where the job is. Cached per address.
  const drawSites = (maps) => {
    if (!mapRef.current) return;
    siteMarkersRef.current.forEach((m) => m.setMap(null));
    siteMarkersRef.current = [];
    const place = (loc, s) => {
      siteMarkersRef.current.push(new maps.Marker({
        position: loc, map: mapRef.current, title: `${s.label} — ${s.site}`,
        icon: { path: maps.SymbolPath.CIRCLE, scale: 8, fillColor: "#6aa9ff", fillOpacity: 0.9, strokeColor: "#fff", strokeWeight: 2 },
        label: { text: s.label, color: "#cfe0ff", fontSize: "10px", fontWeight: "600" },
      }));
      // 300 m radius around the site — a visual geofence to track trucks arriving.
      siteMarkersRef.current.push(new maps.Circle({
        center: loc, radius: 300, map: mapRef.current, clickable: false,
        strokeColor: "#6aa9ff", strokeOpacity: 0.6, strokeWeight: 1.5,
        fillColor: "#6aa9ff", fillOpacity: 0.1,
      }));
    };
    const seen = new Set();
    let pending = 0;
    for (const s of sitesRef.current) {
      if (!s.site || seen.has(s.ref)) continue;
      seen.add(s.ref);
      const cached = geocodeRef.current[s.site];
      if (cached) { place(cached, s); continue; }
      if (cached === null) continue;   // known-bad address — skip re-geocoding
      pending++;
      new maps.Geocoder().geocode({ address: s.site }, (res, status) => {
        if (status === "OK" && res && res[0]) {
          const ll = res[0].geometry.location;
          const loc = { lat: ll.lat(), lng: ll.lng() };
          geocodeRef.current[s.site] = loc;
          if (mapRef.current) place(loc, s);
        } else {
          geocodeRef.current[s.site] = null;
        }
        if (--pending === 0) fitToYardAndSites(maps);   // refit once all geocodes resolve
      });
    }
    fitToYardAndSites(maps);   // fit immediately for the already-cached sites
  };

  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps().then((maps) => {
      if (cancelled || !elRef.current || mapRef.current) return;
      mapRef.current = new maps.Map(elRef.current, {
        center: MAP_CENTER, zoom: 11,   // San Angelo, ~15-mile radius
        mapTypeId: maps.MapTypeId.ROADMAP,   // normal map (toggle to satellite via control)
        disableDefaultUI: true, zoomControl: true, mapTypeControl: true,
        styles: MAP_DARK_STYLE,
      });
      if (puckRef.current) mapRef.current.addListener("idle", () => drawPucks(maps));
      else new maps.Marker({
        position: { lat: PLANT.lat, lng: PLANT.lng }, map: mapRef.current, title: "Yard — 2951 E FM 2105, San Angelo",
        icon: { path: maps.SymbolPath.CIRCLE, scale: 7, fillColor: ORANGE, fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 },
        label: { text: "Yard", color: "#e7732a", fontSize: "11px", fontWeight: "700" },
      });
      drawTrucks(maps);
      drawSites(maps);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const maps = window.google?.maps;
    if (maps && mapRef.current) drawTrucks(maps);
  }, [trucks]);

  useEffect(() => {
    const maps = window.google?.maps;
    if (maps && mapRef.current) drawSites(maps);
  }, [sites]);

  if (failed || !GOOGLE_PLACES_KEY) return <FleetMap trucks={trucks} />;
  return <div ref={elRef} className="w-full h-full rounded-2xl" style={{ minHeight: fill ? 0 : 340, background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.06)" }} />;
}

// Real Google map for the CUSTOMER track screen: the yard, the live delivery
// truck (with heading), and the destination job site (geocoded from its address).
// Same dark Google map the dispatch board uses; falls back to the schematic
// TrackMap if Maps JS isn't available (no key / API not enabled).
function GoogleTrackMap({ site, truckPosition, truckLabel, progress, onSite }) {
  const elRef = useRef(null), mapRef = useRef(null);
  const truckMarkerRef = useRef(null), siteLatLngRef = useRef(null);
  const posRef = useRef(truckPosition); posRef.current = truckPosition;
  const [failed, setFailed] = useState(false);

  const truckIcon = (maps) => ({
    path: maps.SymbolPath.FORWARD_CLOSED_ARROW, scale: 6,
    rotation: posRef.current?.heading || 0,
    fillColor: "#ff7a3d", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 1.5,
  });

  const drawTruck = (maps) => {
    const p = posRef.current;
    if (!mapRef.current || !p || p.lat == null) return;
    const pos = { lat: p.lat, lng: p.lng };
    if (!truckMarkerRef.current) {
      truckMarkerRef.current = new maps.Marker({
        position: pos, map: mapRef.current, title: truckLabel || "Truck", zIndex: 999,
        icon: truckIcon(maps),
        label: { text: truckLabel || "Truck", color: "#fff", fontSize: "10px", fontWeight: "600" },
      });
    } else {
      truckMarkerRef.current.setPosition(pos);
      truckMarkerRef.current.setIcon(truckIcon(maps));
    }
  };

  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps().then((maps) => {
      if (cancelled || !elRef.current || mapRef.current) return;
      mapRef.current = new maps.Map(elRef.current, {
        center: PLANT, zoom: 12, mapTypeId: maps.MapTypeId.ROADMAP,
        disableDefaultUI: true, zoomControl: true, styles: MAP_DARK_STYLE,
      });
      new maps.Marker({   // yard
        position: { lat: PLANT.lat, lng: PLANT.lng }, map: mapRef.current, title: "Yard",
        icon: { path: maps.SymbolPath.CIRCLE, scale: 6, fillColor: ORANGE, fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 },
        label: { text: "Yard", color: "#e7732a", fontSize: "10px", fontWeight: "700" },
      });
      drawTruck(maps);
      // Geocode the job site so the customer sees their destination (best-effort:
      // if the Geocoding API isn't enabled it just shows yard + truck).
      if (site) {
        try {
          new maps.Geocoder().geocode({ address: site }, (res, status) => {
            if (cancelled || status !== "OK" || !res?.[0] || !mapRef.current) return;
            const loc = res[0].geometry.location;
            siteLatLngRef.current = loc;
            onSite && onSite({ lat: loc.lat(), lng: loc.lng() });   // report site coords up for a real ETA
            new maps.Marker({
              position: loc, map: mapRef.current, title: site,
              icon: { path: maps.SymbolPath.BACKWARD_CLOSED_ARROW, scale: 0 },   // hide arrow, use label pin below
            });
            new maps.Marker({
              position: loc, map: mapRef.current, title: site,
              icon: { path: maps.SymbolPath.CIRCLE, scale: 6, fillColor: "#ff4d4d", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 },
              label: { text: "Site", color: "#ff7a7a", fontSize: "10px", fontWeight: "700" },
            });
            const b = new maps.LatLngBounds();
            b.extend({ lat: PLANT.lat, lng: PLANT.lng }); b.extend(loc);
            if (posRef.current?.lat != null) b.extend({ lat: posRef.current.lat, lng: posRef.current.lng });
            mapRef.current.fitBounds(b, 50);
          });
        } catch { /* geocoder unavailable — keep yard + truck */ }
      }
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, []);

  // Move the truck marker live as new positions arrive (no re-fit, so the
  // customer can pan/zoom without the map jumping).
  useEffect(() => {
    const maps = window.google?.maps;
    if (maps && mapRef.current) drawTruck(maps);
  }, [truckPosition?.lat, truckPosition?.lng, truckPosition?.heading]);

  if (failed || !GOOGLE_PLACES_KEY) return <TrackMap progress={progress} />;
  return <div ref={elRef} className="w-full rounded-2xl" style={{ height: 240, background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.06)" }} />;
}

// Pick a clean vector icon + accent color from a forecast's text.
function wxIcon(text = "", day = true) {
  const t = text.toLowerCase();
  if (/thunder|tstorm|t-storm/.test(t)) return { Icon: CloudLightning, color: "#facc15" };
  if (/snow|sleet|ice|flurr|wintry/.test(t)) return { Icon: CloudSnow, color: "#bae6fd" };
  if (/rain|shower|drizzle/.test(t)) return { Icon: CloudRain, color: "#60a5fa" };
  if (/fog|haze|mist|smoke/.test(t)) return { Icon: CloudFog, color: "#94a3b8" };
  if (/wind|breez/.test(t)) return { Icon: Wind, color: "#94a3b8" };
  if (/(sunny|clear)/.test(t) && !/partly|mostly cloudy/.test(t)) return day ? { Icon: Sun, color: "#fbbf24" } : { Icon: Moon, color: "#cbd5e1" };
  if (/partly|mostly sunny|few|scattered/.test(t)) return day ? { Icon: CloudSun, color: "#fbbf24" } : { Icon: CloudMoon, color: "#cbd5e1" };
  if (/cloud|overcast/.test(t)) return { Icon: Cloud, color: "#94a3b8" };
  return { Icon: Cloud, color: "#94a3b8" };
}

// Current conditions + multi-day forecast for San Angelo (National Weather
// Service — free, no key). Clean bar at the bottom of the dispatch board.
function WeatherBar() {
  const [wx, setWx] = useState(null);   // { tempF, text, day, days:[{name,hi,lo,text,day}] }
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const pt = await fetch(`https://api.weather.gov/points/${MAP_CENTER.lat},${MAP_CENTER.lng}`).then((r) => r.json());
        const [fc, obs] = await Promise.all([
          fetch(pt.properties.forecast).then((r) => r.json()),
          // Real current conditions from the nearest station's latest observation.
          (async () => {
            try {
              const sts = await fetch(pt.properties.observationStations).then((r) => r.json());
              const st = sts.observationStations?.[0];
              return st ? await fetch(`${st}/observations/latest`).then((r) => r.json()) : null;
            } catch { return null; }
          })(),
        ]);
        const periods = fc.properties.periods || [];
        // Build day cards: each daytime period + the following night for the low.
        const days = [];
        for (let i = 0; i < periods.length && days.length < 5; i++) {
          const p = periods[i];
          if (!p.isDaytime) continue;
          const night = periods[i + 1] && !periods[i + 1].isDaytime ? periods[i + 1] : null;
          days.push({ name: p.name, hi: p.temperature, lo: night ? night.temperature : null, text: p.shortForecast, day: true, rain: Math.max(p.probabilityOfPrecipitation?.value || 0, night?.probabilityOfPrecipitation?.value || 0) });
        }
        const op = obs?.properties;
        const curF = op && op.temperature?.value != null ? Math.round(op.temperature.value * 9 / 5 + 32) : null;
        if (alive) setWx({
          tempF: curF != null ? curF : periods[0]?.temperature,
          text: (curF != null && op.textDescription) ? op.textDescription : periods[0]?.shortForecast,
          day: periods[0]?.isDaytime ?? true,
          days,
        });
      } catch { /* leave hidden */ }
    };
    load();
    const id = setInterval(load, 30 * 60 * 1000);   // refresh every 30 min
    return () => { alive = false; clearInterval(id); };
  }, []);
  if (!wx) return null;
  const cur = wxIcon(wx.text, wx.day);
  const shortDay = (n) => (/^(today|tonight|this)/i.test(n) ? "Today" : n.split(" ")[0].slice(0, 3));
  return (
    <div className="shrink-0 w-fit max-w-full flex items-center rounded-2xl px-4 py-2 overflow-x-auto" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.06)" }}>
      {/* current */}
      <div className="flex items-center gap-2.5 pr-4 mr-4 shrink-0" style={{ borderRight: "1px solid rgba(255,255,255,0.1)" }}>
        <cur.Icon size={32} color={cur.color} strokeWidth={1.75} />
        <div>
          <div className="flex items-start gap-0.5">
            <span className="text-white text-2xl font-bold leading-none" style={{ fontFamily: C.cond }}>{wx.tempF}</span>
            <span className="text-white/50 text-xs font-semibold mt-0.5">°F</span>
          </div>
          <div className="text-white/35 text-[11px] uppercase tracking-wide mt-0.5" style={{ fontFamily: C.body }}>San Angelo</div>
        </div>
      </div>
      {/* forecast — next 3 days, compact */}
      <div className="flex items-center gap-4">
        {wx.days.slice(0, 3).map((d, i) => {
          const ic = wxIcon(d.text, true);
          return (
            <div key={d.name} className={`${i === 0 ? "flex" : "hidden 2xl:flex"} items-center gap-1.5 shrink-0`} title={`${d.text}${d.rain ? ` · ${d.rain}% chance of rain` : ""}`}>
              <span className="text-white/45 text-xs font-semibold" style={{ fontFamily: C.body }}>{shortDay(d.name)}</span>
              <ic.Icon size={20} color={ic.color} strokeWidth={1.75} />
              <span className="text-white text-sm font-bold" style={{ fontFamily: C.cond }}>{d.hi}°</span>
              {d.lo != null && <span className="text-white/40 text-xs" style={{ fontFamily: C.cond }}>{d.lo}°</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// COD notice shown on a COD order row: this just FLAGS that the customer is COD
// so dispatch sends a payment request to the office, who generates the invoice in
// QuickBooks. No pay link / charge happens here — billing is handled by the office.
function CodControls({ o }) {
  if (o.prepaid) return <div className="mt-2 text-xs font-semibold flex items-center gap-1" style={{ color: GREEN, fontFamily: C.body }}><CheckCircle2 size={13} /> Paid — invoice settled</div>;

  return (
    <div className="mt-2 rounded-lg p-2.5" style={{ background: "rgba(106,169,255,0.1)", border: "1px solid rgba(106,169,255,0.4)" }}>
      <div className="text-xs font-semibold mb-1 flex items-center gap-1.5" style={{ color: "#6aa9ff", fontFamily: C.body }}><CreditCard size={13} /> COD customer</div>
      <div className="text-[11px] text-white/60" style={{ fontFamily: C.body }}>Send a payment request to the office so they can generate an invoice for this order.</div>
    </div>
  );
}

// ── Batch Ticket panel ───────────────────────────────────────────────────────
// A complete digital copy of the paper batch ticket, grouped like the form.
// Core identity fields (customer/job/mix/qty/slump/truck/driver) already live on
// the order and are echoed read-only up top; everything else is saved as the
// order's batch_data (JSON) via PUT /orders/{ref}/batch-data.
const BATCH_BLANK = {
  date: "", cash_charge: "", customer_phone: "", product_name: "",
  plant: "", air: "", load: "", ordered: "", delivered: "",
  water_reducer: "", retarder: "",
  times: { left_plant: "", a_train_pr: "", left_job: "", return_plant: "" },
  inspector: "", received_by: "",
  mix_design: {
    rock: { design: "", target: "", actual: "" },
    sand: { design: "", target: "", actual: "" },
    cement: { design: "", target: "", actual: "" },
    slag: { design: "", target: "", actual: "" },
    air: { design: "", target: "", actual: "" },
    water: { design: "", target: "", actual: "" },
  },
  pricing: { unit_price: "", extended: "", subtotal: "", tax1: "", tax2: "", total: "", job_running_total: "" },
};

const getAt = (obj, path) => path.split(".").reduce((x, k) => (x == null ? x : x[k]), obj);

// TxDOT batch reporting: water is batched in pounds but inspectors report gallons.
// 1 US gallon of water ≈ 8.34 lb.
const WATER_LB_PER_GAL = 8.34;
const lbsToGal = (lbs) => {
  const n = parseFloat(lbs);
  return isFinite(n) ? `${(n / WATER_LB_PER_GAL).toFixed(1)} gal` : "";
};
// Max water-to-cement ratio by TxDOT class: Class A & B = 0.60, Class C = 0.45.
function wcMaxForMix(mix) {
  const m = String(mix || "").toLowerCase();
  if (m.includes("class c")) return 0.45;
  if (m.includes("class a") || m.includes("class b")) return 0.60;
  return null;
}
// Water/cement ratio from the batch sheet, preferring Actual, then Target, then
// Design — whichever column has both water and cement filled in.
function waterCementRatio(d) {
  for (const col of ["actual", "target", "design"]) {
    const w = parseFloat(getAt(d, `mix_design.water.${col}`));
    const c = parseFloat(getAt(d, `mix_design.cement.${col}`));
    if (isFinite(w) && isFinite(c) && c > 0) return { wc: w / c, col };
  }
  return null;
}

function mergeBatch(saved) {
  // deep-merge a (possibly partial/older) saved record onto the blank template
  const b = JSON.parse(JSON.stringify(BATCH_BLANK));
  if (!saved || typeof saved !== "object") return b;
  for (const k of Object.keys(b)) {
    if (saved[k] == null) continue;
    if (b[k] && typeof b[k] === "object") {
      for (const k2 of Object.keys(b[k])) {
        if (saved[k][k2] == null) continue;
        if (b[k][k2] && typeof b[k][k2] === "object") Object.assign(b[k][k2], saved[k][k2]);
        else b[k][k2] = saved[k][k2];
      }
    } else b[k] = saved[k];
  }
  return b;
}

// "Ticket details" → per-order PRICING view: what we bill the customer (from the
// price sheet) + the delivery (haul) cost (mileage auto from the job address,
// haul $/yd by distance, staff-picked hauler). The mix design lives on the
// uploaded batch ticket now, so this panel is pricing-only.
function BatchTicketForm({ o, onEdited }) {
  const [px, setPx] = useState(null);
  const [hauler, setHauler] = useState(o.hauler || "");
  const [mileage, setMileage] = useState(o.mileage != null ? String(o.mileage) : "");
  const [priceOv, setPriceOv] = useState(o.price_override != null ? String(o.price_override) : "");
  // Fiber dosage (lbs/yd), parsed from the order's admixtures string. Read the lbs
  // from the fiber segment itself (not anchored to the name) so a product label with
  // digits — "MasterFiber MAC 330: 4 lbs/yd" / "Mac Matrix 360: 4.5 lbs/yd" — yields
  // the real dose, not the 330/360 in the name.
  const [fiberLbs, setFiberLbs] = useState(() => {
    const seg = (o.admixtures || "").split(",").find((p) => /fiber|matrix|mac\s*3\d0/i.test(p)) || "";
    const m = /([\d.]+)\s*lb/i.exec(seg);
    return m ? m[1] : "";
  });
  // Custom fiber $/lb for this order (blank = price-sheet rate).
  const [fiberRate, setFiberRate] = useState(o.fiber_rate != null ? String(o.fiber_rate) : "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [savedOk, setSavedOk] = useState(false);
  const done = o.status === "complete";   // pricing populates only once the order is complete

  useEffect(() => {
    if (!done) return undefined;   // don't calculate until the end (final actual yards)
    let live = true;
    getOrderPricing(o.ref).then((p) => {
      if (!live) return;
      setPx(p);
      if (!hauler && p.delivery && p.delivery.hauler) setHauler(p.delivery.hauler);
      if (mileage === "" && p.delivery && p.delivery.mileage) setMileage(String(p.delivery.mileage));
    }).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [o.ref, done]);   // eslint-disable-line react-hooks/exhaustive-deps

  const saveDelivery = async () => {
    setBusy(true); setErr(""); setSavedOk(false);
    try {
      const dl = await setOrderDelivery(o.ref, { hauler: hauler || null, mileage: mileage === "" ? null : Number(mileage) });
      setPx((p) => ({ ...(p || {}), delivery: dl }));
      if (dl.mileage != null) setMileage(String(dl.mileage));
      setSavedOk(true);
      onEdited && onEdited({ ...o, hauler: dl.hauler, mileage: dl.mileage });
    } catch (e) { setErr(e.message || "Could not save"); }
    finally { setBusy(false); }
  };

  // Custom $/yd unit price for this order (blank = use the price sheet). Works on
  // completed orders too. Re-pulls pricing so the totals reflect the new rate.
  const savePrice = async () => {
    setBusy(true); setErr(""); setSavedOk(false);
    try {
      const val = priceOv.trim() === "" ? null : Number(priceOv);
      const updated = await setOrderPrice(o.ref, val);
      const p = await getOrderPricing(o.ref);
      // Only the concrete pricing changes — the haul (delivery) is mileage × volume,
      // never the price, so we keep the existing delivery figure exactly as-is.
      setPx((prev) => ({ ...p, delivery: (prev && prev.delivery) ? prev.delivery : p.delivery }));
      onEdited && onEdited(updated);
      setSavedOk(true);
    } catch (e) { setErr(e.message || "Could not save price"); }
    finally { setBusy(false); }
  };

  // Set the fiber lbs/yd and $/lb on this order (blank/0 clears each). Re-pulls
  // pricing so the fiber line and totals reflect the new dosage × rate.
  const saveFiber = async () => {
    const lt = fiberLbs.trim(), rt = fiberRate.trim();
    const lbs = lt === "" ? null : Number(lt);
    const rate = rt === "" ? null : Number(rt);
    if (lbs != null && (Number.isNaN(lbs) || lbs < 0)) { setErr("Enter fiber lbs/yd as a number (0 or more)."); return; }
    if (rate != null && (Number.isNaN(rate) || rate < 0)) { setErr("Enter fiber $/lb as a number (0 or more)."); return; }
    setBusy(true); setErr(""); setSavedOk(false);
    try {
      const updated = await setOrderFiber(o.ref, lbs, rate);
      const p = await getOrderPricing(o.ref);
      setPx((prev) => ({ ...p, delivery: (prev && prev.delivery) ? prev.delivery : p.delivery }));
      onEdited && onEdited(updated);
      setSavedOk(true);
    } catch (e) { setErr(e.message || "Could not save fiber"); }
    finally { setBusy(false); }
  };

  const money = (v) => (v == null || v === "" ? "—" : `$${Number(v).toFixed(2)}`);
  const cp = px && px.customer, dl = px && px.delivery;
  const HAULERS = ["P&L", "RTS"];

  const groupHead = (txt) => (
    <div className="text-[10px] font-bold uppercase tracking-wider mt-3 mb-1 pb-1" style={{ color: ORANGE, borderBottom: "1px solid rgba(255,255,255,0.08)", fontFamily: C.body }}>{txt}</div>
  );
  const ro = (label, val) => (
    <div className="flex flex-col gap-1">
      <span className="text-white/30 text-[10px] uppercase tracking-wide" style={{ fontFamily: C.body }}>{label}</span>
      <span className="text-white/80 text-sm truncate" style={{ fontFamily: C.body }}>{val || "—"}</span>
    </div>
  );
  const Prow = ({ label, val, bold }) => (
    <div className="flex items-center justify-between py-1" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
      <span className={`text-sm ${bold ? "font-bold text-white" : "text-white/70"}`} style={{ fontFamily: C.body }}>{label}</span>
      <span className="text-sm" style={{ color: bold ? ORANGE : "#fff", fontWeight: bold ? 700 : 400, fontFamily: C.body }}>{val}</span>
    </div>
  );

  return (
    <div className="mt-2 rounded-xl p-3" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.08)" }}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-2">
        {ro("Customer", o.customer)}
        {ro("Job", o.site)}
        {ro("Mix", o.mix)}
        {ro("Quantity", o.qty)}
      </div>

      {!done ? (
        <div className="text-white/45 text-xs py-4 flex items-center gap-1.5" style={{ fontFamily: C.body }}>
          <Clock size={13} /> Pricing populates when this order is marked <b style={{ color: "#fff" }}>Complete</b> — it bills the actual yards delivered.
        </div>
      ) : (
      <>
      {groupHead("Customer pricing — what you bill")}
      {!cp ? (
        <div className="text-white/40 text-xs py-2 flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Calculating…</div>
      ) : (
        <div>
          <Prow label={`Concrete  (${px.billed_qty} yd × ${money(cp.unit_price)}/yd)`} val={money(cp.extended)} />
          {px.billed_qty && px.ordered_qty && parseFloat(px.billed_qty) !== parseFloat(px.ordered_qty) && (
            <div className="text-[11px] py-0.5" style={{ color: "#6aa9ff", fontFamily: C.body }}>Billed actual {px.billed_qty} yd (ordered {px.ordered_qty})</div>
          )}
          {(cp.admixtures || []).map((a, i) => <Prow key={i} label={a.label} val={money(a.amount)} />)}
          {cp.short_load ? <Prow label="Short-load fee" val={money(cp.short_load)} /> : null}
          {cp.backhaul ? <Prow label="Back-haul fee" val={money(cp.backhaul)} /> : null}
          <Prow label="Subtotal" val={money(cp.subtotal)} />
          <Prow label={`Sales tax (${cp.tax_pct}%)`} val={money(cp.tax)} />
          <Prow label="Total" val={money(cp.total)} bold />
        </div>
      )}
      {/* custom $/yd unit price — overrides the sheet, works on completed orders */}
      <div className="mt-2 flex items-end gap-2 flex-wrap">
        <label className="flex flex-col gap-1">
          <span className="text-white/40 text-[10px] uppercase tracking-wide" style={{ fontFamily: C.body }}>Custom $/yd</span>
          <input value={priceOv} onChange={(e) => { setPriceOv(e.target.value); setSavedOk(false); }} placeholder={cp ? String(cp.unit_price) : "sheet price"} inputMode="decimal" className="rounded-lg px-2 py-1.5 text-sm outline-none w-28" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />
        </label>
        <button onClick={savePrice} disabled={busy} className="flex items-center gap-1 text-sm font-semibold px-3 py-1.5 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: NAVY_DEEP, background: ORANGE, fontFamily: C.body }}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Apply price
        </button>
        {o.price_override != null && (
          <button onClick={() => { setPriceOv(""); setTimeout(savePrice, 0); }} disabled={busy} className="text-xs font-semibold px-2.5 py-1.5 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: "rgba(255,255,255,0.6)", background: NAVY, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }}>Clear</button>
        )}
      </div>
      <div className="text-white/35 text-[11px] mt-1">Overrides the price-sheet $/yd for this order only (blank = sheet price). Applies to completed orders too.</div>

      {/* Mac Matrix Fiber — lbs/yd dosage and $/lb rate, both set per order */}
      <div className="mt-3 flex items-end gap-2 flex-wrap">
        <label className="flex flex-col gap-1">
          <span className="text-white/40 text-[10px] uppercase tracking-wide" style={{ fontFamily: C.body }}>Fiber lbs/yd</span>
          <input value={fiberLbs} onChange={(e) => { setFiberLbs(e.target.value); setSavedOk(false); }} placeholder="e.g. 4.5" inputMode="decimal" className="rounded-lg px-2 py-1.5 text-sm outline-none w-24" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-white/40 text-[10px] uppercase tracking-wide" style={{ fontFamily: C.body }}>Fiber $/lb</span>
          <input value={fiberRate} onChange={(e) => { setFiberRate(e.target.value); setSavedOk(false); }} placeholder={cp && cp.admixtures ? "sheet rate" : "e.g. 3.00"} inputMode="decimal" className="rounded-lg px-2 py-1.5 text-sm outline-none w-24" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />
        </label>
        <button onClick={saveFiber} disabled={busy} className="flex items-center gap-1 text-sm font-semibold px-3 py-1.5 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: NAVY_DEEP, background: ORANGE, fontFamily: C.body }}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Apply fiber
        </button>
        {(fiberLbs.trim() !== "" || fiberRate.trim() !== "") && (
          <button onClick={() => { setFiberLbs(""); setFiberRate(""); setTimeout(saveFiber, 0); }} disabled={busy} className="text-xs font-semibold px-2.5 py-1.5 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: "rgba(255,255,255,0.6)", background: NAVY, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }}>Clear</button>
        )}
      </div>
      <div className="text-white/35 text-[11px] mt-1">Fiber bill = lbs/yd × $/lb × yards. Liberty is 4.5 lbs/yd at $3.00/lb. Leave $/lb blank to use the Price-sheet rate; leave lbs/yd blank for no fiber.</div>

      {groupHead("Delivery cost — haul (internal)")}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
        <label className="flex flex-col gap-1">
          <span className="text-white/40 text-[10px] uppercase tracking-wide" style={{ fontFamily: C.body }}>Hauler</span>
          <select value={hauler} onChange={(e) => { setHauler(e.target.value); setSavedOk(false); }} className="rounded-lg px-2 py-1.5 text-sm outline-none" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}>
            <option value="">— pick —</option>
            {HAULERS.map((h) => <option key={h} value={h}>{h}</option>)}
            {hauler && !HAULERS.includes(hauler) && <option value={hauler}>{hauler}</option>}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-white/40 text-[10px] uppercase tracking-wide" style={{ fontFamily: C.body }}>Mileage (mi)</span>
          <input value={mileage} onChange={(e) => { setMileage(e.target.value); setSavedOk(false); }} placeholder="auto" inputMode="decimal" className="rounded-lg px-2 py-1.5 text-sm outline-none" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />
        </label>
        {ro("Haul $/yd", dl ? money(dl.rate) : "…")}
        {ro("Haul total", dl ? money(dl.total) : "…")}
      </div>
      <div className="text-white/35 text-[11px] mt-1.5">Mileage auto-fills from the job address (Save to refresh); type a value to override. Rates come from the Price sheet.</div>

      {err && <div className="mt-2 rounded-lg px-2.5 py-1.5 text-xs" style={{ background: "rgba(239,83,80,0.12)", border: "1px solid rgba(239,83,80,0.4)", color: "#ff8a85", fontFamily: C.body }}>{err}</div>}
      <div className="mt-3 flex items-center gap-2">
        <button onClick={saveDelivery} disabled={busy} className="flex items-center gap-1 text-sm font-semibold px-3 py-1.5 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: NAVY_DEEP, background: GREEN, fontFamily: C.body }}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save delivery
        </button>
        {savedOk && <span className="text-xs flex items-center gap-1" style={{ color: GREEN, fontFamily: C.body }}><CheckCircle2 size={13} /> Saved</span>}
      </div>
      </>
      )}
    </div>
  );
}

// Flag any active orders that share the same delivery date AND time as another
// active order. This DOESN'T block anything — customers still book freely — it
// just tags each clashing order with `clash` (the other orders in that slot) so
// the dispatch board can highlight it and staff can call/reschedule.
function annotateClashes(orders) {
  const slots = {};
  for (const o of orders) {
    if (o.status === "complete" || !o.when || !o.time) continue;
    (slots[`${o.when}|${o.time}`] ||= []).push(o);
  }
  return orders.map((o) => {
    const group = slots[`${o.when}|${o.time}`];
    if (!group || group.length < 2) return o;
    const others = group.filter((x) => x.ref !== o.ref).map((x) => ({ ref: x.ref, customer: x.customer }));
    return { ...o, clash: others };
  });
}

// Editable yards for one pour load. A pour bills the SUM of its loads, so staff
// correct each load to what the truck actually poured. Commits on blur / Enter.
function LoadQtyInput({ qty, disabled, style, onSave }) {
  const [v, setV] = useState(String(qty ?? ""));
  useEffect(() => { setV(String(qty ?? "")); }, [qty]);
  const commit = () => {
    const t = v.trim();
    if (!t || t === String(qty)) { setV(String(qty ?? "")); return; }   // unchanged/blank — revert
    onSave(t);
  };
  return (
    <input
      value={v} disabled={disabled} inputMode="decimal" placeholder="yd"
      onChange={(e) => setV(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      title="Yards on this load — edit to the actual poured amount"
      className="rounded-lg px-1.5 py-1 text-xs outline-none w-full text-center disabled:opacity-50"
      style={style}
    />
  );
}

// Minutes a truck was (or has been) on site. Timestamps are UTC, with or without a Z.
function onsiteMinutes(onsiteAt, departedAt) {
  if (!onsiteAt) return 0;
  const ms = (iso) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z").getTime();
  return Math.max(0, Math.round(((departedAt ? ms(departedAt) : Date.now()) - ms(onsiteAt)) / 60000));
}

// Live "time on site" pill. Ticks while the truck is on site (onsiteAt set, no
// departedAt), then freezes at the total once it leaves. Timestamps are UTC ISO.
function OnSiteTime({ onsiteAt, departedAt, prefix = "On site" }) {
  const [, force] = useState(0);
  const live = !!onsiteAt && !departedAt;
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => force((n) => n + 1), 30000);   // refresh every 30s
    return () => clearInterval(id);
  }, [live]);
  if (!onsiteAt) return null;
  const mins = onsiteMinutes(onsiteAt, departedAt);
  const dur = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
  // Actual arrival/leave clock times, pinned to US Central regardless of device.
  const ct = (iso) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z").toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
  const times = departedAt ? `${ct(onsiteAt)}–${ct(departedAt)}` : ct(onsiteAt);
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ background: live ? GREEN + "22" : "rgba(255,255,255,0.08)", color: live ? GREEN : "rgba(255,255,255,0.6)", fontFamily: C.body }}>
      <Clock size={11} /> {prefix ? `${prefix} ` : ""}{times} CT · {dur}{live ? " · live" : ""}
    </span>
  );
}

// The loads inside a continuous pour (>10 yd). Loads are added one at a time as
// each truck is batched/loaded; the card rolls them up. Keeps a big pour to one card.
function LoadsPanel({ o, trucks, onEdited }) {
  const drivers = useContext(DriversContext);
  const [busy, setBusy] = useState(null);   // seq (or "add") currently saving
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [nTruck, setNTruck] = useState("—");
  const [nDriver, setNDriver] = useState("");
  const [nQty, setNQty] = useState("10");
  const colors = truckColorMap(trucks);
  const total = parseFloat(o.qty) || 0;

  const wrap = async (key, fn) => {
    setBusy(key); setErr("");
    try { onEdited && onEdited(await fn()); }
    catch (e) { setErr(e.message || "Could not update"); }
    finally { setBusy(null); }
  };
  const upd = (seq, patch) => wrap(seq, () => updateLoad(o.ref, seq, patch));
  const del = (seq) => wrap(seq, () => removeLoad(o.ref, seq));
  const add = () => wrap("add", async () => {
    const r = await addLoad(o.ref, { truck: nTruck === "—" ? null : nTruck, driver: nDriver || null, qty: nQty || "10" });
    setAdding(false); setNTruck("—"); setNDriver(""); setNQty("10");
    return r;
  });

  // Each load carries its own batch ticket (one truck-load = one paper ticket).
  // One hidden picker, shared across rows; `ticketSeq` records which load it's for.
  const ticketRef = useRef(null);
  const [ticketSeq, setTicketSeq] = useState(null);
  const [tBusy, setTBusy] = useState(null);   // seq currently uploading/removing a ticket
  const pickTicket = (seq) => { setTicketSeq(seq); setErr(""); ticketRef.current?.click(); };
  const onTicketFile = async (e) => {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file || ticketSeq == null) return;
    const seq = ticketSeq;
    setTBusy(seq); setErr("");
    try { onEdited && onEdited(await uploadLoadBatchTicket(o.ref, seq, file)); }
    catch (ex) { setErr(ex.message || "Upload failed"); }
    finally { setTBusy(null); setTicketSeq(null); }
  };
  const delTicket = async (seq) => {
    if (!window.confirm(`Remove the batch ticket for load #${seq}?`)) return;
    setTBusy(seq); setErr("");
    try { onEdited && onEdited(await deleteLoadBatchTicket(o.ref, seq)); }
    catch (ex) { setErr(ex.message); }
    finally { setTBusy(null); }
  };

  const selSt = { background: NAVY_DEEP, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  const setStatus = (status) => wrap("status", () => setOrderStatus(o.ref, status));
  const ordMeta = STATUS_META[o.status] || STATUS_META.scheduled;
  return (
    <div className="board-zoom mt-2 pt-2" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
      {/* Overall pour status — a pour rolls up its loads, but staff still need to
          set the order's own stage (e.g. step it back to Scheduled). The per-load
          rows below track each truck separately. */}
      <label className="flex items-center justify-between gap-2 mb-2">
        <span className="text-white/45 text-[10px] uppercase tracking-wide shrink-0" style={{ fontFamily: C.body }}>Pour status</span>
        <select
          value={o.status} disabled={busy === "status"}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg px-2 py-1 text-xs outline-none disabled:opacity-50 cursor-pointer"
          style={{ ...selSt, color: ordMeta.color || "#fff" }}
        >
          {/* keep the order's current status selectable even if not an umbrella one (e.g. a stray "batched") */}
          {[...POUR_STATUSES, ...(POUR_STATUSES.includes(o.status) ? [] : [o.status])].map((sx) => <option key={sx} value={sx}>{STATUS_META[sx]?.label || sx}</option>)}
        </select>
      </label>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-white/45 text-[10px] uppercase tracking-wide" style={{ fontFamily: C.body }}>
          Loads · {o.yards_loaded || 0}/{total} yd{o.loads_total ? ` · ${o.loads_done}/${o.loads_total} done` : ""}
        </span>
        <button onClick={() => { setAdding((a) => !a); setErr(""); }} className="flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full active:scale-95" style={{ background: ORANGE + "22", color: ORANGE, fontFamily: C.body }}>
          <Plus size={12} /> Add load
        </button>
      </div>
      <input ref={ticketRef} type="file" accept="application/pdf,.pdf,image/*,.jpg,.jpeg,.png,.heic" onChange={onTicketFile} className="hidden" />
      {(o.loads || []).map((ld) => {
        const meta = STATUS_META[ld.status] || STATUS_META.scheduled;
        const dot = ld.truck && ld.truck !== "—" ? colors[ld.truck] : "rgba(255,255,255,0.2)";
        return (
          <div key={ld.seq} className="mb-1.5">
            <div className="grid gap-1.5 items-center grid-cols-[26px_36px_minmax(84px,92px)_minmax(0,76px)_minmax(64px,1fr)_18px] lg:grid-cols-[26px_36px_minmax(0,92px)_minmax(0,76px)_minmax(0,1fr)_18px] xl:grid-cols-[26px_36px_minmax(84px,92px)_minmax(0,76px)_minmax(64px,1fr)_18px]" style={{ maxWidth: 460 }}>
              <span className="text-xs flex items-center gap-1" style={{ color: "#fff", fontFamily: C.body }}>
                <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: dot }} />
                #{ld.seq}
              </span>
              <LoadQtyInput qty={ld.qty} disabled={busy === ld.seq} style={selSt} onSave={(q) => upd(ld.seq, { qty: q })} />
              <select value={ld.truck} disabled={busy === ld.seq} onChange={(e) => upd(ld.seq, { truck: e.target.value })} className="rounded-lg px-1.5 py-1 text-xs outline-none disabled:opacity-50 cursor-pointer" style={selSt}>
                <option value="—">Unassigned</option>
                {mixerTrucks(trucks).map((t) => <option key={t.label} value={t.label}>{t.label}</option>)}
              </select>
              {/* Each load carries its own driver (one truck-load = one driver). Send "" to clear (the backend only clears on empty). */}
              <select value={ld.driver && ld.driver !== "—" ? ld.driver : ""} disabled={busy === ld.seq} onChange={(e) => upd(ld.seq, { driver: e.target.value })} className="rounded-lg px-1.5 py-1 text-xs outline-none disabled:opacity-50 cursor-pointer" style={selSt}>
                <option value="">Driver</option>
                {drivers.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <select value={ld.status} disabled={busy === ld.seq} onChange={(e) => upd(ld.seq, { status: e.target.value })} className="rounded-lg px-1.5 py-1 text-xs outline-none disabled:opacity-50 cursor-pointer" style={{ ...selSt, color: meta.color || "#fff" }}>
                {ORDER_STATUSES.filter((sx) => sx !== "requested" && sx !== "ongoing").map((sx) => <option key={sx} value={sx}>{STATUS_META[sx]?.label || sx}</option>)}
              </select>
              <button onClick={() => del(ld.seq)} disabled={busy === ld.seq} title="Remove load" className="p-1 rounded active:scale-90 disabled:opacity-50" style={{ background: "rgba(239,83,80,0.12)" }}><X size={12} color="#ff8a85" /></button>
            </div>
            {/* this load's own batch ticket + time on site for this truck */}
            <div className="flex items-center gap-1.5 flex-wrap mt-1" style={{ paddingLeft: 60 }}>
              {ld.onsite_at && <OnSiteTime onsiteAt={ld.onsite_at} departedAt={ld.departed_at} prefix="" />}
              {ld.has_batch_ticket ? (
                <>
                  <button onClick={() => openLoadBatchTicket(o.ref, ld.seq).catch((e) => setErr(e.message))} className="flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md active:scale-95" style={{ color: GREEN, background: GREEN + "1a", border: `1px solid ${GREEN}55`, fontFamily: C.body }}>
                    <FileText size={11} /> Ticket
                  </button>
                  {ld.has_original && (
                    <button onClick={() => openLoadBatchTicket(o.ref, ld.seq, "original").catch((e) => setErr(e.message))} title="Open the original scan/photo" className="flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md active:scale-95" style={{ color: "rgba(255,255,255,0.6)", background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }}>
                      <FileText size={11} /> Original
                    </button>
                  )}
                  {/* The scan is saved and viewable straight away; the branded ticket is
                      still rendering in the background and swaps in on the next poll. */}
                  {ld.batch_status === "branding" && (
                    <span title="Saved — converting to the branded Aussieblock ticket" className="flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md" style={{ color: ORANGE, background: ORANGE + "1a", border: `1px solid ${ORANGE}55`, fontFamily: C.body }}>
                      <Loader2 size={11} className="animate-spin" /> Converting…
                    </span>
                  )}
                  <button onClick={() => pickTicket(ld.seq)} disabled={tBusy === ld.seq} className="text-[11px] font-semibold px-2 py-0.5 rounded-md active:scale-95 disabled:opacity-50" style={{ color: "rgba(255,255,255,0.6)", background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }}>
                    {tBusy === ld.seq ? <Loader2 size={11} className="animate-spin" /> : "Replace"}
                  </button>
                  <button onClick={() => delTicket(ld.seq)} disabled={tBusy === ld.seq} title="Remove this load's ticket" className="p-1 rounded-md active:scale-90 disabled:opacity-50" style={{ background: "rgba(239,83,80,0.1)" }}><Trash2 size={11} color="#ff8a85" /></button>
                </>
              ) : (
                <button onClick={() => pickTicket(ld.seq)} disabled={tBusy === ld.seq} className="flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md active:scale-95 disabled:opacity-50" style={{ color: "#fff", background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.18)", fontFamily: C.body }}>
                  {tBusy === ld.seq ? <><Loader2 size={11} className="animate-spin" /> Converting…</> : <><Plus size={11} /> Add ticket</>}
                </button>
              )}
            </div>
          </div>
        );
      })}
      {adding && (
        <div className="grid gap-1.5 mb-1 items-center" style={{ gridTemplateColumns: "minmax(0,100px) minmax(0,100px) 50px auto", maxWidth: 460 }}>
          <select value={nTruck} onChange={(e) => setNTruck(e.target.value)} className="rounded-lg px-1.5 py-1 text-xs outline-none cursor-pointer" style={selSt}>
            <option value="—">Pick truck…</option>
            {mixerTrucks(trucks).map((t) => <option key={t.label} value={t.label}>{t.label}</option>)}
          </select>
          <select value={nDriver} onChange={(e) => setNDriver(e.target.value)} className="rounded-lg px-1.5 py-1 text-xs outline-none cursor-pointer" style={selSt}>
            <option value="">Driver…</option>
            {drivers.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <input value={nQty} onChange={(e) => setNQty(e.target.value)} inputMode="decimal" placeholder="yd" className="rounded-lg px-1.5 py-1 text-xs outline-none w-full" style={selSt} />
          <button onClick={add} disabled={busy === "add"} className="text-xs font-bold px-2.5 py-1 rounded-lg active:scale-95 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>{busy === "add" ? "…" : "Add"}</button>
        </div>
      )}
      {(o.loads || []).length === 0 && !adding && (
        <div className="text-white/30 text-xs py-0.5" style={{ fontFamily: C.body }}>No loads yet — tap “Add load” as each truck is batched.</div>
      )}
      {err && <div className="text-[11px] mt-1" style={{ color: "#ff8a85", fontFamily: C.body }}>{err}</div>}
    </div>
  );
}

function OrderRow({ o, trucks, onStatus, onAssign, onCancel, onEdited, onCreated, onArchived, onDriver, compact }) {
  // `compact` (Upcoming column): a leaner card for future orders — keep Status,
  // Truck, Edit and Cancel; drop the Driver picker, "Order again" and "Ticket
  // details" (all day-of tasks) to cut the clutter.
  const canFinance = useContext(FinanceContext);   // workers don't see COD/payment bits
  const drivers = useContext(DriversContext);
  const clash = o.clash && o.clash.length ? o.clash : null;   // shares a date+time with another order
  const pct = Math.round((o.progress || 0) * 100);
  // Staff controls drive the backend, which can reject a move (e.g. setting a
  // load-carrying stage with no truck → 409). Track per-row busy/error so one
  // row's failed change doesn't block the others or the live polling.
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [showEdit, setShowEdit] = useState(false);   // staff "Edit order" modal
  const [showReorder, setShowReorder] = useState(false);   // "Order again" — new order pre-filled from this one
  const [showBatch, setShowBatch] = useState(false);       // "Ticket details" — full batch-ticket form panel
  const [showSigned, setShowSigned] = useState(false);     // signed delivery ticket (proof of delivery)
  const [expanded, setExpanded] = useState(false);   // compact (Upcoming) rows: collapsed to just client + yardage; "Manage" reveals the controls

  // The selects are *controlled* by o.status / o.truck (server truth). On a
  // rejected change the parent state never updates, so the select snaps back to
  // its previous value on its own — we just surface why.
  const run = async (fn, value) => {
    setBusy(true); setErr("");
    try { await fn(o.ref, value); }
    catch (e) { setErr(e.message || "Change rejected"); }
    finally { setBusy(false); }
  };

  const cancel = async () => {
    if (!window.confirm(`Cancel order ${o.ref} for ${o.customer}? This removes it from the board.`)) return;
    setBusy(true); setErr("");
    try { await onCancel(o.ref); }   // parent drops the row on success
    catch (e) { setErr(e.message || "Could not cancel"); setBusy(false); }
  };

  // Batch ticket (PDF) upload — allowed on any single delivery, at any stage.
  // Pours don't use an order-level ticket: each load carries its own (see
  // LoadsPanel), so one paper ticket per truck-load.
  const fileRef = useRef(null);
  const batchable = !o.is_pour;
  // Legacy order: a pour (every order is one now) with no loads but an order-level
  // ticket uploaded before load-tracking. Surface it so staff can still open it —
  // but don't offer order-level upload on pours (new tickets go on each load).
  const showLegacyTicket = o.is_pour && (o.loads || []).length === 0 && o.has_batch_ticket;
  const onPickTicket = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";   // let them re-pick the same file later
    if (!file) return;
    setBusy(true); setErr("");
    try { onEdited && onEdited(await uploadBatchTicket(o.ref, file)); }
    catch (ex) { setErr(ex.message || "Upload failed"); }
    finally { setBusy(false); }
  };

  return (
    <div data-order={o.ref} className="rounded-xl p-3 mb-2" style={{ background: clash ? "rgba(245,165,36,0.10)" : (o.status === "requested" ? ORANGE + "1f" : NAVY), border: `1px solid ${clash ? WARN : (o.status === "requested" ? ORANGE : "rgba(255,255,255,0.06)")}`, borderLeft: clash ? `4px solid ${WARN}` : (o.status === "requested" ? `4px solid ${ORANGE}` : (o.prepay_required ? "3px solid #6aa9ff" : undefined)) }}>
      {clash && (
        <div className="mb-2.5 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5" style={{ background: "rgba(245,165,36,0.14)", border: `1px solid ${WARN}` }}>
          <AlertTriangle size={13} color={WARN} className="mt-0.5 shrink-0" />
          <span className="text-[11px] font-semibold" style={{ color: WARN, fontFamily: C.body }}>
            Double-booked — same slot ({fmtClock(o.time)}) as {clash.map((c) => `${c.ref} (${c.customer})`).join(", ")}. Call or reschedule.
          </span>
        </div>
      )}
      {o.arrival_pending && (
        <div className="mb-2.5 rounded-lg px-2.5 py-2" style={{ background: GREEN + "1a", border: `1px solid ${GREEN}` }}>
          <div className="flex items-start gap-1.5">
            <MapPin size={13} color={GREEN} className="mt-0.5 shrink-0" />
            <span className="text-[11px] font-semibold" style={{ color: GREEN, fontFamily: C.body }}>
              {o.truck} looks parked at the job site — mark it On site?
            </span>
          </div>
          <button onClick={() => run(onStatus, "onsite")} disabled={busy} className="w-full mt-1.5 rounded-lg py-1.5 text-xs font-bold active:scale-95 disabled:opacity-50" style={{ background: GREEN, color: NAVY_DEEP, fontFamily: C.body }}>
            {busy ? "…" : "Confirm On site"}
          </button>
        </div>
      )}
      {compact ? (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-white text-base font-bold leading-tight whitespace-nowrap" style={{ fontFamily: C.cond }}>{fmtClock(o.time) || "No time set"}</span>
              {o.status === "requested" && <StatusPill status={o.status} />}
            </div>
            <div style={{ fontFamily: C.cond }} className="text-white text-lg font-bold leading-tight break-words">{o.customer}</div>
            <div className="text-white/50 text-xs truncate" style={{ fontFamily: C.body }} title={[o.project || o.site, o.mix].filter(Boolean).join(" · ")}>{[o.mix, o.project || o.site].filter(Boolean).join(" · ")}</div>
            <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-0.5 text-[11px] font-semibold flex items-center gap-0.5 active:scale-95" style={{ color: ORANGE, fontFamily: C.body }}>
              {expanded ? "Hide details" : "Manage"} <ChevronRight size={11} style={{ transform: expanded ? "rotate(90deg)" : "none", transition: "transform .15s" }} />
            </button>
          </div>
          <div style={{ color: ORANGE, fontFamily: C.cond }} className="text-2xl font-bold leading-none shrink-0">{o.qty}<span className="text-white/40 text-sm font-semibold ml-0.5">yd</span></div>
        </div>
      ) : (
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span style={{ color: ORANGE, fontFamily: C.cond }} className="text-sm font-bold tracking-wider">{o.ref}</span>
            {canFinance && o.prepay_required && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: o.prepaid ? GREEN + "22" : "#6aa9ff22", color: o.prepaid ? GREEN : "#6aa9ff", fontFamily: C.body }}>{o.prepaid ? "COD · PAID" : "COD · UNPAID"}</span>}
            {o.has_signature && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full flex items-center gap-1" style={{ background: GREEN + "22", color: GREEN, fontFamily: C.body }}><CheckCircle2 size={10} /> SIGNED</span>}
            <span className="text-white/30 text-xs">·</span>
            <span className="text-white/60 text-xs flex items-center gap-1"><Clock size={12} /> {o.when === localToday() ? null : formatOrderDate(o.when)}{o.time && <span className="text-white text-base font-bold leading-none" style={{ fontFamily: C.cond }}>{fmtClock(o.time)}</span>}</span>
            {(o.status === "scheduled" || o.status === "requested") && o.when === localToday() && (() => {
              const due = minsUntilDue(o);
              if (due == null) return null;
              const c = due < -LATE_AFTER_MIN ? "#ef5350" : due <= 60 ? "#ffb74d" : "#7c8794";
              return <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-full whitespace-nowrap" style={{ background: c + "22", color: c, fontFamily: C.body }}>{due > 0 ? `in ${spanLabel(due)}` : due >= -LATE_AFTER_MIN ? "due now" : `${spanLabel(-due)} late`}</span>;
            })()}
            {o.truck && o.truck !== "—" && (<><span className="text-white/30 text-xs">·</span><span className="text-white/60 text-xs flex items-center gap-1"><Truck size={12} /> {o.truck}</span></>)}
            {o.driver && o.driver !== "—" && (<><span className="text-white/30 text-xs">·</span><span className="text-white/60 text-xs flex items-center gap-1"><User size={12} /> {o.driver}</span></>)}
          </div>
          {compact ? (
            <>
              <div style={{ fontFamily: C.cond }} className="text-white text-base font-bold leading-tight mt-0.5 truncate">{o.customer}</div>
              <div className="text-white/55 text-xs truncate">{[o.project || o.site, o.mix].filter(Boolean).join(" · ")}</div>
            </>
          ) : (
            <>
              <div style={{ fontFamily: C.cond }} className="text-white text-base font-semibold leading-tight mt-0.5 truncate">{o.project || o.site}</div>
              {o.project && <div className="text-white/45 text-xs truncate flex items-center gap-1"><MapPin size={12} /> {o.site}</div>}
              <div className="text-white/50 text-sm truncate">{o.customer} · {o.mix}</div>
            </>
          )}
          {orderExtras(o) && <div className="text-white/40 text-xs mt-0.5 truncate">{orderExtras(o)}</div>}
          {o.use_for && <div className="text-white/40 text-xs mt-0.5 truncate">For: {o.use_for}</div>}
          {o.notes && <div className="text-xs mt-0.5 flex items-center gap-1" style={{ color: "#6aa9ff" }}><FileText size={11} /> {o.notes}</div>}
        </div>
        <div className="text-right shrink-0">
          {o.is_pour ? (
            // Pour: requested (ordered) vs actual (yards loaded so far / delivered).
            <div className="leading-none">
              <div className="flex items-baseline justify-end gap-1">
                <span className="text-white/40 text-[9px] uppercase tracking-wide" style={{ fontFamily: C.body }}>Req</span>
                <span style={{ color: "rgba(255,255,255,0.85)", fontFamily: C.cond }} className="text-base font-bold">{o.qty}</span>
              </div>
              <div className="flex items-baseline justify-end gap-1 mt-0.5">
                <span className="text-white/40 text-[9px] uppercase tracking-wide" style={{ fontFamily: C.body }}>Actual</span>
                <span style={{ color: ORANGE, fontFamily: C.cond }} className="text-xl font-bold">{fmtYards(o.yards_loaded || 0)}</span>
              </div>
            </div>
          ) : (
            <div style={{ color: ORANGE, fontFamily: C.cond }} className="text-xl font-bold leading-none">{o.qty}</div>
          )}
          <div className="mt-1"><StatusPill status={o.status} /></div>
        </div>
      </div>
      )}
      {(!compact || expanded) && (
      <>
      {/* progress bar — only meaningful once a truck is rolling */}
      {(o.status === "enroute" || o.status === "batched" || o.status === "onsite") && (
        <div className="mt-2">
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.1)" }}>
            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: o.status === "onsite" ? GREEN : ORANGE }} />
          </div>
          <div className="text-white/35 text-[11px] mt-1" style={{ fontFamily: C.body }}>{o.status === "onsite" ? "On site" : `${pct}% to site`}</div>
        </div>
      )}

      {/* time on site (single delivery) — live while on site, total once it leaves */}
      {!o.is_pour && o.onsite_at && (
        <div className="mt-2"><OnSiteTime onsiteAt={o.onsite_at} departedAt={o.departed_at} /></div>
      )}

      {/* staff controls — a pour shows its loads; a single delivery shows one set */}
      {o.is_pour ? (
        <LoadsPanel o={o} trucks={trucks} onEdited={onEdited} />
      ) : (
      <>
      <div className={`mt-2 pt-2 grid ${onDriver && !compact ? "grid-cols-3" : "grid-cols-2"} gap-1.5`} style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        <label className="flex flex-col gap-0.5">
          <span className="text-white/40 text-[10px] uppercase tracking-wide" style={{ fontFamily: C.body }}>Status</span>
          <select
            value={o.status} disabled={busy}
            onChange={(e) => run(onStatus, e.target.value)}
            className="rounded-lg px-2 py-1 text-sm outline-none disabled:opacity-50 cursor-pointer"
            style={{ background: NAVY_DEEP, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}
          >
            {ORDER_STATUSES.filter((s) => s !== "ongoing").map((s) => <option key={s} value={s}>{STATUS_META[s]?.label || s}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-0.5">
          <span className="text-white/40 text-[10px] uppercase tracking-wide" style={{ fontFamily: C.body }}>Truck</span>
          <select
            value={o.truck} disabled={busy}
            onChange={(e) => run(onAssign, e.target.value)}
            className="rounded-lg px-2 py-1 text-sm outline-none disabled:opacity-50 cursor-pointer"
            style={{ background: NAVY_DEEP, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}
          >
            <option value="—">Unassigned</option>
            {mixerTrucks(trucks).map((t) => <option key={t.label} value={t.label}>{t.label}</option>)}
          </select>
        </label>
        {onDriver && !compact && (
          <label className="flex flex-col gap-0.5">
            <span className="text-white/40 text-[10px] uppercase tracking-wide" style={{ fontFamily: C.body }}>Driver</span>
            <select
              value={o.driver || "—"} disabled={busy}
              onChange={(e) => run(onDriver, e.target.value)}
              className="rounded-lg px-2 py-1 text-sm outline-none disabled:opacity-50 cursor-pointer"
              style={{ background: NAVY_DEEP, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}
            >
              <option value="—">Unassigned</option>
              {drivers.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
        )}
      </div>
      {!compact && (
        <button
          onClick={async () => { setBusy(true); setErr(""); try { onEdited && onEdited(await addLoad(o.ref, { truck: o.truck && o.truck !== "—" ? o.truck : null })); } catch (e) { setErr(e.message); } finally { setBusy(false); } }}
          disabled={busy}
          title="Track this delivery as loads — splits it into per-truck loads with their own GPS, status and batch ticket"
          className="mt-1.5 flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform disabled:opacity-50"
          style={{ color: ORANGE, background: ORANGE + "1a", border: `1px solid ${ORANGE}55`, fontFamily: C.body }}
        >
          {busy ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Start loading (split into loads)
        </button>
      )}
      </>
      )}
      {canFinance && o.prepay_required && <CodControls o={o} />}
      {(batchable || showLegacyTicket) && (
        <div className="mt-2 flex items-center gap-2 flex-wrap">
          <input ref={fileRef} type="file" accept="application/pdf,.pdf,image/*,.jpg,.jpeg,.png,.heic" onChange={onPickTicket} className="hidden" />
          {o.has_batch_ticket ? (
            <>
              <button onClick={() => openBatchTicket(o.ref).catch((e) => setErr(e.message))} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform" style={{ color: GREEN, background: GREEN + "1a", border: `1px solid ${GREEN}55`, fontFamily: C.body }}>
                <FileText size={12} /> Batch ticket
              </button>
              {o.has_original && (
                <button onClick={() => openBatchTicket(o.ref, "original").catch((e) => setErr(e.message))} title="Open the original scan/photo you uploaded" className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform" style={{ color: "rgba(255,255,255,0.65)", background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }}>
                  <FileText size={12} /> Original
                </button>
              )}
              {o.has_print_ticket && (
                <button onClick={() => openBatchTicket(o.ref, "print").catch((e) => setErr(e.message))} title="Open the printer-friendly (light) version" className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform" style={{ color: ORANGE, background: ORANGE + "1a", border: `1px solid ${ORANGE}55`, fontFamily: C.body }}>
                  <Printer size={12} /> Print
                </button>
              )}
              {/* The scan is saved and viewable straight away; the branded ticket is
                  still rendering in the background and swaps in on the next poll. */}
              {o.batch_status === "branding" && (
                <span title="Saved — converting to the branded Aussieblock ticket" className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg" style={{ color: ORANGE, background: ORANGE + "1a", border: `1px solid ${ORANGE}55`, fontFamily: C.body }}>
                  <Loader2 size={12} className="animate-spin" /> Converting…
                </span>
              )}
              <button onClick={() => fileRef.current?.click()} disabled={busy} className="text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: "rgba(255,255,255,0.6)", background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }}>
                {busy ? <Loader2 size={12} className="animate-spin" /> : "Replace"}
              </button>
              <button onClick={async () => { if (!window.confirm(`Remove the batch ticket for ${o.ref}?`)) return; setBusy(true); setErr(""); try { onEdited && onEdited(await deleteBatchTicket(o.ref)); } catch (ex) { setErr(ex.message); } finally { setBusy(false); } }} disabled={busy} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: "#ff8a85", background: "rgba(239,83,80,0.1)", fontFamily: C.body }}>
                <Trash2 size={12} /> Remove
              </button>
            </>
          ) : (
            <button onClick={() => fileRef.current?.click()} disabled={busy} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: "#fff", background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.18)", fontFamily: C.body }}>
              {busy ? <><Loader2 size={12} className="animate-spin" /> Converting…</> : <><Plus size={12} /> Add batch ticket (PDF or photo)</>}
            </button>
          )}
        </div>
      )}
      {err && (
        <div className="mt-2 rounded-lg px-2.5 py-1.5 text-xs" style={{ background: "rgba(239,83,80,0.12)", border: "1px solid rgba(239,83,80,0.4)", color: "#ff8a85", fontFamily: C.body }}>
          {err}
        </div>
      )}
      <div className="mt-2 flex justify-end gap-2 flex-wrap">
        {o.has_signature && (
          <button onClick={() => setShowSigned(true)} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform" style={{ color: GREEN, background: GREEN + "1a", border: `1px solid ${GREEN}55`, fontFamily: C.body }}>
            <CheckCircle2 size={12} /> Signed ticket
          </button>
        )}
        {onArchived && o.status === "complete" && (
          <button onClick={async () => { setBusy(true); setErr(""); try { onArchived(await setOrderArchived(o.ref, !o.archived)); } catch (e) { setErr(e.message); } finally { setBusy(false); } }} disabled={busy} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: "rgba(255,255,255,0.7)", background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }}>
            <Inbox size={12} /> {o.archived ? "Unarchive" : "Archive"}
          </button>
        )}
        {!compact && (
          <button onClick={() => setShowReorder(true)} disabled={busy} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: NAVY_DEEP, background: ORANGE, fontFamily: C.body }}>
            <Plus size={12} /> Order again
          </button>
        )}
        {!compact && (
          <button onClick={() => setShowBatch((v) => !v)} disabled={busy} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: showBatch ? NAVY_DEEP : "#fff", background: showBatch ? GREEN : NAVY_DEEP, border: showBatch ? "none" : "1px solid rgba(255,255,255,0.18)", fontFamily: C.body }}>
            <ClipboardList size={12} /> Ticket details
          </button>
        )}
        <button onClick={() => setShowEdit(true)} disabled={busy} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: "#fff", background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.18)", fontFamily: C.body }}>
          <FileText size={12} /> Edit
        </button>
        <button onClick={cancel} disabled={busy} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95 transition-transform disabled:opacity-50" style={{ color: "#ff8a85", background: "rgba(239,83,80,0.1)", fontFamily: C.body }}>
          <X size={12} /> Cancel
        </button>
      </div>
      </>
      )}
      {showBatch && <BatchTicketForm o={o} onEdited={onEdited} />}
      {showSigned && <DeliveryTicketModal order={o} onClose={() => setShowSigned(false)} />}
      {showEdit && (
        <EditOrderModal
          order={{ ...o, id: o.ref }}
          allowBackdate   // staff (dispatch board) may correct a wrong date to a past day
          isStaff
          onClose={() => setShowEdit(false)}
          onSaved={(u) => { setShowEdit(false); onEdited && onEdited(u); }}
        />
      )}
      {showReorder && (
        <NewOrderModal
          trucks={trucks}
          initial={o}
          onClose={() => setShowReorder(false)}
          onCreated={(no) => { setShowReorder(false); onCreated && onCreated(no); }}
        />
      )}
    </div>
  );
}

// ── Simple dispatch board pieces ─────────────────────────────────────
// The trucks on an order: its loads, or the order itself when it isn't split.
function orderTrucks(o) {
  if ((o.loads || []).length) return o.loads;
  if (!o.truck || o.truck === "—") return [];
  return [{ seq: null, truck: o.truck, driver: o.driver, qty: o.qty, status: o.status, onsite_at: o.onsite_at, departed_at: o.departed_at, has_batch_ticket: o.has_batch_ticket, has_signature: o.has_signature, progress: o.progress, driver_phone: o.driver_phone, truck_position: o.truck_position }];
}
const LOADED_STATUS = ["batched", "enroute", "onsite", "pouring", "washout", "returning", "complete"];
const ticketsMissing = (o) => orderTrucks(o).filter((l) => LOADED_STATUS.includes(l.status) && !l.has_batch_ticket).length;

// One truck's time on site. Green inside the free time, red once standby can be
// charged (minutes over), gray for customers who don't pay standby.
function SiteClock({ load, freeMin, exempt }) {
  if (!load.onsite_at) return null;
  const mins = onsiteMinutes(load.onsite_at, load.departed_at), live = !load.departed_at;
  const over = freeMin != null && !exempt ? mins - freeMin : 0;
  const c = over > 0 ? "#ff7b72" : live ? GREEN : "#9aa5b1";
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold rounded-md px-2 py-0.5 sm:whitespace-nowrap" style={{ background: c + "1f", color: c, fontFamily: C.body }}
      title={`${load.truck}: ${live ? "on site now" : "total time on site"}${freeMin != null ? exempt ? " · no standby charge for this customer" : ` · ${spanLabel(freeMin)} free` : ""}`}>
      <Clock size={13} className="shrink-0" />{shortTruck(load.truck)} {live ? "" : "was "}on site {spanLabel(mins)}{over > 0 ? ` · ${spanLabel(over)} to charge` : ""}
    </span>
  );
}

// One order on the board. Tap the line for everything; the Ticket button is its own tap.
function BoardRow({ o, tone, note, onOpen, onTicket, freeMin, exempt, dim }) {
  const clocks = orderTrucks(o).filter((l) => l.onsite_at && (!l.departed_at || (freeMin != null && !exempt && onsiteMinutes(l.onsite_at, l.departed_at) > freeMin)));
  const loadingNow = orderTrucks(o).filter((l) => isLoadingNow(o, l));
  const missing = ticketsMissing(o), done = parseFloat(o.yards_loaded) || 0;
  return (
    <div className="flex items-stretch mb-1.5" style={{ background: tone ? tone + "1f" : NAVY, borderLeft: `5px solid ${tone || "#3a4757"}`, opacity: dim ? 0.75 : 1 }}>
      <button onClick={() => onOpen(o.ref)} className="flex-1 min-w-0 text-left px-3 py-2 active:opacity-70">
        <div className="flex items-baseline gap-3">
          <span className="text-white text-lg font-bold whitespace-nowrap shrink-0 sm:w-[4.9em]" style={{ fontFamily: C.cond }}>{fmtClock(o.time) || "No time"}</span>
          <span className="text-white text-lg font-semibold truncate flex-1 min-w-0" style={{ fontFamily: C.cond }}>{o.customer}</span>
          <span className="text-white text-lg font-bold whitespace-nowrap shrink-0" style={{ fontFamily: C.cond }}>{o.status === "scheduled" || o.status === "requested" ? "" : <>{fmtYards(done)}<span className="text-white/50"> / </span></>}{fmtYards(parseYards(o.qty))} <span className="text-white/50 text-sm font-semibold">yd</span></span>
        </div>
        <div className="flex items-baseline gap-3 mt-0.5">
          <span className="text-sm truncate flex-1 min-w-0" style={{ color: "rgba(255,255,255,0.6)", fontFamily: C.body }}>{[o.mix, o.project || o.site].filter(Boolean).join(" · ")}</span>
          <span className="text-sm font-bold whitespace-nowrap shrink-0" style={{ color: tone || "rgba(255,255,255,0.6)", fontFamily: C.body }}>{note}</span>
        </div>
        {clocks.length + loadingNow.length > 0 && <div className="flex flex-wrap gap-1.5 mt-1.5">
          {loadingNow.map((l) => <span key={`load-${l.seq ?? "o"}`} className="inline-flex items-center gap-1.5 text-sm font-semibold rounded-md px-2 py-0.5 whitespace-nowrap" style={{ background: "#fac77526", color: "#fac775", fontFamily: C.body }}><Truck size={13} className="shrink-0" />{shortTruck(l.truck)} loading{parseYards(String(l.qty ?? "")) ? ` ${fmtYards(parseYards(String(l.qty)))} yd` : ""}</span>)}
          {clocks.map((l) => <SiteClock key={l.seq ?? "o"} load={l} freeMin={freeMin} exempt={exempt} />)}</div>}
      </button>
      {onTicket && (
        <button onClick={() => onTicket(o.ref)} className="shrink-0 w-[4.6em] sm:w-[5.6em] flex flex-col items-center justify-center gap-0.5 text-sm font-bold active:scale-95 transition-transform" style={{ borderLeft: "1px solid rgba(255,255,255,0.1)", color: missing ? "#ffb74d" : "rgba(255,255,255,0.7)", fontFamily: C.body }} title={missing ? `${missing} load${missing > 1 ? "s" : ""} still need a batch ticket` : "Batch tickets"}>
          <UploadCloud size={18} />{missing ? `${missing} ticket${missing > 1 ? "s" : ""}` : "Ticket"}
        </button>
      )}
    </div>
  );
}

// Batch tickets for one order: a big button per truck that takes a photo or PDF.
// A truck that isn't on the order yet can be added here with its ticket.
function ConfirmOrderButton({ onConfirm }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const go = async () => { setBusy(true); setErr(""); try { await onConfirm(); } catch (e) { setErr(e.message || "Couldn't confirm"); } finally { setBusy(false); } };
  return (
    <div className="mb-2">
      <button onClick={go} disabled={busy} className="w-full rounded-xl py-3 text-base font-bold flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50" style={{ background: "#6aa9ff", color: NAVY_DEEP, fontFamily: C.body }}>{busy ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={17} />} Confirm this order</button>
      {err && <div className="text-sm mt-1" style={{ color: "#ff8a85", fontFamily: C.body }}>{err}</div>}
    </div>
  );
}
function TicketModal({ o, trucks, onEdited, onClose }) {
  const fileRef = useRef(null), target = useRef(null);
  const [busy, setBusy] = useState(null), [err, setErr] = useState("");
  const [adding, setAdding] = useState((o.loads || []).length === 0 && o.is_pour);
  const [truck, setTruck] = useState("—"), [qty, setQty] = useState("10");
  const rows = orderTrucks(o).filter((l) => l.seq != null || !o.is_pour);
  const pick = (t) => { target.current = t; setErr(""); fileRef.current?.click(); };
  const onFile = async (e) => {
    const file = e.target.files?.[0], t = target.current; e.target.value = "";
    if (!file || !t) return;
    setBusy(t.key); setErr("");
    try {
      let seq = t.seq;
      if (t.key === "new") {
        const before = new Set((o.loads || []).map((l) => l.seq));
        const updated = await addLoad(o.ref, { truck, driver: null, qty: qty.trim() });
        onEdited(updated);
        seq = (updated.loads || []).find((l) => !before.has(l.seq))?.seq;
        if (seq == null) throw new Error("The load was added, but I couldn't match the ticket to it. Pick it from the list and try again.");
        setAdding(false); setTruck("—"); setQty("10");
      }
      onEdited(seq == null ? await uploadBatchTicket(o.ref, file) : await uploadLoadBatchTicket(o.ref, seq, file));
    } catch (ex) { setErr(ex.message || "Upload failed"); }
    finally { setBusy(null); }
  };
  const inSt = { background: NAVY_DEEP, color: "#fff", border: "1px solid rgba(255,255,255,0.18)", fontFamily: C.body };
  const ready = truck !== "—" && Number(qty) > 0;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={busy ? undefined : onClose}>
      <div className="w-full max-w-lg max-h-[92vh] rounded-2xl overflow-hidden flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }} onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-3 flex items-center justify-between gap-3 shrink-0" style={{ background: ORANGE, color: NAVY_DEEP }}>
          <div className="min-w-0"><div className="text-lg font-bold truncate" style={{ fontFamily: C.cond }}>Batch tickets · {o.customer}</div><div className="text-xs font-semibold opacity-75">{o.ref} · {[formatOrderDate(o.when), fmtClock(o.time)].filter(Boolean).join(" ")}</div></div>
          <button onClick={onClose} disabled={!!busy} aria-label="Close" className="p-1.5 rounded-full shrink-0" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="p-4 overflow-y-auto">
          <input ref={fileRef} type="file" accept="application/pdf,.pdf,image/*,.jpg,.jpeg,.png,.heic" onChange={onFile} className="hidden" />
          {rows.map((l) => {
            const key = l.seq ?? "order", up = busy === key;
            return (
              <div key={key} className="flex items-center gap-3 py-2.5" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
                <div className="flex-1 min-w-0">
                  <div className="text-white text-base font-bold" style={{ fontFamily: C.cond }}>{l.truck && l.truck !== "—" ? l.truck : "No truck yet"}</div>
                  <div className="text-white/55 text-xs">{l.seq != null ? `Load ${l.seq} · ` : ""}{fmtYards(parseYards(String(l.qty ?? "")))} yd · {STATUS_META[l.status]?.label || l.status}</div>
                </div>
                {l.has_batch_ticket && <button onClick={() => (l.seq == null ? openBatchTicket(o.ref) : openLoadBatchTicket(o.ref, l.seq)).catch((e) => setErr(e.message))} className="flex items-center gap-1.5 text-sm font-bold px-3 py-2.5 rounded-lg active:scale-95" style={{ color: GREEN, background: GREEN + "1a", border: `1px solid ${GREEN}55` }}><CheckCircle2 size={15} /> View</button>}
                <button onClick={() => { if (!l.has_batch_ticket || window.confirm(`${l.truck} already has a batch ticket. Replace it with a new one?`)) pick({ key, seq: l.seq }); }} disabled={!!busy} className="flex items-center gap-1.5 text-sm font-bold px-3.5 py-2.5 rounded-lg active:scale-95 disabled:opacity-50" style={l.has_batch_ticket ? { color: "rgba(255,255,255,0.7)", background: NAVY, border: "1px solid rgba(255,255,255,0.15)" } : { background: ORANGE, color: NAVY_DEEP }}>
                  {up ? <><Loader2 size={15} className="animate-spin" /> Saving…</> : l.has_batch_ticket ? "Replace" : <><Camera size={15} /> Add ticket</>}
                </button>
              </div>
            );
          })}
          {o.is_pour && (adding ? (
            <div className="mt-3 rounded-xl p-3" style={{ background: NAVY }}>
              <div className="text-white text-sm font-bold mb-2">{rows.length ? "Another truck" : "Which truck is this ticket for?"}</div>
              <div className="flex gap-2">
                <label className="flex-1 min-w-0 text-xs text-white/55">Truck
                  <select value={truck} onChange={(e) => setTruck(e.target.value)} className="mt-1 w-full rounded-lg px-2.5 py-2.5 text-sm outline-none" style={inSt}><option value="—">Pick a truck</option>{mixerTrucks(trucks).map((t) => <option key={t.label} value={t.label}>{t.label}</option>)}</select>
                </label>
                <label className="w-24 text-xs text-white/55">Yards
                  <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded-lg px-2.5 py-2.5 text-sm outline-none" style={inSt} />
                </label>
              </div>
              <button onClick={() => (ready ? pick({ key: "new" }) : setErr(truck === "—" ? "Pick the truck first." : "Enter the yards on the ticket."))} disabled={!!busy} className="w-full mt-3 flex items-center justify-center gap-1.5 text-sm font-bold py-3 rounded-lg active:scale-95 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy === "new" ? <><Loader2 size={15} className="animate-spin" /> Saving…</> : <><Camera size={15} /> Add truck and ticket</>}</button>
            </div>
          ) : (
            <button onClick={() => setAdding(true)} className="w-full mt-3 flex items-center justify-center gap-1.5 text-sm font-bold py-2.5 rounded-lg active:scale-95" style={{ color: ORANGE, border: `1px solid ${ORANGE}66` }}><Plus size={15} /> Another truck</button>
          ))}
          {err && <div className="mt-3 rounded-lg px-3 py-2 text-sm" style={{ background: "rgba(239,83,80,0.12)", border: "1px solid rgba(239,83,80,0.4)", color: "#ff8a85" }}>{err}</div>}
        </div>
      </div>
    </div>
  );
}

// Header status pill. Pulses green while data is actually flowing; if the last
// refresh failed (backend unreachable) it goes gray + "OFFLINE" so you can tell.
function LivePill({ live = true }) {
  const color = live ? GREEN : "#7c8794";
  return (
    <span className="flex items-center gap-1.5 text-[10px] font-bold px-2 py-1 rounded-full" style={{ background: NAVY_DEEP, color, fontFamily: C.body }}>
      <span className="relative flex h-2 w-2">
        {live && <span className="absolute inline-flex h-full w-full rounded-full opacity-70 animate-ping" style={{ background: GREEN }} />}
        <span className="relative inline-flex rounded-full h-2 w-2" style={{ background: color }} />
      </span>
      {live ? "LIVE" : "OFFLINE"}
    </span>
  );
}

function StatTile({ icon: Icon, label, value, accent }) {
  return (
    <div className="rounded-2xl p-4 flex items-center gap-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.06)" }}>
      <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: accent + "22" }}>
        <Icon size={20} color={accent} />
      </div>
      <div className="min-w-0">
        <div style={{ color: "#fff", fontFamily: C.cond }} className="text-2xl font-bold leading-none">{value}</div>
        <div className="text-white/45 text-xs uppercase tracking-wide mt-1" style={{ fontFamily: C.body }}>{label}</div>
      </div>
    </div>
  );
}

// `fill` makes the panel fill its column height with an internally scrolling
// body — used by the single-screen dispatch dashboard so the page never scrolls.
function Panel({ title, icon: Icon, count, children, fill = false }) {
  return (
    <div className={"rounded-2xl p-4 min-w-0" + (fill ? " flex flex-col min-h-0 h-full" : "")} style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.06)" }}>
      {title && (
        <div className="flex items-center gap-2 mb-3 shrink-0">
          <Icon size={16} color={ORANGE} />
          <h2 style={{ fontFamily: C.cond }} className="text-white text-lg font-bold">{title}</h2>
          {count != null && <span className="text-white/40 text-sm" style={{ fontFamily: C.body }}>({count})</span>}
        </div>
      )}
      {fill ? <div className="overflow-y-auto min-h-0 flex-1 -mr-1 pr-1">{children}</div> : children}
    </div>
  );
}

// Turn a free-form contact string into a textable number, or null if it has no
// usable phone (e.g. it's an email). US-centric: 10 digits -> +1, 11 with a
// leading 1 -> +1.
function toSmsNumber(contact) {
  const d = (contact || "").replace(/\D/g, "");
  if (d.length === 10) return "+1" + d;
  if (d.length === 11 && d[0] === "1") return "+" + d;
  if (d.length >= 7) return "+" + d;
  return null;
}

// Desktop texting helper: copy the invite to the clipboard and open Google
// Messages for web (paired to the dispatch phone) in a new tab — staff paste it
// into a new text, sent from the dispatch number. Google's web app can't be
// pre-filled with a recipient/body, so copy + open is the best we can do.
function copyAndOpenMessages(text) {
  try { navigator.clipboard?.writeText(text); } catch { /* ignore */ }
  window.open("https://messages.google.com/web", "_blank", "noopener");
}

// Add a customer who isn't in QuickBooks yet. Used in the New order window and the
// Customers panel. onAdded(customer, message) gets the new (or already existing) one.
function NewCustomerForm({ initialName = "", onAdded, onCancel }) {
  const canFinance = useContext(FinanceContext);   // only the office can write to QuickBooks
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [toQb, setToQb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const save = async () => {
    setBusy(true); setErr("");
    try {
      const c = await createCustomer({ name: name.trim(), phone: phone.trim(), email: email.trim(), addToQuickbooks: canFinance && toQb });
      const text = c.existed ? `${c.name} is already a customer.`
        : c.quickbooks === "created" ? `${c.name} added here and in QuickBooks.`
        : c.quickbooks === "linked" ? `${c.name} was already in QuickBooks. Added and linked.`
        : c.warning ? `${c.name} added here, but not in QuickBooks: ${c.warning}`
        : `${c.name} added. Not in QuickBooks yet.`;
      onAdded(c, { ok: !c.warning, text });
    } catch (e) { setErr(e.message); setBusy(false); }
  };

  const inCls = "w-full rounded-lg px-3 py-2 mb-2 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  return (
    <div className="rounded-xl p-3 mb-3" style={{ background: NAVY, border: `1px solid ${ORANGE}` }}>
      <div className="text-white text-sm font-semibold mb-2" style={{ fontFamily: C.cond }}>New customer</div>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer or company name" aria-label="Customer name" autoComplete="off" autoFocus className={inCls} style={inSt} />
      <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" placeholder="Phone (optional)" aria-label="Phone" autoComplete="off" className={inCls} style={inSt} />
      <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="Email (optional)" aria-label="Email" autoComplete="off" className={inCls} style={inSt} />
      {canFinance && (
        <button type="button" role="checkbox" aria-checked={toQb} onClick={() => setToQb(!toQb)} className="w-full flex items-center gap-2 py-1.5 mb-2 text-sm text-white text-left" style={{ fontFamily: C.body }}>
          {toQb ? <CheckCircle2 size={16} color={ORANGE} /> : <Circle size={16} className="text-white/30" />} Also add to QuickBooks
        </button>
      )}
      {err && <div className="rounded-lg px-3 py-2 mb-2 text-xs" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85", fontFamily: C.body }}>{err}</div>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className="flex-1 rounded-lg py-2 text-sm font-semibold disabled:opacity-50" style={{ background: NAVY_DEEP, color: "rgba(255,255,255,0.7)", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}>Cancel</button>
        <button type="button" onClick={save} disabled={busy || !name.trim()} className="flex-1 rounded-lg py-2 flex items-center justify-center gap-2 text-sm font-bold active:scale-[0.98] disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Add customer
        </button>
      </div>
    </div>
  );
}

// Staff tool: create or reset the login a customer uses to see their own orders
// & billing, then text them an invite. Lives in the dispatch board's right column.
function CustomerLogins({ orders = [], trucks = [], onReordered }) {
  const [customers, setCustomers] = useState([]);
  const [filter, setFilter] = useState("");
  const [sel, setSel] = useState(null);        // selected customer id
  const [reorder, setReorder] = useState(null);   // a past order to "Order again" for this customer
  const [emailVal, setEmailVal] = useState("");
  const [phoneVal, setPhoneVal] = useState("");   // pre-filled from the customer's QuickBooks phone, used for the invite text
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);        // { ok, text }
  const [invite, setInvite] = useState(null);  // { id, name, phone, sms, text } after create
  const [copied, setCopied] = useState(false);
  const [smsAuto, setSmsAuto] = useState(false);   // app can send texts itself (Twilio)
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [codOnly, setCodOnly] = useState(false);   // filter list to COD customers
  const [adding, setAdding] = useState(false);     // "New customer" form open

  const [syncing, setSyncing] = useState(false);
  const [acct, setAcct] = useState(null);          // selected customer's billing (invoices + balance)
  const [acctBusy, setAcctBusy] = useState(false);
  const [payBusy, setPayBusy] = useState("");      // invoice number being toggled
  const [priceInput, setPriceInput] = useState(""); // selected customer's flat $/yd set price
  const load = async () => {
    try { setCustomers(await getCustomers()); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  const loadAcct = async (id) => {
    setAcctBusy(true);
    try { setAcct(await getBilling(id)); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setAcctBusy(false); }
  };
  // Mark an invoice paid (or undo) so it drops out of the customer's owed balance.
  const togglePaid = async (inv) => {
    setPayBusy(inv.id);
    try {
      if (inv.manually_paid) await unmarkInvoicePaid(inv.id);
      else await markInvoicePaid(inv.id);
      await loadAcct(sel);
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setPayBusy(""); }
  };
  const syncNow = async () => {
    setSyncing(true);
    try { await syncBilling(); await load(); setMsg({ ok: true, text: "Synced with QuickBooks." }); }
    catch (e) { setMsg({ ok: false, text: "Sync failed: " + e.message }); }
    finally { setSyncing(false); }
  };
  useEffect(() => { load(); getSmsEnabled().then((r) => setSmsAuto(!!r.enabled)).catch(() => {}); }, []);

  const sendText = async () => {
    setSending(true);
    try {
      const r = await textInvite(invite.id, invite.text);
      setSent(true);
      setMsg({ ok: true, text: `Text sent to ${r.customer} (${r.to}).` });
    } catch (e) {
      setMsg({ ok: false, text: `Couldn't send: ${e.message}` });
    } finally {
      setSending(false);
    }
  };

  const pick = (c) => {
    setSel(c.id);
    setEmailVal(c.login_email || (c.email || "").split(",")[0].trim() || "");   // pre-fill with the QuickBooks email (first if several) when no login yet
    setPhoneVal(c.contact || "");   // pre-fill the phone from QuickBooks, like the email
    setPw("");
    setMsg(null);
    setInvite(null);
    setCopied(false);
    setSent(false);
    setPriceInput(c.set_price != null ? String(c.set_price) : "");
    setAcct(null); loadAcct(c.id);   // pull this customer's invoices for the billing panel
  };

  // Save (or clear) the selected customer's flat $/yd price.
  const savePrice = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await setCustomerPrice(sel, priceInput.trim() === "" ? null : Number(priceInput));
      await load();
      setMsg({ ok: true, text: r.set_price ? `Set price $${Number(r.set_price).toFixed(2)}/yd for ${r.customer}.` : `Cleared set price for ${r.customer}.` });
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };

  const submit = async () => {
    const cust = customers.find((c) => c.id === sel);
    const password = pw;
    setBusy(true); setMsg(null);
    try {
      const r = await setCustomerLogin(sel, emailVal.trim(), password, phoneVal.trim());
      const appUrl = window.location.origin;
      const text = `Hi ${cust.name} — Aussieblock has an app for ordering and tracking your concrete deliveries, and paying invoices online. You can place orders, track the trucks live, and view your account. Open ${appUrl} and sign in — email: ${r.email}, password: ${password}. Call or text us at ${DISPATCH_PHONE}. Add it to your phone's home screen (quick steps): ${appUrl}/add-to-home-screen.pdf`;
      const invitePhone = phoneVal.trim() || cust.contact;
      setInvite({ id: cust.id, name: cust.name, phone: invitePhone, sms: toSmsNumber(invitePhone), text });
      setSent(false);
      setMsg({ ok: true, text: `Login ${r.action} for ${cust.name}. Send the invite below 👇` });
      setPw("");
      await load();   // refresh the "has login" badges
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Remove the login for ${selCust.name}? They won't be able to sign in until you create a new one.`)) return;
    setBusy(true); setMsg(null);
    try {
      await removeCustomerLogin(sel);
      setMsg({ ok: true, text: `Login removed for ${selCust.name}.` });
      setEmailVal(""); setPhoneVal(""); setPw("");
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const toggleCod = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await setCustomerCod(sel, !selCust.cod);
      await load();
      setMsg({ ok: true, text: `COD ${r.cod ? "ON" : "off"} for ${r.customer}.` });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const runAging = async () => {
    if (!window.confirm("Flag every customer with an unpaid balance 30+ days old as COD?")) return;
    setBusy(true); setMsg(null);
    try {
      const r = await codFromAging(30);
      await load();
      setMsg({ ok: true, text: r.newly_flagged.length ? `Flagged ${r.newly_flagged.length} new COD customer(s) (30+ day balances).` : "No new customers to flag — all 30+ day balances are already COD." });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const f = filter.trim().toLowerCase();
  const codCount = customers.filter((c) => c.cod).length;
  const shown = customers
    .filter((c) => (f ? c.name.toLowerCase().includes(f) : true))
    .filter((c) => (codOnly ? c.cod : true))
    .sort((a, b) => a.name.localeCompare(b.name));
  const selCust = customers.find((c) => c.id === sel);
  // The selected customer's completed orders (most recent first), for reordering.
  // Staff history/reorder tool — show ALL of this customer's completed orders,
  // including archived ones (archiving only declutters the board + customer app).
  const selPast = selCust
    ? orders.filter((o) => o.status === "complete" && o.customer === selCust.name).slice().sort((a, b) => String(b.when).localeCompare(String(a.when)))
    : [];

  return (
    <Panel title="Customers" icon={KeyRound} count={`${codCount} COD`}>
      {/* search */}
      <div className="flex items-center gap-2 rounded-xl px-3 py-2 mb-2" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
        <Search size={14} className="text-white/40" />
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search customers…"
          className="bg-transparent outline-none text-sm text-white w-full placeholder:text-white/30"
          style={{ fontFamily: C.body }}
        />
      </div>
      {adding ? (
        <NewCustomerForm
          initialName={shown.length === 0 ? filter.trim() : ""}
          onCancel={() => setAdding(false)}
          onAdded={async (c, m) => { setAdding(false); setFilter(c.name); setCodOnly(false); await load(); pick(c); setMsg(m); }}
        />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="w-full flex items-center justify-center gap-2 rounded-xl py-2 mb-2 text-sm font-semibold active:scale-[0.99]" style={{ background: NAVY, color: ORANGE, border: `1px solid ${ORANGE}55`, fontFamily: C.body }}>
          <Plus size={14} /> New customer
        </button>
      )}
      {/* Sync with QuickBooks on demand (billing also auto-syncs when opened) */}
      <button onClick={syncNow} disabled={syncing} className="w-full flex items-center justify-center gap-2 rounded-xl py-2 mb-2 text-sm font-semibold active:scale-[0.99] transition-transform disabled:opacity-60" style={{ background: NAVY, color: ORANGE, border: `1px solid ${ORANGE}55`, fontFamily: C.body }}>
        <RefreshCw size={14} className={syncing ? "animate-spin" : ""} /> {syncing ? "Syncing with QuickBooks…" : "Sync QuickBooks now"}
      </button>
      {/* COD filter */}
      <div className="flex items-center gap-2 mb-2">
        <button onClick={() => setCodOnly(false)} className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ background: codOnly ? NAVY : "#6aa9ff22", color: codOnly ? "rgba(255,255,255,0.5)" : "#6aa9ff", border: `1px solid ${codOnly ? "rgba(255,255,255,0.12)" : "#6aa9ff"}`, fontFamily: C.body }}>All</button>
        <button onClick={() => setCodOnly(true)} className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ background: codOnly ? "#6aa9ff22" : NAVY, color: codOnly ? "#6aa9ff" : "rgba(255,255,255,0.5)", border: `1px solid ${codOnly ? "#6aa9ff" : "rgba(255,255,255,0.12)"}`, fontFamily: C.body }}>COD only ({codCount})</button>
        <button onClick={runAging} disabled={busy} className="ml-auto text-xs font-semibold px-2.5 py-1 rounded-full active:scale-95 disabled:opacity-50" style={{ background: "#6aa9ff22", color: "#6aa9ff", border: "1px solid #6aa9ff", fontFamily: C.body }}>Auto-COD 30+ day balances</button>
      </div>

      {/* customer list */}
      <div className="max-h-[55vh] overflow-y-auto pr-1 -mr-1">
        {shown.length === 0 ? (
          <div className="text-white/40 text-sm py-6 text-center" style={{ fontFamily: C.body }}>No customers match.</div>
        ) : shown.map((c) => (
          <button
            key={c.id}
            onClick={() => pick(c)}
            className="w-full text-left rounded-lg px-3 py-2 mb-1 flex items-center justify-between active:scale-[0.99] transition-transform"
            style={{ background: sel === c.id ? ORANGE + "22" : (c.cod ? "#6aa9ff14" : NAVY), border: `1px solid ${sel === c.id ? ORANGE : (c.cod ? "#6aa9ff55" : "rgba(255,255,255,0.06)")}` }}
          >
            <span className="text-white text-sm truncate" style={{ fontFamily: C.body }}>{c.name}</span>
            <span className="flex items-center gap-1 shrink-0">
              {c.cod && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: "#6aa9ff22", color: "#6aa9ff" }}>COD</span>}
              {c.login_email
                ? <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full inline-flex items-center gap-1" style={{ background: GREEN + "22", color: GREEN }}><CheckCircle2 size={10} /> Login</span>
                : <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full" style={{ background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.4)" }}>No login</span>}
            </span>
          </button>
        ))}
      </div>

      {/* create / reset form */}
      {selCust && (
        <div className="rounded-xl p-3 mt-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>
          <div className="text-white text-sm font-semibold mb-2" style={{ fontFamily: C.cond }}>
            {selCust.login_email ? "Reset login for " : "Create login for "}{selCust.name}
          </div>
          <button onClick={toggleCod} disabled={busy} className="w-full mb-2 rounded-lg py-2 flex items-center justify-center gap-2 text-sm font-semibold active:scale-[0.98] disabled:opacity-50" style={{ background: selCust.cod ? "#6aa9ff22" : NAVY_DEEP, border: `1px solid ${selCust.cod ? "#6aa9ff" : "rgba(255,255,255,0.12)"}`, color: selCust.cod ? "#6aa9ff" : "#fff", fontFamily: C.body }}>
            {selCust.cod ? <CheckCircle2 size={15} /> : <Circle size={15} className="text-white/30" />} COD — pay before delivery
          </button>
          {/* flat $/yd set price for this customer (all mixes) */}
          <div className="flex items-center gap-2 mb-2">
            <span className="text-white/50 text-xs shrink-0" style={{ fontFamily: C.body }}>Set price</span>
            <span className="text-white/40 text-sm">$</span>
            <input value={priceInput} onChange={(e) => setPriceInput(e.target.value)} type="number" inputMode="decimal" step="0.01" placeholder="sheet rate" className="w-24 rounded-lg px-2 py-1.5 text-sm text-white outline-none placeholder:text-white/30" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />
            <span className="text-white/40 text-xs">/yd</span>
            <button onClick={savePrice} disabled={busy} className="ml-auto rounded-lg px-3 py-1.5 text-xs font-bold active:scale-95 disabled:opacity-50 flex items-center gap-1" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save</button>
          </div>
          <p className="text-white/30 text-[10px] mb-2" style={{ fontFamily: C.body }}>Flat $/yd for all this customer's mixes (overrides the sheet rate). Leave blank + Save to clear. Per-mix prices: Price sheet → Customer overrides.</p>
          <input
            value={emailVal}
            onChange={(e) => setEmailVal(e.target.value)}
            placeholder="customer email"
            autoComplete="off"
            className="w-full rounded-lg px-3 py-2 mb-2 text-sm text-white outline-none placeholder:text-white/30"
            style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}
          />
          <input
            value={phoneVal}
            onChange={(e) => setPhoneVal(e.target.value)}
            placeholder="customer phone (for the invite text)"
            autoComplete="off"
            className="w-full rounded-lg px-3 py-2 mb-2 text-sm text-white outline-none placeholder:text-white/30"
            style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}
          />
          <input
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="password (min 6 characters)"
            autoComplete="new-password"
            className="w-full rounded-lg px-3 py-2 mb-2 text-sm text-white outline-none placeholder:text-white/30"
            style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}
          />
          <button
            onClick={submit}
            disabled={busy || !emailVal.trim() || pw.length < 6}
            className="w-full rounded-lg py-2 flex items-center justify-center gap-2 text-sm font-bold active:scale-[0.98] transition-transform disabled:opacity-50"
            style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
            {selCust.login_email ? "Reset password" : "Create login"}
          </button>
          {selCust.login_email && (
            <button
              onClick={remove}
              disabled={busy}
              className="w-full mt-2 rounded-lg py-2 text-xs font-semibold active:scale-[0.98] transition-transform disabled:opacity-50"
              style={{ background: "transparent", color: "#ff8a85", border: "1px solid rgba(239,83,80,0.4)", fontFamily: C.body }}
            >
              Remove login
            </button>
          )}
        </div>
      )}

      {/* selected customer's billing — invoices + mark-paid (app-only override) */}
      {selCust && (
        <div className="rounded-xl p-3 mt-2" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>
          <div className="flex items-center justify-between mb-2">
            <div className="text-white text-sm font-semibold" style={{ fontFamily: C.cond }}>Billing — {selCust.name}</div>
            {acct && (
              <div className="text-right">
                <div className="text-white/40 text-[10px] uppercase tracking-wide">Owed</div>
                <div className="text-white text-sm font-bold leading-none" style={{ fontFamily: C.cond, color: (acct.balance || 0) > 0 ? "#fff" : GREEN }}>{usd(acct.balance)}</div>
              </div>
            )}
          </div>
          {acctBusy && !acct ? (
            <div className="text-white/40 text-xs py-2 flex items-center gap-2" style={{ fontFamily: C.body }}><Loader2 size={13} className="animate-spin" /> Loading invoices…</div>
          ) : !acct || (acct.invoices || []).length === 0 ? (
            <div className="text-white/35 text-xs py-1" style={{ fontFamily: C.body }}>No invoices on file.</div>
          ) : (
            <>
              {acct.invoices.map((inv) => {
                const paid = inv.status === "paid";
                const busyRow = payBusy === inv.id;
                return (
                  <div key={inv.id} className="flex items-center justify-between gap-2 py-1.5" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
                    <div className="min-w-0">
                      <div className="text-white text-xs font-semibold truncate" style={{ fontFamily: C.body }}>{inv.id} · {usd(inv.amount)}</div>
                      <div className="text-white/40 text-[11px] truncate">{inv.date || ""}{inv.order ? ` · ${inv.order}` : ""} · <span style={{ color: inv.manually_paid ? GREEN : (inv.status === "overdue" ? "#ff8a85" : "rgba(255,255,255,0.5)") }}>{inv.manually_paid ? "paid (manual)" : inv.status}</span></div>
                    </div>
                    {paid ? (
                      inv.manually_paid ? (
                        <button onClick={() => togglePaid(inv)} disabled={busyRow} className="shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold active:scale-95 disabled:opacity-50" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.6)", fontFamily: C.body }}>{busyRow ? "…" : "Undo"}</button>
                      ) : (
                        <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: GREEN + "22", color: GREEN }}>PAID</span>
                      )
                    ) : (
                      <button onClick={() => togglePaid(inv)} disabled={busyRow} className="shrink-0 rounded-md px-2 py-1 text-[11px] font-bold active:scale-95 disabled:opacity-50 flex items-center gap-1" style={{ background: GREEN + "22", color: GREEN, border: `1px solid ${GREEN}55`, fontFamily: C.body }}>{busyRow ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />} Mark paid</button>
                    )}
                  </div>
                );
              })}
              <div className="text-white/30 text-[10px] mt-1.5" style={{ fontFamily: C.body }}>Marking paid here only clears it in the app — record the real payment in QuickBooks too.</div>
            </>
          )}
        </div>
      )}

      {/* selected customer's past orders → one-tap reorder */}
      {selCust && (
        <div className="rounded-xl p-3 mt-2" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>
          <div className="text-white text-sm font-semibold mb-2" style={{ fontFamily: C.cond }}>Past orders — {selCust.name}</div>
          {selPast.length === 0 ? (
            <div className="text-white/35 text-xs py-1" style={{ fontFamily: C.body }}>No completed orders yet.</div>
          ) : selPast.map((o) => (
            <div key={o.ref} className="flex items-stretch gap-2 mb-1.5">
              <div className="flex-1 min-w-0 rounded-lg px-3 py-2" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.06)" }}>
                <div className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{o.project || o.site}</div>
                <div className="text-white/45 text-xs truncate" style={{ fontFamily: C.body }}>{formatOrderDate(o.when)} · {o.mix} · {o.qty}</div>
              </div>
              <button onClick={() => setReorder(o)} title="Order this again" className="shrink-0 rounded-lg px-3 flex items-center gap-1 text-xs font-bold active:scale-95 transition-transform" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}><Plus size={13} /> Again</button>
            </div>
          ))}
        </div>
      )}

      {reorder && (
        <NewOrderModal
          trucks={trucks}
          initial={reorder}
          onClose={() => setReorder(null)}
          onCreated={(no) => { setReorder(null); setMsg({ ok: true, text: `New order ${no.ref} created for ${no.customer}.` }); onReordered && onReordered(no); }}
        />
      )}

      {msg && (
        <div className="rounded-lg px-3 py-2 mt-2 text-xs" style={{ background: msg.ok ? GREEN + "1a" : "rgba(239,83,80,0.12)", color: msg.ok ? GREEN : "#ff8a85", fontFamily: C.body }}>
          {msg.text}
        </div>
      )}

      {invite && (
        <div className="rounded-xl p-3 mt-2" style={{ background: NAVY, border: `1px solid ${ORANGE}` }}>
          <div className="text-white text-sm font-semibold" style={{ fontFamily: C.cond }}>Send the invite to {invite.name}</div>
          <div className="text-white/45 text-xs mb-2" style={{ fontFamily: C.body }}>Phone on file: {invite.phone || "none"}</div>
          <div className="flex gap-2">
            {smsAuto ? (
              // App sends it itself (Twilio configured).
              invite.sms ? (
                <button onClick={sendText} disabled={sending || sent} className="flex-1 rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm font-bold active:scale-[0.98] transition-transform disabled:opacity-60" style={{ background: GREEN, color: NAVY_DEEP, fontFamily: C.body }}>
                  {sending ? <Loader2 size={14} className="animate-spin" /> : sent ? <CheckCircle2 size={14} /> : <Send size={14} />} {sent ? "Sent" : sending ? "Sending…" : "Send text"}
                </button>
              ) : (
                <div className="flex-1 rounded-lg py-2 text-center text-xs text-white/40" style={{ fontFamily: C.body }}>No phone on file</div>
              )
            ) : !IS_MOBILE ? (
              // Desktop/laptop: copy the message + open Google Messages for web.
              <button onClick={() => { copyAndOpenMessages(invite.text); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="flex-1 rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm font-bold active:scale-[0.98] transition-transform" style={{ background: GREEN, color: NAVY_DEEP, fontFamily: C.body }}>
                <Send size={14} /> Copy & open Messages
              </button>
            ) : invite.sms ? (
              // Phone: open the messaging app pre-filled.
              <a href={`sms:${invite.sms}?body=${encodeURIComponent(invite.text)}`} className="flex-1 rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm font-bold active:scale-[0.98] transition-transform" style={{ background: GREEN, color: NAVY_DEEP, fontFamily: C.body }}>
                <Send size={14} /> Text invite
              </a>
            ) : (
              <div className="flex-1 rounded-lg py-2 text-center text-xs text-white/40" style={{ fontFamily: C.body }}>No phone on file</div>
            )}
            <button onClick={() => { navigator.clipboard?.writeText(invite.text); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="flex-1 rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm font-semibold active:scale-[0.98] transition-transform" style={{ background: NAVY_DEEP, color: "#fff", border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }}>
              {copied ? <CheckCircle2 size={14} color={GREEN} /> : <Download size={14} />} {copied ? "Copied" : "Copy text"}
            </button>
          </div>
          <div className="text-white/35 text-[11px] mt-2" style={{ fontFamily: C.body }}>{smsAuto ? "\"Send text\" texts the customer automatically from your business number." : !IS_MOBILE ? "Copies the message and opens Google Messages (paired to your dispatch phone) — paste it into a new text. Sent from your dispatch number." : "\"Text invite\" opens your phone's messaging app with the message ready — just hit send."}</div>
        </div>
      )}
    </Panel>
  );
}

// Staff modal: add/remove the trucks in the fleet. The GPS device id is optional
// (fill it in later, paired with a One Step GPS API key, to enable live tracking).
// Purple "AGGREGATE" tag on a rock/sand hauler wherever trucks are listed, so
// nobody mistakes it for a mixer.
function AggregateBadge() {
  return <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full shrink-0" style={{ background: "#c77dff22", color: "#c77dff", fontFamily: C.body }}>Aggregate</span>;
}

function ManageTrucksModal({ onClose, onChanged }) {
  const [trucks, setTrucks] = useState([]);
  const [label, setLabel] = useState("");
  const [device, setDevice] = useState("");
  const [fuelVehicle, setFuelVehicle] = useState("");
  const [notes, setNotes] = useState("");
  const [kind, setKind] = useState("mixer");   // "mixer" (ready-mix) or "aggregate" (rock/sand hauler)
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [odo, setOdo] = useState("");   // "dash odometer now" — sets the GPS odometer baseline for the truck being edited
  const [devices, setDevices] = useState(null);   // One Step GPS units, to pick from (null = not loaded / unavailable)

  const load = async () => {
    try { setTrucks(await getTrucks()); } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  useEffect(() => { load(); getGpsDevices().then((r) => setDevices(r.devices || [])).catch(() => setDevices(null)); }, []);
  const deviceName = (id) => { const d = (devices || []).find((x) => x.id === id); return d ? (d.name || d.id) : id; };

  const saveOdo = async (lbl) => {
    const n = Number(odo);
    if (!(n > 0)) { setMsg({ ok: false, text: "Type the mileage off the dash first." }); return; }
    setBusy(true); setMsg(null);
    try {
      const r = await setTruckOdometer(lbl, n);
      setMsg({ ok: true, text: `${lbl} odometer set to ${Number(r.gps_odometer).toLocaleString()} — GPS miles count up from here.` });
      setOdo("");
      await load(); onChanged && onChanged();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };

  const add = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await addTruck(label.trim(), device.trim(), notes.trim(), fuelVehicle.trim(), kind);
      setMsg({ ok: true, text: `Truck ${r.action}: ${r.label}${r.kind === "aggregate" ? " (aggregate hauler)" : ""}` });
      setLabel(""); setDevice(""); setFuelVehicle(""); setNotes(""); setKind("mixer");
      await load(); onChanged && onChanged();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };

  const remove = async (lbl) => {
    if (!window.confirm(`Remove ${lbl}? It will be taken off any orders it's on.`)) return;
    setBusy(true); setMsg(null);
    try { await deleteTruck(lbl); await load(); onChanged && onChanged(); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };

  const inCls = "w-full rounded-lg px-3 py-2 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  const existing = trucks.find((t) => t.label.trim().toLowerCase() === label.trim().toLowerCase());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><Truck size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Manage trucks</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
          {/* current fleet */}
          <div className="text-white/50 text-xs uppercase tracking-wide mb-2">Your fleet ({trucks.length}) — tap a truck to edit</div>
          {trucks.length === 0 ? (
            <div className="text-white/40 text-sm py-4 text-center mb-3" style={{ background: NAVY, borderRadius: 12 }}>No trucks yet — add your first below.</div>
          ) : (
            <div className="mb-4">
              {trucks.map((t) => (
                <div key={t.label} className="flex items-center justify-between rounded-lg px-3 py-2 mb-1.5" style={{ background: NAVY, border: `1px solid ${existing && existing.label === t.label ? ORANGE : "rgba(255,255,255,0.06)"}` }}>
                  <button onClick={() => { setLabel(t.label); setDevice(t.device || ""); setFuelVehicle(t.fuel_vehicle || ""); setNotes(t.notes || ""); setKind(t.kind || "mixer"); }} className="min-w-0 flex-1 text-left">
                    <div className="text-white text-sm font-semibold truncate flex items-center gap-1.5" style={{ fontFamily: C.cond }}>{t.label}{!isMixer(t) && <AggregateBadge />}</div>
                    <div className="text-white/40 text-xs truncate">{t.device ? `GPS: ${deviceName(t.device)}` : "No GPS device"}{t.fuel_vehicle ? ` · Fuel: ${t.fuel_vehicle}` : ""}{t.gps_odometer != null ? ` · Odometer ${Math.round(t.gps_odometer).toLocaleString()}` : (t.device ? " · Odometer not set" : "")}</div>
                    {t.notes && <div className="text-white/55 text-xs truncate mt-0.5 flex items-center gap-1"><FileText size={11} /> {t.notes}</div>}
                  </button>
                  <button onClick={() => remove(t.label)} disabled={busy} title="Remove truck" className="p-1.5 rounded-lg shrink-0 ml-2 active:scale-90 disabled:opacity-50" style={{ background: "rgba(239,83,80,0.12)" }}>
                    <Trash2 size={15} color="#ff8a85" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* add / edit form */}
          <div className="rounded-xl p-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>
            <div className="text-white text-sm font-semibold mb-2" style={{ fontFamily: C.cond }}>{existing ? `Edit ${existing.label}` : "Add a truck"}</div>
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Truck name (e.g. RTS 4554)" className={inCls + " mb-2"} style={inSt} />
            {devices && devices.length > 0 ? (
              <select value={device} onChange={(e) => setDevice(e.target.value)} className={inCls + " mb-2"} style={inSt}>
                <option value="">No GPS unit</option>
                {device && !devices.some((d) => d.id === device) && <option value={device}>{device} (current)</option>}
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>{d.name || d.id}{d.truck && d.truck !== label.trim() ? ` — on ${d.truck}` : ""}</option>
                ))}
              </select>
            ) : (
              <input value={device} onChange={(e) => setDevice(e.target.value)} placeholder="GPS device ID (optional)" className={inCls + " mb-2"} style={inSt} />
            )}
            <input value={fuelVehicle} onChange={(e) => setFuelVehicle(e.target.value)} placeholder="Fuel meter truck # (optional)" className={inCls + " mb-2"} style={inSt} />
            <div className="flex gap-1.5 mb-2">
              {[["mixer", "Ready-mix truck"], ["aggregate", "Aggregate hauler"]].map(([k, lab]) => (
                <button key={k} type="button" onClick={() => setKind(k)} className="flex-1 rounded-lg py-1.5 text-xs font-bold active:scale-95" style={{ background: kind === k ? ORANGE : NAVY_DEEP, color: kind === k ? NAVY_DEEP : "rgba(255,255,255,0.6)", border: `1px solid ${kind === k ? ORANGE : "rgba(255,255,255,0.12)"}`, fontFamily: C.body }}>{lab}</button>
              ))}
            </div>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Notes (driver, capacity, maintenance…)" className={inCls + " mb-1 resize-none"} style={inSt} />
            {existing && (
              <div className="rounded-lg p-2.5 mb-2" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.10)" }}>
                <div className="text-white/70 text-xs font-semibold mb-1" style={{ fontFamily: C.cond }}>
                  Odometer {existing.gps_odometer != null ? <span className="text-white/45 font-normal">— app reads <span className="text-white/80">{Math.round(existing.gps_odometer).toLocaleString()}</span> mi{existing.odo_baseline_at ? ` (set ${timeAgo(existing.odo_baseline_at)}, +${Math.round(existing.gps_miles || 0).toLocaleString()} GPS mi since)` : ""}</span> : <span className="text-white/45 font-normal">— not set yet</span>}
                </div>
                <div className="flex gap-1.5">
                  <input value={odo} onChange={(e) => setOdo(e.target.value)} type="number" inputMode="numeric" placeholder="Dash odometer right now" className={inCls} style={inSt} />
                  <button type="button" onClick={() => saveOdo(existing.label)} disabled={busy || !odo} className="rounded-lg px-3 text-xs font-bold shrink-0 active:scale-95 disabled:opacity-50" style={{ background: "rgba(255,255,255,0.10)", color: "#cfe0ff", border: "1px solid rgba(255,255,255,0.15)" }}>Set</button>
                </div>
                <p className="text-white/35 text-[11px] mt-1">Type what the dash shows today. From then on the app adds up GPS miles so a driver's fuel-fill mileage is pre-filled and checked. Re-set it any time it drifts.</p>
              </div>
            )}
            <p className="text-white/35 text-xs mb-2">Tap a truck above to edit it. Pick the truck's GPS unit from One Step to track it on the board (a unit named with the truck's number links itself). Fuel fills match this truck by its name/number automatically — set a fuel meter # only if the meter reports a different number. An <b>aggregate hauler</b> (rock/sand only) stays on the fleet list and map but is never offered on a concrete order.</p>
            <button onClick={add} disabled={busy || !label.trim()} className="w-full rounded-lg py-2 flex items-center justify-center gap-2 text-sm font-bold active:scale-[0.98] transition-transform disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} {existing ? "Update truck" : "Add truck"}
            </button>
          </div>

          {msg && (
            <div className="rounded-lg px-3 py-2 mt-3 text-xs" style={{ background: msg.ok ? GREEN + "1a" : "rgba(239,83,80,0.12)", color: msg.ok ? GREEN : "#ff8a85" }}>{msg.text}</div>
          )}
        </div>
      </div>
    </div>
  );
}

// Staff modal: fuel usage per truck, pulled from FluidSecure. Tap a truck to see
// its individual fills. Vehicle numbers with no truck mapped show under "Unmatched"
// — map that number on the truck (Manage trucks) to pull those fills in.
function FuelModal({ onClose }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [openLabel, setOpenLabel] = useState(null);   // truck (or "__unmatched__") whose fills are expanded
  const [fills, setFills] = useState(null);           // fills for the expanded truck
  const [loadingFills, setLoadingFills] = useState(false);
  const [editId, setEditId] = useState(null);         // fill being edited inline
  const [editForm, setEditForm] = useState({ truck_label: "", gallons: "", odometer: "" });
  const [busy, setBusy] = useState(false);            // an edit/delete is in flight
  const [addOpen, setAddOpen] = useState(false);      // "add fuel fill" form open
  const [addForm, setAddForm] = useState({ truck_label: "", gallons: "", odometer: "", occurred_at: "" });

  const load = async () => {
    try { setData(await getFuel()); setErr(""); } catch (e) { setErr(e.message); }
  };

  useEffect(() => { load(); }, []);

  // After an edit/delete, refresh the summary and re-pull the open truck's fills.
  const refresh = async () => {
    await load();
    if (openLabel && openLabel !== "__unmatched__") {
      try { setFills((await getTruckFuel(openLabel)).fills); } catch { /* keep prior */ }
    }
  };

  const toggle = async (label) => {
    setEditId(null);
    if (openLabel === label) { setOpenLabel(null); setFills(null); return; }
    setOpenLabel(label); setFills(null);
    if (label === "__unmatched__") return;            // unmatched fills come from data, no fetch
    setLoadingFills(true);
    try { setFills((await getTruckFuel(label)).fills); }
    catch (e) { setErr(e.message); }
    finally { setLoadingFills(false); }
  };

  const startEdit = (fill, currentLabel) => {
    setEditId(fill.id);
    setEditForm({ truck_label: currentLabel || "", gallons: fill.gallons != null ? String(fill.gallons) : "", odometer: fill.odometer != null ? String(fill.odometer) : "" });
  };

  const saveEdit = async (fill) => {
    setBusy(true);
    try {
      const body = { truck_label: editForm.truck_label };   // "" = move to Unmatched
      if (editForm.gallons !== "" && Number(editForm.gallons) >= 0) body.gallons = Number(editForm.gallons);
      if (editForm.odometer !== "" && Number(editForm.odometer) > 0) body.odometer = Number(editForm.odometer);
      await editFuelFill(fill.id, body);
      setEditId(null);
      await refresh();
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  const doDelete = async (fill) => {
    if (!window.confirm(`Delete this fuel fill — ${(fill.gallons || 0).toLocaleString(undefined, { maximumFractionDigits: 1 })} gal${fill.when ? ` on ${formatOrderDate(fill.when)}` : ""}?\n\nThis can't be undone.`)) return;
    setBusy(true);
    try { await deleteFuelFill(fill.id); setEditId(null); await refresh(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  const submitAdd = async () => {
    const lbl = addForm.truck_label.trim();
    const gal = Number(addForm.gallons);
    if (!lbl) { setErr("Pick a truck for the fill."); return; }
    if (!(gal > 0)) { setErr("Enter the gallons."); return; }
    setBusy(true); setErr("");
    try {
      await addFuelFill({
        truck_label: lbl, gallons: gal,
        odometer: addForm.odometer.trim() ? Number(addForm.odometer) : null,
        occurred_at: addForm.occurred_at || null,
      });
      setAddForm({ truck_label: "", gallons: "", odometer: "", occurred_at: "" });
      setAddOpen(false);
      await refresh();
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  // From the "Flagged mileage" list: open that truck's fills with the bad entry
  // already in edit mode, odometer pre-filled with the GPS reading (or the typed
  // one if there's no GPS) so fixing it is one tap on Save.
  const openFlagged = async (fl) => {
    setErr("");
    if (!fl.truck) { if (openLabel !== "__unmatched__") await toggle("__unmatched__"); return; }
    setOpenLabel(fl.truck); setFills(null); setLoadingFills(true);
    try {
      setFills((await getTruckFuel(fl.truck)).fills);
      setEditId(fl.id);
      setEditForm({ truck_label: fl.truck, gallons: fl.gallons != null ? String(fl.gallons) : "", odometer: fl.odometer_gps != null ? String(Math.round(fl.odometer_gps)) : (fl.odometer != null ? String(fl.odometer) : "") });
    } catch (e) { setErr(e.message); }
    finally { setLoadingFills(false); }
  };

  const totalGal = data ? data.trucks.reduce((a, t) => a + (t.gallons || 0), 0) : 0;
  const flagged = (data && data.flagged) || [];
  const card = { background: NAVY, border: "1px solid rgba(255,255,255,0.06)" };
  const truckLabels = data ? data.trucks.map((t) => t.label) : [];

  // Miles driven between consecutive fills, from the odometer the driver enters at
  // the pump. Only counted when both readings exist and the gap is believable —
  // a driver typing another truck's mileage would otherwise read as thousands of
  // miles on one tank. Returns {fillId -> miles|null}.
  // The GPS odometer snapshot is preferred over the typed one when a fill has it.
  const fillOdo = (f) => (f.odometer_gps != null ? f.odometer_gps : f.odometer);
  const milesBetweenFills = (list) => {
    const asc = [...list].sort((a, b) => String(a.when || "").localeCompare(String(b.when || "")));
    const out = new Map();
    let prevOdo = null;
    for (const f of asc) {
      let mi = null;
      const odo = fillOdo(f);
      if (odo != null && prevOdo != null) {
        const d = odo - prevOdo;
        if (d > 0 && d < 3000) mi = d;
      }
      // A reading that doesn't follow on from the last good one (typo, or another
      // truck's mileage) is skipped, so the next real reading still gets its miles.
      if (odo != null && (prevOdo == null || mi != null)) prevOdo = odo;
      out.set(f.id, mi);
    }
    return out;
  };
  const FLAG_TEXT = { out_of_sequence: "out of order with the fills around it", jump: "implausibly far past the previous fill", off_gps: "doesn't match the GPS odometer" };
  const num = (v, d = 0) => (v == null ? "—" : Number(v).toLocaleString(undefined, { maximumFractionDigits: d }));

  // The full fill history for one truck (or the Unmatched bucket) as a table:
  // when, who, odometer, miles since the prior fill, gallons, MPG, plus edit /
  // delete. `currentLabel` is the truck the fills sit on now ("" when Unmatched).
  const renderFills = (list, currentLabel) => {
    const miles = milesBetweenFills(list);
    const totGal = list.reduce((a, f) => a + (f.gallons || 0), 0);
    const totMi = list.reduce((a, f) => a + (miles.get(f.id) || 0), 0);
    const galOnMi = list.reduce((a, f) => a + (miles.get(f.id) != null ? (f.gallons || 0) : 0), 0);
    const selSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", fontFamily: C.body };
    const th = "text-left text-white/40 text-[10px] uppercase tracking-wide font-semibold py-1.5 pr-3 whitespace-nowrap";
    const td = "py-1.5 pr-3 whitespace-nowrap align-middle";
    const unmatched = currentLabel === "";
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
              <th className={th}>Date</th>
              <th className={th}>Driver</th>
              {unmatched && <th className={th}>Vehicle #</th>}
              <th className={th + " text-right"}>Odometer</th>
              <th className={th + " text-right"}>Miles</th>
              <th className={th + " text-right"}>Gallons</th>
              <th className={th + " text-right"}>MPG</th>
              <th className={th}></th>
            </tr>
          </thead>
          <tbody>
            {list.map((f) => {
              const editing = editId === f.id;
              const mi = miles.get(f.id);
              const mpg = mi != null && f.gallons > 0 ? mi / f.gallons : null;
              return (
                <Fragment key={f.id}>
                  <tr style={{ borderBottom: editing ? "none" : "1px solid rgba(255,255,255,0.04)", background: editing ? "rgba(255,255,255,0.03)" : "transparent" }}>
                    <td className={td + " text-white/80"}>{f.when ? fmtDateTime(f.when) : "—"}{f.fuel_type && f.fuel_type !== "Diesel" ? <span className="text-white/40"> · {f.fuel_type}</span> : null}</td>
                    <td className={td + " text-white/70"}>{f.driver || "—"}</td>
                    {unmatched && <td className={td + " text-white/70"}>{f.vehicle_no ? `#${f.vehicle_no}` : "—"}</td>}
                    <td className={td + " text-right text-white/85"} style={{ fontVariantNumeric: "tabular-nums" }}>
                      {f.odometer_flag && <span title={`Typed mileage looks wrong: ${FLAG_TEXT[f.odometer_flag] || f.odometer_flag}`} className="inline-flex items-center mr-1 align-middle"><AlertTriangle size={12} color="#ffb74d" /></span>}
                      <span style={{ color: f.odometer_flag ? "#ffb74d" : undefined }}>{num(f.odometer)}</span>
                      {f.odometer_gps != null && <div className="text-[10px]" style={{ color: GREEN }}>GPS {num(f.odometer_gps)}</div>}
                    </td>
                    <td className={td + " text-right text-white/70"} style={{ fontVariantNumeric: "tabular-nums" }}>{num(mi)}</td>
                    <td className={td + " text-right text-white font-semibold"} style={{ fontVariantNumeric: "tabular-nums" }}>{num(f.gallons, 1)}</td>
                    <td className={td + " text-right"} style={{ fontVariantNumeric: "tabular-nums", color: mpg == null ? "rgba(255,255,255,0.35)" : mpg < 2 ? "#ffb74d" : "#7ed07e" }}>{mpg == null ? "—" : mpg.toFixed(1)}</td>
                    <td className={td + " text-right"}>
                      <span className="inline-flex items-center gap-1">
                        <button onClick={() => (editing ? setEditId(null) : startEdit(f, currentLabel))} disabled={busy} title="Edit / reassign" className="p-1 rounded active:scale-90 disabled:opacity-40" style={{ background: "rgba(255,255,255,0.06)" }}><Pencil size={12} color="#cfe0ff" /></button>
                        <button onClick={() => doDelete(f)} disabled={busy} title="Delete fill" className="p-1 rounded active:scale-90 disabled:opacity-40" style={{ background: "rgba(239,83,80,0.14)" }}><Trash2 size={12} color="#ff8a85" /></button>
                      </span>
                    </td>
                  </tr>
                  {editing && (
                    <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.04)", background: "rgba(255,255,255,0.03)" }}>
                      <td colSpan={unmatched ? 8 : 7} className="pb-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select value={editForm.truck_label} onChange={(e) => setEditForm({ ...editForm, truck_label: e.target.value })} className="rounded-md px-2 py-1 text-xs outline-none" style={selSt}>
                            <option value="">Unmatched</option>
                            {truckLabels.map((l) => <option key={l} value={l}>{l}</option>)}
                          </select>
                          <input value={editForm.gallons} onChange={(e) => setEditForm({ ...editForm, gallons: e.target.value })} type="number" inputMode="decimal" placeholder="gal" className="w-16 rounded-md px-2 py-1 text-xs outline-none" style={selSt} />
                          <input value={editForm.odometer} onChange={(e) => setEditForm({ ...editForm, odometer: e.target.value })} type="number" inputMode="numeric" placeholder="odometer" className="w-24 rounded-md px-2 py-1 text-xs outline-none" style={selSt} />
                          <button onClick={() => saveEdit(f)} disabled={busy} className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold active:scale-95 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? <Loader2 size={11} className="animate-spin" /> : <Save size={11} />} Save</button>
                          <button onClick={() => setEditId(null)} disabled={busy} className="rounded-md px-2 py-1 text-xs text-white/55 active:scale-95" style={{ background: "rgba(255,255,255,0.06)" }}>Cancel</button>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{ borderTop: "1px solid rgba(255,255,255,0.10)" }}>
              <td className={td + " text-white/50"} colSpan={unmatched ? 3 : 2}>{list.length} fill{list.length === 1 ? "" : "s"}</td>
              <td className={td}></td>
              <td className={td + " text-right text-white/70"} style={{ fontVariantNumeric: "tabular-nums" }}>{totMi > 0 ? num(totMi) : "—"}</td>
              <td className={td + " text-right text-white font-bold"} style={{ fontVariantNumeric: "tabular-nums" }}>{num(totGal, 1)}</td>
              <td className={td + " text-right text-white/70"} style={{ fontVariantNumeric: "tabular-nums" }}>{totMi > 0 && galOnMi > 0 ? (totMi / galOnMi).toFixed(1) : "—"}</td>
              <td className={td}></td>
            </tr>
          </tfoot>
        </table>
        <div className="text-white/30 text-[10px] mt-1">Miles = odometer gap from the previous fill (needs a mileage entered at both fills). MPG = those miles ÷ that fill's gallons.</div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-3xl rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><Droplets size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Fuel usage</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
          {!data && !err && <div className="text-white/50 text-sm py-6 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading fuel data…</div>}
          {err && <div className="rounded-lg px-3 py-2 text-xs" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}

          {data && (
            <>
              <div className="mb-3 flex items-end justify-between gap-2">
                <div>
                  <div className="text-white/50 text-xs uppercase tracking-wide">Total fuel — all trucks</div>
                  <div className="text-white text-2xl font-bold" style={{ fontFamily: C.cond }}>{totalGal.toLocaleString(undefined, { maximumFractionDigits: 1 })} <span className="text-white/50 text-base font-normal">gal</span>{data.fleet && data.fleet.cost > 0 && <span className="text-white/50 text-base font-normal"> · ${Number(data.fleet.cost).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>}</div>
                </div>
                <button onClick={() => { setAddOpen((v) => !v); setErr(""); }} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold active:scale-95 shrink-0" style={{ background: addOpen ? "rgba(255,255,255,0.08)" : ORANGE, color: addOpen ? "#cfe0ff" : NAVY_DEEP }}>
                  {addOpen ? <X size={13} /> : <Plus size={13} />} {addOpen ? "Cancel" : "Add fill"}
                </button>
              </div>

              {addOpen && (
                <div className="rounded-lg p-3 mb-3" style={{ background: NAVY, border: "1px solid rgba(255,170,60,0.30)" }}>
                  <div className="text-white/55 text-[11px] mb-2">Log a fill the meter didn't catch (e.g. pumped overnight). Date defaults to today.</div>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={addForm.truck_label} onChange={(e) => setAddForm({ ...addForm, truck_label: e.target.value })} className="col-span-2 rounded-md px-2 py-2 text-sm outline-none" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", fontFamily: C.body }}>
                      <option value="">Pick a truck…</option>
                      {truckLabels.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                    <input value={addForm.gallons} onChange={(e) => setAddForm({ ...addForm, gallons: e.target.value })} type="number" inputMode="decimal" placeholder="Gallons" className="rounded-md px-2 py-2 text-sm outline-none" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", fontFamily: C.body }} />
                    <input value={addForm.odometer} onChange={(e) => setAddForm({ ...addForm, odometer: e.target.value })} type="number" inputMode="numeric" placeholder="Odometer (opt.)" className="rounded-md px-2 py-2 text-sm outline-none" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", fontFamily: C.body }} />
                    <input value={addForm.occurred_at} onChange={(e) => setAddForm({ ...addForm, occurred_at: e.target.value })} type="date" className="col-span-2 rounded-md px-2 py-2 text-sm outline-none" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", fontFamily: C.body }} />
                    <button onClick={submitAdd} disabled={busy} className="col-span-2 flex items-center justify-center gap-1 rounded-md py-2 text-sm font-bold active:scale-[0.98] disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Add fuel fill</button>
                  </div>
                </div>
              )}

              {flagged.length > 0 && (
                <div className="rounded-lg overflow-hidden mb-3" style={{ background: "rgba(255,170,60,0.10)", border: "1px solid rgba(255,170,60,0.30)" }}>
                  <div className="px-3 py-2 text-xs font-semibold flex items-center gap-1.5" style={{ color: ORANGE }}><AlertTriangle size={13} /> {flagged.length} fill{flagged.length === 1 ? "" : "s"} with mileage that looks wrong — tap one to fix it</div>
                  <div className="px-2 pb-2">
                    {flagged.map((fl) => (
                      <button key={fl.id} onClick={() => openFlagged(fl)} className="w-full text-left rounded-md px-2 py-1.5 mb-1 active:scale-[0.99]" style={{ background: "rgba(0,0,0,0.20)" }}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{fl.truck || "Unmatched"} <span className="text-white/45 text-[11px] font-normal" style={{ fontFamily: C.body }}>{fl.when ? fmtDateTime(fl.when) : ""}{fl.driver ? ` · ${fl.driver}` : ""}{fl.gallons != null ? ` · ${Number(fl.gallons).toLocaleString(undefined, { maximumFractionDigits: 1 })} gal` : ""}</span></div>
                          <div className="text-[11px] shrink-0" style={{ color: "#ffb74d" }}>{FLAG_TEXT[fl.flag] || fl.flag}</div>
                        </div>
                        <div className="text-white/55 text-[11px] mt-0.5 flex flex-wrap gap-x-3">
                          <span>Typed <span className="font-semibold" style={{ color: "#ffb74d" }}>{fl.odometer != null ? Number(fl.odometer).toLocaleString() : "—"}</span></span>
                          {fl.odometer_gps != null && <span>GPS <span className="text-white/85 font-semibold">{Math.round(fl.odometer_gps).toLocaleString()}</span></span>}
                          {fl.prev_odometer != null && <span>Previous fill <span className="text-white/85">{Number(fl.prev_odometer).toLocaleString()}</span></span>}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {data.trucks.length === 0 ? (
                <div className="text-white/40 text-sm py-4 text-center mb-3" style={{ ...card, borderRadius: 12 }}>No trucks yet.</div>
              ) : (
                <div className="mb-3">
                  {data.trucks.map((t) => (
                    <div key={t.label} className="rounded-lg mb-1.5 overflow-hidden" style={card}>
                      <button onClick={() => t.fills > 0 && toggle(t.label)} className="w-full flex items-center justify-between px-3 py-2.5 text-left">
                        <div className="min-w-0">
                          <div className="text-white text-sm font-semibold truncate flex items-center gap-2" style={{ fontFamily: C.cond }}>
                            {t.label}
                            {t.fills > 0 && <span className="text-white/35 text-[10px] font-normal" style={{ fontFamily: C.body }}>{openLabel === t.label ? "hide fills" : "tap for fills"}</span>}
                          </div>
                          <div className="text-white/45 text-xs flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                            <span>{t.fills > 0 ? `${t.fills} fill${t.fills === 1 ? "" : "s"}` : "No fills yet"}{t.last_fill ? ` · last ${timeAgo(t.last_fill)}` : ""}</span>
                            {t.last_odometer != null && <span>Last fill odo <span className="text-white/75">{Number(t.last_odometer).toLocaleString()}</span></span>}
                            {t.gps_odometer != null && <span>GPS odo <span className="text-white/75">{Math.round(t.gps_odometer).toLocaleString()}</span></span>}
                            {t.yards > 0 && <span>{Number(t.yards).toLocaleString(undefined, { maximumFractionDigits: 0 })} yd delivered</span>}
                            {t.gal_per_yd != null && t.gal_per_yd > 0 && <span><span className="text-white/75">{t.gal_per_yd}</span> gal/yd</span>}
                          </div>
                        </div>
                        <div className="text-right shrink-0 ml-2">
                          <div className="text-white font-bold" style={{ fontFamily: C.cond }}>{(t.gallons || 0).toLocaleString(undefined, { maximumFractionDigits: 1 })} <span className="text-white/40 text-[11px] font-normal">gal</span></div>
                          {t.cost > 0 && <div className="text-white/50 text-[11px]">${Number(t.cost).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>}
                        </div>
                      </button>
                      {openLabel === t.label && (
                        <div className="px-3 pb-2.5 pt-0.5" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                          {loadingFills ? (
                            <div className="text-white/40 text-xs py-2 flex items-center gap-2"><Loader2 size={13} className="animate-spin" /> Loading…</div>
                          ) : !fills || fills.length === 0 ? (
                            <div className="text-white/40 text-xs py-2">No fills recorded.</div>
                          ) : (
                            renderFills(fills, t.label)
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {data.unmatched.fills > 0 && (
                <div className="rounded-lg overflow-hidden" style={{ background: "rgba(255,170,60,0.10)", border: "1px solid rgba(255,170,60,0.25)" }}>
                  <button onClick={() => toggle("__unmatched__")} className="w-full text-left px-3 py-2.5">
                    <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: ORANGE }}><AlertTriangle size={13} /> {data.unmatched.fills} fill{data.unmatched.fills === 1 ? "" : "s"} ({data.unmatched.gallons.toLocaleString(undefined, { maximumFractionDigits: 1 })} gal) not matched to a truck — tap to {openLabel === "__unmatched__" ? "hide" : "fix"}</div>
                    {data.unmatched.vehicles.length > 0 && (
                      <div className="text-white/55 text-[11px] mt-1">Vehicle #s: {data.unmatched.vehicles.join(", ")} — reassign each below, or set the number on a truck in <span className="font-semibold">Manage trucks</span>.</div>
                    )}
                  </button>
                  {openLabel === "__unmatched__" && (
                    <div className="px-3 pb-2.5 pt-0.5" style={{ borderTop: "1px solid rgba(255,170,60,0.20)" }}>
                      {(data.unmatched.list || []).length === 0 ? (
                        <div className="text-white/40 text-xs py-2">No fills.</div>
                      ) : (
                        renderFills(data.unmatched.list, "")
                      )}
                    </div>
                  )}
                </div>
              )}

              <p className="text-white/35 text-[11px] mt-3">Fuel fills arrive automatically from the on-truck meters. A fill that doesn't match a truck shows above — set that number on a truck in <span className="font-semibold">Manage trucks</span> to pull it in.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}


// Panel: water heater/chiller control. Off / Heat / Cool plus a target for
// each. The ESP32 at the unit picks changes up within about 10 seconds.
// The board tacks the unit's raw reply onto its reason ("heating | rx 21: FF 00 ...").
// Staff only need the words and whether anything looks like an alarm. The unit's
// reply is A5 .. 10 .. 73 0A followed by A0 01 <mode> 01 and then six zeros. Pentair
// doesn't publish the alarm codes, so any change from that is shown as a possible alarm
// until we've seen what the unit's screen says with it. Seen so far, in the last byte:
// 04 when the circulating pump was shut off with the unit heating (12/30/2026).
const HEATER_ALARMS = { "01 00 00 00 00 00 04": "Low water flow" };
function heaterReply(st) {
  const [words, raw = ""] = String(st.reason || "").split("|").map((x) => x.trim());
  const m = raw.match(/A5 \w\w 10 \w\w 73 0A((?: \w\w){10})/);
  const d = m ? m[1].trim().split(" ") : null;
  const alarm = !st.board_online || !st.heater_online || !d ? null : d[3] !== "01" || d.slice(4).some((b) => b !== "00");
  const code = alarm ? d.slice(3).join(" ") : "";
  return { words, alarm, name: HEATER_ALARMS[code], code };
}
const HEATER_LIMITS = { heat: [60, 106], cool: [45, 90] };
function HeaterPanel({ initial, onChange }) {
  const [st, setSt] = useState(initial);
  const [mode, setMode] = useState(initial.mode);
  const [heat, setHeat] = useState(Math.round(initial.heat_target_f));
  const [cool, setCool] = useState(Math.round(initial.cool_target_f));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Live status only; never overwrites what the user is in the middle of picking.
  useEffect(() => {
    const t = setInterval(() => getHeaterStatus().then(setSt).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, []);

  const send = async (cmd) => {
    setBusy(true); setErr("");
    try { const s = await setHeater(cmd); setSt(s); setMode(s.mode); onChange(s); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  const target = mode === "cool" ? cool : heat;
  const setTarget = mode === "cool" ? setCool : setHeat;
  const [lo, hi] = HEATER_LIMITS[mode] || HEATER_LIMITS.heat;
  const step = (d) => setTarget((v) => Math.min(hi, Math.max(lo, v + d)));
  const dirty = mode !== st.mode || (mode === "heat" && heat !== st.heat_target_f) || (mode === "cool" && cool !== st.cool_target_f);
  const color = { off: "#9aa7b5", heat: "#ff9d4d", cool: "#4da3ff" };
  const tempOld = st.water_age_s == null || st.water_age_s > 600;
  const reply = heaterReply(st);
  const doing = !st.board_online ? "Control board is offline"
    : !st.heater_online ? "Board is online, but the heater isn't answering it"
    : reply.name && st.heater_reports === "off" ? "Stopped on an alarm"
    : st.heater_reports !== st.commanded ? "Unit hasn't matched the command"
    : st.commanded === "heat" ? "Heating now" : st.commanded === "cool" ? "Cooling now"
    : st.mode === "off" ? "Off" : `Idle: ${reply.words || "waiting"}`;
  const stepBtn = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", fontFamily: C.cond };
  // What we told the unit, next to what the unit itself says back.
  const told = { off: "Off", heat: "Heat", cool: "Cool" };
  const says = { off: "Off", heat: "Heating", cool: "Cooling" };
  const unitSays = st.board_online && st.heater_online ? says[st.heater_reports] : "No reply";
  const unitOk = st.board_online && st.heater_online && st.heater_reports === st.commanded;

  return (
    <div className="rounded-xl p-3 mb-2" style={{ background: NAVY }}>
          <div className="flex items-start justify-between gap-3">
            <div className="text-white text-base font-bold" style={{ fontFamily: C.cond }}>Heater / chiller</div>
            <div className="text-sm font-bold text-right" style={{ color: st.board_online && st.heater_online ? color[st.commanded] : "#ff8a85" }}>{doing}</div>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2">
            {[["Board is sending", st.board_online ? told[st.commanded] : "Offline", st.board_online ? "#fff" : "#ff8a85"], ["Unit says", unitSays, unitOk ? color[st.heater_reports] : "#ff8a85"]].map(([k, v, c]) => (
              <div key={k} className="rounded-lg px-3 py-2" style={{ background: NAVY_DEEP }}>
                <div className="text-white/50 text-xs">{k}</div>
                <div className="text-base font-bold" style={{ color: c, fontFamily: C.cond }}>{v}</div>
              </div>
            ))}
          </div>
          <div className="rounded-lg px-3 py-2 mt-2 flex items-center justify-between gap-3" style={{ background: reply.alarm ? "rgba(239,83,80,0.16)" : NAVY_DEEP }}>
            <div className="text-white/50 text-xs">Alarm</div>
            <div className="text-base font-bold text-right" style={{ color: reply.alarm ? "#ff8a85" : reply.alarm === false ? "#4caf50" : "#9aa7b5", fontFamily: C.cond }}>{reply.alarm ? reply.name || "Possible alarm, check the unit's screen" : reply.alarm === false ? "None reported" : "Unknown"}</div>
          </div>
          {reply.alarm && !reply.name && <div className="text-white/45 text-xs mt-1">Code {reply.code}</div>}
          {tempOld && <div className="rounded-lg px-3 py-2 text-xs mt-2" style={{ background: "rgba(245,158,11,0.14)", color: "#f5b74e" }}>No fresh tank temperature, so the heater and chiller stay off until it comes back.</div>}

          <div className="grid grid-cols-3 gap-2 mt-3">
            {["off", "heat", "cool"].map((m) => (
              <button key={m} onClick={() => setMode(m)} disabled={busy} className="rounded-xl py-3 text-base font-bold capitalize active:scale-95 transition-transform" style={{ background: mode === m ? color[m] : NAVY_DEEP, color: mode === m ? NAVY_DEEP : "#fff", border: `1px solid ${mode === m ? color[m] : "rgba(255,255,255,0.12)"}`, fontFamily: C.cond }}>{m}</button>
            ))}
          </div>

          {mode !== "off" && (
            <div className="flex items-center justify-between mt-4">
              <button onClick={() => step(-1)} disabled={busy || target <= lo} aria-label="Lower target" className="w-14 h-14 rounded-xl text-2xl font-bold active:scale-90 disabled:opacity-40" style={stepBtn}>−</button>
              <div className="text-center">
                <div className="text-4xl font-bold" style={{ color: color[mode], fontFamily: C.cond }}>{target}°F</div>
                <div className="text-white/50 text-xs mt-1">{mode === "heat" ? "Heat to" : "Cool to"} ({lo} to {hi})</div>
              </div>
              <button onClick={() => step(1)} disabled={busy || target >= hi} aria-label="Raise target" className="w-14 h-14 rounded-xl text-2xl font-bold active:scale-90 disabled:opacity-40" style={stepBtn}>+</button>
            </div>
          )}

          {err && <div className="rounded-lg px-3 py-2 text-xs mt-3" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}
          <button onClick={() => send({ mode, heat_target_f: heat, cool_target_f: cool })} disabled={busy || !dirty} className="w-full mt-4 rounded-xl py-3 flex items-center justify-center gap-2 font-bold active:scale-[0.98] disabled:opacity-40" style={{ background: ORANGE, color: NAVY_DEEP }}>
            {busy && <Loader2 size={16} className="animate-spin" />} {dirty ? (mode === "off" ? "Turn off" : `Set ${mode} to ${target}°F`) : "No changes"}
          </button>
          <p className="text-white/45 text-xs mt-3">The compressor rests 5 minutes between runs, so it may not start right away.{st.changed_by ? ` Last changed by ${st.changed_by}${st.changed_at ? ` ${timeAgo(st.changed_at)}` : ""}.` : ""}</p>
    </div>
  );
}

// Header chip for the circulating pump.

// Panel: circulating pump, tank valves and the fill valve (monitor only). Each row
// shows what the relay board reports, not just what was asked for.
const WATER_EVENT = {
  pump: ["Pump", "turned on", "turned off"],
  ag_suction: ["Above-ground suction", "opened", "closed"],
  bg_return: ["Below-ground return", "opened", "closed"],
};
function PumpValvePanel({ initial, valves, onChange }) {
  const [st, setSt] = useState(initial);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");          // a button press that failed
  const [pollErr, setPollErr] = useState("");  // live status isn't updating

  // One missed check is normal after reopening the app. Only say so after 3 in a
  // row, and clear it as soon as one works.
  useEffect(() => {
    let alive = true, timer, fails = 0;
    const loop = async () => {
      try {
        const s = await getPlantWater();
        if (!alive) return;
        fails = 0; setSt(s); setPollErr("");
      } catch {
        if (!alive) return;
        if (++fails >= 3) setPollErr("Can't reach the server, so this status may be old. Still trying.");
      }
      timer = setTimeout(loop, 3000);
    };
    loop();
    return () => { alive = false; clearTimeout(timer); };
  }, []);

  const send = async (key, on) => {
    if (key === "pump" && on && !window.confirm("Start the circulating pump?\n\nMake sure nobody is working on it.")) return;
    setBusy(key); setErr("");
    try { const s = await setPlantWater({ [key]: on }); setSt(s); onChange(s); }
    catch (e) { setErr(e.message); }
    finally { setBusy(""); }
  };

  const GRN = "#4caf50", GRY = "#9aa7b5", AMB = "#f5b74e", RED = "#ef5350";   // valves: green = normal position, amber = not
  const events = st.events.filter((e) => e.output !== "fill_lock");   // old lock presses never moved the valve
  const fill = valves[0];
  const fillSeen = fill && fill.received_at && Date.now() - new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(fill.received_at) ? fill.received_at : fill.received_at + "Z").getTime() < 5 * 60000;   // it reports every 30 s
  // The fill valve is monitor only: the float runs it from its own board, and the
  // pump and valve board's lockout relay is not wired to it.
  const [fillText, fillColor] = fillSeen ? [fill.valve_open ? "Filling" : "Tank full", GRN] : ["Float board offline", RED];
  const fillSub = "Monitor only. The float runs it" + (fill ? `, ${fillSeen ? "checked" : "last heard"} ${timeAgo(fill.received_at)}` : "");
  const row = (key, title, sub, onLabel, offLabel, onColor, offColor = GRY) => {
    const want = st.want[key], act = st.actual[key];
    const waiting = st.board_online && want !== act;
    const [stText, stColor] = !st.board_online ? ["Offline", RED] : waiting ? ["Waiting…", AMB] : act ? [onLabel[1], onColor] : [offLabel[1], offColor];
    return (
      <div key={key} className="rounded-xl p-3 mb-2" style={{ background: NAVY }}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-white text-base font-bold" style={{ fontFamily: C.cond }}>{title}</div>
            <div className="text-white/50 text-xs mt-0.5">{sub}</div>
          </div>
          <div className="text-sm font-bold shrink-0" style={{ color: stColor }}>{stText}</div>
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3">
          {[[false, offLabel[0], offColor], [true, onLabel[0], onColor]].map(([v, label, color]) => (
            <button key={label} onClick={() => send(key, v)} disabled={!!busy || want === v} aria-pressed={want === v} className="rounded-lg py-2.5 text-sm font-bold active:scale-95 transition-transform" style={{ background: want === v ? color : NAVY_DEEP, color: want === v ? NAVY_DEEP : "#fff", border: `1px solid ${want === v ? color : "rgba(255,255,255,0.15)"}`, fontFamily: C.cond }}>{label}</button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div>
          {!st.board_online && <div className="rounded-lg px-3 py-2 text-xs mb-2" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{st.received_at ? `Pump and valve board offline, last heard ${timeAgo(st.received_at)}. Changes are saved and apply when it reconnects. The float has its own board.` : "No relay board has connected yet. These controls won't move anything until one does."}</div>}
          {st.board_online && st.note && <div className="rounded-lg px-3 py-2 text-xs mb-2" style={{ background: "rgba(245,158,11,0.14)", color: "#f5b74e" }}>Board: {st.note}</div>}
          {pollErr && <div className="rounded-lg px-3 py-2 text-xs mb-2" style={{ background: "rgba(245,158,11,0.14)", color: "#f5b74e" }}>{pollErr}</div>}
          {err && <div className="rounded-lg px-3 py-2 text-xs mb-2" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}
          {row("pump", "Circulating pump", st.board_online && st.actual.pump ? `Pulling from ${st.actual.ag_suction ? "above-ground" : "below-ground"} tank${st.pump_changed_at ? `, started ${timeAgo(st.pump_changed_at)}` : ""}` : "2 HP, 110 V", ["Turn on", "Running"], ["Turn off", "Stopped"], GRN)}
          {row("ag_suction", "Above-ground tank suction", "Normally closed. When closed, the pump pulls from below ground", ["Open", "Open"], ["Close", "Closed"], AMB, GRN)}
          {row("bg_return", "Below-ground tank return", "Normally open. To close it with the pump running, open the above-ground suction first", ["Open", "Open"], ["Close", "Closed"], GRN, AMB)}
          <div className="rounded-xl p-3 mb-2 flex items-start justify-between gap-3" style={{ background: NAVY }}>
            <div className="min-w-0">
              <div className="text-white text-base font-bold" style={{ fontFamily: C.cond }}>Fill valve</div>
              <div className="text-white/50 text-xs mt-0.5">{fillSub}</div>
            </div>
            <div className="text-sm font-bold shrink-0" style={{ color: fillColor }}>{fillText}</div>
          </div>
          {events.length > 0 && (
            <div className="mt-3">
              <div className="text-white/50 text-xs mb-1">Recent changes</div>
              {events.map((e, i) => { const [n, on, off] = WATER_EVENT[e.output] || [e.output, "on", "off"]; return (
                <div key={i} className="flex justify-between gap-3 text-xs py-1" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}><span className="text-white/80">{n} {e.on ? on : off} <span className="text-white/45">by {e.by}</span></span><span className="text-white/45 shrink-0">{timeAgo(e.at)}</span></div>
              ); })}
            </div>
          )}
    </div>
  );
}

// Everything about the plant's water behind one oval on the board: tank temps,
// heater/chiller, circulating pump, valves and the float.
// [station the sensor board posts as, name on screen]. The below-ground board still
// posts as "Water Tank", and the heater reads that station, so only the label differs.
const WATER_TANKS = [["Water Tank", "Below ground tank"], ["Above Ground Tank", "Above ground tank"]];
const tempLive = (w) => { const a = mixerAge(w.received_at); return w.temp_f != null && !a.dead && !a.stale; };
// Both tanks in a fixed order (w is null until that sensor first reports), then any
// other station that is still reporting. Retired probes drop off by themselves.
const tankRows = (temps) => [
  ...WATER_TANKS.map(([station, label]) => ({ label, w: temps.find((t) => t.station === station) || null })),
  ...temps.filter((t) => !WATER_TANKS.some(([s]) => s === t.station) && tempLive(t)).map((t) => ({ label: t.station, w: t })),
];
// The oval's temp: average of the tanks reporting now. A tank that has gone quiet is
// left out and flagged in `note`; if none are live, the newest old reading shows in red.
function tankAverage(temps) {
  const known = WATER_TANKS.map(([station]) => temps.find((t) => t.station === station)).filter((w) => w && w.temp_f != null);
  if (!known.length) return null;
  const live = known.filter(tempLive);
  if (!live.length) return { temp_f: [...known].sort((a, b) => String(b.received_at).localeCompare(String(a.received_at)))[0].temp_f, color: "#ef5350", note: null };
  return {
    temp_f: live.reduce((sum, w) => sum + Number(w.temp_f), 0) / live.length,
    color: mixerColor(mixerAge(live[0].received_at)),
    note: live.length < known.length ? "1 tank only" : null,
  };
}
// Words for the oval, only when something needs a look. Normal pump and heater
// status lives inside the panel.
function waterProblems(tank, heater, water) {
  const p = [];
  if (tank?.note) p.push(tank.note);
  if (water && water.received_at && !water.board_online) p.push("Pump offline");
  if (heater && !heater.board_online) p.push("Heater offline");
  else if (heater && heater.mode !== "off" && !heater.heater_online) p.push("Heater not answering");
  else if (heater && heaterReply(heater).alarm) p.push(heaterReply(heater).name ? `Heater: ${heaterReply(heater).name.toLowerCase()}` : "Heater alarm?");
  return p;
}
function WaterModal({ temps, valves, heater, water, onHeater, onWater, onClose }) {
  const none = (title, text) => (
    <div className="rounded-xl p-3 mb-2" style={{ background: NAVY }}><div className="text-white text-base font-bold" style={{ fontFamily: C.cond }}>{title}</div><div className="text-white/50 text-xs mt-0.5">{text}</div></div>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-md md:max-w-4xl rounded-2xl overflow-hidden max-h-[94vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5 shrink-0" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><Droplets size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Plant water</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="p-3 sm:p-4 overflow-y-auto md:grid md:grid-cols-2 md:gap-4 md:items-start" style={{ fontFamily: C.body }}>
          <div>
            {tankRows(temps).map(({ label, w }) => { if (!w) return <div key={label}>{none(label, "No sensor has reported yet.")}</div>; const age = mixerAge(w.received_at), quiet = age.dead || age.stale; return (
              <div key={label} className="rounded-xl p-3 mb-2 flex items-center justify-between gap-3" style={{ background: NAVY }}>
                <div className="min-w-0"><div className="text-white text-base font-bold" style={{ fontFamily: C.cond }}>{label}</div><div className="text-xs mt-0.5" style={{ color: quiet ? "#ff8a85" : "rgba(255,255,255,0.5)" }}>{quiet ? "Not reporting, last read " : "Read "}{timeAgo(w.received_at)}</div></div>
                <div className="text-3xl font-bold shrink-0" style={{ color: mixerColor(age), fontFamily: C.cond }}>{w.temp_f == null ? "—" : `${Number(w.temp_f).toFixed(1)}°F`}</div>
              </div>
            ); })}
            {heater ? <HeaterPanel initial={heater} onChange={onHeater} /> : none("Heater / chiller", "No heater board has connected yet.")}
          </div>
          <div>{water ? <PumpValvePanel initial={water} valves={valves} onChange={onWater} /> : none("Pump and valves", "Couldn't load the pump controls. They'll show up when the server answers.")}</div>
        </div>
      </div>
    </div>
  );
}

// Staff modal: mixer-drum telemetry. Each truck's on-board sensor POSTs one
// summary per load to /api/mixer/load; this lists them newest-first, filterable
// by truck. Read-only — the data flows in from the trucks, not the app.
function MixerModal({ onClose }) {
  const [rows, setRows] = useState(null);
  const [waterTemps, setWaterTemps] = useState([]);   // live batch-water-tank temps per station
  const [err, setErr] = useState("");
  const [resetting, setResetting] = useState("");   // `${truck}:${metric}` while a reset is in flight

  const load = async () => {
    try {
      const [r, wt] = await Promise.all([
        getMixerReadings({ limit: 500 }),
        getWaterTankTemps().catch(() => []),   // tolerate older backend without the endpoint
      ]);
      setRows(r); setWaterTemps(Array.isArray(wt) ? wt : []); setErr("");
    }
    catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, []);

  // Zero a truck's water or drum total (display only — readings/ticket water stay).
  const doReset = async (truck, metric) => {
    const label = metric === "water" ? "water (gallons)" : "drum (revolutions)";
    if (!window.confirm(`Reset the ${label} total shown for ${truck} to 0?\n\nThis only clears the number on this screen — it won't change any saved load or batch ticket.`)) return;
    setResetting(`${truck}:${metric}`); setErr("");
    try { await resetMixerTotal(truck, metric); await load(); }
    catch (e) { setErr(e.message); }
    finally { setResetting(""); }
  };

  // One card per truck, always: collapse the reading log to each truck's LATEST
  // reading (rows come newest-first, so the first one seen per truck is newest).
  const latest = rows ? Object.values(rows.reduce((acc, r) => {
    const k = r.truck || "—";
    if (!acc[k]) acc[k] = r;
    return acc;
  }, {})).sort((a, b) => (a.truck || "").localeCompare(b.truck || "")) : [];
  const num = (v, d = 0) => (v == null ? "—" : Number(v).toLocaleString(undefined, { maximumFractionDigits: d }));
  const card = { background: NAVY, border: "1px solid rgba(255,255,255,0.06)" };
  const metric = (label, value, unit) => (
    <div className="min-w-0">
      <div className="text-white/40 text-[10px] uppercase tracking-wide truncate">{label}</div>
      <div className="text-white text-sm font-semibold" style={{ fontFamily: C.cond }}>{value}{unit && value !== "—" ? <span className="text-white/45 text-[11px] font-normal"> {unit}</span> : ""}</div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><Activity size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Mixer telemetry</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
          {!rows && !err && <div className="text-white/50 text-sm py-6 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading readings…</div>}
          {err && <div className="rounded-lg px-3 py-2 text-xs" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}

          {waterTemps.length > 0 && (
            <div className="mb-3">
              {tankRows(waterTemps).filter((t) => t.w).map(({ label, w }) => (
                <div key={label} className="rounded-lg mb-1.5 p-3 flex items-center justify-between" style={{ background: NAVY, border: `1px solid ${ORANGE}55` }}>
                  <div className="flex items-center gap-2 min-w-0">
                    <Droplets size={18} color={ORANGE} />
                    <div className="min-w-0">
                      <div className="text-white/40 text-[10px] uppercase tracking-wide truncate">Water temp</div>
                      <div className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{label}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <div className="text-white text-xl font-bold leading-none" style={{ fontFamily: C.cond }}>
                      {w.temp_f == null ? "—" : Number(w.temp_f).toLocaleString(undefined, { maximumFractionDigits: 1 })}
                      <span className="text-white/45 text-xs font-normal"> °F</span>
                    </div>
                    <div className="text-white/35 text-[10px] mt-1">{w.received_at ? timeAgo(w.received_at) : "—"}{w.fw ? ` · fw ${w.fw}` : ""}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {rows && (
            <>
              {latest.length === 0 ? (
                <div className="text-white/40 text-sm py-6 text-center" style={{ ...card, borderRadius: 12 }}>No mixer readings yet. Each truck's sensor sends one per load.</div>
              ) : (
                latest.map((r) => (
                  <div key={r.truck || "—"} className="rounded-lg mb-1.5 p-3" style={card}>
                    <div className="flex items-center justify-between mb-2">
                      <div className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{r.truck || "—"}</div>
                      <div className="text-white/40 text-xs shrink-0 ml-2">{r.received_at ? timeAgo(r.received_at) : (r.ended_at ? timeAgo(r.ended_at) : "—")}</div>
                    </div>
                    <div className="grid grid-cols-3 gap-y-2 gap-x-2">
                      {metric("Water", num(r.gallons, 1), "gal")}
                      {metric("Total revs", num(r.total_revs), "")}
                      {metric("Temp", num(r.mix_temp_f, 1), "°F")}
                      {metric("Avg RPM", num(r.avg_rpm, 1), "")}
                      {metric("Max RPM", num(r.max_rpm, 1), "")}
                      {metric("Pressure", num(r.pressure_idx_avg, 2), "")}
                    </div>
                    <div className="text-white/30 text-[10px] mt-2 truncate">last load {r.load_uid}{r.fw ? ` · fw ${r.fw}` : ""}{r.charge_revs != null || r.discharge_revs != null ? ` · chg ${num(r.charge_revs)}/dis ${num(r.discharge_revs)}` : ""}</div>
                    <div className="flex items-center gap-2 mt-2.5 pt-2.5" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                      <span className="text-white/30 text-[10px] uppercase tracking-wide mr-auto">Reset total</span>
                      <button onClick={() => doReset(r.truck, "water")} disabled={!!resetting} className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold active:scale-95 transition-transform disabled:opacity-50" style={{ background: "rgba(255,255,255,0.06)", color: "#cfe0ff", border: "1px solid rgba(255,255,255,0.10)" }}>
                        {resetting === `${r.truck}:water` ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />} Water
                      </button>
                      <button onClick={() => doReset(r.truck, "drum")} disabled={!!resetting} className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold active:scale-95 transition-transform disabled:opacity-50" style={{ background: "rgba(255,255,255,0.06)", color: "#cfe0ff", border: "1px solid rgba(255,255,255,0.10)" }}>
                        {resetting === `${r.truck}:drum` ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />} Drum
                      </button>
                    </div>
                  </div>
                ))
              )}

              <p className="text-white/35 text-[11px] mt-3">One card per truck, showing its most recent load. Readings arrive automatically from each truck's mixer sensor; a card appears once the device's truck # matches a truck's name in <span className="font-semibold">Manage trucks</span>.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Staff modal: add/reset/remove office logins — workers (concrete crew / TxDOT
// engineers, no financials) and full staff — then text them their invite. Mirrors
// the customer-login flow (ManageTrucksModal layout + CustomerLogins invite box).
// Full-staff only; the board only renders the button for finance users.
// The daily batch-plant checklist. Sections of items the operator works through
// each shift: "check" items get an OK / N/A / Issue tap; "record" items get a
// write-in reading. Edit this list to change what's on the checklist.
const PLANT_CHECKLIST = [
  { title: "Safety & Housekeeping", items: [
    { key: "estops", label: "Emergency stops (E-stops) tested & functional" },
    { key: "guards", label: "Guards & covers secured on moving parts" },
    { key: "walkways", label: "Ladders, platforms & walkways clear" },
    { key: "water_filters", label: "Fresh water filters checked & clean" },
    { key: "leaks", label: "No fuel / oil / hydraulic leaks" },
    { key: "extinguisher", label: "Fire extinguisher charged & accessible" },
    { key: "ppe", label: "PPE on hand (eye, hearing, gloves, hard hat)" },
    { key: "firstaid", label: "First-aid kit stocked" },
  ] },
  { title: "Plant Equipment", items: [
    { key: "admix_disp", label: "Admixture dispensers primed, lines clear" },
    { key: "mixer", label: "Mixer paddles / liners — wear & buildup OK" },
    { key: "conveyors", label: "Charge & discharge conveyors / belts OK" },
    { key: "air_comp", label: "Air compressor pressure normal; tanks drained" },
    { key: "dust", label: "Dust collector / silo baghouse operating" },
    { key: "control", label: "Control system boots & batch tickets print" },
    { key: "water_supply_filters", label: "Water supply line filters checked & clean" },
  ] },
  { title: "Materials & Inventory", note: "record level", items: [
    { key: "cement_silo", label: "Cement silo level", type: "record", unit: "ton" },
    { key: "slag_silo", label: "Slag / fly ash silo level", type: "record", unit: "ton" },
    { key: "rock_bin", label: "Coarse aggregate (rock) bin", type: "record", unit: "%" },
    { key: "sand_bin", label: "Fine aggregate (sand) bin", type: "record", unit: "%" },
    { key: "admix_tanks", label: "Admixture tank levels", type: "record", unit: "gal" },
    { key: "water_supply", label: "Water supply pressure / available", type: "record", unit: "psi" },
    { key: "contamination", label: "Materials free of contamination / frozen lumps" },
    { key: "silo_filters", label: "Silo filters & pressure relief checked" },
  ] },
  { title: "Quality Control / TxDOT", note: "first batch", items: [
    { key: "scale_verify", label: "Scale accuracy verified with test weights" },
    { key: "sand_moisture", label: "Sand (fine agg) moisture", type: "record", unit: "%" },
    { key: "rock_moisture", label: "Rock (coarse agg) moisture", type: "record", unit: "%" },
    { key: "slump", label: "First-batch slump", type: "record", unit: "in" },
    { key: "air_content", label: "First-batch air content", type: "record", unit: "%" },
    { key: "temp", label: "First-batch concrete temperature", type: "record", unit: "°F" },
    { key: "calibration", label: "Calibration records current (scales, meters, admix)" },
  ] },
];
const PLANT_CHECK_LABELS = Object.fromEntries(PLANT_CHECKLIST.flatMap((s) => s.items.map((i) => [i.key, i])));
const PC_STATUS = { ok: { label: "OK", bg: GREEN, fg: NAVY_DEEP }, na: { label: "N/A", bg: "#6b7683", fg: "#fff" }, issue: { label: "Issue", bg: "#ef5350", fg: "#fff" } };

function PlantChecklistModal({ onClose }) {
  const [view, setView] = useState("form");     // "form" | "history"
  const [operator, setOperator] = useState(localStorage.getItem("plant_operator") || "");
  const [ambient, setAmbient] = useState("");
  const [weather, setWeather] = useState("");
  const [items, setItems] = useState({});       // { key: "ok" | "na" | "issue" }
  const [readings, setReadings] = useState({}); // { key: "value" }
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [history, setHistory] = useState(null);
  const [detail, setDetail] = useState(null);   // a loaded past submission (read-only)

  const inSt = { background: NAVY, border: "1px solid rgba(255,255,255,0.12)", color: "#fff", fontFamily: C.body };
  const allChecks = PLANT_CHECKLIST.flatMap((s) => s.items.filter((i) => i.type !== "record"));
  const markedCount = allChecks.filter((i) => items[i.key]).length;
  const issueCount = allChecks.filter((i) => items[i.key] === "issue").length;

  const loadHistory = async () => { try { setHistory(await getPlantChecklists()); } catch (e) { setMsg({ ok: false, text: e.message }); } };
  useEffect(() => { if (view === "history" && history === null) loadHistory(); }, [view]);   // eslint-disable-line

  const setItem = (key, status) => setItems((m) => ({ ...m, [key]: m[key] === status ? undefined : status }));
  const setReading = (key, val) => setReadings((m) => ({ ...m, [key]: val }));

  const submit = async () => {
    if (!operator.trim()) { setMsg({ ok: false, text: "Enter the operator's name." }); return; }
    setBusy(true); setMsg(null);
    try {
      const cleanItems = {}; Object.entries(items).forEach(([k, v]) => { if (v) cleanItems[k] = v; });
      const cleanReadings = {}; Object.entries(readings).forEach(([k, v]) => { if ((v || "").trim()) cleanReadings[k] = v.trim(); });
      const r = await submitPlantChecklist({ date: localToday(), operator: operator.trim(), ambient_temp: ambient.trim(), weather: weather.trim(), items: cleanItems, readings: cleanReadings, notes: notes.trim() });
      localStorage.setItem("plant_operator", operator.trim());
      setMsg({ ok: true, text: `Submitted for ${r.date}${r.issues ? ` — ${r.issues} issue${r.issues > 1 ? "s" : ""} flagged` : ""}. Saved to records.` });
      setItems({}); setReadings({}); setNotes(""); setAmbient(""); setWeather("");
      setHistory(null);   // force a refresh next time History is opened
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };

  const openDetail = async (id) => { setMsg(null); try { setDetail(await getPlantChecklist(id)); } catch (e) { setMsg({ ok: false, text: e.message }); } };
  const fmtWhen = (iso) => { try { return new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); } catch { return iso; } };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        {/* branded header */}
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2.5">
            <span style={{ color: NAVY_DEEP, display: "flex" }}><Roo size={22} variant="mark" /></span>
            <div className="leading-none">
              <div style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Daily Plant Checklist</div>
              <div style={{ color: NAVY_DEEP, fontFamily: C.body }} className="text-[11px] font-semibold opacity-70 -mt-0.5">Batch Plant · Moby 1500</div>
            </div>
          </div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>

        {/* tabs */}
        <div className="flex shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          {[["form", "Today's checklist"], ["history", "History"]].map(([id, label]) => (
            <button key={id} onClick={() => { setView(id); setDetail(null); }} className="flex-1 py-2.5 text-sm font-bold transition-colors" style={{ color: view === id ? ORANGE : "rgba(255,255,255,0.45)", borderBottom: view === id ? `2px solid ${ORANGE}` : "2px solid transparent", background: "transparent", fontFamily: C.body }}>{label}</button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
          {msg && <div className="rounded-lg px-3 py-2 mb-3 text-xs" style={{ background: msg.ok ? GREEN + "1a" : "rgba(239,83,80,0.12)", color: msg.ok ? GREEN : "#ff8a85" }}>{msg.text}</div>}

          {view === "form" && (
            <>
              {/* who / conditions */}
              <div className="grid grid-cols-2 gap-2 mb-3">
                <div className="col-span-2">
                  <label className="text-white/50 text-[11px] uppercase tracking-wide">Operator</label>
                  <input value={operator} onChange={(e) => setOperator(e.target.value)} placeholder="your name" className="w-full rounded-lg px-3 py-2 text-sm outline-none mt-1" style={inSt} />
                </div>
                <div>
                  <label className="text-white/50 text-[11px] uppercase tracking-wide">Ambient temp</label>
                  <input value={ambient} onChange={(e) => setAmbient(e.target.value)} inputMode="numeric" placeholder="°F" className="w-full rounded-lg px-3 py-2 text-sm outline-none mt-1" style={inSt} />
                </div>
                <div>
                  <label className="text-white/50 text-[11px] uppercase tracking-wide">Weather</label>
                  <input value={weather} onChange={(e) => setWeather(e.target.value)} placeholder="clear / rain…" className="w-full rounded-lg px-3 py-2 text-sm outline-none mt-1" style={inSt} />
                </div>
              </div>
              <div className="text-white/40 text-[11px] mb-4">Date {localToday()} · saved to records when you submit.</div>

              {PLANT_CHECKLIST.map((sec) => (
                <div key={sec.title} className="mb-4">
                  <div className="flex items-center gap-2 mb-2">
                    <span style={{ width: 16, height: 3, background: ORANGE, borderRadius: 2, display: "inline-block" }} />
                    <h3 className="text-white text-[13px] font-bold uppercase tracking-wide" style={{ fontFamily: C.cond }}>{sec.title}</h3>
                    {sec.note && <span className="text-white/35 text-[10px] uppercase tracking-wide ml-auto">{sec.note}</span>}
                  </div>
                  <div className="rounded-xl p-2.5" style={{ background: NAVY }}>
                    {sec.items.map((it, idx) => (
                      <div key={it.key} className={idx > 0 ? "mt-2.5 pt-2.5" : ""} style={idx > 0 ? { borderTop: "1px solid rgba(255,255,255,0.06)" } : undefined}>
                        {it.type === "record" ? (
                          <div className="flex items-center gap-2">
                            <span className="text-white/85 text-sm flex-1 leading-tight">{it.label}</span>
                            <input value={readings[it.key] || ""} onChange={(e) => setReading(it.key, e.target.value)} inputMode="decimal" placeholder="—" className="w-20 rounded-lg px-2 py-1.5 text-sm text-right outline-none" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", color: "#fff", fontFamily: C.body }} />
                            <span className="text-white/40 text-xs" style={{ width: 30 }}>{it.unit}</span>
                          </div>
                        ) : (
                          <div>
                            <div className="text-white/85 text-sm mb-1.5 leading-tight">{it.label}</div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {["ok", "na", "issue"].map((st) => {
                                const on = items[it.key] === st;
                                const m = PC_STATUS[st];
                                return (
                                  <button key={st} onClick={() => setItem(it.key, st)} className="rounded-lg py-1.5 text-xs font-bold active:scale-95 transition-transform" style={on ? { background: m.bg, color: m.fg } : { background: NAVY_DEEP, color: "rgba(255,255,255,0.5)", border: `1px solid ${st === "issue" ? "rgba(239,83,80,0.4)" : "rgba(255,255,255,0.12)"}` }}>{m.label}</button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              <label className="text-white/50 text-[11px] uppercase tracking-wide">Deficiencies & corrective action</label>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Note anything flagged as an Issue, and what was done about it…" className="w-full rounded-lg px-3 py-2 text-sm outline-none mt-1 mb-3 resize-none" style={inSt} />

              <div className="flex items-center justify-between mb-2 text-xs">
                <span style={{ color: markedCount === allChecks.length ? GREEN : "rgba(255,255,255,0.5)" }}>{markedCount}/{allChecks.length} items marked</span>
                {issueCount > 0 && <span style={{ color: "#ff8a85", fontWeight: 700 }}>{issueCount} issue{issueCount > 1 ? "s" : ""} flagged</span>}
              </div>
              <button onClick={submit} disabled={busy || !operator.trim()} className="w-full rounded-xl py-3 flex items-center justify-center gap-2 text-sm font-bold active:scale-[0.98] transition-transform disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>
                {busy ? <Loader2 size={16} className="animate-spin" /> : <ClipboardCheck size={16} />} Submit today's checklist
              </button>
            </>
          )}

          {view === "history" && !detail && (
            <>
              {history === null ? (
                <div className="text-white/50 text-sm py-6 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading…</div>
              ) : history.length === 0 ? (
                <div className="text-white/40 text-sm py-8 text-center">No checklists submitted yet.</div>
              ) : history.map((h) => (
                <button key={h.id} onClick={() => openDetail(h.id)} className="w-full text-left rounded-xl px-3 py-2.5 mb-1.5 flex items-center justify-between gap-2" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.06)" }}>
                  <div className="min-w-0">
                    <div className="text-white text-sm font-semibold" style={{ fontFamily: C.cond }}>{orderDateUS(h.date) || h.date}</div>
                    <div className="text-white/45 text-xs truncate">{h.operator || "—"} · {fmtWhen(h.submitted_at)}</div>
                  </div>
                  {h.issues > 0
                    ? <span className="shrink-0 text-[11px] font-bold rounded-full px-2 py-0.5" style={{ background: "rgba(239,83,80,0.16)", color: "#ff8a85" }}>{h.issues} issue{h.issues > 1 ? "s" : ""}</span>
                    : <span className="shrink-0 text-[11px] font-bold rounded-full px-2 py-0.5 flex items-center gap-1" style={{ background: GREEN + "1a", color: GREEN }}><Check size={11} /> Clear</span>}
                </button>
              ))}
            </>
          )}

          {view === "history" && detail && (
            <>
              <button onClick={() => setDetail(null)} className="text-xs font-semibold mb-3 flex items-center gap-1" style={{ color: ORANGE }}><ChevronLeft size={14} /> All checklists</button>
              <div className="rounded-xl p-3 mb-3" style={{ background: NAVY }}>
                <div className="text-white font-bold" style={{ fontFamily: C.cond }}>{orderDateUS(detail.date) || detail.date}</div>
                <div className="text-white/50 text-xs mt-0.5">Operator: {detail.operator || "—"} · {fmtWhen(detail.submitted_at)}</div>
                <div className="text-white/50 text-xs">{[detail.ambient_temp && `${detail.ambient_temp}°F`, detail.weather].filter(Boolean).join(" · ") || "—"}</div>
              </div>
              {PLANT_CHECKLIST.map((sec) => (
                <div key={sec.title} className="mb-3">
                  <div className="text-white/50 text-[11px] uppercase tracking-wide mb-1.5">{sec.title}</div>
                  {sec.items.map((it) => {
                    const isRec = it.type === "record";
                    const val = isRec ? (detail.readings || {})[it.key] : (detail.items || {})[it.key];
                    const m = !isRec && val ? PC_STATUS[val] : null;
                    return (
                      <div key={it.key} className="flex items-center justify-between gap-2 py-1" style={{ borderBottom: "1px dotted rgba(255,255,255,0.07)" }}>
                        <span className="text-white/75 text-xs leading-tight">{it.label}</span>
                        {isRec
                          ? <span className="shrink-0 text-xs font-semibold" style={{ color: val ? "#fff" : "rgba(255,255,255,0.3)" }}>{val ? `${val} ${it.unit}` : "—"}</span>
                          : m
                            ? <span className="shrink-0 text-[11px] font-bold rounded-full px-2 py-0.5" style={{ background: m.bg, color: m.fg }}>{m.label}</span>
                            : <span className="shrink-0 text-[11px] text-white/30">—</span>}
                      </div>
                    );
                  })}
                </div>
              ))}
              {detail.notes && (
                <div className="rounded-xl p-3" style={{ background: NAVY }}>
                  <div className="text-white/50 text-[11px] uppercase tracking-wide mb-1">Deficiencies & corrective action</div>
                  <div className="text-white/85 text-sm whitespace-pre-wrap">{detail.notes}</div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ManageStaffModal({ onClose }) {
  const [staff, setStaff] = useState([]);
  const [allDrivers, setAllDrivers] = useState([]);   // merged driver names (logins + name-only roster)
  const [companies, setCompanies] = useState([]);   // customer names, for the "who they work for" suggestions
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [role, setRole] = useState("worker");
  const [phone, setPhone] = useState("");
  const [companyId, setCompanyId] = useState("");   // the company a worker belongs to (a real customer id) — scopes what they see
  const [project, setProject] = useState("");       // their current project/job
  const [driverName, setDriverName] = useState(""); // for a driver login: their name (matches Order.driver)
  const [loginPin, setLoginPin] = useState("");    // for a driver login: their 4–6 digit tablet sign-in PIN
  const [editing, setEditing] = useState(false);   // editing an existing login (locks the email field)
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);            // { ok, text }
  const [invite, setInvite] = useState(null);      // { email, phone, sms, text } after create
  const [smsAuto, setSmsAuto] = useState(false);   // app can send texts itself (Twilio)
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  // Pump PINs — keyed by lowercase driver name
  const [pumpPinMap, setPumpPinMap] = useState({});   // { "john smith": "1234", ... }
  const [pinEditName, setPinEditName] = useState(null);
  const [pinEditValue, setPinEditValue] = useState("");
  const [pinBusy, setPinBusy] = useState(false);

  const loadPins = async () => {
    try {
      const pins = await listPumpPins();
      const m = {};
      (pins || []).forEach((p) => { m[p.label.toLowerCase()] = p.pin; });
      setPumpPinMap(m);
    } catch { /* ignore */ }
  };
  const savePin = async (name) => {
    if (pinEditValue.length !== 4) return;
    setPinBusy(true);
    try { await createPumpPin(pinEditValue, name); await loadPins(); setPinEditName(null); setPinEditValue(""); }
    catch (e) { setMsg({ ok: false, text: e.message || "Could not save PIN" }); }
    finally { setPinBusy(false); }
  };
  const removePin = async (name) => {
    const pin = pumpPinMap[name.toLowerCase()];
    if (!pin) return;
    setPinBusy(true);
    try { await deletePumpPin(pin); await loadPins(); }
    catch (e) { setMsg({ ok: false, text: e.message || "Could not remove PIN" }); }
    finally { setPinBusy(false); }
  };

  const load = async () => {
    try { setStaff(await listStaff()); loadPins(); } catch (e) { setMsg({ ok: false, text: e.message }); }
    try { setAllDrivers(await getDrivers()); } catch { /* drivers list is best-effort */ }
  };
  useEffect(() => {
    load();
    getSmsEnabled().then((r) => setSmsAuto(!!r.enabled)).catch(() => {});
    getCustomers().then((cs) => setCompanies(cs.map((c) => ({ id: c.id, name: c.name })))).catch(() => {});   // the company a worker belongs to
  }, []);

  const reset = () => { setEmail(""); setPw(""); setRole("worker"); setPhone(""); setCompanyId(""); setProject(""); setDriverName(""); setLoginPin(""); setEditing(false); };

  // Auto-generate an email + password for a worker so the office doesn't have to
  // invent one. These are just login ids (workers never type them — they use the
  // tap-to-login link), so a random handle is fine.
  const fillWorker = () => {
    const rand = () => Math.random().toString(36).slice(2, 8);
    setRole("worker");
    setEmail(`crew-${rand()}@texausrock.com`);
    setPw(`crew${rand()}`);
  };

  const randPin = () => String(Math.floor(1000 + Math.random() * 9000));   // a 4-digit PIN

  // Give a name-only roster driver a real tablet login in place: switch the form
  // to Driver mode with their name filled and a ready-to-use PIN generated. The
  // office can keep or change the PIN, then hit "Create login" — the driver signs
  // in by typing that PIN (no email/password needed).
  const fillDriverLogin = (name = "") => {
    setRole("driver");
    setEditing(false);
    setDriverName(name);
    setEmail(""); setPw("");
    setLoginPin(randPin());
    setMsg(null); setInvite(null);
  };

  const pick = (u) => {
    setEmail(u.email); setPw(""); setRole(u.role); setPhone(u.phone || "");
    setCompanyId(u.customer_id || ""); setProject(u.project || "");
    setDriverName(u.role === "driver" ? (u.company || "") : "");
    setLoginPin(u.role === "driver" ? (u.pin || "") : "");
    setEditing(true); setMsg(null); setInvite(null);
  };

  const submit = async () => {
    if (role === "worker" || role === "customer") {
      if (!companyId) { setMsg({ ok: false, text: "Pick the company this person belongs to." }); return; }
    }
    if (role === "driver" && !driverName.trim()) { setMsg({ ok: false, text: "Enter the driver's name (must match the name on their orders)." }); return; }
    const pinDigits = role === "driver" ? loginPin.replace(/\D/g, "") : "";
    if (pinDigits && (pinDigits.length < 4 || pinDigits.length > 6)) { setMsg({ ok: false, text: "The PIN must be 4 to 6 digits." }); return; }
    setBusy(true); setMsg(null);
    try {
      // Driver with no email AND no PIN → name-only roster entry (assignable, no tablet login).
      if (role === "driver" && !email.trim() && !pinDigits) {
        await addDriver(driverName.trim());
        setInvite(null);
        setMsg({ ok: true, text: `Added driver "${driverName.trim()}" (no login). They're now assignable on orders.` });
        setDriverName("");
        await load();
        return;
      }
      const r = await createStaff(email.trim().toLowerCase(), pw, role, phone.trim(),
        (role === "worker" || role === "customer") ? Number(companyId) : null, project.trim(),
        role === "driver" ? driverName.trim() : "", pinDigits);
      const driverPin = role === "driver" ? (r.pin || "") : "";
      if (pw || driverPin) {
        // A login was set up (new/reset password, and/or a driver PIN) — offer the invite.
        const appUrl = window.location.origin;
        const addHome = ` Add it to your phone's home screen (quick steps): ${appUrl}/add-to-home-screen.pdf`;
        // Tap-to-open link that signs them in automatically (only when we set a
        // password here — a PIN-only driver has no shareable password).
        const quickLink = pw ? `${appUrl}/?login=${encodeURIComponent(btoa(`${r.email}:${pw}`))}` : "";
        const pinLine = driverPin ? ` To sign in, open ${appUrl}, tap "Driver? Sign in with your PIN", and enter your PIN: ${driverPin}.` : "";
        const linkLine = quickLink ? (driverPin ? ` Or just tap this link to open already signed in: ${quickLink}` : ` Tap this link and it opens already signed in — no typing: ${quickLink}`) : "";
        const text = (role === "staff"
          ? `Hi, you've been set up on the Aussieblock dispatch board — the office system for scheduling and tracking concrete deliveries. Open ${appUrl} and sign in — email: ${r.email}, password: ${pw}. Call or text dispatch at ${DISPATCH_PHONE}.`
          : role === "sales"
          ? `Hi, you've been set up on the Aussieblock sales app — every customer's current and upcoming orders, the price list, and a New order button. Open ${appUrl} and sign in — email: ${r.email}, password: ${pw}. Call or text dispatch at ${DISPATCH_PHONE}.`
          : role === "driver"
          ? `Hi ${r.company || ""} — you're set up on the Aussieblock driver app for your truck tablet.${pinLine}${linkLine} You'll see today's deliveries, the batch ticket, and can get the customer's signature on delivery. Questions? Call dispatch at ${DISPATCH_PHONE}.`
          : role === "customer"
          ? `Hi — Aussieblock has an app for ordering and tracking concrete deliveries and managing your account. You can place orders, track the trucks live, and view invoices for ${r.company || "your company"}. Open ${appUrl} and sign in — email: ${r.email}, password: ${pw}. Call or text dispatch at ${DISPATCH_PHONE}.`
          : `Hi! This is Aussieblock, your ready-mix concrete supplier. We've set you up on our app so you can see your scheduled deliveries for ${r.company || "your company"} and track the trucks live on a map. Just tap this link and the app opens already signed in — no username or password to type: ${quickLink} (Backup login if the link ever stops working — email: ${r.email}, password: ${pw}.) Questions? Call or text dispatch at ${DISPATCH_PHONE}.`) + addHome;
        setInvite({ email: r.email, phone: phone.trim(), sms: toSmsNumber(phone), text, quickLink, isWorker: role === "worker" });
        setSent(false); setCopied(false); setLinkCopied(false);
        setMsg({ ok: true, text: (driverPin && !pw)
          ? `Driver login ${r.action} for "${r.company}" — PIN ${driverPin}. Send the invite below 👇`
          : `Login ${r.action} for ${r.email} (${r.role}). Send the invite below 👇` });
      } else {
        // Details-only save (existing login, password/PIN left unchanged).
        setInvite(null);
        setMsg({ ok: true, text: `Saved ${r.email} (${r.role}). Password unchanged.` });
      }
      setPw("");
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (target) => {
    if (!window.confirm(`Remove the login for ${target}? They won't be able to sign in.`)) return;
    setBusy(true); setMsg(null);
    try {
      await deleteStaff(target);
      setMsg({ ok: true, text: `Login removed for ${target}.` });
      if (email.trim().toLowerCase() === target) reset();
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  // Name-only driver names (roster entries) — drivers that aren't a login.
  const loginDriverNames = new Set(staff.filter((u) => u.role === "driver").map((u) => (u.company || "").trim().toLowerCase()));
  const rosterDrivers = allDrivers.filter((n) => !loginDriverNames.has((n || "").trim().toLowerCase()));

  const removeDriver = async (name) => {
    if (!window.confirm(`Remove driver "${name}" from the roster? They'll no longer be assignable on orders.`)) return;
    setBusy(true); setMsg(null);
    try {
      await deleteDriver(name);
      setMsg({ ok: true, text: `Removed driver "${name}".` });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const sendText = async () => {
    setSending(true);
    try {
      const r = await staffTextInvite(invite.email, invite.text);
      setSent(true);
      setMsg({ ok: true, text: `Text sent to ${invite.email} (${r.to}).` });
    } catch (e) {
      setMsg({ ok: false, text: `Couldn't send: ${e.message}` });
    } finally {
      setSending(false);
    }
  };

  const inCls = "w-full rounded-lg px-3 py-2 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><User size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Logins · staff, sales, customers, drivers</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
          {/* current logins */}
          <div className="text-white/50 text-xs uppercase tracking-wide mb-2">Office logins ({staff.length}) — tap to reset</div>
          {staff.length === 0 ? (
            <div className="text-white/40 text-sm py-4 text-center mb-3" style={{ background: NAVY, borderRadius: 12 }}>No logins yet — add your first below.</div>
          ) : (
            <div className="mb-4">
              {staff.map((u) => (
                <div key={u.email} className="flex items-center justify-between rounded-lg px-3 py-2 mb-1.5" style={{ background: NAVY, border: `1px solid ${editing && email.trim().toLowerCase() === u.email ? ORANGE : "rgba(255,255,255,0.06)"}` }}>
                  <button onClick={() => pick(u)} className="min-w-0 flex-1 text-left">
                    <div className="text-white text-sm font-semibold truncate flex items-center gap-2" style={{ fontFamily: C.cond }}>
                      {u.email}
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0" style={u.role === "staff" ? { background: ORANGE + "22", color: ORANGE } : u.role === "sales" ? { background: "#c77dff22", color: "#c77dff" } : u.role === "customer" ? { background: GREEN + "22", color: GREEN } : u.role === "driver" ? { background: ORANGE_HOT + "22", color: ORANGE_HOT } : { background: "#6aa9ff22", color: "#6aa9ff" }}>{u.role === "staff" ? "OPERATOR" : u.role === "sales" ? "SALES" : u.role === "customer" ? "ADMIN" : u.role === "driver" ? "DRIVER" : "WORKER"}</span>
                    </div>
                    {(u.company || u.project) && (
                      <div className="text-white/55 text-xs truncate flex items-center gap-1" style={{ fontFamily: C.body }}><Building2 size={11} color={ORANGE} /> {[u.company, u.project].filter(Boolean).join(" · ")}</div>
                    )}
                    {u.role === "driver" && u.pin && (
                      <div className="text-xs truncate flex items-center gap-1" style={{ color: ORANGE_HOT, fontFamily: C.body }}><KeyRound size={11} /> Sign-in PIN {u.pin}</div>
                    )}
                    <div className="text-white/40 text-xs truncate flex items-center gap-1">{u.phone ? <><Phone size={11} /> {u.phone}</> : "No phone on file"}</div>
                  </button>
                  {u.role === "driver" && (() => {
                    const name = (u.company || "").trim();
                    const existingPin = pumpPinMap[name.toLowerCase()];
                    const editing = pinEditName === name;
                    return (
                      <div className="shrink-0 ml-2 flex items-center gap-1">
                        {editing ? (
                          <>
                            <input value={pinEditValue} onChange={(e) => setPinEditValue(e.target.value.replace(/\D/g,"").slice(0,4))} inputMode="numeric" maxLength={4} placeholder="PIN" className="w-16 rounded-lg px-2 py-1 text-sm text-center text-white outline-none" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,170,60,0.5)", fontFamily: C.body }} />
                            <button onClick={() => savePin(name)} disabled={pinBusy || pinEditValue.length !== 4} className="p-1.5 rounded-lg active:scale-90 disabled:opacity-40" style={{ background: "#4caf5022" }}><Check size={14} color="#4caf50" /></button>
                            <button onClick={() => { setPinEditName(null); setPinEditValue(""); }} className="p-1.5 rounded-lg active:scale-90" style={{ background: "rgba(255,255,255,0.06)" }}><X size={14} color="rgba(255,255,255,0.4)" /></button>
                          </>
                        ) : (
                          <button onClick={() => { setPinEditName(name); setPinEditValue(existingPin || ""); }} title="Set pump PIN" className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold active:scale-90" style={{ background: existingPin ? "#4caf5018" : "rgba(255,255,255,0.06)", color: existingPin ? "#4caf50" : "rgba(255,255,255,0.4)", border: `1px solid ${existingPin ? "#4caf5033" : "rgba(255,255,255,0.1)"}` }}>
                            <KeyRound size={11} />Pump {existingPin || "PIN"}
                          </button>
                        )}
                      </div>
                    );
                  })()}
                  <button onClick={() => remove(u.email)} disabled={busy} title="Remove login" className="p-1.5 rounded-lg shrink-0 ml-1 active:scale-90 disabled:opacity-50" style={{ background: "rgba(239,83,80,0.12)" }}>
                    <Trash2 size={15} color="#ff8a85" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* name-only drivers (assignable, no login) */}
          {rosterDrivers.length > 0 && (
            <div className="mb-4">
              <div className="text-white/50 text-xs uppercase tracking-wide mb-2">Drivers without a login ({rosterDrivers.length})</div>
              {rosterDrivers.map((n) => {
                const existingPin = pumpPinMap[n.toLowerCase()];
                const editing = pinEditName === n;
                return (
                  <div key={n} className="flex items-center justify-between rounded-lg px-3 py-2 mb-1.5" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.06)" }}>
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{n}</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0" style={{ background: ORANGE_HOT + "22", color: ORANGE_HOT }}>DRIVER · NO LOGIN</span>
                    </div>
                    <div className="shrink-0 flex items-center gap-1">
                      {editing ? (
                        <>
                          <input value={pinEditValue} onChange={(e) => setPinEditValue(e.target.value.replace(/\D/g,"").slice(0,4))} inputMode="numeric" maxLength={4} placeholder="PIN" className="w-16 rounded-lg px-2 py-1 text-sm text-center text-white outline-none" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,170,60,0.5)", fontFamily: C.body }} />
                          <button onClick={() => savePin(n)} disabled={pinBusy || pinEditValue.length !== 4} className="p-1.5 rounded-lg active:scale-90 disabled:opacity-40" style={{ background: "#4caf5022" }}><Check size={14} color="#4caf50" /></button>
                          <button onClick={() => { setPinEditName(null); setPinEditValue(""); }} className="p-1.5 rounded-lg active:scale-90" style={{ background: "rgba(255,255,255,0.06)" }}><X size={14} color="rgba(255,255,255,0.4)" /></button>
                        </>
                      ) : (
                        <button onClick={() => { setPinEditName(n); setPinEditValue(existingPin || ""); }} title="Set pump PIN" className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold active:scale-90" style={{ background: existingPin ? "#4caf5018" : "rgba(255,255,255,0.06)", color: existingPin ? "#4caf50" : "rgba(255,255,255,0.4)", border: `1px solid ${existingPin ? "#4caf5033" : "rgba(255,255,255,0.1)"}` }}>
                          <KeyRound size={11} />Pump {existingPin || "PIN"}
                        </button>
                      )}
                      <button onClick={() => fillDriverLogin(n)} disabled={busy} title="Give this driver a login & password" className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold active:scale-90 disabled:opacity-50" style={{ background: ORANGE + "22", color: ORANGE, border: `1px solid ${ORANGE}` }}>
                        <KeyRound size={11} /> Add login
                      </button>
                      <button onClick={() => removeDriver(n)} disabled={busy} title="Remove driver" className="p-1.5 rounded-lg shrink-0 ml-1 active:scale-90 disabled:opacity-50" style={{ background: "rgba(239,83,80,0.12)" }}>
                        <Trash2 size={15} color="#ff8a85" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* add / reset form */}
          <div className="rounded-xl p-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>
            <div className="flex items-center justify-between mb-2">
              <div className="text-white text-sm font-semibold" style={{ fontFamily: C.cond }}>{editing ? `Reset ${email}` : "Add a login"}</div>
              {editing && <button onClick={reset} className="text-xs font-semibold" style={{ color: ORANGE, fontFamily: C.body }}>+ New</button>}
            </div>
            {/* role toggle — both Worker and Admin are tied to one company; an
                Admin also sees that company's billing. Existing full operators
                (staff) are shown read-only so they aren't downgraded by accident. */}
            {editing && role === "staff" ? (
              <div className="mb-2 text-xs font-semibold px-2.5 py-1.5 rounded-lg" style={{ background: ORANGE + "22", color: ORANGE, border: `1px solid ${ORANGE}`, fontFamily: C.body }}>Operator — full office access (all companies + billing)</div>
            ) : (
              <div className="flex items-center gap-2 mb-2">
                <button onClick={() => setRole("staff")} className="flex-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg" style={{ background: role === "staff" ? ORANGE + "22" : NAVY_DEEP, color: role === "staff" ? ORANGE : "rgba(255,255,255,0.5)", border: `1px solid ${role === "staff" ? ORANGE : "rgba(255,255,255,0.12)"}` }}>Operator — full office</button>
                <button onClick={() => setRole("sales")} className="flex-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg" style={{ background: role === "sales" ? "#c77dff22" : NAVY_DEEP, color: role === "sales" ? "#c77dff" : "rgba(255,255,255,0.5)", border: `1px solid ${role === "sales" ? "#c77dff" : "rgba(255,255,255,0.12)"}` }}>Sales</button>
                <button onClick={() => setRole("worker")} className="flex-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg" style={{ background: role === "worker" ? "#6aa9ff22" : NAVY_DEEP, color: role === "worker" ? "#6aa9ff" : "rgba(255,255,255,0.5)", border: `1px solid ${role === "worker" ? "#6aa9ff" : "rgba(255,255,255,0.12)"}` }}>Worker</button>
                <button onClick={() => setRole("customer")} className="flex-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg" style={{ background: role === "customer" ? GREEN + "22" : NAVY_DEEP, color: role === "customer" ? GREEN : "rgba(255,255,255,0.5)", border: `1px solid ${role === "customer" ? GREEN : "rgba(255,255,255,0.12)"}` }}>Admin</button>
                <button onClick={() => setRole("driver")} className="flex-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg" style={{ background: role === "driver" ? ORANGE_HOT + "22" : NAVY_DEEP, color: role === "driver" ? ORANGE_HOT : "rgba(255,255,255,0.5)", border: `1px solid ${role === "driver" ? ORANGE_HOT : "rgba(255,255,255,0.12)"}` }}>Driver</button>
              </div>
            )}
            {role === "worker" && !editing && (
              <button type="button" onClick={fillWorker} className="w-full mb-2 rounded-lg py-2 flex items-center justify-center gap-1.5 text-xs font-bold active:scale-[0.98] transition-transform" style={{ background: "#6aa9ff22", color: "#6aa9ff", border: "1px solid #6aa9ff", fontFamily: C.body }}>
                <KeyRound size={13} /> Auto-generate login (no email/password to type)
              </button>
            )}
            {role === "driver" && (
              <>
                <input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="driver's name — must match the name on their orders (e.g. Rodney)" className={inCls + " mb-2"} style={inSt} />
                <div className="flex items-center gap-2 mb-1">
                  <input value={loginPin} onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" maxLength={6} placeholder={editing ? "sign-in PIN (blank = keep current)" : "4–6 digit sign-in PIN"} className={inCls + " flex-1 tracking-[0.3em]"} style={inSt} />
                  <button type="button" onClick={() => setLoginPin(randPin())} className="rounded-lg px-3 py-2 text-xs font-bold shrink-0 active:scale-95" style={{ background: ORANGE_HOT + "22", color: ORANGE_HOT, border: `1px solid ${ORANGE_HOT}`, fontFamily: C.body }}>Generate</button>
                </div>
                <p className="text-white/45 text-xs mb-2">The driver types this PIN to sign in on the tablet — no email or password needed. (Leave blank to instead set an email + password login below.)</p>
              </>
            )}
            <input value={email} onChange={(e) => setEmail(e.target.value)} disabled={editing} placeholder={role === "driver" ? "email (optional — only for an email/tap-link login)" : "email"} autoComplete="off" className={inCls + " mb-2 disabled:opacity-60"} style={inSt} />
            {!(role === "driver" && !email.trim() && !editing) && (
              <input value={pw} onChange={(e) => setPw(e.target.value)} placeholder={editing ? "new password — leave blank to keep current" : "password (min 6 characters)"} autoComplete="new-password" className={inCls + " mb-2"} style={inSt} />
            )}
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="cell phone (for the invite text)" className={inCls + " mb-2"} style={inSt} />
            {(role === "worker" || role === "customer") && (
              <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className={inCls + " mb-2"} style={inSt}>
                <option value="">— company they belong to (required) —</option>
                {companies.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
            {role === "driver" && !email.trim() && !loginPin.trim() && !editing && (
              <p className="text-white/45 text-xs mb-2 -mt-1">No PIN and no email = a name-only driver: assignable on orders, but no truck-tablet login. Add a PIN (above) or an email to give them the driver app.</p>
            )}
            {role !== "driver" && <input value={project} onChange={(e) => setProject(e.target.value)} placeholder="project / job (optional)" className={inCls + " mb-1"} style={inSt} />}
            <p className="text-white/35 text-xs mb-2">{role === "staff" ? "An operator has full access — all companies, the dispatch board, and billing." : role === "sales" ? "A salesperson sees every customer's current and upcoming orders and the customer price list, and can place and change orders. No dispatch board, costs, billing or logins." : role === "customer" ? "An admin manages one company's account — orders, tracking, AND billing — for that company only. No other companies, no dispatch board." : role === "driver" ? "A driver uses the truck tablet — today's deliveries assigned to them, the batch ticket, and customer sign-off. No board, no billing, no other companies." : "A worker sees one company's orders + delivery tracking — no billing, no other companies, no dispatch board."}</p>
            {(() => {
              const pinDigits = role === "driver" ? loginPin.replace(/\D/g, "") : "";
              const driverPinOnly = role === "driver" && !email.trim() && pinDigits.length >= 4;   // PIN login, no email/password needed
              const driverNoLogin = role === "driver" && !email.trim() && !pinDigits && !editing;   // name-only roster
              const disabled = busy
                || (role === "driver" && !driverName.trim())
                || (pinDigits.length > 0 && (pinDigits.length < 4 || pinDigits.length > 6))
                || (!driverNoLogin && !driverPinOnly && !email.trim())
                || (!driverNoLogin && !driverPinOnly && !editing && pw.length < 6)
                || (pw.length > 0 && pw.length < 6)
                || ((role === "worker" || role === "customer") && !companyId);
              return (
                <button onClick={submit} disabled={disabled} className="w-full rounded-lg py-2 flex items-center justify-center gap-2 text-sm font-bold active:scale-[0.98] transition-transform disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>
                  {busy ? <Loader2 size={15} className="animate-spin" /> : driverNoLogin ? <Plus size={15} /> : <KeyRound size={15} />} {editing ? "Save changes" : driverNoLogin ? "Add driver (no login)" : "Create login"}
                </button>
              );
            })()}
          </div>

          {msg && (
            <div className="rounded-lg px-3 py-2 mt-3 text-xs" style={{ background: msg.ok ? GREEN + "1a" : "rgba(239,83,80,0.12)", color: msg.ok ? GREEN : "#ff8a85" }}>{msg.text}</div>
          )}

          {invite && (
            <div className="rounded-xl p-3 mt-2" style={{ background: NAVY, border: `1px solid ${ORANGE}` }}>
              <div className="text-white text-sm font-semibold" style={{ fontFamily: C.cond }}>Send the invite to {invite.email}</div>
              <div className="text-white/45 text-xs mb-2" style={{ fontFamily: C.body }}>Phone on file: {invite.phone || "none"}</div>
              <div className="flex gap-2">
                {smsAuto ? (
                  invite.sms ? (
                    <button onClick={sendText} disabled={sending || sent} className="flex-1 rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm font-bold active:scale-[0.98] transition-transform disabled:opacity-60" style={{ background: GREEN, color: NAVY_DEEP, fontFamily: C.body }}>
                      {sending ? <Loader2 size={14} className="animate-spin" /> : sent ? <CheckCircle2 size={14} /> : <Send size={14} />} {sent ? "Sent" : sending ? "Sending…" : "Send text"}
                    </button>
                  ) : (
                    <div className="flex-1 rounded-lg py-2 text-center text-xs text-white/40" style={{ fontFamily: C.body }}>No phone on file</div>
                  )
                ) : !IS_MOBILE ? (
                  <button onClick={() => { copyAndOpenMessages(invite.text); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="flex-1 rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm font-bold active:scale-[0.98] transition-transform" style={{ background: GREEN, color: NAVY_DEEP, fontFamily: C.body }}>
                    <Send size={14} /> Copy & open Messages
                  </button>
                ) : invite.sms ? (
                  <a href={`sms:${invite.sms}?body=${encodeURIComponent(invite.text)}`} className="flex-1 rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm font-bold active:scale-[0.98] transition-transform" style={{ background: GREEN, color: NAVY_DEEP, fontFamily: C.body }}>
                    <Send size={14} /> Text invite
                  </a>
                ) : (
                  <div className="flex-1 rounded-lg py-2 text-center text-xs text-white/40" style={{ fontFamily: C.body }}>No phone on file</div>
                )}
                <button onClick={() => { navigator.clipboard?.writeText(invite.text); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="flex-1 rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm font-semibold active:scale-[0.98] transition-transform" style={{ background: NAVY_DEEP, color: "#fff", border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }}>
                  {copied ? <CheckCircle2 size={14} color={GREEN} /> : <Download size={14} />} {copied ? "Copied" : "Copy text"}
                </button>
              </div>
              {invite.quickLink && (
                <button onClick={() => { navigator.clipboard?.writeText(invite.quickLink); setLinkCopied(true); setTimeout(() => setLinkCopied(false), 1500); }} className="w-full mt-2 rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm font-semibold active:scale-[0.98] transition-transform" style={{ background: "#6aa9ff22", color: "#6aa9ff", border: "1px solid #6aa9ff", fontFamily: C.body }}>
                  {linkCopied ? <CheckCircle2 size={14} color={GREEN} /> : <KeyRound size={14} />} {linkCopied ? "Link copied" : "Copy tap-to-login link"}
                </button>
              )}
              <div className="text-white/35 text-[11px] mt-2" style={{ fontFamily: C.body }}>{invite.isWorker ? "The tap-to-login link opens the app already signed in — no email or password to type. Anyone with the link can open this worker view, so share it only with your crew." : smsAuto ? "\"Send text\" texts them automatically from your business number." : !IS_MOBILE ? "Copies the message and opens Google Messages (paired to your dispatch phone) — paste it into a new text. Sent from your dispatch number." : "\"Text invite\" opens your phone's messaging app with the message ready — just hit send."}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Staff modal: manage the Knowledge Center — upload PDFs (title + file) and
// remove them. The library is shared; every worker/admin sees it in their app.
function ManageDocsModal({ onClose }) {
  const [docs, setDocs] = useState([]);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const fileRef = useRef(null);

  const load = async () => { try { setDocs(await getDocs()); } catch (e) { setMsg({ ok: false, text: e.message }); } };
  useEffect(() => { load(); }, []);

  const upload = async () => {
    if (!file) { setMsg({ ok: false, text: "Choose a PDF first." }); return; }
    const t = title.trim() || file.name.replace(/\.pdf$/i, "");   // default the title to the file name
    setBusy(true); setMsg(null);
    try {
      await uploadDoc(t, file);
      setMsg({ ok: true, text: `Uploaded "${t}".` });
      setTitle(""); setFile(null); if (fileRef.current) fileRef.current.value = "";
      await load();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };

  const remove = async (d) => {
    if (!window.confirm(`Remove "${d.title}" from the Knowledge Center?`)) return;
    setBusy(true); setMsg(null);
    try { await deleteDoc(d.id); await load(); } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };

  const inCls = "w-full rounded-lg px-3 py-2 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><BookOpen size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Knowledge Center</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
          <div className="text-white/50 text-xs uppercase tracking-wide mb-2">Library ({docs.length}) — visible to all workers &amp; admins</div>
          {docs.length === 0 ? (
            <div className="text-white/40 text-sm py-4 text-center mb-3" style={{ background: NAVY, borderRadius: 12 }}>No documents yet — add your first below.</div>
          ) : (
            <div className="mb-4">
              {docs.map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-lg px-3 py-2 mb-1.5" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.06)" }}>
                  <button onClick={() => openDoc(d.id).catch((e) => alert(e.message))} className="min-w-0 flex-1 text-left flex items-center gap-2">
                    <FileText size={15} color={ORANGE} className="shrink-0" />
                    <span className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{d.title}</span>
                  </button>
                  <button onClick={() => remove(d)} disabled={busy} title="Remove" className="p-1.5 rounded-lg shrink-0 ml-2 active:scale-90 disabled:opacity-50" style={{ background: "rgba(239,83,80,0.12)" }}><Trash2 size={15} color="#ff8a85" /></button>
                </div>
              ))}
            </div>
          )}
          <div className="rounded-xl p-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>
            <div className="text-white text-sm font-semibold mb-2" style={{ fontFamily: C.cond }}>Add a document (PDF)</div>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional — defaults to file name)" className={inCls + " mb-2"} style={inSt} />
            <input ref={fileRef} type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="w-full text-xs text-white/70 mb-2 file:mr-3 file:rounded-lg file:border-0 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:bg-white/10 file:text-white" style={{ fontFamily: C.body }} />
            <button onClick={upload} disabled={busy || !file} className="w-full rounded-lg py-2 flex items-center justify-center gap-2 text-sm font-bold active:scale-[0.98] transition-transform disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? <Loader2 size={15} className="animate-spin" /> : <UploadCloud size={15} />} Upload</button>
          </div>
          {msg && <div className="rounded-lg px-3 py-2 mt-3 text-xs" style={{ background: msg.ok ? GREEN + "1a" : "rgba(239,83,80,0.12)", color: msg.ok ? GREEN : "#ff8a85" }}>{msg.text}</div>}
        </div>
      </div>
    </div>
  );
}

// Staff modal: the cement & slag tracker. Two parts — silo gauges (on-hand =
// opening + received − used) up top, and a tabbed body for the receiving log
// (reconcile against supplier invoices) and the mix-design table (lb/yd that
// drive the silo draw-down). Operator/office only.
const t1 = (n) => (n == null ? "—" : (Math.round(n * 10) / 10).toLocaleString());   // tons, 1 dp
const money = (n) => (n == null ? "" : `$${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
// An amount in a material's own unit: tons to 1 dp, lb/oz as whole numbers.
const amt = (n, unit) => (n == null ? "—" : (unit === "ton" ? Math.round(n * 10) / 10 : Math.round(n)).toLocaleString());

function SiloCard({ m, onSaved }) {
  const [edit, setEdit] = useState(false);       // capacity / reorder / cost setup
  const [tonsMode, setTonsMode] = useState(false); // manual "set current tons" override
  const [f, setF] = useState({});
  const [tons, setTons] = useState("");
  const [busy, setBusy] = useState(false);
  const openSetup = () => { setF({ capacity_tons: m.capacity_tons || "", reorder_tons: m.reorder_tons || "", cost_rate: m.cost_rate || "" }); setEdit(true); setTonsMode(false); };
  const openTons = () => { setTons(m.on_hand_tons != null ? String(Math.round(m.on_hand_tons * 10) / 10) : ""); setTonsMode(true); setEdit(false); };
  const saveSetup = async () => {
    setBusy(true);
    try {
      await updateMaterial(m.id, {
        capacity_tons: Number(f.capacity_tons) || 0, reorder_tons: Number(f.reorder_tons) || 0,
        cost_rate: Number(f.cost_rate) || 0,
      });
      setEdit(false); onSaved && onSaved();
    } catch (e) { alert(e.message); } finally { setBusy(false); }
  };
  // Manual override: pin the silo to the counted tons as of today. The backend treats
  // this as the new baseline (opening + counted_on), so batch-ticket draw-down resumes
  // from this number going forward.
  const saveTons = async () => {
    setBusy(true);
    try {
      await updateMaterial(m.id, { on_hand_tons: Number(tons) || 0, counted_on: localToday() });
      setTonsMode(false); onSaved && onSaved();
    } catch (e) { alert(e.message); } finally { setBusy(false); }
  };
  const pct = m.pct != null ? m.pct : (m.capacity_tons ? Math.max(0, Math.min(1, m.on_hand_tons / m.capacity_tons)) : null);
  const barColor = m.low ? "#ff8a4d" : (pct != null && pct < 0.15 ? "#ff8a4d" : GREEN);
  const inCls = "w-full rounded-lg px-2 py-1.5 text-sm text-white outline-none";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  return (
    <div className="rounded-xl p-3.5" style={{ background: NAVY, border: `1px solid ${m.low ? "#ff8a4d" : "rgba(255,255,255,0.08)"}` }}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-white font-bold" style={{ fontFamily: C.cond }}>{m.name}</span>
        {m.low && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1" style={{ background: "#ff8a4d22", color: "#ff8a4d" }}><AlertTriangle size={11} /> REORDER</span>}
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className="text-3xl font-bold" style={{ fontFamily: C.cond, color: m.low ? "#ff8a4d" : "#fff" }}>{t1(m.on_hand_tons)}</span>
        <span className="text-white/50 text-sm">ton{m.capacity_tons ? ` / ${t1(m.capacity_tons)}` : ""}</span>
      </div>
      <div className="h-2 rounded-full mt-1.5 mb-2 overflow-hidden" style={{ background: NAVY_DEEP }}>
        <div className="h-full rounded-full" style={{ width: `${pct != null ? Math.round(pct * 100) : 0}%`, background: barColor }} />
      </div>
      <div className="flex items-center justify-between text-[11px] text-white/50" style={{ fontFamily: C.body }}>
        <span>+{t1(m.received_tons)} received · −{t1(m.used_amount)} used{m.cost > 0 ? ` · ${money(m.cost)}` : ""}</span>
        <div className="flex items-center gap-2">
          <button onClick={tonsMode ? () => setTonsMode(false) : openTons} className="font-semibold" style={{ color: ORANGE }}>{tonsMode ? "Cancel" : "Set tons"}</button>
          <span className="text-white/20">·</span>
          <button onClick={edit ? () => setEdit(false) : openSetup} className="font-semibold" style={{ color: "rgba(255,255,255,0.55)" }}>{edit ? "Cancel" : "Set up"}</button>
        </div>
      </div>
      {m.used_amount > 0 && (
        <div className="text-[10px] text-white/35 mt-0.5" style={{ fontFamily: C.body }}>
          drawn down {t1(m.used_amount)} ton from batch tickets{m.cost_rate > 0 ? ` · @ ${money(m.cost_rate)}/ton` : ""}
        </div>
      )}
      {tonsMode && (
        <div className="mt-2.5 pt-2.5 grid grid-cols-1 gap-2" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
          <label className="text-[10px] text-white/45 uppercase tracking-wide">Tons in silo right now<input type="number" autoFocus value={tons} onChange={(e) => setTons(e.target.value)} className={inCls} style={inSt} /></label>
          <div className="text-[10px] text-white/35 leading-snug">Sets the silo to this exact amount as of today. Batch-ticket deliveries keep drawing it down from here.</div>
          <button onClick={saveTons} disabled={busy} className="rounded-lg py-1.5 text-sm font-bold active:scale-[0.98] disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? "Saving…" : "Set current tons"}</button>
        </div>
      )}
      {edit && (
        <div className="mt-2.5 pt-2.5 grid grid-cols-2 gap-2" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
          <label className="text-[10px] text-white/45 uppercase tracking-wide">Capacity (ton)<input type="number" value={f.capacity_tons} onChange={(e) => setF({ ...f, capacity_tons: e.target.value })} className={inCls} style={inSt} /></label>
          <label className="text-[10px] text-white/45 uppercase tracking-wide">Reorder at (ton)<input type="number" value={f.reorder_tons} onChange={(e) => setF({ ...f, reorder_tons: e.target.value })} className={inCls} style={inSt} /></label>
          <label className="text-[10px] text-white/45 uppercase tracking-wide col-span-2">Cost ($/ton)<input type="number" value={f.cost_rate} onChange={(e) => setF({ ...f, cost_rate: e.target.value })} className={inCls} style={inSt} /></label>
          <div className="col-span-2 text-[10px] text-white/35 leading-snug">Capacity sizes the gauge; reorder flags the silo when it runs low. To correct the on-hand amount, use "Set tons". Cost = actual tons used × $/ton.</div>
          <button onClick={saveSetup} disabled={busy} className="col-span-2 rounded-lg py-1.5 text-sm font-bold active:scale-[0.98] disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? "Saving…" : "Save silo"}</button>
        </div>
      )}
    </div>
  );
}

// A non-silo material (gravel, sand, admixtures): tracked by ACTUAL batched usage off
// completed orders' tickets + cost only — no on-hand balance. Edit the cost rate (and
// optionally a start date) inline.
function UsageCard({ m, onSaved }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const open = () => { setF({ cost_rate: m.cost_rate || "", counted_on: m.counted_on || "" }); setEdit(true); };
  const save = async () => {
    setBusy(true);
    try {
      await updateMaterial(m.id, { cost_rate: Number(f.cost_rate) || 0, counted_on: f.counted_on || null });
      setEdit(false); onSaved && onSaved();
    } catch (e) { alert(e.message); } finally { setBusy(false); }
  };
  const inCls = "w-full rounded-lg px-2 py-1.5 text-sm text-white outline-none";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  return (
    <div className="rounded-xl p-3.5" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-white font-bold" style={{ fontFamily: C.cond }}>{m.name}</span>
        <button onClick={edit ? () => setEdit(false) : open} className="text-[11px] font-semibold" style={{ color: ORANGE }}>{edit ? "Cancel" : "Set rate"}</button>
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className="text-3xl font-bold" style={{ fontFamily: C.cond, color: "#fff" }}>{amt(m.used_amount, m.unit)}</span>
        <span className="text-white/50 text-sm">{m.unit} used</span>
      </div>
      <div className="flex items-center justify-between text-[11px] mt-1.5" style={{ fontFamily: C.body }}>
        <span className="font-semibold" style={{ color: m.cost > 0 ? GREEN : "rgba(255,255,255,0.4)" }}>{m.cost > 0 ? money(m.cost) : "—"}</span>
        <span className="text-white/40">{m.cost_rate > 0 ? `${money(m.cost_rate)}/${m.unit}` : `set $/${m.unit}`}</span>
      </div>
      {edit && (
        <div className="mt-2.5 pt-2.5 grid grid-cols-2 gap-2" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
          <label className="text-[10px] text-white/45 uppercase tracking-wide">Cost ($/{m.unit})<input type="number" value={f.cost_rate} onChange={(e) => setF({ ...f, cost_rate: e.target.value })} className={inCls} style={inSt} /></label>
          <label className="text-[10px] text-white/45 uppercase tracking-wide">Count from<input type="date" value={f.counted_on} onChange={(e) => setF({ ...f, counted_on: e.target.value })} className={inCls} style={inSt} /></label>
          <div className="col-span-2 text-[10px] text-white/35 leading-snug">Usage = actual {m.unit} batched on completed orders' tickets{m.counted_on ? "" : " (all-time unless you set a start date)"}. Cost = used × $/{m.unit}.</div>
          <button onClick={save} disabled={busy} className="col-span-2 rounded-lg py-1.5 text-sm font-bold active:scale-[0.98] disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? "Saving…" : "Save"}</button>
        </div>
      )}
    </div>
  );
}

// The photo strip for one receipt — fetches each attached photo as an authed blob
// and shows thumbnails (tap to open full, X to remove), plus an "Add" camera tile.
function ReceiptPhotos({ receipt, onChanged }) {
  const [urls, setUrls] = useState({});   // name -> object URL
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const names = receipt.photos || [];
  useEffect(() => {
    let live = true; const made = [];
    (async () => {
      for (const name of names) {
        try {
          const u = await fetchReceiptPhotoUrl(receipt.id, name);
          if (!live) { URL.revokeObjectURL(u); return; }
          made.push(u); setUrls((m) => ({ ...m, [name]: u }));
        } catch { /* skip a missing photo */ }
      }
    })();
    return () => { live = false; made.forEach((u) => URL.revokeObjectURL(u)); };
  }, [receipt.id, names.join(",")]);

  const add = async (e) => {
    const files = Array.from(e.target.files || []); if (!files.length) return;
    setBusy(true);
    try { for (const f of files) await uploadReceiptPhoto(receipt.id, f); if (onChanged) await onChanged(); }
    catch (err) { alert(err.message); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  const remove = async (name) => {
    if (!window.confirm("Remove this attachment?")) return;
    setBusy(true);
    try { await deleteReceiptPhoto(receipt.id, name); if (onChanged) await onChanged(); }
    catch (err) { alert(err.message); } finally { setBusy(false); }
  };
  const isPdf = (name) => /\.pdf$/i.test(name);
  return (
    <div className="flex flex-wrap items-center gap-2 py-2">
      {names.map((name) => (
        <div key={name} className="relative">
          {!urls[name] ? (
            <div className="h-16 w-16 rounded-lg flex items-center justify-center" style={{ background: NAVY }}><Loader2 size={14} className="animate-spin text-white/40" /></div>
          ) : isPdf(name) ? (
            <button onClick={() => window.open(urls[name], "_blank")} title="Open PDF" className="h-16 w-16 rounded-lg flex flex-col items-center justify-center gap-1 cursor-pointer" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)" }}>
              <FileText size={20} color={ORANGE} /><span className="text-[9px] font-semibold text-white/70">PDF</span>
            </button>
          ) : (
            <img src={urls[name]} alt="delivery" onClick={() => window.open(urls[name], "_blank")} className="h-16 w-16 object-cover rounded-lg cursor-pointer" style={{ border: "1px solid rgba(255,255,255,0.15)" }} />
          )}
          <button onClick={() => remove(name)} title="Remove" className="absolute -top-1.5 -right-1.5 rounded-full p-0.5 active:scale-90" style={{ background: "#ff5a52" }}><X size={11} color="#fff" /></button>
        </div>
      ))}
      <button onClick={() => fileRef.current?.click()} disabled={busy} className="h-16 w-16 rounded-lg flex flex-col items-center justify-center gap-0.5 active:scale-95 disabled:opacity-50" style={{ background: NAVY, border: "1px dashed rgba(255,255,255,0.25)" }}>
        {busy ? <Loader2 size={15} className="animate-spin text-white/50" /> : <><Camera size={16} color={ORANGE} /><span className="text-[9px] text-white/50">Add</span></>}
      </button>
      <input ref={fileRef} type="file" accept="image/*,application/pdf,.pdf" multiple onChange={add} className="hidden" />
    </div>
  );
}

// Cement/slag purchase orders inside the Materials tab. Create an auto-numbered PO
// (AB-CEM-NNNN) to email the supplier, track Open/Partial/Received from deliveries,
// and reconcile each delivery's invoice — all wired into the receiving log.
const PO_STATUS_STYLE = {
  Open: { bg: ORANGE + "22", fg: ORANGE }, Partial: { bg: "#f59e0b22", fg: "#f59e0b" },
  Received: { bg: GREEN + "22", fg: GREEN }, Closed: { bg: "#ffffff14", fg: "rgba(255,255,255,0.6)" },
  Cancelled: { bg: "#ef444422", fg: "#ff8a85" },
};
function POPanel({ materials }) {
  const [pos, setPos] = useState(null);
  const [receipts, setReceipts] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const matName = (id) => materials.find((m) => m.id === id)?.name || "—";
  const blankPO = { vendor: "", material_id: materials[0]?.id ?? "", tons_ordered: "", fob_price: "", freight_terms: "Vendor Delivered", freight_cost: "", expected: localToday(), dest: "", notes: "" };
  const [poForm, setPoForm] = useState(blankPO);
  const blankDel = { tons: "", received_on: localToday(), invoice_no: "", ticket_no: "", supplier: "", unit_cost: "" };
  const [delForm, setDelForm] = useState(blankDel);

  const load = async () => {
    try { const [p, rc] = await Promise.all([getPOs(), getReceipts()]); setPos(p); setReceipts(rc); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  useEffect(() => { load(); }, []);

  const inCls = "w-full rounded-lg px-2.5 py-2 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };

  const createPo = async () => {
    if (!poForm.vendor.trim()) { setMsg({ ok: false, text: "Enter the vendor." }); return; }
    if (!(Number(poForm.tons_ordered) > 0)) { setMsg({ ok: false, text: "Enter tons ordered." }); return; }
    setBusy(true); setMsg(null);
    try {
      const po = await createPO({
        vendor: poForm.vendor.trim(), material_id: poForm.material_id ? Number(poForm.material_id) : null,
        tons_ordered: Number(poForm.tons_ordered), fob_price: poForm.fob_price === "" ? null : Number(poForm.fob_price),
        freight_terms: poForm.freight_terms, freight_cost: poForm.freight_cost === "" ? null : Number(poForm.freight_cost),
        expected: poForm.expected || null, dest: poForm.dest.trim() || null, notes: poForm.notes.trim() || null,
      });
      setShowNew(false); setPoForm(blankPO);
      setMsg({ ok: true, text: `Created ${po.po_number} — email it to ${po.vendor}.` });
      await load();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };
  const logDelivery = async (po) => {
    if (!(Number(delForm.tons) > 0)) { setMsg({ ok: false, text: "Enter tons received." }); return; }
    if (!po.material_id) { setMsg({ ok: false, text: "Set a material on this PO first." }); return; }
    setBusy(true); setMsg(null);
    try {
      await addReceipt({
        material_id: po.material_id, received_on: delForm.received_on || localToday(), tons: Number(delForm.tons),
        supplier: (delForm.supplier || po.vendor).trim() || null, ticket_no: delForm.ticket_no.trim() || null,
        invoice_no: delForm.invoice_no.trim() || null, unit_cost: delForm.unit_cost === "" ? null : Number(delForm.unit_cost),
        po_id: po.id,
      });
      setDelForm(blankDel);
      setMsg({ ok: true, text: "Delivery logged against " + po.po_number + "." });
      await load();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };
  const setStatus = async (po, status) => { try { await editPO(po.id, { status }); await load(); } catch (e) { setMsg({ ok: false, text: e.message }); } };
  const toggleMatched = async (r) => { try { await editReceipt(r.id, { invoice_matched: !r.invoice_matched }); await load(); } catch (e) { setMsg({ ok: false, text: e.message }); } };
  const removePo = async (po) => { if (!window.confirm("Delete " + po.po_number + "? Its deliveries stay in the receiving log but unlink.")) return; try { await deletePO(po.id); await load(); } catch (e) { setMsg({ ok: false, text: e.message }); } };

  // Plain-text purchase order for emailing to the vendor (company letterhead +
  // the PO's material, tons, price, freight, destination, date and notes).
  const poEmailText = (po) => {
    const L = [
      "AUSSIEBLOCK READY MIX",
      "4264 S. Jackson St, San Angelo, TX 76903",
      "(325) 213-5315",
      "",
      `PURCHASE ORDER   ${po.po_number}`,
    ];
    const d = (po.created_at || "").slice(0, 10);
    L.push(`Date: ${orderDateUS(d) || d || ""}`);
    L.push("", `Vendor:     ${po.vendor}`, "", `Material:   ${matName(po.material_id)}`,
      `Quantity:   ${t1(po.tons_ordered)} tons`);
    if (po.fob_price != null) L.push(`FOB price:  ${money(po.fob_price)} / ton`);
    if (po.freight_terms) {
      let ft = po.freight_terms;
      if (po.freight_terms === "Vendor Delivered" && po.freight_cost) ft += ` (${money(po.freight_cost)}/ton)`;
      L.push(`Freight:    ${ft}`);
    }
    if (po.dest) L.push(`Deliver to: ${po.dest}`);
    if (po.expected) L.push(`Needed by:  ${orderDateUS(po.expected) || po.expected}`);
    if (po.committed) L.push("", `Estimated total: ${money(po.committed)}  (${t1(po.tons_ordered)} tons @ ${money(po.unit_all)}/ton)`);
    if (po.notes) L.push("", `Notes: ${po.notes}`);
    L.push("", "Please confirm receipt of this order and the expected delivery date.",
      "", "Thank you,", "Aussieblock Ready Mix", "dispatch@aussie-block.com");
    return L.join("\n");
  };
  const emailPO = (po) => {
    const subject = `Purchase Order ${po.po_number} — Aussieblock Ready Mix`;
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(poEmailText(po))}`;
  };
  const copyPO = async (po) => {
    const text = poEmailText(po);
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
      setMsg({ ok: true, text: `${po.po_number} text copied — paste it into your email.` });
    } catch (e) { setMsg({ ok: false, text: "Couldn't copy: " + (e.message || "") }); }
  };

  if (!pos) return <div className="text-white/50 text-sm py-6 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading POs…</div>;

  return (
    <>
      <button onClick={() => setShowNew((v) => !v)} className="w-full rounded-lg py-2 mb-3 flex items-center justify-center gap-2 text-sm font-bold active:scale-[0.99]" style={{ background: ORANGE, color: NAVY_DEEP }}>
        <Plus size={15} /> {showNew ? "Cancel" : "New purchase order"}
      </button>
      {showNew && (
        <div className="rounded-xl p-3 mb-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>
          <div className="text-white text-sm font-semibold mb-2" style={{ fontFamily: C.cond }}>New PO — number is assigned automatically</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <input placeholder="Vendor *" value={poForm.vendor} onChange={(e) => setPoForm({ ...poForm, vendor: e.target.value })} className={inCls} style={inSt} />
            <select value={poForm.material_id} onChange={(e) => setPoForm({ ...poForm, material_id: e.target.value })} className={inCls} style={inSt}>
              <option value="">Material…</option>
              {materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <input type="number" placeholder="Tons *" value={poForm.tons_ordered} onChange={(e) => setPoForm({ ...poForm, tons_ordered: e.target.value })} className={inCls} style={inSt} />
            <input type="number" placeholder="$/ton FOB" value={poForm.fob_price} onChange={(e) => setPoForm({ ...poForm, fob_price: e.target.value })} className={inCls} style={inSt} />
            <select value={poForm.freight_terms} onChange={(e) => setPoForm({ ...poForm, freight_terms: e.target.value })} className={inCls} style={inSt}>
              <option>Vendor Delivered</option><option>Self Pickup</option>
            </select>
            {poForm.freight_terms === "Vendor Delivered" && <input type="number" placeholder="Freight $/ton" value={poForm.freight_cost} onChange={(e) => setPoForm({ ...poForm, freight_cost: e.target.value })} className={inCls} style={inSt} />}
            <input type="date" value={poForm.expected} onChange={(e) => setPoForm({ ...poForm, expected: e.target.value })} className={inCls} style={inSt} />
            <input placeholder="Silo / destination" value={poForm.dest} onChange={(e) => setPoForm({ ...poForm, dest: e.target.value })} className={inCls} style={inSt} />
            <input placeholder="Notes" value={poForm.notes} onChange={(e) => setPoForm({ ...poForm, notes: e.target.value })} className={inCls} style={inSt} />
          </div>
          <button onClick={createPo} disabled={busy} className="w-full mt-2 rounded-lg py-2 flex items-center justify-center gap-2 text-sm font-bold active:scale-[0.98] disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Create PO</button>
        </div>
      )}
      {pos.length === 0 ? (
        <div className="text-white/40 text-sm py-6 text-center" style={{ background: NAVY, borderRadius: 12 }}>No purchase orders yet. Tap “New purchase order”.</div>
      ) : pos.map((po) => {
        const st = PO_STATUS_STYLE[po.status] || PO_STATUS_STYLE.Open;
        const pct = po.tons_ordered ? Math.min((po.received_tons / po.tons_ordered) * 100, 100) : 0;
        const open = expanded === po.id;
        const dels = receipts.filter((r) => r.po_id === po.id);
        return (
          <div key={po.id} className="rounded-xl mb-2 overflow-hidden" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
            <button onClick={() => { setExpanded(open ? null : po.id); setDelForm(blankDel); }} className="w-full text-left p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-white font-bold text-sm" style={{ fontFamily: C.cond }}>{po.po_number} · {matName(po.material_id)}</div>
                  <div className="text-white/45 text-xs truncate">{po.vendor}{po.expected ? " · exp " + (orderDateUS(po.expected) || po.expected) : ""}</div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0" style={{ background: st.bg, color: st.fg }}>{po.status}</span>
              </div>
              <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.1)" }}><div className="h-full rounded-full" style={{ width: pct + "%", background: ORANGE }} /></div>
              <div className="flex justify-between text-[11px] mt-1 text-white/55">
                <span>{t1(po.received_tons)} / {t1(po.tons_ordered)} t{po.committed ? " · " + money(po.committed) : ""}</span>
                <span style={{ color: po.deliveries > 0 && po.fully_matched ? GREEN : "rgba(255,255,255,0.55)" }}>{po.deliveries > 0 ? `invoices ${po.invoices_matched}/${po.deliveries}` : "no deliveries"}</span>
              </div>
            </button>
            {open && (
              <div className="px-3 pb-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                {dels.length > 0 && (
                  <div className="mt-2 mb-2">
                    {dels.map((r) => (
                      <div key={r.id} className="flex items-center gap-2 text-xs py-1.5" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
                        <span className="text-white/70 whitespace-nowrap">{r.received_on}</span>
                        <span className="text-white font-semibold">{t1(r.tons)} t</span>
                        <span className="text-white/45 truncate flex-1">{r.invoice_no ? "inv " + r.invoice_no : "no invoice"}{r.ticket_no ? " · tkt " + r.ticket_no : ""}</span>
                        <button onClick={() => toggleMatched(r)} title="Invoice reconciled" className="inline-flex items-center justify-center w-5 h-5 rounded active:scale-90 shrink-0" style={{ background: r.invoice_matched ? GREEN : "transparent", border: `1px solid ${r.invoice_matched ? GREEN : "rgba(255,255,255,0.25)"}` }}>{r.invoice_matched && <Check size={12} color={NAVY_DEEP} />}</button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="text-white/45 text-[11px] uppercase tracking-wide mt-2 mb-1">Log a delivery on this PO</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <input type="number" placeholder="Tons" value={delForm.tons} onChange={(e) => setDelForm({ ...delForm, tons: e.target.value })} className={inCls} style={inSt} />
                  <input type="date" value={delForm.received_on} onChange={(e) => setDelForm({ ...delForm, received_on: e.target.value })} className={inCls} style={inSt} />
                  <input placeholder="Invoice #" value={delForm.invoice_no} onChange={(e) => setDelForm({ ...delForm, invoice_no: e.target.value })} className={inCls} style={inSt} />
                  <input placeholder="Ticket #" value={delForm.ticket_no} onChange={(e) => setDelForm({ ...delForm, ticket_no: e.target.value })} className={inCls} style={inSt} />
                  <input type="number" placeholder="$/ton (optional)" value={delForm.unit_cost} onChange={(e) => setDelForm({ ...delForm, unit_cost: e.target.value })} className={inCls} style={inSt} />
                  <button onClick={() => logDelivery(po)} disabled={busy} className="rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm font-bold active:scale-[0.98] disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Log</button>
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                  <button onClick={() => emailPO(po)} className="text-xs px-2.5 py-1 rounded-lg active:scale-95 inline-flex items-center gap-1 font-bold" style={{ background: ORANGE, color: NAVY_DEEP }}><Send size={13} /> Email vendor</button>
                  <button onClick={() => copyPO(po)} className="text-xs px-2.5 py-1 rounded-lg text-white/70 active:scale-95 inline-flex items-center gap-1" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }}><ClipboardList size={13} /> Copy text</button>
                  {po.raw_status !== "closed" && <button onClick={() => setStatus(po, "closed")} className="text-xs px-2.5 py-1 rounded-lg text-white/70 active:scale-95" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }}>Close</button>}
                  {po.raw_status !== "cancelled" && <button onClick={() => setStatus(po, "cancelled")} className="text-xs px-2.5 py-1 rounded-lg active:scale-95" style={{ background: NAVY_DEEP, border: "1px solid rgba(239,83,80,0.4)", color: "#ff8a85" }}>Cancel PO</button>}
                  {po.raw_status !== "open" && <button onClick={() => setStatus(po, "open")} className="text-xs px-2.5 py-1 rounded-lg text-white/70 active:scale-95" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }}>Reopen</button>}
                  <button onClick={() => removePo(po)} title="Delete PO" className="ml-auto text-xs px-2 py-1 rounded-lg active:scale-95" style={{ background: NAVY_DEEP, border: "1px solid rgba(239,83,80,0.4)", color: "#ff8a85" }}><Trash2 size={13} /></button>
                </div>
                {po.notes && <div className="text-white/45 text-[11px] mt-2">{po.notes}</div>}
              </div>
            )}
          </div>
        );
      })}
      {msg && <div className="rounded-lg px-3 py-2 mt-3 text-xs" style={{ background: msg.ok ? GREEN + "1a" : "rgba(239,83,80,0.12)", color: msg.ok ? GREEN : "#ff8a85" }}>{msg.text}</div>}
    </>
  );
}

// Flash the browser-tab title while `count` > 0 so a new message grabs attention
// even from another tab. Alternates the real title with an alert line every ~1s,
// and restores it when the count clears (message read) or the component unmounts.
function useTitleFlash(count, text) {
  useEffect(() => {
    if (!count) return;
    const orig = document.title;
    let on = false;
    const id = setInterval(() => { on = !on; document.title = on ? `🔴 ${text}` : orig; }, 1000);
    return () => { clearInterval(id); document.title = orig; };
  }, [count, text]);
}

// Play the message chime whenever the unread count RISES (a new message arrived
// between polls). The first observed value is taken as a baseline so we never
// chime for messages that were already unread when the app loaded.
function useUnreadChime(count) {
  const prev = useRef(null);
  useEffect(() => {
    if (prev.current === null) { prev.current = count; return; }
    if (count > prev.current) messageChime();
    prev.current = count;
  }, [count]);
}

// Dispatch ↔ driver chat. Left column = driver list (roster ∪ anyone with a
// thread) with unread badges; right column = the selected thread + compose box.
// Polls the threads list every 8s, and the open thread every 5s, so a reply
// shows up without a manual refresh.
// A chat photo: fetched as an authed blob (the GET needs the bearer token, so a
// plain <img src> won't work). Shows a thumbnail; tap to open full size.
function MsgImage({ id }) {
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let alive = true, made = null;
    fetchMessageImageUrl(id).then((u) => { if (alive) { made = u; setUrl(u); } }).catch(() => alive && setErr(true));
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [id]);
  if (err) return <div className="text-xs opacity-60" style={{ fontFamily: C.body }}>Photo unavailable</div>;
  if (!url) return <div className="w-40 h-40 rounded-lg flex items-center justify-center" style={{ background: "rgba(0,0,0,0.15)" }}><Loader2 size={18} className="animate-spin opacity-60" /></div>;
  return (
    <button onClick={() => window.open(url, "_blank")} className="block active:scale-95 transition-transform">
      <img src={url} alt="photo" className="rounded-lg max-w-[15rem] max-h-[15rem] object-cover" />
    </button>
  );
}

function MessagesModal({ onClose }) {
  const roster = useContext(DriversContext);
  const [threads, setThreads] = useState([]);
  const [sel, setSel] = useState(null);   // selected driver name
  const [msgs, setMsgs] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef(null);

  const loadThreads = async () => {
    try { const r = await getMessageThreads(); setThreads(r.threads || []); } catch { /* keep prior */ }
  };
  const loadThread = async (drv) => {
    if (!drv) return;
    try { const r = await getMessageThread(drv); setMsgs(r.messages || []); } catch { /* keep prior */ }
  };

  useEffect(() => { loadThreads(); const t = setInterval(loadThreads, 8000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!sel) return;
    loadThread(sel);
    const t = setInterval(() => loadThread(sel), 5000);
    return () => clearInterval(t);
  }, [sel]);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [msgs]);

  // Driver list: roster names first, then anyone who has a thread but isn't on it.
  const byDriver = {}; threads.forEach((t) => { byDriver[t.driver] = t; });
  const names = [...new Set([...(roster || []), ...threads.map((t) => t.driver)])];

  const fileRef = useRef(null);
  const send = async () => {
    const body = draft.trim();
    if (!body || !sel || busy) return;
    setBusy(true);
    try {
      const m = await sendMessage(sel, body);
      setMsgs((xs) => [...xs, m]); setDraft("");
      loadThreads();
    } catch (e) { alert(e.message || "Couldn't send"); }
    setBusy(false);
  };
  const sendPhoto = async (file) => {
    if (!file || !sel || busy) return;
    setBusy(true);
    try {
      const m = await sendMessagePhoto(sel, file, draft.trim());
      setMsgs((xs) => [...xs, m]); setDraft("");
      loadThreads();
    } catch (e) { alert(e.message || "Couldn't send photo"); }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-4xl h-[85vh] rounded-2xl overflow-hidden flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 shrink-0" style={{ background: NAVY, borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
          <div className="flex items-center gap-2"><MessageSquare size={18} color={ORANGE} /><span className="text-white text-lg font-bold" style={{ fontFamily: C.cond }}>Messages</span></div>
          <button onClick={onClose} className="p-1.5 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="flex-1 min-h-0 flex">
          {/* driver list */}
          <div className="w-56 shrink-0 overflow-y-auto" style={{ borderRight: "1px solid rgba(255,255,255,0.1)" }}>
            {names.length === 0 && <div className="text-white/40 text-sm p-4" style={{ fontFamily: C.body }}>No drivers yet.</div>}
            {names.map((n) => {
              const t = byDriver[n];
              const active = sel === n;
              return (
                <button key={n} onClick={() => setSel(n)} className="w-full text-left px-4 py-3 active:scale-[0.99]" style={{ background: active ? "rgba(245,158,11,0.14)" : "transparent", borderBottom: "1px solid rgba(255,255,255,0.06)", borderLeft: active ? `3px solid ${ORANGE}` : "3px solid transparent" }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{n}</span>
                    {t && t.unread > 0 && <span className="shrink-0 text-[11px] font-bold rounded-full px-1.5 py-0.5" style={{ background: ORANGE, color: NAVY_DEEP }}>{t.unread}</span>}
                  </div>
                  {t && t.last && <div className="text-white/45 text-xs truncate mt-0.5" style={{ fontFamily: C.body }}>{t.last}</div>}
                </button>
              );
            })}
          </div>
          {/* thread + compose */}
          <div className="flex-1 min-w-0 flex flex-col">
            {!sel ? (
              <div className="flex-1 flex items-center justify-center text-white/40 text-sm" style={{ fontFamily: C.body }}>Pick a driver to start chatting.</div>
            ) : (
              <>
                <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-2">
                  {msgs.length === 0 && <div className="text-white/40 text-sm text-center my-auto" style={{ fontFamily: C.body }}>No messages yet — say hello to {sel}.</div>}
                  {msgs.map((m) => (
                    <div key={m.id} className={"max-w-[75%] rounded-2xl px-3 py-2 " + (m.from_dispatch ? "self-end" : "self-start")} style={{ background: m.from_dispatch ? ORANGE : NAVY, color: m.from_dispatch ? NAVY_DEEP : "#fff", border: m.from_dispatch ? "none" : "1px solid rgba(255,255,255,0.12)" }}>
                      {m.has_image && <div className={m.body ? "mb-1.5" : ""}><MsgImage id={m.id} /></div>}
                      {m.body && <div className="text-sm whitespace-pre-wrap break-words" style={{ fontFamily: C.body }}>{m.body}</div>}
                      <div className="text-[10px] opacity-60 mt-0.5" style={{ fontFamily: C.body }}>{fmtDateTime(m.at)}</div>
                    </div>
                  ))}
                </div>
                <div className="shrink-0 p-3 flex items-end gap-2" style={{ borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) sendPhoto(f); }} />
                  <button onClick={() => fileRef.current?.click()} disabled={busy} title="Send a photo" className="shrink-0 rounded-xl p-2.5 active:scale-95 disabled:opacity-40" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", color: ORANGE }}><Camera size={17} /></button>
                  <textarea value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} rows={1} placeholder={`Message ${sel}…`} className="flex-1 rounded-xl px-3 py-2.5 text-sm text-white resize-none outline-none" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body, maxHeight: "8rem" }} />
                  <button onClick={send} disabled={busy || !draft.trim()} className="rounded-xl px-4 py-2.5 text-sm font-bold active:scale-95 flex items-center gap-1.5 disabled:opacity-40" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}><Send size={15} /> Send</button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function MaterialsModal({ onClose }) {
  const [tab, setTab] = useState("inventory");
  const [summary, setSummary] = useState({ materials: [], unmapped_mixes: [] });
  const [receipts, setReceipts] = useState([]);
  const [msg, setMsg] = useState(null);
  const today = localToday();
  const blank = { material_id: "", received_on: today, supplier: "", tons: "", ticket_no: "", invoice_no: "", unit_cost: "" };
  const [form, setForm] = useState(blank);
  const [formPhotos, setFormPhotos] = useState([]);   // photos to attach to the delivery being logged
  const [openPhotos, setOpenPhotos] = useState(null);   // receipt id whose photo strip is expanded
  const [editId, setEditId] = useState(null);           // receipt id being edited inline
  const [editForm, setEditForm] = useState({});
  const [busy, setBusy] = useState(false);
  // Usage filters: a completed-date window (day or range) + a single-material focus.
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [matFilter, setMatFilter] = useState("all");

  const load = async () => {
    try {
      const [sm, rc] = await Promise.all([getMaterials({ from, to }), getReceipts()]);
      setSummary(sm); setReceipts(rc);
      setForm((f) => ({ ...f, material_id: f.material_id || (sm.materials[0]?.id ?? "") }));
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  useEffect(() => { load(); }, [from, to]);   // refetch usage when the date window changes

  const matName = (id) => summary.materials.find((m) => m.id === id)?.name || "";
  const allSilos = summary.materials.filter((m) => m.track_inventory);
  const dateActive = !!(from || to);
  const matSel = (list) => (matFilter === "all" ? list : list.filter((m) => m.id === Number(matFilter)));
  const silos = matSel(allSilos);
  const usage = matSel(summary.materials.filter((m) => !m.track_inventory));
  const windowLabel = dateActive
    ? `${from ? (orderDateUS(from) || from) : "start"} – ${to ? (orderDateUS(to) || to) : "today"}`
    : "";

  const logDelivery = async () => {
    if (!form.material_id) { setMsg({ ok: false, text: "Pick a material." }); return; }
    if (!(Number(form.tons) > 0)) { setMsg({ ok: false, text: "Enter the tons received." }); return; }
    setBusy(true); setMsg(null);
    try {
      const r = await addReceipt({
        material_id: Number(form.material_id), received_on: form.received_on || today,
        tons: Number(form.tons), supplier: form.supplier.trim() || null,
        ticket_no: form.ticket_no.trim() || null, invoice_no: form.invoice_no.trim() || null,
        unit_cost: form.unit_cost === "" ? null : Number(form.unit_cost),
      });
      if (formPhotos.length && r?.id) {
        for (const f of formPhotos) { try { await uploadReceiptPhoto(r.id, f); } catch { /* keep going */ } }
      }
      setForm({ ...blank, material_id: form.material_id, received_on: form.received_on });
      setFormPhotos([]);
      setMsg({ ok: true, text: `Delivery logged${formPhotos.length ? ` with ${formPhotos.length} file${formPhotos.length > 1 ? "s" : ""}` : ""}.` });
      await load();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };

  const toggleMatched = async (r) => {
    try { await editReceipt(r.id, { invoice_matched: !r.invoice_matched }); await load(); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  const removeReceipt = async (r) => {
    if (!window.confirm(`Delete this ${r.material} delivery (${t1(r.tons)} ton${r.supplier ? ", " + r.supplier : ""})?`)) return;
    try { await deleteReceipt(r.id); await load(); } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  const startEdit = (r) => {
    setOpenPhotos(null);
    setEditId(r.id);
    setEditForm({ received_on: r.received_on || today, supplier: r.supplier || "", tons: r.tons ?? "",
      ticket_no: r.ticket_no || "", invoice_no: r.invoice_no || "", unit_cost: r.unit_cost ?? "" });
  };
  const saveEdit = async (r) => {
    if (!(Number(editForm.tons) > 0)) { setMsg({ ok: false, text: "Enter the tons." }); return; }
    setBusy(true); setMsg(null);
    try {
      const uc = editForm.unit_cost === "" || editForm.unit_cost == null ? null : Number(editForm.unit_cost);
      const tons = Number(editForm.tons);
      await editReceipt(r.id, {
        received_on: editForm.received_on || today, tons,
        supplier: editForm.supplier.trim() || null,
        ticket_no: editForm.ticket_no.trim() || null,
        invoice_no: editForm.invoice_no.trim() || null,
        unit_cost: uc, total_cost: uc == null ? null : Math.round(tons * uc * 100) / 100,
      });
      setEditId(null); setMsg({ ok: true, text: "Delivery updated." }); await load();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };

  const inCls = "w-full rounded-lg px-2.5 py-2 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-2xl rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><Layers size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Materials</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
          <div className="flex gap-2 mb-4">
            {[["inventory", "Inventory"], ["pos", "Purchase orders"]].map(([k, label]) => (
              <button key={k} onClick={() => setTab(k)} className="rounded-lg px-3 py-1.5 text-sm font-semibold active:scale-95 transition-transform" style={tab === k ? { background: ORANGE, color: NAVY_DEEP } : { background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.12)" }}>{label}</button>
            ))}
          </div>
          {tab === "pos" && <POPanel materials={summary.materials} />}
          {tab === "inventory" && (<>
          {/* usage filters: material + completed-date window */}
          <div className="rounded-xl p-3 mb-4 flex flex-wrap items-center gap-2" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>
            <span className="text-white/45 text-[11px] uppercase tracking-wide shrink-0" style={{ fontFamily: C.body }}>Show usage for</span>
            <select value={matFilter} onChange={(e) => setMatFilter(e.target.value)} className="rounded-lg px-2 py-1.5 text-xs text-white outline-none" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}>
              <option value="all">All materials</option>
              {summary.materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <CalendarDays size={14} className="shrink-0" style={{ color: ORANGE }} />
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" className="rounded-lg px-2 py-1.5 text-xs outline-none" style={{ background: NAVY_DEEP, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />
            <span className="text-white/40 text-xs shrink-0" style={{ fontFamily: C.body }}>to</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" className="rounded-lg px-2 py-1.5 text-xs outline-none" style={{ background: NAVY_DEEP, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />
            {(dateActive || matFilter !== "all") && <button onClick={() => { setFrom(""); setTo(""); setMatFilter("all"); }} className="text-white/45 text-xs px-2 py-1 rounded-lg active:scale-95 shrink-0" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}>Clear</button>}
            <div className="basis-full text-[10px] text-white/35 leading-snug">
              {dateActive ? `Usage shown is what was batched on orders completed ${windowLabel}. Silo on-hand always reflects the live balance.` : "Usage is all-time (from each material's start date). Pick a day or range to narrow it."}
            </div>
          </div>
          {/* cement & slag silos */}
          {silos.length > 0 && (
            <div className="grid grid-cols-2 gap-3 mb-4">
              {silos.map((m) => <SiloCard key={m.id} m={m} onSaved={load} />)}
            </div>
          )}
          {/* aggregates & admixtures — actual usage + cost (no silo) */}
          {usage.length > 0 && (
            <div className="mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-white/55 text-xs font-semibold uppercase tracking-wide" style={{ fontFamily: C.body }}>Aggregates &amp; admixtures · {dateActive ? `used ${windowLabel}` : "actual used"}</span>
                {summary.total_cost > 0 && <span className="text-xs" style={{ color: GREEN, fontFamily: C.body }}>total material cost {money(summary.total_cost)}</span>}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {usage.map((m) => <UsageCard key={m.id} m={m} onSaved={load} />)}
              </div>
            </div>
          )}
          <div className="text-white/55 text-xs font-semibold uppercase tracking-wide mb-3" style={{ fontFamily: C.body }}>Receiving log</div>

          <>
              {/* log a delivery */}
              <div className="rounded-xl p-3 mb-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>
                <div className="text-white text-sm font-semibold mb-2" style={{ fontFamily: C.cond }}>Log an incoming delivery</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <select value={form.material_id} onChange={(e) => setForm({ ...form, material_id: Number(e.target.value) })} className={inCls} style={inSt}>
                    {allSilos.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                  <input type="date" value={form.received_on} onChange={(e) => setForm({ ...form, received_on: e.target.value })} className={inCls} style={inSt} />
                  <input type="number" placeholder="Tons" value={form.tons} onChange={(e) => setForm({ ...form, tons: e.target.value })} className={inCls} style={inSt} />
                  <input placeholder="Supplier" value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} className={inCls} style={inSt} />
                  <input placeholder="Ticket #" value={form.ticket_no} onChange={(e) => setForm({ ...form, ticket_no: e.target.value })} className={inCls} style={inSt} />
                  <input placeholder="Invoice #" value={form.invoice_no} onChange={(e) => setForm({ ...form, invoice_no: e.target.value })} className={inCls} style={inSt} />
                  <input type="number" placeholder="$/ton (optional)" value={form.unit_cost} onChange={(e) => setForm({ ...form, unit_cost: e.target.value })} className={inCls} style={inSt} />
                  <label className="sm:col-span-3 flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm cursor-pointer active:scale-[0.99]" style={{ ...inSt, borderStyle: "dashed" }}>
                    <Camera size={15} color={ORANGE} />
                    <span className="text-white/55">{formPhotos.length ? `${formPhotos.length} file${formPhotos.length > 1 ? "s" : ""} attached` : "Attach delivery ticket — photo or PDF (optional)"}</span>
                    <input type="file" accept="image/*,application/pdf,.pdf" multiple className="hidden" onChange={(e) => setFormPhotos(Array.from(e.target.files || []))} />
                  </label>
                  <button onClick={logDelivery} disabled={busy} className="sm:col-span-3 rounded-lg py-2 flex items-center justify-center gap-2 text-sm font-bold active:scale-[0.98] disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Log delivery</button>
                </div>
              </div>
              {/* receiving log */}
              {receipts.length === 0 ? (
                <div className="text-white/40 text-sm py-4 text-center" style={{ background: NAVY, borderRadius: 12 }}>No deliveries logged yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs" style={{ fontFamily: C.body }}>
                    <thead><tr className="text-white/45 text-left">
                      <th className="py-1.5 pr-2 font-semibold">Date</th><th className="py-1.5 pr-2 font-semibold">Material</th><th className="py-1.5 pr-2 font-semibold">Supplier</th>
                      <th className="py-1.5 pr-2 font-semibold text-right">Tons</th><th className="py-1.5 pr-2 font-semibold">Ticket</th><th className="py-1.5 pr-2 font-semibold">Invoice</th>
                      <th className="py-1.5 pr-2 font-semibold text-right">Cost</th><th className="py-1.5 pr-2 font-semibold text-center">Matched</th><th></th>
                    </tr></thead>
                    <tbody>
                      {receipts.map((r) => (
                        <Fragment key={r.id}>
                          <tr className="text-white/80" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                            <td className="py-1.5 pr-2 whitespace-nowrap">{r.received_on}</td>
                            <td className="py-1.5 pr-2"><span className="px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ background: r.material === "Slag" ? "#6aa9ff22" : ORANGE + "22", color: r.material === "Slag" ? "#6aa9ff" : ORANGE }}>{r.material}</span></td>
                            <td className="py-1.5 pr-2">{r.supplier || "—"}</td>
                            <td className="py-1.5 pr-2 text-right font-semibold text-white">{t1(r.tons)}</td>
                            <td className="py-1.5 pr-2">{r.ticket_no || "—"}</td>
                            <td className="py-1.5 pr-2">{r.invoice_no || "—"}</td>
                            <td className="py-1.5 pr-2 text-right">{r.total_cost != null ? money(r.total_cost) : (r.unit_cost != null ? money(r.unit_cost) + "/t" : "—")}</td>
                            <td className="py-1.5 pr-2 text-center">
                              <button onClick={() => toggleMatched(r)} title="Reconciled against the supplier invoice" className="inline-flex items-center justify-center w-5 h-5 rounded active:scale-90" style={{ background: r.invoice_matched ? GREEN : "transparent", border: `1px solid ${r.invoice_matched ? GREEN : "rgba(255,255,255,0.25)"}` }}>{r.invoice_matched && <Check size={13} color={NAVY_DEEP} />}</button>
                            </td>
                            <td className="py-1.5 text-right whitespace-nowrap">
                              <button onClick={() => setOpenPhotos(openPhotos === r.id ? null : r.id)} title="Delivery ticket photos / PDFs" className="p-1 rounded active:scale-90 inline-flex items-center gap-0.5 align-middle">
                                <Camera size={14} color={(r.photos || []).length ? ORANGE : "rgba(255,255,255,0.4)"} />
                                {(r.photos || []).length > 0 && <span className="text-[10px] font-semibold" style={{ color: ORANGE }}>{r.photos.length}</span>}
                              </button>
                              <button onClick={() => startEdit(r)} title="Edit" className="p-1 rounded active:scale-90 align-middle"><Pencil size={13} color={editId === r.id ? ORANGE : "rgba(255,255,255,0.55)"} /></button>
                              <button onClick={() => removeReceipt(r)} title="Delete" className="p-1 rounded active:scale-90 align-middle"><Trash2 size={13} color="#ff8a85" /></button>
                            </td>
                          </tr>
                          {editId === r.id && (
                            <tr style={{ background: NAVY }}>
                              <td colSpan={9} className="px-2 py-2.5">
                                <div className="text-white/55 text-[11px] uppercase tracking-wide mb-1.5">Edit this {r.material} delivery</div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                  <input type="date" value={editForm.received_on} onChange={(e) => setEditForm({ ...editForm, received_on: e.target.value })} className={inCls} style={inSt} />
                                  <input type="number" placeholder="Tons" value={editForm.tons} onChange={(e) => setEditForm({ ...editForm, tons: e.target.value })} className={inCls} style={inSt} />
                                  <input placeholder="Supplier" value={editForm.supplier} onChange={(e) => setEditForm({ ...editForm, supplier: e.target.value })} className={inCls} style={inSt} />
                                  <input placeholder="Ticket #" value={editForm.ticket_no} onChange={(e) => setEditForm({ ...editForm, ticket_no: e.target.value })} className={inCls} style={inSt} />
                                  <input placeholder="Invoice #" value={editForm.invoice_no} onChange={(e) => setEditForm({ ...editForm, invoice_no: e.target.value })} className={inCls} style={inSt} />
                                  <input type="number" placeholder="$/ton" value={editForm.unit_cost} onChange={(e) => setEditForm({ ...editForm, unit_cost: e.target.value })} className={inCls} style={inSt} />
                                </div>
                                <div className="flex gap-2 mt-2">
                                  <button onClick={() => saveEdit(r)} disabled={busy} className="rounded-lg px-3 py-1.5 text-sm font-bold active:scale-95 inline-flex items-center gap-1.5 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save</button>
                                  <button onClick={() => setEditId(null)} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-white/70 active:scale-95" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }}>Cancel</button>
                                </div>
                              </td>
                            </tr>
                          )}
                          {openPhotos === r.id && (
                            <tr style={{ background: NAVY }}>
                              <td colSpan={9} className="px-2"><ReceiptPhotos receipt={r} onChanged={load} /></td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
          </>
          </>)}

          {msg && <div className="rounded-lg px-3 py-2 mt-3 text-xs" style={{ background: msg.ok ? GREEN + "1a" : "rgba(239,83,80,0.12)", color: msg.ok ? GREEN : "#ff8a85" }}>{msg.text}</div>}
        </div>
      </div>
    </div>
  );
}

// Staff modal: month calendar for delivery planning. Each day cell shows the
// total yards scheduled; clicking a day lists that day's orders (with controls).
// Staff "Past orders" history modal — completed orders, most recent first, each
// a full OrderRow so staff can review and one-tap "Order again".
function PastOrdersModal({ orders, archived, trucks, onStatus, onAssign, onCancel, onEdited, onCreated, onArchived, onDriver, onClose }) {
  const [showArchived, setShowArchived] = useState(false);
  const [q, setQ] = useState("");
  const [openCust, setOpenCust] = useState(null);   // which customer group is expanded
  const base = showArchived ? archived : orders;

  const needle = q.trim().toLowerCase();
  const filtered = base.filter((o) => !needle ||
    [o.customer, o.ref, o.site, o.project, o.mix].some((v) => String(v || "").toLowerCase().includes(needle)));

  // group by customer; customers with the most past orders first
  const groups = {};
  filtered.forEach((o) => { (groups[o.customer || "—"] = groups[o.customer || "—"] || []).push(o); });
  const custNames = Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length || a.localeCompare(b));
  const autoOpen = needle && custNames.length <= 4;   // expand results when the search narrows it down

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)" }} onClick={onClose}>
      <div className="w-full max-w-lg rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><Inbox size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">{showArchived ? "Archived" : "Past orders"} · {filtered.length}</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="px-4 pt-3 pb-1 shrink-0">
          <div className="flex items-center gap-2 mb-3">
            <button onClick={() => { setShowArchived(false); setOpenCust(null); }} className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ background: showArchived ? NAVY : ORANGE + "22", color: showArchived ? "rgba(255,255,255,0.5)" : ORANGE, border: `1px solid ${showArchived ? "rgba(255,255,255,0.12)" : ORANGE}`, fontFamily: C.body }}>Past orders ({orders.length})</button>
            <button onClick={() => { setShowArchived(true); setOpenCust(null); }} className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ background: showArchived ? ORANGE + "22" : NAVY, color: showArchived ? ORANGE : "rgba(255,255,255,0.5)", border: `1px solid ${showArchived ? ORANGE : "rgba(255,255,255,0.12)"}`, fontFamily: C.body }}>Archived ({archived.length})</button>
          </div>
          <div className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)" }}>
            <Search size={15} className="text-white/40 shrink-0" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customer, ticket #, job, mix…" className="bg-transparent outline-none text-sm text-white w-full" style={{ fontFamily: C.body }} />
            {q && <button onClick={() => setQ("")} className="text-white/40 active:scale-90 shrink-0"><X size={14} /></button>}
          </div>
        </div>
        <div className="p-4 pt-2 overflow-y-auto" style={{ fontFamily: C.body }}>
          {custNames.length === 0 ? (
            <div className="text-white/40 text-sm py-8 text-center">{needle ? "No matches." : (showArchived ? "No archived orders." : "No completed orders yet.")}</div>
          ) : (
            custNames.map((name) => {
              const list = groups[name];
              const open = openCust === name || autoOpen;
              return (
                <div key={name} className="mb-2">
                  <button onClick={() => setOpenCust(open && openCust === name ? null : name)} className="w-full flex items-center justify-between rounded-xl px-3 py-2.5 active:scale-[0.99]" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                    <span className="flex items-center gap-2 min-w-0">
                      <Building2 size={15} className="shrink-0" style={{ color: ORANGE }} />
                      <span className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{name}</span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ background: ORANGE + "22", color: ORANGE }}>{list.length}</span>
                      <ChevronRight size={16} className="text-white/40" style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }} />
                    </span>
                  </button>
                  {open && (
                    <div className="mt-2">
                      {list.map((o) => <OrderRow key={o.ref} o={o} trucks={trucks} onStatus={onStatus} onAssign={onAssign} onCancel={onCancel} onEdited={onEdited} onCreated={onCreated} onArchived={onArchived} onDriver={onDriver} />)}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

// Per-customer COST TRACKING (finance only). For every completed order — including
// archived ones, so the history stays complete — it pulls the same pricing the
// Ticket-details panel shows: what we billed the customer (customer.total) and what
// goes to the hauler. The hauler gets the delivery/mileage cost PLUS the short-load
// and back-haul fees (those are billed to the customer but passed through to the
// hauler, not kept by us). Groups it by customer with per-customer + grand totals,
// filterable by a From/To date range, and "Export PDF" opens a clean printable sheet.
// ── Employee time clock ──────────────────────────────────────────────────────
// Bilingual (EN/ES) GPS-gated kiosk for the plant tablet, plus an office Time
// Clock tab: weekly per-employee hours with CSV/print for payroll, employee
// management, and missed-punch fixes.

// tc* date helpers (Monday-start weeks, local dates)
const tcAddDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const tcMonday = (d) => { const x = new Date(d); const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() - wd); x.setHours(0, 0, 0, 0); return x; };
const tcIso = (d) => { const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const tcTime = (iso) => { try { return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); } catch { return "—"; } };
const tcToInput = (iso) => { if (!iso) return ""; const d = new Date(iso); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const tcFromInput = (v) => (v ? new Date(v).toISOString() : null);

// Full-screen kiosk (plant tablet). Enter PIN → clock in / out. Captures GPS on
// every punch; the backend refuses punches outside the yard geofence. On clock-out
// it asks (EN/ES) about lunch: 30 / 60 min or worked through.
function TimeClockKiosk({ onClose, standalone }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(null);       // confirmation / error
  const [outFor, setOutFor] = useState(null);     // clock-out flow: { pin, employee, step: "leaving"|"lunch"|"custom" }
  const [customStr, setCustomStr] = useState(""); // custom lunch minutes typed on the keypad ("" = nothing entered yet)
  const timer = useRef(null);

  const getPos = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("no-geo"));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      reject, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
  const flashFor = (obj, ms = 6000) => { setFlash(obj); clearTimeout(timer.current); timer.current = setTimeout(() => setFlash(null), ms); };

  // punch: clock-in with no opts; clock-out is two-step — first call (no opts) →
  // out_pending → the kiosk asks "leaving for the day?" then lunch, and re-calls
  // with { lunch_minutes, end_of_day }.
  const punch = async ({ lunch_minutes, end_of_day } = {}) => {
    const usePin = outFor ? outFor.pin : pin;
    if (!usePin || usePin.length < 3) { flashFor({ err: true, message: "Enter your PIN", message_es: "Ingrese su PIN" }, 2500); return; }
    setBusy(true);
    let pos;
    try { pos = await getPos(); }
    catch { setBusy(false); flashFor({ err: true, message: "Turn on Location / GPS to punch.", message_es: "Active la ubicación / GPS para marcar." }); return; }
    try {
      const data = await timeclockPunch({ pin: usePin, lat: pos.lat, lng: pos.lng, lunch_minutes, end_of_day });
      if (data.action === "out_pending") { setOutFor({ pin: usePin, employee: data.employee, step: "leaving" }); setBusy(false); return; }
      setOutFor(null); setPin("");
      flashFor({ ok: true, ...data });
    } catch (e) {
      const info = e.info || {};
      setOutFor(null); setPin("");
      flashFor({ err: true, message: info.message || e.message, message_es: info.message_es });
    } finally { setBusy(false); }
  };

  const key = (d) => setPin((p) => (p + d).slice(0, 8));

  return (
    <div className="fixed inset-0 z-[70] flex flex-col" style={{ background: NAVY_DEEP }}>
      <div className="flex items-center justify-between px-5 py-3" style={{ background: ORANGE }}>
        <div className="flex items-center gap-2"><Clock size={20} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-xl font-bold">Time Clock · Reloj</span></div>
        <button onClick={() => { if (!standalone || window.confirm("Sign this tablet out of the time clock?\n¿Cerrar sesión del reloj en esta tableta?")) onClose(); }} className="text-sm font-bold px-3 py-1.5 rounded-lg active:scale-95" style={{ background: NAVY_DEEP, color: ORANGE }}>{standalone ? "Sign out" : "Exit · Salir"}</button>
      </div>
      <div className="flex-1 flex items-center justify-center p-4 overflow-y-auto">
        {flash ? (
          <div className="text-center max-w-md">
            {flash.ok ? (
              <>
                <div className="mx-auto mb-3 rounded-full flex items-center justify-center" style={{ width: 76, height: 76, background: (flash.action === "in" ? GREEN : ORANGE) + "22" }}>
                  <Clock size={38} color={flash.action === "in" ? GREEN : ORANGE} />
                </div>
                <div style={{ fontFamily: C.cond }} className="text-white text-3xl font-bold">{flash.employee}</div>
                <div className="text-2xl font-bold mt-1" style={{ color: flash.action === "in" ? GREEN : ORANGE }}>
                  {flash.action === "in" ? "Clocked IN · Entrada" : "Clocked OUT · Salida"}
                </div>
                <div className="text-white/60 mt-1">{tcTime(flash.at)}{flash.action === "out" && flash.hours != null ? ` · ${flash.hours} hrs` : ""}</div>
                {flash.action === "out" && flash.worked_through_lunch && <div className="mt-2 text-sm font-semibold" style={{ color: WARN }}>Worked through lunch · Trabajó sin almuerzo</div>}
                {flash.action === "out" && flash.lunch_minutes > 0 && <div className="mt-2 text-sm text-white/50">Lunch · Almuerzo: {flash.lunch_minutes} min</div>}
                <button onClick={() => setFlash(null)} className="mt-5 px-8 py-2.5 rounded-xl font-bold active:scale-95" style={{ background: ORANGE, color: NAVY_DEEP }}>OK</button>
              </>
            ) : (
              <>
                <div className="mx-auto mb-3 rounded-full flex items-center justify-center" style={{ width: 76, height: 76, background: "#ef535022" }}><X size={40} color="#ff6b66" /></div>
                <div className="text-white text-xl font-bold">{flash.message}</div>
                {flash.message_es && <div className="text-white/60 text-lg mt-1">{flash.message_es}</div>}
                <button onClick={() => setFlash(null)} className="mt-5 px-8 py-2.5 rounded-xl font-bold active:scale-95" style={{ background: ORANGE, color: NAVY_DEEP }}>OK</button>
              </>
            )}
          </div>
        ) : outFor ? (
          <div className="text-center max-w-md w-full px-4">
            <div style={{ fontFamily: C.cond }} className="text-white text-2xl font-bold">{outFor.employee}</div>
            {outFor.step === "leaving" ? (
              <>
                <div className="text-white text-xl font-bold mt-4">Are you leaving for the day?</div>
                <div className="text-white/60 text-lg">¿Se va por el día?</div>
                <div className="grid grid-cols-2 gap-3 mt-6">
                  <button disabled={busy} onClick={() => setOutFor((o) => ({ ...o, step: "lunch" }))} className="py-6 rounded-2xl text-2xl font-bold active:scale-95 disabled:opacity-50" style={{ background: GREEN + "22", color: GREEN, border: `1px solid ${GREEN}66` }}>Yes · Sí</button>
                  <button disabled={busy} onClick={() => punch({ lunch_minutes: 0, end_of_day: false })} className="py-6 rounded-2xl text-2xl font-bold text-white active:scale-95 disabled:opacity-50" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)" }}>No</button>
                </div>
                <div className="text-white/40 text-xs mt-4 leading-relaxed">“No” clocks you out without lunch (stepping out / leaving early).<br />“No” marca salida sin almuerzo (salió un momento / temprano).</div>
              </>
            ) : outFor.step === "lunch" ? (
              <>
                <div className="text-white text-xl font-bold mt-4">Did you take a lunch today?</div>
                <div className="text-white/60 text-lg">¿Tomó almuerzo hoy?</div>
                <div className="grid grid-cols-2 gap-3 mt-6">
                  <button disabled={busy} onClick={() => punch({ lunch_minutes: 30, end_of_day: true })} className="py-5 rounded-2xl text-2xl font-bold text-white active:scale-95 disabled:opacity-50" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)" }}>30 min</button>
                  <button disabled={busy} onClick={() => punch({ lunch_minutes: 60, end_of_day: true })} className="py-5 rounded-2xl text-2xl font-bold text-white active:scale-95 disabled:opacity-50" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)" }}>60 min · 1 hr</button>
                  <button disabled={busy} onClick={() => punch({ lunch_minutes: 90, end_of_day: true })} className="py-5 rounded-2xl text-2xl font-bold text-white active:scale-95 disabled:opacity-50" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)" }}>90 min</button>
                  <button disabled={busy} onClick={() => punch({ lunch_minutes: 120, end_of_day: true })} className="py-5 rounded-2xl text-2xl font-bold text-white active:scale-95 disabled:opacity-50" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)" }}>2 hr</button>
                </div>
                <button disabled={busy} onClick={() => { setCustomStr(""); setOutFor((o) => ({ ...o, step: "custom" })); }} className="w-full mt-3 py-3.5 rounded-2xl text-lg font-bold active:scale-95 disabled:opacity-50" style={{ background: ORANGE + "22", color: ORANGE, border: `1px solid ${ORANGE}66` }}>Other amount · Otra cantidad</button>
                <button disabled={busy} onClick={() => punch({ lunch_minutes: 0, end_of_day: true })} className="w-full mt-3 py-3.5 rounded-2xl text-lg font-bold active:scale-95 disabled:opacity-50" style={{ background: WARN + "22", color: WARN, border: `1px solid ${WARN}66` }}>Worked through · Sin almuerzo</button>
              </>
            ) : (
              <>
                <div className="text-white text-xl font-bold mt-4">How long was lunch?</div>
                <div className="text-white/60 text-lg">¿Cuánto duró el almuerzo?</div>
                <div className="text-white/40 text-xs mt-1">Type the minutes · Escriba los minutos</div>
                {(() => {
                  const mins = customStr === "" ? 0 : Number(customStr);
                  const fmt = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? (m % 60) + "m" : ""}`.trim() : `${m} min`);
                  const typeDigit = (d) => setCustomStr((c) => { const next = (c + d).replace(/^0+(?=\d)/, ""); return Number(next) > 600 ? c : next; });
                  const nudge = (delta) => setCustomStr((c) => String(Math.max(0, Math.min(600, (c === "" ? 0 : Number(c)) + delta))));
                  const keyCls = "py-3.5 rounded-2xl text-2xl font-bold text-white active:scale-90 disabled:opacity-50";
                  const keySt = { background: NAVY, border: "1px solid rgba(255,255,255,0.1)" };
                  return (
                    <>
                      <div className="flex items-center justify-center gap-3 mt-4">
                        <button disabled={busy} onClick={() => nudge(-5)} className="w-14 h-14 rounded-2xl text-2xl font-bold text-white active:scale-90 disabled:opacity-50" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)" }} title="−5 min">−5</button>
                        <div className="flex-1 h-16 rounded-2xl flex flex-col items-center justify-center" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)" }}>
                          {customStr === "" ? <span className="text-white/25 text-lg">— — —</span> : (
                            <>
                              <div style={{ fontFamily: C.cond }} className="text-white text-3xl font-bold leading-none">{fmt(mins)}</div>
                              {mins >= 60 && <div className="text-white/40 text-xs mt-0.5">{mins} min</div>}
                            </>
                          )}
                        </div>
                        <button disabled={busy} onClick={() => nudge(5)} className="w-14 h-14 rounded-2xl text-2xl font-bold text-white active:scale-90 disabled:opacity-50" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)" }} title="+5 min">+5</button>
                      </div>
                      <div className="grid grid-cols-3 gap-2.5 mt-3">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                          <button key={n} disabled={busy} onClick={() => typeDigit(String(n))} className={keyCls} style={keySt}>{n}</button>
                        ))}
                        <button disabled={busy} onClick={() => setCustomStr((c) => c.slice(0, -1))} className="py-3.5 rounded-2xl text-lg font-bold text-white/70 active:scale-90 disabled:opacity-50" style={keySt}>⌫</button>
                        <button disabled={busy} onClick={() => typeDigit("0")} className={keyCls} style={keySt}>0</button>
                        <button disabled={busy || customStr === "" || mins === 0} onClick={() => punch({ lunch_minutes: mins, end_of_day: true })} className="py-3.5 rounded-2xl font-bold active:scale-90 disabled:opacity-40 flex items-center justify-center" style={{ background: GREEN, color: NAVY_DEEP }} title="Confirm · Confirmar"><Check size={24} /></button>
                      </div>
                      <div className="text-white/40 text-xs mt-3 leading-relaxed">Type the minutes (e.g. 45), then the green check. Max 10 hours.<br />Escriba los minutos (p. ej. 45) y toque el círculo verde.</div>
                    </>
                  );
                })()}
                <button disabled={busy} onClick={() => setOutFor((o) => ({ ...o, step: "lunch" }))} className="w-full mt-2 py-2.5 text-sm text-white/50 active:scale-95">Back · Atrás</button>
              </>
            )}
            {busy && <div className="text-white/50 mt-4 flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> …</div>}
          </div>
        ) : (
          <div className="w-full max-w-xs text-center">
            <div className="text-white/70 text-lg font-semibold">Enter your PIN</div>
            <div className="text-white/40 mb-1">Ingrese su PIN</div>
            <div className="my-3 h-14 rounded-2xl flex items-center justify-center text-3xl tracking-[0.3em] font-bold text-white" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)" }}>
              {pin ? "•".repeat(pin.length) : <span className="text-white/25 text-lg tracking-normal">— — — —</span>}
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <button key={n} disabled={busy} onClick={() => key(String(n))} className="py-4 rounded-2xl text-2xl font-bold text-white active:scale-90 disabled:opacity-50" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>{n}</button>
              ))}
              <button disabled={busy} onClick={() => setPin((p) => p.slice(0, -1))} className="py-4 rounded-2xl text-lg font-bold text-white/70 active:scale-90 disabled:opacity-50" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>⌫</button>
              <button disabled={busy} onClick={() => key("0")} className="py-4 rounded-2xl text-2xl font-bold text-white active:scale-90 disabled:opacity-50" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>0</button>
              <button disabled={busy || pin.length < 3} onClick={() => punch()} className="py-4 rounded-2xl font-bold active:scale-90 disabled:opacity-40 flex items-center justify-center" style={{ background: GREEN, color: NAVY_DEEP }} title="Clock in / out">{busy ? <Loader2 size={22} className="animate-spin" /> : <Check size={24} />}</button>
            </div>
            <div className="text-white/40 text-xs mt-4 leading-relaxed">Tap your PIN, then the green check to clock in or out.<br />Marque su PIN y toque el círculo verde.</div>
          </div>
        )}
      </div>
    </div>
  );
}

// Office Time Clock tab: weekly per-employee hours (CSV + print for payroll),
// employee roster management, and missed-punch fixes. Launches the kiosk too.
function TimeClockModal({ onClose }) {
  const [tab, setTab] = useState("sheet");     // "sheet" | "employees"
  const [kiosk, setKiosk] = useState(false);
  const [weekStart, setWeekStart] = useState(() => tcMonday(new Date()));
  const [entries, setEntries] = useState([]);
  const [emps, setEmps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [expanded, setExpanded] = useState(null);   // employee id expanded
  const [editShift, setEditShift] = useState(null); // { id?, employee_id, clock_in, clock_out, lunch_minutes, note }
  const [savingShift, setSavingShift] = useState(false);
  const [reload, setReload] = useState(0);
  const [empForm, setEmpForm] = useState({ name: "", pin: "", kind: "yard", active: true });
  const [savingEmp, setSavingEmp] = useState(false);
  const KIOSK_EMAIL = "kiosk@aussieblock.com";
  const [kioskPw, setKioskPw] = useState("");
  const [kioskMsg, setKioskMsg] = useState("");
  const [savingKiosk, setSavingKiosk] = useState(false);

  const setupKiosk = async () => {
    if ((kioskPw || "").length < 6) { setKioskMsg("Password must be at least 6 characters."); return; }
    setSavingKiosk(true); setKioskMsg("");
    try { await createStaff(KIOSK_EMAIL, kioskPw, "kiosk"); setKioskMsg(`Saved. Sign the tablet in with ${KIOSK_EMAIL} and this password — it opens straight to the clock.`); setKioskPw(""); }
    catch (e) { setKioskMsg(e.message); } finally { setSavingKiosk(false); }
  };

  const days = Array.from({ length: 7 }, (_, i) => tcAddDays(weekStart, i));
  const weekEnd = days[6];
  const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  useEffect(() => {
    let live = true; setLoading(true);
    const frm = tcIso(tcAddDays(weekStart, -1)), to = tcIso(tcAddDays(weekEnd, 1));   // pad for tz roll
    Promise.all([getTimeEntries({ frm, to }), getEmployees()])
      .then(([es, em]) => { if (live) { setEntries(es || []); setEmps(em || []); setErr(""); } })
      .catch((e) => { if (live) setErr(e.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [weekStart, reload]);

  const inWeek = (iso) => { const k = tcIso(new Date(iso)); return k >= tcIso(weekStart) && k <= tcIso(weekEnd); };

  const byEmp = {};
  entries.forEach((en) => {
    if (!en.clock_in || !inWeek(en.clock_in)) return;
    const g = byEmp[en.employee_id] || (byEmp[en.employee_id] = { name: en.employee, kind: en.kind, days: {}, total: 0, hasOpen: false, hasWT: false });
    const dk = tcIso(new Date(en.clock_in));
    const d = g.days[dk] || (g.days[dk] = { hours: 0, open: false, wt: false, entries: [] });
    d.entries.push(en);
    if (en.hours != null) { d.hours += en.hours; g.total += en.hours; }
    if (en.open) { d.open = true; g.hasOpen = true; }
    if (en.worked_through_lunch) { d.wt = true; g.hasWT = true; }
  });
  emps.filter((e) => e.active).forEach((e) => { if (!byEmp[e.id]) byEmp[e.id] = { name: e.name, kind: e.kind, days: {}, total: 0, hasOpen: false, hasWT: false }; });
  const empRows = Object.entries(byEmp).map(([id, g]) => ({ id: Number(id), ...g })).sort((a, b) => a.name.localeCompare(b.name));
  const grand = empRows.reduce((s, r) => s + r.total, 0);

  const weekLabel = `${weekStart.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${weekEnd.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
  // A day cell exists only when there are punches that day — so a completed shift
  // that nets 0 h still shows "0.00" (never blank), and an open shift shows "open".
  const cellVal = (r, d) => { const c = r.days[tcIso(d)]; if (!c) return ""; if (c.hours) return c.hours.toFixed(2); return c.open ? "open" : "0.00"; };

  const downloadCsv = () => {
    const hdr = ["Employee", ...days.map((d, i) => `${dow[i]} ${d.toLocaleDateString(undefined, { month: "numeric", day: "numeric" })}`), "Total hrs", "Notes"];
    const rows = empRows.map((r) => {
      const cells = days.map((d) => { const c = r.days[tcIso(d)]; return c && c.hours ? c.hours.toFixed(2) : (c && c.open ? "OPEN" : (c ? "0.00" : "")); });
      const notes = [];
      if (r.hasOpen) notes.push("has open shift — not clocked out");
      if (r.hasWT) notes.push("worked through lunch");
      return [r.name, ...cells, r.total.toFixed(2), notes.join("; ")];
    });
    rows.push(["TOTAL", ...days.map(() => ""), grand.toFixed(2), ""]);
    const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = [hdr, ...rows].map((row) => row.map(esc).join(",")).join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `timesheet_${tcIso(weekStart)}_to_${tcIso(weekEnd)}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };

  const printSheet = () => {
    const w = window.open("", "_blank");
    if (!w) { setErr("Allow pop-ups to print."); return; }
    const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    const head = `<tr><th>Employee</th>${days.map((d, i) => `<th class="r">${dow[i]}<br>${d.toLocaleDateString(undefined, { month: "numeric", day: "numeric" })}</th>`).join("")}<th class="r">Total</th></tr>`;
    const body = empRows.map((r) => {
      const cells = days.map((d) => { const c = r.days[tcIso(d)]; return `<td class="r">${c && c.hours ? c.hours.toFixed(2) : (c && c.open ? '<span class="open">open</span>' : (c ? "0.00" : ""))}</td>`; }).join("");
      const note = r.hasWT ? ' <span class="wt">*worked through lunch</span>' : "";
      return `<tr><td>${esc(r.name)}${note}</td>${cells}<td class="r b">${r.total.toFixed(2)}</td></tr>`;
    }).join("");
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Timesheet ${esc(weekLabel)}</title><style>
      body{font-family:Arial,sans-serif;color:#161d27;margin:26px;font-size:13px;}
      .brand{display:flex;align-items:center;gap:14px;border-bottom:3px solid #e7732a;padding-bottom:12px;margin-bottom:6px;}
      .brand-name{font-size:20px;font-weight:bold;letter-spacing:.05em;} .brand-sub{font-size:11px;letter-spacing:.15em;text-transform:uppercase;color:#e7732a;font-weight:bold;}
      h2{font-size:15px;margin:14px 0 8px;} table{width:100%;border-collapse:collapse;margin-top:6px;} th,td{padding:7px 9px;text-align:left;border-bottom:1px solid #e6e8eb;}
      thead th{background:#f6f7f9;font-size:11px;text-transform:uppercase;color:#667;} .r{text-align:right;} .b{font-weight:bold;} tfoot td{border-top:2px solid #c9ced4;font-weight:bold;}
      .open{color:#c47f17;font-weight:bold;} .wt{color:#c0392b;font-size:10px;} .muted{color:#667;font-size:11px;margin-top:10px;}
      button{background:#e7732a;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:14px;cursor:pointer;margin-top:20px;} @media print{button{display:none;}body{margin:0;}}
    </style></head><body>
      <div class="brand"><div><div class="brand-name">AUSSIEBLOCK READY MIX</div><div class="brand-sub">Weekly Timesheet</div></div><div style="margin-left:auto;text-align:right;font-size:12px;color:#667;">${esc(weekLabel)}</div></div>
      <table><thead>${head}</thead><tbody>${body || `<tr><td colspan="9" class="muted">No hours this week.</td></tr>`}</tbody>
      <tfoot><tr><td>TOTAL</td>${days.map(() => "<td></td>").join("")}<td class="r">${grand.toFixed(2)}</td></tr></tfoot></table>
      <div class="muted">Hours = clock-out − clock-in − lunch. “open” = still clocked in (fix before sending). * worked through lunch (no deduction).</div>
      <button onclick="window.print()">Print / Save PDF</button><button onclick="window.close()" style="background:#161d27;margin-left:8px;">Close</button>
    </body></html>`);
    w.document.close();
  };

  const submitEmp = async () => {
    if (!empForm.name.trim() || !empForm.pin.trim()) { setErr("Name and PIN are required."); return; }
    setSavingEmp(true); setErr("");
    try { await saveEmployee(empForm); setEmpForm({ name: "", pin: "", kind: "yard", active: true }); setReload((k) => k + 1); }
    catch (e) { setErr(e.message); } finally { setSavingEmp(false); }
  };
  const removeEmp = async (e) => {
    if (!window.confirm(`Deactivate ${e.name}? Their past hours stay on record; they'll be hidden from the kiosk.`)) return;
    try { await deactivateEmployee(e.id); setReload((k) => k + 1); } catch (er) { setErr(er.message); }
  };
  const purgeEmp = async (e) => {
    if (!window.confirm(`Permanently remove ${e.name}? They have no recorded hours, so this deletes them completely.`)) return;
    try { await removeEmployee(e.id); setReload((k) => k + 1); } catch (er) { setErr(er.message); }
  };
  const saveShift = async () => {
    if (!editShift.clock_in) { setErr("Clock-in time is required."); return; }
    setSavingShift(true); setErr("");
    const body = { employee_id: editShift.employee_id, clock_in: tcFromInput(editShift.clock_in), clock_out: tcFromInput(editShift.clock_out), lunch_minutes: editShift.lunch_minutes, end_of_day: editShift.end_of_day !== false, note: editShift.note || "" };
    try {
      if (editShift.id) await editTimeEntry(editShift.id, body); else await addTimeEntry(body);
      setEditShift(null); setReload((k) => k + 1);
    } catch (e) { setErr(e.message); } finally { setSavingShift(false); }
  };
  const removeShift = async (id) => { if (!window.confirm("Delete this shift?")) return; try { await deleteTimeEntry(id); setEditShift(null); setReload((k) => k + 1); } catch (e) { setErr(e.message); } };

  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", fontFamily: C.body };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4" style={{ background: "rgba(0,0,0,0.7)" }} onClick={onClose}>
      <div className="w-full max-w-3xl rounded-2xl overflow-hidden max-h-[94vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><Clock size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Time Clock</span></div>
          <div className="flex items-center gap-2">
            <button onClick={() => setKiosk(true)} className="text-sm font-bold px-3 py-1.5 rounded-lg active:scale-95 flex items-center gap-1.5" style={{ background: NAVY_DEEP, color: ORANGE }}><Clock size={14} /> Open kiosk</button>
            <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
          </div>
        </div>

        <div className="px-4 pt-3 shrink-0">
          <div className="flex items-center gap-1.5 mb-2">
            <button onClick={() => setTab("sheet")} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full active:scale-95" style={{ background: tab === "sheet" ? ORANGE + "22" : NAVY, color: tab === "sheet" ? ORANGE : "rgba(255,255,255,0.5)", border: `1px solid ${tab === "sheet" ? ORANGE : "rgba(255,255,255,0.12)"}`, fontFamily: C.body }}><CalendarDays size={12} /> Timesheets</button>
            <button onClick={() => setTab("employees")} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full active:scale-95" style={{ background: tab === "employees" ? ORANGE + "22" : NAVY, color: tab === "employees" ? ORANGE : "rgba(255,255,255,0.5)", border: `1px solid ${tab === "employees" ? ORANGE : "rgba(255,255,255,0.12)"}`, fontFamily: C.body }}><User size={12} /> Employees</button>
          </div>
          {err && <div className="rounded-lg px-2.5 py-1.5 text-xs mb-2" style={{ background: "rgba(239,83,80,0.12)", border: "1px solid rgba(239,83,80,0.4)", color: "#ff8a85", fontFamily: C.body }}>{err}</div>}
        </div>

        <div className="p-4 pt-1 overflow-y-auto" style={{ fontFamily: C.body }}>
          {tab === "sheet" ? (
            <>
              <div className="flex items-center gap-2 mb-3">
                <button onClick={() => setWeekStart((w) => tcAddDays(w, -7))} className="p-1.5 rounded-lg active:scale-90" style={{ background: NAVY }}><ChevronLeft size={16} color="#fff" /></button>
                <div className="text-center flex-1"><div style={{ fontFamily: C.cond }} className="text-white text-lg font-bold">{weekLabel}</div><div className="text-white/40 text-[11px]">Week of Monday</div></div>
                <button onClick={() => setWeekStart((w) => tcAddDays(w, 7))} className="p-1.5 rounded-lg active:scale-90" style={{ background: NAVY }}><ChevronRight size={16} color="#fff" /></button>
                <button onClick={() => setWeekStart(tcMonday(new Date()))} className="text-xs font-semibold px-2.5 py-1.5 rounded-lg active:scale-95" style={{ background: NAVY, color: ORANGE }}>This week</button>
              </div>
              <div className="flex items-center gap-2 mb-3">
                <button onClick={downloadCsv} disabled={loading} className="flex-1 flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold active:scale-95 disabled:opacity-40" style={{ background: GREEN, color: NAVY_DEEP }}><Download size={15} /> Download week (CSV)</button>
                <button onClick={printSheet} disabled={loading} className="flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold active:scale-95 disabled:opacity-40" style={{ background: ORANGE, color: NAVY_DEEP }}><FileText size={15} /> Print</button>
              </div>
              {loading ? (
                <div className="text-white/45 text-sm py-8 text-center flex items-center justify-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading hours…</div>
              ) : empRows.length === 0 ? (
                <div className="text-white/40 text-sm py-8 text-center">No employees yet — add them in the Employees tab.</div>
              ) : (
                <>
                  {/* grid header */}
                  <div className="grid gap-1 text-[10px] text-white/40 uppercase tracking-wide mb-1" style={{ gridTemplateColumns: "1.4fr repeat(7, 1fr) 0.9fr" }}>
                    <div>Employee</div>{dow.map((d, i) => <div key={d} className="text-center">{d}<br /><span className="text-white/25">{days[i].getDate()}</span></div>)}<div className="text-right">Total</div>
                  </div>
                  {empRows.map((r) => (
                    <div key={r.id} className="mb-1">
                      <button onClick={() => setExpanded(expanded === r.id ? null : r.id)} className="w-full grid gap-1 items-center rounded-lg px-2 py-2 active:scale-[0.99]" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.07)", gridTemplateColumns: "1.4fr repeat(7, 1fr) 0.9fr" }}>
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{r.name}</span>
                          {r.hasOpen && <span title="Open shift" className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: WARN }} />}
                        </div>
                        {days.map((d, i) => {
                          const c = r.days[tcIso(d)];
                          return <div key={i} className="text-center text-xs" style={{ color: c && c.open ? WARN : c && c.wt ? "#ffd28a" : "rgba(255,255,255,0.8)" }}>{cellVal(r, d) || <span className="text-white/15">·</span>}</div>;
                        })}
                        <div className="text-right text-sm font-bold" style={{ color: ORANGE }}>{Object.keys(r.days).length ? r.total.toFixed(2) : "—"}</div>
                      </button>
                      {expanded === r.id && (
                        <div className="mt-1 mb-2 rounded-lg px-2.5 py-2" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}>
                          {(r.hasWT || r.hasOpen) && (
                            <div className="text-[11px] mb-1.5" style={{ color: WARN }}>{r.hasOpen ? "Has an open shift — clock them out or fix it below. " : ""}{r.hasWT ? "Worked through lunch on a day (no lunch deducted)." : ""}</div>
                          )}
                          {Object.keys(r.days).sort().map((dk) => (
                            <div key={dk} className="mb-1.5">
                              <div className="text-white/45 text-[10px] uppercase tracking-wide">{new Date(dk + "T12:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</div>
                              {r.days[dk].entries.map((en) => (
                                <div key={en.id} className="flex items-center justify-between gap-2 py-0.5">
                                  <span className="text-white/80 text-xs">
                                    {tcTime(en.clock_in)} → {en.clock_out ? tcTime(en.clock_out) : <span style={{ color: WARN }}>open</span>}
                                    <span className="text-white/40"> · {en.open ? "—" : `${en.hours?.toFixed(2)} h`}{en.clock_out ? ` · ${en.worked_through_lunch ? "worked through lunch" : en.end_of_day === false ? "left early (no lunch)" : "lunch " + (en.lunch_minutes || 0) + "m"}` : ""}</span>
                                  </span>
                                  <button onClick={() => setEditShift({ id: en.id, employee_id: r.id, clock_in: tcToInput(en.clock_in), clock_out: tcToInput(en.clock_out), lunch_minutes: en.lunch_minutes ?? 30, end_of_day: en.end_of_day !== false, note: en.note || "" })} className="text-[11px] font-semibold px-2 py-0.5 rounded-md active:scale-95 shrink-0" style={{ background: "rgba(255,255,255,0.06)", color: "#cfe0ff" }}><Pencil size={11} /></button>
                                </div>
                              ))}
                            </div>
                          ))}
                          <button onClick={() => setEditShift({ employee_id: r.id, clock_in: tcToInput(new Date(days[0].getTime() + 7 * 3600e3).toISOString()), clock_out: "", lunch_minutes: 30, end_of_day: true, note: "" })} className="mt-1 flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-md active:scale-95" style={{ background: ORANGE + "22", color: ORANGE }}><Plus size={12} /> Add a shift (missed punch)</button>
                        </div>
                      )}
                    </div>
                  ))}
                  <div className="flex items-center justify-between mt-3 pt-2 px-2" style={{ borderTop: "2px solid rgba(255,255,255,0.12)" }}>
                    <span className="text-white/50 text-xs uppercase tracking-wide">Week total</span>
                    <span className="text-lg font-bold" style={{ color: ORANGE, fontFamily: C.cond }}>{grand.toFixed(2)} hrs</span>
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              {/* Kiosk device login — a locked-down login for the plant tablet that
                  opens straight to the punch pad (no board access). */}
              <div className="rounded-xl px-3 py-3 mb-3" style={{ background: "#6aa9ff10", border: "1px solid #6aa9ff44" }}>
                <div className="flex items-center gap-1.5 mb-1.5"><Clock size={13} style={{ color: "#8fc0ff" }} /><span className="text-[11px] uppercase tracking-wide" style={{ color: "#8fc0ff" }}>Kiosk device login (plant tablet)</span></div>
                <div className="text-white/45 text-[11px] mb-2">Sign the plant tablet in with this login and it opens straight to the time clock — it can't reach the dashboard or billing. Set a password here, then log in on the tablet as <span className="text-white/70 font-semibold">{KIOSK_EMAIL}</span>.</div>
                <div className="flex flex-wrap gap-2">
                  <input value={kioskPw} onChange={(e) => setKioskPw(e.target.value)} type="text" placeholder="Set kiosk password (6+ chars)" className="flex-1 min-w-[160px] rounded-lg px-2.5 py-1.5 text-sm outline-none" style={inSt} />
                  <button onClick={setupKiosk} disabled={savingKiosk} className="rounded-lg px-3 py-1.5 text-sm font-bold active:scale-95 disabled:opacity-50 flex items-center gap-1" style={{ background: "#6aa9ff", color: NAVY_DEEP }}>{savingKiosk ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Set login</button>
                </div>
                {kioskMsg && <div className="text-[11px] mt-1.5" style={{ color: kioskMsg.startsWith("Saved") ? GREEN : "#ff8a85" }}>{kioskMsg}</div>}
              </div>
              {/* Employees tab */}
              <div className="rounded-xl px-3 py-3 mb-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                <div className="text-white/50 text-[11px] uppercase tracking-wide mb-2">Add / edit employee</div>
                <div className="flex flex-wrap gap-2">
                  <input value={empForm.name} onChange={(e) => setEmpForm((f) => ({ ...f, name: e.target.value }))} placeholder="Name" className="flex-1 min-w-[120px] rounded-lg px-2.5 py-1.5 text-sm outline-none" style={inSt} />
                  <input value={empForm.pin} onChange={(e) => setEmpForm((f) => ({ ...f, pin: e.target.value.replace(/\D/g, "").slice(0, 8) }))} inputMode="numeric" placeholder="PIN (3–8 digits)" className="w-32 rounded-lg px-2.5 py-1.5 text-sm outline-none" style={inSt} />
                  <select value={empForm.kind} onChange={(e) => setEmpForm((f) => ({ ...f, kind: e.target.value }))} className="rounded-lg px-2.5 py-1.5 text-sm outline-none" style={inSt}>
                    <option value="yard">Yard</option><option value="plant">Plant operator</option>
                  </select>
                  <button onClick={submitEmp} disabled={savingEmp} className="rounded-lg px-3 py-1.5 text-sm font-bold active:scale-95 disabled:opacity-50 flex items-center gap-1" style={{ background: ORANGE, color: NAVY_DEEP }}>{savingEmp ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Save</button>
                </div>
                <div className="text-white/35 text-[11px] mt-1.5">Enter the same name to edit an existing employee (change PIN or type). PINs must be unique.</div>
              </div>
              {loading ? (
                <div className="text-white/45 text-sm py-8 text-center flex items-center justify-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</div>
              ) : emps.length === 0 ? (
                <div className="text-white/40 text-sm py-6 text-center">No employees yet.</div>
              ) : emps.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 mb-1" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.06)", opacity: e.active ? 1 : 0.5 }}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{e.name}</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded uppercase" style={{ background: e.kind === "plant" ? "#6aa9ff22" : ORANGE + "22", color: e.kind === "plant" ? "#8fc0ff" : ORANGE }}>{e.kind}</span>
                      {e.clocked_in && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: GREEN + "22", color: GREEN }}>● IN</span>}
                      {!e.active && <span className="text-[10px] text-white/40">inactive</span>}
                    </div>
                    <div className="text-white/40 text-[11px]">PIN {e.pin}{e.since ? ` · since ${tcTime(e.since)}` : ""}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button onClick={() => { setEmpForm({ name: e.name, pin: e.pin, kind: e.kind, active: true }); }} className="p-1.5 rounded-lg active:scale-90" style={{ background: "rgba(255,255,255,0.06)" }} title="Load to edit"><Pencil size={13} color="#cfe0ff" /></button>
                    {e.entry_count === 0 ? (
                      <button onClick={() => purgeEmp(e)} className="p-1.5 rounded-lg active:scale-90" style={{ background: "rgba(239,83,80,0.12)" }} title="Remove permanently (no hours on record)"><Trash2 size={13} color="#ff8a85" /></button>
                    ) : e.active ? (
                      <button onClick={() => removeEmp(e)} className="p-1.5 rounded-lg active:scale-90" style={{ background: "rgba(255,255,255,0.06)" }} title="Deactivate — keeps timesheet history"><Trash2 size={13} color="#ffb27a" /></button>
                    ) : null}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Shift editor */}
      {editShift && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => setEditShift(null)}>
          <div className="w-full max-w-sm rounded-2xl p-4" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }} onClick={(e) => e.stopPropagation()}>
            <div className="text-white font-bold mb-3" style={{ fontFamily: C.cond }}>{editShift.id ? "Edit shift" : "Add shift (missed punch)"}</div>
            <label className="text-white/50 text-[11px]">Clock in</label>
            <input type="datetime-local" value={editShift.clock_in} onChange={(e) => setEditShift((s) => ({ ...s, clock_in: e.target.value }))} className="w-full rounded-lg px-2.5 py-1.5 text-sm outline-none mb-2 mt-0.5" style={inSt} />
            <label className="text-white/50 text-[11px]">Clock out <span className="text-white/30">(blank = still open)</span></label>
            <input type="datetime-local" value={editShift.clock_out} onChange={(e) => setEditShift((s) => ({ ...s, clock_out: e.target.value }))} className="w-full rounded-lg px-2.5 py-1.5 text-sm outline-none mb-2 mt-0.5" style={inSt} />
            <label className="text-white/50 text-[11px]">Lunch (minutes deducted)</label>
            <div className="flex items-center gap-1.5 mb-2 mt-0.5">
              <input type="number" min="0" max="600" step="15" value={editShift.lunch_minutes ?? 30} onChange={(e) => setEditShift((s) => ({ ...s, lunch_minutes: Number(e.target.value) }))} className="w-24 rounded-lg px-2.5 py-1.5 text-sm outline-none" style={inSt} />
              {[0, 30, 60, 90, 120].map((m) => (
                <button key={m} onClick={() => setEditShift((s) => ({ ...s, lunch_minutes: m }))} className="text-[11px] font-semibold px-1.5 py-1 rounded-md active:scale-95" style={{ background: (editShift.lunch_minutes ?? 30) === m ? ORANGE + "22" : "rgba(255,255,255,0.06)", color: (editShift.lunch_minutes ?? 30) === m ? ORANGE : "rgba(255,255,255,0.6)" }}>{m}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-white/65 text-xs mb-3">
              <input type="checkbox" checked={editShift.end_of_day !== false} onChange={(e) => setEditShift((s) => ({ ...s, end_of_day: e.target.checked }))} /> Left for the day <span className="text-white/35">(0 lunch + this = “worked through”)</span>
            </label>
            <div className="flex items-center gap-2">
              <button onClick={saveShift} disabled={savingShift} className="flex-1 rounded-lg px-3 py-2 text-sm font-bold active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1" style={{ background: ORANGE, color: NAVY_DEEP }}>{savingShift ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save</button>
              {editShift.id && <button onClick={() => removeShift(editShift.id)} className="rounded-lg px-3 py-2 text-sm font-bold active:scale-95" style={{ background: "rgba(239,83,80,0.14)", color: "#ff8a85" }}><Trash2 size={14} /></button>}
              <button onClick={() => setEditShift(null)} className="rounded-lg px-3 py-2 text-sm text-white/60 active:scale-95" style={{ background: "rgba(255,255,255,0.06)" }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {kiosk && <TimeClockKiosk onClose={() => { setKiosk(false); setReload((k) => k + 1); }} />}
    </div>
  );
}


function CostsModal({ orders, onClose }) {
  const [px, setPx] = useState({});        // ref -> { billed, toHauler, yards, error }
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [from, setFrom] = useState(() => monthBounds().first);   // default range: this month
  const [to, setTo] = useState(() => monthBounds().last);
  const [openCust, setOpenCust] = useState(null);
  const [err, setErr] = useState("");
  const [view, setView] = useState("customer");   // group by "customer" | "hauler"
  const [fuel, setFuel] = useState(null);          // fuel rollup for the date window
  const [showFuel, setShowFuel] = useState(false); // fuel card expanded (per-truck)
  const [editPrice, setEditPrice] = useState(false);
  const [priceVal, setPriceVal] = useState("");
  const [savingPrice, setSavingPrice] = useState(false);
  const [openOrder, setOpenOrder] = useState(null);   // cost row expanded for detail
  const [payingOrder, setPayingOrder] = useState(""); // order ref whose paid status is toggling
  const [reloadKey, setReloadKey] = useState(0);       // bump to re-pull pricing

  // Mark/unmark the order's invoice paid (Costs tab). QBO-paid invoices can't be
  // un-paid here; only staff "mark paid" overrides toggle.
  const togglePaidOrder = async (o, inv) => {
    if (!inv || !inv.number) return;
    setPayingOrder(o.ref); setErr("");
    try {
      if (inv.manually_paid) await unmarkInvoicePaid(inv.number);       // undo → outstanding
      else if (inv.status !== "paid") await markInvoicePaid(inv.number); // mark paid
      else { setPayingOrder(""); return; }                              // genuinely QBO-paid
      setReloadKey((k) => k + 1);
    } catch (e) { setErr(e.message); }
    finally { setPayingOrder(""); }
  };

  const reloadFuel = () => getFuel({ frm: from, to: to }).then(setFuel).catch(() => setFuel(null));
  // Fuel cost for the same date range as the orders (its own request — fuel isn't
  // tied to a customer order). Re-pulls whenever the From/To range changes.
  useEffect(() => {
    let live = true;
    getFuel({ frm: from, to: to }).then((f) => { if (live) setFuel(f); }).catch(() => { if (live) setFuel(null); });
    return () => { live = false; };
  }, [from, to]);

  // Save the $/gal staff use to cost fuel (default rate; per-product rates untouched).
  const savePrice = async () => {
    const v = Number(priceVal);
    if (!(v >= 0)) { setErr("Enter a valid price per gallon."); return; }
    setSavingPrice(true); setErr("");
    try {
      await saveFuelPrices({ fuel_price_default: v });
      setEditPrice(false);
      await reloadFuel();   // re-cost fuel at the new rate
    } catch (e) { setErr(e.message); }
    finally { setSavingPrice(false); }
  };

  const inRange = (o) => {
    const d = (o.when || "").trim();   // ISO yyyy-mm-dd → string compare is chronological
    if (from && (!d || d < from)) return false;
    if (to && (!d || d > to)) return false;
    return true;
  };

  // The orders actually in the date range, as one stable string. The pricing
  // effect keys on THIS rather than the `orders` array: the dispatch board polls
  // every few seconds and hands this modal a freshly-built array each time, and
  // keying on the array re-fired the (slow, multi-second) bulk pricing request on
  // every poll and discarded the previous one — so a wide range (hundreds of
  // orders, 10+ s to price) never finished and every older order sat at $0 /
  // blank while the backend drowned in duplicate requests.
  const rangeKey = (orders || []).filter(inRange).map((o) => o.ref).join("\n");

  useEffect(() => {
    let live = true;
    (async () => {
      // Only price orders in the visible date range — pricing every completed
      // order ever (regardless of the range shown) is what made this screen get
      // slower and slower as order history grew; the backend does several
      // unbatched DB queries per order, so scoping this to what's on screen keeps
      // it fast no matter how much history there is.
      const list = (orders || []).filter(inRange);
      // Map one order's backend pricing payload into the row shape this modal uses.
      const shape = (o, p) => {
        if (!p || p.error) return { billed: null, toHauler: null, yards: o.qty, hauler: o.hauler || "", invoice: (p && p.invoice) || null, onsite: (p && p.onsite) || null, haulerSplit: (p && p.hauler_split) || {}, error: true };
        const cp = p.customer, dl = p.delivery;
        // hauler bucket for the "by hauler" view — computed server-side from the
        // delivering truck (RTS 4554/7329/7336 → RTS; other → P&L Concrete) with
        // self-haul customers grouped under their own name.
        const hauler = (dl && dl.hauler_group) || (dl && dl.hauler) || o.hauler || "";
        const selfHaul = !!(dl && dl.self_haul);
        const billed = cp && cp.total != null ? Number(cp.total) : null;
        // To the hauler = delivery/mileage cost + short-load fee + back-haul fee.
        // Self-pickup customers haul their own concrete → there is NO hauler payout,
        // so their mileage cost must NOT count as a "to hauler" charge (it was
        // inflating the To-hauler totals). Bill components (short/backhaul) are
        // already zeroed server-side for self-haul.
        const haulMi = dl && dl.total != null ? Number(dl.total) : null;
        const fees = cp ? (Number(cp.short_load) || 0) + (Number(cp.backhaul) || 0) : 0;
        const toHauler = selfHaul ? null : ((haulMi != null || fees) ? (haulMi || 0) + fees : null);
        const yards = p.billed_qty != null ? p.billed_qty : o.qty;
        // base (pre-tax) price per yard: the sheet/override unit price, plus the
        // concrete-only extended (unit × yards) so subtotals blend correctly.
        const unit = cp && cp.unit_price != null ? Number(cp.unit_price) : null;
        const ext = cp && cp.extended != null ? Number(cp.extended) : null;
        // Fiber used — itemized from the admixture lines the backend already
        // priced (label carries the lbs, e.g. "Fiber (60 lb @ $3.75/lb)"). It's
        // included in `billed`; we surface it as its own column.
        const fiber = ((cp && cp.admixtures) || []).find((a) => /fiber/i.test(a && a.label || ""));
        const fiberAmt = fiber ? Number(fiber.amount) || 0 : 0;
        const lbM = fiber && /([\d.]+)\s*lb/i.exec(fiber.label || "");
        const fiberLbs = lbM ? Number(lbM[1]) : 0;
        // Full cost breakdown so the cost sheet can itemize each figure. These add
        // up to `billed`:  concrete + fiber + other admixtures + short-load +
        // back-haul + standby + tax = billed. (Every piece comes straight from the
        // backend's own pricing block, so the parts always reconcile to the total.)
        const admixTotal = ((cp && cp.admixtures) || []).reduce((a, x) => a + (Number(x && x.amount) || 0), 0);
        const otherAdmix = Number((admixTotal - fiberAmt).toFixed(2));   // non-fiber admixtures
        const billDelivery = cp ? Number(cp.delivery) || 0 : 0;   // distance haul billed to the customer
        const deliveryRate = cp ? Number(cp.delivery_rate) || 0 : 0;
        const shortLoad = cp ? Number(cp.short_load) || 0 : 0;
        const backhaul = cp ? Number(cp.backhaul) || 0 : 0;
        const standby = p.onsite ? Number(p.onsite.standby) || 0 : 0;
        const tax = cp ? Number(cp.tax) || 0 : 0;
        return { billed, toHauler, yards, hauler, unit, ext, fiberAmt, fiberLbs, admixTotal, otherAdmix, billDelivery, deliveryRate, shortLoad, backhaul, standby, tax, invoiceAmt: (p.invoice && p.invoice.amount != null) ? Number(p.invoice.amount) : null, invoice: p.invoice || null, onsite: p.onsite || null, selfHaul, haulerSplit: p.hauler_split || {}, miles: (dl && dl.mileage) != null ? dl.mileage : null };
      };
      // ONE request prices every order server-side — firing one request per order
      // used to flood the backend and lock the database, which broke the dispatch
      // board's poll ("Couldn't load dispatch data") and stuck this screen loading.
      try {
        const byRef = await getOrdersPricingBulk(list.map((o) => o.ref));
        if (live) setPx(Object.fromEntries(list.map((o) => [o.ref, shape(o, byRef[o.ref])])));
      } catch {
        if (live) setPx(Object.fromEntries(list.map((o) => [o.ref, { billed: null, toHauler: null, yards: o.qty, error: true }])));
      }
      if (live) setLoading(false);
    })();
    return () => { live = false; };
  }, [rangeKey, reloadKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  const money = (v) => (v == null ? "—" : `$${Number(v).toFixed(2)}`);
  const Drow = ({ label, val }) => (
    <div className="flex justify-between gap-2"><span className="text-white/40">{label}</span><span className="text-white/85 text-right truncate ml-2">{val == null || val === "" ? "—" : val}</span></div>
  );
  // One line in the itemized cost breakdown (label · $amount). `muted` dims it
  // (for cost-side lines like delivery that aren't part of the customer's bill).
  const Brow = ({ label, val, muted }) => (
    <div className="flex justify-between gap-2"><span className={muted ? "text-white/35" : "text-white/55"}>{label}</span><span className={`text-right ml-2 ${muted ? "text-white/50" : "text-white/85"}`}>{val == null || val === "" ? "—" : val}</span></div>
  );
  const fmtMins = (m) => { const h = Math.floor(m / 60); const mm = Math.round(m % 60); return h ? `${h}h ${mm}m` : `${mm}m`; };

  const needle = q.trim().toLowerCase();
  const inText = (o) => !needle ||
    [o.customer, o.ref, o.site, o.project, o.mix, orderDateUS(o.when), o.when]
      .some((v) => String(v || "").toLowerCase().includes(needle));
  const filtered = (orders || []).filter((o) => inText(o) && inRange(o));

  // group by customer OR hauler (alphabetical), each list earliest order first
  const groupKey = (o) => view === "hauler"
    ? (((px[o.ref] && px[o.ref].hauler) || o.hauler || "").trim() || "No hauler / self-haul")
    : (o.customer || "—");
  const groups = {};
  filtered.forEach((o) => { const k = groupKey(o); (groups[k] = groups[k] || []).push(o); });
  Object.values(groups).forEach((list) => list.sort((a, b) => String(a.when).localeCompare(String(b.when))));
  const custNames = Object.keys(groups).sort((a, b) => a.localeCompare(b));
  const autoOpen = needle && custNames.length <= 4;

  const sumFor = (list) => list.reduce((acc, o) => {
    const r = px[o.ref] || {};
    if (r.billed != null) acc.billed += r.billed;
    if (r.toHauler != null) acc.toHauler += r.toHauler;
    if (r.ext != null) acc.ext += r.ext;   // concrete-only $ (pre-tax/fees) → blended base $/yd
    if (r.fiberAmt) acc.fiber += r.fiberAmt;
    if (r.fiberLbs) acc.fiberLbs += r.fiberLbs;
    if (r.otherAdmix) acc.otherAdmix += r.otherAdmix;   // non-fiber admixtures $
    if (r.billDelivery) acc.billDelivery += r.billDelivery;   // distance haul billed to customer
    if (r.shortLoad) acc.shortLoad += r.shortLoad;
    if (r.backhaul) acc.backhaul += r.backhaul;
    if (r.standby) acc.standby += r.standby;
    if (r.tax) acc.tax += r.tax;
    if (r.invoiceAmt != null) acc.invoiceAmt += r.invoiceAmt;
    if (r.billed != null && r.yards != null && Number(r.yards) > 0) acc.yards += Number(r.yards);   // yards that have a billed total → blended $/yd
    if (r.unit != null && Number(r.unit) > 0) acc.units.add(Number(r.unit).toFixed(2));   // distinct sheet rates in the group
    return acc;
  }, { billed: 0, toHauler: 0, yards: 0, ext: 0, fiber: 0, fiberLbs: 0, otherAdmix: 0, billDelivery: 0, shortLoad: 0, backhaul: 0, standby: 0, tax: 0, invoiceAmt: 0, units: new Set() });
  const grand = sumFor(filtered);

  // "By hauler" splits each order across the haulers that ran its loads (per-load
  // haul $), so a mixed pour shows under EACH hauler with that hauler's share.
  // Self-pickup buckets ("… · self-pickup") show what the customer owes us.
  const haulerGroups = {};   // name -> [orders]
  const haulerAmt = {};      // name -> { total, selfPickup, [ref]: share }
  if (view === "hauler") {
    filtered.forEach((o) => {
      const r = px[o.ref] || {};
      const split = r.haulerSplit || {};
      const entries = Object.keys(split).length
        ? Object.entries(split).map(([h, v]) => [h, (v && v.total) || 0])
        : (r.selfHaul ? [[((r.hauler || "").trim() || "Self-pickup"), r.billed || 0]] : [["No hauler", 0]]);
      entries.forEach(([h, share]) => {
        (haulerGroups[h] = haulerGroups[h] || []).push(o);
        const a = (haulerAmt[h] = haulerAmt[h] || { total: 0, selfPickup: !Object.keys(split).length && !!r.selfHaul });
        a[o.ref] = (a[o.ref] || 0) + share;
        a.total += share;
      });
    });
    Object.values(haulerGroups).forEach((list) => list.sort((a, b) => String(a.when).localeCompare(String(b.when))));
  }
  const haulerNames = Object.keys(haulerGroups).sort((a, b) => (haulerAmt[b].total - haulerAmt[a].total) || a.localeCompare(b));
  // Net with P&L — the same business hauls for us (we owe) AND self-picks-up
  // concrete (they owe us), but under different names ("P&L Concrete" hauler vs
  // "P&L Trucking Services" customer). Match any P&L-named bucket on either side.
  const isPL = (s) => /p\s*&?\s*l\b/i.test(s || "") || /\bpl\b/i.test(s || "");
  const netPairs = (() => {
    if (view !== "hauler") return [];
    let owe = 0, owed = 0, has = false;
    Object.keys(haulerAmt).forEach((h) => {
      const sp = h.includes("· self-pickup");
      const base = sp ? h.replace(/ · self-pickup$/, "") : h;
      if (!isPL(base)) return;
      has = true;
      if (sp) owed += haulerAmt[h].total; else owe += haulerAmt[h].total;
    });
    return has ? [{ name: "P&L", owe, owed, net: owed - owe }] : [];
  })();
  // Self-pickup buckets ("… · self-pickup") = customers who hauled their own
  // concrete; they OWE us (no haul pay). Excluded from the hauler statement, so
  // they get their own downloadable statement (see exportSelfPickupPdf).
  const selfHaulers = haulerNames.filter((h) => haulerAmt[h].selfPickup);

  // Open a clean, printable PDF (new tab → "Print / Save as PDF"): a one-row-per-
  // customer SUMMARY page, then a page break and the per-customer DETAIL tables.
  const exportPdf = () => {
    const w = window.open("", "_blank");
    if (!w) { setErr("Allow pop-ups to open the PDF."); return; }
    setErr("");
    const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    const m = (v) => (v == null ? "—" : `$${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    // Base price per yard = the price-sheet rate (concrete only, BEFORE tax/fees).
    // perYd(concrete $, yards) is used for subtotals (a yards-weighted blend);
    // basePerYd shows a single order's exact sheet/override unit price.
    const perYd = (val, yards) => (val == null || !(Number(yards) > 0)) ? "—" : `${m(val / Number(yards))}/yd`;
    const basePerYd = (r) => (r && r.unit != null && Number(r.unit) > 0) ? `${m(r.unit)}/yd` : perYd(r && r.ext, r && r.yards);
    // Full charge $/yd = base rate + hauler fee, per yard = (concrete $ + haul $) ÷
    // yards. Equals the base rate for self-pickup / all-in prices (no separate haul).
    const fullPerYd = (r) => (!r || r.error || !(Number(r.yards) > 0)) ? "—" : perYd((Number(r.ext) || 0) + (Number(r.billDelivery) || 0), r.yards);
    // Summary/subtotal base $/yd: the flat sheet rate when every order in the
    // group is at one rate; only blend (concrete $ ÷ yards) when rates differ.
    const groupBase = (t) => (t.units && t.units.size === 1) ? `${m(Number([...t.units][0]))}/yd` : perYd(t.ext, t.yards);
    // Group full charge $/yd: (concrete $ + haul $) ÷ yards, blended across the group.
    const groupFull = (t) => (t && Number(t.yards) > 0) ? perYd((Number(t.ext) || 0) + (Number(t.billDelivery) || 0), t.yards) : "—";
    // Fiber used: lbs · $ charged (blank when no fiber on the order/group).
    const fiberCell = (amt, lbs) => {
      const parts = [];
      if (lbs) parts.push(`${Number(lbs).toLocaleString("en-US", { maximumFractionDigits: 1 })} lb`);
      if (amt) parts.push(m(amt));
      return parts.length ? parts.join(" · ") : "—";
    };
    const mz = (v) => (!Number(v) ? "—" : m(v));                              // dash for $0 (keeps the sheet uncluttered)
    const ydc = (v) => (Number(v) > 0 ? Number(v).toLocaleString("en-US", { maximumFractionDigits: 1 }) : "");
    // The nine breakdown columns shared by the summary + every detail table. Each
    // line's parts (concrete + fiber + other admixtures + short-load + back-haul +
    // standby + tax) add up to Billed; To hauler is the cost side (not billed).
    const bdHead = `<th class="r">Concrete</th><th class="r">Hauler&nbsp;fee</th><th class="r">Fiber</th><th class="r">Admix</th><th class="r">Short&#8209;load</th><th class="r">Back&#8209;haul</th><th class="r">Standby</th><th class="r">Tax</th><th class="r bcol">Billed</th>`;
    const bdCells = (c) => `<td class="r">${mz(c.concrete)}</td><td class="r">${mz(c.delivery)}</td><td class="r">${fiberCell(c.fiberAmt, c.fiberLbs)}</td><td class="r">${mz(c.otherAdmix)}</td><td class="r">${mz(c.shortLoad)}</td><td class="r">${mz(c.backhaul)}</td><td class="r">${mz(c.standby)}</td><td class="r">${mz(c.tax)}</td><td class="r bcol">${c.billed == null ? "—" : m(c.billed)}</td>`;
    const rowBd = (r) => bdCells({ concrete: r.ext, delivery: r.billDelivery, fiberAmt: r.fiberAmt, fiberLbs: r.fiberLbs, otherAdmix: r.otherAdmix, shortLoad: r.shortLoad, backhaul: r.backhaul, standby: r.standby, tax: r.tax, billed: r.error ? null : r.billed });
    const totBd = (t) => bdCells({ concrete: t.ext, delivery: t.billDelivery, fiberAmt: t.fiber, fiberLbs: t.fiberLbs, otherAdmix: t.otherAdmix, shortLoad: t.shortLoad, backhaul: t.backhaul, standby: t.standby, tax: t.tax, billed: t.billed });
    const stamp = new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
    const period = (from || to)
      ? `${from ? (orderDateUS(from) || from) : "start"} – ${to ? (orderDateUS(to) || to) : "today"}`
      : "All dates";

    // Page 1 — summary: one row per customer, fully itemized.
    const summaryRows = custNames.map((name) => {
      const t = sumFor(groups[name]);
      return `<tr><td>${esc(name)}</td><td class="r">${groups[name].length}</td><td class="r">${ydc(t.yards)}</td><td class="r">${groupFull(t)}</td>${totBd(t)}</tr>`;
    }).join("");

    // Detail — per-customer tables (kept whole, won't split across a page), each
    // order broken down into its cost components so a wrong figure is traceable.
    const sections = custNames.map((name) => {
      const list = groups[name];
      const t = sumFor(list);
      const rows = list.map((o) => {
        const r = px[o.ref] || {};
        return `<tr><td>${orderDateUS(o.when) || esc(o.when) || ""}</td><td>${esc(o.ref)}</td><td>${esc(o.mix || "")}</td><td class="job">${esc(o.site || "")}</td><td class="r">${r.yards != null ? esc(r.yards) : ""}</td><td class="r">${r.error ? "—" : basePerYd(r)}</td><td class="r">${r.error ? "—" : fullPerYd(r)}</td>${rowBd(r)}</tr>`;
      }).join("");
      return `<section class="cust"><h2>${esc(name)} <span class="ct">· ${list.length} order${list.length === 1 ? "" : "s"}</span></h2>
<table><thead><tr><th>Date</th><th>Ticket #</th><th>Mix</th><th class="job">Job</th><th class="r">Yards</th><th class="r">Base&nbsp;$/yd</th><th class="r">Full&nbsp;$/yd</th>${bdHead}</tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr><td colspan="4" class="r">Subtotal</td><td class="r">${ydc(t.yards)}</td><td class="r">${groupBase(t)}</td><td class="r">${groupFull(t)}</td>${totBd(t)}</tr></tfoot></table></section>`;
    }).join("");

    const empty = custNames.length === 0;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Aussieblock costs — ${esc(period)}</title>
<style>
  @page{size:landscape;margin:12mm;}
  body{font-family:Arial,Helvetica,sans-serif;color:#161d27;margin:28px;font-size:13px;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .brand{display:flex;align-items:center;gap:16px;border-bottom:3px solid #e7732a;padding-bottom:14px;}
  .brand .logo{height:52px;width:auto;display:block;}
  .brand-words{flex:1;}
  .brand-name{font-size:22px;font-weight:bold;letter-spacing:.06em;color:#161d27;}
  .brand-sub{font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#e7732a;font-weight:bold;margin-top:3px;}
  .brand-meta{text-align:right;font-size:11px;color:#667;line-height:1.7;}
  .brand-meta .ml{text-transform:uppercase;letter-spacing:.05em;color:#9aa1ab;font-size:9.5px;}
  .foot{margin-top:24px;border-top:1px solid #e2e6ea;padding-top:10px;color:#667;font-size:11px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;}
  .foot .co{font-weight:bold;color:#161d27;}
  h1{color:#e7732a;margin:0;font-size:22px;letter-spacing:.5px;}
  h2{font-size:15px;margin:20px 0 6px;color:#161d27;border-left:4px solid #e7732a;padding-left:8px;}
  h2 .ct{color:#889;font-size:12px;font-weight:normal;}
  .muted{color:#667;font-size:12px;}
  .sum{display:flex;flex-wrap:wrap;gap:26px;background:#f6f7f9;border-radius:10px;padding:14px 18px;margin-top:16px;}
  .lab{color:#667;font-size:11px;text-transform:uppercase;letter-spacing:.05em;}
  .big{font-size:19px;font-weight:bold;margin-top:2px;}
  .sec-title{font-size:13px;font-weight:bold;text-transform:uppercase;letter-spacing:.06em;color:#889;margin:22px 0 6px;}
  table{width:100%;border-collapse:collapse;margin-top:4px;font-size:9.5px;}
  th,td{text-align:left;padding:4px 6px;}
  thead th{color:#667;font-size:9px;text-transform:uppercase;letter-spacing:.03em;border-bottom:1.5px solid #c9ced4;}
  tbody td{border-bottom:1px solid #eceef1;}
  tbody tr:nth-child(even){background:#f7f8fa;}
  .r{text-align:right;white-space:nowrap;}
  .bcol{background:#fff4ec;font-weight:bold;}
  thead th.bcol{background:#fde6d6;}
  .job{max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  tfoot td{border-top:2px solid #c9ced4;font-weight:bold;padding-top:7px;}
  .cust{page-break-inside:avoid;page-break-before:always;margin-bottom:6px;}
  thead{display:table-header-group;}
  button{background:#e7732a;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:14px;cursor:pointer;margin-top:26px;}
  @media print{button{display:none;}body{margin:0;}}
</style></head>
<body>
  <header class="brand">
    <svg class="logo" viewBox="54 54 517 374" xmlns="http://www.w3.org/2000/svg"><path d="${LOGO_TILE}" fill="#161d27"/><path d="${LOGO_ROO}" fill="#e7732a"/></svg>
    <div class="brand-words">
      <div class="brand-name">AUSSIEBLOCK READY MIX</div>
      <div class="brand-sub">Customer Cost Report</div>
    </div>
    <div class="brand-meta">
      <div><span class="ml">Generated</span> ${stamp}</div>
      <div><span class="ml">Period</span> ${esc(period)}</div>
    </div>
  </header>
  <div class="sum">
    <div><div class="lab">Period</div><div class="big" style="font-size:15px;">${esc(period)}</div></div>
    <div><div class="lab">Total billed</div><div class="big">${m(grand.billed)}</div></div>
    <div><div class="lab">Total to hauler</div><div class="big">${m(grand.toHauler)}</div></div>
    ${fuel && fuel.fleet && (fuel.fleet.gallons > 0 || fuel.fleet.cost > 0) ? `<div><div class="lab">Fuel</div><div class="big">${m(fuel.fleet.cost)}</div><div class="lab" style="margin-top:2px;">${Number(fuel.fleet.gallons || 0).toLocaleString("en-US", { maximumFractionDigits: 1 })} gal</div></div>` : ""}
    <div><div class="lab">Orders</div><div class="big">${filtered.length}</div></div>
  </div>
  ${empty ? `<p class="muted" style="margin-top:24px;">No completed orders in this period.</p>` : `
  <div class="sec-title">Summary by ${view === "hauler" ? "hauler" : "customer"} — itemized</div>
  <table>
    <thead><tr><th>${view === "hauler" ? "Hauler" : "Customer"}</th><th class="r">Orders</th><th class="r">Yards</th><th class="r">Full&nbsp;$/yd</th>${bdHead}</tr></thead>
    <tbody>${summaryRows}</tbody>
    <tfoot><tr><td>TOTAL</td><td class="r">${filtered.length}</td><td class="r">${ydc(grand.yards)}</td><td class="r">${groupFull(grand)}</td>${totBd(grand)}</tr></tfoot>
  </table>
  ${sections}`}
  <div class="muted" style="margin-top:10px;font-size:11px;">Each order's <b>Billed</b> is broken into: <b>Concrete</b> (price-sheet rate × yards) + <b>Hauler fee</b> (mileage-bracket delivery × yards) + <b>Fiber</b> (lbs · $) + <b>Admix</b> (other admixtures) + <b>Short-load</b> + <b>Back-haul</b> + <b>Standby</b> + <b>Tax</b> — these add up to Billed. “Base $/yd” = the flat concrete price-sheet rate per yard (before haul/tax/fees); “Full $/yd” = base rate + hauler fee per yard (what the customer pays per yard before tax) — it equals the base rate for self-pickup and all-in negotiated prices that carry no separate haul. <b>Hauler fee</b> is the distance delivery charge, shown “—” for self-pickup customers and all-in negotiated prices (e.g. Landers). The <b>Total to hauler</b> figure at the top is what you pay the hauler (cost side). Completed orders only.</div>
  <div class="foot">
    <span class="co">Aussieblock Ready Mix</span>
    <span>Office 325-213-5315 &middot; Dispatch 940-577-7475</span>
  </div>
  <button onclick="window.print()">Print / Save as PDF</button>
  <button onclick="window.close()" style="background:#161d27;margin-left:8px;">Close</button>
</body></html>`);
    w.document.close();
  };

  // Hauler statement PDF — one page per hauler (page-break), only what they need:
  // date, ticket #, job, yards they hauled, miles, short-load + back-haul fees, pay.
  // Self-pickup buckets are excluded (those are what customers owe us, not haul pay).
  const exportHaulerPdf = () => {
    const w = window.open("", "_blank");
    if (!w) { setErr("Allow pop-ups to open the PDF."); return; }
    setErr("");
    const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    const m = (v) => (v == null || v === 0 ? (v === 0 ? "—" : "—") : `$${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    const m0 = (v) => `$${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const stamp = new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
    const period = (from || to) ? `${from ? (orderDateUS(from) || from) : "start"} – ${to ? (orderDateUS(to) || to) : "today"}` : "All dates";
    const payHaulers = haulerNames.filter((h) => !haulerAmt[h].selfPickup);
    const sections = payHaulers.map((h) => {
      const list = haulerGroups[h];
      let yd = 0;
      const rows = list.map((o) => {
        const r = px[o.ref] || {};
        const sp = (r.haulerSplit && r.haulerSplit[h]) || {};
        yd += Number(sp.yards) || 0;
        return `<tr><td>${orderDateUS(o.when) || esc(o.when) || ""}</td><td>${esc(o.ref)}</td><td class="job">${esc(o.site || "")}</td><td class="r">${sp.yards != null ? (Number(sp.yards) % 1 ? Number(sp.yards).toFixed(1) : Number(sp.yards)) : ""}</td><td class="r">${r.miles != null ? Number(r.miles) : "—"}</td><td class="r">${sp.short ? m0(sp.short) : "—"}</td><td class="r">${sp.backhaul ? m0(sp.backhaul) : "—"}</td><td class="r">${m0(sp.total)}</td></tr>`;
      }).join("");
      return `<section class="hauler"><h2>${esc(h)} <span class="ct">· ${list.length} job${list.length === 1 ? "" : "s"}</span></h2>
<table><thead><tr><th>Date</th><th>Ticket #</th><th class="job">Job</th><th class="r">Yards</th><th class="r">Miles</th><th class="r">Short&#8209;load</th><th class="r">Back&#8209;haul</th><th class="r">Pay</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr><td colspan="3" class="r">Total — ${list.length} job${list.length === 1 ? "" : "s"}</td><td class="r">${yd % 1 ? yd.toFixed(1) : yd}</td><td class="r"></td><td class="r"></td><td class="r"></td><td class="r">${m0(haulerAmt[h].total)}</td></tr></tfoot></table></section>`;
    }).join("");
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hauler statement — ${esc(period)}</title>
<style>
  body{font-family:Arial,Helvetica,sans-serif;color:#161d27;margin:28px;font-size:13px;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .brand{display:flex;align-items:center;gap:16px;border-bottom:3px solid #e7732a;padding-bottom:14px;}
  .brand .logo{height:52px;width:auto;display:block;}.brand-words{flex:1;}
  .brand-name{font-size:22px;font-weight:bold;letter-spacing:.06em;color:#161d27;}
  .brand-sub{font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#e7732a;font-weight:bold;margin-top:3px;}
  .brand-meta{text-align:right;font-size:11px;color:#667;line-height:1.7;}.brand-meta .ml{text-transform:uppercase;letter-spacing:.05em;color:#9aa1ab;font-size:9.5px;}
  h2{font-size:16px;margin:18px 0 6px;color:#161d27;border-left:4px solid #e7732a;padding-left:8px;}h2 .ct{color:#889;font-size:12px;font-weight:normal;}
  table{width:100%;border-collapse:collapse;margin-top:4px;}th,td{text-align:left;padding:7px 8px;}
  thead th{color:#667;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;border-bottom:1.5px solid #c9ced4;}
  tbody td{border-bottom:1px solid #eceef1;}tbody tr:nth-child(even){background:#f7f8fa;}
  .r{text-align:right;white-space:nowrap;}.job{max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  tfoot td{border-top:2px solid #c9ced4;font-weight:bold;padding-top:8px;}
  .hauler{page-break-inside:auto;page-break-before:always;margin-bottom:6px;}.hauler:first-of-type{page-break-before:avoid;}
  thead{display:table-header-group;}.muted{color:#667;font-size:11px;margin-top:10px;}
  .foot{margin-top:24px;border-top:1px solid #e2e6ea;padding-top:10px;color:#667;font-size:11px;display:flex;justify-content:space-between;}.foot .co{font-weight:bold;color:#161d27;}
  button{background:#e7732a;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:14px;cursor:pointer;margin-top:26px;}
  @media print{button{display:none;}body{margin:0;}}
</style></head>
<body>
  <header class="brand">
    <svg class="logo" viewBox="54 54 517 374" xmlns="http://www.w3.org/2000/svg"><path d="${LOGO_TILE}" fill="#161d27"/><path d="${LOGO_ROO}" fill="#e7732a"/></svg>
    <div class="brand-words"><div class="brand-name">AUSSIEBLOCK READY MIX</div><div class="brand-sub">Hauler Statement</div></div>
    <div class="brand-meta"><div><span class="ml">Generated</span> ${stamp}</div><div><span class="ml">Period</span> ${esc(period)}</div></div>
  </header>
  ${payHaulers.length ? sections : `<p class="muted" style="margin-top:24px;">No hauler activity in this period.</p>`}
  <div class="muted">"Pay" = delivery (miles × $/yd) + short-load + back-haul, for the loads this hauler ran. One page per hauler — send each their page.</div>
  <div class="foot"><span class="co">Aussieblock Ready Mix</span><span>Office 325-213-5315 &middot; Dispatch 940-577-7475</span></div>
  <button onclick="window.print()">Print / Save as PDF</button>
  <button onclick="window.close()" style="background:#161d27;margin-left:8px;">Close</button>
</body></html>`);
    w.document.close();
  };

  // Self-pickup statement PDF — one page per self-haul customer (e.g. P&L), the
  // loads they hauled themselves and what they OWE us (concrete + admixtures +
  // tax — no delivery/haul). The mirror of the Hauler statement, which excludes
  // these buckets. Amount owed per load = that order's billed total.
  const exportSelfPickupPdf = () => {
    const w = window.open("", "_blank");
    if (!w) { setErr("Allow pop-ups to open the PDF."); return; }
    setErr("");
    const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    const m0 = (v) => `$${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const ydCell = (v) => (v == null ? "" : (Number(v) % 1 ? Number(v).toFixed(1) : Number(v)));
    const perYd = (r) => (r && r.unit != null && Number(r.unit) > 0) ? `${m0(r.unit)}/yd` : "—";
    const fiberCell = (amt, lbs) => {
      const parts = [];
      if (lbs) parts.push(`${Number(lbs).toLocaleString("en-US", { maximumFractionDigits: 1 })} lb`);
      if (amt) parts.push(m0(amt));
      return parts.length ? parts.join(" · ") : "—";
    };
    const stamp = new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
    const period = (from || to) ? `${from ? (orderDateUS(from) || from) : "start"} – ${to ? (orderDateUS(to) || to) : "today"}` : "All dates";
    // Drop the "· self-pickup" suffix from the bucket name for the heading.
    const baseName = (h) => h.replace(/ · self-pickup$/, "");
    const sections = selfHaulers.map((h) => {
      const list = haulerGroups[h];
      let yd = 0;
      const rows = list.map((o) => {
        const r = px[o.ref] || {};
        if (r.yards != null && Number(r.yards) > 0) yd += Number(r.yards);
        const owed = haulerAmt[h][o.ref] || 0;
        return `<tr><td>${orderDateUS(o.when) || esc(o.when) || ""}</td><td>${esc(o.ref)}</td><td>${esc(o.mix || "")}</td><td class="job">${esc(o.site || "")}</td><td class="r">${ydCell(r.yards)}</td><td class="r">${perYd(r)}</td><td class="r">${fiberCell(r.fiberAmt, r.fiberLbs)}</td><td class="r">${m0(owed)}</td></tr>`;
      }).join("");
      return `<section class="cust"><h2>${esc(baseName(h))} <span class="ct">· ${list.length} load${list.length === 1 ? "" : "s"} hauled</span></h2>
<table><thead><tr><th>Date</th><th>Ticket #</th><th>Mix</th><th class="job">Job</th><th class="r">Yards</th><th class="r">Base $/yd</th><th class="r">Fiber</th><th class="r">Amount owed</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr><td colspan="4" class="r">Total — ${list.length} load${list.length === 1 ? "" : "s"}</td><td class="r">${ydCell(yd)}</td><td class="r"></td><td class="r"></td><td class="r">${m0(haulerAmt[h].total)}</td></tr></tfoot></table></section>`;
    }).join("");
    const grandOwed = selfHaulers.reduce((a, h) => a + (haulerAmt[h].total || 0), 0);
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Self-pickup statement — ${esc(period)}</title>
<style>
  body{font-family:Arial,Helvetica,sans-serif;color:#161d27;margin:28px;font-size:13px;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .brand{display:flex;align-items:center;gap:16px;border-bottom:3px solid #e7732a;padding-bottom:14px;}
  .brand .logo{height:52px;width:auto;display:block;}.brand-words{flex:1;}
  .brand-name{font-size:22px;font-weight:bold;letter-spacing:.06em;color:#161d27;}
  .brand-sub{font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#e7732a;font-weight:bold;margin-top:3px;}
  .brand-meta{text-align:right;font-size:11px;color:#667;line-height:1.7;}.brand-meta .ml{text-transform:uppercase;letter-spacing:.05em;color:#9aa1ab;font-size:9.5px;}
  .sum{display:flex;flex-wrap:wrap;gap:26px;background:#f6f7f9;border-radius:10px;padding:14px 18px;margin-top:16px;}
  .lab{color:#667;font-size:11px;text-transform:uppercase;letter-spacing:.05em;}.big{font-size:19px;font-weight:bold;margin-top:2px;}
  h2{font-size:16px;margin:18px 0 6px;color:#161d27;border-left:4px solid #e7732a;padding-left:8px;}h2 .ct{color:#889;font-size:12px;font-weight:normal;}
  table{width:100%;border-collapse:collapse;margin-top:4px;}th,td{text-align:left;padding:7px 8px;}
  thead th{color:#667;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;border-bottom:1.5px solid #c9ced4;}
  tbody td{border-bottom:1px solid #eceef1;}tbody tr:nth-child(even){background:#f7f8fa;}
  .r{text-align:right;white-space:nowrap;}.job{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  tfoot td{border-top:2px solid #c9ced4;font-weight:bold;padding-top:8px;}
  .cust{page-break-inside:auto;page-break-before:always;margin-bottom:6px;}.cust:first-of-type{page-break-before:avoid;}
  thead{display:table-header-group;}.muted{color:#667;font-size:11px;margin-top:10px;}
  .foot{margin-top:24px;border-top:1px solid #e2e6ea;padding-top:10px;color:#667;font-size:11px;display:flex;justify-content:space-between;}.foot .co{font-weight:bold;color:#161d27;}
  button{background:#e7732a;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:14px;cursor:pointer;margin-top:26px;}
  @media print{button{display:none;}body{margin:0;}}
</style></head>
<body>
  <header class="brand">
    <svg class="logo" viewBox="54 54 517 374" xmlns="http://www.w3.org/2000/svg"><path d="${LOGO_TILE}" fill="#161d27"/><path d="${LOGO_ROO}" fill="#e7732a"/></svg>
    <div class="brand-words"><div class="brand-name">AUSSIEBLOCK READY MIX</div><div class="brand-sub">Self-Pickup Statement</div></div>
    <div class="brand-meta"><div><span class="ml">Generated</span> ${stamp}</div><div><span class="ml">Period</span> ${esc(period)}</div></div>
  </header>
  <div class="sum">
    <div><div class="lab">Period</div><div class="big" style="font-size:15px;">${esc(period)}</div></div>
    <div><div class="lab">Total owed to us</div><div class="big">${m0(grandOwed)}</div></div>
    <div><div class="lab">Customers</div><div class="big">${selfHaulers.length}</div></div>
  </div>
  ${selfHaulers.length ? sections : `<p class="muted" style="margin-top:24px;">No self-pickup loads in this period.</p>`}
  <div class="muted">"Amount owed" = concrete + admixtures + sales tax where it applies (none for a tax-exempt customer) for the loads this customer hauled themselves — no delivery or haul fees. One page per customer — send each their page.</div>
  <div class="foot"><span class="co">Aussieblock Ready Mix</span><span>Office 325-213-5315 &middot; Dispatch 940-577-7475</span></div>
  <button onclick="window.print()">Print / Save as PDF</button>
  <button onclick="window.close()" style="background:#161d27;margin-left:8px;">Close</button>
</body></html>`);
    w.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)" }} onClick={onClose}>
      <div className="w-full max-w-lg rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><ClipboardList size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">{view === "hauler" ? "Hauler" : "Customer"} costs · {filtered.length}</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>

        <div className="px-4 pt-3 pb-1 shrink-0">
          <div className="flex items-center gap-2 mb-2.5">
            <div className="flex-1 flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)" }}>
              <Search size={15} className="text-white/40 shrink-0" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customer, ticket #, job, mix…" className="bg-transparent outline-none text-sm text-white w-full" style={{ fontFamily: C.body }} />
              {q && <button onClick={() => setQ("")} className="text-white/40 active:scale-90 shrink-0"><X size={14} /></button>}
            </div>
            <button onClick={() => (view === "hauler" ? exportHaulerPdf() : exportPdf())} disabled={loading || filtered.length === 0} className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold active:scale-95 transition-transform disabled:opacity-40" style={{ background: GREEN, color: NAVY_DEEP, fontFamily: C.body }}>
              <Printer size={15} /> {view === "hauler" ? "Hauler PDF" : "PDF"}
            </button>
            {view === "hauler" && selfHaulers.length > 0 && (
              <button onClick={exportSelfPickupPdf} disabled={loading} title="Statement of what self-pickup customers (e.g. P&L) owe for concrete they hauled themselves" className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold active:scale-95 transition-transform disabled:opacity-40" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>
                <Package size={15} /> Self-pickup PDF
              </button>
            )}
          </div>
          {err && <div className="rounded-lg px-2.5 py-1.5 text-xs mb-2" style={{ background: "rgba(239,83,80,0.12)", border: "1px solid rgba(239,83,80,0.4)", color: "#ff8a85", fontFamily: C.body }}>{err}</div>}
          {/* date range filter */}
          <div className="flex items-center gap-2 mb-2.5">
            <CalendarDays size={14} className="shrink-0" style={{ color: ORANGE }} />
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" className="rounded-lg px-2 py-1.5 text-xs outline-none" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />
            <span className="text-white/40 text-xs shrink-0" style={{ fontFamily: C.body }}>to</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" className="rounded-lg px-2 py-1.5 text-xs outline-none" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }} />
            {(from || to) && <button onClick={() => { setFrom(""); setTo(""); }} className="text-white/45 text-xs px-2 py-1 rounded-lg active:scale-95 shrink-0" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}>Clear</button>}
          </div>
          {/* group-by toggle: customers vs haulers */}
          <div className="flex items-center gap-1.5 mb-2.5">
            <button onClick={() => { setView("customer"); setOpenCust(null); }} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full active:scale-95" style={{ background: view === "customer" ? ORANGE + "22" : NAVY, color: view === "customer" ? ORANGE : "rgba(255,255,255,0.5)", border: `1px solid ${view === "customer" ? ORANGE : "rgba(255,255,255,0.12)"}`, fontFamily: C.body }}><Building2 size={12} /> By customer</button>
            <button onClick={() => { setView("hauler"); setOpenCust(null); }} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full active:scale-95" style={{ background: view === "hauler" ? ORANGE + "22" : NAVY, color: view === "hauler" ? ORANGE : "rgba(255,255,255,0.5)", border: `1px solid ${view === "hauler" ? ORANGE : "rgba(255,255,255,0.12)"}`, fontFamily: C.body }}><Truck size={12} /> By hauler</button>
          </div>
          {/* grand totals */}
          <div className="flex items-center gap-3 rounded-xl px-3 py-2 mb-1" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
            <span className="text-white/45 text-[11px] uppercase tracking-wide" style={{ fontFamily: C.body }}>All shown</span>
            <span className="ml-auto text-xs" style={{ fontFamily: C.body }}>
              <span className="text-white/45">Billed </span><span className="font-bold" style={{ color: ORANGE }}>{money(grand.billed)}</span>
            </span>
            <span className="text-xs" style={{ fontFamily: C.body }}>
              <span className="text-white/45">To hauler </span><span className="font-bold text-white">{money(grand.toHauler)}</span>
            </span>
          </div>
          {/* fuel cost for this date range (its own rollup, not per-order) */}
          {fuel && fuel.fleet && (fuel.fleet.gallons > 0 || fuel.fleet.cost > 0) && (
            <div className="rounded-xl mt-1 overflow-hidden" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
              <button onClick={() => setShowFuel((v) => !v)} className="w-full flex items-center gap-2 px-3 py-2 active:scale-[0.99]">
                <Droplets size={14} className="shrink-0" style={{ color: ORANGE }} />
                <span className="text-white/45 text-[11px] uppercase tracking-wide" style={{ fontFamily: C.body }}>Fuel{from || to ? " (range)" : ""}</span>
                <span className="ml-auto text-xs" style={{ fontFamily: C.body }}>
                  <span className="text-white/45">{Number(fuel.fleet.gallons || 0).toLocaleString(undefined, { maximumFractionDigits: 1 })} gal · </span>
                  <span className="font-bold" style={{ color: ORANGE }}>{money(fuel.fleet.cost)}</span>
                </span>
                <ChevronRight size={14} className="text-white/40 shrink-0" style={{ transform: showFuel ? "rotate(90deg)" : "none", transition: "transform .15s" }} />
              </button>
              {showFuel && (
                <div className="px-3 pb-2" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                  <div className="flex items-center gap-2 mt-1.5 mb-1.5">
                    <span className="text-white/40 text-[11px]" style={{ fontFamily: C.body }}>Price / gallon</span>
                    {editPrice ? (
                      <>
                        <span className="text-white/50 text-xs">$</span>
                        <input value={priceVal} onChange={(e) => setPriceVal(e.target.value)} type="number" inputMode="decimal" step="0.01" autoFocus className="w-20 rounded-md px-2 py-1 text-xs text-white outline-none" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }} />
                        <button onClick={savePrice} disabled={savingPrice} className="rounded-md px-2 py-1 text-[11px] font-bold active:scale-95 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>{savingPrice ? "…" : "Save"}</button>
                        <button onClick={() => setEditPrice(false)} disabled={savingPrice} className="rounded-md px-2 py-1 text-[11px] text-white/55 active:scale-95" style={{ background: "rgba(255,255,255,0.06)", fontFamily: C.body }}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <span className="text-white font-semibold text-xs" style={{ fontFamily: C.body }}>${Number(fuel.fuel_price_default || 0).toFixed(2)}/gal</span>
                        <button onClick={() => { setPriceVal(String(fuel.fuel_price_default || "")); setEditPrice(true); }} className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold active:scale-95" style={{ background: "rgba(255,255,255,0.06)", color: "#cfe0ff", fontFamily: C.body }}><Pencil size={11} /> Edit</button>
                      </>
                    )}
                  </div>
                  {(fuel.trucks || []).filter((t) => t.gallons > 0).length === 0 ? (
                    <div className="text-white/35 text-[11px] py-1">No truck fills in this range.</div>
                  ) : fuel.trucks.filter((t) => t.gallons > 0).map((t) => (
                    <div key={t.label} className="flex items-center justify-between py-1 text-[11px]" style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                      <span className="text-white/70 truncate" style={{ fontFamily: C.body }}>{t.label}</span>
                      <span className="shrink-0 ml-2" style={{ fontFamily: C.body }}><span className="text-white/45">{Number(t.gallons).toLocaleString(undefined, { maximumFractionDigits: 1 })} gal · </span><span className="text-white font-semibold">{money(t.cost)}</span></span>
                    </div>
                  ))}
                  {fuel.unmatched && fuel.unmatched.gallons > 0 && (
                    <div className="flex items-center justify-between py-1 text-[11px]">
                      <span style={{ color: ORANGE, fontFamily: C.body }}>Unmatched</span>
                      <span className="shrink-0 ml-2" style={{ fontFamily: C.body }}><span className="text-white/45">{Number(fuel.unmatched.gallons).toLocaleString(undefined, { maximumFractionDigits: 1 })} gal · </span><span className="text-white font-semibold">{money(fuel.unmatched.cost)}</span></span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="p-4 pt-2 overflow-y-auto" style={{ fontFamily: C.body }}>
          {loading ? (
            <div className="text-white/45 text-sm py-8 text-center flex items-center justify-center gap-2"><Loader2 size={14} className="animate-spin" /> Pulling pricing for {orders.length} order{orders.length === 1 ? "" : "s"}…</div>
          ) : (view === "hauler" ? haulerNames : custNames).length === 0 ? (
            <div className="text-white/40 text-sm py-8 text-center">{needle ? "No matches." : "No completed orders yet."}</div>
          ) : (
            <>
            {netPairs.map((np) => (
              <div key={"net-" + np.name} className="rounded-xl p-3 mb-3" style={{ background: NAVY, border: `1px solid ${(np.net >= 0 ? GREEN : ORANGE)}55` }}>
                <div className="text-white/55 text-[11px] uppercase tracking-wide mb-1.5" style={{ fontFamily: C.body }}>Net with {np.name}</div>
                <div className="flex items-center justify-between text-[11px] mb-1.5" style={{ fontFamily: C.body }}>
                  <span className="text-white/55">They owe you <span className="font-bold" style={{ color: GREEN }}>{money(np.owed)}</span></span>
                  <span className="text-white/55">You owe them <span className="font-bold" style={{ color: ORANGE }}>{money(np.owe)}</span></span>
                </div>
                <div className="text-sm font-bold" style={{ color: np.net >= 0 ? GREEN : ORANGE, fontFamily: C.cond }}>
                  {np.net >= 0 ? `Net ${money(np.net)} — in your favor` : `Net ${money(-np.net)} — you owe`}
                </div>
              </div>
            ))}
            {(view === "hauler" ? haulerNames : custNames).map((name, ci) => {
              const names = view === "hauler" ? haulerNames : custNames;
              const list = view === "hauler" ? haulerGroups[name] : groups[name];
              const amt = view === "hauler" ? haulerAmt[name] : null;
              const t = view === "hauler" ? null : sumFor(list);
              const open = openCust === name || autoOpen;
              const last = ci === names.length - 1;
              const selfPickup = view === "hauler" && amt.selfPickup;
              const headTotal = view === "hauler" ? amt.total : t.billed;
              return (
                <div key={name} className={last ? "mb-2" : "mb-4 pb-4"} style={last ? undefined : { borderBottom: "2px solid rgba(255,255,255,0.12)" }}>
                  <button onClick={() => setOpenCust(open && openCust === name ? null : name)} className="w-full flex items-center justify-between rounded-xl px-3 py-2.5 active:scale-[0.99]" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                    <span className="flex items-center gap-2 min-w-0">
                      {selfPickup ? <Package size={15} className="shrink-0" style={{ color: GREEN }} /> : view === "hauler" ? <Truck size={15} className="shrink-0" style={{ color: ORANGE }} /> : <Building2 size={15} className="shrink-0" style={{ color: ORANGE }} />}
                      <span className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{name}</span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0" style={{ background: ORANGE + "22", color: ORANGE }}>{list.length}</span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="text-right leading-tight">
                        <span className="block text-xs font-bold" style={{ color: selfPickup ? GREEN : ORANGE }}>{money(headTotal)}</span>
                        <span className="block text-[10px] text-white/45">{selfPickup ? "they owe (self-pickup)" : view === "hauler" ? "to hauler" : `to hauler ${money(t.toHauler)}`}</span>
                      </span>
                      <ChevronRight size={16} className="text-white/40" style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }} />
                    </span>
                  </button>
                  {open && (
                    <div className="mt-1.5 mb-1">
                      {list.map((o) => {
                        const r = px[o.ref] || {};
                        const rowKey = name + "|" + o.ref;
                        const oOpen = openOrder === rowKey;
                        const inv = r.invoice;
                        const paid = inv && inv.status === "paid";
                        const payingThis = payingOrder === o.ref;
                        const share = view === "hauler" ? (amt[o.ref] || 0) : null;
                        return (
                          <div key={rowKey} style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
                            <button onClick={() => setOpenOrder(oOpen ? null : rowKey)} className="w-full grid items-center gap-2 px-3 py-1.5 text-left active:scale-[0.99]" style={{ gridTemplateColumns: "1fr auto" }}>
                              <div className="min-w-0">
                                <div className="text-white/85 text-xs font-semibold truncate" style={{ fontFamily: C.body }}>
                                  {orderDateUS(o.when) || o.when || "—"} · {o.ref}
                                  {inv && <span className="ml-1.5 text-[9px] font-bold px-1 py-0.5 rounded uppercase" style={{ background: paid ? GREEN + "22" : "rgba(255,170,60,0.16)", color: paid ? GREEN : ORANGE }}>{paid ? "paid" : "outstanding"}</span>}
                                </div>
                                <div className="text-white/40 text-[11px] truncate" style={{ fontFamily: C.body }}>{o.mix || "—"} · {r.yards != null ? `${r.yards} yd` : o.qty}{o.site ? ` · ${o.site}` : ""}</div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-right leading-tight">
                                  {view === "hauler" ? (
                                    <>
                                      <span className="block text-sm font-bold" style={{ color: selfPickup ? GREEN : "#fff", fontFamily: C.body }}>{money(share)}</span>
                                      <span className="block text-[10px] text-white/45" style={{ fontFamily: C.body }}>{selfPickup ? "owes" : "to hauler"}</span>
                                    </>
                                  ) : (
                                    <>
                                      <span className="block text-sm font-bold" style={{ color: r.error ? "#ff8a85" : "#fff", fontFamily: C.body }}>{r.error ? "error" : money(r.billed)}</span>
                                      <span className="block text-[10px] text-white/45" style={{ fontFamily: C.body }}>to hauler {money(r.toHauler)}</span>
                                    </>
                                  )}
                                </span>
                                <ChevronRight size={14} className="text-white/40" style={{ transform: oOpen ? "rotate(90deg)" : "none", transition: "transform .15s" }} />
                              </div>
                            </button>
                            {oOpen && (
                              <div className="px-3 pb-2.5 pt-0.5" style={{ background: "rgba(255,255,255,0.02)" }}>
                                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] mb-2" style={{ fontFamily: C.body }}>
                                  <Drow label="Customer" val={o.customer} />
                                  <Drow label="Job" val={o.site} />
                                  <Drow label="Mix" val={o.mix} />
                                  <Drow label="Yards" val={r.yards != null ? `${r.yards} yd` : o.qty} />
                                  <Drow label="Base $/yd" val={r.unit != null ? `${money(r.unit)}/yd` : "—"} />
                                  <Drow label="On site" val={r.onsite && r.onsite.minutes ? `${fmtMins(r.onsite.minutes)}${r.onsite.trucks > 1 ? ` total · ${r.onsite.trucks} trucks` : ""}` : "—"} />
                                </div>
                                {/* Itemized cost breakdown — each line adds up to Billed, so a
                                    figure that looks off can be traced to its component. */}
                                {!r.error && (
                                  <div className="rounded-lg px-2.5 py-2 mb-2" style={{ background: NAVY }}>
                                    <div className="text-white/40 text-[10px] uppercase tracking-wide mb-1.5" style={{ fontFamily: C.body }}>Cost breakdown</div>
                                    <div className="text-[11px]" style={{ fontFamily: C.body }}>
                                      <Brow label={`Concrete${r.unit != null && Number(r.yards) > 0 ? ` (${money(r.unit)}/yd × ${r.yards} yd)` : ""}`} val={money(r.ext)} />
                                      {r.billDelivery ? <Brow label={`Hauler fee${r.deliveryRate ? ` (${money(r.deliveryRate)}/yd${r.miles != null ? ` · ${r.miles} mi` : ""})` : ""}`} val={money(r.billDelivery)} /> : null}
                                      {r.fiberAmt ? <Brow label={`Fiber${r.fiberLbs ? ` (${r.fiberLbs} lb)` : ""}`} val={money(r.fiberAmt)} /> : null}
                                      {r.otherAdmix ? <Brow label="Other admixtures" val={money(r.otherAdmix)} /> : null}
                                      {r.shortLoad ? <Brow label="Short-load fee" val={money(r.shortLoad)} /> : null}
                                      {r.backhaul ? <Brow label="Back-haul fee" val={money(r.backhaul)} /> : null}
                                      {r.standby ? <Brow label={r.onsite && r.onsite.trucks > 1 ? "Standby (per truck)" : "Standby"} val={money(r.standby)} /> : null}
                                      <Brow label="Sales tax" val={money(r.tax)} />
                                      <div className="flex justify-between gap-2 pt-1 mt-1" style={{ borderTop: "1px solid rgba(255,255,255,0.12)" }}>
                                        <span className="text-white font-bold">Billed total</span>
                                        <span className="font-bold" style={{ color: ORANGE }}>{money(r.billed)}</span>
                                      </div>
                                      {r.invoiceAmt != null && Math.abs((r.invoiceAmt || 0) - (r.billed || 0)) >= 0.02 && (
                                        <div className="flex justify-between gap-2 text-[10px] mt-0.5" style={{ color: WARN }}>
                                          <span>QuickBooks invoice</span>
                                          <span>{money(r.invoiceAmt)} (Δ {money((r.invoiceAmt || 0) - (r.billed || 0))})</span>
                                        </div>
                                      )}
                                      <div className="mt-1 pt-1" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                                        <Brow label="To hauler (delivery cost)" val={r.selfHaul ? "— self-pickup" : money(r.toHauler)} muted />
                                        {view === "hauler" && !selfPickup && <Brow label={`This hauler (${name})`} val={money(share)} muted />}
                                      </div>
                                    </div>
                                  </div>
                                )}
                                {inv ? (
                                  <div className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5" style={{ background: NAVY }}>
                                    <span className="text-[11px] min-w-0 truncate" style={{ fontFamily: C.body }}>
                                      <span className="text-white/45">Invoice {inv.number} · </span>
                                      <span style={{ color: paid ? GREEN : ORANGE, fontWeight: 700 }}>{inv.manually_paid ? "paid (manual)" : inv.status}</span>
                                    </span>
                                    {paid && !inv.manually_paid ? (
                                      <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: GREEN + "22", color: GREEN }}>QB PAID</span>
                                    ) : (
                                      <button onClick={() => togglePaidOrder(o, inv)} disabled={payingThis} className="shrink-0 rounded-md px-2 py-1 text-[11px] font-bold active:scale-95 disabled:opacity-50 flex items-center gap-1" style={inv.manually_paid ? { background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.7)", fontFamily: C.body } : { background: GREEN + "22", color: GREEN, border: `1px solid ${GREEN}55`, fontFamily: C.body }}>
                                        {payingThis ? <Loader2 size={11} className="animate-spin" /> : (inv.manually_paid ? null : <Check size={11} />)}
                                        {inv.manually_paid ? "Mark outstanding" : "Mark paid"}
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <div className="text-white/35 text-[11px] rounded-lg px-2.5 py-1.5" style={{ background: NAVY, fontFamily: C.body }}>No invoice for this order yet — it can be marked paid once it's invoiced in QuickBooks.</div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function CalendarModal({ orders, trucks, onStatus, onAssign, onCancel, onEdited, onCreated, onDriver, onClose }) {
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const todayKey = localToday();
  const [selected, setSelected] = useState(todayKey);

  const active = orders.filter((o) => o.status !== "complete");
  const byDay = {};
  for (const o of active) (byDay[o.when] ||= []).push(o);
  for (const day of Object.keys(byDay)) byDay[day].sort(byTimeAsc);   // earliest first within each day
  const yardsFor = (key) => (byDay[key] || []).reduce((s, o) => s + parseYards(o.qty), 0);

  const pad = (n) => String(n).padStart(2, "0");
  const monthPrefix = `${ym.y}-${pad(ym.m + 1)}`;
  const keyOf = (d) => `${monthPrefix}-${pad(d)}`;
  const firstDow = new Date(ym.y, ym.m, 1).getDay();          // 0 = Sunday
  const daysInMonth = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const monthLabel = new Date(ym.y, ym.m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const monthYards = active.filter((o) => (o.when || "").startsWith(monthPrefix)).reduce((s, o) => s + parseYards(o.qty), 0);
  const shiftMonth = (delta) => setYm(({ y, m }) => { const d = new Date(y, m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const selOrders = byDay[selected] || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-3xl rounded-2xl overflow-hidden max-h-[94vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><CalendarDays size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Delivery calendar</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="p-4 sm:p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
          {/* month nav + month total */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <button onClick={() => shiftMonth(-1)} title="Previous month" className="p-1.5 rounded-lg active:scale-90" style={{ background: NAVY }}><ChevronLeft size={16} color="#fff" /></button>
              <div style={{ fontFamily: C.cond }} className="text-white text-lg sm:text-xl font-bold text-center" >{monthLabel}</div>
              <button onClick={() => shiftMonth(1)} title="Next month" className="p-1.5 rounded-lg active:scale-90" style={{ background: NAVY }}><ChevronRight size={16} color="#fff" /></button>
              <button onClick={() => setYm({ y: now.getFullYear(), m: now.getMonth() })} className="ml-1 text-xs font-semibold px-2.5 py-1 rounded-lg active:scale-95" style={{ background: NAVY, color: ORANGE }}>Today</button>
            </div>
            <div className="text-right shrink-0">
              <span className="text-white/45 text-xs">Month total </span>
              <span style={{ color: ORANGE, fontFamily: C.cond }} className="text-lg font-bold">{fmtYards(monthYards)} CY</span>
            </div>
          </div>
          {/* weekday row */}
          <div className="grid grid-cols-7 gap-1 mb-1">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="text-center text-white/40 text-[11px] uppercase tracking-wide py-1">{d}</div>)}
          </div>
          {/* day grid */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((d, i) => {
              if (d === null) return <div key={i} />;
              const key = keyOf(d);
              const y = yardsFor(key);
              const isToday = key === todayKey;
              const isSel = key === selected;
              const hasClash = (byDay[key] || []).some((o) => o.clash && o.clash.length);
              return (
                <button key={i} onClick={() => setSelected(key)} className="relative aspect-square rounded-lg p-1 flex flex-col items-center active:scale-95 transition-transform overflow-hidden"
                  style={{ background: isSel ? ORANGE + "26" : NAVY, border: `1px solid ${isSel ? ORANGE : hasClash ? WARN : isToday ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.05)"}` }}>
                  {hasClash && <AlertTriangle size={11} color={WARN} className="absolute top-0.5 right-0.5" />}
                  <span className="text-xs font-semibold self-start px-0.5" style={{ color: isToday ? ORANGE : "#fff", fontFamily: C.body }}>{d}</span>
                  {y > 0 && (
                    <span className="mt-auto mb-0.5 text-[11px] sm:text-sm font-bold leading-none" style={{ color: ORANGE, fontFamily: C.cond }}>{fmtYards(y)}<span className="text-[8px] text-white/40"> CY</span></span>
                  )}
                </button>
              );
            })}
          </div>
          {/* selected-day detail */}
          <div className="mt-4 pt-3" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
            <div className="flex items-end justify-between mb-2">
              <div style={{ fontFamily: C.cond }} className="text-white text-lg font-bold">{formatOrderDateLong(selected)}</div>
              <div className="text-right shrink-0"><span style={{ color: ORANGE, fontFamily: C.cond }} className="text-xl font-bold">{fmtYards(yardsFor(selected))}</span> <span className="text-white/45 text-xs">CY · {selOrders.length} order{selOrders.length === 1 ? "" : "s"}</span></div>
            </div>
            {selOrders.length === 0 ? (
              <div className="text-white/40 text-sm py-4 text-center">No orders this day.</div>
            ) : (
              selOrders.map((o) => <OrderRow key={o.ref} o={o} trucks={trucks} onStatus={onStatus} onAssign={onAssign} onCancel={onCancel} onEdited={onEdited} onCreated={onCreated} onDriver={onDriver} />)
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Staff modal: schedule a new order for a customer. Truck is optional — orders
// start 'scheduled' and a truck can be assigned later from the board.
function NewOrderModal({ trucks, onClose, onCreated, initial, simple = false }) {
  // `initial` (from "Order again") pre-fills spec/site/notes/time and the
  // customer (matched by name once the roster loads). Date is always re-picked.
  const canFinance = useContext(FinanceContext);   // workers don't see the COD payment box
  const drivers = useContext(DriversContext);
  const [customers, setCustomers] = useState([]);
  const [custFilter, setCustFilter] = useState("");
  const [customerId, setCustomerId] = useState(null);
  const [addingCust, setAddingCust] = useState(false);   // "New customer" form open
  const [custMsg, setCustMsg] = useState(null);          // result of adding one
  const [site, setSite] = useState(initial?.site || "");
  const [date, setDate] = useState("");
  const [time, setTime] = useState(/^\d{2}:\d{2}/.test(initial?.time || "") ? initial.time : "");
  const [truck, setTruck] = useState("");
  const [driver, setDriver] = useState("");
  const [notes, setNotes] = useState(String(initial?.notes || "").replace(/\s*—?\s*Short load fee \$200 \(accepted\)\s*/i, "").trim());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [created, setCreated] = useState(null);   // COD order awaiting payment box

  useEffect(() => {
    getCustomers().then((cs) => {
      setCustomers(cs);
      if (initial?.customer) { const m = cs.find((c) => c.name === initial.customer); if (m) setCustomerId(m.id); }
    }).catch((e) => setErr(e.message));
  }, []);

  const selCust = customers.find((c) => c.id === customerId);
  const spec = useConcreteSpec(initial, selCust?.name, true);   // single-mix customers (Landers) lock the mix
  const f = custFilter.trim().toLowerCase();
  const shown = f ? customers.filter((c) => c.name.toLowerCase().includes(f)).slice(0, 25) : [];
  const canSubmit = customerId && site.trim() && spec.valid && date >= localToday() && !busy;

  const submit = async () => {
    setErr(""); setBusy(true);
    try {
      let finalNotes = notes.trim();
      if (spec.shortNote) finalNotes = (finalNotes ? finalNotes + " — " : "") + spec.shortNote;
      const o = await createOrder({ customer_id: customerId, site: site.trim(), scheduled_for: date, time, truck: truck || null, driver, notes: finalNotes, ...spec.build() });
      if (o.prepay_required && canFinance) { setCreated(o); setBusy(false); }   // COD → show payment box (staff only)
      else onCreated(o);
    } catch (e) { setErr(e.message); setBusy(false); }
  };

  const inCls = "w-full rounded-lg px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  const lbl = "text-white/50 text-xs uppercase tracking-wide mb-1 block";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><CalendarPlus size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">New order</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        {created ? (
          <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
            <div className="w-12 h-12 rounded-full flex items-center justify-center mb-3" style={{ background: "#6aa9ff22" }}><CreditCard size={26} color="#6aa9ff" /></div>
            <div className="text-white text-lg font-bold" style={{ fontFamily: C.cond }}>Order {created.ref} created</div>
            <div className="text-xs font-semibold mb-3" style={{ color: "#6aa9ff" }}>{created.customer} is COD — send a payment request to the office to generate an invoice.</div>
            <CodControls o={created} />
            <button onClick={() => onCreated(created)} className="w-full mt-4 rounded-xl py-2.5 font-bold active:scale-[0.98]" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>Done</button>
            <div className="text-white/35 text-[11px] mt-2 text-center" style={{ fontFamily: C.body }}>You can also do this later from the order on the board.</div>
          </div>
        ) : (
        <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
          <label className={lbl}>Customer</label>
          {selCust ? (
            <div className="mb-3">
              <div className="flex items-center justify-between rounded-lg px-3 py-2" style={{ background: NAVY, border: `1px solid ${selCust.cod ? "#6aa9ff" : ORANGE}` }}>
                <span className="flex items-center gap-2 min-w-0">
                  <span className="text-white text-sm truncate">{selCust.name}</span>
                  {selCust.cod && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0" style={{ background: "#6aa9ff22", color: "#6aa9ff" }}>COD</span>}
                </span>
                <button onClick={() => { setCustomerId(null); setCustFilter(""); setCustMsg(null); }} className="text-xs shrink-0 ml-2" style={{ color: ORANGE }}>change</button>
              </div>
              {selCust.cod && <div className="mt-1.5 rounded-lg px-3 py-2 text-xs font-semibold flex items-center gap-1.5" style={{ background: "#6aa9ff1a", color: "#6aa9ff", fontFamily: C.body }}><CreditCard size={13} /> COD customer — send a payment request to the office to generate an invoice.</div>}
              {custMsg && <div className="mt-1.5 rounded-lg px-3 py-2 text-xs" style={{ background: custMsg.ok ? GREEN + "1a" : WARN + "1a", color: custMsg.ok ? GREEN : WARN, fontFamily: C.body }}>{custMsg.text}</div>}
            </div>
          ) : addingCust ? (
            <NewCustomerForm
              initialName={custFilter.trim()}
              onCancel={() => setAddingCust(false)}
              onAdded={(c, m) => { setCustomers((cs) => [...cs.filter((x) => x.id !== c.id), c]); setCustomerId(c.id); setCustMsg(m); setAddingCust(false); }}
            />
          ) : (
            <div className="mb-3">
              <div className="flex items-center gap-2 rounded-lg px-3 py-2" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)" }}>
                <Search size={14} className="text-white/40" />
                <input value={custFilter} onChange={(e) => setCustFilter(e.target.value)} placeholder="Search customer…" className="bg-transparent outline-none text-sm text-white w-full placeholder:text-white/30" autoFocus />
              </div>
              {shown.length > 0 && (
                <div className="max-h-40 overflow-y-auto mt-1 rounded-lg" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                  {shown.map((c) => (
                    <button key={c.id} onClick={() => setCustomerId(c.id)} className="w-full text-left px-3 py-2 text-sm text-white border-b border-white/5 active:bg-white/10 flex items-center justify-between gap-2">
                      <span className="truncate">{c.name}</span>
                      {c.cod && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0" style={{ background: "#6aa9ff22", color: "#6aa9ff" }}>COD</span>}
                    </button>
                  ))}
                </div>
              )}
              <button type="button" onClick={() => setAddingCust(true)} className="w-full mt-1 rounded-lg px-3 py-2 flex items-center gap-2 text-sm font-semibold text-left" style={{ color: ORANGE, border: `1px solid ${ORANGE}55`, fontFamily: C.body }}>
                <Plus size={14} className="shrink-0" /> <span className="truncate">{f && shown.length === 0 ? `Not found. Add "${custFilter.trim()}"` : "New customer"}</span>
              </button>
            </div>
          )}

          <label className={lbl}>Job site</label>
          <AddressInput value={site} onChange={setSite} placeholder="Type address or business name" inCls={inCls} inSt={inSt} wrapClass="mb-3" />

          {spec.fields}

          <div className="grid grid-cols-2 gap-3 mb-3">
            <div className="min-w-0"><label className={lbl}>Date</label><input type="date" min={localToday()} value={date} onChange={(e) => { setDate(e.target.value); setErr(""); }} className={inCls} style={inSt} /></div>
            <div className="min-w-0"><label className={lbl}>Time (optional)</label><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inCls} style={inSt} /></div>
          </div>

          {!simple && (<>
          <label className={lbl}>Truck (optional)</label>
          <select value={truck} onChange={(e) => setTruck(e.target.value)} className={inCls} style={inSt}>
            <option value="">Unassigned</option>
            {mixerTrucks(trucks).map((t) => <option key={t.label} value={t.label}>{t.label}</option>)}
          </select>
          <p className="text-white/35 text-xs mt-1 mb-3">Assign a truck now or later from the board.</p>

          <label className={lbl}>Driver (optional)</label>
          <select value={driver} onChange={(e) => setDriver(e.target.value)} className={inCls + " mb-3"} style={inSt}>
            <option value="">Unassigned</option>
            {drivers.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          </>)}

          <label className={lbl}>Notes (optional)</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="e.g. pump truck needed, call on arrival" className={inCls + " mb-3 resize-none"} style={inSt} />

          {err && <div className="rounded-lg px-3 py-2 mb-3 text-xs" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}

          <button onClick={submit} disabled={!canSubmit} className="w-full rounded-xl py-2.5 flex items-center justify-center gap-2 font-bold active:scale-[0.98] transition-transform disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <CalendarPlus size={16} />} Schedule order
          </button>
        </div>
        )}
      </div>
    </div>
  );
}

// Local YYYY-MM-DD for "today" (the office's own timezone).
function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
// First and last calendar day of the current local month, as ISO yyyy-mm-dd.
// Used to default the Costs date range to "this month".
function monthBounds() {
  const d = new Date();
  const y = d.getFullYear(), m = d.getMonth();   // m is 0-based
  const p = (n) => String(n).padStart(2, "0");
  const last = new Date(y, m + 1, 0).getDate();   // day 0 of next month = last day of this one
  return { first: `${y}-${p(m + 1)}-01`, last: `${y}-${p(m + 1)}-${p(last)}` };
}
// Classify an order by its scheduled date: "today" (today or overdue) vs
// "upcoming" (a future date). Handles legacy "today"/"tomorrow"; unknown → today
// so nothing ever disappears.
function orderDay(when, today) {
  const s = (when || "").trim().toLowerCase();
  if (s === "tomorrow") return "upcoming";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s > today ? "upcoming" : "today";
  return "today";
}
// "14:30" -> "2:30 PM". Anything that isn't HH:MM comes back untouched.
function fmtClock(time) {
  const m = /^(\d{1,2}):(\d{2})/.exec((time || "").trim());
  if (!m || /[ap]m/i.test(time)) return time || "";
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}
// Minutes from now until an order is due (negative = past due); null without a
// real date and time.
function minsUntilDue(o) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(o.when || "") && /^\d{1,2}:\d{2}$/.test((o.time || "").trim())
    ? new Date(`${o.when}T${o.time.trim().padStart(5, "0")}:00`) : null;
  return d && !isNaN(d) ? Math.round((d.getTime() - Date.now()) / 60000) : null;
}
const spanLabel = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ""}`);
// Has anyone put a truck on it — on the order itself or on any of its loads?
const hasTruck = (o) => (o.truck && o.truck !== "—") || (o.loads || []).some((l) => l.truck && l.truck !== "—");
const LATE_AFTER_MIN = 10;   // minutes past the order time before it reads as late
// Sort a day's orders by scheduled time, earliest first. Times are "HH:MM"
// (24-hour, from the time picker) so a string compare is chronological; orders
// with no time set sort to the bottom.
function byTimeAsc(a, b) {
  return String(a.time || "99:99").localeCompare(String(b.time || "99:99"));
}
// Order's scheduled date as US M/D/YYYY with no leading zeros: "2026-06-08" ->
// "6/8/2026". Returns "" for legacy/blank values so callers can fall back.
function orderDateUS(when) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((when || "").trim());
  return m ? `${Number(m[2])}/${Number(m[3])}/${m[1]}` : "";
}
// Human-readable scheduled date: "2026-06-08" -> "Mon, Jun 8" (adds the year only
// if it's not the current year). Legacy "today"/"tomorrow" are just capitalized.
function formatOrderDate(when) {
  const s = (when || "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) {
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const opts = { weekday: "short", month: "short", day: "numeric" };
    if (dt.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
    return dt.toLocaleDateString(undefined, opts);
  }
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}
// Longer, prominent form for day headers: "Monday, June 8".
function formatOrderDateLong(when) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((when || "").trim());
  if (m) {
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const opts = { weekday: "long", month: "long", day: "numeric" };
    if (dt.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
    return dt.toLocaleDateString(undefined, opts);
  }
  return formatOrderDate(when);
}
// Pull the yard number out of a quantity string ("10 CY" -> 10), for daily totals.
function parseYards(qty) {
  const m = /([\d.]+)/.exec(qty || "");
  return m ? parseFloat(m[1]) : 0;
}
// Tidy a yard total: 42 -> "42", 10.5 -> "10.5".
function fmtYards(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
// Slump + admixtures as one line: '5" slump · Fiber, Color' (empty if neither set).
function orderExtras(o) {
  return [o.slump ? `${o.slump} slump` : "", o.admixtures].filter(Boolean).join(" · ");
}

// One shared audio context, unlocked on the first user interaction (browsers
// block sound until then). orderChime() then plays an attention chime.
let _audioCtx = null;
function getAudioCtx() {
  if (!_audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) _audioCtx = new Ctx();
  }
  return _audioCtx;
}
function unlockAudio() {
  const ctx = getAudioCtx();
  if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
}
function orderChime() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const play = () => {
      const start = ctx.currentTime + 0.05;
      // Alternating two-tone alarm (a "new order!" buzzer), more attention-grabbing.
      [988, 740, 988, 740, 988, 740].forEach((freq, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.connect(g); g.connect(ctx.destination); o.type = "square"; o.frequency.value = freq;
        const t = start + i * 0.2;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.start(t); o.stop(t + 0.2);
      });
    };
    // Schedule the tones only once the context is actually running, or they play silently.
    if (ctx.state === "suspended") ctx.resume().then(play).catch(() => {});
    else play();
  } catch { /* audio blocked — banner + notification still show */ }
}
function desktopNotify(o) {
  try {
    if (window.Notification && Notification.permission === "granted") {
      new Notification("New concrete order request", { body: `${o.customer} · ${o.qty} ${o.mix} (${o.ref})`, tag: o.ref });
    }
  } catch { /* ignore */ }
}
// A gentle rising "ding-dong" for new chat messages — deliberately softer and
// distinct from the order buzzer (orderChime) so staff can tell them apart.
function messageChime() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const play = () => {
      const start = ctx.currentTime + 0.05;
      [660, 880].forEach((freq, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.connect(g); g.connect(ctx.destination); o.type = "sine"; o.frequency.value = freq;
        const t = start + i * 0.16;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        o.start(t); o.stop(t + 0.32);
      });
    };
    if (ctx.state === "suspended") ctx.resume().then(play).catch(() => {});
    else play();
  } catch { /* audio blocked — title flash + badge still show */ }
}

// Staff price sheet: rates that fill the batch-ticket pricing block. Base $/yd by
// mix (+ internal haul), per-customer overrides, and the fee/tax settings.
function PriceSheetModal({ onClose }) {
  const [sheet, setSheet] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => { getPriceSheet().then(setSheet).catch((e) => setMsg({ ok: false, text: e.message })); }, []);

  const set = (k, v) => setSheet((s) => ({ ...s, [k]: v }));
  const setRow = (list, i, k, v) => setSheet((s) => ({ ...s, [list]: s[list].map((r, j) => (j === i ? { ...r, [k]: v } : r)) }));
  const addRow = (list, blank) => setSheet((s) => ({ ...s, [list]: [...(s[list] || []), blank] }));
  const delRow = (list, i) => setSheet((s) => ({ ...s, [list]: s[list].filter((_, j) => j !== i) }));

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const clean = {
        tax_pct: Number(sheet.tax_pct) || 0,
        short_load_fee: Number(sheet.short_load_fee) || 0,
        short_load_under_yd: Number(sheet.short_load_under_yd) || 0,
        backhaul_per_yd: Number(sheet.backhaul_per_yd) || 0,
        backhaul_under_yd: Number(sheet.backhaul_under_yd) || 0,
        standby_per_hour: Number(sheet.standby_per_hour) || 0,
        standby_free_hours: Number(sheet.standby_free_hours) || 0,
        mixes: (sheet.mixes || []).filter((m) => (m.mix || "").trim()).map((m) => ({ mix: m.mix.trim(), price: Number(m.price) || 0, haul: Number(m.haul) || 0 })),
        overrides: (sheet.overrides || []).filter((o) => (o.customer || "").trim()).map((o) => ({ customer: o.customer.trim(), mix: (o.mix || "").trim(), price: Number(o.price) || 0 })),
        admixtures: (sheet.admixtures || []).filter((a) => (a.name || "").trim()).map((a) => ({ name: a.name.trim(), rate: Number(a.rate) || 0, per: ["lb", "gallon"].includes(a.per) ? a.per : "yard" })),
        self_haul_customers: (sheet.self_haul_customers || []).filter((c) => (c || "").trim()).map((c) => c.trim()),
        standby_exempt_customers: (sheet.standby_exempt_customers || []).filter((c) => (c || "").trim()).map((c) => c.trim()),
        tax_exempt_customers: (sheet.tax_exempt_customers || []).filter((c) => (c || "").trim()).map((c) => c.trim()),
      };
      setSheet(await savePriceSheet(clean));
      setMsg({ ok: true, text: "Price sheet saved." });
    } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };

  const inCls = "rounded-lg px-2 py-1.5 text-sm text-white outline-none w-full";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  const lbl = "text-white/50 text-[11px] uppercase tracking-wide";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-2xl rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5 shrink-0" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><Calculator size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Price sheet</span></div>
          <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        {!sheet ? (
          <div className="p-8 text-center text-white/50" style={{ fontFamily: C.body }}>Loading…</div>
        ) : (
          <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
            {/* settings */}
            <div className="text-white/50 text-xs uppercase tracking-wide mb-2">Settings</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
              <label><span className={lbl}>Sales tax %</span><input type="number" step="0.01" value={sheet.tax_pct} onChange={(e) => set("tax_pct", e.target.value)} className={inCls} style={inSt} /></label>
              <label><span className={lbl}>Short-load fee $</span><input type="number" value={sheet.short_load_fee} onChange={(e) => set("short_load_fee", e.target.value)} className={inCls} style={inSt} /></label>
              <label><span className={lbl}>…order ≤ (yd)</span><input type="number" value={sheet.short_load_under_yd} onChange={(e) => set("short_load_under_yd", e.target.value)} className={inCls} style={inSt} /></label>
              <label><span className={lbl}>Back-haul $/yd</span><input type="number" value={sheet.backhaul_per_yd} onChange={(e) => set("backhaul_per_yd", e.target.value)} className={inCls} style={inSt} /></label>
              <label><span className={lbl}>…load ≤ (yd)</span><input type="number" value={sheet.backhaul_under_yd} onChange={(e) => set("backhaul_under_yd", e.target.value)} className={inCls} style={inSt} /></label>
              <label><span className={lbl}>Standby $/hr (after free)</span><input type="number" value={sheet.standby_per_hour} onChange={(e) => set("standby_per_hour", e.target.value)} className={inCls} style={inSt} /></label>
              <label><span className={lbl}>Free hours on site</span><input type="number" step="0.25" value={sheet.standby_free_hours} onChange={(e) => set("standby_free_hours", e.target.value)} className={inCls} style={inSt} /></label>
            </div>

            {/* mixes */}
            <div className="flex items-center justify-between mb-2">
              <div className="text-white/50 text-xs uppercase tracking-wide">Mix prices ($/yd)</div>
              <button onClick={() => addRow("mixes", { mix: "", price: "", haul: "" })} className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: ORANGE + "22", color: ORANGE }}>+ Add mix</button>
            </div>
            <div className="grid gap-1.5 mb-1 text-white/40 text-[10px] uppercase" style={{ gridTemplateColumns: "1fr 90px 90px 28px" }}><span>Mix / product</span><span>Price/yd</span><span>Haul/yd</span><span></span></div>
            {(sheet.mixes || []).map((m, i) => (
              <div key={i} className="grid gap-1.5 mb-1.5 items-center" style={{ gridTemplateColumns: "1fr 90px 90px 28px" }}>
                <input value={m.mix} onChange={(e) => setRow("mixes", i, "mix", e.target.value)} placeholder="e.g. 3000 PSI" className={inCls} style={inSt} />
                <input type="number" value={m.price} onChange={(e) => setRow("mixes", i, "price", e.target.value)} className={inCls} style={inSt} />
                <input type="number" value={m.haul} onChange={(e) => setRow("mixes", i, "haul", e.target.value)} title="Haul portion (tracked, not printed)" className={inCls} style={inSt} />
                <button onClick={() => delRow("mixes", i)} className="p-1.5 rounded-lg active:scale-90" style={{ background: "rgba(239,83,80,0.12)" }}><Trash2 size={13} color="#ff8a85" /></button>
              </div>
            ))}
            {(sheet.mixes || []).length === 0 && <div className="text-white/30 text-xs py-1">No mixes yet — add one.</div>}
            <div className="text-white/35 text-[11px] mt-1 mb-4">Haul is the portion built into the price — tracked for your records, not printed on the ticket.</div>

            {/* overrides */}
            <div className="flex items-center justify-between mb-2">
              <div className="text-white/50 text-xs uppercase tracking-wide">Customer overrides</div>
              <button onClick={() => addRow("overrides", { customer: "", mix: "", price: "" })} className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: "#6aa9ff22", color: "#6aa9ff" }}>+ Add override</button>
            </div>
            <div className="grid gap-1.5 mb-1 text-white/40 text-[10px] uppercase" style={{ gridTemplateColumns: "1fr 1fr 90px 28px" }}><span>Customer</span><span>Mix (blank = any)</span><span>Price/yd</span><span></span></div>
            {(sheet.overrides || []).map((o, i) => (
              <div key={i} className="grid gap-1.5 mb-1.5 items-center" style={{ gridTemplateColumns: "1fr 1fr 90px 28px" }}>
                <input value={o.customer} onChange={(e) => setRow("overrides", i, "customer", e.target.value)} placeholder="Customer name" className={inCls} style={inSt} />
                <input value={o.mix} onChange={(e) => setRow("overrides", i, "mix", e.target.value)} placeholder="any mix" className={inCls} style={inSt} />
                <input type="number" value={o.price} onChange={(e) => setRow("overrides", i, "price", e.target.value)} className={inCls} style={inSt} />
                <button onClick={() => delRow("overrides", i)} className="p-1.5 rounded-lg active:scale-90" style={{ background: "rgba(239,83,80,0.12)" }}><Trash2 size={13} color="#ff8a85" /></button>
              </div>
            ))}

            {/* admixtures */}
            <div className="flex items-center justify-between mb-2 mt-4">
              <div className="text-white/50 text-xs uppercase tracking-wide">Admixture add-ons</div>
              <button onClick={() => addRow("admixtures", { name: "", rate: "", per: "yard" })} className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: GREEN + "22", color: GREEN }}>+ Add admixture</button>
            </div>
            <div className="grid gap-1.5 mb-1 text-white/40 text-[10px] uppercase" style={{ gridTemplateColumns: "1fr 90px 90px 28px" }}><span>Name (as on protocol)</span><span>Rate $</span><span>Per</span><span></span></div>
            {(sheet.admixtures || []).map((a, i) => (
              <div key={i} className="grid gap-1.5 mb-1.5 items-center" style={{ gridTemplateColumns: "1fr 90px 90px 28px" }}>
                <input value={a.name} onChange={(e) => setRow("admixtures", i, "name", e.target.value)} placeholder="e.g. Fiber" className={inCls} style={inSt} />
                <input type="number" step="0.01" value={a.rate} onChange={(e) => setRow("admixtures", i, "rate", e.target.value)} className={inCls} style={inSt} />
                <select value={a.per} onChange={(e) => setRow("admixtures", i, "per", e.target.value)} className={inCls} style={inSt}>
                  <option value="yard">per yard</option>
                  <option value="lb">per lb</option>
                  <option value="gallon">per gallon</option>
                </select>
                <button onClick={() => delRow("admixtures", i)} className="p-1.5 rounded-lg active:scale-90" style={{ background: "rgba(239,83,80,0.12)" }}><Trash2 size={13} color="#ff8a85" /></button>
              </div>
            ))}
            <div className="text-white/35 text-[11px] mt-1">Charged when the admixture is on the order. "Per lb" uses the fiber lbs/yd from the order. "Per gallon" uses the amount batched on the ticket. Name it to match how it reads on the dornerBatch protocol.</div>

            {/* self-haul / pickup customers */}
            <div className="flex items-center justify-between mb-2 mt-4">
              <div className="text-white/50 text-xs uppercase tracking-wide">Self-haul / pickup customers</div>
              <button onClick={() => setSheet((s) => ({ ...s, self_haul_customers: [...(s.self_haul_customers || []), ""] }))} className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: "#6aa9ff22", color: "#6aa9ff" }}>+ Add customer</button>
            </div>
            {(sheet.self_haul_customers || []).map((c, i) => (
              <div key={i} className="grid gap-1.5 mb-1.5 items-center" style={{ gridTemplateColumns: "1fr 28px" }}>
                <input value={c} onChange={(e) => setSheet((s) => ({ ...s, self_haul_customers: s.self_haul_customers.map((x, j) => (j === i ? e.target.value : x)) }))} placeholder="Customer name (exact)" className={inCls} style={inSt} />
                <button onClick={() => setSheet((s) => ({ ...s, self_haul_customers: s.self_haul_customers.filter((_, j) => j !== i) }))} className="p-1.5 rounded-lg active:scale-90" style={{ background: "rgba(239,83,80,0.12)" }}><Trash2 size={13} color="#ff8a85" /></button>
              </div>
            ))}
            <div className="text-white/35 text-[11px] mt-1">They buy concrete and haul it themselves — no delivery, short-load, or back-haul fees (concrete + admixtures + tax only).</div>

            {/* standby-exempt customers */}
            <div className="flex items-center justify-between mb-2 mt-4">
              <div className="text-white/50 text-xs uppercase tracking-wide">Standby-exempt customers</div>
              <button onClick={() => setSheet((s) => ({ ...s, standby_exempt_customers: [...(s.standby_exempt_customers || []), ""] }))} className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: "#6aa9ff22", color: "#6aa9ff" }}>+ Add customer</button>
            </div>
            {(sheet.standby_exempt_customers || []).map((c, i) => (
              <div key={i} className="grid gap-1.5 mb-1.5 items-center" style={{ gridTemplateColumns: "1fr 28px" }}>
                <input value={c} onChange={(e) => setSheet((s) => ({ ...s, standby_exempt_customers: s.standby_exempt_customers.map((x, j) => (j === i ? e.target.value : x)) }))} placeholder="Customer name (exact)" className={inCls} style={inSt} />
                <button onClick={() => setSheet((s) => ({ ...s, standby_exempt_customers: s.standby_exempt_customers.filter((_, j) => j !== i) }))} className="p-1.5 rounded-lg active:scale-90" style={{ background: "rgba(239,83,80,0.12)" }}><Trash2 size={13} color="#ff8a85" /></button>
              </div>
            ))}
            <div className="text-white/35 text-[11px] mt-1">No on-site standby charge even past the free hour. They still pay normal delivery/haul fees — only standby is waived.</div>

            {/* tax-exempt customers */}
            <div className="flex items-center justify-between mb-2 mt-4">
              <div className="text-white/50 text-xs uppercase tracking-wide">Tax-exempt customers</div>
              <button onClick={() => setSheet((s) => ({ ...s, tax_exempt_customers: [...(s.tax_exempt_customers || []), ""] }))} className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: "#6aa9ff22", color: "#6aa9ff" }}>+ Add customer</button>
            </div>
            {(sheet.tax_exempt_customers || []).map((c, i) => (
              <div key={i} className="grid gap-1.5 mb-1.5 items-center" style={{ gridTemplateColumns: "1fr 28px" }}>
                <input value={c} onChange={(e) => setSheet((s) => ({ ...s, tax_exempt_customers: s.tax_exempt_customers.map((x, j) => (j === i ? e.target.value : x)) }))} placeholder="Customer name (exact)" className={inCls} style={inSt} />
                <button onClick={() => setSheet((s) => ({ ...s, tax_exempt_customers: s.tax_exempt_customers.filter((_, j) => j !== i) }))} className="p-1.5 rounded-lg active:scale-90" style={{ background: "rgba(239,83,80,0.12)" }}><Trash2 size={13} color="#ff8a85" /></button>
              </div>
            ))}
            <div className="text-white/35 text-[11px] mt-1">No sales tax on their tickets (e.g. P&L Concrete's self-haul pickups, bought for resale). Everything else on the ticket is unchanged.</div>

            {msg && <div className="rounded-lg px-3 py-2 mt-3 text-xs" style={{ background: msg.ok ? GREEN + "1a" : "rgba(239,83,80,0.12)", color: msg.ok ? GREEN : "#ff8a85" }}>{msg.text}</div>}
            <button onClick={save} disabled={busy} className="w-full mt-4 rounded-xl py-2.5 flex items-center justify-center gap-2 font-bold active:scale-[0.98] disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save price sheet
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Aggregate weight tickets ─────────────────────────────────────────────
// The pit/quarry scale ticket for every load of rock or sand an aggregate truck
// hauls in. Drivers snap it on the tablet (DriverWeightTicketsModal); the office
// reviews it on the board (AggregateTicketsModal), where aggregate cost and
// hauling cost roll up from net tons × the rates on each ticket.

const WT_READ_META = {
  pending: { label: "Reading photo…", color: "#6aa9ff" },
  done:    { label: "Read from photo", color: GREEN },
  failed:  { label: "Couldn't read photo", color: "#ff8a85" },
  skipped: { label: "Not auto-read", color: "rgba(255,255,255,0.4)" },
};

// Thumbnails of a ticket's photos/PDFs, fetched as authed blobs. Staff can add
// and remove; a driver can only add (the back of the ticket, a retake).
function WeightTicketPhotos({ ticket, canDelete = false, onChanged, size = 16 }) {
  const [urls, setUrls] = useState({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const names = ticket.photos || [];
  useEffect(() => {
    let live = true; const made = [];
    (async () => {
      for (const name of names) {
        try {
          const u = await fetchWeightTicketPhotoUrl(ticket.id, name);
          if (!live) { URL.revokeObjectURL(u); return; }
          made.push(u); setUrls((m) => ({ ...m, [name]: u }));
        } catch { /* skip a missing photo */ }
      }
    })();
    return () => { live = false; made.forEach((u) => URL.revokeObjectURL(u)); };
  }, [ticket.id, names.join(",")]);   // eslint-disable-line react-hooks/exhaustive-deps
  const add = async (e) => {
    const files = Array.from(e.target.files || []); if (!files.length) return;
    setBusy(true);
    try { for (const f of files) await uploadWeightTicketPhoto(ticket.id, f); if (onChanged) await onChanged(); }
    catch (err) { alert(err.message); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  const remove = async (name) => {
    if (!window.confirm("Remove this photo?")) return;
    setBusy(true);
    try { await deleteWeightTicketPhoto(ticket.id, name); if (onChanged) await onChanged(); }
    catch (err) { alert(err.message); } finally { setBusy(false); }
  };
  const isPdf = (name) => /\.pdf$/i.test(name);
  const box = `h-${size} w-${size}`;
  return (
    <div className="flex flex-wrap items-center gap-2 py-1">
      {names.map((name) => (
        <div key={name} className="relative">
          {!urls[name] ? (
            <div className={`${box} rounded-lg flex items-center justify-center`} style={{ background: NAVY, minWidth: size * 4, minHeight: size * 4 }}><Loader2 size={14} className="animate-spin text-white/40" /></div>
          ) : isPdf(name) ? (
            <button onClick={() => window.open(urls[name], "_blank")} title="Open PDF" className={`${box} rounded-lg flex flex-col items-center justify-center gap-1`} style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", minWidth: size * 4, minHeight: size * 4 }}>
              <FileText size={20} color={ORANGE} /><span className="text-[9px] font-semibold text-white/70">PDF</span>
            </button>
          ) : (
            <img src={urls[name]} alt="weight ticket" onClick={() => window.open(urls[name], "_blank")} className={`${box} object-cover rounded-lg cursor-pointer`} style={{ border: "1px solid rgba(255,255,255,0.15)", width: size * 4, height: size * 4 }} />
          )}
          {canDelete && <button onClick={() => remove(name)} title="Remove" className="absolute -top-1.5 -right-1.5 rounded-full p-0.5 active:scale-90" style={{ background: "#ff5a52" }}><X size={11} color="#fff" /></button>}
        </div>
      ))}
      <button onClick={() => fileRef.current?.click()} disabled={busy} className={`${box} rounded-lg flex flex-col items-center justify-center gap-0.5 active:scale-95 disabled:opacity-50`} style={{ background: NAVY, border: "1px dashed rgba(255,255,255,0.25)", width: size * 4, height: size * 4 }}>
        {busy ? <Loader2 size={15} className="animate-spin text-white/50" /> : <><Camera size={16} color={ORANGE} /><span className="text-[9px] text-white/50">Add</span></>}
      </button>
      <input ref={fileRef} type="file" accept="image/*,application/pdf,.pdf" multiple onChange={add} className="hidden" />
    </div>
  );
}

// Log-a-ticket form. mode "driver" = the tablet (big touch targets, photo
// required, no money); mode "staff" = the board (compact, date/driver/rates,
// photo optional). `options` comes from GET /weight-tickets/options.
function WeightTicketForm({ mode = "driver", options, onLogged }) {
  const isDriver = mode === "driver";
  const today = localToday();
  const mats = options?.materials || [];
  const trucks = options?.trucks || [];
  const aggTrucks = trucks.filter((t) => t.kind === "aggregate");
  const truckList = aggTrucks.length ? aggTrucks : trucks;
  const remembered = (() => { try { return localStorage.getItem("driver_agg_truck") || ""; } catch { return ""; } })();
  const blank = () => ({
    ticket_date: today, material_id: mats[0]?.id ?? "", material_other: "", supplier: "", ticket_no: "",
    truck: remembered || (truckList[0]?.label ?? ""), driver: "", net_tons: "", gross_lb: "", tare_lb: "",
    material_rate: "", haul_rate: "", notes: "",
  });
  const [f, setF] = useState(blank);
  const [customTruck, setCustomTruck] = useState("");   // typed truck when "Other truck…" is picked
  const [weighMode, setWeighMode] = useState("net");   // "net" (type tons) | "scale" (gross/tare lb)
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const fileRef = useRef(null);
  // Pick a photo/PDF: keep the file and an object URL for the on-screen preview
  // (images only); the previous preview URL is released when it's replaced.
  const pickFile = (nf) => {
    setPreview((old) => { if (old) URL.revokeObjectURL(old); return nf && /^image\//.test(nf.type) ? URL.createObjectURL(nf) : null; });
    setFile(nf);
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const netFromScale = (Number(f.gross_lb) > Number(f.tare_lb) && Number(f.tare_lb) >= 0) ? (Number(f.gross_lb) - Number(f.tare_lb)) / 2000 : null;

  const submit = async () => {
    setMsg(null);
    if (isDriver && !file) { setMsg({ ok: false, text: "Take a photo of the weight ticket first." }); return; }
    const truckVal = (f.truck === "__other" ? customTruck : f.truck).trim();
    if (!truckVal) { setMsg({ ok: false, text: "Pick your truck." }); return; }
    const fields = {
      ticket_date: isDriver ? "" : f.ticket_date,
      material_id: f.material_id === "other" ? "" : f.material_id,
      material: f.material_id === "other" ? f.material_other.trim() : "",
      supplier: f.supplier.trim(), ticket_no: f.ticket_no.trim(), truck: truckVal,
      driver: isDriver ? "" : f.driver.trim(), notes: f.notes.trim(),
      net_tons: weighMode === "net" ? f.net_tons.trim() : "",
      gross_lb: weighMode === "scale" ? f.gross_lb.trim() : "",
      tare_lb: weighMode === "scale" ? f.tare_lb.trim() : "",
      material_rate: isDriver ? "" : f.material_rate, haul_rate: isDriver ? "" : f.haul_rate,
    };
    setBusy(true);
    try {
      try { localStorage.setItem("driver_agg_truck", truckVal); } catch { /* private mode */ }
      const t = await createWeightTicket(fields, file);
      setF({ ...blank(), truck: f.truck, material_id: f.material_id, supplier: f.supplier, driver: f.driver, ticket_date: f.ticket_date });
      pickFile(null); if (fileRef.current) fileRef.current.value = "";
      setMsg({ ok: true, text: t.net_tons ? `Logged ${t1(t.net_tons)} t of ${t.material || "aggregate"} on ${t.truck || "your truck"}.`
        : t.read_status === "pending" ? "Ticket saved — reading the weight off the photo now." : "Ticket saved — the office will enter the weight from the photo." });
      if (onLogged) await onLogged(t);
    } catch (e) { setMsg({ ok: false, text: e.message || "Couldn't save the ticket" }); }
    finally { setBusy(false); }
  };

  // Driver tablet: big inputs; staff: the standard compact inputs.
  const inCls = isDriver ? "w-full rounded-xl px-3 py-3 text-white text-lg outline-none placeholder:text-white/30"
                         : "w-full rounded-lg px-3 py-2 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: isDriver ? NAVY : NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body };
  const lab = "text-white/50 text-xs uppercase tracking-wide block mb-1";
  const chip = (on) => ({ background: on ? ORANGE : (isDriver ? NAVY : NAVY_DEEP), color: on ? NAVY_DEEP : "rgba(255,255,255,0.75)", border: `1px solid ${on ? ORANGE : "rgba(255,255,255,0.15)"}`, fontFamily: C.body });
  const grid = isDriver ? "grid grid-cols-1 sm:grid-cols-2 gap-3" : "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2";

  return (
    <div>
      {/* photo — first on the tablet; it's the whole point */}
      <div className={isDriver ? "mb-3" : "mb-2"}>
        <input ref={fileRef} type="file" accept="image/*,application/pdf,.pdf" capture={isDriver ? "environment" : undefined} className="hidden" onChange={(e) => pickFile((e.target.files || [])[0] || null)} />
        {preview ? (
          <div className="relative rounded-xl overflow-hidden" style={{ border: `1px solid ${GREEN}66` }}>
            <img src={preview} alt="ticket" className="w-full object-contain" style={{ maxHeight: isDriver ? 220 : 140, background: "#000" }} />
            <div className="absolute bottom-0 inset-x-0 flex items-center justify-between px-3 py-2 text-xs" style={{ background: "rgba(0,0,0,0.6)" }}>
              <span className="font-semibold" style={{ color: GREEN }}><CheckCircle2 size={13} className="inline -mt-0.5" /> Photo attached</span>
              <button onClick={() => fileRef.current?.click()} className="font-semibold" style={{ color: ORANGE }}>Retake</button>
            </div>
          </div>
        ) : (
          <button onClick={() => fileRef.current?.click()} className={`w-full rounded-xl flex items-center justify-center gap-2 font-bold active:scale-[0.99] ${isDriver ? "py-6 text-lg" : "py-3 text-sm"}`} style={{ background: file ? GREEN + "22" : ORANGE + "1a", color: file ? GREEN : ORANGE, border: `1px dashed ${file ? GREEN : ORANGE}88`, fontFamily: C.body }}>
            <Camera size={isDriver ? 24 : 16} /> {file ? `${file.name} attached` : isDriver ? "Take a photo of the weight ticket" : "Attach ticket photo / PDF (optional)"}
          </button>
        )}
        {isDriver && <p className="text-white/40 text-xs mt-1.5 text-center">{options?.vision ? "The weight, ticket # and pit are read off the photo automatically — fill in anything you know below. " : ""}Each photo is turned into a clean PDF of the ticket for the office.</p>}
      </div>

      <div className={grid}>
        {/* truck */}
        <div>
          <label className={lab}>Truck</label>
          {truckList.length ? (
            <select value={f.truck} onChange={set("truck")} className={inCls} style={inSt}>
              {!truckList.some((t) => t.label === f.truck) && f.truck && <option value={f.truck}>{f.truck}</option>}
              {truckList.map((t) => <option key={t.label} value={t.label}>{t.label}</option>)}
              {aggTrucks.length > 0 && trucks.length > aggTrucks.length && <option value="__other">Other truck…</option>}
            </select>
          ) : <input value={f.truck} onChange={set("truck")} placeholder="Truck number" className={inCls} style={inSt} />}
          {f.truck === "__other" && <input autoFocus value={customTruck} onChange={(e) => setCustomTruck(e.target.value)} placeholder="Type the truck number" className={inCls + " mt-1"} style={inSt} />}
        </div>
        {/* material */}
        <div>
          <label className={lab}>Material</label>
          <div className="flex flex-wrap gap-1.5">
            {mats.map((m) => <button key={m.id} onClick={() => setF({ ...f, material_id: m.id })} className={`rounded-lg font-semibold active:scale-95 ${isDriver ? "px-4 py-3 text-base" : "px-3 py-1.5 text-xs"}`} style={chip(f.material_id === m.id)}>{m.name}</button>)}
            <button onClick={() => setF({ ...f, material_id: "other" })} className={`rounded-lg font-semibold active:scale-95 ${isDriver ? "px-4 py-3 text-base" : "px-3 py-1.5 text-xs"}`} style={chip(f.material_id === "other")}>Other</button>
          </div>
          {f.material_id === "other" && <input value={f.material_other} onChange={set("material_other")} placeholder="What is it? (e.g. Road base)" className={inCls + " mt-1.5"} style={inSt} />}
        </div>
        {/* weight */}
        <div className={isDriver ? "sm:col-span-2" : "col-span-2"}>
          <div className="flex items-center justify-between mb-1">
            <label className={lab + " mb-0"}>Weight {isDriver && options?.vision ? <span className="normal-case text-white/30">— if you can read it</span> : null}</label>
            <div className="flex gap-1">
              {[["net", "Net tons"], ["scale", "Gross / tare lb"]].map(([k, l]) => <button key={k} onClick={() => setWeighMode(k)} className="rounded-md px-2 py-0.5 text-[11px] font-semibold active:scale-95" style={chip(weighMode === k)}>{l}</button>)}
            </div>
          </div>
          {weighMode === "net" ? (
            <input value={f.net_tons} onChange={set("net_tons")} type="number" inputMode="decimal" step="0.01" placeholder="Net tons, e.g. 24.6" className={inCls} style={inSt} />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <input value={f.gross_lb} onChange={set("gross_lb")} type="number" inputMode="numeric" placeholder="Gross lb" className={inCls} style={inSt} />
              <input value={f.tare_lb} onChange={set("tare_lb")} type="number" inputMode="numeric" placeholder="Tare lb" className={inCls} style={inSt} />
              <div className="col-span-2 text-xs text-white/45">{netFromScale != null ? <>Net = <b className="text-white">{t1(netFromScale)} tons</b></> : "Net tons = (gross − tare) ÷ 2000"}</div>
            </div>
          )}
        </div>
        {/* pit + ticket # */}
        <div>
          <label className={lab}>Pit / quarry</label>
          <input list="wt-suppliers" value={f.supplier} onChange={set("supplier")} placeholder="Where you loaded" className={inCls} style={inSt} />
          <datalist id="wt-suppliers">{(options?.suppliers || []).map((s) => <option key={s} value={s} />)}</datalist>
        </div>
        <div>
          <label className={lab}>Ticket #</label>
          <input value={f.ticket_no} onChange={set("ticket_no")} placeholder="Scale ticket number" className={inCls} style={inSt} />
        </div>
        {!isDriver && (
          <>
            <div><label className={lab}>Ticket date</label><input type="date" value={f.ticket_date} onChange={set("ticket_date")} className={inCls} style={inSt} /></div>
            <div>
              <label className={lab}>Driver</label>
              <input list="wt-drivers" value={f.driver} onChange={set("driver")} placeholder="Driver name" className={inCls} style={inSt} />
              <datalist id="wt-drivers">{(options?.drivers || []).map((d) => <option key={d} value={d} />)}</datalist>
            </div>
            <div><label className={lab}>Material $/ton <span className="normal-case text-white/30">(blank = default)</span></label><input type="number" step="0.01" value={f.material_rate} onChange={set("material_rate")} placeholder={(() => { const m = mats.find((x) => x.id === f.material_id); return m?.cost_rate ? `${m.cost_rate}` : "0"; })()} className={inCls} style={inSt} /></div>
            <div><label className={lab}>Haul $/ton <span className="normal-case text-white/30">(blank = default)</span></label><input type="number" step="0.01" value={f.haul_rate} onChange={set("haul_rate")} placeholder={(() => { const m = mats.find((x) => x.id === f.material_id); return m?.haul_rate ? `${m.haul_rate}` : "0"; })()} className={inCls} style={inSt} /></div>
          </>
        )}
        <div className={isDriver ? "sm:col-span-2" : "col-span-2 sm:col-span-3 lg:col-span-4"}>
          <label className={lab}>Notes <span className="normal-case text-white/30">(optional)</span></label>
          <input value={f.notes} onChange={set("notes")} placeholder={isDriver ? "Anything the office should know" : "Notes"} className={inCls} style={inSt} />
        </div>
      </div>
      {msg && <div className={`rounded-lg px-3 py-2 mt-3 ${isDriver ? "text-sm" : "text-xs"}`} style={{ background: msg.ok ? GREEN + "1f" : "rgba(239,83,80,0.14)", color: msg.ok ? GREEN : "#ff8a85" }}>{msg.text}</div>}
      <button onClick={submit} disabled={busy} className={`w-full rounded-xl font-bold active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-50 mt-3 ${isDriver ? "py-4 text-lg" : "py-2.5 text-sm"}`} style={{ background: ORANGE, color: NAVY_DEEP }}>
        {busy ? <Loader2 size={isDriver ? 20 : 15} className="animate-spin" /> : <UploadCloud size={isDriver ? 20 : 15} />} {busy ? "Saving…" : isDriver ? "Send weight ticket" : "Log ticket"}
      </button>
    </div>
  );
}

// Driver tablet: full-screen "Weight tickets" — log the ticket for the load
// just picked up, and see today's loads/tons plus recent tickets (so the
// driver knows it went through and what was read off the photo).
function DriverWeightTicketsModal({ onClose }) {
  const [options, setOptions] = useState(null);
  const [mine, setMine] = useState(null);
  const [err, setErr] = useState("");
  const load = async () => {
    try { const [o, m] = await Promise.all([getWeightTicketOptions(), getMyWeightTickets(14)]); setOptions(o); setMine(m); setErr(""); }
    catch (e) { setErr(e.message || "Couldn't load"); }
  };
  useEffect(() => { load(); }, []);
  // While a photo is being read, poll so the tons appear when the reader finishes.
  const reading = (mine?.tickets || []).some((t) => t.read_status === "pending");
  useEffect(() => { if (!reading) return; const t = setInterval(load, 4000); return () => clearInterval(t); }, [reading]);
  const tickets = mine?.tickets || [];
  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full h-full flex flex-col overflow-hidden" style={{ background: NAVY_DEEP }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5 shrink-0" style={{ background: ORANGE, paddingTop: "calc(env(safe-area-inset-top) + 0.875rem)" }}>
          <div className="flex items-center gap-2"><Scale size={22} color={NAVY_DEEP} /><div className="leading-none"><div style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-xl font-bold">Weight tickets</div><div style={{ color: NAVY_DEEP, fontFamily: C.body }} className="text-[11px] font-semibold opacity-70">Snap the pit scale ticket for every load</div></div></div>
          <button onClick={onClose} className="p-1.5 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        {err && <div className="px-4 py-2 text-xs shrink-0" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 md:p-5">
          <div className="md:grid md:grid-cols-2 md:gap-5 lg:max-w-6xl lg:mx-auto">
            <div className="rounded-xl p-4 mb-4 md:mb-0" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
              <div className="text-white font-bold text-lg mb-3" style={{ fontFamily: C.cond }}>Log this load</div>
              {!options ? <div className="text-white/50 text-sm py-6 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading…</div>
                        : <WeightTicketForm mode="driver" options={options} onLogged={load} />}
            </div>
            <div>
              <div className="grid grid-cols-2 gap-3 mb-3">
                <div className="rounded-xl p-3.5" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}><div className="text-white/50 text-xs uppercase tracking-wide">Today's loads</div><div className="text-3xl font-bold text-white" style={{ fontFamily: C.cond }}>{mine?.today?.loads ?? "—"}</div></div>
                <div className="rounded-xl p-3.5" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}><div className="text-white/50 text-xs uppercase tracking-wide">Today's tons</div><div className="text-3xl font-bold text-white" style={{ fontFamily: C.cond }}>{mine ? t1(mine.today?.tons || 0) : "—"}</div></div>
              </div>
              <div className="text-white/55 text-xs font-semibold uppercase tracking-wide mb-2" style={{ fontFamily: C.body }}>Your recent tickets</div>
              {!mine ? null : tickets.length === 0 ? (
                <div className="text-white/40 text-sm py-6 text-center rounded-xl" style={{ background: NAVY }}>No tickets yet — log your first load on the left.</div>
              ) : tickets.map((t) => {
                const rm = WT_READ_META[t.read_status];
                return (
                  <div key={t.id} className="rounded-xl p-3 mb-2" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-white font-bold text-base leading-tight" style={{ fontFamily: C.cond }}>{t.material || "Aggregate"} · {t.net_tons ? `${t1(t.net_tons)} t` : <span className="text-white/40 font-semibold">weight pending</span>}</div>
                        <div className="text-white/55 text-xs mt-0.5 truncate">{orderDateUS(t.ticket_date) || t.ticket_date}{t.truck ? ` · ${t.truck}` : ""}{t.supplier ? ` · ${t.supplier}` : ""}{t.ticket_no ? ` · #${t.ticket_no}` : ""}</div>
                      </div>
                      <div className="shrink-0 text-right">
                        {t.reviewed ? <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: GREEN + "22", color: GREEN }}>REVIEWED</span>
                          : rm ? <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full inline-flex items-center gap-1" style={{ background: rm.color + "22", color: rm.color }}>{t.read_status === "pending" && <Loader2 size={10} className="animate-spin" />}{rm.label}</span> : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      <WeightTicketPhotos ticket={t} canDelete={false} onChanged={load} size={14} />
                      <button onClick={() => openWeightTicketPdf(t.id).catch((e) => setErr(e.message))} className="ml-auto rounded-lg px-3 py-2 text-sm font-bold active:scale-95 inline-flex items-center gap-1.5" style={{ background: t.pdf ? ORANGE : NAVY_DEEP, color: t.pdf ? NAVY_DEEP : "rgba(255,255,255,0.6)", border: t.pdf ? "none" : "1px solid rgba(255,255,255,0.15)" }}>
                        <FileText size={15} /> Open PDF
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Which of a ticket's figures the office still needs to fill/check.
const wtMissing = (t) => [!t.net_tons && "tons", !t.material_id && "material", !(t.material_rate > 0) && "material $/t", !(t.haul_rate > 0) && "haul $/t"].filter(Boolean);

// Dispatch board: the Aggregate section — every weight ticket the haulers have
// sent in, with aggregate + hauling cost roll-ups for a date window, default
// $/ton rates per material, and review/correct/delete on each ticket.
function AggregateTicketsModal({ onClose }) {
  const mb = monthBounds();
  const [from, setFrom] = useState(mb.first);
  const [to, setTo] = useState(mb.last);
  const [data, setData] = useState(null);
  const [options, setOptions] = useState(null);
  const [msg, setMsg] = useState(null);
  const [tab, setTab] = useState("tickets");        // tickets | breakdown | rates
  const [breakBy, setBreakBy] = useState("by_material");
  const [showLog, setShowLog] = useState(false);
  const [onlyOpen, setOnlyOpen] = useState(false);   // only unreviewed / incomplete tickets
  const [editId, setEditId] = useState(null);
  const [ef, setEf] = useState({});
  const [openPhotos, setOpenPhotos] = useState(null);
  const [busy, setBusy] = useState(false);
  const [rates, setRates] = useState({});            // material id -> {cost_rate}
  const [haul, setHaul] = useState("");              // ONE haul $/ton shared by every aggregate

  const load = async () => {
    try {
      const [d, o] = await Promise.all([getWeightTickets({ from, to }), getWeightTicketOptions()]);
      setData(d); setOptions(o);
      setRates(Object.fromEntries((o.materials || []).map((m) => [m.id, { cost_rate: m.cost_rate ?? 0 }])));
      // Haul is one rate for all aggregates; show the highest stored one so a
      // material still on an older rate gets brought up to it on the next save.
      setHaul(Math.max(0, ...(o.materials || []).map((m) => Number(m.haul_rate) || 0)));
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  useEffect(() => { load(); }, [from, to]);   // eslint-disable-line react-hooks/exhaustive-deps
  const reading = (data?.tickets || []).some((t) => t.read_status === "pending");
  useEffect(() => { if (!reading) return; const t = setInterval(load, 4000); return () => clearInterval(t); }, [reading]);   // eslint-disable-line react-hooks/exhaustive-deps

  const today = localToday();
  const quick = [
    ["Today", today, today],
    ["This week", (() => { const d = new Date(); const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })(), today],
    ["This month", mb.first, mb.last],
    ["All time", "", ""],
  ];
  const sum = data?.summary;
  const tickets = (data?.tickets || []).filter((t) => !onlyOpen || !t.reviewed || wtMissing(t).length);
  const mats = options?.materials || [];

  const startEdit = (t) => {
    setOpenPhotos(null); setEditId(t.id);
    setEf({ ticket_date: t.ticket_date || today, material_id: t.material_id ?? "", supplier: t.supplier || "", ticket_no: t.ticket_no || "",
      truck: t.truck || "", driver: t.driver || "", net_tons: t.net_tons ?? "", gross_lb: t.gross_lb ?? "", tare_lb: t.tare_lb ?? "",
      material_rate: t.material_rate ?? "", haul_rate: t.haul_rate ?? "", notes: t.notes || "" });
  };
  const num = (v) => (v === "" || v == null ? null : Number(v));
  const saveEdit = async (t) => {
    setBusy(true); setMsg(null);
    try {
      const patch = { ticket_date: ef.ticket_date, supplier: ef.supplier, ticket_no: ef.ticket_no, truck: ef.truck, driver: ef.driver,
        gross_lb: num(ef.gross_lb), tare_lb: num(ef.tare_lb), material_rate: num(ef.material_rate), haul_rate: num(ef.haul_rate), notes: ef.notes };
      if (num(ef.net_tons) != null) patch.net_tons = num(ef.net_tons);
      if (ef.material_id !== "" && Number(ef.material_id) !== t.material_id) patch.material_id = Number(ef.material_id);
      await editWeightTicket(t.id, patch);
      setEditId(null); await load();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };
  const toggleReviewed = async (t) => { try { await editWeightTicket(t.id, { reviewed: !t.reviewed }); await load(); } catch (e) { setMsg({ ok: false, text: e.message }); } };
  const remove = async (t) => {
    if (!window.confirm(`Delete this ${t.material || "aggregate"} ticket${t.net_tons ? ` (${t1(t.net_tons)} t)` : ""}${t.driver ? ` from ${t.driver}` : ""}?`)) return;
    try { await deleteWeightTicket(t.id); await load(); } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  const reread = async (t) => { try { await rereadWeightTicket(t.id); await load(); } catch (e) { setMsg({ ok: false, text: e.message }); } };
  const saveRates = async () => {
    setBusy(true); setMsg(null);
    try {
      for (const m of mats) {
        const r = rates[m.id] || {};
        if (Number(r.cost_rate) !== Number(m.cost_rate ?? 0) || Number(haul) !== Number(m.haul_rate ?? 0)) {
          await updateMaterial(m.id, { cost_rate: Number(r.cost_rate) || 0, haul_rate: Number(haul) || 0 });
        }
      }
      setMsg({ ok: true, text: "Default rates saved — they apply to tickets logged from now on (existing tickets keep their rates)." });
      await load();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };

  const inCls = "w-full rounded-lg px-2 py-1.5 text-sm text-white outline-none placeholder:text-white/30";
  const inSt = { background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  const tile = (label, value, sub, color) => (
    <div className="rounded-xl p-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
      <div className="text-white/50 text-[10px] uppercase tracking-wide">{label}</div>
      <div className="text-2xl font-bold leading-tight" style={{ fontFamily: C.cond, color: color || "#fff" }}>{value}</div>
      {sub && <div className="text-white/40 text-[10px] mt-0.5">{sub}</div>}
    </div>
  );
  const matStyle = (name) => (/sand/i.test(name || "") ? { background: "#f5c04222", color: "#f5c042" } : /gravel|rock/i.test(name || "") ? { background: "#c77dff22", color: "#c77dff" } : { background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.7)" });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-6xl max-h-[95vh] flex flex-col rounded-2xl overflow-hidden" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 shrink-0" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><Scale size={20} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Aggregate weight tickets</span></div>
          <div className="flex items-center gap-2">
            <button onClick={() => setShowLog((v) => !v)} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold active:scale-95" style={{ background: NAVY_DEEP, color: ORANGE }}><Plus size={13} /> Log a ticket</button>
            <button onClick={onClose} className="p-1.5 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4" style={{ fontFamily: C.body }}>
          {showLog && options && (
            <div className="rounded-xl p-3 mb-3" style={{ background: NAVY, border: `1px solid ${ORANGE}55` }}>
              <div className="text-white text-sm font-semibold mb-2" style={{ fontFamily: C.cond }}>Log a weight ticket (office)</div>
              <WeightTicketForm mode="staff" options={options} onLogged={load} />
            </div>
          )}
          {/* date window */}
          <div className="flex flex-wrap items-center gap-2 mb-3">
            {quick.map(([l, a, b]) => <button key={l} onClick={() => { setFrom(a); setTo(b); }} className="rounded-lg px-2.5 py-1 text-xs font-semibold active:scale-95" style={{ background: from === a && to === b ? ORANGE : NAVY, color: from === a && to === b ? NAVY_DEEP : "rgba(255,255,255,0.7)", border: "1px solid rgba(255,255,255,0.12)" }}>{l}</button>)}
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" className="rounded-lg px-2 py-1 text-xs outline-none" style={{ ...inSt, width: 150 }} />
            <span className="text-white/40 text-xs">to</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" className="rounded-lg px-2 py-1 text-xs outline-none" style={{ ...inSt, width: 150 }} />
            <label className="flex items-center gap-1.5 text-xs text-white/60 ml-auto cursor-pointer"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> Needs attention only</label>
          </div>
          {/* totals */}
          {sum && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-3">
              {tile("Loads", sum.loads, sum.unreviewed ? `${sum.unreviewed} to review` : "all reviewed")}
              {tile("Tons hauled", t1(sum.tons), sum.missing_tons ? `${sum.missing_tons} missing weight` : null, sum.missing_tons ? WARN : undefined)}
              {tile("Aggregate cost", money(sum.material_cost), "net tons × material $/t", GREEN)}
              {tile("Hauling cost", money(sum.haul_cost), "net tons × haul $/t", GREEN)}
              {tile("Total", money(sum.total_cost), sum.tons ? `${money(sum.total_cost / sum.tons)}/t landed` : null, ORANGE)}
            </div>
          )}
          {/* tabs */}
          <div className="flex gap-1 mb-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
            {[["tickets", "Tickets"], ["breakdown", "Breakdown"], ["rates", "Rates"]].map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className="px-3 py-2 text-sm font-bold" style={{ color: tab === k ? ORANGE : "rgba(255,255,255,0.45)", borderBottom: tab === k ? `2px solid ${ORANGE}` : "2px solid transparent" }}>{l}</button>
            ))}
          </div>

          {tab === "breakdown" && sum && (
            <div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {[["by_material", "By material"], ["by_truck", "By truck"], ["by_driver", "By driver"], ["by_supplier", "By pit"]].map(([k, l]) => <button key={k} onClick={() => setBreakBy(k)} className="rounded-lg px-2.5 py-1 text-xs font-semibold active:scale-95" style={{ background: breakBy === k ? ORANGE : NAVY, color: breakBy === k ? NAVY_DEEP : "rgba(255,255,255,0.7)", border: "1px solid rgba(255,255,255,0.12)" }}>{l}</button>)}
              </div>
              {(sum[breakBy] || []).length === 0 ? <div className="text-white/40 text-sm py-6 text-center rounded-xl" style={{ background: NAVY }}>Nothing in this window.</div> : (
                <div className="overflow-x-auto"><table className="w-full text-xs">
                  <thead><tr className="text-white/45 text-left"><th className="py-1.5 pr-2 font-semibold">{{ by_material: "Material", by_truck: "Truck", by_driver: "Driver", by_supplier: "Pit / quarry" }[breakBy]}</th><th className="py-1.5 pr-2 font-semibold text-right">Loads</th><th className="py-1.5 pr-2 font-semibold text-right">Tons</th><th className="py-1.5 pr-2 font-semibold text-right">Aggregate $</th><th className="py-1.5 pr-2 font-semibold text-right">Hauling $</th><th className="py-1.5 pr-2 font-semibold text-right">Total</th><th className="py-1.5 font-semibold text-right">$/t</th></tr></thead>
                  <tbody>{sum[breakBy].map((b) => (
                    <tr key={b.label} className="text-white/85" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                      <td className="py-1.5 pr-2 font-semibold text-white">{b.label}</td><td className="py-1.5 pr-2 text-right">{b.loads}</td><td className="py-1.5 pr-2 text-right">{t1(b.tons)}</td>
                      <td className="py-1.5 pr-2 text-right">{money(b.material_cost)}</td><td className="py-1.5 pr-2 text-right">{money(b.haul_cost)}</td><td className="py-1.5 pr-2 text-right font-semibold" style={{ color: GREEN }}>{money(b.total_cost)}</td><td className="py-1.5 text-right text-white/60">{b.tons ? money(b.total_cost / b.tons) : "—"}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
            </div>
          )}

          {tab === "rates" && (
            <div className="rounded-xl p-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
              <div className="text-white text-sm font-semibold mb-1" style={{ fontFamily: C.cond }}>Default $/ton by material</div>
              <p className="text-white/45 text-xs mb-3">Every new ticket snapshots these rates: <b className="text-white/70">material</b> is what the pit charges per ton (the same $/ton the Materials tracker costs usage at); <b className="text-white/70">haul</b> is what it costs to truck a ton in — one rate for every aggregate. Correct a single ticket's rates in its edit row.</p>
              {mats.length > 0 && (
                <label className="block max-w-[220px] mb-3 text-[10px] text-white/45 uppercase tracking-wide">Haul $/ton · all aggregates<input type="number" step="0.01" value={haul} onChange={(e) => setHaul(e.target.value)} className={inCls} style={{ ...inSt, background: NAVY_DEEP }} /></label>
              )}
              {mats.length === 0 ? <div className="text-white/40 text-sm">No aggregate materials set up.</div> : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {mats.map((m) => (
                    <div key={m.id} className="rounded-lg p-2.5 grid grid-cols-1 gap-2 items-end" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }}>
                      <div className="text-white font-bold" style={{ fontFamily: C.cond }}>{m.name}</div>
                      <label className="text-[10px] text-white/45 uppercase tracking-wide">Material $/ton<input type="number" step="0.01" value={rates[m.id]?.cost_rate ?? ""} onChange={(e) => setRates({ ...rates, [m.id]: { ...rates[m.id], cost_rate: e.target.value } })} className={inCls} style={{ ...inSt, background: NAVY }} /></label>
                    </div>
                  ))}
                </div>
              )}
              <button onClick={saveRates} disabled={busy || !mats.length} className="mt-3 rounded-lg px-4 py-2 text-sm font-bold active:scale-95 inline-flex items-center gap-1.5 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save rates</button>
            </div>
          )}

          {tab === "tickets" && (
            !data ? <div className="text-white/50 text-sm py-8 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading…</div>
            : tickets.length === 0 ? <div className="text-white/40 text-sm py-8 text-center rounded-xl" style={{ background: NAVY }}>{onlyOpen ? "Nothing needs attention in this window." : "No weight tickets in this window yet. Drivers log them from the tablet's Weight tickets button; you can log one here with “Log a ticket”."}</div>
            : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead><tr className="text-white/45 text-left">
                    <th className="py-1.5 pr-2 font-semibold">Date</th><th className="py-1.5 pr-2 font-semibold">Material</th><th className="py-1.5 pr-2 font-semibold">Truck / driver</th><th className="py-1.5 pr-2 font-semibold">Pit</th><th className="py-1.5 pr-2 font-semibold">Ticket #</th>
                    <th className="py-1.5 pr-2 font-semibold text-right">Net tons</th><th className="py-1.5 pr-2 font-semibold text-right">Aggregate $</th><th className="py-1.5 pr-2 font-semibold text-right">Haul $</th><th className="py-1.5 pr-2 font-semibold text-center">Reviewed</th><th></th>
                  </tr></thead>
                  <tbody>
                    {tickets.map((t) => {
                      const miss = wtMissing(t); const rm = WT_READ_META[t.read_status];
                      return (
                        <Fragment key={t.id}>
                          <tr className="text-white/80" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                            <td className="py-1.5 pr-2 whitespace-nowrap">{orderDateUS(t.ticket_date) || t.ticket_date}</td>
                            <td className="py-1.5 pr-2"><span className="px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap" style={matStyle(t.material)}>{t.material || "?"}</span></td>
                            <td className="py-1.5 pr-2 whitespace-nowrap"><span className="text-white font-semibold">{t.truck || "—"}</span>{t.driver && <span className="text-white/50"> · {t.driver}</span>}</td>
                            <td className="py-1.5 pr-2">{t.supplier || "—"}</td>
                            <td className="py-1.5 pr-2">{t.ticket_no || "—"}</td>
                            <td className="py-1.5 pr-2 text-right font-semibold text-white whitespace-nowrap">{t.net_tons ? t1(t.net_tons) : (t.read_status === "pending" ? <span className="inline-flex items-center gap-1 text-[10px] font-semibold" style={{ color: "#6aa9ff" }}><Loader2 size={10} className="animate-spin" /> reading</span> : <span style={{ color: WARN }}>—</span>)}</td>
                            <td className="py-1.5 pr-2 text-right whitespace-nowrap">{t.material_cost ? money(t.material_cost) : "—"}<div className="text-[10px] text-white/35">{t.material_rate ? `${money(t.material_rate)}/t` : "no rate"}</div></td>
                            <td className="py-1.5 pr-2 text-right whitespace-nowrap">{t.haul_cost ? money(t.haul_cost) : "—"}<div className="text-[10px] text-white/35">{t.haul_rate ? `${money(t.haul_rate)}/t` : "no rate"}</div></td>
                            <td className="py-1.5 pr-2 text-center">
                              <button onClick={() => toggleReviewed(t)} title={miss.length ? `Still needs: ${miss.join(", ")}` : "Checked against the photo"} className="inline-flex items-center justify-center w-5 h-5 rounded active:scale-90" style={{ background: t.reviewed ? GREEN : "transparent", border: `1px solid ${t.reviewed ? GREEN : miss.length ? WARN : "rgba(255,255,255,0.25)"}` }}>{t.reviewed && <Check size={13} color={NAVY_DEEP} />}</button>
                              {!t.reviewed && miss.length > 0 && <div className="text-[9px] mt-0.5 whitespace-nowrap" style={{ color: WARN }}>needs {miss.join(", ")}</div>}
                            </td>
                            <td className="py-1.5 text-right whitespace-nowrap">
                              <button onClick={() => openWeightTicketPdf(t.id).catch((e) => setMsg({ ok: false, text: e.message }))} title="Open the readable PDF of this ticket" className="p-1 rounded active:scale-90 align-middle"><FileText size={14} color={t.pdf ? ORANGE : "rgba(255,255,255,0.35)"} /></button>
                              <button onClick={() => setOpenPhotos(openPhotos === t.id ? null : t.id)} title="Ticket photos" className="p-1 rounded active:scale-90 inline-flex items-center gap-0.5 align-middle">
                                <Camera size={14} color={(t.photos || []).length ? ORANGE : "rgba(255,255,255,0.4)"} />{(t.photos || []).length > 0 && <span className="text-[10px] font-semibold" style={{ color: ORANGE }}>{t.photos.length}</span>}
                              </button>
                              <button onClick={() => (editId === t.id ? setEditId(null) : startEdit(t))} title="Edit" className="p-1 rounded active:scale-90 align-middle"><Pencil size={13} color={editId === t.id ? ORANGE : "rgba(255,255,255,0.55)"} /></button>
                              <button onClick={() => remove(t)} title="Delete" className="p-1 rounded active:scale-90 align-middle"><Trash2 size={13} color="#ff8a85" /></button>
                            </td>
                          </tr>
                          {editId === t.id && (
                            <tr style={{ background: NAVY }}>
                              <td colSpan={10} className="px-2 py-2.5">
                                <div className="flex items-center justify-between mb-1.5">
                                  <div className="text-white/55 text-[11px] uppercase tracking-wide">Edit ticket #{t.id}{t.uploaded_by ? ` · logged by ${t.driver || t.uploaded_by} (${t.source})` : ""}</div>
                                  {rm && <span className="text-[10px] font-semibold" style={{ color: rm.color }}>{rm.label}{t.read?.low_confidence?.length ? ` · unsure of: ${t.read.low_confidence.join(", ")}` : ""}</span>}
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Date<input type="date" value={ef.ticket_date} onChange={(e) => setEf({ ...ef, ticket_date: e.target.value })} className={inCls} style={inSt} /></label>
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Material<select value={ef.material_id} onChange={(e) => setEf({ ...ef, material_id: e.target.value })} className={inCls} style={inSt}><option value="">{t.material && !t.material_id ? `(${t.material})` : "—"}</option>{mats.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Truck<input list="wt-edit-trucks" value={ef.truck} onChange={(e) => setEf({ ...ef, truck: e.target.value })} className={inCls} style={inSt} /><datalist id="wt-edit-trucks">{(options?.trucks || []).map((x) => <option key={x.label} value={x.label} />)}</datalist></label>
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Driver<input list="wt-drivers" value={ef.driver} onChange={(e) => setEf({ ...ef, driver: e.target.value })} className={inCls} style={inSt} /></label>
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Pit<input list="wt-suppliers" value={ef.supplier} onChange={(e) => setEf({ ...ef, supplier: e.target.value })} className={inCls} style={inSt} /></label>
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Ticket #<input value={ef.ticket_no} onChange={(e) => setEf({ ...ef, ticket_no: e.target.value })} className={inCls} style={inSt} /></label>
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Gross lb<input type="number" value={ef.gross_lb} onChange={(e) => setEf({ ...ef, gross_lb: e.target.value })} className={inCls} style={inSt} /></label>
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Tare lb<input type="number" value={ef.tare_lb} onChange={(e) => setEf({ ...ef, tare_lb: e.target.value })} className={inCls} style={inSt} /></label>
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Net tons<input type="number" step="0.01" value={ef.net_tons} onChange={(e) => setEf({ ...ef, net_tons: e.target.value })} placeholder={Number(ef.gross_lb) > Number(ef.tare_lb) ? `${t1((Number(ef.gross_lb) - Number(ef.tare_lb)) / 2000)} from scale` : ""} className={inCls} style={inSt} /></label>
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Material $/t<input type="number" step="0.01" value={ef.material_rate} onChange={(e) => setEf({ ...ef, material_rate: e.target.value })} className={inCls} style={inSt} /></label>
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Haul $/t<input type="number" step="0.01" value={ef.haul_rate} onChange={(e) => setEf({ ...ef, haul_rate: e.target.value })} className={inCls} style={inSt} /></label>
                                  <label className="text-[10px] text-white/45 uppercase tracking-wide">Notes<input value={ef.notes} onChange={(e) => setEf({ ...ef, notes: e.target.value })} className={inCls} style={inSt} /></label>
                                </div>
                                <div className="flex flex-wrap gap-2 mt-2 items-center">
                                  <button onClick={() => saveEdit(t)} disabled={busy} className="rounded-lg px-3 py-1.5 text-sm font-bold active:scale-95 inline-flex items-center gap-1.5 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save</button>
                                  <button onClick={() => setEditId(null)} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-white/70 active:scale-95" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }}>Cancel</button>
                                  {data?.vision && (t.photos || []).some((n) => !/\.(pdf|heic)$/i.test(n)) && <button onClick={() => reread(t)} disabled={t.read_status === "pending"} className="rounded-lg px-3 py-1.5 text-sm font-semibold active:scale-95 inline-flex items-center gap-1.5 disabled:opacity-50" style={{ background: NAVY_DEEP, color: "#6aa9ff", border: "1px solid rgba(106,169,255,0.4)" }}><RefreshCw size={13} /> Re-read photo</button>}
                                  {t.notes && <span className="text-white/45 text-xs">Driver note: {t.notes}</span>}
                                </div>
                              </td>
                            </tr>
                          )}
                          {openPhotos === t.id && (
                            <tr style={{ background: NAVY }}><td colSpan={10} className="px-2"><WeightTicketPhotos ticket={t} canDelete onChanged={load} /></td></tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}
          {msg && <div className="rounded-lg px-3 py-2 mt-3 text-xs" style={{ background: msg.ok ? GREEN + "1a" : "rgba(239,83,80,0.12)", color: msg.ok ? GREEN : "#ff8a85" }}>{msg.text}</div>}
        </div>
      </div>
    </div>
  );
}

// ── Profit ─────────────────────────────────────────────────────────────────
// Net profit for a day or a date range, from the yards actually poured: revenue
// billed on completed orders minus materials, hauling paid out, fuel and the
// aggregate haul-in from weight tickets. Each cost line can be switched off to
// see the picture without it (the totals recompute on the spot).
function ProfitModal({ onClose }) {
  const today = localToday();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [data, setData] = useState(null);      // last response, tagged with the window it answers
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("summary");   // summary | days | orders
  const [pdfBusy, setPdfBusy] = useState(false);
  const openPdf = async () => {
    setPdfBusy(true);
    try { await openProfitReport({ from, to }); } catch (e) { setErr(e.message || "Couldn't build the report"); }
    finally { setPdfBusy(false); }
  };
  const winKey = `${from}|${to}`;
  const busy = !err && (!data || data._key !== winKey);   // a stale answer = still loading the new window
  const [include, setInclude] = useState({ materials: true, aggregate_delivery: true, hauling: true, fuel: true });
  const mb = monthBounds();
  const dayShift = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const weekStart = (() => { const d = new Date(); const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const lastMonth = (() => { const d = new Date(); const y = d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear(); const m = d.getMonth() === 0 ? 12 : d.getMonth(); const p = (n) => String(n).padStart(2, "0"); return { first: `${y}-${p(m)}-01`, last: `${y}-${p(m)}-${p(new Date(y, m, 0).getDate())}` }; })();
  const quick = [["Today", today, today], ["Yesterday", dayShift(-1), dayShift(-1)], ["This week", weekStart, today], ["This month", mb.first, mb.last], ["Last month", lastMonth.first, lastMonth.last], ["All time", "", ""]];

  useEffect(() => {
    let live = true;
    getProfit({ from, to })
      .then((d) => { if (live) { setData({ ...d, _key: winKey }); setErr(""); } })
      .catch((e) => { if (live) setErr(e.message || "Couldn't load"); });
    return () => { live = false; };
  }, [from, to]);   // eslint-disable-line react-hooks/exhaustive-deps

  const T = data?.totals;
  // Client-side totals honouring the include toggles.
  const costOf = (row) => ["materials", "aggregate_delivery", "hauling", "fuel"].reduce((sum, k) => sum + (include[k] ? Number(row[k] || 0) : 0), 0);
  const costs = T ? costOf(T) : 0;
  const profit = T ? T.revenue - costs : 0;
  const margin = T && T.revenue ? (profit / T.revenue) * 100 : null;
  const perYd = (v) => (T && T.yards ? money(v / T.yards) : "—");
  const inSt = { background: NAVY_DEEP, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body };
  const label = !from && !to ? "All time" : from === to ? (formatOrderDateLong(from) || from) : `${orderDateUS(from) || "start"} – ${orderDateUS(to) || "today"}`;
  const tile = (lbl, value, sub, color, big = false) => (
    <div className="rounded-xl p-3" style={{ background: NAVY, border: `1px solid ${big ? (color || ORANGE) + "66" : "rgba(255,255,255,0.08)"}` }}>
      <div className="text-white/50 text-[10px] uppercase tracking-wide">{lbl}</div>
      <div className={`${big ? "text-3xl" : "text-2xl"} font-bold leading-tight`} style={{ fontFamily: C.cond, color: color || "#fff" }}>{value}</div>
      {sub && <div className="text-white/40 text-[10px] mt-0.5">{sub}</div>}
    </div>
  );
  const pc = profit >= 0 ? GREEN : "#ff8a85";
  const costLines = T ? [
    ["materials", "Materials batched", T.materials, "tons batched into these yards × $/unit at the pit"],
    ["aggregate_delivery", "Aggregate delivery", T.aggregate_delivery, "batched gravel & sand tons × $/ton haul rate (Aggregate → Rates)"],
    ["hauling", "Hauling paid out", T.hauling, "delivery, short-load & back-haul to third-party haulers"],
    ["fuel", "Fuel", T.fuel, `${fmtYards(T.yards)} CY × ${money(T.fuel_rate_per_yd)}/CY (fleet's trailing ${T.fuel_trailing_days || 30}-day rate)`],
  ] : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-5xl max-h-[95vh] flex flex-col rounded-2xl overflow-hidden" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 shrink-0" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><DollarSign size={20} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Profit</span><span className="hidden sm:inline text-sm font-semibold opacity-70" style={{ color: NAVY_DEEP, fontFamily: C.body }}>· net on yards poured</span></div>
          <div className="flex items-center gap-2">
            <button onClick={openPdf} disabled={pdfBusy || !data} title="One-page margin report for this period" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold active:scale-95 disabled:opacity-50" style={{ background: NAVY_DEEP, color: ORANGE, fontFamily: C.body }}>{pdfBusy ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />} PDF report</button>
            <button onClick={onClose} className="p-1.5 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4" style={{ fontFamily: C.body }}>
          {/* date window */}
          <div className="flex flex-wrap items-center gap-2 mb-3">
            {quick.map(([l, a, b]) => <button key={l} onClick={() => { setFrom(a); setTo(b); }} className="rounded-lg px-2.5 py-1 text-xs font-semibold active:scale-95" style={{ background: from === a && to === b ? ORANGE : NAVY, color: from === a && to === b ? NAVY_DEEP : "rgba(255,255,255,0.7)", border: "1px solid rgba(255,255,255,0.12)" }}>{l}</button>)}
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" className="rounded-lg px-2 py-1 text-xs outline-none" style={{ ...inSt, width: 150 }} />
            <span className="text-white/40 text-xs">to</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" className="rounded-lg px-2 py-1 text-xs outline-none" style={{ ...inSt, width: 150 }} />
            {busy && <Loader2 size={14} className="animate-spin text-white/50" />}
          </div>
          {err && <div className="rounded-lg px-3 py-2 mb-3 text-xs" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}
          {!T ? (
            !err && <div className="text-white/50 text-sm py-10 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Working it out…</div>
          ) : (
            <>
              <div className="text-white text-base font-bold mb-2" style={{ fontFamily: C.cond }}>{label}</div>
              {/* headline */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-3">
                {tile("Net profit", money(profit), margin != null ? `${margin.toFixed(1)}% margin` : "no revenue in window", pc, true)}
                {tile("Revenue", money(T.revenue), "billed, before sales tax", GREEN)}
                {tile("Costs", money(costs), "included lines below", "#ff8a85")}
                {tile("Yards poured", fmtYards(T.yards), `${T.orders} order${T.orders === 1 ? "" : "s"} completed`)}
                {tile("Profit / CY", perYd(profit), `revenue ${perYd(T.revenue)} · cost ${perYd(costs)}`, pc)}
                {tile("Tax collected", money(T.tax_collected), "passed through, not counted", "rgba(255,255,255,0.6)")}
              </div>
              {(T.orders === 0) && <div className="rounded-lg px-3 py-2 mb-3 text-xs" style={{ background: WARN + "1a", color: WARN }}>No completed orders in this window — profit shows costs only. Orders count once they're marked complete on the board.</div>}
              {/* tabs */}
              <div className="flex gap-1 mb-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
                {[["summary", "Breakdown"], ["days", "By day"], ["orders", "Orders"]].map(([k, l]) => (
                  <button key={k} onClick={() => setTab(k)} className="px-3 py-2 text-sm font-bold" style={{ color: tab === k ? ORANGE : "rgba(255,255,255,0.45)", borderBottom: tab === k ? `2px solid ${ORANGE}` : "2px solid transparent" }}>{l}</button>
                ))}
              </div>

              {tab === "summary" && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="rounded-xl p-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                    <div className="text-white text-sm font-semibold mb-2" style={{ fontFamily: C.cond }}>Revenue − costs = net</div>
                    <div className="flex items-center justify-between py-1.5 text-sm" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}><span className="text-white/80">Revenue (yards poured × price)</span><span className="font-bold" style={{ color: GREEN }}>{money(T.revenue)}</span></div>
                    {costLines.map(([k, lbl, v, sub]) => (
                      <label key={k} className="flex items-center justify-between gap-2 py-1.5 cursor-pointer" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)", opacity: include[k] ? 1 : 0.45 }}>
                        <span className="flex items-center gap-2 min-w-0"><input type="checkbox" checked={include[k]} onChange={(e) => setInclude({ ...include, [k]: e.target.checked })} /><span className="min-w-0"><span className="text-white/80 text-sm block">− {lbl}</span><span className="text-white/40 text-[10px] block truncate">{sub}</span></span></span>
                        <span className="font-semibold text-sm whitespace-nowrap" style={{ color: "#ff8a85" }}>{money(v)}</span>
                      </label>
                    ))}
                    <div className="flex items-center justify-between pt-2 text-base"><span className="text-white font-bold" style={{ fontFamily: C.cond }}>Net profit</span><span className="font-bold" style={{ color: pc, fontFamily: C.cond }}>{money(profit)}</span></div>
                    {T.notes?.missing_mileage > 0 && <div className="text-[10px] mt-2" style={{ color: WARN }}>{data.notes.missing_mileage} order{data.notes.missing_mileage > 1 ? "s" : ""} have no road mileage yet, so their haul is missing from revenue and hauling — open Costs to resolve.</div>}
                    {data.notes?.unbatched?.length > 0 && (
                      <div className="text-[10px] mt-2 leading-snug" style={{ color: WARN }}>
                        Not counted — marked complete with nothing batched: {data.notes.unbatched.map((u) => `${u.ref} (${fmtYards(u.qty)} CY${u.customer ? `, ${u.customer}` : ""}${u.when ? `, ${formatOrderDate(u.when)}` : ""})`).join("; ")}. Attach the batch tickets and they'll count.
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-3">
                    <div className="rounded-xl p-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                      <div className="text-white text-sm font-semibold mb-1" style={{ fontFamily: C.cond }}>Materials batched</div>
                      {data.materials.length === 0 ? <div className="text-white/40 text-xs py-2">No batch tickets with weights in this window.</div> : (
                        <table className="w-full text-xs"><tbody>{data.materials.map((m) => (
                          <tr key={m.name} className="text-white/80" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                            <td className="py-1 pr-2">{m.name}{m.estimated && <span className="text-white/35"> · part estimated</span>}</td>
                            <td className="py-1 pr-2 text-right whitespace-nowrap">{amt(m.used, m.unit)} {m.unit}</td>
                            <td className="py-1 pr-2 text-right text-white/45 whitespace-nowrap">{m.cost_rate ? `${money(m.cost_rate)}/${m.unit}` : "no charge"}</td>
                            <td className="py-1 pr-2 text-right font-semibold text-white whitespace-nowrap">{money(m.cost)}</td>
                            <td className="py-1 text-right whitespace-nowrap" style={{ color: m.haul_rate ? ORANGE : "rgba(255,255,255,0.3)" }}>{m.haul_rate ? `+ ${money(m.delivery)}` : ""}<div className="text-[10px] text-white/35">{m.haul_rate ? `${money(m.haul_rate)}/t haul` : ""}</div></td>
                          </tr>))}</tbody></table>
                      )}
                      {data.notes?.unmapped_mixes?.length > 0 && <div className="text-[10px] mt-1.5" style={{ color: WARN }}>Mixes with no design or ticket weights (material cost missing): {data.notes.unmapped_mixes.map((u) => `${u.mix} (${fmtYards(u.yards)} CY)`).join(", ")}</div>}
                      <div className="text-[10px] text-white/40 mt-2 leading-snug">For reference, not counted: weight tickets in this window {T.weight_tickets?.loads || 0} load{T.weight_tickets?.loads === 1 ? "" : "s"} · {t1(T.weight_tickets?.tons)} t · {money(T.weight_tickets?.material_cost)} material + {money(T.weight_tickets?.haul_cost)} haul (that's inventory — it's costed above as the tons are batched). Fuel fills in this window: {Number(T.fuel_fills?.gallons || 0).toLocaleString()} gal, {money(T.fuel_fills?.cost)}.</div>
                    </div>
                    <div className="rounded-xl p-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                      <div className="text-white text-sm font-semibold mb-1" style={{ fontFamily: C.cond }}>Hauling paid out</div>
                      {data.haulers.length === 0 ? <div className="text-white/40 text-xs py-2">No third-party hauling in this window.</div> : (
                        <table className="w-full text-xs"><tbody>{data.haulers.map((h) => (
                          <tr key={h.hauler} className="text-white/80" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                            <td className="py-1 pr-2">{h.hauler}</td><td className="py-1 pr-2 text-right text-white/45">{h.orders} order{h.orders === 1 ? "" : "s"}</td>
                            <td className="py-1 pr-2 text-right whitespace-nowrap">{fmtYards(h.yards)} CY</td><td className="py-1 text-right font-semibold text-white whitespace-nowrap">{money(h.total)}</td>
                          </tr>))}</tbody></table>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {tab === "days" && (
                data.days.length === 0 ? <div className="text-white/40 text-sm py-8 text-center rounded-xl" style={{ background: NAVY }}>No completed orders in this window.</div> : (
                  <div className="overflow-x-auto"><table className="w-full text-xs">
                    <thead><tr className="text-white/45 text-left"><th className="py-1.5 pr-2 font-semibold">Day</th><th className="py-1.5 pr-2 font-semibold text-right">Orders</th><th className="py-1.5 pr-2 font-semibold text-right">CY</th><th className="py-1.5 pr-2 font-semibold text-right">Revenue</th><th className="py-1.5 pr-2 font-semibold text-right">Materials</th><th className="py-1.5 pr-2 font-semibold text-right">Agg. delivery</th><th className="py-1.5 pr-2 font-semibold text-right">Hauling</th><th className="py-1.5 pr-2 font-semibold text-right">Fuel</th><th className="py-1.5 pr-2 font-semibold text-right">Net</th><th className="py-1.5 font-semibold text-right">$/CY</th></tr></thead>
                    <tbody>{data.days.map((d) => { const dc = costOf(d); const dp = d.revenue - dc; return (
                      <tr key={d.date} className="text-white/85" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                        <td className="py-1.5 pr-2 whitespace-nowrap font-semibold text-white">{orderDateUS(d.date) || d.date}</td><td className="py-1.5 pr-2 text-right">{d.orders}</td><td className="py-1.5 pr-2 text-right">{fmtYards(d.yards)}</td>
                        <td className="py-1.5 pr-2 text-right" style={{ color: GREEN }}>{money(d.revenue)}</td>
                        <td className="py-1.5 pr-2 text-right" style={{ opacity: include.materials ? 1 : 0.4 }}>{money(d.materials)}</td><td className="py-1.5 pr-2 text-right" style={{ opacity: include.aggregate_delivery ? 1 : 0.4 }}>{money(d.aggregate_delivery)}</td>
                        <td className="py-1.5 pr-2 text-right" style={{ opacity: include.hauling ? 1 : 0.4 }}>{money(d.hauling)}</td><td className="py-1.5 pr-2 text-right" style={{ opacity: include.fuel ? 1 : 0.4 }}>{money(d.fuel)}</td>
                        <td className="py-1.5 pr-2 text-right font-bold" style={{ color: dp >= 0 ? GREEN : "#ff8a85" }}>{money(dp)}</td><td className="py-1.5 text-right text-white/60">{d.yards ? money(dp / d.yards) : "—"}</td>
                      </tr>); })}</tbody>
                  </table></div>
                )
              )}

              {tab === "orders" && (
                data.orders.length === 0 ? <div className="text-white/40 text-sm py-8 text-center rounded-xl" style={{ background: NAVY }}>No completed orders in this window.</div> : (
                  <div className="overflow-x-auto"><table className="w-full text-xs">
                    <thead><tr className="text-white/45 text-left"><th className="py-1.5 pr-2 font-semibold">Date</th><th className="py-1.5 pr-2 font-semibold">Order</th><th className="py-1.5 pr-2 font-semibold">Customer / job</th><th className="py-1.5 pr-2 font-semibold">Mix</th><th className="py-1.5 pr-2 font-semibold text-right">CY</th><th className="py-1.5 pr-2 font-semibold text-right">$/CY</th><th className="py-1.5 pr-2 font-semibold text-right">Billed</th><th className="py-1.5 font-semibold text-right">Hauling out</th></tr></thead>
                    <tbody>{data.orders.map((o) => (
                      <tr key={o.ref} className="text-white/85" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                        <td className="py-1.5 pr-2 whitespace-nowrap">{orderDateUS(o.when) || o.when}</td><td className="py-1.5 pr-2 font-semibold whitespace-nowrap" style={{ color: ORANGE }}>{o.ref}</td>
                        <td className="py-1.5 pr-2"><span className="text-white font-semibold">{o.customer}</span>{o.project ? <span className="text-white/50"> · {o.project}</span> : null}<div className="text-white/40 truncate max-w-[260px]">{o.site}</div></td>
                        <td className="py-1.5 pr-2 whitespace-nowrap">{o.mix}</td><td className="py-1.5 pr-2 text-right">{fmtYards(o.yards)}</td><td className="py-1.5 pr-2 text-right text-white/60">{o.unit_price ? money(o.unit_price) : "—"}</td>
                        <td className="py-1.5 pr-2 text-right font-semibold" style={{ color: GREEN }}>{money(o.revenue)}</td><td className="py-1.5 text-right">{o.self_haul ? <span className="text-white/40">self-haul</span> : money(o.hauling)}</td>
                      </tr>))}</tbody>
                  </table></div>
                )
              )}
              <div className="text-white/35 text-[10px] mt-3 leading-snug">Revenue is what completed orders bill for the yards actually poured (pre-tax), placed on their pour date. Materials are the tons batched into those yards at the pit price; aggregate delivery is those same gravel and sand tons at the $/ton haul rate; fuel is allocated per yard at the fleet's trailing 30-day rate. Weight tickets and fuel fills are inventory events and are never charged to the day they arrived.</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DispatchApp({ email, role, onLogout }) {
  const canFinance = role !== "worker";   // full staff see financials/account info; workers don't
  const [orders, setOrders] = useState([]);
  const [trucks, setTrucks] = useState([]);
  const [drivers, setDrivers] = useState([]);   // assignable driver names (from driver logins)
  const [waterTemps, setWaterTemps] = useState([]);   // live batch-water-tank temp(s) for the header readout
  const [waterValves, setWaterValves] = useState([]); // water fill solenoid valve OPEN/CLOSED per station
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [showNew, setShowNew] = useState(false);   // "New order" modal
  const [showTrucks, setShowTrucks] = useState(false);   // "Manage trucks" modal
  const [showFuel, setShowFuel] = useState(false);       // "Fuel usage" modal
  const [showMixer, setShowMixer] = useState(false);     // "Mixer telemetry" modal
  const [heater, setHeaterState] = useState(null);       // plant water heater status; null until a board has checked in
  const [plantWater, setPlantWaterState] = useState(null);   // circulating pump + tank valves
  const [showWater, setShowWater] = useState(false);
  const [showCal, setShowCal] = useState(false);   // "Delivery calendar" modal
  const [showPast, setShowPast] = useState(false);   // "Past orders" modal
  const [showCosts, setShowCosts] = useState(false);   // "Customer costs" tracking modal
  const [showLogins, setShowLogins] = useState(false);   // "Customer logins" modal
  const [showPrices, setShowPrices] = useState(false);   // "Price sheet" modal
  const [showStaff, setShowStaff] = useState(false);   // "Workers & staff" modal
  const [showDocs, setShowDocs] = useState(false);   // "Knowledge Center" modal
  const [showTimeclock, setShowTimeclock] = useState(false);   // employee time clock modal
  const [showMaterials, setShowMaterials] = useState(false);   // cement & slag tracker modal
  const [showAgg, setShowAgg] = useState(false);   // aggregate weight tickets (rock/sand hauled in + costs)
  const [showProfit, setShowProfit] = useState(false);   // net profit on yards poured, by date
  const [showBonus, setShowBonus] = useState(false);     // daily bonus: which days hit, who earned it, paid or not
  const [bonusYards, setBonusYards] = useState(null);   // yards poured today per the server (batched) — keeps the Poured chip on the same number as the bonus bar
  const [showPlant, setShowPlant] = useState(false);   // daily batch-plant operator checklist modal
  const [showMessages, setShowMessages] = useState(false);   // dispatch ↔ driver chat modal
  const [msgUnread, setMsgUnread] = useState(0);   // total unread driver→dispatch messages
  const [openRef, setOpenRef] = useState(null);       // order opened from the board (all its controls)
  const [ticketFor, setTicketFor] = useState(null);   // order whose batch tickets are open
  const [openTruck, setOpenTruck] = useState([]);     // truck(s) tapped on the map
  const [showWeather, setShowWeather] = useState(false);
  const [standby, setStandby] = useState(null);       // free minutes on site + customers who don't pay standby, from the price sheet
  useEffect(() => {
    // Logins without price-sheet access just see the plain on-site clock.
    getPriceSheet().then((p) => setStandby({ freeMin: Math.round((Number(p.standby_free_hours) || 0) * 60), rate: Number(p.standby_per_hour) || 0, exempt: (p.standby_exempt_customers || []).map((c) => (c || "").trim().toLowerCase()) })).catch(() => {});
  }, []);
  const [showMore, setShowMore] = useState(false);   // phone widths: overflow menu for admin-only actions
  const [, forceTick] = useState(0);   // keep "Xm ago" / staleness labels ticking
  const [alerts, setAlerts] = useState([]);   // new customer order requests to flag
  const seenReq = useRef(null);   // refs of "requested" orders already seen
  const failStreak = useRef(0);   // consecutive failed polls (don't flash the banner on a single blip)
  const loadedOnce = useRef(false);   // have we ever loaded the board? (first-load errors DO show)
  const [soundOn, setSoundOn] = useState(false);   // audio actually resumed THIS page-load (needs a gesture)
  // Whether the user has opted into alert sound at all (remembered across refreshes).
  const [wantSound, setWantSound] = useState(() => {
    try { return localStorage.getItem("ab_sound") === "1"; } catch { return false; }
  });

  // Opt in to alert sound (plays a test chime so they know it works) and remember it.
  const enableSound = () => {
    unlockAudio(); orderChime(); setSoundOn(true); setWantSound(true);
    try { localStorage.setItem("ab_sound", "1"); } catch { /* private mode */ }
  };

  // Installed-app (PWA) support. When the board runs as an installed app the
  // browser allows the alarm to sound WITHOUT a click, so we arm it on mount and
  // never show the "tap to resume" prompt. `installPrompt` holds the browser's
  // deferred install event so the "Install app" button can trigger it.
  const isStandalone = typeof window !== "undefined" &&
    ((window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true);
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    if (isStandalone) { unlockAudio(); setSoundOn(true); }   // installed → sound works without a click
  }, [isStandalone]);

  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); setInstallPrompt(e); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  const promptInstall = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    try { await installPrompt.userChoice; } catch { /* dismissed */ }
    setInstallPrompt(null);
  };

  // Ask for desktop-notification permission once.
  useEffect(() => {
    if (window.Notification && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  }, []);

  // Browsers suspend audio until a user gesture, and a full page refresh resets that.
  // So: ANY interaction anywhere re-arms the chime (no need to hunt for a button), and
  // we also retry resuming whenever the tab regains focus (e.g. phone unlocked).
  useEffect(() => {
    // The sound banner hides once armed, which moves the whole board up. Wait until
    // the tap that armed it has finished, or that first tap lands on the wrong thing.
    const arm = () => { unlockAudio(); setTimeout(() => setSoundOn(true), 400); };
    const evs = ["pointerdown", "keydown", "touchstart"];
    evs.forEach((e) => window.addEventListener(e, arm));
    const onVisible = () => { if (document.visibilityState === "visible") unlockAudio(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, arm));
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, []);

  // Detect new customer-placed ("requested") orders between polls → chime + notify.
  useEffect(() => {
    const requested = orders.filter((o) => o.status === "requested");
    // Confirmed or cancelled since: stop sounding the alarm for it.
    const open = new Set(requested.map((o) => o.ref));
    setAlerts((prev) => (prev.every((a) => open.has(a.ref)) ? prev : prev.filter((a) => open.has(a.ref))));
    if (seenReq.current === null) { seenReq.current = new Set(requested.map((o) => o.ref)); return; }
    const fresh = requested.filter((o) => !seenReq.current.has(o.ref));
    if (fresh.length) {
      fresh.forEach((o) => seenReq.current.add(o.ref));
      setAlerts((prev) => [...fresh, ...prev]);
      orderChime();
      fresh.forEach(desktopNotify);
    }
  }, [orders]);

  // Keep sounding the alarm every 90s while there are unacknowledged order requests.
  useEffect(() => {
    if (!alerts.length) return;
    const id = setInterval(() => orderChime(), 90000);
    return () => clearInterval(id);
  }, [alerts.length]);

  // Pull orders + fleet at once, reusing the existing endpoints. A single slow or
  // dropped poll (Render waking from idle, a blip on the plant Wi-Fi) must NOT flash
  // the big red banner while good data is already on screen — the next 5s poll almost
  // always recovers, and flashing it every few polls is what made the error look like
  // it "comes up constantly, even when it loads." So we only surface the error on the
  // very first load (nothing on screen yet) or after 3 failures in a row (~a real
  // outage). Any success clears it and resets the streak.
  const refresh = async () => {
    try {
      const [os, ts, ds, wt, wv, hs, pw] = await Promise.all([getOrders(), getTrucks(), getDrivers().catch(() => []), getWaterTankTemps().catch(() => []), getWaterValves().catch(() => []), getHeaterStatus().catch(() => null), getPlantWater().catch(() => null)]);
      setOrders(os);
      setTrucks(ts);
      setDrivers(ds || []);
      setWaterTemps(Array.isArray(wt) ? wt : []);
      setWaterValves(Array.isArray(wv) ? wv : []);
      setHeaterState(hs && hs.received_at ? hs : null);
      setPlantWaterState(pw);
      failStreak.current = 0;
      loadedOnce.current = true;
      setErr("");
    } catch (e) {
      failStreak.current += 1;
      if (!loadedOnce.current || failStreak.current >= 3) setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let alive = true;
    let timer;
    // Self-scheduling loop: the NEXT poll is queued only after the current one
    // finishes, so slow responses can't stack up into a pile of overlapping requests
    // that overloads a waking backend (which was itself a cause of the timeouts).
    const loop = async () => {
      if (!alive) return;
      await refresh();
      if (alive) timer = setTimeout(loop, 5000);   // orders, fleet, and requests all refresh within ~5s
    };
    loop();
    const tick = setInterval(() => { if (alive) forceTick((n) => n + 1); }, 1000);
    return () => { alive = false; clearTimeout(timer); clearInterval(tick); };
  }, []);

  // Poll the dispatch unread-message count for the Messages button badge. Skipped
  // while the modal is open (it marks read on its own, and zeroes the badge there).
  useEffect(() => {
    let alive = true;
    const tickUnread = async () => {
      try { const r = await getMessageThreads(); if (alive) setMsgUnread(r.unread_total || 0); } catch { /* ignore */ }
    };
    if (!showMessages) { tickUnread(); const t = setInterval(tickUnread, 10000); return () => { alive = false; clearInterval(t); }; }
    setMsgUnread(0);
    return () => { alive = false; };
  }, [showMessages]);
  useTitleFlash(msgUnread, `${msgUnread} new message${msgUnread > 1 ? "s" : ""}`);
  useUnreadChime(msgUnread);   // chime when a driver message arrives

  // Drop a freshly-updated order (returned by the status/assign endpoints) back
  // into the list so the row reflects it immediately, without waiting for the
  // next 5s poll. Both throw on a rejected change — OrderRow catches and shows it.
  const applyOrder = (updated) =>
    setOrders((os) => os.map((o) => (o.ref === updated.ref ? updated : o)));
  const addOrder = (created) =>   // drop a newly-created order ("Order again") onto the board
    setOrders((os) => [created, ...os.filter((x) => x.ref !== created.ref)]);
  const changeStatus = async (ref, status) => applyOrder(await setOrderStatus(ref, status));
  const assign = async (ref, truck) => applyOrder(await assignTruck(ref, truck));
  const setDriver = async (ref, driver) => applyOrder(await assignDriver(ref, driver));
  const cancelOrder = async (ref) => {
    await deleteOrder(ref);                                  // throws on failure -> row shows it
    setOrders((os) => os.filter((o) => o.ref !== ref));      // drop it from the board
  };

  const annotated = annotateClashes(orders);   // tag orders that share a date+time so the board can flag double-bookings
  const activeOrders = annotated.filter((o) => o.status !== "complete");
  const allCompleted = annotated.filter((o) => o.status === "complete").slice().sort((a, b) => String(b.when).localeCompare(String(a.when)));
  const completedOrders = allCompleted.filter((o) => !o.archived);
  const archivedOrders = allCompleted.filter((o) => o.archived);
  const today = localToday();
  // Live pours (>10 yd continuous pours actively being delivered) get their own
  // big column; they're pulled out of Today's/Upcoming so each shows in one place.
  // A pour still sitting at Scheduled stays in the schedule until it goes live.
  const LIVE_POUR_STATUS = ["batched", "enroute", "onsite", "pouring", "washout", "returning"];
  // A pour is "current" once it's in flight: its umbrella status is "ongoing"
  // (set when the pour starts), or it carries a stray truck stage. Scheduled /
  // requested / complete pours are not current.
  const isLivePour = (o) => o.is_pour && (o.status === "ongoing" || LIVE_POUR_STATUS.includes(o.status));
  const currentPours = activeOrders.filter(isLivePour).sort(byTimeAsc);
  const todayOrders = activeOrders.filter((o) => !isLivePour(o) && orderDay(o.when, today) === "today").sort(byTimeAsc);
  const upcomingOrders = activeOrders.filter((o) => !isLivePour(o) && orderDay(o.when, today) === "upcoming");
  // Header oval: average of the below- and above-ground tanks. Opening it shows each.
  const tankTemp = tankAverage(waterTemps), waterIssues = waterProblems(tankTemp, heater, plantWater);
  const fmtTempF = (v) => (v == null ? "—" : `${Number(v).toLocaleString(undefined, { maximumFractionDigits: 1 })}°F`);
  // Customer-placed requests waiting for dispatch to confirm — the first thing the
  // phone "Now" view surfaces. They still live in Today/Upcoming by date.
  const requestedOrders = activeOrders.filter((o) => o.status === "requested").sort((a, b) => String(a.when).localeCompare(String(b.when)) || byTimeAsc(a, b));

  // Each truck's status, derived from the order it's assigned to. (Later, GPS
  // geofences for the yard / job site will drive At yard vs On site automatically.)
  const statusToTruck = (status, ref, job) => {
    if (status === "returning") return { label: "Returning", color: "#4da3ff", order: ref, job };
    if (status === "washout") return { label: "Washing out", color: "#e3c04a", order: ref, job };
    if (status === "pouring") return { label: "Pouring", color: GREEN, order: ref, job };
    if (status === "onsite") return { label: "On site", color: GREEN, order: ref, job };
    if (status === "enroute") return { label: "En route", color: ORANGE_HOT, order: ref, job };
    return { label: "Loading", color: ORANGE, order: ref, job };   // batched
  };
  const truckStatus = (t) => {
    // Order-level truck (a delivery assigned directly, no loads yet): match the order's own truck.
    const o = activeOrders.find((x) => (!x.loads || x.loads.length === 0) && x.truck === t.label && LIVE_POUR_STATUS.includes(x.status) && (x.status !== "batched" || isLoadingNow(x, x)));
    if (o) return statusToTruck(o.status, o.ref, o);
    // Loads: the truck is assigned to a load, not the umbrella order. A truck can
    // have SEVERAL loads in a pour (it finished one and is now reloading), so pick
    // its ACTIVE load — the newest one in a live stage — not the first match (which
    // may be an already-completed load and would wrongly read as "At yard").
    let best = null;
    for (const p of activeOrders) {
      for (const ld of p.loads || []) {
        if (ld.truck !== t.label || !LIVE_POUR_STATUS.includes(ld.status) || (ld.status === "batched" && !isLoadingNow(p, ld))) continue;
        if (!best || (ld.seq || 0) >= (best.ld.seq || 0)) best = { ld, p };
      }
    }
    if (best) return statusToTruck(best.ld.status, best.p.ref, best.p);
    // No live stage on any order or load for this truck. Don't assume "At yard" —
    // the dispatcher may not have moved the load off Scheduled. Read the GPS: at
    // the plant, at a live job's site (learned pin), parked elsewhere, or moving.
    // No position at all, or one the poller stopped refreshing: say so rather than
    // claim the truck is in the yard and free to load.
    if (t.lat == null || t.lng == null) return { label: "No GPS", color: "#7c8794" };
    if (isStale(t.updated_at, 600)) return { label: "GPS stale", color: "#7c8794" };
    const here = { lat: t.lat, lng: t.lng };
    const yardMi = milesBetween(here, PLANT);
    if (yardMi != null && yardMi < 0.35) return { label: "At yard", color: "#7c8794" };
    const atJob = activeOrders.find((o) => o.site_lat != null && o.site_lng != null && (isLivePour(o) || LIVE_POUR_STATUS.includes(o.status) || o.status === "scheduled")
      && (milesBetween(here, { lat: o.site_lat, lng: o.site_lng }) ?? 99) < 0.3);
    if (atJob) return { label: "On site", color: GREEN, order: atJob.ref, job: atJob, byGps: true };
    if ((t.stopped_min || 0) >= 3) return { label: `Stopped · ${Math.round(t.stopped_min)} min`, color: "#e3c04a", byGps: true };
    return { label: "On the road", color: ORANGE_HOT, byGps: true };
  };
  const cardStatus = (t) => (isMixer(t) ? truckStatus(t) : haulerStatus(t));
  const fleetMixers = mixerTrucks(trucks);

  // One fleet card (truck, status, job, yard ETA, mixer probe) — the map panel and
  // the phone "Now" view both render these.
  const fleetCard = (t) => {
    const s = cardStatus(t);
    const tColor = isMixer(t) ? (truckColorMap(trucks)[t.label] || ORANGE) : AGG_COLOR;
    // ETA back to the yard while returning (straight-line ~30mph, 1.3x roads).
    // Key off the derived stage so pour loads count too (their order stays "ongoing").
    const yardMi = s.label === "Returning" && t.lat != null ? milesBetween({ lat: t.lat, lng: t.lng }, PLANT) : null;
    const yardEta = yardMi != null ? Math.max(1, Math.round((yardMi * 1.3) / 30 * 60)) : null;
    return (
      <div key={t.label} className="flex items-center justify-between flex-wrap xl:flex-nowrap gap-x-2 rounded-lg px-2.5 py-1" style={{ background: NAVY, border: `1px solid ${tColor}55`, borderLeft: `4px solid ${tColor}` }}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Truck size={14} color={tColor} className="shrink-0" />
            <span className="text-white text-sm font-semibold whitespace-nowrap" style={{ fontFamily: C.cond }}>{t.label}</span>
            {!isMixer(t) && <AggregateBadge />}
          </div>
          {s.job ? (
            <div className="text-xs truncate mt-0.5" style={{ color: "rgba(255,255,255,0.7)", fontFamily: C.body }}>
              {s.job.ref} · {s.job.customer} · {s.job.site}{s.job.qty ? ` · ${s.job.qty}` : ""}{s.byGps ? <span className="text-white/40"> · by GPS — load not started on the board</span> : ""}
            </div>
          ) : (
            <div className="text-white/35 text-xs truncate mt-0.5" style={{ fontFamily: C.body }}>
              {isMixer(t) ? "No active job" : (t.agg_today && t.agg_today.loads > 0
                ? <span style={{ color: "rgba(255,255,255,0.7)" }}>Today: {t.agg_today.loads} load{t.agg_today.loads === 1 ? "" : "s"} · {Number(t.agg_today.tons).toLocaleString(undefined, { maximumFractionDigits: 1 })} t{t.agg_today.last_material ? ` ${t.agg_today.last_material}` : ""}{t.agg_today.last_pit ? ` from ${t.agg_today.last_pit}` : ""}</span>
                : "Aggregate hauler · no loads yet today")}{t.notes ? ` · ${t.notes}` : ""}
            </div>
          )}
          {yardEta != null && (
            <div className="text-xs mt-0.5 flex items-center gap-1" style={{ color: "#4da3ff", fontFamily: C.body }}>
              <Navigation size={11} className="shrink-0" /> <span className="whitespace-nowrap">Yard in ~{yardEta} min</span>
            </div>
          )}
          {t.mixer_temp_f != null && (() => {
            const age = mixerAge(t.mixer_updated_at);
            return (
              <div className="text-xs mt-0.5 flex items-center gap-1" style={{ color: mixerColor(age), fontFamily: C.body }}
                   title={age.known ? `Last sensor reading ${fmtDateTime(t.mixer_updated_at)}` : undefined}>
                <Thermometer size={11} /> Concrete {Math.round(t.mixer_temp_f)}°F
                {age.stale && <span className="opacity-90">· {age.label}</span>}
                {age.dead && <span className="font-semibold">· sensor down?</span>}
              </div>
            );
          })()}
          {t.mixer_batt_pct != null && (
            <div className="text-xs mt-0.5 flex items-center gap-1" style={{ color: t.mixer_batt_pct < 20 ? "#ef5350" : t.mixer_batt_pct < 50 ? "#ffb74d" : "#7ed07e", fontFamily: C.body }}>
              <Battery size={11} /> Sensor batt {Math.round(t.mixer_batt_pct)}%
            </div>
          )}
        </div>
      <span className="shrink-0">
        <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full" style={{ background: s.color + "22", color: s.color, fontFamily: C.body }}>{s.label}</span>
      </span>
    </div>
    );
  };

  // Trucks heading back to the yard, with a clear ETA so dispatch can plan the next
  // load. Sorted soonest-first. (~30 mph, 1.3x straight-line for roads.) Keys off the
  // derived "Returning" stage, so it catches pour loads too (their order stays "ongoing").
  const _truckColors = truckColorMap(trucks);
  const returningTrucks = trucks
    .map((t) => {
      const s = truckStatus(t);
      if (s.label !== "Returning" || t.lat == null) return null;
      const mi = milesBetween({ lat: t.lat, lng: t.lng }, PLANT);
      const eta = mi != null ? Math.max(1, Math.round((mi * 1.3) / 30 * 60)) : null;
      return { label: t.label, eta, color: _truckColors[t.label] || ORANGE, ref: s.order };
    })
    .filter(Boolean)
    .sort((a, b) => (a.eta ?? 9999) - (b.eta ?? 9999));

  // Yard totals for planning: today's total, and upcoming grouped by day.
  const todayYards = todayOrders.reduce((sum, o) => sum + parseYards(o.qty), 0);
  // Live pour progress: how many yards have actually been produced (batched into
  // trucks) so far vs the ordered total, across every live pour.
  const pourTotalYards = currentPours.reduce((sum, o) => sum + parseYards(o.qty), 0);
  // Yards poured today = completed orders scheduled for today.
  // Poured today = actual yards delivered: for a pour that's the sum of its loads
  // (yards_loaded), for a single delivery it's the order quantity.
  const completedTodayYards = allCompleted.filter((o) => o.when === today)
    .reduce((sum, o) => sum + (o.is_pour && o.yards_loaded ? o.yards_loaded : parseYards(o.qty)), 0);
  const upcomingByDay = {};
  for (const o of upcomingOrders) (upcomingByDay[o.when || "—"] ||= []).push(o);
  for (const day of Object.keys(upcomingByDay)) upcomingByDay[day].sort(byTimeAsc);   // earliest first within each day
  const upcomingDays = Object.keys(upcomingByDay).sort();
  // Job-site dots for the map — today's deliveries + live pours, so staff can
  // eyeball that each address lands where the job actually is.
  const mapSites = [...currentPours, ...todayOrders]
    .filter((o) => o.site)
    .map((o) => ({ ref: o.ref, site: o.site, label: o.customer || o.ref }));

  // Everything except New order / Messages lives in one "More" dropdown so the
  // header stays clean (two buttons + one menu) at every screen width.
  const secondaryActions = [
    installPrompt && { key: "install", label: "Install app", icon: Download, onClick: promptInstall },
    { key: "refresh", label: "Refresh now", icon: RefreshCw, onClick: refresh },
    canFinance && { key: "customers", label: "Customers", icon: KeyRound, onClick: () => setShowLogins(true) },
    canFinance && { key: "prices", label: "Price sheet", icon: Calculator, onClick: () => setShowPrices(true) },
    canFinance && { key: "costs", label: "Costs", icon: ClipboardList, onClick: () => setShowCosts(true) },
    canFinance && { key: "profit", label: "Profit", icon: DollarSign, onClick: () => setShowProfit(true) },
    canFinance && { key: "bonus", label: "Bonus", icon: Trophy, onClick: () => setShowBonus(true) },
    canFinance && { key: "timeclock", label: "Time clock", icon: Clock, onClick: () => setShowTimeclock(true) },
    canFinance && { key: "staff", label: "Logins", icon: User, onClick: () => setShowStaff(true) },
    canFinance && { key: "materials", label: "Materials", icon: Layers, onClick: () => setShowMaterials(true) },
    canFinance && { key: "aggregate", label: "Aggregate", icon: Scale, onClick: () => setShowAgg(true) },
    { key: "water", label: "Plant water", icon: Droplets, onClick: () => setShowWater(true) },
    { key: "plant", label: "Plant check", icon: ClipboardCheck, onClick: () => setShowPlant(true) },
    { key: "docs", label: "Knowledge", icon: BookOpen, onClick: () => setShowDocs(true) },
    { key: "weather", label: "Weather", icon: CloudSun, onClick: () => setShowWeather(true) },
    { key: "cal", label: "Calendar", icon: CalendarDays, onClick: () => setShowCal(true) },
    { key: "past", label: "Past orders", icon: Inbox, onClick: () => setShowPast(true) },
    { key: "trucks", label: "Trucks", icon: Truck, onClick: () => setShowTrucks(true) },
    { key: "fuel", label: "Fuel", icon: Droplets, onClick: () => setShowFuel(true) },
    { key: "mixer", label: "Mixer", icon: Activity, onClick: () => setShowMixer(true) },
    { key: "testsound", label: "Test alert sound", icon: Bell, onClick: () => { unlockAudio(); orderChime(); } },
    { key: "logout", label: "Log out", icon: LogOut, onClick: onLogout },
  ].filter(Boolean);

  // ── the board ──
  const boardTrucks = fleetMixers.map((t) => ({ t, label: truckStatus(t).label }));
  const noGps = boardTrucks.filter((x) => x.t.lat == null).map((x) => shortTruck(x.t.label));
  const stateCounts = {};
  for (const x of boardTrucks) if (x.t.lat != null) stateCounts[fleetState(x.label)] = (stateCounts[fleetState(x.label)] || 0) + 1;
  const etaOf = Object.fromEntries(returningTrucks.map((t) => [t.label, t.eta]));
  const puckFor = (t) => { const state = fleetState(truckStatus(t).label); return { state, sub: state === "loading" ? "loading" : state === "returning" && etaOf[t.label] != null ? `${etaOf[t.label]} min` : "" }; };
  const freeMin = standby && standby.rate > 0 ? standby.freeMin : null;
  const isExempt = (o) => !!standby && standby.exempt.includes((o.customer || "").trim().toLowerCase());
  // What one line says on the right, and its color: blue = confirm, red = late,
  // orange = no truck or double-booked, green = going.
  const rowState = (o) => {
    const due = minsUntilDue(o), names = [...new Set(orderTrucks(o).map((l) => l.truck).filter((v) => v && v !== "—"))];
    const who = names.length === 0 ? "No truck" : names.length <= 2 ? names.map(shortTruck).join(", ") : `${names.length} trucks`;
    if (o.status === "requested") return { tone: "#6aa9ff", note: "New · tap to confirm" };
    if (o.status !== "scheduled") return { tone: GREEN, note: o.arrival_pending ? "At the site?" : who };
    if (/^\d{4}-\d{2}-\d{2}$/.test(o.when || "") && o.when < today) return { tone: "#ff7b72", note: `Still open from ${formatOrderDate(o.when)}` };
    if (due != null && due < -LATE_AFTER_MIN) return { tone: "#ff7b72", note: `${spanLabel(-due)} late` };
    if (o.clash && o.clash.length) return { tone: WARN, note: `Double-booked · ${who}` };
    if (!hasTruck(o)) return { tone: o.when === today ? "#ffb74d" : null, note: "No truck" };
    return { tone: null, note: who };
  };
  const laterRequests = requestedOrders.filter((o) => orderDay(o.when, today) === "upcoming");
  const doneToday = allCompleted.filter((o) => o.when === today).sort(byTimeAsc);
  const openOrder = openRef ? annotated.find((o) => o.ref === openRef) : null;
  const ticketOrder = ticketFor ? annotated.find((o) => o.ref === ticketFor) : null;
  const tapped = openTruck.map((label) => trucks.find((t) => t.label === label)).filter(Boolean).map((t) => {
    const job = truckStatus(t).job;
    return { t, job, load: job ? orderTrucks(job).filter((l) => l.truck === t.label && LIVE_POUR_STATUS.includes(l.status)).pop() : null };
  });
  const boardRow = (o, opts = {}) => <BoardRow key={o.ref} o={o} {...rowState(o)} {...opts} onOpen={setOpenRef} onTicket={o.status === "requested" ? null : setTicketFor} freeMin={freeMin} exempt={isExempt(o)} />;
  const sectionHead = (title, right) => (
    <div className="flex items-baseline justify-between gap-3 mb-2 mt-1">
      <span className="text-white text-xl font-bold" style={{ fontFamily: C.cond }}>{title}</span>
      <span className="text-sm whitespace-nowrap" style={{ color: "rgba(255,255,255,0.6)", fontFamily: C.body }}>{right}</span>
    </div>
  );

  if (loading) return <Splash label="Loading dispatch…" />;

  return (
    <FinanceContext.Provider value={canFinance}>
    <DriversContext.Provider value={drivers}>
    <div className="h-screen w-full" style={{ background: "#0c1117" }}>
      <style>{FONT}{BOARD_CSS}</style>
      {showCal && (
        <CalendarModal orders={annotated} trucks={trucks} onStatus={changeStatus} onAssign={assign} onCancel={cancelOrder} onEdited={applyOrder} onCreated={addOrder} onDriver={setDriver} onClose={() => setShowCal(false)} />
      )}
      {showPast && (
        <PastOrdersModal orders={completedOrders} archived={archivedOrders} trucks={trucks} onStatus={changeStatus} onAssign={assign} onCancel={cancelOrder} onEdited={applyOrder} onCreated={addOrder} onArchived={applyOrder} onDriver={setDriver} onClose={() => setShowPast(false)} />
      )}
      {showCosts && <CostsModal orders={allCompleted} onClose={() => setShowCosts(false)} />}
      {showPrices && <PriceSheetModal onClose={() => setShowPrices(false)} />}
      {showLogins && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={() => setShowLogins(false)}>
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <CustomerLogins orders={orders} trucks={trucks} onReordered={addOrder} />
            <button onClick={() => setShowLogins(false)} className="w-full mt-2 rounded-xl py-2 text-sm font-semibold text-white" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }}>Close</button>
          </div>
        </div>
      )}
      {showStaff && <ManageStaffModal onClose={() => { setShowStaff(false); refresh(); }} />}
      {showDocs && <ManageDocsModal onClose={() => setShowDocs(false)} />}
      {showTimeclock && <TimeClockModal onClose={() => setShowTimeclock(false)} />}
      {showMaterials && <MaterialsModal onClose={() => setShowMaterials(false)} />}
      {showAgg && <AggregateTicketsModal onClose={() => setShowAgg(false)} />}
      {showProfit && <ProfitModal onClose={() => setShowProfit(false)} />}
      {showBonus && <BonusModal onClose={() => setShowBonus(false)} />}
      {showPlant && <PlantChecklistModal onClose={() => setShowPlant(false)} />}
      {showMessages && <MessagesModal onClose={() => setShowMessages(false)} />}
      {showTrucks && (
        <ManageTrucksModal onClose={() => setShowTrucks(false)} onChanged={refresh} />
      )}
      {showFuel && <FuelModal onClose={() => setShowFuel(false)} />}
      {showMixer && <MixerModal onClose={() => setShowMixer(false)} />}
      {showWater && <WaterModal temps={waterTemps} valves={waterValves} heater={heater} water={plantWater} onHeater={setHeaterState} onWater={setPlantWaterState} onClose={() => setShowWater(false)} />}
      {showNew && (
        <NewOrderModal
          trucks={trucks}
          onClose={() => setShowNew(false)}
          onCreated={(o) => { setOrders((os) => [o, ...os.filter((x) => x.ref !== o.ref)]); setShowNew(false); }}
        />
      )}
      <div className="board w-full h-full flex flex-col overflow-hidden" style={{ background: NAVY_DEEP, fontFamily: C.body }}>
        {/* brand header */}
        <div className="px-5 sm:px-6 pb-2.5 shrink-0" style={{ background: ORANGE, paddingTop: "calc(env(safe-area-inset-top) + 0.625rem)" }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Roo size={34} />
              <div className="leading-none">
                <div style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-xl font-bold tracking-tight">AUSSIEBLOCK</div>
                <div style={{ color: NAVY_DEEP, fontFamily: C.body }} className="text-[11px] font-semibold opacity-70 -mt-0.5">Dispatch</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <LivePill live={!err} />
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col px-4 sm:px-5 py-3 gap-3">
          {/* Arm audio so new-order alerts can sound. Browsers block sound until a gesture,
              and a page refresh resets it — so first-timers get the big button, and anyone
              who's already opted in just gets a slim "tap to resume" that any click clears. */}
          {!soundOn && !wantSound && (
            <button onClick={enableSound} className="shrink-0 rounded-xl px-4 py-2.5 flex items-center justify-center gap-2 text-sm font-bold active:scale-95 transition-transform" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>
              <Bell size={16} /> Tap to turn on new-order alert sounds
            </button>
          )}
          {!soundOn && wantSound && (
            <button onClick={enableSound} className="shrink-0 rounded-lg px-3 py-1.5 flex items-center justify-center gap-2 text-xs font-semibold active:scale-95 transition-transform" style={{ background: "rgba(245,158,11,0.14)", border: "1px solid rgba(245,158,11,0.5)", color: "#f59e0b", fontFamily: C.body }}>
              <Bell size={13} /> Tap anywhere to resume order-alert sound
            </button>
          )}
          {/* One row at every width: yards poured, plant water, weather, actions. */}
          <div className="flex items-center justify-between shrink-0 gap-2">
            <div className="flex items-center gap-1.5 lg:gap-2.5 shrink-0">
              <span className="flex items-center gap-1.5 lg:gap-2 rounded-full px-2.5 lg:px-4 py-2 text-xs lg:text-base whitespace-nowrap" style={{ background: GREEN + "1a", border: `1px solid ${GREEN}55`, fontFamily: C.body }} title="Poured today"><CheckCircle2 size={15} color={GREEN} className="shrink-0" /><span className="hidden lg:inline text-white/55">Poured today</span><span className="font-bold" style={{ color: GREEN }}>{fmtYards(bonusYards ?? completedTodayYards)} CY</span></span>
              <button onClick={() => setShowWater(true)} className="flex items-center gap-1.5 lg:gap-2 rounded-full px-2.5 lg:px-4 py-2 text-xs lg:text-base whitespace-nowrap active:scale-95 transition-transform" style={{ background: NAVY, border: `1px solid ${waterIssues.length ? "#ef5350" : ORANGE}`, fontFamily: C.body }} title={waterIssues.length ? `Plant water: ${waterIssues.join(", ")}` : "Plant water: tank temps, heater, pump and valves"} aria-label="Plant water">
                <Droplets size={15} color={ORANGE} className="shrink-0" /><span className="hidden lg:inline text-white/55">Water</span>
                {tankTemp ? <span className="font-bold" style={{ color: tankTemp.color }}>{fmtTempF(tankTemp.temp_f)}</span> : <span className="lg:hidden text-white/55">Water</span>}
                {waterIssues.length > 0 && <><AlertTriangle size={14} color="#ef5350" className="shrink-0" /><span className="hidden xl:inline-block max-w-[150px] truncate text-sm font-semibold" style={{ color: "#ef5350" }}>{waterIssues[0]}{waterIssues.length > 1 ? ` +${waterIssues.length - 1}` : ""}</span></>}
              </button>
            </div>
            <div className="hidden lg:block mr-auto ml-2"><DailyGoal chip refreshKey={completedTodayYards} onYards={setBonusYards} /></div>
            <div className="flex items-center gap-2 justify-end shrink-0">
              <button onClick={() => setShowMessages(true)} className="relative flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold active:scale-95 transition-transform" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.12)", fontFamily: C.body }}>
                <MessageSquare size={16} color={ORANGE} /><span className="hidden sm:inline">Messages</span>
                {msgUnread > 0 && <span className="absolute -top-1.5 -right-1.5 text-[11px] font-bold rounded-full px-1.5 py-0.5 leading-none flex items-center justify-center min-w-[18px]" style={{ background: "#ef5350", color: "#fff" }}>{msgUnread}</span>}
              </button>
              <button onClick={() => setShowNew(true)} className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold active:scale-95 transition-transform" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}>
                <CalendarPlus size={16} /><span className="hidden sm:inline">New order</span>
              </button>
              {/* everything else — Refresh, Install app, Customers, Price sheet, etc. — lives in here */}
              <div className="relative">
                <button onClick={() => setShowMore((v) => !v)} title="More actions" className="p-2 rounded-xl active:scale-90 transition-transform" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.1)" }}>
                  <Menu size={16} color={ORANGE} />
                </button>
                {showMore && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setShowMore(false)} />
                    <div className="absolute right-0 top-full mt-2 z-50 w-56 rounded-xl p-2 flex flex-col gap-1 shadow-xl max-h-[70vh] overflow-y-auto" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }}>
                      {secondaryActions.map(({ key, label, icon: Icon, onClick }) => (
                        <button key={key} onClick={() => { onClick(); setShowMore(false); }} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-left active:scale-95" style={{ color: "#fff", fontFamily: C.body }}>
                          <Icon size={15} color={ORANGE} /> {label}
                        </button>
                      ))}
                      <div className="px-3 pt-1 text-[10px] text-white/35" style={{ fontFamily: C.body }}>{BUILD_TAG}</div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Daily yardage bonus — the batch plant operator watches this from here. */}
          <div className="lg:hidden shrink-0 -my-1"><DailyGoal slim refreshKey={completedTodayYards} onYards={setBonusYards} /></div>

          {err && (
            <div className="rounded-xl px-3 py-2.5 text-sm shrink-0" style={{ background: "rgba(239,83,80,0.12)", border: "1px solid rgba(239,83,80,0.4)", color: "#ff8a85", fontFamily: C.body }}>
              Couldn’t load dispatch data: {err}
            </div>
          )}

          {/* Map beside the orders on a wide screen, above them on a phone. */}
          <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-3">
            <div className="shrink-0 h-[38vh] lg:h-auto min-h-0 flex flex-col">
              <div className="shrink-0 flex items-center gap-x-4 gap-y-1 flex-wrap pb-2 text-sm" style={{ color: "rgba(255,255,255,0.75)", fontFamily: C.body }}>
                {["loading", "enroute", "pouring", "returning", "yard", "other"].filter((k) => stateCounts[k] || k !== "other").map((k) => (
                  <span key={k} className="flex items-center gap-1.5 whitespace-nowrap"><span className="inline-block w-3 h-3 rounded-full" style={{ background: FLEET_STATES[k].color, border: `1px solid ${FLEET_STATES[k].ring}` }} />{FLEET_STATES[k].label} <span className="font-bold text-white">{stateCounts[k] || 0}</span></span>
                ))}
                {noGps.length > 0 && <button onClick={() => setShowTrucks(true)} className="whitespace-nowrap" style={{ color: "#ffb74d" }}>No GPS: {noGps.join(", ")}</button>}
              </div>
              <div className="flex-1 min-h-0 overflow-hidden rounded-xl"><GoogleFleetMap trucks={trucks} sites={mapSites} fill puckFor={puckFor} onTruck={setOpenTruck} /></div>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto pr-1">
              {alerts.length > 0 && <button onClick={() => setAlerts([])} className="w-full mb-2 rounded-lg py-2 flex items-center justify-center gap-2 text-sm font-bold active:scale-95" style={{ background: "#6aa9ff", color: NAVY_DEEP, fontFamily: C.body }}><Bell size={15} /> New order · tap to stop the alarm</button>}
              {laterRequests.length > 0 && <>{sectionHead("New requests", "")}{laterRequests.map((o) => boardRow(o, { note: `${formatOrderDate(o.when)} · tap to confirm` }))}</>}
              {sectionHead("Today", `${fmtYards(todayYards + pourTotalYards)} yd to do${doneToday.length ? ` · ${doneToday.length} done` : ""}`)}
              {currentPours.length + todayOrders.length === 0 && <div className="text-sm py-4 text-center mb-2" style={{ background: NAVY, color: "rgba(255,255,255,0.55)", fontFamily: C.body }}>{doneToday.length ? "Everything for today is done." : "No orders today."}</div>}
              {currentPours.map((o) => boardRow(o))}
              {todayOrders.map((o) => boardRow(o))}
              {doneToday.map((o) => boardRow(o, { tone: null, note: "Done", dim: ticketsMissing(o) === 0 }))}
              {upcomingDays.map((day) => {
                const rows = upcomingByDay[day].filter((o) => o.status !== "requested");
                return rows.length > 0 && <div key={day} className="mt-4">{sectionHead(formatOrderDateLong(day), `${fmtYards(rows.reduce((sum, o) => sum + parseYards(o.qty), 0))} yd`)}{rows.map((o) => boardRow(o))}</div>;
              })}
            </div>
          </div>
        </div>
      </div>

      {openOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(0,0,0,0.65)" }} onClick={() => setOpenRef(null)}>
          <div className="w-full max-w-xl max-h-[94vh] overflow-y-auto rounded-2xl p-3" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)" }} onClick={(e) => e.stopPropagation()}>
            {openOrder.status === "requested" && <ConfirmOrderButton onConfirm={() => changeStatus(openOrder.ref, "scheduled")} />}
            <OrderRow key={openOrder.ref} o={openOrder} trucks={trucks} onStatus={changeStatus} onAssign={assign} onCancel={cancelOrder} onEdited={applyOrder} onCreated={addOrder} onDriver={setDriver} />
            <div className="flex gap-2">
              <button onClick={() => { setTicketFor(openOrder.ref); setOpenRef(null); }} className="flex-1 rounded-xl py-2.5 text-sm font-bold flex items-center justify-center gap-1.5" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}><UploadCloud size={16} /> Batch tickets</button>
              <button onClick={() => setOpenRef(null)} className="flex-1 rounded-xl py-2.5 text-sm font-semibold text-white" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }}>Close</button>
            </div>
          </div>
        </div>
      )}
      {ticketOrder && <TicketModal key={ticketOrder.ref} o={ticketOrder} trucks={trucks} onEdited={applyOrder} onClose={() => setTicketFor(null)} />}
      {tapped.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={() => setOpenTruck([])}>
          <div className="w-full max-w-sm max-h-[92vh] overflow-y-auto rounded-2xl p-3" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }} onClick={(e) => e.stopPropagation()}>
            {tapped.map(({ t, job, load }) => (
              <div key={t.label} className="mb-4">
                {fleetCard(t)}
                {load && <div className="text-sm text-white/75 mt-2 px-1">{load.driver && load.driver !== "—" ? `Driver: ${load.driver}` : "No driver set"} · {fmtYards(parseYards(String(load.qty ?? "")))} yd</div>}
                {load && load.onsite_at && <div className="mt-2"><SiteClock load={load} freeMin={freeMin} exempt={isExempt(job)} /></div>}
                {job && <button onClick={() => { setOpenRef(job.ref); setOpenTruck([]); }} className="w-full mt-2 rounded-xl py-2.5 text-sm font-bold" style={{ background: ORANGE, color: NAVY_DEEP }}>Open order</button>}
              </div>
            ))}
            <button onClick={() => setOpenTruck([])} className="w-full rounded-xl py-2.5 text-sm font-semibold text-white" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)" }}>Close</button>
          </div>
        </div>
      )}
      {showWeather && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={() => setShowWeather(false)}><WeatherBar /></div>
      )}
    </div>
    </DriversContext.Provider>
    </FinanceContext.Provider>
  );
}

// On-screen signature pad: the customer signs with a finger/stylus on the tablet.
// White background so the captured PNG is legible anywhere. onSubmit(blob, name).
// Fallback copy of the ticket terms (the pad fetches the live text from /terms so
// the screen always matches what prints on the ticket).
const DELIVERY_TERMS_FALLBACK = "Purchaser must provide safe, suitable roadways and approaches to the delivery point; we may stop delivery if they are unsatisfactory. We deliver only. Purchaser controls the site; we do not direct placement, pumping, finishing, curing or site safety, including clearance from overhead power lines, and we are not the renter or customer for any pump or other equipment used on the job, even if we help arrange or bill for it. TO THE FULLEST EXTENT THE LAW ALLOWS, PURCHASER WILL DEFEND, INDEMNIFY AND HOLD US HARMLESS FROM ALL CLAIMS FOR INJURY, DEATH OR PROPERTY DAMAGE ARISING FROM THE SITE OR THE WORK, INCLUDING PUMPING, OVERHEAD LINES AND DELIVERY BEYOND THE CURB LINE, AND INCLUDING CLAIMS BY PURCHASER'S EMPLOYEES AND CONTRACTORS, EVEN IF CAUSED IN PART BY OUR NEGLIGENCE. This concrete meets the mix designated above. If water or other material is added on site, or the concrete is not placed and cured per ASTM specifications, Purchaser assumes all responsibility for strength, slump and quality. We assume no liability for architectural finishes, including polished floors, colored concrete and exposed aggregate. Our liability is limited to replacing the concrete or refunding its price. WE ARE NOT LIABLE FOR REMOVAL, REPLACEMENT OR OTHER CONSEQUENTIAL DAMAGES, AND WE DISCLAIM ALL IMPLIED WARRANTIES, INCLUDING MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE. Free unloading time is 5 min/yd after arrival; excess is billed at $150.00/hr. Purchaser pays any wrecker fees for this delivery and may be charged a fuel adjustment per load. The person signing confirms they are authorized to accept this delivery and these terms for Purchaser.";

function SignaturePad({ orderRef, onCancel, onSubmit }) {
  const canvasRef = useRef(null);
  const [terms, setTerms] = useState(DELIVERY_TERMS_FALLBACK);
  const [termsOpen, setTermsOpen] = useState(false);   // phone: collapsed to a few lines until tapped
  useEffect(() => {
    let live = true;
    getDeliveryTerms().then((r) => { if (live && r && r.terms) setTerms(r.terms); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const drawing = useRef(false);
  const last = useRef(null);
  const [hasInk, setHasInk] = useState(false);
  const [name, setName] = useState("");
  const [water, setWater] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Size the canvas buffer to its DISPLAYED size (× device pixel ratio) and prime
  // it white. Run AFTER layout (rAF) and on resize/rotate — the old code measured
  // once on mount before layout settled, so the first stroke could land offset
  // until the pad was reopened. setTransform (not scale) keeps it idempotent.
  //
  // preserve=true keeps whatever is already inked. The tablet keyboard fires a
  // resize the moment a driver taps a field, and re-priming there wiped a
  // signature that had already been captured. Pass false only to wipe on purpose.
  const setup = (preserve = true) => {
    const c = canvasRef.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = window.devicePixelRatio || 1;
    const w = Math.round(rect.width * ratio);
    const h = Math.round(rect.height * ratio);
    if (preserve && c.width === w && c.height === h) return;   // keyboard opened, nothing to redo
    const prev = preserve && c.width && c.height ? c.toDataURL("image/png") : null;
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, rect.width, rect.height);
    ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = "#0c1117";
    // Carry the old strokes onto the new buffer (rotation / real size change).
    if (prev) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, rect.width, rect.height);
      img.src = prev;
    }
  };

  useEffect(() => {
    const id = requestAnimationFrame(() => setup(false));
    const onResize = () => setup();
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => { cancelAnimationFrame(id); window.removeEventListener("resize", onResize); window.removeEventListener("orientationchange", onResize); };
  }, []);

  // Name + water have to be in BEFORE the pad accepts ink. Filling them after
  // signing means tapping a field, which opens the keyboard — see setup().
  const waterOk = water.trim() !== "" && !isNaN(Number(water)) && Number(water) >= 0;
  const ready = name.trim() !== "" && waterOk;

  const pos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const start = (e) => {
    e.preventDefault();
    if (!ready) {
      setErr(!name.trim()
        ? "Enter who's signing and the water added first, then sign."
        : "Enter the water added in gallons first (enter 0 if none), then sign.");
      return;
    }
    try { canvasRef.current.setPointerCapture(e.pointerId); } catch { /* older browsers */ }
    drawing.current = true;
    last.current = pos(e);
    // ink a dot so a single tap/short sign still registers
    const ctx = canvasRef.current.getContext("2d");
    ctx.fillStyle = "#0c1117";
    ctx.beginPath(); ctx.arc(last.current.x, last.current.y, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill();
    if (!hasInk) setHasInk(true);
  };
  const move = (e) => {
    if (!drawing.current) return;
    e.preventDefault();
    const ctx = canvasRef.current.getContext("2d");
    const p = pos(e);
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p;
  };
  const end = () => { drawing.current = false; };
  const clear = () => { setup(false); setHasInk(false); setErr(""); };
  const submit = () => {
    if (!name.trim()) { setErr("Enter the name of who signed."); return; }
    if (!waterOk) { setErr("Enter the water added in gallons (enter 0 if none)."); return; }
    if (!hasInk) { setErr("Please have the customer sign above."); return; }
    setBusy(true); setErr("");
    canvasRef.current.toBlob((blob) => {
      Promise.resolve(onSubmit(blob, name.trim(), water.trim())).catch((e) => { setErr(e.message || "Could not save"); setBusy(false); });
    }, "image/png");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)" }}>
      <div className="w-full max-w-lg md:max-w-4xl rounded-2xl overflow-hidden flex flex-col max-h-[96vh]" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }}>
        <div className="px-5 py-3.5 md:py-4 flex items-center justify-between shrink-0" style={{ background: ORANGE }}>
          <span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg md:text-2xl font-bold">Customer sign-off · {orderRef}</span>
          <button onClick={onCancel} disabled={busy} className="p-1 md:p-2 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        {/* Scrolls on a short landscape tablet now that the terms sit above the pad; the pad itself never scrolls. */}
        <div className="p-5 overflow-y-auto overscroll-contain" style={{ fontFamily: C.body }}>
          <div className="text-white/60 text-xs md:text-base mb-2">
            <span className="font-bold" style={{ color: ORANGE }}>Step 1</span> — fill both boxes in first. The pad won't take a signature until they're done.
          </div>
          <div className="grid grid-cols-2 gap-2 md:gap-4">
            <label className="flex flex-col gap-1">
              <span className="text-white/40 text-[10px] md:text-xs uppercase tracking-wide">Printed name <span style={{ color: ORANGE }}>*</span></span>
              <input value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} placeholder="Who signed for it" className="rounded-lg px-3 py-2.5 md:py-3.5 text-base md:text-lg outline-none" style={{ background: NAVY, color: "#fff", border: `1px solid ${name.trim() ? "rgba(255,255,255,0.15)" : ORANGE}` }} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-white/40 text-[10px] md:text-xs uppercase tracking-wide">Water added (gal) <span style={{ color: ORANGE }}>*</span></span>
              <input value={water} onChange={(e) => { setWater(e.target.value); setErr(""); }} placeholder="0 if none" inputMode="decimal" className="rounded-lg px-3 py-2.5 md:py-3.5 text-base md:text-lg outline-none" style={{ background: NAVY, color: "#fff", border: `1px solid ${waterOk ? "rgba(255,255,255,0.15)" : ORANGE}` }} />
            </label>
          </div>
          <div className="text-white/60 text-xs md:text-base mt-4 mb-1.5">
            <span className="font-bold" style={{ color: ready ? GREEN : "rgba(255,255,255,0.35)" }}>Step 2</span> — the customer reads the delivery terms, then signs below to accept the delivery and the terms.
          </div>
          <div className="rounded-xl mb-2.5 overflow-hidden" style={{ background: "#fff", border: "1px solid rgba(255,255,255,0.2)" }}>
            <div className="px-3 pt-2 text-[10px] md:text-xs font-bold uppercase tracking-wide" style={{ color: "#6b7280" }}>Terms &amp; conditions — printed on the ticket</div>
            <div onClick={() => setTermsOpen((v) => !v)} className={`px-3 pb-2 pt-1 text-[11px] md:text-[13px] leading-snug ${termsOpen ? "max-h-56 md:max-h-40 overflow-y-auto" : "max-h-16 md:max-h-40 overflow-hidden md:overflow-y-auto"}`} style={{ color: "#1f2a37", textAlign: "justify" }}>
              {terms}
            </div>
            <button type="button" onClick={() => setTermsOpen((v) => !v)} className="md:hidden w-full py-1.5 text-xs font-bold" style={{ background: "#eff1f4", color: "#1f2a37" }}>{termsOpen ? "Show less" : "Read the full terms"}</button>
          </div>
          <div className="relative">
            <canvas ref={canvasRef} className="w-full h-56 md:h-64 rounded-xl touch-none" style={{ background: "#fff", border: `2px solid ${ready ? "rgba(255,255,255,0.15)" : ORANGE}`, opacity: ready ? 1 : 0.45 }}
              onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerLeave={end} onPointerCancel={end} />
            {!ready && (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl pointer-events-none px-4 text-center">
                <span className="text-sm md:text-xl font-bold px-3 py-2 rounded-lg" style={{ background: NAVY_DEEP, color: ORANGE, border: `1px solid ${ORANGE}`, fontFamily: C.cond }}>
                  Enter the name and gallons above before signing
                </span>
              </div>
            )}
          </div>
          <div className="flex justify-end mt-1.5">
            <button onClick={clear} disabled={busy} className="text-xs md:text-base font-semibold px-2.5 py-1 md:px-4 md:py-2 rounded-lg active:scale-95 flex items-center gap-1" style={{ color: "rgba(255,255,255,0.6)", background: NAVY, border: "1px solid rgba(255,255,255,0.15)" }}><Trash2 size={12} /> Clear &amp; redo</button>
          </div>
          {err && <div className="mt-2 rounded-lg px-3 py-2 text-xs md:text-base" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}
          <button onClick={submit} disabled={busy} className="w-full mt-4 rounded-xl py-3 md:py-5 text-base md:text-2xl font-bold active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50" style={{ background: GREEN, color: NAVY_DEEP }}>
            {busy ? <><Loader2 size={16} className="animate-spin" /> Saving…</> : <><CheckCircle2 size={18} /> Confirm delivery</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// The signed Delivery Ticket: order details + water added on site + the captured
// customer signature. In-app overlay (works in the installed PWA) with a
// Print / Save-PDF option. Shown wherever an order has_signature.
// ── Sales app ──
// A salesperson's screen: every customer's orders for today and the days ahead
// (with what each will come to at the customer's price), the customer price
// list, and a New order button. No dispatch, no costs, no billing. Orders still
// requested/scheduled can be edited here; once a truck has it, call dispatch.
function SalesApp({ email, onLogout }) {
  const [orders, setOrders] = useState([]);
  const [pricing, setPricing] = useState({});     // ref -> { customer: { unit_price, total, ... } }
  const [sheet, setSheet] = useState(null);
  const [tab, setTab] = useState("today");        // today | upcoming | prices
  const [err, setErr] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(null);         // expanded order ref
  const [filter, setFilter] = useState("");
  const pricedRef = useRef("");

  const today = localToday();
  const load = async () => {
    try {
      const os = await getOrders();
      setOrders(os); setErr("");
    } catch (e) { setErr(e.message || "Could not load orders"); }
    finally { setLoaded(true); }
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    getPriceSheet().then(setSheet).catch(() => {});
    return () => { clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, []);

  const live = orders.filter((o) => !o.archived && o.status !== "complete");
  const todayOrders = live.filter((o) => orderDay(o.when, today) === "today").sort(byTimeAsc);
  const upcoming = live.filter((o) => orderDay(o.when, today) === "upcoming");
  const upcomingByDay = {};
  upcoming.forEach((o) => { (upcomingByDay[o.when] = upcomingByDay[o.when] || []).push(o); });
  const upcomingDays = Object.keys(upcomingByDay).sort();

  // Price every open order once per set of refs (not on every 15s poll).
  useEffect(() => {
    const refs = live.map((o) => o.ref).sort();
    const key = refs.join(",");
    if (!refs.length || key === pricedRef.current) return;
    pricedRef.current = key;
    getOrdersPricingBulk(refs, true).then((p) => setPricing((prev) => ({ ...prev, ...p }))).catch(() => {});
  }, [orders]);

  const f = filter.trim().toLowerCase();
  const matches = (o) => !f || [o.customer, o.site, o.ref, o.mix, o.project].some((v) => String(v || "").toLowerCase().includes(f));
  const editable = (o) => o.status === "requested" || o.status === "scheduled";
  const priceOf = (o) => pricing[o.ref]?.customer;
  const yardsOf = (list) => list.reduce((sum, o) => sum + parseYards(o.qty), 0);
  const totalOf = (list) => list.reduce((sum, o) => sum + (Number(priceOf(o)?.total) || 0), 0);

  const row = (o) => {
    const meta = STATUS_META[o.status] || STATUS_META.scheduled;
    const cp = priceOf(o);
    const isOpen = open === o.ref;
    const t12 = /^\d{2}:\d{2}/.test(o.time || "") ? new Date(`2000-01-01T${o.time.slice(0, 5)}`).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : (o.time || "");
    return (
      <div key={o.ref} className="rounded-xl mb-1.5 overflow-hidden" style={{ background: NAVY, border: `1px solid ${isOpen ? ORANGE + "88" : "rgba(255,255,255,0.08)"}` }}>
        <button onClick={() => setOpen(isOpen ? null : o.ref)} className="w-full text-left px-3 py-2.5 flex items-center gap-3">
          <div className="w-16 shrink-0">
            <div className="text-white text-sm font-bold" style={{ fontFamily: C.cond }}>{t12 || "—"}</div>
            <div className="text-[10px] font-semibold" style={{ color: ORANGE, fontFamily: C.body }}>{o.ref}</div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-white text-sm font-semibold truncate" style={{ fontFamily: C.cond }}>{o.customer}{o.project ? <span className="text-white/45 font-normal"> · {o.project}</span> : ""}</div>
            <div className="text-white/55 text-xs truncate" style={{ fontFamily: C.body }}>{o.site}</div>
            <div className="text-white/70 text-xs truncate" style={{ fontFamily: C.body }}><span className="font-bold" style={{ color: ORANGE }}>{o.qty}{/cy|yd/i.test(o.qty || "") ? "" : " CY"}</span> · {o.mix}{orderExtras(o) ? ` · ${orderExtras(o)}` : ""}</div>
          </div>
          <div className="shrink-0 text-right">
            {cp ? (
              <>
                <div className="text-white text-sm font-bold" style={{ fontFamily: C.cond }}>{money(cp.total)}</div>
                <div className="text-white/45 text-[10px]" style={{ fontFamily: C.body }}>{money(cp.unit_price)}/yd{cp.tax_exempt ? " · no tax" : ""}</div>
              </>
            ) : <div className="text-white/30 text-[10px]" style={{ fontFamily: C.body }}>pricing…</div>}
            <span className="inline-block mt-1 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full" style={{ background: meta.color + "22", color: meta.color, fontFamily: C.body }}>{meta.label}</span>
          </div>
        </button>
        {isOpen && (
          <div className="px-3 pb-3 pt-1 text-xs" style={{ borderTop: "1px solid rgba(255,255,255,0.06)", fontFamily: C.body }}>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 text-white/70">
              <div><span className="text-white/40">Date</span> · {formatOrderDate(o.when)}</div>
              <div><span className="text-white/40">Use</span> · {o.use_for || "—"}</div>
              <div><span className="text-white/40">Truck</span> · {o.truck && o.truck !== "—" ? `${o.truck}${o.driver && o.driver !== "—" ? ` / ${o.driver}` : ""}` : "not assigned yet"}</div>
              {cp && <div><span className="text-white/40">Concrete</span> · {money(cp.extended)}</div>}
              {cp && Number(cp.delivery) > 0 && <div><span className="text-white/40">Delivery</span> · {money(cp.delivery)}{cp.delivery_rate ? ` (${money(cp.delivery_rate)}/yd)` : ""}</div>}
              {cp && Number(cp.short_load) > 0 && <div><span className="text-white/40">Short load</span> · {money(cp.short_load)}</div>}
              {cp && Number(cp.admixtures) > 0 && <div><span className="text-white/40">Admixtures</span> · {money(cp.admixtures)}</div>}
              {cp && <div><span className="text-white/40">Tax</span> · {cp.tax_exempt ? "exempt" : `${money(cp.tax)} (${cp.tax_pct}%)`}</div>}
            </div>
            {o.notes && <div className="mt-1.5 text-white/60"><span className="text-white/40">Notes</span> · {o.notes}</div>}
            <div className="flex items-center gap-2 mt-2.5">
              {editable(o)
                ? <button onClick={() => setEditing(o)} className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold active:scale-95" style={{ background: ORANGE, color: NAVY_DEEP }}><Pencil size={12} /> Edit order</button>
                : <span className="text-white/40">On a truck — call dispatch at {DISPATCH_PHONE} to change it.</span>}
            </div>
          </div>
        )}
      </div>
    );
  };

  const dayHead = (label, list) => (
    <div className="flex items-center justify-between mt-3 mb-1.5">
      <span className="text-white text-base font-bold" style={{ fontFamily: C.cond }}>{label}</span>
      <span className="text-white/50 text-xs" style={{ fontFamily: C.body }}>{list.length} order{list.length === 1 ? "" : "s"} · <span className="font-bold" style={{ color: ORANGE }}>{fmtYards(yardsOf(list))} CY</span>{totalOf(list) > 0 ? ` · ${money(totalOf(list))}` : ""}</span>
    </div>
  );
  const empty = (text) => <div className="text-white/40 text-sm text-center py-6 rounded-xl" style={{ background: NAVY, fontFamily: C.body }}>{text}</div>;

  const sheetTable = (title, rows, cols) => (
    <div className="rounded-xl overflow-hidden mb-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
      <div className="px-3 py-2 text-white text-sm font-bold" style={{ fontFamily: C.cond, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>{title}</div>
      {rows.length === 0 ? <div className="px-3 py-2 text-white/35 text-xs" style={{ fontFamily: C.body }}>None listed.</div> : rows.map((r, i) => (
        <div key={i} className="px-3 py-1.5 flex items-center justify-between gap-3 text-xs" style={{ borderTop: i ? "1px solid rgba(255,255,255,0.04)" : "none", fontFamily: C.body }}>
          <span className="text-white/80 truncate">{cols[0](r)}</span>
          <span className="text-white font-bold shrink-0" style={{ fontFamily: C.cond }}>{cols[1](r)}</span>
        </div>
      ))}
    </div>
  );
  const n = (v) => Number(v) || 0;
  const prices = sheet && (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-4">
      <div>
        {sheetTable("Concrete · price per yard", sheet.mixes || [], [(m) => m.mix, (m) => `${money(m.price)}/yd`])}
        {sheetTable("Customer set prices", sheet.overrides || [], [(o) => `${o.customer}${o.mix ? ` · ${o.mix}` : " · all mixes"}`, (o) => `${money(o.price)}/yd`])}
        {sheetTable("Admixtures", sheet.admixtures || [], [(a) => a.name, (a) => `${money(a.rate)}/${a.per === "lb" ? "lb" : "yd"}`])}
      </div>
      <div>
        {sheetTable("Fees", [
          { k: `Short load (under ${n(sheet.short_load_under_yd)} yd)`, v: money(sheet.short_load_fee) },
          { k: `Back-haul (continuation load of ${n(sheet.backhaul_under_yd)} yd or less)`, v: `${money(sheet.backhaul_per_yd)}/yd` },
          { k: `Standby after ${n(sheet.standby_free_hours)} free hour${n(sheet.standby_free_hours) === 1 ? "" : "s"} on site, per truck`, v: `${money(sheet.standby_per_hour)}/hr` },
          { k: "Sales tax", v: `${n(sheet.tax_pct)}%` },
        ], [(r) => r.k, (r) => r.v])}
        {sheetTable("Delivery · per yard by road miles from the yard", sheet.delivery_brackets || [], [(b) => `Up to ${b.max_mi} mi`, (b) => `${money(b.rate)}/yd`])}
        {sheetTable("Self-haul (pickup) customers · no delivery or load fees", (sheet.self_haul_customers || []).map((c) => ({ c })), [(r) => r.c, () => ""])}
        {sheetTable("No standby charge", (sheet.standby_exempt_customers || []).map((c) => ({ c })), [(r) => r.c, () => ""])}
        {sheetTable("Tax-exempt customers", (sheet.tax_exempt_customers || []).map((c) => ({ c })), [(r) => r.c, () => ""])}
      </div>
    </div>
  );

  const tabBtn = (k, label, count) => (
    <button onClick={() => setTab(k)} className="rounded-full px-3.5 py-1.5 text-sm font-semibold active:scale-95 transition-transform" style={{ background: tab === k ? ORANGE : NAVY, color: tab === k ? NAVY_DEEP : "rgba(255,255,255,0.7)", border: `1px solid ${tab === k ? ORANGE : "rgba(255,255,255,0.12)"}`, fontFamily: C.body }}>
      {label}{count != null ? <span className="opacity-70"> ({count})</span> : ""}
    </button>
  );

  return (
    <FinanceContext.Provider value={false}>
      <div className="w-full flex justify-center overflow-hidden" style={{ height: "100dvh", background: "#0c1117" }}>
        <style>{FONT}</style>
        <div className="w-full max-w-5xl h-full flex flex-col overflow-hidden" style={{ background: NAVY_DEEP, fontFamily: C.body }}>
          <div className="px-4 sm:px-6 pb-2.5 shrink-0" style={{ background: ORANGE, paddingTop: "calc(env(safe-area-inset-top) + 0.625rem)" }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Roo size={34} />
                <div className="leading-none">
                  <div style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-xl font-bold tracking-tight">AUSSIEBLOCK</div>
                  <div style={{ color: NAVY_DEEP, fontFamily: C.body }} className="text-[11px] font-semibold opacity-70 -mt-0.5">Sales · {email}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <LivePill live={!err} />
                <button onClick={onLogout} title="Log out" className="p-1.5 rounded-full active:scale-90 transition-transform" style={{ background: NAVY_DEEP }}><LogOut size={14} color={ORANGE} /></button>
              </div>
            </div>
          </div>

          {/* The lists and the price sheet scroll inside this pane; header and tabs stay put. */}
          <div className="px-4 sm:px-6 py-3 flex-1 min-h-0 overflow-y-auto" style={{ WebkitOverflowScrolling: "touch", paddingBottom: "calc(env(safe-area-inset-bottom) + 1.5rem)" }}>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              {tabBtn("today", "Today", todayOrders.length)}
              {tabBtn("upcoming", "Upcoming", upcoming.length)}
              {tabBtn("prices", "Prices")}
              <div className="flex-1" />
              {tab !== "prices" && (
                <div className="flex items-center gap-2 rounded-lg px-3 py-1.5" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)" }}>
                  <Search size={14} className="text-white/40" />
                  <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Customer, site, job…" className="bg-transparent outline-none text-sm text-white w-36 sm:w-48 placeholder:text-white/30" />
                </div>
              )}
              <button onClick={() => setShowNew(true)} className="flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-bold active:scale-95 transition-transform" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}><CalendarPlus size={15} /> New order</button>
            </div>
            {err && <div className="rounded-lg px-3 py-2 mb-3 text-xs" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}

            {tab === "today" && (loaded ? (
              todayOrders.filter(matches).length === 0 ? empty(f ? "No orders match." : "Nothing scheduled for today.") : (
                <>{dayHead(formatOrderDateLong(today), todayOrders.filter(matches))}{todayOrders.filter(matches).map(row)}</>
              )
            ) : empty("Loading orders…"))}

            {tab === "upcoming" && (loaded ? (
              upcoming.filter(matches).length === 0 ? empty(f ? "No orders match." : "Nothing scheduled ahead yet.") : (
                upcomingDays.map((d) => {
                  const list = upcomingByDay[d].filter(matches).sort(byTimeAsc);
                  return list.length ? <Fragment key={d}>{dayHead(formatOrderDateLong(d), list)}{list.map(row)}</Fragment> : null;
                })
              )
            ) : empty("Loading orders…"))}

            {tab === "prices" && (sheet ? (
              <>
                <div className="text-white/45 text-xs mb-3" style={{ fontFamily: C.body }}>Current customer price list. Read-only — the office updates it from the dispatch board.</div>
                {prices}
              </>
            ) : empty("Loading prices…"))}
          </div>
        </div>

        {showNew && <NewOrderModal trucks={[]} simple onClose={() => setShowNew(false)} onCreated={(o) => { setShowNew(false); setOrders((os) => [o, ...os.filter((x) => x.ref !== o.ref)]); setTab(orderDay(o.when, today)); setOpen(o.ref); }} />}
        {editing && <EditOrderModal order={editing} onClose={() => setEditing(null)} onSaved={(o) => { setEditing(null); setOrders((os) => os.map((x) => (x.ref === o.ref ? o : x))); pricedRef.current = ""; }} />}
      </div>
    </FinanceContext.Provider>
  );
}

function DeliveryTicketModal({ order, onClose }) {
  const [sig, setSig] = useState(null);
  const [sigErr, setSigErr] = useState(false);   // fetch failed / image missing
  const [tries, setTries] = useState(0);          // bump to retry the fetch
  useEffect(() => {
    if (!order.has_signature) return;
    let live = true;
    setSigErr(false);
    // getSignatureDataUrl resolves null on any non-OK response (missing file,
    // cold-start 502, transient network). Without surfacing that, the modal would
    // spin on "Loading…" forever — so mark it an error and offer a retry.
    getSignatureDataUrl(order.ref)
      .then((d) => { if (!live) return; if (d) setSig(d); else setSigErr(true); })
      .catch(() => { if (live) setSigErr(true); });
    return () => { live = false; };
  }, [order.ref, order.has_signature, tries]);

  const signedAt = fmtDateTime(order.signed_at);
  const Row = ({ label, val }) => (val ? (
    <div className="flex justify-between gap-3 py-1.5" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
      <span className="text-white/45 text-xs uppercase tracking-wide" style={{ fontFamily: C.body }}>{label}</span>
      <span className="text-white/90 text-sm text-right" style={{ fontFamily: C.body }}>{val}</span>
    </div>
  ) : null);

  const printTicket = () => {
    const w = window.open("", "_blank");
    if (!w) return;
    const r = (l, v) => v ? `<tr><td style="color:#667;padding:4px 0;text-transform:uppercase;font-size:11px">${l}</td><td style="text-align:right;padding:4px 0">${v}</td></tr>` : "";
    w.document.write(`<html><head><title>Delivery Ticket ${order.ref}</title></head>
      <body style="font-family:Arial,sans-serif;max-width:620px;margin:24px auto;color:#111">
      <h2 style="margin:0">AUSSIEBLOCK — Delivery Ticket</h2>
      <div style="color:#667;margin-bottom:12px">${order.ref}</div>
      <table style="width:100%;border-collapse:collapse;border-top:2px solid #111">
        ${r("Customer", order.customer)}${r("Job site", order.site)}${r("Project", order.project)}
        ${r("Mix", order.mix)}${r("Quantity", (order.qty || "") + " yd")}${r("Slump", order.slump)}
        ${r("Admixtures", order.admixtures)}${r("For", order.use_for)}
        ${r("Driver", order.driver)}${r("Truck", order.truck)}
        ${r("Water added on site", order.water_added ? order.water_added + " gal" : "")}
        ${r("Drum revolutions", order.mixer_total_revs != null ? Number(order.mixer_total_revs).toLocaleString() : "")}
        ${r("Date / time", [order.when, order.time].filter(Boolean).join(" "))}
        ${r("Signed by", order.signed_by)}${r("Signed at", signedAt)}
      </table>
      ${sig ? `<div style="margin-top:16px"><div style="color:#667;font-size:11px;text-transform:uppercase">Customer signature</div><img src="${sig}" style="max-width:320px;border:1px solid #ccc;border-radius:6px;margin-top:4px"/></div>` : ""}
      <script>window.onload=function(){window.print()}</script>
      </body></html>`);
    w.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)" }} onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl overflow-hidden max-h-[92vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }} onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-3.5 flex items-center justify-between" style={{ background: ORANGE }}>
          <span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Delivery ticket · {order.ref}</span>
          <button onClick={onClose} className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
        </div>
        <div className="p-5 overflow-y-auto" style={{ fontFamily: C.body }}>
          <Row label="Customer" val={order.customer} />
          <Row label="Job site" val={order.site} />
          <Row label="Project" val={order.project} />
          <Row label="Mix" val={order.mix} />
          <Row label="Quantity" val={order.qty ? `${order.qty} yd` : ""} />
          <Row label="Slump" val={order.slump} />
          <Row label="Admixtures" val={order.admixtures} />
          <Row label="Driver" val={order.driver} />
          <Row label="Truck" val={order.truck} />
          <Row label="Water added on site" val={order.water_added ? `${order.water_added} gal` : "—"} />
          <Row label="Drum revolutions" val={order.mixer_total_revs != null ? Number(order.mixer_total_revs).toLocaleString() : ""} />
          <Row label="Signed by" val={order.signed_by} />
          <Row label="Signed at" val={signedAt} />
          <div className="mt-3">
            <div className="text-white/45 text-xs uppercase tracking-wide mb-1">Customer signature</div>
            {order.has_signature ? (
              sig ? <img src={sig} alt="signature" className="w-full rounded-lg" style={{ background: "#fff", border: "1px solid rgba(255,255,255,0.15)" }} />
                  : sigErr ? (
                    <div className="text-xs py-3 flex items-center justify-between gap-2" style={{ color: "#ff8a85" }}>
                      <span>Couldn't load the signature image.</span>
                      <button onClick={() => setTries((t) => t + 1)} className="font-semibold px-2.5 py-1 rounded-lg active:scale-95 flex items-center gap-1" style={{ color: "#fff", background: NAVY, border: "1px solid rgba(255,255,255,0.18)" }}><RefreshCw size={12} /> Retry</button>
                    </div>
                  ) : <div className="text-white/40 text-xs py-3 flex items-center gap-2"><Loader2 size={13} className="animate-spin" /> Loading signature…</div>
            ) : <div className="text-white/40 text-xs py-3">Not signed yet.</div>}
          </div>
          <button onClick={printTicket} className="w-full mt-4 rounded-xl py-2.5 text-sm font-semibold active:scale-95 flex items-center justify-center gap-2" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.18)" }}>
            <Printer size={15} /> Print / Save PDF
          </button>
        </div>
      </div>
    </div>
  );
}

// The DRIVER tablet app: today's deliveries assigned to this driver. Tap one to
// see details, open the batch ticket, and capture the customer's signature
// (which marks the delivery complete). No board, no billing.
// Staff: daily bonus tracking. Which days hit the tiers, who earns it (the drivers
// on that day's loads plus the plant operators — editable per day), and whether
// it's been paid. Totals per person for payroll and a CSV export.
function BonusModal({ onClose }) {
  const today = localToday();
  const monthStart = today.slice(0, 8) + "01";
  const weekStart = (() => { const d = new Date(today + "T12:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
  const [range, setRange] = useState({ from: "", to: "" });   // "" from = since the program started
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);        // date being edited
  const [addName, setAddName] = useState("");
  const [payForm, setPayForm] = useState({ paid_on: today, through: "", notes: "" });   // "we paid on X, through Y"
  const [showPayouts, setShowPayouts] = useState(false);
  const [exclName, setExclName] = useState("");   // "never gets the bonus" — add a name
  const [exclCust, setExclCust] = useState("");   // "yards that don't count" — add a customer
  const load = async () => {
    try { setData(await getIncentiveHistory(range)); setErr(""); } catch (e) { setErr(e.message || "Couldn't load"); }
  };
  useEffect(() => {
    let live = true;
    getIncentiveHistory({ from: range.from, to: range.to })
      .then((r) => { if (live) { setData(r); setErr(""); } })
      .catch((e) => { if (live) setErr(e.message || "Couldn't load"); });
    return () => { live = false; };
  }, [range.from, range.to]);
  const save = async (day, body) => {
    setBusy(true); setErr("");
    try { await setIncentiveDay(day, body); await load(); } catch (e) { setErr(e.message || "Couldn't save"); }
    finally { setBusy(false); }
  };
  const recordPayout = async () => {
    if (!payForm.through) { setErr("Pick the last day this payment covers."); return; }
    setBusy(true); setErr("");
    try { await recordIncentivePayout(payForm); setPayForm({ paid_on: today, through: "", notes: "" }); await load(); }
    catch (e) { setErr(e.message || "Couldn't record the payout"); }
    finally { setBusy(false); }
  };
  const exclude = async (name, kind = "person") => {
    const n = (name || "").trim();
    if (!n) return;
    setBusy(true); setErr("");
    try { await addIncentiveExclusion(n, kind === "customer" ? "their crew hauls it" : "hauler driver", kind); setExclName(""); setExclCust(""); await load(); } catch (e) { setErr(e.message || "Couldn't add"); }
    finally { setBusy(false); }
  };
  const unexclude = async (name) => {
    setBusy(true); setErr("");
    try { await removeIncentiveExclusion(name); await load(); } catch (e) { setErr(e.message || "Couldn't remove"); }
    finally { setBusy(false); }
  };
  const undoPayout = async (po) => {
    if (!window.confirm(`Undo the payout of ${money(po.amount)} made ${formatOrderDate(po.paid_on)} (covering ${formatOrderDate(po.from_day)} – ${formatOrderDate(po.through)})?\n\nThose days go back to unpaid.`)) return;
    setBusy(true); setErr("");
    try { await undoIncentivePayout(po.id); await load(); } catch (e) { setErr(e.message || "Couldn't undo"); }
    finally { setBusy(false); }
  };
  // Owed since the last payout: every unpaid bonus day after paid_through, across the loaded range.
  const owedDays = data ? data.days.filter((d) => d.bonus > 0 && !d.paid) : [];
  const owedSince = owedDays.length ? owedDays[owedDays.length - 1].date : null;
  const chip = (on) => ({ background: on ? ORANGE : NAVY, color: on ? NAVY_DEEP : "rgba(255,255,255,0.7)", border: `1px solid ${on ? ORANGE : "rgba(255,255,255,0.15)"}`, fontFamily: C.body });
  const isRange = (f, t) => range.from === f && range.to === t;
  const T = data?.totals;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={onClose}>
      <div className="w-full max-w-3xl rounded-2xl overflow-hidden max-h-[94vh] flex flex-col" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.1)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5 shrink-0" style={{ background: ORANGE }}>
          <div className="flex items-center gap-2"><Trophy size={18} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Daily bonus</span><span className="hidden sm:inline text-sm font-semibold opacity-70" style={{ color: NAVY_DEEP, fontFamily: C.body }}>· who earned it, and what's owed</span></div>
          <div className="flex items-center gap-2">
            <button onClick={() => downloadIncentiveCsv(range).catch((e) => setErr(e.message))} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold active:scale-95" style={{ background: NAVY_DEEP, color: ORANGE }}><Download size={13} /> CSV</button>
            <button onClick={onClose} title="Close" className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
          </div>
        </div>
        <div className="p-4 overflow-y-auto" style={{ fontFamily: C.body }}>
          <div className="flex flex-wrap items-center gap-1.5 mb-3">
            {[["Since start", "", ""], ["This week", weekStart, today], ["This month", monthStart, today]].map(([lab, f, t]) => (
              <button key={lab} onClick={() => setRange({ from: f, to: t })} className="rounded-full px-3 py-1 text-xs font-bold active:scale-95" style={chip(isRange(f, t))}>{lab}</button>
            ))}
            <input type="date" value={range.from || (data?.from ?? "")} onChange={(e) => setRange({ ...range, from: e.target.value })} className="rounded-md px-2 py-1 text-xs outline-none" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", width: "auto" }} />
            <span className="text-white/40 text-xs">to</span>
            <input type="date" value={range.to || (data?.to ?? "")} onChange={(e) => setRange({ ...range, to: e.target.value })} className="rounded-md px-2 py-1 text-xs outline-none" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", width: "auto" }} />
          </div>
          {err && <div className="rounded-lg px-3 py-2 mb-3 text-xs" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}
          {!data ? <div className="text-white/40 text-sm py-6 text-center flex items-center justify-center gap-2"><Loader2 size={15} className="animate-spin" /> Loading…</div> : (
            <>
              {/* Paid-through status + record a payout */}
              <div className="rounded-xl p-3 mb-3" style={{ background: NAVY, border: `1px solid ${T.unpaid > 0 ? "rgba(255,183,77,0.45)" : GREEN + "55"}` }}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="text-sm">
                    {data.paid_through
                      ? <span className="text-white"><span className="font-bold" style={{ fontFamily: C.cond }}>Paid through {formatOrderDate(data.paid_through)}</span><span className="text-white/50"> · last paid {formatOrderDate(data.last_payout.paid_on)} ({money(data.last_payout.amount)}, {data.last_payout.days} day{data.last_payout.days === 1 ? "" : "s"})</span></span>
                      : <span className="text-white/70">No payout recorded yet.</span>}
                    {T.unpaid > 0
                      ? <div className="text-xs mt-0.5" style={{ color: "#ffb74d" }}>Owed{owedSince ? ` since ${formatOrderDate(owedSince)}` : ""}: {money(T.unpaid)} across {owedDays.length} bonus day{owedDays.length === 1 ? "" : "s"}</div>
                      : <div className="text-xs mt-0.5" style={{ color: GREEN }}>Nothing owed in this range.</div>}
                  </div>
                  {data.payouts.length > 0 && <button onClick={() => setShowPayouts((v) => !v)} className="text-xs font-semibold rounded-lg px-2.5 py-1 active:scale-95" style={{ background: "rgba(255,255,255,0.08)", color: "#cfe0ff" }}>{showPayouts ? "Hide" : "Show"} payouts ({data.payouts.length})</button>}
                </div>
                {showPayouts && (
                  <div className="mb-2">
                    {data.payouts.map((po, i) => (
                      <div key={po.id} className="flex items-center justify-between gap-2 py-1 text-xs" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                        <span className="text-white/80">Paid <span className="text-white font-semibold">{formatOrderDate(po.paid_on)}</span> · covers {formatOrderDate(po.from_day)} – {formatOrderDate(po.through)} · {po.days} day{po.days === 1 ? "" : "s"}{po.notes ? ` · ${po.notes}` : ""}</span>
                        <span className="flex items-center gap-2 shrink-0"><span className="font-bold" style={{ color: GREEN, fontFamily: C.cond }}>{money(po.amount)}</span>{i === 0 && <button disabled={busy} onClick={() => undoPayout(po)} className="text-[11px] underline" style={{ color: "#ff8a85" }}>undo</button>}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="text-white/50 text-[11px] uppercase tracking-wide mb-1">Record a payout</div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="text-xs text-white/60">Paid on<br /><input type="date" value={payForm.paid_on} onChange={(e) => setPayForm({ ...payForm, paid_on: e.target.value })} className="rounded-md px-2 py-1.5 text-sm outline-none mt-0.5" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", width: "auto" }} /></label>
                  <label className="text-xs text-white/60">Covers through<br /><input type="date" value={payForm.through} min={data.paid_through || data.start} max={today} onChange={(e) => setPayForm({ ...payForm, through: e.target.value })} className="rounded-md px-2 py-1.5 text-sm outline-none mt-0.5" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", width: "auto" }} /></label>
                  <input value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} placeholder="Note (check #, pay period…)" className="flex-1 min-w-[10rem] rounded-md px-2 py-1.5 text-sm text-white outline-none placeholder:text-white/30" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)" }} />
                  <button disabled={busy || !payForm.through || !payForm.paid_on} onClick={recordPayout} className="rounded-lg px-3 py-1.5 text-sm font-bold active:scale-95 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>{busy ? <Loader2 size={14} className="animate-spin" /> : "Record payout"}</button>
                </div>
                <div className="text-white/35 text-[11px] mt-1">Marks every bonus day{data.paid_through ? ` after ${formatOrderDate(data.paid_through)}` : " since the program started"} through the date you pick as paid on that day.</div>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-3">
                {[["Bonus days", String(T.bonus_days), `of ${data.days.length} working day${data.days.length === 1 ? "" : "s"}`],
                  ["Total bonus", money(T.payable), "everyone, this range"],
                  ["Still to pay", money(T.unpaid), T.unpaid > 0 ? "tick a day once it's paid" : "all paid up"]].map(([k, v, sub]) => (
                  <div key={k} className="rounded-xl p-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                    <div className="text-white/50 text-[10px] uppercase tracking-wide">{k}</div>
                    <div className="text-white text-xl font-bold leading-tight" style={{ fontFamily: C.cond, color: k === "Still to pay" && T.unpaid > 0 ? "#ffb74d" : "#fff" }}>{v}</div>
                    <div className="text-white/35 text-[10px]">{sub}</div>
                  </div>
                ))}
              </div>

              {data.people.length > 0 && (
                <div className="rounded-xl p-3 mb-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                  <div className="text-white text-sm font-semibold mb-1.5" style={{ fontFamily: C.cond }}>By person</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
                    {data.people.map((p) => (
                      <div key={p.name} className="flex items-center justify-between py-1 text-sm" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                        <span className="text-white/85 truncate">{p.name} <span className="text-white/35 text-xs">· {p.days} day{p.days === 1 ? "" : "s"}</span></span>
                        <span className="font-bold whitespace-nowrap" style={{ color: GREEN, fontFamily: C.cond }}>{money(p.bonus)}{p.unpaid > 0 && p.unpaid !== p.bonus && <span className="text-white/40 text-xs font-normal"> · {money(p.unpaid)} owed</span>}{p.unpaid > 0 && p.unpaid === p.bonus && <span className="text-[10px] font-normal ml-1" style={{ color: "#ffb74d" }}>owed</span>}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl p-3 mb-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="text-white text-sm font-semibold" style={{ fontFamily: C.cond }}>Never gets the bonus</div>
                  <div className="text-white/35 text-[11px]">hauler drivers on our loads</div>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {(data.exclusions || []).map((n) => (
                    <span key={n} className="flex items-center gap-1 rounded-full pl-2.5 pr-1 py-0.5 text-xs text-white" style={{ background: "rgba(255,138,133,0.12)", border: "1px solid rgba(255,138,133,0.35)" }}>
                      {n}<button disabled={busy} onClick={() => unexclude(n)} title="Let them earn it again" className="p-0.5 rounded-full active:scale-90"><X size={12} color="#ff8a85" /></button>
                    </span>
                  ))}
                  {(data.exclusions || []).length === 0 && <span className="text-white/35 text-xs">nobody</span>}
                </div>
                <div className="flex gap-1.5">
                  <input value={exclName} onChange={(e) => setExclName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") exclude(exclName); }} placeholder="Add a name (as it appears on the loads)" className="flex-1 rounded-lg px-3 py-1.5 text-sm text-white outline-none placeholder:text-white/30" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)" }} />
                  <button disabled={busy || !exclName.trim()} onClick={() => exclude(exclName)} className="rounded-lg px-3 text-xs font-bold active:scale-95 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>Add</button>
                </div>
                <div className="text-white/35 text-[11px] mt-1">Taken off every day's automatic list, past and future. A day you've edited by hand keeps its own list.</div>
              </div>

              <div className="rounded-xl p-3 mb-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="text-white text-sm font-semibold" style={{ fontFamily: C.cond }}>Yards that don't count</div>
                  <div className="text-white/35 text-[11px]">customers whose crew hauls it</div>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {(data.pickup_customers || []).map((n) => (
                    <span key={"pickup:" + n} title="Self-pickup customer on the Price sheet — their own trucks haul it" className="flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs text-white" style={{ background: "rgba(255,138,133,0.12)", border: "1px solid rgba(255,138,133,0.35)" }}>
                      {n} <span className="text-white/40">· pickup</span>
                    </span>
                  ))}
                  {(data.excluded_customers || []).filter((n) => !(data.pickup_customers || []).some((p) => p.replace(/[^a-z0-9]/gi, "").toLowerCase() === n.replace(/[^a-z0-9]/gi, "").toLowerCase())).map((n) => (
                    <span key={n} className="flex items-center gap-1 rounded-full pl-2.5 pr-1 py-0.5 text-xs text-white" style={{ background: "rgba(255,138,133,0.12)", border: "1px solid rgba(255,138,133,0.35)" }}>
                      {n}<button disabled={busy} onClick={() => unexclude(n)} title="Count their yards again" className="p-0.5 rounded-full active:scale-90"><X size={12} color="#ff8a85" /></button>
                    </span>
                  ))}
                  {(data.excluded_customers || []).length === 0 && (data.pickup_customers || []).length === 0 && <span className="text-white/35 text-xs">none — every customer's yards count</span>}
                </div>
                <div className="flex gap-1.5">
                  <input value={exclCust} onChange={(e) => setExclCust(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") exclude(exclCust, "customer"); }} placeholder="Add a customer (as named on their orders)" className="flex-1 rounded-lg px-3 py-1.5 text-sm text-white outline-none placeholder:text-white/30" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)" }} />
                  <button disabled={busy || !exclCust.trim()} onClick={() => exclude(exclCust, "customer")} className="rounded-lg px-3 text-xs font-bold active:scale-95 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>Add</button>
                </div>
                <div className="text-white/35 text-[11px] mt-1">Self-pickups (customers marked as pickup on the Price sheet, like P&L) and anyone added here are left out of the day's yards and the people on it, past and future. The board's "Poured today" still shows everything.</div>
              </div>

              <div className="text-white/50 text-xs uppercase tracking-wide mb-1.5">By day — tap a day to change who gets it</div>
              {data.days.length === 0 ? <div className="text-white/40 text-sm py-4 text-center rounded-xl" style={{ background: NAVY }}>No pours in this range.</div> : data.days.map((d) => {
                const hit = d.bonus > 0;
                const editing = open === d.date;
                return (
                  <div key={d.date} className="rounded-xl mb-1.5 overflow-hidden" style={{ background: NAVY, border: `1px solid ${hit ? (d.paid ? GREEN + "55" : "rgba(255,183,77,0.45)") : "rgba(255,255,255,0.06)"}`, opacity: d.active === false ? 0.5 : 1 }}>
                    <div className="flex items-center gap-2 px-3 py-2">
                      <button onClick={() => { setOpen(editing ? null : d.date); setAddName(""); }} className="flex-1 min-w-0 text-left">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-white text-sm font-semibold" style={{ fontFamily: C.cond }}>{formatOrderDate(d.date)}</span>
                          <span className="text-white/55 text-xs">{fmtYards(d.yards)} CY{d.excluded_yards > 0 ? <span className="text-white/35"> (+{fmtYards(d.excluded_yards)} to P&L, not counted)</span> : ""}</span>
                          {hit ? <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: GREEN + "22", color: GREEN }}>{fmtYards(d.tier)} CY hit · {money(d.bonus)} each</span>
                               : <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.4)" }}>{d.active === false ? "before program" : "no bonus"}</span>}
                          {d.overridden && <span className="text-[10px] text-white/40">edited</span>}
                        </div>
                        <div className="text-white/50 text-xs truncate mt-0.5">{d.people.length ? d.people.join(", ") : "nobody on the loads — tap to add"}{hit ? ` · ${money(d.total)} total` : ""}{d.notes ? ` · ${d.notes}` : ""}</div>
                      </button>
                      {hit && (
                        <label className="flex items-center gap-1.5 text-xs shrink-0 cursor-pointer" style={{ color: d.paid ? GREEN : "#ffb74d" }}>
                          <input type="checkbox" checked={d.paid} disabled={busy} onChange={(e) => save(d.date, { paid: e.target.checked })} /> {d.paid ? (d.paid_on ? `Paid ${formatOrderDate(d.paid_on)}` : "Paid") : "Unpaid"}
                        </label>
                      )}
                    </div>
                    {editing && (
                      <div className="px-3 pb-3 pt-1" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                        <div className="text-white/45 text-[11px] mb-1.5">Automatic list: the drivers on this day's loads plus the plant operators. Remove anyone who shouldn't get it, or add a name that was missed.</div>
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {d.people.map((n) => (
                            <span key={n} className="flex items-center gap-1 rounded-full pl-2.5 pr-1 py-0.5 text-xs text-white" style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)" }}>
                              {n}<button disabled={busy} onClick={() => save(d.date, { people: d.people.filter((x) => x !== n) })} title="Remove" className="p-0.5 rounded-full active:scale-90"><X size={12} color="#ff8a85" /></button>
                            </span>
                          ))}
                          {d.people.length === 0 && <span className="text-white/35 text-xs">nobody</span>}
                        </div>
                        <div className="flex gap-1.5">
                          <input value={addName} onChange={(e) => setAddName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && addName.trim()) { save(d.date, { people: [...d.people, addName.trim()] }); setAddName(""); } }} placeholder="Add a name" className="flex-1 rounded-lg px-3 py-1.5 text-sm text-white outline-none placeholder:text-white/30" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.15)" }} />
                          <button disabled={busy || !addName.trim()} onClick={() => { save(d.date, { people: [...d.people, addName.trim()] }); setAddName(""); }} className="rounded-lg px-3 text-xs font-bold active:scale-95 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>Add</button>
                          {d.overridden && <button disabled={busy} onClick={() => save(d.date, { reset_people: true })} className="rounded-lg px-3 text-xs font-semibold active:scale-95" style={{ background: "rgba(255,255,255,0.08)", color: "#cfe0ff" }}>Back to automatic</button>}
                        </div>
                        <input defaultValue={d.notes} onBlur={(e) => { if (e.target.value !== d.notes) save(d.date, { notes: e.target.value }); }} placeholder="Note (e.g. paid on the 30th check)" className="w-full mt-2 rounded-lg px-3 py-1.5 text-xs text-white outline-none placeholder:text-white/30" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }} />
                      </div>
                    )}
                  </div>
                );
              })}
              <p className="text-white/35 text-[11px] mt-2 leading-snug">A day counts when the yards poured reach a tier ({data.tiers.map((t) => `${fmtYards(t.yards)} CY = ${money(t.bonus)}`).join(", ")}); everyone on the list gets that amount. Program started {formatOrderDate(data.start)}.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Daily yardage bonus — the same bar for the drivers and the batch plant operator
// (dispatch board). Yards poured today against the tiers ($25 at 100 CY, $50 at
// 150 CY by default), with the % of the way to the next one. Refreshes every
// minute; `compact` is the small card on the driver tablet, `slim` the single
// unboxed line on the dispatch board.
function DailyGoal({ compact = false, slim = false, chip = false, refreshKey = 0, onYards }) {
  const [g, setG] = useState(null);
  const onYardsRef = useRef(onYards);
  useEffect(() => { onYardsRef.current = onYards; });
  useEffect(() => {
    let live = true;
    const load = () => getIncentive().then((r) => { if (live) { setG(r); onYardsRef.current && onYardsRef.current(r.yards_all != null ? r.yards_all : r.yards); } }).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => { live = false; clearInterval(t); };
  }, [refreshKey]);
  if (!g || !g.tiers || g.tiers.length === 0) return null;
  const top = g.tiers[g.tiers.length - 1].yards;
  const pct = Math.min(100, (g.yards / top) * 100);
  // History starts the day the program did — days before it aren't shown at all.
  const week = (g.week || []).filter((d) => d.active !== false);
  const gold = "#ffc857";
  const barColor = g.maxed ? GREEN : g.earned > 0 ? gold : ORANGE;
  const headline = g.active === false
    ? `Program starts ${g.start ? formatOrderDate(g.start) : "soon"}`
    : g.maxed
    ? `$${g.tiers[g.tiers.length - 1].bonus} bonus earned — top tier!`
    : g.next
      ? `${g.next.pct}% of the way to $${g.next.bonus}${g.earned > 0 ? ` · $${g.earned} already earned` : ""}`
      : "";
  const notCounted = g.excluded_yards > 0 ? ` (+${fmtYards(g.excluded_yards)} CY to ${(g.excluded_customers || [])[0] || "an excluded customer"}, not counted)` : "";
  const sub = (g.maxed ? `${fmtYards(g.yards)} CY poured today` : g.next ? `${fmtYards(g.yards)} CY poured · ${fmtYards(g.next.remaining)} more to ${fmtYards(g.next.yards)}` : "") + notCounted;
  const Bar = (
    <div className="relative w-full rounded-full overflow-visible" style={{ height: slim ? 6 : compact ? 8 : 12, background: "rgba(255,255,255,0.10)" }}>
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: barColor }} />
      {g.tiers.map((t) => (
        <div key={t.yards} className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2" style={{ left: `${Math.min(100, (t.yards / top) * 100)}%` }}>
          <div className="rounded-full" style={{ width: slim || compact ? 10 : 14, height: slim || compact ? 10 : 14, background: t.hit ? GREEN : NAVY_DEEP, border: `2px solid ${t.hit ? GREEN : "rgba(255,255,255,0.45)"}` }} />
        </div>
      ))}
    </div>
  );
  if (chip) {
    return (
      <span className="flex items-center gap-1.5 text-sm font-bold whitespace-nowrap" style={{ color: barColor, fontFamily: C.body }} title={`Daily bonus: ${headline}. ${sub}`}>
        <Trophy size={15} color={barColor} className="shrink-0" />{g.active === false ? headline : g.maxed || !g.next ? `$${g.earned} earned` : `${g.next.pct}% to $${g.next.bonus}`}
      </span>
    );
  }
  if (slim) {
    const short = g.active === false
      ? headline
      : [g.earned > 0 ? `$${g.earned} earned` : "", !g.maxed && g.next ? `${g.next.pct}% to $${g.next.bonus}` : ""].filter(Boolean).join(" · ");
    return (
      <div className="flex items-center gap-2 px-1 min-w-0 text-xs leading-none" style={{ fontFamily: C.body }} title={`Daily bonus: ${headline}. ${sub}`}>
        <Trophy size={14} color={barColor} className="shrink-0" />
        <span className="font-bold whitespace-nowrap shrink-0" style={{ color: barColor }}><span className="hidden sm:inline text-white/55 font-semibold">Daily bonus </span>{short}</span>
        <div className="flex-1 min-w-0 px-1">{Bar}</div>
        <span className="text-white/55 whitespace-nowrap shrink-0">{fmtYards(g.yards)}{g.next ? ` / ${fmtYards(g.next.yards)}` : ""} CY</span>
      </div>
    );
  }
  if (compact) {
    return (
      <div className="rounded-xl px-3 py-2 flex items-center gap-3 min-w-0" style={{ background: NAVY, border: `1px solid ${barColor}55` }} title="Daily yardage bonus — drivers and the batch plant operator">
        <Trophy size={16} color={barColor} className="shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
            <span className="text-white font-semibold truncate" style={{ fontFamily: C.cond }}>Daily bonus · {headline}</span>
            <span className="text-white/50 whitespace-nowrap">{fmtYards(g.yards)} CY{g.next ? ` / ${fmtYards(g.next.yards)}` : ""}</span>
          </div>
          {Bar}
        </div>
        <div className="hidden sm:flex items-center gap-2 shrink-0 text-[11px]">
          {g.tiers.map((t) => <span key={t.yards} className="rounded-full px-2 py-0.5 font-bold" style={{ background: t.hit ? GREEN + "22" : "rgba(255,255,255,0.06)", color: t.hit ? GREEN : "rgba(255,255,255,0.5)", border: `1px solid ${t.hit ? GREEN + "66" : "rgba(255,255,255,0.12)"}` }}>{fmtYards(t.yards)} CY = ${t.bonus}</span>)}
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-xl p-3.5 mb-3" style={{ background: NAVY, border: `1px solid ${barColor}66` }}>
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2 text-white text-sm font-bold" style={{ fontFamily: C.cond }}><Trophy size={16} color={barColor} /> Daily bonus</div>
        <div className="text-lg font-bold leading-none" style={{ color: barColor, fontFamily: C.cond }}>{g.maxed || g.next == null ? `$${g.earned}` : `${g.next.pct}%`}</div>
      </div>
      <div className="text-white text-sm font-semibold mb-0.5">{headline}</div>
      <div className="text-white/50 text-xs mb-2.5">{sub}</div>
      {Bar}
      <div className="flex justify-between mt-1.5 text-[11px]">
        <span className="text-white/40">0</span>
        {g.tiers.map((t) => <span key={t.yards} className="font-bold" style={{ color: t.hit ? GREEN : "rgba(255,255,255,0.6)" }}>{fmtYards(t.yards)} CY = ${t.bonus}{t.hit ? " ✓" : ""}</span>)}
      </div>
      {week.length > 0 && (
        <div className="flex items-end gap-1 mt-3 pt-2.5" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
          {week.map((d) => {
            const h = Math.max(3, Math.min(28, (d.yards / top) * 28));
            const dt = new Date(d.date + "T12:00:00");
            return (
              <div key={d.date} className="flex flex-col items-center gap-0.5" style={{ width: `${100 / 7}%` }} title={`${d.date}: ${fmtYards(d.yards)} CY${d.earned ? ` · $${d.earned}` : ""}`}>
                <span className="text-[10px] font-bold" style={{ color: d.earned ? GREEN : "rgba(255,255,255,0.3)" }}>{d.earned ? `$${d.earned}` : ""}</span>
                <div className="w-full rounded-sm" style={{ height: h, background: d.earned ? GREEN : d.date === g.date ? barColor : "rgba(255,255,255,0.18)" }} />
                <span className="text-[10px] text-white/40">{dt.toLocaleDateString(undefined, { weekday: "narrow" })}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function DriverApp({ driver, onLogout }) {
  const [data, setData] = useState(null);
  const [trucks, setTrucks] = useState([]);   // for the driver's live concrete-temp box
  const [err, setErr] = useState("");
  const [activeRef, setActiveRef] = useState(null);
  const [signSeq, setSignSeq] = useState(null);   // null=closed, "order"=order-level, or a load seq number
  const [showTicket, setShowTicket] = useState(false);
  const [ticketBusy, setTicketBusy] = useState(false);
  const [ticketPages, setTicketPages] = useState(null);   // in-app ticket viewer (PNG page data URLs)
  const [notesDraft, setNotesDraft] = useState("");        // driver's editable on-site notes
  const [notesBusy, setNotesBusy] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);
  // Dispatch chat
  const [showMsgs, setShowMsgs] = useState(false);
  const [driverMsgs, setDriverMsgs] = useState([]);
  const [msgDraft, setMsgDraft] = useState("");
  const [msgBusy, setMsgBusy] = useState(false);
  const [driverUnread, setDriverUnread] = useState(0);
  const msgScrollRef = useRef(null);
  // Aggregate hauler: snap the pit weight ticket for each load
  const [showWT, setShowWT] = useState(false);
  // Combined fuel station modal — tabs: 'pump' | 'fill'
  const [showFuel, setShowFuel] = useState(false);
  const [fuelTab, setFuelTab] = useState("pump");
  const [fuelForm, setFuelForm] = useState({ truck_no: localStorage.getItem("driver_truck_no") || "", odometer: "", gallons: "" });
  const [fuelBusy, setFuelBusy] = useState(false);
  const [fuelMsg, setFuelMsg] = useState(null);
  // What the app knows about this truck's mileage (GPS odometer + last fill), for
  // pre-filling the odometer and catching a mistyped one before it's saved.
  const [odoInfo, setOdoInfo] = useState(null);
  const [odoWarn, setOdoWarn] = useState(null);   // {text, gps} — shown once; "Save anyway" clears it
  useEffect(() => {
    const truck = fuelForm.truck_no.trim();
    if (!showFuel || fuelTab !== "fill" || !truck) return undefined;
    let live = true;
    const t = setTimeout(() => {
      getFuelOdometer(truck).then((r) => {
        if (!live) return;
        setOdoInfo(r && r.ok ? r : null);
        // pre-fill from GPS when the driver hasn't typed anything yet
        if (r && r.ok && r.gps_odometer && r.gps_live) setFuelForm((f) => (f.odometer.trim() ? f : { ...f, odometer: String(Math.round(r.gps_odometer)) }));
      }).catch(() => { if (live) setOdoInfo(null); });
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [fuelForm.truck_no, showFuel, fuelTab]);
  // Same rules as the server: lower than the last fill, an implausible jump, or
  // more than 5% from the GPS odometer.
  const odometerProblem = (odo) => {
    if (!odoInfo || !(odo > 0)) return null;
    const prev = odoInfo.last_odometer, gps = odoInfo.gps_odometer;
    // GPS is the authority when the truck has one; otherwise check against the last fill.
    if (gps && odoInfo.gps_live) {
      if (Math.abs(odo - gps) > (odoInfo.tolerance_mi || 250)) return `GPS puts ${odoInfo.truck} at about ${Math.round(gps).toLocaleString()} mi — that's ${Math.round(Math.abs(odo - gps)).toLocaleString()} off. Double-check the dash.`;
      return null;
    }
    if (prev != null && odo < prev) return `That's lower than the last fill on ${odoInfo.truck} (${Math.round(prev).toLocaleString()} mi). Check the dash.`;
    if (prev != null && odo - prev > (odoInfo.max_jump_mi || 3000)) return `That's ${Math.round(odo - prev).toLocaleString()} miles past the last fill (${Math.round(prev).toLocaleString()} mi) — is that another truck's mileage?`;
    return null;
  };
  // Yard pump relay control
  const PUMP_DEVICE = "yard_diesel_1";
  const [pumpOn, setPumpOn] = useState(false);
  const [pumpPin, setPumpPin] = useState("");
  const [pumpBusy, setPumpBusy] = useState(false);
  const [pumpMsg, setPumpMsg] = useState(null);
  useEffect(() => {
    const poll = async () => { try { const r = await getPumpState(PUMP_DEVICE); setPumpOn(r.relay === "on"); } catch { /* ignore */ } };
    poll(); const t = setInterval(poll, 5000); return () => clearInterval(t);
  }, []);
  const submitPump = async (relayOn) => {
    if (relayOn) {
      if (pumpPin.length !== 4) { setPumpMsg({ ok: false, text: "Enter your 4-digit PIN." }); return; }
    }
    setPumpBusy(true); setPumpMsg(null);
    try {
      const r = await pumpControl(PUMP_DEVICE, relayOn ? pumpPin : "", relayOn);
      setPumpOn(r.relay === "on");
      if (relayOn) {
        setPumpPin("");
        setPumpMsg({ ok: true, text: `Pump ON — go ahead and fuel up.` });
      } else {
        // Truck number + mileage are recorded on the Log Fill tab, not here.
        setPumpMsg({ ok: true, text: `Pump off. Open the Log Fill tab to record your truck number and mileage.` });
      }
    } catch (e) { setPumpMsg({ ok: false, text: e.message || "Could not reach the pump." }); }
    finally { setPumpBusy(false); }
  };
  const submitFuel = async (force = false) => {
    const truck = fuelForm.truck_no.trim();
    if (!truck) { setFuelMsg({ ok: false, text: "Enter your truck number." }); return; }
    if (!(Number(fuelForm.odometer) > 0)) { setFuelMsg({ ok: false, text: "Enter the current mileage." }); return; }
    // Catch a mistyped odometer before it's saved: show the problem once, with a
    // one-tap fix (use the GPS reading) or "Save anyway".
    if (!force) {
      const problem = odometerProblem(Number(fuelForm.odometer));
      if (problem) { setOdoWarn({ text: problem, gps: odoInfo?.gps_live ? odoInfo.gps_odometer : null }); setFuelMsg(null); return; }
    }
    setOdoWarn(null);
    const gal = Number(fuelForm.gallons);
    setFuelBusy(true); setFuelMsg(null);
    try {
      localStorage.setItem("driver_truck_no", truck);
      // Prefer the meter: try to claim a fill it already posted (most accurate).
      const r = await attachFuelMileage({ truck_no: truck, odometer: Number(fuelForm.odometer) });
      if (r && r.ok) {
        setFuelMsg({ ok: true, text: `Logged ${Number(r.gallons || 0).toFixed(1)} gal to ${r.truck || truck} at ${Number(fuelForm.odometer).toLocaleString()} mi.` });
        setFuelForm((f) => ({ ...f, odometer: "", gallons: "" }));
      } else if (r && r.reason === "no_truck") {
        setFuelMsg({ ok: false, text: `Truck "${truck}" not found — check the number, or add it in Manage trucks.` });
      } else if (gal > 0) {
        // Meter didn't record a fill — log the gallons the driver entered by hand.
        const m = await logManualFuel({ truck_no: truck, gallons: gal, odometer: Number(fuelForm.odometer) });
        if (m && m.ok) {
          setFuelMsg({ ok: true, text: `Logged ${Number(m.gallons || 0).toFixed(1)} gal to ${m.truck || truck} by hand at ${Number(fuelForm.odometer).toLocaleString()} mi.` });
          setFuelForm((f) => ({ ...f, odometer: "", gallons: "" }));
        } else if (m && m.reason === "no_truck") {
          setFuelMsg({ ok: false, text: `Truck "${truck}" not found — check the number, or add it in Manage trucks.` });
        } else {
          setFuelMsg({ ok: false, text: "Couldn't log that fill — try again." });
        }
      } else {
        setFuelMsg({ ok: false, text: "The meter hasn't recorded a fill. If it missed this one, enter the gallons below and tap Save again." });
      }
    } catch (e) { setFuelMsg({ ok: false, text: e.message || "Could not save the fuel fill" }); }
    finally { setFuelBusy(false); }
  };

  const [statusBusy, setStatusBusy] = useState("");
  const pushStatus = async (ref, status, seq) => {
    setStatusBusy(`${seq ?? "o"}:${status}`); setErr("");
    try { await setDriverStatus(ref, status, seq); await load(); }
    catch (e) { setErr(e.message || "Could not update status"); }
    finally { setStatusBusy(""); }
  };
  // Driver status buttons (backup for when the geofence misses it).
  const StatusRow = ({ orderRef, current, seq }) => (
    <div className="mb-3">
      <div className="text-white/45 text-[10px] md:text-xs uppercase tracking-wide mb-1.5">Update status (if GPS misses it)</div>
      <div className="grid grid-cols-3 gap-2">
        {[["onsite", "On site"], ["washout", "Washing out"], ["returning", "Returning"]].map(([sv, label]) => {
          const on = current === sv;
          return (
            <button key={sv} onClick={() => pushStatus(orderRef, sv, seq)} disabled={!!statusBusy}
              className="rounded-xl py-3 md:py-4 text-sm lg:text-base font-bold active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1"
              style={on ? { background: GREEN, color: NAVY_DEEP } : { background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.18)" }}>
              {statusBusy === `${seq ?? "o"}:${sv}` ? <Loader2 size={14} className="animate-spin" /> : null}{label}
            </button>
          );
        })}
      </div>
    </div>
  );

  const load = async () => {
    try {
      const [d, ts] = await Promise.all([getDriverOrders(), getTrucks().catch(() => [])]);
      setData(d); setTrucks(ts || []); setErr("");
    }
    catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, []);

  // Unlock audio on the first tap so the new-message chime can play on the tablet
  // (browsers keep the AudioContext suspended until a user gesture).
  useEffect(() => {
    const arm = () => unlockAudio();
    window.addEventListener("pointerdown", arm);
    window.addEventListener("touchstart", arm);
    window.addEventListener("keydown", arm);
    return () => {
      window.removeEventListener("pointerdown", arm);
      window.removeEventListener("touchstart", arm);
      window.removeEventListener("keydown", arm);
    };
  }, []);

  // Messaging — load the thread while the chat is open (marks dispatch's messages
  // read), and poll the unread count for the button badge while it's closed.
  const loadMsgs = async () => {
    try { const r = await getDriverMessages(); setDriverMsgs(r.messages || []); setDriverUnread(0); } catch { /* keep prior */ }
  };
  const sendMsg = async () => {
    const body = msgDraft.trim();
    if (!body || msgBusy) return;
    setMsgBusy(true);
    try { const m = await sendDriverMessage(body); setDriverMsgs((xs) => [...xs, m]); setMsgDraft(""); }
    catch (e) { setErr(e.message || "Couldn't send"); }
    setMsgBusy(false);
  };
  const msgFileRef = useRef(null);
  const sendMsgPhoto = async (file) => {
    if (!file || msgBusy) return;
    setMsgBusy(true);
    try { const m = await sendDriverPhoto(file, msgDraft.trim()); setDriverMsgs((xs) => [...xs, m]); setMsgDraft(""); }
    catch (e) { setErr(e.message || "Couldn't send photo"); }
    setMsgBusy(false);
  };
  useEffect(() => {
    let alive = true;
    if (showMsgs) {
      loadMsgs(); const t = setInterval(loadMsgs, 5000); return () => { alive = false; clearInterval(t); };
    }
    const tick = async () => { try { const r = await getDriverUnread(); if (alive) setDriverUnread(r.count || 0); } catch { /* ignore */ } };
    tick(); const t = setInterval(tick, 12000); return () => { alive = false; clearInterval(t); };
  }, [showMsgs]);   // eslint-disable-line react-hooks/exhaustive-deps
  useTitleFlash(driverUnread, `${driverUnread} message${driverUnread > 1 ? "s" : ""} from dispatch`);
  useUnreadChime(driverUnread);   // chime when dispatch messages the driver
  useEffect(() => { if (msgScrollRef.current) msgScrollRef.current.scrollTop = msgScrollRef.current.scrollHeight; }, [driverMsgs]);

  const orders = data?.orders || [];
  const active = orders.find((o) => o.ref === activeRef) || null;
  // The driver's truck (from their deliveries) and its live concrete temp — only
  // shows if that truck has a mixer temp probe (currently just RTS 7329).
  // The driver's truck for this delivery: the order's truck, or — on a pour — the
  // truck on their load. "—" means unassigned, so treat it as none.
  const _tl = (t) => (t && t !== "—" ? t : null);
  const _orderTruck = (o) => _tl(o?.truck) || (o?.loads || []).map((l) => _tl(l.truck)).find(Boolean) || null;
  // A load is "running" if the open delivery is live, or — on the main list where no
  // delivery is open — if any of today's deliveries is in a live status. The drum card
  // keys off this so it shows on the main driver page, not only inside an open delivery.
  const liveOrder = (active && LIVE_STATUSES.includes(active.status)) ? active : (orders.find((o) => LIVE_STATUSES.includes(o.status)) || null);
  const myTruck = _orderTruck(liveOrder) || _orderTruck(active) || orders.map(_orderTruck).find(Boolean) || null;
  const myTruckRow = myTruck ? trucks.find((t) => t.label === myTruck) : null;
  // Concrete-temp readout is OFF for now — 7329's probe is being replaced (2026-12-13).
  // Flip SHOW_CONCRETE_TEMP back to true once the new probe is posting.
  const SHOW_CONCRETE_TEMP = false;
  const myTemp = SHOW_CONCRETE_TEMP ? (myTruckRow?.mixer_temp_f ?? null) : null;
  // Same staleness read as the dispatch board — a driver looking at a big 3-digit
  // temperature should be able to see when it's hours old rather than live.
  const myTempAge = mixerAge(myTruckRow?.mixer_updated_at);
  const myBatt = myTruckRow?.mixer_batt_pct ?? null;
  // Live drum rotation for the active load. TxDOT wants total revolutions; the drum
  // node posts running totals every ~30 s while dispatch shows the truck on a load.
  const myRevs = myTruckRow?.mixer_total_revs ?? null;
  const myRpm = myTruckRow?.mixer_avg_rpm ?? null;
  const myRevsAge = mixerAge(myTruckRow?.mixer_revs_at);
  const loadRunning = !!liveOrder;
  // Live drum direction → a charging/discharging pill (only when the reading is fresh).
  const myDir = myTruckRow?.mixer_dir ?? null;
  const DRUM_DIR = { charge: ["Charging", "#7ed07e"], discharge: ["Discharging", "#ffb74d"], idle: ["Idle", "rgba(255,255,255,0.45)"] };
  const [myDirLabel, myDirColor] = DRUM_DIR[myDir] || [null, null];
  const showDir = loadRunning && myDirLabel && !myRevsAge.stale;
  // A continuous pour keeps its tickets on the loads, not the order. Show the
  // driver ONLY the load(s) they drove (matched by name) — not the whole pour —
  // otherwise Rodney sees every truck's ticket instead of just his.
  const myName = (driver || "").trim().toLowerCase();
  const myLoads = (active?.loads || []).filter((l) => (l.driver || "").trim().toLowerCase() === myName);
  const isPour = myLoads.length > 0;   // a continuous pour: sign + show tickets per load

  // Load the saved notes into the editor when you open a delivery (only on open, so
  // the 20s background refresh never wipes out what the driver is mid-typing).
  useEffect(() => {
    const o = (data?.orders || []).find((x) => x.ref === activeRef);
    setNotesDraft(o?.driver_notes || ""); setNotesSaved(false);
  }, [activeRef]);   // eslint-disable-line react-hooks/exhaustive-deps

  const saveNotes = async () => {
    if (!active) return;
    setNotesBusy(true); setErr("");
    try { await saveDriverNotes(active.ref, notesDraft); setNotesSaved(true); await load(); }
    catch (e) { setErr(e.message || "Could not save notes"); }
    finally { setNotesBusy(false); }
  };

  // Open the order's ticket (single delivery) or one load's ticket (pour).
  const openTicket = async (seq = null) => {
    if (!active) return;
    setTicketBusy(true); setErr("");
    try {
      const res = seq != null ? await getLoadBatchTicketImages(active.ref, seq)
                              : await getBatchTicketImages(active.ref);
      const pages = res.pages || [];
      if (!pages.length) { setErr("No batch ticket pages to show yet."); return; }
      setTicketPages(pages);
    } catch (e) { setErr(e.message || "Could not open the ticket"); }
    finally { setTicketBusy(false); }
  };
  const submitSignature = async (blob, name, water) => {
    if (typeof signSeq === "number") await signOffLoad(active.ref, signSeq, blob, name, water);
    else await signOffOrder(active.ref, blob, name, water);
    setSignSeq(null);
    await load();
  };

  const Header = (
    <div className="px-4 pb-3 shrink-0" style={{ background: ORANGE, paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Truck size={28} color={NAVY_DEEP} />
          <div className="leading-none">
            <div style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-xl font-bold tracking-tight">DRIVER · {driver}</div>
            <div style={{ color: NAVY_DEEP, fontFamily: C.body }} className="text-[11px] font-semibold opacity-70 -mt-0.5">Today's deliveries · {BUILD_TAG}</div>
          </div>
        </div>
        <button onClick={onLogout} title="Log out" className="p-1.5 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><LogOut size={14} color={ORANGE} /></button>
      </div>
    </div>
  );

  return (
    <div className="w-full flex overflow-hidden" style={{ height: "100dvh", background: "#0c1117" }}>
      <style>{FONT}</style>
      <div className="w-full h-full flex flex-col overflow-hidden" style={{ background: NAVY_DEEP, fontFamily: C.body }}>
        {Header}
        {err && <div className="px-4 py-2 text-xs shrink-0" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85" }}>{err}</div>}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {!data ? (
            <div className="flex-1 text-white/50 text-sm py-10 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading deliveries…</div>
          ) : (
            <>
            {/* LEFT pane — delivery list. Full width on a phone (hidden once a job is
                open); a fixed sidebar on a tablet (always visible). The tablet
                split turns on at md (768px) — older truck tablets report well
                under 1024 CSS px (a 1280x800 screen at 1.5x density is 853), so
                gating this on lg left them stuck in the phone layout. */}
            <div className={`overflow-y-auto overscroll-contain p-4 md:p-3 md:w-64 lg:w-72 md:shrink-0 md:border-r md:border-white/10 ${active ? "hidden md:block" : "w-full"}`}>
              <div className="mb-3"><DailyGoal compact /></div>
              {loadRunning && myRevs != null && (
                <div className="w-full rounded-xl py-3 md:py-4 mb-3" style={{ background: NAVY, border: `1px solid ${mixerColor(myRevsAge)}73` }}>
                  <div className="flex items-center justify-center gap-2.5">
                    <RefreshCw size={22} color={mixerColor(myRevsAge)} />
                    <span className="text-white/60 text-sm font-semibold uppercase tracking-wide">Drum revs</span>
                    <span className="text-3xl font-bold leading-none" style={{ color: mixerColor(myRevsAge), fontFamily: C.cond }}>{Number(myRevs).toLocaleString()}</span>
                  </div>
                  {(myRpm != null || myRevsAge.stale) && (
                    <div className="text-center mt-1.5 text-xs font-semibold" style={{ color: mixerColor(myRevsAge), fontFamily: C.body }}>
                      {myRpm != null ? `${Number(myRpm).toFixed(1)} rpm` : ""}{myRevsAge.stale ? `${myRpm != null ? " · " : ""}${myRevsAge.dead ? "sensor down? " : "last "}${myRevsAge.label}` : ""}
                    </div>
                  )}
                  {showDir && (
                    <div className="flex justify-center mt-1.5">
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full" style={{ background: myDirColor + "22", color: myDirColor }}>{myDirLabel}</span>
                    </div>
                  )}
                </div>
              )}
              {/* Tablet: the two tool buttons share one row so the delivery list starts
                  higher — in landscape the screen is short and they were eating a third of it. */}
              <div className="md:grid md:grid-cols-3 md:gap-2 md:mb-3">
              <button onClick={() => setShowMsgs(true)} className="relative w-full rounded-xl py-3.5 md:py-4 mb-3 md:mb-0 text-base font-bold active:scale-[0.99] flex items-center justify-center gap-2" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.18)" }}>
                <MessageSquare size={18} color={ORANGE} /> <span className="md:hidden">Message dispatch</span><span className="hidden md:inline">Dispatch</span>
                {driverUnread > 0 && <span className="absolute top-2 right-3 text-xs font-bold rounded-full px-2 py-0.5 leading-none flex items-center justify-center min-w-[20px]" style={{ background: "#ef5350", color: "#fff" }}>{driverUnread}</span>}
              </button>
              <button onClick={() => { setFuelMsg(null); setPumpMsg(null); setPumpPin(""); setFuelTab("pump"); setShowFuel(true); }} className="w-full rounded-xl py-3.5 md:py-4 mb-3 md:mb-0 text-base font-bold active:scale-[0.99] flex items-center justify-center gap-2" style={{ background: pumpOn ? "#1a3a1a" : ORANGE, color: pumpOn ? "#4caf50" : NAVY_DEEP, border: pumpOn ? "1px solid #4caf50" : "none" }}>
                {pumpOn ? <Power size={18} color="#4caf50" /> : <Droplets size={18} />}
                <span className="md:hidden">{pumpOn ? "Pump ON — tap to manage" : "Fuel station"}</span><span className="hidden md:inline">{pumpOn ? "Pump ON" : "Fuel"}</span>
              </button>
              <button onClick={() => setShowWT(true)} className="w-full rounded-xl py-3.5 md:py-4 mb-3 md:mb-0 text-base font-bold active:scale-[0.99] flex items-center justify-center gap-2" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.18)" }}>
                <Scale size={18} color={ORANGE} /> <span className="md:hidden">Weight ticket (aggregate)</span><span className="hidden md:inline">Weight ticket</span>
              </button>
              </div>
              {myTemp != null && (
                <div className="w-full rounded-xl py-3 md:py-4 mb-3" style={{ background: NAVY, border: `1px solid ${mixerColor(myTempAge)}73` }}>
                  <div className="flex items-center justify-center gap-2.5">
                    <Thermometer size={22} color={mixerColor(myTempAge)} />
                    <span className="text-white/60 text-sm font-semibold uppercase tracking-wide">Concrete</span>
                    <span className="text-3xl font-bold leading-none" style={{ color: mixerColor(myTempAge), fontFamily: C.cond }}>{Math.round(myTemp)}°F</span>
                  </div>
                  {myTempAge.stale && (
                    <div className="text-center mt-1.5 text-xs font-semibold" style={{ color: mixerColor(myTempAge), fontFamily: C.body }}>
                      {myTempAge.dead ? "Sensor down? Last reading " : "Last reading "}{myTempAge.label}
                    </div>
                  )}
                  {myBatt != null && (
                    <div className="flex items-center justify-center gap-1.5 mt-2 text-xs font-semibold" style={{ color: myBatt < 20 ? "#ef5350" : myBatt < 50 ? "#ffb74d" : "#7ed07e" }}>
                      <Battery size={13} /> Sensor battery {Math.round(myBatt)}%
                    </div>
                  )}
                </div>
              )}
              {orders.length === 0 ? (
              <div className="text-white/40 text-sm py-10 text-center">No deliveries assigned for today.</div>
            ) : (
              orders.map((o) => {
                const sm = STATUS_META[o.status] || { label: o.status, color: "#7c8794" };
                return (
                  <button key={o.ref} onClick={() => setActiveRef(o.ref)} className={`w-full text-left rounded-xl mb-2.5 p-3.5 md:p-4 active:scale-[0.99] ${activeRef === o.ref ? "md:ring-2" : ""}`} style={{ background: activeRef === o.ref ? ORANGE + "1f" : NAVY, border: `1px solid ${activeRef === o.ref ? ORANGE : "rgba(255,255,255,0.08)"}` }}>
                    <div className="text-white font-bold text-base md:text-lg leading-tight truncate" style={{ fontFamily: C.cond }}>{o.project || o.customer || o.ref}</div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0" style={{ background: sm.color + "22", color: sm.color }}>{sm.label}</span>
                      {o.time && <span className="text-white/70 text-sm font-semibold">{o.time}</span>}
                    </div>
                    <div className="text-white/55 text-xs md:text-sm mt-1 flex items-center gap-1 min-w-0"><MapPin size={12} className="shrink-0" /> <span className="truncate">{o.site}</span></div>
                    <div className="text-white/70 text-sm md:text-base mt-1 truncate"><span className="text-white font-semibold">{o.qty} yd</span> · {o.mix}</div>
                    {o.has_signature && <div className="text-xs mt-1 flex items-center gap-1" style={{ color: GREEN }}><CheckCircle2 size={13} /> Signed by {o.signed_by}</div>}
                  </button>
                );
              })
              )}
            </div>
            {/* RIGHT pane — the open delivery; on a tablet shows a prompt when none is open. */}
            <div className={`flex-1 min-w-0 overflow-y-auto overscroll-contain p-4 ${active ? "" : "hidden md:flex md:items-center md:justify-center"}`}>
            {!active ? (
              <div className="text-white/35 text-sm text-center" style={{ fontFamily: C.body }}><Truck size={40} className="mx-auto mb-2 opacity-40" /><div>Select a delivery to view it here.</div></div>
            ) : (
            <div className="lg:max-w-6xl lg:mx-auto">
              <button onClick={() => setActiveRef(null)} className="flex items-center gap-1 text-sm mb-3 md:hidden" style={{ color: ORANGE }}><ChevronLeft size={16} /> All deliveries</button>
              {/* Two columns side by side on any tablet held in LANDSCAPE (md+), and
                  always at lg (1024px+). Left: the job (details + driver notes).
                  Right: the actions — status, ticket, signature — so they're on
                  screen without scrolling on a short landscape screen. A tablet in
                  portrait keeps one column so nothing gets squeezed. */}
              <div className="md:landscape:grid lg:grid md:landscape:grid-cols-2 lg:grid-cols-2 md:landscape:gap-3 lg:gap-4 md:landscape:items-start lg:items-start">
              <div className="md:landscape:min-w-0 lg:min-w-0">

              {/* payment alert — drivers must know whether to collect before unloading */}
              {active.prepay_required && (
                active.prepaid ? (
                  <div className="rounded-xl py-2.5 px-3.5 mb-3 flex items-center gap-2" style={{ background: GREEN + "18", border: `1px solid ${GREEN}55` }}>
                    <CheckCircle2 size={18} color={GREEN} />
                    <span className="text-white font-semibold text-sm">Prepaid{active.prepay_amount ? ` · $${Number(active.prepay_amount).toFixed(2)}` : ""} — OK to deliver</span>
                  </div>
                ) : (
                  <div className="rounded-xl py-2.5 px-3.5 mb-3 flex items-center gap-2" style={{ background: "rgba(239,83,80,0.16)", border: "1px solid rgba(239,83,80,0.6)" }}>
                    <AlertTriangle size={18} color="#ff8a85" />
                    <span className="font-semibold text-sm" style={{ color: "#ffb3ae" }}>COLLECT{active.prepay_amount ? ` $${Number(active.prepay_amount).toFixed(2)}` : " payment"} before unloading — call dispatch if unsure.</span>
                  </div>
                )
              )}

              <div className="rounded-xl p-4 mb-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="text-white font-bold text-lg md:text-2xl leading-tight" style={{ fontFamily: C.cond }}>{active.project || active.customer || active.ref}</div>
                  {(() => { const sm = STATUS_META[active.status] || { label: active.status, color: "#7c8794" }; return <span className="text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0" style={{ background: sm.color + "22", color: sm.color }}>{sm.label}</span>; })()}
                </div>
                {/* tappable address → opens turn-by-turn directions */}
                <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(active.site || "")}`} target="_blank" rel="noreferrer" className="mt-2 rounded-lg px-3 py-2.5 md:py-3 flex items-center gap-2 active:opacity-70" style={{ background: "#6aa9ff14", color: "#9cc4ff", fontFamily: C.body }}>
                  <MapPin size={16} className="shrink-0" /> <span className="underline text-sm md:text-base flex-1 line-clamp-2">{active.site || "No address"}</span> <span className="flex items-center gap-1 text-xs md:text-base font-semibold shrink-0"><Navigation size={15} /> <span className="hidden lg:inline">Directions</span></span>
                </a>
                {myTemp != null && (
                  <div className="mt-2.5 rounded-lg px-3 py-2.5 flex items-center justify-between" style={{ background: mixerColor(myTempAge) + "14", border: `1px solid ${mixerColor(myTempAge)}66` }}>
                    <span className="flex items-center gap-2 flex-wrap" style={{ color: mixerColor(myTempAge) }}>
                      <Thermometer size={18} className="shrink-0" />
                      <span className="text-xs md:text-sm font-semibold uppercase tracking-wide">Concrete</span>
                      <span className="text-2xl md:text-3xl font-bold leading-none" style={{ fontFamily: C.cond }}>{Math.round(myTemp)}°F</span>
                      {myTempAge.stale && (
                        <span className="text-xs font-semibold">
                          {myTempAge.dead ? "· sensor down? " : "· "}{myTempAge.label}
                        </span>
                      )}
                    </span>
                    {myBatt != null && (
                      <span className="flex items-center gap-1 text-xs md:text-sm font-semibold" style={{ color: myBatt < 20 ? "#ef5350" : myBatt < 50 ? "#ffb74d" : "#7ed07e" }}>
                        <Battery size={14} /> {Math.round(myBatt)}%
                      </span>
                    )}
                  </div>
                )}
                {loadRunning && myRevs != null && (
                  <div className="mt-2.5 rounded-lg px-3 py-2.5 flex items-center justify-between" style={{ background: mixerColor(myRevsAge) + "14", border: `1px solid ${mixerColor(myRevsAge)}66` }}>
                    <span className="flex items-center gap-2 flex-wrap" style={{ color: mixerColor(myRevsAge) }}>
                      <RefreshCw size={18} className="shrink-0" />
                      <span className="text-xs md:text-sm font-semibold uppercase tracking-wide">Drum revs</span>
                      <span className="text-2xl md:text-3xl font-bold leading-none" style={{ fontFamily: C.cond }}>{Number(myRevs).toLocaleString()}</span>
                      {myRpm != null && <span className="text-xs font-semibold">· {Number(myRpm).toFixed(1)} rpm</span>}
                      {myRevsAge.stale && <span className="text-xs font-semibold">{myRevsAge.dead ? "· sensor down? " : "· "}{myRevsAge.label}</span>}
                    </span>
                    {showDir && <span className="text-xs font-semibold px-2 py-0.5 rounded-full shrink-0" style={{ background: myDirColor + "22", color: myDirColor }}>{myDirLabel}</span>}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-y-3 gap-x-3 mt-3.5 text-sm md:text-base">
                  {[
                    ["Customer", active.customer], ["Order #", active.ref],
                    ["Mix", active.mix], ["Quantity", active.qty ? `${active.qty} yd` : null],
                    ["Time", active.time], ["Slump", active.slump],
                    ["For", active.use_for], ["Truck", active.truck && active.truck !== "—" ? active.truck : null],
                  ].filter(([, v]) => v).map(([k, v]) => (
                    <div key={k} className="min-w-0"><div className="text-white/35 text-[10px] md:text-[11px] uppercase tracking-wide">{k}</div><div className="text-white/90 font-semibold">{v}</div></div>
                  ))}
                </div>
                {active.admixtures && <div className="mt-3 text-sm"><span className="text-white/35 text-[10px] uppercase tracking-wide">Admixtures</span><div className="text-white/90">{active.admixtures}</div></div>}
                {active.notes && <div className="mt-3 rounded-lg px-3 py-2 text-sm" style={{ background: ORANGE + "14", color: "#ffd9bf" }}><span className="font-semibold uppercase text-[10px] tracking-wide block mb-0.5" style={{ color: ORANGE }}>Dispatch instructions</span>{active.notes}</div>}
              </div>
              {/* driver's on-site notes — saved to the order, visible to dispatch */}
              <div className="rounded-xl p-4 mb-3" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-white/80 text-sm font-bold flex items-center gap-1.5" style={{ fontFamily: C.cond }}><ClipboardList size={16} color={ORANGE} /> Driver notes</span>
                  {notesSaved && <span className="text-xs flex items-center gap-1" style={{ color: GREEN }}><Check size={13} /> Saved</span>}
                </div>
                <textarea
                  value={notesDraft}
                  onChange={(e) => { setNotesDraft(e.target.value); setNotesSaved(false); const el = e.target; el.style.height = "auto"; el.style.height = Math.max(el.scrollHeight, 140) + "px"; }}
                  onFocus={(e) => { const el = e.target; el.style.height = "auto"; el.style.height = Math.max(el.scrollHeight, 180) + "px"; setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 60); }}
                  rows={3}
                  placeholder="Notes from the site — gate code, where to pour, who received it, any issues…"
                  className="w-full rounded-lg px-3 py-2.5 md:py-3 text-base md:text-xl leading-relaxed text-white outline-none resize-none placeholder:text-white/30"
                  style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.14)", fontFamily: C.body, minHeight: 140 }}
                />
                <button onClick={saveNotes} disabled={notesBusy || notesDraft === (active.driver_notes || "")} className="w-full mt-2 rounded-lg py-2.5 text-sm font-bold active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-40" style={{ background: ORANGE, color: NAVY_DEEP }}>
                  {notesBusy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save notes
                </button>
              </div>

              </div>{/* end left column */}
              <div className="md:landscape:min-w-0 lg:min-w-0">

              {isPour ? (
                /* continuous pour: a ticket + customer signature for EACH of the driver's loads */
                <div className="mb-1">
                  <div className="text-white/55 text-xs font-semibold uppercase tracking-wide mb-2" style={{ fontFamily: C.body }}>Your load{myLoads.length > 1 ? "s" : ""} — sign each truck</div>
                  {myLoads.map((l) => {
                    const sm = STATUS_META[l.status] || { label: l.status, color: "#7c8794" };
                    return (
                      <div key={l.seq} className="rounded-xl p-3.5 mb-2.5" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.08)" }}>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-white font-bold text-base" style={{ fontFamily: C.cond }}>Load {l.seq}{l.truck && l.truck !== "—" ? ` · ${l.truck}` : ""}</span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ background: sm.color + "22", color: sm.color }}>{sm.label}</span>
                        </div>
                        <StatusRow orderRef={active.ref} current={l.status} seq={l.seq} />
                        <button onClick={() => openTicket(l.seq)} disabled={ticketBusy || !l.has_batch_ticket} className="w-full rounded-lg py-2.5 md:py-4 mb-2 text-sm md:text-lg font-semibold active:scale-95 flex items-center justify-center gap-2 disabled:opacity-40" style={{ background: NAVY_DEEP, color: "#fff", border: "1px solid rgba(255,255,255,0.18)" }}>
                          {ticketBusy ? <Loader2 size={15} className="animate-spin" /> : <FileText size={16} />} {l.has_batch_ticket ? "View batch ticket" : "No batch ticket yet"}
                        </button>
                        {l.has_signature ? (
                          <div className="rounded-lg py-2.5 px-3 flex items-center gap-2" style={{ background: GREEN + "18", border: `1px solid ${GREEN}55` }}>
                            <CheckCircle2 size={18} color={GREEN} />
                            <div>
                              <div className="text-white font-bold text-sm">Signed — {l.signed_by}</div>
                              <div className="text-white/50 text-xs">{fmtDateTime(l.signed_at)}{l.water_added ? ` · ${l.water_added} gal water` : ""}</div>
                            </div>
                          </div>
                        ) : (
                          <button onClick={() => setSignSeq(l.seq)} className="w-full rounded-lg py-3 md:py-4 text-base md:text-lg font-bold active:scale-95 flex items-center justify-center gap-2" style={{ background: GREEN, color: NAVY_DEEP }}>
                            <ClipboardList size={17} /> Get customer signature
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  <StatusRow orderRef={active.ref} current={active.status} />
                  <button onClick={() => openTicket()} disabled={ticketBusy || !active.has_batch_ticket} className="w-full rounded-xl py-3 md:py-4 mb-2.5 text-base md:text-lg font-semibold active:scale-95 flex items-center justify-center gap-2 disabled:opacity-40" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.18)" }}>
                    {ticketBusy ? <Loader2 size={16} className="animate-spin" /> : <FileText size={18} />} {active.has_batch_ticket ? "View batch ticket" : "No batch ticket yet"}
                  </button>
                  {active.has_signature ? (
                    <>
                      <div className="rounded-xl py-3 px-4 flex items-center gap-2 mb-2.5" style={{ background: GREEN + "18", border: `1px solid ${GREEN}55` }}>
                        <CheckCircle2 size={20} color={GREEN} />
                        <div>
                          <div className="text-white font-bold text-sm">Customer signed — {active.signed_by}</div>
                          <div className="text-white/50 text-xs">{fmtDateTime(active.signed_at)}{active.water_added ? ` · ${active.water_added} gal water added` : ""}</div>
                        </div>
                      </div>
                      <button onClick={() => setShowTicket(true)} className="w-full rounded-xl py-3 md:py-4 text-base md:text-lg font-semibold active:scale-95 flex items-center justify-center gap-2" style={{ background: NAVY, color: "#fff", border: "1px solid rgba(255,255,255,0.18)" }}>
                        <FileText size={18} /> View signed delivery ticket
                      </button>
                    </>
                  ) : (
                    <button onClick={() => setSignSeq("order")} className="w-full rounded-xl py-3.5 md:py-5 text-base md:text-xl font-bold active:scale-95 flex items-center justify-center gap-2" style={{ background: GREEN, color: NAVY_DEEP }}>
                      <ClipboardList size={18} /> Get customer signature
                    </button>
                  )}
                </>
              )}
              {/* Drivers reach dispatch via the in-app chat (Message dispatch), not a phone call. */}
              </div>{/* end right column */}
              </div>{/* end two-column grid */}
            </div>
            )}
            </div>
            </>
          )}
        </div>
      </div>
      {signSeq != null && active && <SignaturePad orderRef={typeof signSeq === "number" ? `${active.ref} · Load ${signSeq}` : active.ref} onCancel={() => setSignSeq(null)} onSubmit={submitSignature} />}
      {showTicket && active && <DeliveryTicketModal order={active} onClose={() => setShowTicket(false)} />}
      {ticketPages && (
        <div className="fixed inset-0 z-50 flex flex-col" style={{ background: NAVY_DEEP }}>
          <div className="flex items-center justify-between px-4 py-3 shrink-0" style={{ background: ORANGE, paddingTop: "calc(env(safe-area-inset-top) + 0.5rem)" }}>
            <span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-base font-bold flex items-center gap-2"><FileText size={18} /> Batch ticket{active ? ` · ${active.ref}` : ""}</span>
            <button onClick={() => setTicketPages(null)} className="flex items-center gap-1 px-3 py-1.5 rounded-lg font-bold active:scale-95" style={{ background: NAVY_DEEP, color: ORANGE }}><X size={16} /> Close</button>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain p-2" style={{ background: "#3a3f44" }}>
            {ticketPages.length === 0 ? (
              <div className="text-white/60 text-sm text-center py-10">Ticket has no viewable pages.</div>
            ) : ticketPages.map((src, i) => (
              <img key={i} src={src} alt={`Ticket page ${i + 1}`} className="w-full rounded shadow-lg mb-2" style={{ background: "#fff" }} />
            ))}
          </div>
        </div>
      )}
      {showWT && <DriverWeightTicketsModal onClose={() => { setShowWT(false); }} />}
      {showFuel && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.65)" }} onClick={() => setShowFuel(false)}>
          <div className="w-full sm:max-w-sm rounded-2xl overflow-hidden" style={{ background: NAVY_DEEP, border: "1px solid rgba(255,255,255,0.12)" }} onClick={(e) => e.stopPropagation()}>
            {/* header */}
            <div className="flex items-center justify-between px-5 py-3.5" style={{ background: ORANGE }}>
              <div className="flex items-center gap-2"><Droplets size={20} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Fuel Station</span></div>
              <button onClick={() => setShowFuel(false)} className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
            </div>
            {/* tabs */}
            <div className="flex" style={{ borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
              {[["pump", <Power size={14} />, "Pump"], ["fill", <Droplets size={14} />, "Log Fill"]].map(([id, icon, label]) => (
                <button key={id} onClick={() => setFuelTab(id)} className="flex-1 flex items-center justify-center gap-1.5 py-3 text-sm font-bold transition-colors" style={{ color: fuelTab === id ? ORANGE : "rgba(255,255,255,0.4)", borderBottom: fuelTab === id ? `2px solid ${ORANGE}` : "2px solid transparent", background: "transparent", fontFamily: C.body }}>
                  {icon}{label}
                </button>
              ))}
            </div>
            {/* pump tab */}
            {fuelTab === "pump" && (
              <div className="p-5">
                {/* status row — pump state at a glance, always visible; dot pulses when ON */}
                <div className="flex items-center gap-2.5 rounded-xl px-4 py-3 mb-5" style={{ background: pumpOn ? "#4caf5014" : "rgba(255,255,255,0.04)", border: `1px solid ${pumpOn ? "#4caf5055" : "rgba(255,255,255,0.10)"}` }}>
                  <span className="relative flex h-3 w-3">
                    {pumpOn && <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-60" style={{ background: "#4caf50" }} />}
                    <span className="relative inline-flex rounded-full h-3 w-3" style={{ background: pumpOn ? "#4caf50" : "rgba(255,255,255,0.3)" }} />
                  </span>
                  <span className="text-base font-bold tracking-wide" style={{ color: pumpOn ? "#4caf50" : "rgba(255,255,255,0.6)", fontFamily: C.cond }}>
                    {pumpOn ? "PUMP IS ON" : "PUMP IS OFF"}
                  </span>
                </div>

                {!pumpOn && (
                  <div className="mb-5">
                    <label className="text-white/50 text-xs uppercase tracking-wide mb-1.5 block">Your 4-digit PIN</label>
                    <input value={pumpPin} onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 4); setPumpPin(v); setPumpMsg(null); }} inputMode="numeric" maxLength={4} placeholder="• • • •" className="w-full rounded-xl px-3 py-4 text-white text-2xl tracking-[0.5em] outline-none text-center" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }} />
                    <p className="text-white/45 text-xs mt-2.5 leading-relaxed">Turn the pump on to fuel up, then record your truck number and mileage on the <span style={{ color: ORANGE, fontWeight: 600 }}>Log Fill</span> tab.</p>
                  </div>
                )}

                {pumpMsg && <div className="rounded-lg px-3 py-2 text-sm mb-4" style={{ background: pumpMsg.ok ? "#4caf5022" : "rgba(239,83,80,0.14)", color: pumpMsg.ok ? "#4caf50" : "#ff8a85" }}>{pumpMsg.text}</div>}

                {!pumpOn ? (
                  <button onClick={() => submitPump(true)} disabled={pumpBusy || pumpPin.length !== 4} className="w-full rounded-xl py-4 text-lg font-bold active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-40 mb-2.5" style={{ background: "#4caf50", color: "#fff" }}>
                    {pumpBusy ? <Loader2 size={19} className="animate-spin" /> : <Power size={19} />} Turn pump ON
                  </button>
                ) : (
                  <button onClick={() => submitPump(false)} disabled={pumpBusy} className="w-full rounded-xl py-4 text-lg font-bold active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-40 mb-2.5" style={{ background: "rgba(239,83,80,0.9)", color: "#fff" }}>
                    {pumpBusy ? <Loader2 size={19} className="animate-spin" /> : <Power size={19} />} Turn OFF — done fueling
                  </button>
                )}
                <button onClick={() => setShowFuel(false)} className="w-full rounded-xl py-3 text-sm font-semibold active:scale-95 text-white/60" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)" }}>Close</button>
              </div>
            )}
            {/* log fill tab */}
            {fuelTab === "fill" && (
              <div className="p-5">
                <p className="text-white/45 text-xs mb-3">After you finish pumping, enter your truck number and current mileage. The gallons come from the fuel meter automatically — only fill in gallons below if the meter missed this fill.</p>
                <label className="text-white/50 text-xs uppercase tracking-wide">Truck number</label>
                <input value={fuelForm.truck_no} onChange={(e) => setFuelForm({ ...fuelForm, truck_no: e.target.value })} inputMode="numeric" placeholder="e.g. 4554" className="w-full rounded-xl px-3 py-3 text-white text-lg outline-none mb-3 mt-1" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }} />
                <label className="text-white/50 text-xs uppercase tracking-wide">Current mileage (odometer)</label>
                <input value={fuelForm.odometer} onChange={(e) => { setFuelForm({ ...fuelForm, odometer: e.target.value }); setOdoWarn(null); }} type="number" inputMode="numeric" placeholder="e.g. 123456" className="w-full rounded-xl px-3 py-3 text-white text-lg outline-none mt-1" style={{ background: NAVY, border: `1px solid ${odoWarn ? "#ffb74d" : "rgba(255,255,255,0.15)"}`, fontFamily: C.body }} />
                <div className="text-xs mb-3 mt-1.5 min-h-[1rem]" style={{ fontFamily: C.body }}>
                  {odoInfo?.ok && odoInfo.gps_odometer && odoInfo.gps_live && <span style={{ color: GREEN }}><Navigation size={11} className="inline -mt-0.5" /> GPS says about <b>{Math.round(odoInfo.gps_odometer).toLocaleString()}</b> mi{fuelForm.odometer.trim() === String(Math.round(odoInfo.gps_odometer)) ? " — filled in for you" : ""}. </span>}
                  {odoInfo?.ok && !odoInfo.has_baseline && <span className="text-white/40">No GPS odometer set for {odoInfo.truck} yet — ask the office to enter the dash reading under Manage trucks. </span>}
                  {odoInfo?.ok && odoInfo.last_odometer != null && <span className="text-white/45">Last fill: {Math.round(odoInfo.last_odometer).toLocaleString()} mi.</span>}
                </div>
                {odoWarn && (
                  <div className="rounded-xl px-3 py-2.5 mb-3" style={{ background: "rgba(255,183,77,0.12)", border: "1px solid rgba(255,183,77,0.6)" }}>
                    <div className="text-sm font-semibold mb-2" style={{ color: "#ffb74d" }}><AlertTriangle size={14} className="inline -mt-0.5" /> {odoWarn.text}</div>
                    <div className="flex gap-2">
                      {odoWarn.gps && <button onClick={() => { setFuelForm({ ...fuelForm, odometer: String(Math.round(odoWarn.gps)) }); setOdoWarn(null); }} className="flex-1 rounded-lg py-2 text-sm font-bold active:scale-95" style={{ background: GREEN, color: NAVY_DEEP }}>Use GPS reading</button>}
                      <button onClick={() => submitFuel(true)} className="flex-1 rounded-lg py-2 text-sm font-semibold active:scale-95" style={{ background: NAVY, color: "#ffb74d", border: "1px solid rgba(255,183,77,0.5)" }}>Save anyway</button>
                    </div>
                  </div>
                )}
                <label className="text-white/50 text-xs uppercase tracking-wide">Gallons <span className="text-white/30 normal-case">— only if the meter missed it</span></label>
                <input value={fuelForm.gallons} onChange={(e) => setFuelForm({ ...fuelForm, gallons: e.target.value })} type="number" inputMode="decimal" placeholder="leave blank to use the meter" className="w-full rounded-xl px-3 py-3 text-white text-lg outline-none mb-3 mt-1" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body }} />
                {fuelMsg && <div className="rounded-lg px-3 py-2 text-sm mb-3" style={{ background: fuelMsg.ok ? GREEN + "1f" : "rgba(239,83,80,0.14)", color: fuelMsg.ok ? GREEN : "#ff8a85" }}>{fuelMsg.text}</div>}
                <button onClick={() => submitFuel(false)} disabled={fuelBusy} className="w-full rounded-xl py-3.5 text-base font-bold active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-50" style={{ background: ORANGE, color: NAVY_DEEP }}>
                  {fuelBusy ? <Loader2 size={17} className="animate-spin" /> : <Check size={18} />} Save fill
                </button>
                <button onClick={() => setShowFuel(false)} className="w-full rounded-xl py-2.5 mt-2 text-sm font-semibold active:scale-95 text-white/70" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.12)" }}>Done</button>
              </div>
            )}
          </div>
        </div>
      )}
      {showMsgs && (
        <div className="fixed inset-0 z-50 flex items-stretch justify-center" style={{ background: "rgba(0,0,0,0.65)" }} onClick={() => setShowMsgs(false)}>
          <div className="w-full h-full flex flex-col overflow-hidden" style={{ background: NAVY_DEEP }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-3.5 shrink-0" style={{ background: ORANGE, paddingTop: "calc(env(safe-area-inset-top) + 0.875rem)" }}>
              <div className="flex items-center gap-2"><MessageSquare size={20} color={NAVY_DEEP} /><span style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-lg font-bold">Dispatch</span></div>
              <button onClick={() => setShowMsgs(false)} className="p-1 rounded-full active:scale-90" style={{ background: NAVY_DEEP }}><X size={16} color={ORANGE} /></button>
            </div>
            <div ref={msgScrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 flex flex-col gap-2">
              {driverMsgs.length === 0 && <div className="text-white/40 text-sm text-center my-auto" style={{ fontFamily: C.body }}>No messages yet. Send dispatch a note below.</div>}
              {driverMsgs.map((m) => (
                <div key={m.id} className={"max-w-[80%] rounded-2xl px-3.5 py-2.5 " + (m.from_dispatch ? "self-start" : "self-end")} style={{ background: m.from_dispatch ? NAVY : ORANGE, color: m.from_dispatch ? "#fff" : NAVY_DEEP, border: m.from_dispatch ? "1px solid rgba(255,255,255,0.12)" : "none" }}>
                  {m.has_image && <div className={m.body ? "mb-1.5" : ""}><MsgImage id={m.id} /></div>}
                  {m.body && <div className="text-base whitespace-pre-wrap break-words" style={{ fontFamily: C.body }}>{m.body}</div>}
                  <div className="text-[10px] opacity-60 mt-0.5" style={{ fontFamily: C.body }}>{m.from_dispatch ? "Dispatch" : "You"} · {fmtDateTime(m.at)}</div>
                </div>
              ))}
            </div>
            <div className="shrink-0 p-3 flex items-end gap-2" style={{ borderTop: "1px solid rgba(255,255,255,0.1)", paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }}>
              <input ref={msgFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) sendMsgPhoto(f); }} />
              <button onClick={() => msgFileRef.current?.click()} disabled={msgBusy} title="Send a photo" className="shrink-0 rounded-xl p-3 active:scale-95 disabled:opacity-40" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", color: ORANGE }}><Camera size={18} /></button>
              <textarea value={msgDraft} onChange={(e) => setMsgDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMsg(); } }} rows={1} placeholder="Message dispatch…" className="flex-1 rounded-xl px-3 py-3 text-base text-white resize-none outline-none" style={{ background: NAVY, border: "1px solid rgba(255,255,255,0.15)", fontFamily: C.body, maxHeight: "9rem" }} />
              <button onClick={sendMsg} disabled={msgBusy || !msgDraft.trim()} className="rounded-xl px-4 py-3 text-base font-bold active:scale-95 flex items-center gap-1.5 disabled:opacity-40" style={{ background: ORANGE, color: NAVY_DEEP, fontFamily: C.body }}><Send size={17} /> Send</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [me, setMe] = useState(null);          // { email, role, customer_id }
  const [screen, setScreen] = useState("home");
  const [active, setActive] = useState(null);
  const [orders, setOrders] = useState([]);
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  // Real visible height in px (works on every browser, incl. in-app webviews and
  // ones without svh) so the app fits exactly and the bottom tabs stay in view.
  const [vh, setVh] = useState(() => (typeof window !== "undefined" ? (window.visualViewport?.height || window.innerHeight) : 0));

  useEffect(() => {
    const update = () => setVh(window.visualViewport?.height || window.innerHeight);
    update();
    const t1 = setTimeout(update, 200);   // iOS Safari settles its toolbar after first paint
    const t2 = setTimeout(update, 800);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    window.addEventListener("load", update);
    window.visualViewport?.addEventListener("resize", update);
    // Block iOS pinch-zoom (it ignores user-scalable=no) — keeps the app native-feeling.
    const noZoom = (e) => e.preventDefault();
    document.addEventListener("gesturestart", noZoom);
    document.addEventListener("gesturechange", noZoom);
    return () => {
      clearTimeout(t1); clearTimeout(t2);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      window.removeEventListener("load", update);
      window.visualViewport?.removeEventListener("resize", update);
      document.removeEventListener("gesturestart", noZoom);
      document.removeEventListener("gesturechange", noZoom);
    };
  }, []);

  // On first load, check whether a saved token is still valid — and honor a
  // quick-login link (?login=<base64 email:password>) so field crews can tap a
  // link and land in the app already signed in, no typing. We consume the token
  // then scrub it from the address bar so the credentials don't linger in
  // history/bookmarks. The login is saved, so later opens stay signed in too.
  useEffect(() => {
    (async () => {
      const params = new URLSearchParams(window.location.search);
      const tok = params.get("login");
      if (tok) {
        try {
          const [email, ...rest] = atob(decodeURIComponent(tok)).split(":");
          await login(email, rest.join(":"));
          setMe(await getMe());
        } catch { /* bad/expired link — fall through to the normal login screen */ }
        params.delete("login");
        const clean = window.location.pathname + (params.toString() ? `?${params}` : "") + window.location.hash;
        window.history.replaceState({}, "", clean);
        setAuthChecked(true);
        return;
      }
      if (isLoggedIn()) {
        try { setMe(await getMe()); } catch { /* token expired/invalid — show login */ }
      }
      setAuthChecked(true);
    })();
  }, []);

  // Once logged in, load this customer's orders + billing — and KEEP THEM FRESH.
  // The list/account used to load only once, so customers had to manually refresh
  // to see status changes or new invoices. Now we poll every 7s (silently, no
  // spinner) and also refresh the instant the app regains focus (phone unlocked /
  // tab refocused), so updates show up on their own.
  // Staff don't have a customer account — they get the dispatch console instead.
  useEffect(() => {
    // Company-scoped users load this view: customers (orders + billing) and
    // workers (orders + tracking only). Staff use the dispatch board instead.
    if (!me || (me.role !== "customer" && me.role !== "worker")) return;
    let alive = true;
    const loadData = async (silent) => {
      if (!silent) { setLoading(true); setLoadError(""); }
      try {
        const os = await getOrders();
        const mapped = os.map((o) => ({ ...o, id: o.ref }));   // map backend `ref` -> the `id` the UI uses
        if (alive) {
          setOrders(mapped);
          // keep the order open on the Track screen fresh too, so it updates live
          // without the customer backing out and reopening it.
          setActive((prev) => (prev ? mapped.find((x) => x.ref === prev.ref) || prev : prev));
        }
        if (me.role === "customer" && me.customer_id != null) {   // workers never load billing
          const acct = await getBilling(me.customer_id);
          if (alive) setAccount(acct);
        }
        if (alive && silent) setLoadError("");   // a recovered poll clears any stale error
      } catch (e) {
        if (alive && !silent) setLoadError(e.message);   // keep showing current data if a background poll blips
      } finally {
        if (alive && !silent) setLoading(false);
      }
    };
    loadData(false);
    const poll = setInterval(() => { if (alive) loadData(true); }, 7000);
    const onVisible = () => { if (document.visibilityState === "visible" && alive) loadData(true); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive = false; clearInterval(poll); document.removeEventListener("visibilitychange", onVisible); };
  }, [me]);

  // Re-fetch this customer's orders (e.g. right after they place a new one).
  const reloadOrders = async () => {
    try {
      const os = await getOrders();
      const mapped = os.map((o) => ({ ...o, id: o.ref }));
      setOrders(mapped);
      setActive((prev) => (prev ? mapped.find((x) => x.ref === prev.ref) || prev : prev));
    } catch { /* keep current list on transient error */ }
  };

  const open = (o) => { setActive(o); setScreen("track"); };
  const handleLogout = () => {
    logout();
    setMe(null); setOrders([]); setAccount(null); setActive(null); setScreen("home");
  };

  // Workers are a customer's field people: their company's orders + tracking, plus
  // the Estimate calculator (not confidential). No Account (billing). Customers
  // get the full nav including Account.
  const isWorker = me?.role === "worker";
  const nav = isWorker
    ? [{ k: "home", icon: List, label: "Orders" }, { k: "track", icon: MapPin, label: "Track" }, { k: "calc", icon: Calculator, label: "Estimate" }, { k: "docs", icon: BookOpen, label: "Docs" }]
    : [{ k: "home", icon: List, label: "Orders" }, { k: "track", icon: MapPin, label: "Track" }, { k: "calc", icon: Calculator, label: "Estimate" }, { k: "docs", icon: BookOpen, label: "Docs" }, { k: "account", icon: User, label: "Account" }];

  if (!authChecked) return <Splash label="Starting…" />;
  if (!me) return <LoginScreen onLoggedIn={setMe} />;
  if (me.role === "staff") return <DispatchApp email={me.email} role={me.role} onLogout={handleLogout} />;   // the dispatch board is the operator's only
  if (me.role === "sales") return <SalesApp email={me.email} onLogout={handleLogout} />;   // salesperson: orders + prices, no board
  if (me.role === "kiosk") return <TimeClockKiosk standalone onClose={handleLogout} />;   // dedicated plant time-clock tablet — punch pad only, never the board
  if (me.role === "driver") return <DriverApp driver={me.company || me.email} onLogout={handleLogout} />;   // truck tablet
  if (loading) return <Splash label="Loading your orders…" />;

  return (
    <div className="w-full flex justify-center sm:items-center sm:p-4 overflow-hidden" style={{ height: vh ? `${vh}px` : "100dvh", background: "#0c1117" }}>
      <style>{FONT}</style>
      <div className="w-full sm:max-w-sm h-full sm:h-auto sm:max-h-[94vh] flex flex-col overflow-hidden rounded-none sm:rounded-[2.2rem] sm:shadow-2xl sm:border sm:border-white/10" style={{ background: NAVY_DEEP, fontFamily: C.body }}>
        {/* brand header */}
        <div className="px-4 pb-3 shrink-0" style={{ background: ORANGE, paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Roo size={34} />
              <div className="leading-none">
                <div style={{ color: NAVY_DEEP, fontFamily: C.cond }} className="text-xl font-bold tracking-tight">AUSSIEBLOCK</div>
                <div style={{ color: NAVY_DEEP, fontFamily: C.body }} className="text-[11px] font-semibold opacity-70 -mt-0.5">Ready Mix</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <LivePill live={!loadError} />
              <button onClick={handleLogout} title="Log out" className="p-1.5 rounded-full active:scale-90 transition-transform" style={{ background: NAVY_DEEP }}><LogOut size={14} color={ORANGE} /></button>
            </div>
          </div>
        </div>

        {loadError && (
          <div className="px-4 py-2.5 text-xs shrink-0" style={{ background: "rgba(239,83,80,0.12)", color: "#ff8a85", fontFamily: C.body }}>
            Couldn’t load data: {loadError}
          </div>
        )}

        <div className="flex-1 overflow-y-auto overscroll-contain min-h-0">
          {screen === "track" && active ? <TrackScreen order={active} onBack={() => setScreen("home")} onChanged={reloadOrders} canFinance={!isWorker} />
            : screen === "docs" ? <KnowledgeScreen />
            : screen === "calc" ? <CalculatorScreen onPlaced={reloadOrders} companyName={me.company} />
            : screen === "account" && !isWorker ? <AccountScreen account={account} customerId={me.customer_id} />
            : <OrdersScreen orders={orders} account={account} onOpen={open} onPlaced={reloadOrders} canFinance={!isWorker} companyName={me.company} />}
        </div>

        {/* bottom nav */}
        <div className="shrink-0 flex items-center justify-around py-3" style={{ background: NAVY, borderTop: "1px solid rgba(255,255,255,0.06)", paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>
          {nav.map(({ k, icon: Icon, label }) => {
            const on = screen === k;
            return (
              <button key={k} onClick={() => { if (k === "track") { const cur = pickCurrentOrder(orders); if (cur) { setActive(cur); setScreen("track"); } } else setScreen(k); }} className="flex flex-col items-center gap-1">
                <Icon size={20} color={on ? ORANGE : "rgba(255,255,255,0.45)"} />
                <span className="text-[10px]" style={{ color: on ? ORANGE : "rgba(255,255,255,0.45)" }}>{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
