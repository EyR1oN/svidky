/* «СВІДКИ» — необов'язковий кінцевий пункт живої синхронізації.
 *
 * Порожнє значення = той самий origin, що й сайт (працює при деплої
 * на Cloudflare Workers одним посиланням).
 * Якщо воркер кімнат деплоїться окремо, впиши сюди його адресу,
 * наприклад: window.SVIDKY_SYNC_ENDPOINT = 'wss://svidky-sync.example.workers.dev';
 */
window.SVIDKY_SYNC_ENDPOINT = '';
