import type { Doc } from "../_generated/dataModel";

/**
 * When a text may go: from 8 am until 8 pm where the person is, and at most three to one number in 24 hours, the
 * agent's own replies too. Where they are is worked out from their mailing address and their phone's area code; when
 * the two disagree, or a place has two times, it must be inside the hours in every one of them. `nextAt` is there so
 * that anything that ever sends texts by itself can hold one until then; nothing does today.
 */
export const TEXT_FROM_HOUR = 8;
export const TEXT_UNTIL_HOUR = 20;
export const TEXTS_A_DAY = 3;
const HOUR_MS = 60 * 60 * 1000;
export const TEXT_DAY_MS = 24 * HOUR_MS;

/** The times kept in the US: hours from UTC in winter, and whether the clock goes forward in summer. */
const ZONES = {
  E: { winter: -5, summer: true }, // Eastern
  C: { winter: -6, summer: true }, // Central
  M: { winter: -7, summer: true }, // Mountain
  Z: { winter: -7, summer: false }, // Arizona
  P: { winter: -8, summer: true }, // Pacific
  K: { winter: -9, summer: true }, // Alaska
  D: { winter: -10, summer: true }, // the far Aleutians
  H: { winter: -10, summer: false }, // Hawaii
  R: { winter: -4, summer: false }, // Puerto Rico and the US Virgin Islands
  G: { winter: 10, summer: false }, // Guam and the Northern Marianas
  S: { winter: -11, summer: false }, // American Samoa
} as const;
export type Zone = keyof typeof ZONES;
const zonesIn = (letters: string) => [...letters] as Zone[];

/**
 * US area codes by the times kept in them (the letters above); two letters, part of it keeps each.
 * Source: https://github.com/google/libphonenumber, resources/timezones/map_data.txt, as of 2026-10-07, read on
 * 2026-12-10. Corrected by hand: 689 is Orlando, so Eastern (the list says Central); 208 and 310 have no line of their
 * own there; and a code with numbers in a second zone there is given both, as is a newer code laid over the same area
 * (448, 364, 930, 458, 986). 606, 620, 785 and 928 are given both because a few of their counties keep the other time.
 * A newer code not listed is not guessed at: without an address, that text is refused.
 */
const AREA_CODES: Record<string, string> = {
  E: `201 202 203 207 212 215 216 220 223 227 229 231 234 239 240 248 252 260 267 269 272 276 283 301 302 304 305
    313 315 317 321 324 326 329 330 332 336 339 347 351 352 363 380 386 401 404 407 410 412 413 419 434 440 443 445
    463 470 472 475 478 484 502 508 513 516 517 518 540 551 561 567 570 571 582 585 586 603 607 609 610 614 616 617
    631 640 645 646 656 667 678 680 681 686 689 703 704 706 716 717 718 724 727 728 732 734 740 743 754 757 762 765
    770 771 772 774 781 786 802 803 804 810 813 814 821 826 828 835 838 839 843 845 848 854 856 857 859 860 862 863
    864 865 878 904 908 910 912 914 917 919 929 934 937 941 943 947 948 954 959 973 978 980 984 989`,
  C: `205 210 214 217 218 224 225 228 235 251 254 256 262 274 281 309 312 314 316 318 319 320 325 327 331 334 337 346
    353 361 402 405 409 414 417 430 432 447 464 469 479 501 504 507 512 515 531 534 539 557 563 572 573 580 601 608
    612 615 618 629 630 636 641 651 659 660 662 682 708 712 713 715 726 730 731 737 763 769 773 779 806 815 816 817
    830 832 847 870 872 901 903 913 918 920 931 936 938 940 945 952 956 972 975 979 985`,
  P: `206 209 213 253 279 310 323 341 350 360 369 408 415 424 425 442 503 509 510 530 559 562 564 619 626 628 650 657
    661 669 702 707 714 725 738 747 760 805 818 820 831 840 858 909 916 925 949 951 971`,
  M: "303 307 385 406 435 505 575 719 720 748 801 915 970 983",
  EC: "219 270 364 423 448 574 606 812 850 906 930",
  CM: "308 605 620 701 785",
  MP: "208 458 541 775 986",
  Z: "480 520 602 623",
  MZ: "928",
  KD: "907",
  H: "808",
  R: "340 787 939",
  G: "670 671",
  S: "684",
};
/** Area codes of Canada and the Caribbean: same shape, another country. */
const NOT_US = new Set(
  `204 226 236 242 246 249 250 257 263 264 268 273 284 289 306 343 345 354 365 367 368 382 403 416 418 428 431 437 438
    441 450 468 473 474 506 514 519 548 579 581 584 587 604 613 639 647 649 658 664 672 683 705 709 721 742 753 758 767
    778 780 782 784 807 809 819 825 829 849 867 868 869 873 876 879 902 905 942`.split(/\s+/),
);
/**
 * No one's own phone: toll-free codes, and codes for paid calls, calling services, the government, personal-service
 * numbers (500 and the 5s after it) and Canada's of that kind (600, 622). They belong to no place, so have no hour either.
 */
