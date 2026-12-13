import { mind as classic } from './legacy-mind.js';
export const mind = {
  ...classic,
  classic,
  tag: 'Напиши як я · блеф',
  meta: '500 запитань',
  description:
    'Напиши так, ніби ти — твій друг. Чи знайде компанія його справжню відповідь серед підробок?',
  rules: [
    'Усі відповідають від імені однієї людини. Вона пише правду, решта імітує її стиль. Не підписуйте відповіді. За коло кожен один раз опиниться в центрі уваги.',
    'Ведучий відкриває перемішані відповіді. Знайдіть справжню! За себе голосувати не можна. Той, кого імітують, не голосує. Однакові відповіді мають різні номери.',
    'Вгадали оригінал — +2. За кожен голос за вашу відповідь — +1, незалежно від того, справжня вона чи ні. Для голосування потрібні оригінал і хоча б дві підробки.',
  ],
  screen(ctx) {
    const {
      g,
      host,
      mine,
      nick,
      esc,
      timer,
      panel,
      form,
      next,
      waiting,
      players,
    } = ctx;
    if (g.legacy) return classic.screen(ctx);
    const focus = mine === g.focus;
    const question = `<span class="kicker">${focus ? 'У центрі уваги · ти' : 'У центрі уваги · ' + nick(g.focus)}</span><h2>${esc(g.question)}</h2>`;
    const progress = `<p>Відповіли: <span data-live-count="total">${g.count}</span> / ${players.length - (g.phase === 'recognize' ? 1 : 0)}</p>`;
    if (g.phase === 'compose')
      return panel(
        question +
          timer +
          progress +
          (host
            ? '<p>Усі пишуть від першої особи. Не підказуйте вголос.</p>' +
              next('Перемішати відповіді')
            : g.sent
              ? waiting
              : form(
                  'imitate',
                  `<label>${focus ? 'Це про тебе. Напиши чесно.' : `Напиши від імені гравця «${nick(g.focus)}».`}<textarea name="text" required maxlength="140" rows="2" autocomplete="off" placeholder="Від першої особи, без підпису"></textarea></label>`,
                  'Надіслати',
                )),
      );
    if (g.phase === 'recognize') {
      const list = g.ballot
        .map(
          (text, i) => `<div class="line"><b>${i + 1}.</b> ${esc(text)}</div>`,
        )
        .join('');
      return panel(
        question +
          timer +
          progress +
          (host
            ? list + next('Відкрити авторів')
            : focus
              ? '<p>Не видавай себе. Друзі шукають твою відповідь.</p>' + list
              : g.sent
                ? waiting
                : form(
                    'recognize',
                    `<fieldset class="picks"><legend>Де справжня відповідь?</legend>${g.ballot.map((text, i) => `<label><input type="radio" name="pick" value="${i}" ${i === g.own ? 'disabled' : 'required'}><span>${i + 1}. ${esc(text)}${i === g.own ? ' · твоя' : ''}</span></label>`).join('')}</fieldset>`,
                    'Це оригінал',
                  )),
      );
    }
    const reveal = g.authors
      .map((n, i) => ({ n, i }))
      .sort((a, b) => Number(b.n === g.focus) - Number(a.n === g.focus));
    return panel(
      question +
        (g.skipped
          ? '<p>Бракує оригіналу або двох підробок. Раунд без балів.</p>'
          : '<h3>Хто кого обдурив?</h3>') +
        reveal
          .map(({ n, i }) => {
            const voters = players
              .filter((p) => g.votes[p.number] === n)
              .map((p) => nick(p.number));
            return `<div class="${n === g.focus ? 'paper' : 'line'}"><small>${n === g.focus ? 'ОРИГІНАЛ' : 'ПІДРОБКА'} · ${nick(n)} · +${g.earned[n]} за раунд</small>${i + 1}. ${esc(g.ballot[i])}<br><small>Обрали: ${voters.join(', ') || '—'}</small></div>`;
          })
          .join(''),
    );
  },
};
