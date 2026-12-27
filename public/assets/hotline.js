import { hotline as classic } from './legacy-hotline.js';
export { callLength } from './legacy-hotline.js';
export const hotline = {
  ...classic,
  classic,
  name: 'Алло, поясни!',
  meta: '500 звинувачень · 100 мотивів',
  description:
    'Тебе звинувачують у чомусь абсурдному. Виправдайся так, щоб друзі здогадалися про твій мотив. Але не всі!',
  rules: [
    'За коло кожен раз звинувачує і раз виправдовується. Спочатку один бачить, що сталося, а інший — лише свій таємний мотив.',
    'Коли обидва готові, обвинувач озвучує претензію в Discord і ставить уточнювальні запитання. Решта слухає.',
    'Виправдовуйся відповідно до мотиву, але не називай його прямо. За це інші гравці можуть зняти бонус голосуванням. На дзвінок є 90 секунд.',
    'Вгадайте мотив із шести варіантів. Обвинувачу +2 за правильну відповідь, слухачам +1. Той, хто виправдовується, не голосує.',
    'Слухачі можуть відзначити вдалий допит разом із вибором мотиву. Якщо його відзначило більше половини слухачів, які проголосували, обвинувач отримує ще +2 незалежно від власної відповіді. Після голосування видно, хто який мотив обрав.',
    'За виправдання: ніхто не вгадав — 0, більшість, але не всі — 4, решта випадків — 1. Коли голосували двоє, за одне влучання даємо 4.',
  ],
  screen(ctx) {
    const {
      g,
      mine,
      nick,
      host,
      esc,
      panel,
      button,
      form,
      players,
      timer,
      next,
    } = ctx;
    if (g.legacy) return classic.screen(ctx);
    const [a, b] = g.speakers;
    const pair = `<div class="callPair"><div class="lineUser"><small>Звинувачує</small><strong>${nick(a)}${mine === a ? ' · ти' : ''}</strong></div><span aria-hidden="true">📞</span><div class="lineUser answering"><small>Виправдовується</small><strong>${nick(b)}${mine === b ? ' · ти' : ''}</strong></div></div>`;
    const header = `<section class="panel callPanel ${g.phase}">${pair}${timer}</section>`;
    if (g.phase === 'result') {
      const ballots = [...g.breakdown].sort(
        (x, y) => Number(y.text === g.motive) - Number(x.text === g.motive),
      );
      const missed = players.filter(
        ({ number }) =>
          number !== b && !ballots.some((x) => x.voters.includes(number)),
      );
      const distribution = ballots
        .map(
          ({
            text,
            voters,
          }) => `<div class="callChoice${text === g.motive ? ' correct' : ''}">
        <b>${text === g.motive ? '✓ ' : ''}${esc(text)}</b>
        <div>${voters.map((n) => `<span class="${n === mine ? 'self' : ''}">${nick(n)}${n === mine ? ' · ти' : ''}</span>`).join('') || '<small>Ніхто не обрав</small>'}</div></div>`,
        )
        .join('');
      return (
        header +
        panel(`<h2>Справжній мотив</h2><small>Вгадали: ${g.hits} з ${g.count}</small>
      ${distribution}
      ${missed.length ? `<p>Без відповіді: ${missed.map((p) => nick(p.number)).join(', ')}</p>` : ''}
      <h3>Бали за дзвінок</h3>
      <p><b>${nick(a)}</b> · за мотив +${g.earned[a] - g.callerBonus} · за допит +${g.callerBonus}
      ${g.listeners ? `<br><small>Вдалий допит: ${g.approvals} з ${g.listeners} слухачів</small>` : ''}</p>
      <p><b>${nick(b)}</b> · ${g.revoked ? 'бонус знято голосуванням' : `за виправдання +${g.earned[b]}`}</p>
      ${(host || g.shared) && g.bonus ? `<details id="review-1" class="ruling"><summary>Скоригувати результат</summary><p>Мотив назвали прямо? ${g.shared ? 'Рішення ухвалять інші гравці голосуванням.' : ''}</p>${button('adjust:1::' + !!g.revoked, g.revoked ? 'Повернути бонус' : 'Зняти бонус', 'quiet')}</details>` : ''}
      <details id="caseFile"><summary>Згадати запитання</summary>${esc(g.charge)}</details>`)
      );
    }
    if (g.phase === 'identify')
      return (
        header +
        panel(
          `${host ? '<h2>Який був мотив?</h2>' : ''}<small class="liveCount">Відповіли: <span data-live-count="total">${g.count}</span> з ${players.length - 1}</small>` +
            (host
              ? next('Розкрити мотив')
              : mine === b
                ? `<div class="paper"><small>Твій мотив</small>${esc(g.motive)}</div>`
                : g.sent
                  ? '<p class="accepted" role="status">✓ Вибір прийнято</p>'
                  : form(
                      'identify',
                      `<fieldset class="picks"><legend class="srOnly">Обери один мотив</legend>${g.choices.map((s, i) => `<label><input type="radio" name="pick" required value="${i}"><span>${esc(s)}</span></label>`).join('')}</fieldset>
                      ${mine === a ? '' : `<label class="callPraise"><input type="checkbox" name="praise" value="yes"><span>Вдалий допит · ${nick(a)}<small>Необов’язково. За підтримки більшості слухачів обвинувачу +2.</small></span></label>`}`,
                      'Зафіксувати вибір',
                    )),
        )
      );
    const ring = g.phase === 'ring';
    if (host)
      return (
        header +
        panel(
          ring
            ? '<h2>На зв’язку двоє</h2><p>Дочекайся, поки обоє прочитають картки. Починає обвинувач.</p>' +
                next('Почати дзвінок')
            : `<h2>Розмова триває</h2><p>Слухайте виправдання й спробуйте визначити мотив.</p>${next('Вгадати мотив')}`,
        )
      );
    if (mine === a)
      return (
        header +
        `<section class="paper phoneSecret"><small>ТИ ЗВИНУВАЧУЄШ</small><h2>${esc(g.charge)}</h2></section>` +
        (ring ? '<p>За вгаданий мотив +2, за вдалий допит ще +2.</p>' : '')
      );
    if (mine === b)
      return (
        header +
        `<section class="paper phoneSecret"><small>ТВІЙ МОТИВ</small><h2>${esc(g.motive)}</h2></section>` +
        (ring
          ? '<p>Звинувачення почуєш уперше. Придумай пояснення на ходу.</p>'
          : '')
      );
    return (
      header +
      (ring
        ? `<p role="status">Готові до дзвінка: ${g.progress?.done ?? 0} з 2</p>`
        : '')
    );
  },
};