const NO_ONES_PHONE = new Set(
  "800 822 833 844 855 866 877 880 881 882 883 884 885 886 887 888 889 500 521 522 533 544 566 577 588 600 622 700 710 900".split(" "),
);
/** Never given out as area codes: 211 to 911, those with 9 in the middle, and 370 to 379 and 960 to 969. */
const NEVER_A_CODE = /^(?:\d11|\d9\d|37\d|96\d)$/;

/** A US number with an extension after it: "239-555-0101 x12", "#4", ", 4". Only to say what is wrong with it. */
const EXTENSION = /^\D*1?\D*[2-9](?:[^0-9a-z]*\d){9}[^0-9a-z]*(?:x|ext|extension|#|,|;)\D*\d{1,6}\D*$/i;

export type UsNumber ={ ok: true; digits: string } | { ok: false; why: "not_us" | "extension" | "no_ones_phone" };

/**
 * The one reading of a phone as typed: exactly the ten digits of a US number, or why not. The hours, the count and
 * Twilio all get this answer, so the number judged is always the number texted. Digits are never dropped to make one
 * fit: "44 7700 900123" begins like an Illinois number and is a British one.
 */
export function usNumber(phone: string): UsNumber {
  const typed = phone.replace(/[^0-9]/g, "");
  const digits = typed.length === 11 && typed.startsWith("1") ? typed.slice(1) : typed;
  // With a "+", what follows is a country code: only +1 and ten more digits is ours.
  if (phone.includes("+") && !(typed.length === 11 && typed.startsWith("1"))) {
    return { ok: false, why: /^\D*1/.test(phone) && EXTENSION.test(phone) ? "extension" : "not_us" };
  }
  if (digits.length > 10 && EXTENSION.test(phone)) return { ok: false, why: "extension" };
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return { ok: false, why: "not_us" };
  const code = digits.slice(0, 3);
  if (NOT_US.has(code) || NEVER_A_CODE.test(code)) return { ok: false, why: "not_us" };
  return NO_ONES_PHONE.has(code) ? { ok: false, why: "no_ones_phone" } : { ok: true, digits };
}
const ZONES_OF_CODE = new Map(Object.entries(AREA_CODES).flatMap(([letters, codes]) => codes.split(/\s+/).map((code) => [code, zonesIn(letters)] as const)));

/** The states and territories, by the times kept in them. Florida is told apart further by ZIP code. */
const STATES: Record<string, string> = {
  E: "CT:Connecticut DE:Delaware DC:District of Columbia GA:Georgia ME:Maine MD:Maryland MA:Massachusetts NH:New Hampshire NJ:New Jersey NY:New York NC:North Carolina OH:Ohio PA:Pennsylvania RI:Rhode Island SC:South Carolina VT:Vermont VA:Virginia WV:West Virginia",
  EC: "FL:Florida IN:Indiana KY:Kentucky MI:Michigan TN:Tennessee",
  C: "AL:Alabama AR:Arkansas IL:Illinois IA:Iowa LA:Louisiana MN:Minnesota MS:Mississippi MO:Missouri OK:Oklahoma WI:Wisconsin",
  CM: "KS:Kansas NE:Nebraska ND:North Dakota SD:South Dakota TX:Texas",
  M: "CO:Colorado MT:Montana NM:New Mexico UT:Utah WY:Wyoming",
  MZ: "AZ:Arizona",
  MP: "ID:Idaho NV:Nevada OR:Oregon",
  P: "CA:California WA:Washington",
  KD: "AK:Alaska",
  H: "HI:Hawaii",
  R: "PR:Puerto Rico VI:Virgin Islands",
  G: "GU:Guam MP:Northern Mariana Islands",
  S: "AS:American Samoa",
};
const plain = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "");
const ZONES_OF_STATE = new Map(
  Object.entries(STATES).flatMap(([letters, names]) =>
    names.split(/ (?=[A-Z]{2}:)/).flatMap((one) => one.split(":").map((name) => [plain(name), zonesIn(letters)] as const)),
  ),
);

function zonesOfAddress(address: Doc<"contacts">["mailingAddress"]): Zone[] | null {
  const state = plain(address?.state ?? "");
  const zones = ZONES_OF_STATE.get(state) ?? null;
  if (state !== "fl" && state !== "florida") return zones;
  // West of the Apalachicola keeps Central time: 325 all of it, 324 part of it.
  const zip = address?.zip.trim().slice(0, 3) ?? "";
  return !/^3[234]\d$/.test(zip) || zip === "324" ? zones : zip === "325" ? ["C"] : ["E"];
}

export type Whereabouts = { ok: true; zones: Zone[] } | { ok: false; why: "not_us" | "extension" | "no_ones_phone" | "unknown" };

/**
 * The times it may be where this phone's owner is: their address's and their area code's together. An area code that
 * could be a new one, not listed here yet, adds nothing: then the address decides, and without one nobody knows.
 */
