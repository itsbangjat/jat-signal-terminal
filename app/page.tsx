```react
function getMarketStatus(assetKey) {
  if (isMarketOpen(assetKey)) {
    return { open: true, label: 'MARKET OPEN' };
  }
  const now = new Date();
  const nextOpen = new Date(now);
  const day = now.getUTCDay();
  const daysUntilSunday = day === 0 ? 0 : 7 - day;
  nextOpen.setUTCDate(now.getUTCDate() + daysUntilSunday);
  nextOpen.setUTCHours(22, 0, 0, 0);
  const diffMs = Math.max(0, nextOpen.getTime() - now.getTime());
  const d = Math.floor(diffMs / 86400000);
  const h = Math.floor((diffMs % 86400000) / 3600000);
  const m = Math.floor((diffMs % 3600000) / 60000);
  const remain =
    d > 0
      ? String(d) + 'd ' + String(h) + 'h ' + String(m) + 'm'
      : h > 0
      ? String(h) + 'h ' + String(m) + 'm'
      : String(m) + 'm';
  return { open: false, label: 'CLOSED · ' + remain };
}
// ... existing code ...

```
