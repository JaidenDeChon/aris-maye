<script lang="ts">
    let { children } = $props();
</script>

<div class="content-sizing flex flex-col gap-10 pt-6 pb-10">
    {@render children()}
</div>
