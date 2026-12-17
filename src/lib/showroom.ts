/**
 * Single source of truth for the showroom.
 *
 * Every place that prints the address, phone, map link or opening hours reads
 * from here — interface copy, JSON-LD, the footer, the visit form and Aseel's
 * knowledge base — so the storefront and the concierge can never disagree.
 */

export const SHOWROOM = {
  brand: 'PawNest',
  address: {
    street: 'Abu Bakr As Siddiq Rd, Al Mazrouyah',
    city: 'Al Hofuf',
    region: 'Al Ahsa',
    country: 'SA',
    /** One-line form used in copy, footers and chat answers. */
    full: 'Abu Bakr As Siddiq Rd, Al Mazrouyah, Al Hofuf, Al Ahsa',
  },
  phone: {
    /** `tel:` and canonical form. */
    e164: '+966592049741',
    /** The number written on the shop door. */
    local: '0592049741',
    /** Space-grouped form for headings and chat. */
    display: '+966 59 204 9741',
  },
  whatsapp: {
    /** `wa.me` wants international digits only. */
    number: '966592049741',
    display: '+966 59 204 9741',
  },
  email: 'care@pawnest.sa',
  mapsUrl: 'https://maps.app.goo.gl/pxiZzrKytFC3zoDVA',
  coordinates: { lat: '26.42° N', lng: '49.59° E' },
} as const;

/* ------------------------------------------------------------------ *
 * Opening hours
 *
 *  Monday–Thursday & Saturday–Sunday: 09:00–11:30 and 16:00–23:00
 *  Friday:                           16:00–23:00
 * ------------------------------------------------------------------ */

export interface ShowroomHoursPeriod {
  /** Day names exactly as schema.org expects them. */
  days: string[];
  opens: string;
  closes: string;
  /** Short human label for this period, used as the JSON-LD description. */
  label?: string;
}

export const SHOWROOM_WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Saturday',
  'Sunday',
];

/*
 * Visible labels stay short: the six regular days read as one range instead of
 * a repeated list. JSON-LD keeps schema.org's full day names, because that
 * vocabulary is spelling-sensitive — only the human presentation is shortened.
 */
export const SHOWROOM_HOURS_WEEKDAY_LABEL = 'Mon–Thu & Sat–Sun';
export const SHOWROOM_HOURS_FRIDAY_LABEL = 'Friday';
/** Shortest legible forms, for pills where horizontal space is tight. */
export const SHOWROOM_HOURS_WEEKDAY_PILL = 'Mon–Thu, Sat–Sun';
export const SHOWROOM_HOURS_FRIDAY_PILL = 'Fri';
export const SHOWROOM_HOURS_WEEKDAY_VALUE = '9:00 AM – 11:30 AM · 4:00 PM – 11:00 PM';
export const SHOWROOM_HOURS_FRIDAY_VALUE = '4:00 PM – 11:00 PM';

export const SHOWROOM_HOURS: ShowroomHoursPeriod[] = [
  {
    days: SHOWROOM_WEEKDAYS,
    opens: '09:00',
    closes: '11:30',
    label: SHOWROOM_HOURS_WEEKDAY_LABEL,
  },
  {
    days: SHOWROOM_WEEKDAYS,
    opens: '16:00',
    closes: '23:00',
    label: SHOWROOM_HOURS_WEEKDAY_LABEL,
  },
  { days: ['Friday'], opens: '16:00', closes: '23:00', label: SHOWROOM_HOURS_FRIDAY_LABEL },
];

/** Footer badges: the same hours in their shortest form, plus the district. */
export const SHOWROOM_FOOTER_PILLS = [
  SHOWROOM_HOURS_WEEKDAY_PILL,
  SHOWROOM_HOURS_FRIDAY_PILL,
  'Al Mazrouyah',
] as const;

