<!-- A segmented progress bar, two phases done and one under way, as the mark. -->
<span class="inline-flex items-center gap-2.5">
	<svg viewBox="0 0 30 12" class="h-3.5 w-auto drop-shadow-[0_0_6px_var(--glow-from)]" aria-hidden="true">
		<defs>
			<linearGradient id="logo-glow" x1="0" x2="1">
				<stop offset="0" stop-color="var(--glow-from)" />
				<stop offset="1" stop-color="var(--glow-to)" />
			</linearGradient>
		</defs>
		<rect x="0" y="0" width="9" height="12" rx="2.5" fill="url(#logo-glow)" />
		<rect x="10.5" y="0" width="9" height="12" rx="2.5" fill="url(#logo-glow)" />
		<rect x="21" y="0" width="9" height="12" rx="2.5" fill="var(--glow-to)" opacity="0.35" />
	</svg>
	<span class="font-display hidden text-lg font-semibold tracking-tight sm:inline">Crowdbar</span>
</span>
