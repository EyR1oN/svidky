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
    'Коли обидва готові, обвинувач телефонує в Discord і озвучує претензію. Через 30 і 60 секунд він отримає нові докази.',
    'Виправдовуйся відповідно до мотиву, але не називай його прямо. За це інші гравці можуть зняти бонус голосуванням. На дзвінок є 90 секунд.',
    'Вгадайте мотив із шести варіантів. Обвинувачу +2 за правильну відповідь, слухачам +1. Той, хто виправдовується, не голосує.',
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
    const pair = `<div class="callPair"><div class="lineUser"><small>${mine === a ? 'Ти звинувачуєш' : 'Звинувачує'}</small><strong>${nick(a)}</strong></div><span aria-hidden="true">📞</span><div class="lineUser answering"><small>${mine === b ? 'Ти виправдовуєшся' : 'Виправдовується'}</small><strong>${nick(b)}</strong></div></div>`;
    const header = `<section class="panel callPanel ${g.phase}">${pair}${timer}</section>`;
    const proof = (g.evidence ?? [])
      .map(
        (line, i) =>
          `<div class="line"><b>Доказ ${i + 1}</b><p>${esc(line)}</p></div>`,
      )
      .join('');
    if (g.phase === 'result')
      return (
        header +
        panel(`<h2>Справжній мотив</h2><div class="paper">${esc(g.motive)}</div>
      <p>Вгадали: ${g.hits} з ${g.count} · ${g.revoked ? (g.shared ? 'бонус знято голосуванням' : 'бонус знято ведучим') : `за виправдання +${g.earned[b]}`}</p>
      ${g.guess ? `<p>Твій вибір: ${esc(g.guess)} · +${g.earned[mine]}</p>` : ''}
      ${(host || g.shared) && g.bonus ? `<details id="review-1" class="ruling"><summary>Скоригувати результат</summary><p>Мотив назвали прямо? ${g.shared ? 'Рішення ухвалять інші гравці голосуванням.' : ''}</p>${button('adjust:1::' + !!g.revoked, g.revoked ? 'Повернути бонус' : 'Зняти бонус', 'quiet')}</details>` : ''}
      <details id="caseFile"><summary>Звинувачення й докази</summary>${esc(g.charge)}${proof}</details>`)
      );
    if (g.phase === 'identify')
      return (
        header +
        panel(
          `<h2>Який був мотив?</h2><p>Відповіли: <span data-live-count="total">${g.count}</span> з ${players.length - 1}</p>` +
            (host
              ? next('Розкрити мотив')
              : mine === b
                ? 'Не підказуй! Зараз інші обирають твій мотив.'
                : g.sent
                  ? '<p class="accepted" role="status">✓ Вибір прийнято</p>'
                  : form(
                      'identify',
                      `<fieldset class="picks"><legend>Обери один варіант</legend>${g.choices.map((s, i) => `<label><input type="radio" name="pick" required value="${i}"><span>${esc(s)}</span></label>`).join('')}</fieldset>`,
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
            : `<h2>Розмова триває</h2><p>Обвинувач отримав доказів: ${g.opened} з 2. Автоматично через 30 і 60 с.</p><div class="spread">${g.opened < 2 ? button(`evidence:${g.opened}`, 'Відкрити наступний доказ', 'quiet') : ''}${next('Вгадати мотив')}</div>`,
        )
      );
    if (mine === a)
      return (
        header +
        `<section class="paper phoneSecret"><small>ТИ ЗВИНУВАЧУЄШ</small><h2>${esc(g.charge)}</h2></section>` +
        (ring
          ? panel('Дочекайся старту. Починай з «Алло!» й озвуч претензію.')
          : `<div role="status" class="callEvidence">${proof || '<p class="taskCue">Починай дзвінок! Перший доказ з’явиться тут через 30 секунд.</p>'}</div>
         <p>${proof ? 'Озвуч новий доказ. ' : ''}Став запитання, щоб з’ясувати мотив.</p>`)
      );
    if (mine === b)
      return (
        header +
        `<section class="paper phoneSecret"><small>ТВІЙ МОТИВ</small><h2>${esc(g.motive)}</h2></section>` +
        panel(
          ring
            ? 'Дочекайся дзвінка. Звинувачення почуєш уперше — придумай пояснення на ходу.'
            : 'Виправдовуйся! Натякай на мотив, не називаючи його. Ціль — щоб здогадалася більшість, але не всі.',
        )
      );
    return (
      header +
      panel(
        '<h2>Ти слухаєш</h2>Чому це сталося? Шукай мотив у виправданнях. Не втручайся до голосування.',
      )
    );
  },
};
