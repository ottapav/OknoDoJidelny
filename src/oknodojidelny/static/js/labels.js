/** České popisky a pomocné formátování pro UI. */

export const ORIGIN_LABELS = {
  vlastni: { short: 'Vařené', long: 'Vlastní výroba', css: 'own' },
  polotovar: { short: 'Polotovar', long: 'Polotovar', css: 'semi' },
  nejiste: { short: 'Nejisté', long: 'Z názvu nelze poznat', css: 'unsure' },
};

const dateFmt = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
const shortFmt = new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });

const toUtc = (iso) => new Date(`${iso}T00:00:00Z`);
export const formatDay = (iso) => dateFmt.format(toUtc(iso));
export const formatShort = (iso) => shortFmt.format(toUtc(iso));
export const formatRange = (from, to) => `${formatShort(from)} – ${formatShort(to)}`;
export const percent = (n) => `${n} %`;
