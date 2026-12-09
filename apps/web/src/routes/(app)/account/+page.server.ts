import { deleteUser, listBars, listProjects } from "@crowdbar/db";
import { fail, redirect } from "@sveltejs/kit";
import { api } from "#lib/server/api.js";
import type { Actions } from "./$types";

export const actions: Actions = {
	deleteAccount: async ({ locals, request }) => {
		const user = locals.user as { id: string; email: string };
		const confirmEmail = String(
			(await request.formData()).get("confirmEmail") ?? "",
		);
		if (confirmEmail !== user.email)
			return fail(400, {
				error: "Type your email address exactly to delete your account",
			});
		// Histograms first: if that fails the account still exists, so deleting again retries.
		for (const project of await listProjects(locals.db, user.id))
			for (const bar of await listBars(locals.db, user.id, project.id))
				await api()?.deleteBar(bar.id);
		// Its session goes with it, so the next request is signed out.
		await deleteUser(locals.db, user.id);
		redirect(303, "/");
	},
};
