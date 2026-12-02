// dsh-power-bill — Client half: a small badge in the composer dock showing kWh + ¥.
window.__ModuleLoader__.load({
  id: '@local/dsh-power-bill',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const ROUTE = 'api/power-bill';

    const pillStyle = {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 6,
      padding: '2px 10px',
      borderRadius: 999,
      fontSize: 12,
      lineHeight: '20px',
      whiteSpace: 'nowrap',
      color: 'var(--dsw-alias-text-secondary, rgba(128, 128, 128, 0.9))',
      background: 'var(--dsw-alias-surface, rgba(128, 128, 128, 0.1))',
      border: '1px solid var(--dsw-alias-border, rgba(128, 128, 128, 0.25))',
      userSelect: 'none',
    };

    function fmt(n, digits) {
      return typeof n === 'number' ? n.toFixed(digits) : '—';
    }

    function minutes(sec) {
      if (typeof sec !== 'number') return '';
      return sec >= 3600 ? (sec / 3600).toFixed(1) + 'h' : Math.round(sec / 60) + 'min';
    }

    function PowerBadge() {
      const [data, setData] = React.useState(null);
      const [failed, setFailed] = React.useState(false);

      React.useEffect(() => {
        let stop = false;
        const load = async () => {
          try {
            const res = await fetch(new URL(ROUTE, document.baseURI).href, { cache: 'no-store' });
            if (!res.ok) throw new Error(String(res.status));
            const json = await res.json();
            if (!stop) {
              setData(json);
              setFailed(false);
            }
          } catch {
            if (!stop) setFailed(true);
          }
        };
        load();
        const timer = setInterval(load, 5000);
        return () => {
          stop = true;
          clearInterval(timer);
        };
      }, []);

      if (!data) {
        return h('span', { style: pillStyle, title: '电量电费 / Power bill' }, failed ? '⚡ —' : '⚡ …');
      }
      const text =
        '⚡ ' + fmt(data.kwh, 3) + ' 度 · ¥' + fmt(data.costCny, 4) +
        ' · ' + data.watts + 'W · ' + minutes(data.seconds);
      const title =
        '自 DSH 打开以来估算耗电 ' + fmt(data.kwh, 3) + ' 度，按 ¥' + data.pricePerKwh + '/度 折合人民币 ¥' +
        fmt(data.costCny, 4) + '（运行 ' + minutes(data.seconds) + '，当前 ' + data.watts + ' W = 总瓦数 ' + data.totalWatts +
        ' W × CPU 利用率 ' + data.busyPct + '%）。估算规则：设备总瓦数 × 实时利用率，非电表读数。';
      return h('span', { style: pillStyle, title }, text);
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'power-bill', order: 5 },
            PowerBadge,
          ),
        );
      },
    };
  },
});