/** JSON-LD opening hours, derived from the same table the UI prints. */
export const openingHoursJsonLd = SHOWROOM_HOURS.map((period) => ({
  '@type': 'OpeningHoursSpecification',
  dayOfWeek: period.days,
  opens: period.opens,
  closes: period.closes,
  ...(period.label ? { description: period.label } : {}),
}));

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const toMinutes = (hhmm: string): number => {
  const [hours, minutes] = hhmm.split(':').map(Number);
  return hours * 60 + minutes;
};

const toClock = (minutes: number): string => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
};

/** 12-hour label used in copy and in the visit form. */
function toClock12(minutes: number): string {
  const hours24 = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(rest).padStart(2, '0')} ${suffix}`;
}

/** Periods that apply on a given day, in opening order. */
export function hoursOn(date: Date): ShowroomHoursPeriod[] {
  const name = DAY_NAMES[date.getDay()];
  return SHOWROOM_HOURS.filter((period) => period.days.includes(name)).sort(
    (a, b) => toMinutes(a.opens) - toMinutes(b.opens),
  );
}

/**
 * Whether the showroom is open at `date`. Deliberately a local, arithmetic
 * check — it is used to *inform* a visitor, never to promise a booking slot.
 */
export function isShowroomOpen(date: Date = new Date()): boolean {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return hoursOn(date).some(
    (period) => minutes >= toMinutes(period.opens) && minutes < toMinutes(period.closes),
  );
}

/**
 * The next opening at or after `date`, searching up to two weeks ahead so a
 * Friday morning or a closed evening still produces a useful sentence.
 */
export function nextShowroomOpening(date: Date = new Date()): { at: Date; label: string } {
  const cursor = new Date(date.getTime());
  cursor.setSeconds(0, 0);
  const nowMinutes = cursor.getHours() * 60 + cursor.getMinutes();

  for (let dayOffset = 0; dayOffset <= 14; dayOffset += 1) {
    const day = new Date(cursor.getTime());
    day.setDate(day.getDate() + dayOffset);
    const periods = hoursOn(day);
    for (const period of periods) {
      const opens = toMinutes(period.opens);
      if (dayOffset === 0 && opens <= nowMinutes) continue;
      const at = new Date(day.getTime());
      at.setHours(Math.floor(opens / 60), opens % 60, 0, 0);
      const name = DAY_NAMES[at.getDay()];
      const today = dayOffset === 0;
      return {
        at,
        label: `${today ? 'today' : dayOffset === 1 ? 'tomorrow' : name} at ${toClock(opens)}`,
      };
    }
  }
  return { at: cursor, label: 'the next working day' };
}

/** One sentence Aseel can add to a showroom answer. */
export function showroomStatusLine(now: Date = new Date(), lang: 'en' | 'ar' = 'en'): string {
  const ar = lang === 'ar';
  if (isShowroomOpen(now)) {
    const minutes = now.getHours() * 60 + now.getMinutes();
    const period = hoursOn(now).find(
      (item) => minutes >= toMinutes(item.opens) && minutes < toMinutes(item.closes),
    );
    return period
      ? ar
        ? `المعرض مفتوح الآن ويغلق عند ${toClock12(toMinutes(period.closes))} بالوقت المحلي.`
        : `The showroom is open right now and closes at ${toClock12(toMinutes(period.closes))} local time.`
      : ar
        ? 'المعرض مفتوح الآن.'
        : 'The showroom is open right now.';
  }
  return ar
    ? `المعرض مغلق الآن؛ افتتاحه القادم ${nextShowroomOpening(now).label} بالوقت المحلي.`
    : `The showroom is closed right now; the next opening is ${nextShowroomOpening(now).label} local time.`;
}

/** The hours as one readable sentence, for chat answers and meta copy. */
export function showroomHoursSummary(lang: 'en' | 'ar' = 'en'): string {
  if (lang === 'ar') {
    return `الاثنين–الخميس والسبت–الأحد، 9:00 ص – 11:30 ص و 4:00 م – 11:00 م؛ الجمعة، 4:00 م – 11:00 م`;
  }
  return `${SHOWROOM_HOURS_WEEKDAY_LABEL}, ${SHOWROOM_HOURS_WEEKDAY_VALUE.replace(
    ' · ',
    ' and ',
  )}; ${SHOWROOM_HOURS_FRIDAY_LABEL}, ${SHOWROOM_HOURS_FRIDAY_VALUE}`;
}

/* ------------------------------------------------------------------ *
 * Booking slots
 *
 * A visit is a 45-minute introduction inside an opening period. The slots
 * below are the only times the showroom offers, so the form, the chat answer
 * and the confirmation message all agree with the hours table above.
 * ------------------------------------------------------------------ */

const VISIT_SLOT_MINUTES = 45;

export interface ShowroomSlot {
  /** ISO timestamp of the slot start. */
  iso: string;
  /** `YYYY-MM-DD` for a date input. */
  date: string;
  /** `HH:MM` local time. */
  time: string;
  /** Human label such as `Sat 5 Dec · 9:00 AM`. */
  label: string;
  endLabel: string;
  /** Eight-digit local date, padded with zeros so it is a safe `min`/`max` boundary for `<input type="date">`. */
  minDate: string;
  /** Eight-digit local date, padded with zeros so it is a safe `max` boundary for `<input type="date">`. */
  maxDate: string;
}

const pad = (value: number): string => String(value).padStart(2, '0');

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function eightDigits(date: Date): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

function slotLabel(date: Date, minutes: number): string {
  const day = date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${day} · ${toClock12(minutes)}`;
}

