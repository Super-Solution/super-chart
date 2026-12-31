<script>
  import { onMount } from "svelte";
  import { mountSuperChart } from "@supersolutions/super-chart-web";

  // A thin binding over the web workspace. `bind:workspace` gives you the chart itself.
  let { class: name, style = "", workspace = $bindable(null), ...options } = $props();

  let host;
  let mounted = $state.raw(null);

  // Every prop is read here, so a change to any of them is seen; `symbol` field by field, for `$state` objects.
  const current = () => ({ ...options, symbol: { ...options.symbol } });

  onMount(() => {
    mounted = mountSuperChart(host, current(), (next) => (workspace = next));
    return () => {
      mounted.destroy();
      mounted = null;
    };
  });

  $effect(() => {
    const next = current();
    mounted?.update(next);
  });
</script>

<div bind:this={host} class={name} style="width:100%;height:100%;min-height:0;{style}"></div>
