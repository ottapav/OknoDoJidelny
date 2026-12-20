/**
 * Odhad původu jídla: vlastní výroba (vařené) × polotovar × nejisté.
 *
 * 1) Pokud jídelna připsala značku [V] (vlastní výroba) nebo [P] (polotovar),
 *    bereme ji jako fakt (basis = 'explicit').
 * 2) Jinak se sečtou váhy pravidel z tabulky `RULES` (basis = 'heuristic').
 *    Záporná váha = spíš polotovar / hotový výrobek, kladná = spíš vaří se.
 *
 * Jde o ODHAD podle názvu jídla. Názvy sami o sobě původ neprozradí, proto
 * u slabých signálů raději vracíme 'nejiste' než falešnou jistotu.
 * Tabulku pravidel stačí upravit/rozšířit – kód kolem se měnit nemusí.
 */
import { ORIGIN } from '../model.js';
import { findMarker, fold } from '../util/text.js';

/** @typedef {{ re: RegExp, weight: number, reason: string }} Rule */

/** Vzory se aplikují na text bez diakritiky a malými písmeny (viz `fold`). */
/** @type {Rule[]} */
export const RULES = [
  // --- silné signály: polotovar / hotový výrobek ---
  { re: /nugetk|nugget/, weight: -2.5, reason: 'nugetky jsou typický mražený polotovar' },
  { re: /rybi (prst|tycink)|rybi tycink|rybi prsty/, weight: -2.5, reason: 'rybí prsty/tyčinky jsou mražený polotovar' },
  { re: /\bkroket/, weight: -2.5, reason: 'krokety bývají hotový polotovar' },
  { re: /hranolk|americk\w+ brambor|bramborove (lupinky|tycinky|vlocky)/, weight: -2, reason: 'hranolky a podobné přílohy bývají mražený polotovar' },
  { re: /smazen\w* syr|syrove tycink|hermelin.*(smazen|obalovan)/, weight: -2, reason: 'smažený sýr bývá mražený polotovar' },
  { re: /cordon bleu|kordon blu/, weight: -1.5, reason: 'cordon bleu bývá hotový polotovar' },
  { re: /pizza|pizz/, weight: -1.5, reason: 'pizza bývá z polotovaru' },
  { re: /lasagn/, weight: -1.5, reason: 'lasagne bývají z polotovaru' },
  { re: /parek|parky|spekacek|hot ?dog|klobas|salam/, weight: -1.5, reason: 'uzenina / hotový masný výrobek' },
  { re: /instantn|z prasku|z pytlik|pytlikov/, weight: -2.5, reason: 'zmínka o instantním / práškovém základu' },
  { re: /mrazen|hluboce zmrazen/, weight: -2.5, reason: 'zmínka o mraženém výrobku' },
  { re: /pirohy|pirozk|taschen|taska\b/, weight: -1.5, reason: 'pirohy/taštičky bývají z polotovaru' },
  { re: /bramborove (noky|knedl)|noky\b/, weight: -1, reason: 'bramborové noky/knedlíky bývají z polotovaru (prášku)' },
  { re: /(?<!bramborove )\bknedlik/, weight: -0.5, reason: 'knedlíky se často kupují nebo dělají z prášku' },
  { re: /bramborove (placky|pyre)|bramborova kase/, weight: -0.5, reason: 'kaše/placky se často dělají z prášku' },
  { re: /rizek|karbanat/, weight: -0.5, reason: 'obalované maso se často kupuje předsmažené' },
  { re: /obalovan|v testicku|v trene|trenych? (bulk|strouh)/, weight: -0.5, reason: 'obalované/v těstíčku – často hotový polotovar' },
  { re: /dezert|jogurt|termix|pribinacek|tvarohov\w* dezert|ovocny jogurt|musli|cerealie|keks|susenk|oplatk|bageta|sendvic|toast|tousty|croissant|rohlik|kobliha|donut/, weight: -1.5, reason: 'hotový / zakoupený výrobek' },
  { re: /zavin|kolac|buchtick/, weight: -0.5, reason: 'sladké pečivo se často kupuje hotové' },

  // --- signály: vaří se ---
  { re: /domaci|po domacku/, weight: 2.5, reason: 'jídlo je označené jako domácí' },
  { re: /vlastni (vyroba|vyrobk)|z vlastni/, weight: 3, reason: 'uvedena vlastní výroba' },
  { re: /cerstv/, weight: 1, reason: 'zmínka o čerstvých surovinách' },
  { re: /z vyvaru|vyvar/, weight: 1.5, reason: 'zmínka o vývaru' },
  { re: /svickov|gulas|ragu|na smetane|na paprice|na cibulce|na houbach|na kmine|na divoko|po cikansku|po mlynarsku|ve smetane|dusen|pecen|zapecen|rizoto|bramborak|kulajda|cesnecka|prisada|knedlo ?zelo/, weight: 2, reason: 'typicky vařený / pečený pokrm' },
  { re: /\bkas[eiy]\b|omack|omacc/, weight: 0.5, reason: 'kaše/omáčka se obvykle vaří z surovin' },
  { re: /salat|zelenin|mrkv|zeli\b|okurk|rajce|redkv/, weight: 1, reason: 'čerstvá zelenina / salát' },
];

/** Polévky se obvykle vaří; slabý kladný signál. */
const SOUP_BONUS = { weight: 0.8, reason: 'polévky se ve školních jídelnách obvykle vaří' };

/** Prahy skóre pro verdikt. */
export const THRESHOLDS = { semi: -1.5, own: 1.5 };

const clamp01 = (x) => Math.max(0, Math.min(1, x));

/**
 * @param {{name: string, type?: string}} meal
 * @param {{isSoup?: boolean}} [opts]
 * @returns {import('../model.js').OriginResult}
 */
export function estimateOrigin(meal, { isSoup = false } = {}) {
  // 1) explicitní značka od jídelny
  const marker = findMarker(meal.name);
  if (marker === 'V') {
    return { verdict: ORIGIN.OWN, confidence: 1, basis: 'explicit', reasons: ['jídelna uvádí [V] – vlastní výroba'] };
  }
  if (marker === 'P') {
    return { verdict: ORIGIN.SEMI, confidence: 1, basis: 'explicit', reasons: ['jídelna uvádí [P] – polotovar'] };
  }
  const conflict = marker === 'conflict';

  // 2) heuristika podle názvu
  const text = fold(meal.name);
  let score = 0;
  const reasons = [];
  for (const rule of RULES) {
    if (rule.re.test(text)) {
      score += rule.weight;
      reasons.push(rule.reason);
    }
  }
  if (isSoup) {
    score += SOUP_BONUS.weight;
    reasons.push(SOUP_BONUS.reason);
  }
  if (conflict) reasons.unshift('v názvu jsou značky [V] i [P] zároveň – ignoruji je');

  let verdict = ORIGIN.UNSURE;
  if (score <= THRESHOLDS.semi) verdict = ORIGIN.SEMI;
  else if (score >= THRESHOLDS.own) verdict = ORIGIN.OWN;

  // Čím dál od prahů, tím vyšší jistota; strop 0.85, protože jde pořád o odhad.
  const confidence =
    verdict === ORIGIN.UNSURE ? clamp01(0.3 + Math.abs(score) * 0.05) : clamp01(Math.min(0.85, 0.45 + (Math.abs(score) - 1) * 0.12));

  return { verdict, confidence: Number(confidence.toFixed(2)), basis: reasons.length ? 'heuristic' : 'none', reasons: reasons.length ? reasons : ['z názvu nelze původ poznat'] };
}
