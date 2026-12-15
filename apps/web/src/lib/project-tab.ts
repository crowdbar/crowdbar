export const PROJECT_TABS = ["bars", "keys", "settings"] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];

// The tab each form action lives on; a posted form wins over ?tab=, since a no-JS post drops it.
const ACTION_TAB: Record<string, ProjectTab> = {
	secretKey: "keys",
	restrict: "settings",
	origins: "settings",
	deleteProject: "settings",
};

export function projectTab(
	search: Pick<URLSearchParams, "get">,
	formAction?: string,
): ProjectTab {
	if (formAction && ACTION_TAB[formAction]) return ACTION_TAB[formAction];
	const tab = search.get("tab");
	return PROJECT_TABS.find((t) => t === tab) ?? "bars";
}