export function whereabouts(phone: string, address: Doc<"contacts">["mailingAddress"]): Whereabouts {
  const number = usNumber(phone);
  if (!number.ok) return number;
  const zones = new Set([...(zonesOfAddress(address) ?? []), ...(ZONES_OF_CODE.get(number.digits.slice(0, 3)) ?? [])]);
  return zones.size > 0 ? { ok: true, zones: [...zones] } : { ok: false, why: "unknown" };
}

/** The day of the month of the nth Sunday of a month (0 for January). */
function sunday(year: number, month: number, nth: number): number {
  return 1 + ((7 - new Date(Date.UTC(year, month, 1)).getUTCDay()) % 7) + 7 * (nth - 1);
}

/**
 * Hours from UTC in a zone at a moment. Summer time by the law's own rule (15 U.S.C. 260a): from 2 am on the second
 * Sunday of March to 2 am on the first Sunday of November. Worked out here, so it does not depend on what time zone
 * data the server has; a test holds it against real data, hour by hour. If the law changes, change this.
 */
export function hoursFromUtc(zone: Zone, at: number): number {
  const { winter, summer } = ZONES[zone];
  if (!summer) return winter;
  const year = new Date(at).getUTCFullYear();
  const starts = Date.UTC(year, 2, sunday(year, 2, 2), 2 - winter);
  const ends = Date.UTC(year, 10, sunday(year, 10, 1), 2 - (winter + 1));
  return at >= starts && at < ends ? winter + 1 : winter;
}

const localTime = (zone: Zone, at: number) => new Date(at + hoursFromUtc(zone, at) * HOUR_MS);
const openIn = (zone: Zone, at: number) => {
  const hour = localTime(zone, at).getUTCHours();
  return hour >= TEXT_FROM_HOUR && hour < TEXT_UNTIL_HOUR;
};

/** The first moment at or after this one inside the hours in every zone. The hours only ever begin on the hour. */
export function nextOpening(zones: readonly Zone[], at: number): number {
  if (zones.every((zone) => openIn(zone, at))) return at;
  const hour = Math.floor(at / HOUR_MS) * HOUR_MS;
  for (let ahead = 1; ahead <= 48; ahead++) {
    const then = hour + ahead * HOUR_MS;
    if (zones.every((zone) => openIn(zone, then))) return then;
  }
  // No two zones above are so far apart that they share no such hour; kept for safety, and tried again in two days.
  return hour + 48 * HOUR_MS;
}

const clock = (time: Date) => {
  const hour = time.getUTCHours();
  return `${hour % 12 || 12}:${String(time.getUTCMinutes()).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
};

/** A refusal in plain words, and when the same text could go (absent when waiting does not help). */
export type TextRefusal = { message: string; nextAt?: number };

export const NOT_US_NUMBER = "That does not look like a US phone number, so this was not sent. Only US numbers can be texted from here.";
export const NUMBER_HAS_EXTENSION = "A text cannot go to an extension, so this was not sent. Add their mobile number, then try again.";
export const NO_ONES_PHONE_NUMBER = "That is a toll-free or service number, not someone's own phone, so this was not sent.";
const NUMBER_REFUSED = { not_us: NOT_US_NUMBER, extension: NUMBER_HAS_EXTENSION, no_ones_phone: NO_ONES_PHONE_NUMBER };
export const WHERE_UNKNOWN = "We cannot tell what time it is where they are, so this was not sent. Add their mailing address, then try again.";
export const TEXTS_USED_UP = `They have had ${TEXTS_A_DAY} texts in the last 24 hours, the most allowed, so this was not sent.`;

/**
 * Why a text to this number may not go now, or null. `sentAt`: when the texts counted in the last 24 hours went. Says
 * nothing about whether they agreed to texts or asked to stop: that is smsBlockReason, asked first and on its own.
 */
export function textRefusal(
  text: { phone: string; address: Doc<"contacts">["mailingAddress"]; sentAt: readonly number[] },
  now: number,
): TextRefusal | null {
  const where = whereabouts(text.phone, text.address);
  if (!where.ok) return { message: where.why === "unknown" ? WHERE_UNKNOWN : NUMBER_REFUSED[where.why] };
  const opens = nextOpening(where.zones, now);
  // The place of the third newest is the one that has to come free.
  const counted = text.sentAt.filter((at) => at > now - TEXT_DAY_MS).sort((a, b) => b - a);
  const free = counted.length >= TEXTS_A_DAY ? counted[TEXTS_A_DAY - 1] + TEXT_DAY_MS : now;
  if (opens > now) {
    const shut = where.zones.filter((zone) => !openIn(zone, now));
    const sure = new Set(where.zones.map((zone) => hoursFromUtc(zone, now))).size === 1;
    return {
      message: `It ${sure ? "is" : "may be"} ${clock(localTime(shut[0], now))} where they are. Texts only go between 8 am and 8 pm their time, so this was not sent.`,
      nextAt: nextOpening(where.zones, Math.max(opens, free)),
    };
  }
  return free > now ? { message: TEXTS_USED_UP, nextAt: nextOpening(where.zones, free) } : null;
}
