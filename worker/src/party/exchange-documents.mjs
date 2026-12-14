import { check, draw, one, shuffle } from './common.mjs';
import { universe, leads, informants } from './exchange-news.mjs';

// The three signed impacts are actual price inputs, not predictions.
export function makeEvents(g, r) {
  const m = g.market;
  const factor =
    (g.variant === 'chaos' ? 2 : 1) * (m.modifier === 'quiet' ? 0.5 : 1);
  const directions = shuffle(m.assets.map((_, i) => (i % 2 ? 1 : -1)));
  const sources = shuffle(informants);
  return m.assets.map(({ key }, i) => {
    const item = universe[key];
    const scarce = Math.random() < 0.12;
    const signs = shuffle([1, -1, directions[i]]);
    const documents = signs.map((sign, j) => {
      const impact = sign * one([4, 6, 8, 10, 12, 14, 16, 18]) * factor;
      const story = sign > 0 ? (scarce ? item.shortage : item.up) : item.down;
      let message;
      if (!m.printed.includes(story)) {
        message = story;
        m.printed.push(story);
      } else {
        // Independent wording decks per asset, also for long games.
        const feed = (m.feeds[`asset${key}`] ??= { bags: {} });
        const line = draw(feed, 'lines', leads)[sign > 0 ? 0 : 1];
        message = `${item.name}: ${line}`;
      }
      return {
        id: `${g.round}-${i}-${j}`,
        i,
        impact,
        message,
        source: sources.pop(),
      };
    });
    const news = documents.reduce((sum, x) => sum + x.impact, 0);
    const headline = documents.reduce((best, x) =>
      Math.abs(x.impact) > Math.abs(best.impact) ? x : best,
    ).message;
    if (Math.random() < 0.1)
      r.posts.push(`${item.name} · ${one(leads)[one([0, 1])]}`);
    return { news, documents, scarce, headline };
  });
}

export function dealDocuments(g, r, active) {
  const m = g.market;
  r.shared = [];
  const players = shuffle(r.people).sort(
    (a, b) => Number(active(b.number)) - Number(active(a.number)),
  );
  const focus = shuffle([...m.assets.keys()]);
  const bundles = players.map((_, index) => {
    const i = focus[index % focus.length];
    const docs = r.events[i].documents;
    const pair = shuffle([
      one(docs.filter((x) => x.impact > 0)),
      one(docs.filter((x) => x.impact < 0)),
    ]);
    return { pair, third: docs.find((x) => !pair.includes(x)) };
  });
  const online = players.filter((p) => active(p.number)).length;
  players.forEach(({ number }, j) => {
    const { pair, third } = bundles[j];
    // Give the missing piece to another participant, never an offline
    // spectator when the owner is playing. Avoid same-asset wraparound.
    const n = j < online ? online : players.length;
    const step = n % focus.length === 1 ? 2 : 1;
    const k = (j + step) % n;
    const other = bundles[k].third;
    const hand = m.modifier === 'blind' ? [pair[0]] : [...pair, other];
    if (m.modifier === 'honest') hand.push(third);
    if (m.modifier === 'leaks') {
      const extras = r.events.filter(
        (_, idx) => idx !== third.i && idx !== other.i,
      );
      hand.push(one(one(extras).documents));
    }
    r.tips[number] = hand;
  });
}

export function papersFor(r, a, id) {
  const all = [...r.tips[id], ...(r.effects[a.ids[0]]?.extra ?? [])];
  return [...new Map(all.map((doc) => [doc.id, doc])).values()];
}

export function shareDocument(g, r, a, id, msg) {
  check(
    g.phase === 'brief' && r.shared,
    'Документи можна показувати лише під час переговорів.',
  );
  const target = g.market.accounts.find(
    (x) => x.ids[0] === msg.to && !x.departed,
  );
  check(target && target !== a, 'Обери інший портфель.');
  const document = papersFor(r, a, id).find((doc) => doc.id === msg.document);
  check(document, 'Можна показати лише власний документ.');
  check(
    !r.shared.some((x) => x.to === msg.to && x.document.id === document.id),
    'Цей документ уже надіслано адресату.',
  );
  // The client chooses an ID only. Never trust caller-supplied text or impact.
  r.shared.push({ from: a.ids[0], to: msg.to, document });
}