/** Every bookable slot on a given day, in opening order. */
function slotsForDate(date: Date): ShowroomSlot[] {
  const slots: ShowroomSlot[] = [];
  for (const period of hoursOn(date)) {
    const opens = toMinutes(period.opens);
    const closes = toMinutes(period.closes);
    for (let start = opens; start + VISIT_SLOT_MINUTES <= closes; start += VISIT_SLOT_MINUTES) {
      const at = new Date(date.getTime());
      at.setHours(Math.floor(start / 60), start % 60, 0, 0);
      slots.push({
        iso: at.toISOString(),
        date: localDateKey(at),
        time: toClock(start),
        label: slotLabel(at, start),
        endLabel: toClock12(start + VISIT_SLOT_MINUTES),
        minDate: eightDigits(date),
        maxDate: eightDigits(new Date(date.getTime() + 21 * 24 * 60 * 60 * 1000)),
      });
    }
  }
  return slots;
}

/** The next `count` bookable slots, starting at least an hour from `from`. */
export function upcomingSlots(from: Date = new Date(), count = 6): ShowroomSlot[] {
  const earliest = new Date(from.getTime() + 60 * 60 * 1000);
  const now = new Date();
  const slots: ShowroomSlot[] = [];
  for (let dayOffset = 0; dayOffset <= 21 && slots.length < count; dayOffset += 1) {
    const day = new Date(earliest.getTime());
    day.setDate(day.getDate() + dayOffset);
    for (const slot of slotsForDate(day)) {
      if (new Date(slot.iso).getTime() <= earliest.getTime()) continue;
      if (new Date(slot.iso).getTime() <= now.getTime()) continue;
      slots.push(slot);
      if (slots.length >= count) break;
    }
  }
  return slots;
}

/**
 * Guarded availability check: true only when the time falls inside an opening
 * period and leaves room for a full visit before closing.
 */
export function isVisitSlotAvailable(at: Date, now: Date = new Date()): boolean {
  if (Number.isNaN(at.getTime()) || at.getTime() <= now.getTime()) return false;
  const minutes = at.getHours() * 60 + at.getMinutes();
  return hoursOn(at).some(
    (period) =>
      minutes >= toMinutes(period.opens) &&
      minutes + VISIT_SLOT_MINUTES <= toMinutes(period.closes),
  );
}
