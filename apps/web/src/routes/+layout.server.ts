import type { LayoutServerLoad } from "./$types";

// Only what the shared header needs.
export const load: LayoutServerLoad = ({ locals }) => ({
	user: locals.user ? { email: locals.user.email } : null,
});
