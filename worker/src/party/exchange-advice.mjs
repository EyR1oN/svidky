import { check, one, shuffle } from './common.mjs';
import {
  advicePay,
  guarantees,
} from '../../../public/assets/exchange-config.js';

const intentions = ['honest', 'fraud'];
const seat = (a) => a.ids[0];
const outgoingFor = (r, a) => r.advice?.find((x) => x.from === seat(a));
export const reserved = (r, a) => outgoingFor(r, a)?.sent?.guarantee ?? 0;

function checkGuarantee(a, amount) {
  check(
    guarantees.includes(amount) && amount <= a.cash,
    'Перевір суму гарантії та залишок готівки.',
  );
}

export function raiseGuarantee(g, r, a, amount) {
  const sent = outgoingFor(r, a)?.sent;
  check(
    g.phase === 'brief' && sent && amount > reserved(r, a),
    'Під час переговорів гарантію можна лише збільшити.',
  );
  checkGuarantee(a, amount);
  sent.guarantee = amount;
}

// One directed ring of active portfolios. With the same roster the reverse
// ring is a guaranteed fallback if a fresh shuffle repeats a recipient.
export function assignAdvice(m, r, online) {
  const ids = m.accounts.filter((a) => a.ids.some(online)).map(seat);
  if (ids.length < 2) return;
  const last = m.adviceRing ?? [];
  const repeats = (ring) =>
    ring.some((n, i) => {
      const j = last.indexOf(n);
      return (
        j >= 0 && last[(j + 1) % last.length] === ring[(i + 1) % ring.length]
      );
    });
  let ring = shuffle(ids);
  if (ids.length > 2) {
    for (let i = 0; i < 12 && repeats(ring); i++) ring = shuffle(ids);
    if (
      repeats(ring) &&
      last.length === ids.length &&
      ids.every((n) => last.includes(n))
    )
      ring = last.slice().reverse();
  }
  m.adviceRing = ring;
  // Independent draws: knowing your own intention reveals nothing about a rival.
  r.advice = ring.map((from, i) => ({
    from,
    to: ring[(i + 1) % ring.length],
    intent: one(intentions),
  }));
}

export function recommend(g, r, a, msg, available) {
  const link = outgoingFor(r, a);
  check(
    g.phase === 'brief' && link && !link.sent,
    'Пораду можна надіслати один раз під час обговорення.',
  );
  check(
    typeof msg.asset === 'string' &&
      /^(0|[1-9]\d?)$/.test(msg.asset) &&
      +msg.asset < g.market.assets.length,
    'Обери актив.',
  );
  const asset = +msg.asset;
  check(['buy', 'sell'].includes(msg.side), 'Обери купівлю або продаж.');
  check(
    available(link.to, msg.side).includes(asset),
    'Адресат зараз не може виконати цю угоду.',
  );
  const guarantee = msg.guarantee === undefined ? 0 : msg.guarantee;
  checkGuarantee(a, guarantee);
  link.sent = { asset, side: msg.side, guarantee };
}

// Called only after stock, cash and the complete order have been validated.
export function acceptAdvice(r, a, id, quantities, { follow = false, guess }) {
  check(
    typeof follow === 'boolean' &&
      (guess === undefined || (follow && intentions.includes(guess))),
    'Перевір рішення щодо поради.',
  );
  if (!follow) return;
  const link = r.advice?.find((x) => x.to === seat(a));
  check(
    link?.sent && !link.accepted,
    'Немає нової поради. Подай звичайну заявку.',
  );
  const { asset, side } = link.sent;
  check(
    side === 'buy' ? quantities[asset] > 0 : quantities[asset] < 0,
    'Для прийняття поради додай відповідну угоду.',
  );
  link.accepted = { id, guess };
}

export function settleAdvice(g, r, trades) {
  if (!r.advice) return;
  const m = g.market;
  const accounts = new Map(
    m.accounts.map((a, i) => [seat(a), { a, net: trades[i] }]),
  );
  r.report = r.advice
    .filter((x) => x.sent)
    .map(({ from, to, intent, sent, accepted }) => {
      const sender = accounts.get(from).a;
      const { a: recipient, net } = accounts.get(to);
      const { asset, side } = sent;
      const sign = side === 'buy' ? 1 : -1;
      // Opposing fund orders cancel out. A matching independent trade is not consent.
      const used = !!accepted && sign * net[asset] > 0;
      const entry = r.changes[asset].clearing;
      const close = m.assets[asset].price;
      const effect = Math.sign(close - entry) * sign;
      const right = (intent === 'honest' ? 1 : -1) === effect;
      const reward =
        !used || !effect ? 0 : right ? advicePay.hit : -advicePay.miss;
      const guessed = used && accepted.guess === intent;
      const received = used
        ? advicePay.follow + (guessed ? advicePay.guess : 0)
        : 0;
      // Cover only the accepting trader's units that survive fund netting.
      const quantity = used
        ? Math.min(Math.abs(net[asset]), Math.abs(r.orders[accepted.id][asset]))
        : 0;
      const execution = r.changes[asset][side];
      const loss = quantity * Math.max(0, (execution - close) * sign);
      const paid = Math.min(sent.guarantee ?? 0, loss);
      sender.receipt.compensation -= paid;
      recipient.receipt.compensation += paid;
      if (paid && side === 'buy') recipient.receipt.covered = { asset, paid };
      sender.receipt.advice += reward;
      recipient.receipt.advice += received;
      const reputation = (sender.reputation ??= {
        good: 0,
        bad: 0,
        flat: 0,
        ignored: 0,
        history: [],
      });
      // Reputation measures the recipient's trade after fees, before any
      // side payments; a profitable bluff is still a bad tip.
      const profit = (close - execution) * sign * quantity;
      const outcome = !used
        ? 'ignored'
        : profit > 0
          ? 'good'
          : profit < 0
            ? 'bad'
            : 'flat';
      reputation[outcome]++;
      reputation.history.push({
        round: g.round,
        recipient: recipient.name,
        asset,
        side,
        outcome,
        paid,
      });
      return {
        from,
        to,
        intent,
        ...sent,
        used,
        offset: !!accepted && !used,
        entry,
        close,
        reward,
        quantity,
        loss,
        paid,
        execution,
        received,
        guess: used ? accepted.guess : undefined,
      };
    });
}

export function adviceView(g, r, a, id, available) {
  if (!r.advice) return {};
  if (g.phase === 'result') return { report: r.report };
  if (!a)
    return {
      recommended: r.advice.filter((x) => x.sent).length,
      advisers: r.advice.length,
    };
  const outgoing = r.advice.find((x) => x.from === seat(a));
  if (!outgoing) return {};
  const incoming = r.advice.find((x) => x.to === seat(a));
  const { to, intent, sent } = outgoing;
  const advice = { to, intent, sent };
  if (!sent && g.phase === 'brief') {
    advice.buy = available(to, 'buy');
    advice.sell = available(to, 'sell');
  }
  return {
    advice,
    incoming: incoming.sent
      ? { from: incoming.from, ...incoming.sent }
      : undefined,
    // A fund may accept once. Its guess is private even from the other fund.
    followed: incoming.accepted?.id,
    ownGuess:
      incoming.accepted?.id === id ? incoming.accepted.guess : undefined,
  };
}
