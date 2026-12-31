<script>
  import { SuperChart, useWorkspaceEvent } from "@supersolutions/super-chart-svelte";
  import { createFeed, MARKETS } from "../_shared/feed";

  const { datafeed } = createFeed();

  let ticker = $state(MARKETS[0].ticker);
  let period = $state("15m");
  let theme = $state("dark");
  let shown = $state(true);
  let lines = $state([]);
  let workspace = $state.raw(null);
  const note = (text) => { lines = [text, ...lines].slice(0, 6); };
  useWorkspaceEvent(() => workspace, "loadResult", (result) => note(`load: ${result.status}`));
</script>

<header>
  <select aria-label="Market" bind:value={ticker}>
    {#each MARKETS as market}<option>{market.ticker}</option>{/each}
  </select>
  {#each ["15m", "1h", "1D"] as p}<button onclick={() => (period = p)}>{p}</button>{/each}
  <button onclick={() => (theme = theme === "dark" ? "light" : "dark")}>theme</button>
  <button onclick={() => (shown = !shown)}>remove</button>
</header>
<div id="chart">
  {#if shown}
    <SuperChart
      bind:workspace
      {datafeed}
      symbol={MARKETS.find((m) => m.ticker === ticker)}
      {period}
      {theme}
      onMarketChange={(event) => note(`market: ${event.requested.symbol.ticker} ${event.requested.period.text}`)}
      onDispose={() => note("dispose")}
    />
  {/if}
</div>
<pre>{lines.join("\n")}</pre>
